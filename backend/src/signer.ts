import { ethers } from "ethers";
import type { Config } from "./config";
import type { FinalVerdict } from "./types";

export const VERDICT_TYPES = {
  Verdict: [
    { name: "bountyId", type: "uint256" },
    { name: "status", type: "uint8" },
    { name: "evidenceHash", type: "bytes32" },
    { name: "confidenceBps", type: "uint16" },
    { name: "reasonHash", type: "bytes32" },
    { name: "deadline", type: "uint64" },
  ],
};

export interface SignedVerdict {
  payload: {
    bountyId: bigint;
    status: number;
    evidenceHash: string;
    confidenceBps: number;
    reasonHash: string;
    deadline: bigint;
  };
  signature: string;
}

export function verdictDomain(cfg: Config) {
  return {
    name: "AutonomousComputeJudge",
    version: "1",
    chainId: cfg.chainId,
    verifyingContract: cfg.registryAddress,
  };
}

/// Signs the verdict with the dedicated evaluator key. The relayer submits it; the registry
/// only accepts the transaction if this signature recovers to the configured evaluator.
export async function signVerdict(
  verdict: FinalVerdict,
  bountyId: bigint,
  cfg: Config,
  evaluator: ethers.Wallet,
  nowSeconds = Math.floor(Date.now() / 1000)
): Promise<SignedVerdict> {
  const payload = {
    bountyId,
    status: verdict.status,
    evidenceHash: verdict.evidenceHash,
    confidenceBps: verdict.confidenceBps,
    reasonHash: ethers.keccak256(ethers.toUtf8Bytes(verdict.reason)),
    deadline: BigInt(nowSeconds + cfg.signatureTtlSeconds),
  };
  const signature = await evaluator.signTypedData(verdictDomain(cfg), VERDICT_TYPES, payload);
  return { payload, signature };
}
