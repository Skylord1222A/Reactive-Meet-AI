import { ethers, network } from "hardhat";
import { resolveEvaluatorAddress } from "./lib/evaluator";
import { update } from "./lib/deployments";

/// Deploys VerdictRegistry on Base Sepolia. The evaluator must be configured explicitly with
/// EVALUATOR_ADDRESS or EVALUATOR_PRIVATE_KEY; there is no deployer fallback.
async function main() {
  if (network.name !== "baseSepolia") {
    throw new Error(`run with --network baseSepolia (got ${network.name})`);
  }
  const [deployer] = await ethers.getSigners();
  if (!process.env.DEPLOYER_PRIVATE_KEY) {
    throw new Error("DEPLOYER_PRIVATE_KEY is not set");
  }

  const evaluator = resolveEvaluatorAddress(process.env);
  console.log(`deployer:  ${deployer.address}`);
  console.log(`evaluator: ${evaluator}`);

  const registry = await (await ethers.getContractFactory("VerdictRegistry")).deploy(evaluator);
  await registry.waitForDeployment();
  const address = await registry.getAddress();
  const tx = registry.deploymentTransaction()!;
  console.log(`VerdictRegistry: ${address}  (tx ${tx.hash})`);

  update((d) => {
    d.baseSepolia.verdictRegistry = address;
    d.baseSepolia.transactions.deployVerdictRegistry = tx.hash;
    d.evaluator = evaluator;
  });
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
