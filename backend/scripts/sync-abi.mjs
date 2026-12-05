import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Shared ABIs are the source of truth in the monorepo. Copy the ones the backend needs
// into src/ so the compiled dist/ is self-contained and can be deployed without the
// repository root.
const here = path.dirname(fileURLToPath(import.meta.url));
const source = path.resolve(here, "..", "..", "shared", "abis");
const target = path.resolve(here, "..", "src", "abis");

const FILES = ["BountyEscrow.json", "VerdictRegistry.json", "IERC20.json"];

fs.mkdirSync(target, { recursive: true });

const missing = [];
for (const file of FILES) {
  const from = path.join(source, file);
  if (!fs.existsSync(from)) {
    missing.push(from);
    continue;
  }
  fs.copyFileSync(from, path.join(target, file));
}

if (missing.length > 0) {
  console.error(`[sync-abi] missing shared ABI files:\n  ${missing.join("\n  ")}`);
  console.error("[sync-abi] run `npm run export-abi` in contracts/ first");
  process.exitCode = 1;
} else {
  console.log(`[sync-abi] copied ${FILES.length} ABIs to ${target}`);
}
