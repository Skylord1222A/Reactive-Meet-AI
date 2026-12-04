import { ethers, network } from "hardhat";
import type { JsonRpcProvider } from "ethers";
import {
  BountyEscrow__factory,
  VerdictReactive__factory,
  VerdictRegistry__factory,
} from "../typechain-types";
import { load } from "./lib/deployments";

/// Read-only health check across both chains.
async function main() {
  const d = load();
  const rpcBase = process.env.BASE_SEPOLIA_RPC_URL || "https://sepolia.base.org";
  const rpcLasna = process.env.LASNA_RPC_URL || "https://lasna-rpc.rnk.dev/";
  const base = new ethers.JsonRpcProvider(rpcBase);
  const lasna = new ethers.JsonRpcProvider(rpcLasna);

  const checks: Array<[string, boolean, string]> = [];

  const checkChainId = async (p: JsonRpcProvider, expected: number, label: string) => {
    try {
      const id = Number((await p.getNetwork()).chainId);
      checks.push([`${label} chainId ${id}`, id === expected, `expected ${expected}`]);
    } catch (err) {
      checks.push([label, false, (err as Error).message]);
    }
  };
  await checkChainId(base, 84532, "Base Sepolia RPC");
  await checkChainId(lasna, 5318007, "Lasna RPC");

  const hasCode = async (p: JsonRpcProvider, address: string, label: string) => {
    if (!address) {
      checks.push([label, false, "address not set in shared/deployments.json"]);
      return;
    }
    const code = await p.getCode(address);
    checks.push([label, code !== "0x", address]);
  };

  await hasCode(base, d.baseSepolia.verdictRegistry, "VerdictRegistry deployed");
  await hasCode(base, d.baseSepolia.bountyEscrow, "BountyEscrow deployed");
  await hasCode(lasna, d.lasna.verdictReactive, "VerdictReactive deployed");
  await hasCode(
    base,
    d.baseSepolia.usdc || "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
    "USDC token"
  );

  if (d.baseSepolia.verdictRegistry) {
    const registry = VerdictRegistry__factory.connect(d.baseSepolia.verdictRegistry, base);
    checks.push(["registry.evaluator()", true, await registry.evaluator()]);
  }
  if (d.lasna.verdictReactive) {
    const reactive = VerdictReactive__factory.connect(d.lasna.verdictReactive, lasna);
    const escrow = await reactive.bountyEscrow();
    checks.push([
      "reactive.bountyEscrow()",
      escrow.toLowerCase() === d.baseSepolia.bountyEscrow.toLowerCase() && escrow !== ethers.ZeroAddress,
      escrow || "(unset)",
    ]);
  }
  if (d.baseSepolia.bountyEscrow) {
    const escrow = BountyEscrow__factory.connect(d.baseSepolia.bountyEscrow, base);
    const next = await escrow.nextBountyId();
    const bal = await base.getBalance(d.baseSepolia.bountyEscrow);
    checks.push(["escrow.nextBountyId()", true, (BigInt(next) - 1n).toString() + " bounties"]);
    checks.push(["escrow ETH for callback fees", bal > 0n, ethers.formatEther(bal) + " ETH"]);
  }

  console.log(`network flag: ${network.name}\n`);
  let failed = 0;
  for (const [label, ok, detail] of checks) {
    console.log(`${ok ? "PASS" : "FAIL"}  ${label}  ${detail}`);
    if (!ok) failed++;
  }
  console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
