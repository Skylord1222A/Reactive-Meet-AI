import fs from "node:fs";
import path from "node:path";

export type TxRecord = Record<string, string>;

export interface Deployments {
  baseSepolia: {
    chainId: number;
    verdictRegistry: string;
    bountyEscrow: string;
    usdc: string;
    callbackProxy: string;
    transactions: TxRecord;
  };
  lasna: {
    chainId: number;
    verdictReactive: string;
    transactions: TxRecord;
  };
  evaluator: string;
  /// Superseded deployments (e.g. `v1`), kept for audit only; never read by scripts.
  legacy?: Record<string, unknown>;
}

/// Repository root, independent of the directory Hardhat was invoked from.
export const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");

/// Relative DEPLOYMENTS_FILE values resolve against the repository root rather than the
/// process cwd, so the documented `./shared/deployments.json` works from `contracts/`.
export function resolveDeploymentsPath(raw: string | undefined = process.env.DEPLOYMENTS_FILE): string {
  const value = raw?.trim();
  if (!value) return path.join(REPO_ROOT, "shared", "deployments.json");
  return path.isAbsolute(value) ? value : path.resolve(REPO_ROOT, value);
}

export function load(): Deployments {
  const file = resolveDeploymentsPath();
  if (!fs.existsSync(file)) {
    throw new Error(`deployments file not found: ${file}`);
  }
  return JSON.parse(fs.readFileSync(file, "utf8")) as Deployments;
}

export function save(data: Deployments): void {
  const file = resolveDeploymentsPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
  console.log(`saved deployments -> ${file}`);
}

export function update(mutate: (d: Deployments) => void): Deployments {
  const data = load();
  mutate(data);
  save(data);
  return data;
}
