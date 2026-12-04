import { getAddress, Wallet, ZeroAddress } from "ethers";

export interface EvaluatorEnv {
  EVALUATOR_ADDRESS?: string;
  EVALUATOR_PRIVATE_KEY?: string;
}

/// Resolves the dedicated evaluator address for VerdictRegistry. There is deliberately no
/// fallback to the deployer: an accidental deployer-as-evaluator is unrecoverable because the
/// registry stores it immutably.
export function resolveEvaluatorAddress(env: EvaluatorEnv = process.env): string {
  const key = env.EVALUATOR_PRIVATE_KEY?.trim();
  const configured = env.EVALUATOR_ADDRESS?.trim();

  let derived: string | null = null;
  if (key) {
    try {
      derived = new Wallet(key).address;
    } catch {
      throw new Error("EVALUATOR_PRIVATE_KEY is not a valid secp256k1 private key");
    }
  }

  if (!derived && !configured) {
    throw new Error(
      "no evaluator configured: set EVALUATOR_ADDRESS or EVALUATOR_PRIVATE_KEY (deployer fallback is disabled)"
    );
  }
  if (derived && configured && derived.toLowerCase() !== configured.toLowerCase()) {
    throw new Error(
      `EVALUATOR_ADDRESS (${configured}) does not match EVALUATOR_PRIVATE_KEY (${derived})`
    );
  }

  const chosen = derived ?? getAddress(configured!);
  if (chosen.toLowerCase() === ZeroAddress.toLowerCase()) {
    throw new Error("evaluator must not be the zero address");
  }
  return chosen;
}
