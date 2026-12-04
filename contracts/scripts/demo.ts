import { ethers, network } from "hardhat";

const SYSTEM_ADDRESS = "0x8888888888888888888888888888888888888888";
const BASE_SEPOLIA_CHAIN_ID = 84532n;

/// Local, deterministic replica of the production loop:
///   create bounty -> submit work -> AI verdict signature -> VerdictRegistry ->
///   VerdictReactive.react() -> callback -> USDC payout.
/// Runs on the in-process Hardhat network; the Reactive system contract and the callback
/// proxy are replaced by mocks so the whole flow can be exercised in one script.
async function main() {
  const [creator, developer] = await ethers.getSigners();
  const provider = ethers.provider;

  // 1. Install the system-contract stub at 0x8888...8888.
  const systemMock = await (await ethers.getContractFactory("MockSystemContract")).deploy();
  await network.provider.send("hardhat_setCode", [
    SYSTEM_ADDRESS,
    await provider.getCode(await systemMock.getAddress()),
  ]);
  const system = await ethers.getContractAt("MockSystemContract", SYSTEM_ADDRESS);

  // 2. Deploy the destination-chain stack.
  const usdc = await (await ethers.getContractFactory("MockUSDC")).deploy();
  const proxy = await (await ethers.getContractFactory("MockCallbackProxy")).deploy();
  const evaluator = ethers.Wallet.createRandom().connect(provider);
  const registry = await (await ethers.getContractFactory("VerdictRegistry")).deploy(evaluator.address);
  const registryAddress = await registry.getAddress();
  const reactive = await (await ethers.getContractFactory("VerdictReactive")).deploy(registryAddress);
  const reactiveAddress = await reactive.getAddress();
  const escrow = await (
    await ethers.getContractFactory("BountyEscrow")
  ).deploy(await usdc.getAddress(), await proxy.getAddress(), reactiveAddress);
  const escrowAddress = await escrow.getAddress();
  await reactive.setBountyEscrow(escrowAddress);

  console.log("== deployed ==");
  console.log(`VerdictRegistry ${registryAddress}`);
  console.log(`VerdictReactive ${reactiveAddress}`);
  console.log(`BountyEscrow    ${escrowAddress}`);

  // 3. Creator funds a bounty and developer submits work.
  const reward = 5_000_000n; // 5 USDC
  await usdc.mint(creator.address, reward);
  await usdc.connect(creator).approve(escrowAddress, reward);
  const latest = await provider.getBlock("latest");
  const deadline = BigInt(latest!.timestamp + 7 * 24 * 3600);

  const createTx = await escrow
    .connect(creator)
    .createBounty(reward, deadline, "Port the image resizer", "Tests pass; no regressions; MIT licensed");
  await createTx.wait();
  const evidenceURI = "https://example.com/pr/42";
  const submitTx = await escrow.connect(developer).submitWork(1, evidenceURI);
  const submitReceipt = await submitTx.wait();
  console.log(`\n== bounty created + submitted (tx ${submitReceipt!.hash}) ==`);

  // 4. AI verdict (simulated here; the backend performs this step with Gemini).
  const reason = "APPROVED: implementation matches the rubric, tests pass and the license is MIT.";
  const v = {
    bountyId: 1n,
    status: 1, // APPROVED
    evidenceHash: ethers.keccak256(ethers.toUtf8Bytes(evidenceURI)),
    confidenceBps: 9300,
    reasonHash: ethers.keccak256(ethers.toUtf8Bytes(reason)),
    deadline: BigInt((await provider.getBlock("latest"))!.timestamp + 3600),
  };
  const signature = await evaluator.signTypedData(
    {
      name: "AutonomousComputeJudge",
      version: "1",
      chainId: Number((await provider.getNetwork()).chainId),
      verifyingContract: registryAddress,
    },
    {
      Verdict: [
        { name: "bountyId", type: "uint256" },
        { name: "status", type: "uint8" },
        { name: "evidenceHash", type: "bytes32" },
        { name: "confidenceBps", type: "uint16" },
        { name: "reasonHash", type: "bytes32" },
        { name: "deadline", type: "uint64" },
      ],
    },
    v
  );

  const recordTx = await registry.recordVerdict(v, reason, signature);
  const recordReceipt = await recordTx.wait();
  const verdictLog = recordReceipt!.logs.find(
    (l) => l.address.toLowerCase() === registryAddress.toLowerCase()
  )!;
  console.log(`== verdict recorded (tx ${recordReceipt!.hash}) ==`);
  console.log(`topic1 bountyId=${BigInt(verdictLog.topics[1])} topic2 status=${BigInt(verdictLog.topics[2])}`);

  // 5. Reactive step: deliver the log to react() as the system contract would.
  await network.provider.send("hardhat_impersonateAccount", [SYSTEM_ADDRESS]);
  await network.provider.send("hardhat_setBalance", [SYSTEM_ADDRESS, "0x56BC75E2D63100000"]);
  const systemSigner = await ethers.getSigner(SYSTEM_ADDRESS);

  const reactTx = await reactive.connect(systemSigner).react({
    chainId: BASE_SEPOLIA_CHAIN_ID,
    contractAddress: registryAddress,
    topic0: BigInt(verdictLog.topics[0]),
    topic1: BigInt(verdictLog.topics[1]),
    topic2: BigInt(verdictLog.topics[2]),
    topic3: 0n,
    data: verdictLog.data,
    blockNumber: BigInt(verdictLog.blockNumber),
    opCode: 3n,
    blockHash: BigInt(verdictLog.blockHash),
    txHash: BigInt(verdictLog.transactionHash),
    logIndex: BigInt(verdictLog.index),
  });
  const reactReceipt = await reactTx.wait();
  const callbackRequest = reactReceipt!.logs
    .filter((l) => l.address.toLowerCase() === SYSTEM_ADDRESS)
    .map((l) => {
      try {
        return system.interface.parseLog(l);
      } catch {
        return null;
      }
    })
    .find((p) => p?.name === "CallbackRequested")!;
  console.log(`== callback requested (tx ${reactReceipt!.hash}) ==`);
  console.log(
    `dest chain=${callbackRequest!.args.chainId_} recipient=${callbackRequest!.args.recipient_} gas=${callbackRequest!.args.gasLimit_}`
  );

  // 6. Callback delivery: the proxy calls the escrow, injecting the reactive address.
  const payload = new ethers.Interface([
    "function onVerdictCallback(address,uint256,uint8)",
  ]).decodeFunctionData("onVerdictCallback", callbackRequest!.args.payload_);
  console.log(`payload: reactive=${payload[0]} bountyId=${payload[1]} status=${payload[2]} (arg0 is placeholder 0x0)`);

  const proxyAddress = await proxy.getAddress();
  await network.provider.send("hardhat_impersonateAccount", [proxyAddress]);
  await network.provider.send("hardhat_setBalance", [proxyAddress, "0x56BC75E2D63100000"]);
  const proxySigner = await ethers.getSigner(proxyAddress);
  const deliverTx = await escrow
    .connect(proxySigner)
    .onVerdictCallback(reactiveAddress, payload[1], payload[2]);
  const deliverReceipt = await deliverTx.wait();

  // 7. Report.
  const bounty = await escrow.bounties(1);
  const developerBalance = await usdc.balanceOf(developer.address);
  console.log(`== callback delivered (tx ${deliverReceipt!.hash}) ==`);
  console.log(`bounty status: ${bounty.status} (2 = Paid)`);
  console.log(`developer USDC balance: ${ethers.formatUnits(developerBalance, 6)}`);
  console.log(`escrow USDC balance: ${ethers.formatUnits(await usdc.balanceOf(escrowAddress), 6)}`);

  if (bounty.status !== 2n || developerBalance !== reward) {
    throw new Error("loop did not settle as expected");
  }
  console.log("\nEND-TO-END LOOP OK");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
