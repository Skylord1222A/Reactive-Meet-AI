import { ethers, artifacts } from "hardhat";
import fs from "node:fs";
import path from "node:path";
import { load } from "./lib/deployments";

const OUT = path.resolve(__dirname, "..", "..", "shared", "abis");
// IERC20 is qualified because OpenZeppelin also declares an interface with that name.
const CONTRACTS = [
  { file: "BountyEscrow", artifact: "BountyEscrow" },
  { file: "VerdictRegistry", artifact: "VerdictRegistry" },
  { file: "VerdictReactive", artifact: "VerdictReactive" },
  { file: "MockUSDC", artifact: "MockUSDC" },
  { file: "IERC20", artifact: "contracts/interfaces/IERC20.sol:IERC20" },
];

/// Writes the ABIs the backend and frontend import, plus a snapshot of deployed addresses.
async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  for (const entry of CONTRACTS) {
    const { abi } = await artifacts.readArtifact(entry.artifact);
    const file = path.join(OUT, `${entry.file}.json`);
    fs.writeFileSync(file, JSON.stringify({ abi }, null, 2) + "\n");
    console.log(`wrote ${file}`);
  }

  try {
    const d = load();
    const file = path.join(OUT, "addresses.json");
    fs.writeFileSync(
      file,
      JSON.stringify(
        {
          baseSepolia: {
            verdictRegistry: d.baseSepolia.verdictRegistry,
            bountyEscrow: d.baseSepolia.bountyEscrow,
            usdc: d.baseSepolia.usdc,
            callbackProxy: d.baseSepolia.callbackProxy,
          },
          lasna: { verdictReactive: d.lasna.verdictReactive },
          evaluator: d.evaluator,
        },
        null,
        2
      ) + "\n"
    );
    console.log(`wrote ${file}`);
  } catch (err) {
    console.warn(`skipping addresses.json: ${(err as Error).message}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
