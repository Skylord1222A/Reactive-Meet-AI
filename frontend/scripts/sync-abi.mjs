import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const source = path.resolve(here, "..", "..", "shared", "abis");
const target = path.resolve(here, "..", "lib", "abis");

const FILES = ["BountyEscrow.json", "VerdictRegistry.json", "VerdictReactive.json", "MockUSDC.json", "IERC20.json", "addresses.json"];
const EMPTY_ADDRESSES = {
  baseSepolia: { verdictRegistry: "", bountyEscrow: "", usdc: "", callbackProxy: "" },
  lasna: { verdictReactive: "" },
  evaluator: "",
};

fs.mkdirSync(target, { recursive: true });

if (!fs.existsSync(source)) {
  console.warn(`[sync-abi] ${source} missing; writing empty addresses`);
  fs.writeFileSync(path.join(target, "addresses.json"), JSON.stringify(EMPTY_ADDRESSES, null, 2) + "\n");
  process.exit(0);
}

for (const file of FILES) {
  const from = path.join(source, file);
  if (!fs.existsSync(from)) {
    console.warn(`[sync-abi] ${file} missing in shared/abis; run the export-abi script in contracts/`);
    continue;
  }
  fs.copyFileSync(from, path.join(target, file));
}
console.log(`[sync-abi] copied ABIs to ${target}`);
