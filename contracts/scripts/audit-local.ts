import { ethers, network } from "hardhat";

/// Local, in-process audit of BountyEscrow callback behavior. No RPC, no deployed contracts.
async function main() {
  const [creator] = await ethers.getSigners();
  const usdc = await (await ethers.getContractFactory("MockUSDC")).deploy();
  const proxy = await (await ethers.getContractFactory("MockCallbackProxy")).deploy();
  const reactive = ethers.Wallet.createRandom().address;
  const escrow = await (
    await ethers.getContractFactory("BountyEscrow")
  ).deploy(await usdc.getAddress(), await proxy.getAddress(), reactive);

  const usdcAddress = await usdc.getAddress();
  const escrowAddress = await escrow.getAddress();
  const proxyAddress = await proxy.getAddress();

  const reward = 5_000_000n;
  await usdc.mint(creator.address, reward * 4n);
  await usdc.connect(creator).approve(escrowAddress, reward * 4n);
  const latest = await ethers.provider.getBlock("latest");
  const deadline = BigInt(latest!.timestamp + 24 * 3600);

  const createSubmit = async (id: number) => {
    await (await escrow.connect(creator).createBounty(reward, deadline, `Bounty ${id}`, "rubric")).wait();
    await (await escrow.connect(creator).submitWork(id, "inline evidence")).wait();
  };
  await createSubmit(1);
  await createSubmit(2);

  await network.provider.send("hardhat_impersonateAccount", [proxyAddress]);
  await network.provider.send("hardhat_setBalance", [proxyAddress, "0x56BC75E2D63100000"]);
  const proxySigner = await ethers.getSigner(proxyAddress);

  const out: Record<string, unknown> = {};
  const decode = (e: any) => {
    try {
      const p = escrow.interface.parseError(e.data);
      return p ? `${p.name}(${p.args.map((a: any) => a.toString()).join(",")})` : String(e.message);
    } catch {
      return String(e.shortMessage || e.message);
    }
  };

  const estimate = await escrow.connect(proxySigner).onVerdictCallback.estimateGas(reactive, 1n, 1);
  const approved = await (await escrow.connect(proxySigner).onVerdictCallback(reactive, 1n, 1)).wait();
  const b1 = await escrow.bounties(1n);
  out.approved = {
    estimateGas: estimate.toString(),
    txGasUsed: approved!.gasUsed.toString(),
    status: Number(b1.status),
    verdictApplied: await escrow.verdictApplied(1n),
    developerUSDC: ethers.formatUnits(await usdc.balanceOf(creator.address), 6),
    escrowUSDC: ethers.formatUnits(await usdc.balanceOf(escrowAddress), 6),
  };

  try {
    await escrow.connect(proxySigner).onVerdictCallback.staticCall(reactive, 1n, 1);
    out.duplicateAfterPaid = "NO REVERT (unexpected)";
  } catch (e: any) {
    out.duplicateAfterPaid = decode(e);
  }

  const locked = await (await escrow.connect(proxySigner).onVerdictCallback(reactive, 2n, 3)).wait();
  const b2 = await escrow.bounties(2n);
  out.locked = {
    txGasUsed: locked!.gasUsed.toString(),
    status: Number(b2.status),
    lockedAt: b2.lockedAt.toString(),
    verdictApplied: await escrow.verdictApplied(2n),
  };

  await (await escrow.connect(creator).createBounty(reward, deadline, "Open bounty", "rubric")).wait();
  const noop = await (await escrow.connect(proxySigner).onVerdictCallback(reactive, 3n, 1)).wait();
  const b3 = await escrow.bounties(3n);
  out.openNoop = {
    txGasUsed: noop!.gasUsed.toString(),
    status: Number(b3.status),
    verdictApplied: await escrow.verdictApplied(3n),
    emittedVerdictApplied: noop!.logs.some((l) => {
      try {
        return escrow.interface.parseLog(l)?.name === "VerdictApplied";
      } catch {
        return false;
      }
    }),
  };

  await createSubmit(4);
  try {
    await escrow.connect(creator).onVerdictCallback.staticCall(reactive, 4n, 3);
    out.wrongSender = "NO REVERT (unexpected)";
  } catch (e: any) {
    out.wrongSender = decode(e);
  }
  const retried = await (await escrow.connect(proxySigner).onVerdictCallback(reactive, 4n, 3)).wait();
  out.retryAfterReject = {
    txStatus: retried!.status,
    bounty4Status: Number((await escrow.bounties(4n)).status),
    verdictApplied: await escrow.verdictApplied(4n),
  };

  try {
    await escrow.connect(proxySigner).onVerdictCallback.staticCall(ethers.ZeroAddress, 4n, 3);
    out.wrongReactive = "NO REVERT (unexpected)";
  } catch (e: any) {
    out.wrongReactive = decode(e);
  }

  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
