import BountyEscrowJson from "../../shared/abis/BountyEscrow.json";
import VerdictRegistryJson from "../../shared/abis/VerdictRegistry.json";
import IERC20Json from "../../shared/abis/IERC20.json";

// Different loaders (tsc, tsx/esbuild, plain node) wrap JSON imports differently:
// the parsed value may be the object itself, { abi }, or { default: { abi } }.
// Also, a dependency ships a wildcard "*.json" module declaration, so TS types these as {}.
function abiOf(mod: unknown, name: string): any[] {
  const value = mod as Record<string, any>;
  const candidate = Array.isArray(value)
    ? value
    : Array.isArray(value?.abi)
      ? value.abi
      : Array.isArray(value?.default?.abi)
        ? value.default.abi
        : undefined;
  if (!candidate) throw new Error(`failed to load ABI for ${name}`);
  return candidate;
}

export const BOUNTY_ESCROW_ABI = abiOf(BountyEscrowJson, "BountyEscrow");
export const VERDICT_REGISTRY_ABI = abiOf(VerdictRegistryJson, "VerdictRegistry");
export const ERC20_ABI = abiOf(IERC20Json, "IERC20");

/// Shared numeric encoding between the model output, the registry and the escrow.
export const STATUS = {
  APPROVED: 1,
  REJECTED: 2,
  NEEDS_REVIEW: 3,
} as const;

export type VerdictStatusName = keyof typeof STATUS;
