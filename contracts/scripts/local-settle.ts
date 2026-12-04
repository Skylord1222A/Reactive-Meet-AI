import fs from "node:fs";
import path from "node:path";
import { ethers, network } from "hardhat";

const SYSTEM_ADDRESS = "0x8888888888888888888888888888888888888888";
const LOCAL = path.resolve(__dirname, "..", "..", "shared", "local.json");

/// After the backend has recorded a verdict locally, this simulates what Reactive Lasna does:
/// it feeds the VerdictRecorded log into VerdictReactive.react(), then delivers the requested
/// callback to the escrow from the proxy. Finishes by asserting settlement. Idempotent.
async function main() {
  if (network.name !== "localhost") {
    throw new Error(`run with --network localhost (got ${network.name})`);
  }
  const info = JSON.parse(fs.readFileSync(LOCAL, "utf8"));
  const provider = ethers.provider;

  const escrow = await ethers.getContractAt("BountyEscrow", info.escrow);
  const usdc = await ethers.getContractAt("contracts/interfaces/IERC20.sol:IERC20", info.usdc);
  const bountyId = BigInt(info.bountyId);

  if (!(await escrow.verdictApplied(bountyId))) {
    const registry = await ethers.getContractAt("VerdictRegistry", info.registry);
    const logs = await registry.queryFilter(registry.filters.VerdictRecorded(), 0, "latest");
    if (logs.length === 0) throw new Error("no VerdictRecorded log found: is the backend running?");
    const log = logs[logs.length - 1];

    const reactive = await ethers.getContractAt("VerdictReactive", info.reactive);
    const systemMock = await ethers.getContractAt("MockSystemContract", SYSTEM_ADDRESS);

    await provider.send("hardhat_impersonateAccount", [SYSTEM_ADDRESS]);
    await provider.send("hardhat_setBalance", [SYSTEM_ADDRESS, "0x56BC75E2D63100000"]);
    const systemSigner = await ethers.getSigner(SYSTEM_ADDRESS);

    const reactTx = await reactive.connect(systemSigner).react({
      chainId: 84532n,
      contractAddress: info.registry,
      topic0: BigInt(log.topics[0]),
      topic1: BigInt(log.topics[1]),
      topic2: BigInt(log.topics[2]),
      topic3: 0n,
      data: log.data,
      blockNumber: BigInt(log.blockNumber),
      opCode: 3n,
      blockHash: BigInt(log.blockHash),
      txHash: BigInt(log.transactionHash),
      logIndex: BigInt(log.index),
    });
    const reactReceipt = await reactTx.wait();
    console.log(`react() tx ${reactReceipt!.hash}`);

    const request = reactReceipt!.logs
      .filter((l) => l.address.toLowerCase() === SYSTEM_ADDRESS)
      .map((l) => {
        try {
          return systemMock.interface.parseLog(l);
        } catch {
          return null;
        }
      })
      .find((p) => p?.name === "CallbackRequested");
    if (!request) throw new Error("no callback request emitted");

    const payload = new ethers.Interface([
      "function onVerdictCallback(address,uint256,uint8)",
    ]).decodeFunctionData("onVerdictCallback", request.args.payload_);
    console.log(
      `callback requested: chain=${request.args.chainId_} recipient=${request.args.recipient_} bountyId=${payload[1]} status=${payload[2]}`
    );

    await provider.send("hardhat_impersonateAccount", [info.proxy]);
    await provider.send("hardhat_setBalance", [info.proxy, "0x56BC75E2D63100000"]);
    const proxySigner = await ethers.getSigner(info.proxy);

    const deliverTx = await escrow
      .connect(proxySigner)
      .onVerdictCallback(info.reactive, payload[1], payload[2]);
    const receipt = await deliverTx.wait();
    console.log(`callback delivered tx ${receipt!.hash}`);
  } else {
    console.log("verdict already applied, reporting only");
  }

  const bounty = await escrow.bounties(bountyId);
  const developerBalance = await usdc.balanceOf(info.developer);
  const escrowBalance = await usdc.balanceOf(info.escrow);
  console.log(`bounty status ${bounty.status} (2 = Paid, 3 = Locked)`);
  console.log(`developer USDC ${ethers.formatUnits(developerBalance, 6)}`);
  console.log(`escrow USDC    ${ethers.formatUnits(escrowBalance, 6)}`);

  const paid = bounty.status === 2n;
  if (paid && developerBalance !== BigInt(info.reward)) throw new Error("developer was not paid");
  if (!paid && bounty.status !== 3n) throw new Error("bounty did not settle");
  console.log(`LOCAL E2E OK (${paid ? "APPROVED -> paid" : "non-approved -> locked"})`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
