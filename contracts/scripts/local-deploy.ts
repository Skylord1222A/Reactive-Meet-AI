import fs from "node:fs";
import path from "node:path";
import { ethers, network } from "hardhat";
import { resolveEvaluatorAddress } from "./lib/evaluator";

const SYSTEM_ADDRESS = "0x8888888888888888888888888888888888888888";
const OUT = path.resolve(__dirname, "..", "..", "shared", "local.json");

/// Deploys the full stack to a local Hardhat node and creates + submits one bounty.
/// The evaluator must be configured explicitly (EVALUATOR_ADDRESS or EVALUATOR_PRIVATE_KEY).
/// Evidence is inline text so no external fetch is involved.
async function main() {
  if (network.name !== "localhost") {
    throw new Error(`run with --network localhost (got ${network.name})`);
  }
  const evaluator = resolveEvaluatorAddress(process.env);

  const [creator, developer] = await ethers.getSigners();
  const provider = ethers.provider;

  const systemMock = await (await ethers.getContractFactory("MockSystemContract")).deploy();
  await provider.send("hardhat_setCode", [SYSTEM_ADDRESS, await provider.getCode(await systemMock.getAddress())]);

  const usdc = await (await ethers.getContractFactory("MockUSDC")).deploy();
  const proxy = await (await ethers.getContractFactory("MockCallbackProxy")).deploy();
  const registry = await (await ethers.getContractFactory("VerdictRegistry")).deploy(evaluator);
  const registryAddress = await registry.getAddress();
  const reactive = await (await ethers.getContractFactory("VerdictReactive")).deploy(registryAddress);
  const reactiveAddress = await reactive.getAddress();
  const escrow = await (
    await ethers.getContractFactory("BountyEscrow")
  ).deploy(await usdc.getAddress(), await proxy.getAddress(), reactiveAddress);
  const escrowAddress = await escrow.getAddress();
  await (await reactive.setBountyEscrow(escrowAddress)).wait();

  const reward = 5_000_000n; // 5 USDC
  await (await usdc.mint(creator.address, reward)).wait();
  await (await usdc.connect(creator).approve(escrowAddress, reward)).wait();
  const deadline = BigInt((await provider.getBlock("latest"))!.timestamp + 7 * 24 * 3600);
  await (
    await escrow
      .connect(creator)
      .createBounty(
        reward,
        deadline,
        "Port the image resizer",
        "Tests pass; no regressions; MIT licensed"
      )
  ).wait();

  const evidence = "PR #42: implementation complete, tests pass, MIT licensed, no regressions.";
  await (await escrow.connect(developer).submitWork(1, evidence)).wait();

  const info = {
    chainId: Number((await provider.getNetwork()).chainId),
    usdc: await usdc.getAddress(),
    proxy: await proxy.getAddress(),
    registry: registryAddress,
    reactive: reactiveAddress,
    escrow: escrowAddress,
    bountyId: "1",
    creator: creator.address,
    developer: developer.address,
    reward: reward.toString(),
    evidence,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(info, null, 2) + "\n");
  console.log(JSON.stringify(info, null, 2));
  console.log(`written -> ${OUT}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
