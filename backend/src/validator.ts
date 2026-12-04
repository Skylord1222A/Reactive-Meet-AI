import type { Config } from "./config";
import { STATUS, type VerdictStatusName } from "./abi";
import type { BountyView, CriterionResult, Evidence, FinalVerdict, ModelVerdict } from "./types";

const STATUS_NAMES: VerdictStatusName[] = ["APPROVED", "REJECTED", "NEEDS_REVIEW"];

function clampInt(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

function coerceCriteria(raw: unknown): CriterionResult[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 8)
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const obj = item as Record<string, unknown>;
      const name = typeof obj.name === "string" ? obj.name.trim().slice(0, 140) : "";
      if (name === "") return null;
      return {
        name,
        met: obj.met === true,
        note: typeof obj.note === "string" ? obj.note.trim().slice(0, 240) : "",
      };
    })
    .filter((c): c is CriterionResult => c !== null);
}

function criteriaFrom(obj: Record<string, unknown>): CriterionResult[] {
  // `criteriaResults` is the normalized provider field; `criteria` is accepted for
  // compatibility with stored/older outputs.
  return coerceCriteria(obj.criteriaResults ?? obj.criteria);
}

function summarizeEvidence(evidence: Evidence): string {
  if (evidence.kind === "unavailable") return (evidence.note ?? "Evidence could not be retrieved.").slice(0, 400);
  return evidence.text.trim().slice(0, 400);
}

/// Validates the untrusted model output and applies backend policy:
///  - malformed output is rejected outright (never silently coerced into APPROVED)
///  - missing evidence can never settle as APPROVED
///  - approvals below the configured confidence floor are downgraded to NEEDS_REVIEW
///  - the advisory score is validated and clamped but never influences the status
export function validateVerdict(
  raw: unknown,
  bounty: BountyView,
  evidence: Evidence,
  cfg: Config,
  model: string,
  source: "gemini" | "groq" | "mock"
): FinalVerdict {
  if (!raw || typeof raw !== "object") {
    throw new Error("model output is not an object");
  }
  const obj = raw as Record<string, unknown>;
  const verdict = obj.verdict;
  if (typeof verdict !== "string" || !STATUS_NAMES.includes(verdict as VerdictStatusName)) {
    throw new Error(`model output has an invalid verdict: ${String(verdict)}`);
  }
  if (typeof obj.confidence !== "number" || !Number.isFinite(obj.confidence)) {
    throw new Error("model output is missing a numeric confidence");
  }
  if (typeof obj.score !== "number" || !Number.isFinite(obj.score)) {
    throw new Error("model output is missing a numeric score");
  }

  let statusName = verdict as VerdictStatusName;
  let confidence = clampInt(obj.confidence, 0, 100);
  const score = clampInt(obj.score, 0, 100);
  let reasoning =
    typeof obj.reasoning === "string" && obj.reasoning.trim() !== ""
      ? obj.reasoning.trim()
      : "The model did not provide a rationale.";
  let appliedBy: "gemini" | "groq" | "mock" | "policy" = source;
  const policyNotes: string[] = [];

  if (evidence.kind === "unavailable" && statusName === "APPROVED") {
    statusName = "NEEDS_REVIEW";
    appliedBy = "policy";
    policyNotes.push("evidence was unavailable, so an approval cannot settle");
  }

  if (
    statusName === "APPROVED" &&
    confidence * 100 < cfg.minApprovalConfidenceBps
  ) {
    statusName = "NEEDS_REVIEW";
    appliedBy = "policy";
    policyNotes.push(
      `confidence ${confidence}% is below the ${cfg.minApprovalConfidenceBps / 100}% approval floor`
    );
  }

  if (policyNotes.length > 0) {
    reasoning = `${reasoning} [backend policy: ${policyNotes.join("; ")}]`;
  }

  const reason = `${statusName}: ${reasoning}`.slice(0, 900);

  return {
    status: STATUS[statusName],
    statusName,
    confidenceBps: confidence * 100,
    score,
    reason,
    evidenceHash: evidence.hash,
    criteria: criteriaFrom(obj),
    evidenceSummary:
      typeof obj.evidenceSummary === "string" ? obj.evidenceSummary.trim().slice(0, 400) : summarizeEvidence(evidence),
    model,
    source: appliedBy,
  };
}

/// Deterministic fallback when no provider produced a usable evaluation. It routes the
/// submission to human review (escrow locks funds); it never approves.
export function policyNeedsReview(evidence: Evidence, reason: string): FinalVerdict {
  return {
    status: STATUS.NEEDS_REVIEW,
    statusName: "NEEDS_REVIEW",
    confidenceBps: 0,
    score: 0,
    reason: `NEEDS_REVIEW: ${reason}`.slice(0, 900),
    evidenceHash: evidence.hash,
    criteria: [],
    evidenceSummary: summarizeEvidence(evidence),
    model: "none",
    source: "policy",
  };
}

export function normalizeModelVerdict(raw: unknown): ModelVerdict {
  const obj = (raw ?? {}) as Record<string, unknown>;
  const verdict = STATUS_NAMES.includes(obj.verdict as VerdictStatusName)
    ? (obj.verdict as VerdictStatusName)
    : "NEEDS_REVIEW";
  return {
    verdict,
    confidence: typeof obj.confidence === "number" ? clampInt(obj.confidence, 0, 100) : 0,
    score: typeof obj.score === "number" ? clampInt(obj.score, 0, 100) : 0,
    reasoning: typeof obj.reasoning === "string" ? obj.reasoning : "",
    criteria: criteriaFrom(obj),
    evidenceSummary: typeof obj.evidenceSummary === "string" ? obj.evidenceSummary.slice(0, 400) : "",
  };
}
