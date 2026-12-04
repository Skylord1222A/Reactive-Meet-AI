import { ethers, network } from "hardhat";
import { load, update } from "./lib/deployments";

/// Deploys VerdictReactive on Reactive Lasna. The constructor subscribes to VerdictRecorded
/// on Base Sepolia, so VerdictRegistry must already be deployed.
async function main() {
  if (network.name !== "lasna") {
    throw new Error(`run with --network lasna (got ${network.name})`);
  }
  if (!process.env.DEPLOYER_PRIVATE_KEY) {
    throw new Error("DEPLOYER_PRIVATE_KEY is not set");
  }

  const d = load();
  const registry = d.baseSepolia.verdictRegistry;
  if (!registry) {
    throw new Error("baseSepolia.verdictRegistry is empty: run deploy:registry first");
  }

  const [deployer] = await ethers.getSigners();
  console.log(`deployer: ${deployer.address}`);
  console.log(`registry: ${registry}`);

  const reactive = await (await ethers.getContractFactory("VerdictReactive")).deploy(registry);
  await reactive.waitForDeployment();
  const address = await reactive.getAddress();
  const tx = reactive.deploymentTransaction()!;
  console.log(`VerdictReactive: ${address}  (tx ${tx.hash})`);
  console.log(
    "fund this contract with lREACT (REACT faucet) or reactive transactions will be rejected."
  );

  update((dd) => {
    dd.lasna.verdictReactive = address;
    dd.lasna.transactions.deployVerdictReactive = tx.hash;
  });
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
