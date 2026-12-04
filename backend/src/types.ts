import type { VerdictStatusName } from "./abi";

export interface BountyView {
  id: bigint;
  creator: string;
  developer: string;
  reward: bigint;
  deadline: bigint;
  createdAt: bigint;
  status: number;
  title: string;
  rubric: string;
  evidenceURI: string;
}

export interface Evidence {
  kind: "url" | "inline" | "unavailable";
  uri: string;
  text: string;
  hash: string;
  note?: string;
}

export interface CriterionResult {
  name: string;
  met: boolean;
  note: string;
}

/// Shape the model is asked to return (already validated).
export interface ModelVerdict {
  verdict: VerdictStatusName;
  confidence: number; // 0..100
  score: number; // 0..100 quality score; advisory only, never changes the status
  reasoning: string;
  criteria: CriterionResult[];
  evidenceSummary: string;
}

export interface FinalVerdict {
  status: 1 | 2 | 3;
  statusName: VerdictStatusName;
  confidenceBps: number;
  score: number;
  reason: string;
  evidenceHash: string;
  criteria: CriterionResult[];
  evidenceSummary: string;
  model: string;
  source: "gemini" | "groq" | "mock" | "policy";
}

export interface WorkEvent {
  bountyId: bigint;
  developer: string;
  evidenceURI: string;
  txHash: string;
  logIndex: number;
  blockNumber: number;
}

/// A WorkSubmitted event that is durably queued but not yet settled. Persisted before the
/// scan cursor advances, so a crash can never lose a submission.
export interface PendingWork {
  key: string; // `${txHash}:${logIndex}`
  bountyId: string;
  developer: string;
  evidenceURI: string;
  txHash: string;
  logIndex: number;
  blockNumber: number;
  attempts: number;
  nextAttemptAt: string; // ISO timestamp
  lastError: string;
  enqueuedAt: string;
}

export interface ProcessedRecord {
  bountyId: string;
  developer: string;
  statusName: VerdictStatusName;
  confidenceBps: number;
  score: number | null;
  evidenceHash: string;
  reason: string;
  model: string;
  source: string;
  /// Which provider actually produced the evaluation (gemini/groq) or the policy fallback.
  provider?: string;
  /// Wall-clock time the evaluation was finalized (ISO-8601).
  evaluatedAt?: string;
  evidenceSummary?: string;
  workTxHash: string;
  verdictTxHash: string;
  processedAt: string;
}

export interface PersistedState {
  lastBlock: number | null;
  processed: Record<string, ProcessedRecord>;
  pending: Record<string, PendingWork>;
}
