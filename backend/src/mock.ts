import type { BountyView, Evidence, ModelVerdict } from "./types";

/// Deterministic stand-in for Gemini, used with MOCK_AI=1 so the full loop can be
/// demonstrated without an API key. The output is clearly labeled as mock in the reason.
export function evaluateMock(bounty: BountyView, evidence: Evidence): ModelVerdict {
  const haystack = `${bounty.title} ${bounty.rubric} ${evidence.text}`.toLowerCase();
  const criteria = bounty.rubric
    .split(/[.,;:\n]/)
    .map((c) => c.trim())
    .filter((c) => c.length > 3)
    .slice(0, 6)
    .map((c) => ({
      name: c.slice(0, 120),
      met: !/fail|broken|missing|none/i.test(haystack),
      note: "heuristic match (mock evaluator)",
    }));

  const evidenceSummary =
    evidence.kind === "unavailable"
      ? `Evidence unavailable: ${evidence.note ?? "unknown error"}.`
      : evidence.text.trim().slice(0, 200);

  if (evidence.kind === "unavailable") {
    return {
      verdict: "NEEDS_REVIEW",
      confidence: 40,
      score: 35,
      reasoning: `[MOCK] Evidence unavailable: ${evidence.note ?? "unknown error"}.`,
      criteria,
      evidenceSummary,
    };
  }
  if (/fail|broken|does not|doesn't|missing|none/i.test(haystack)) {
    return {
      verdict: "REJECTED",
      confidence: 88,
      score: 20,
      reasoning: "[MOCK] Evidence mentions a failing or missing requirement from the rubric.",
      criteria,
      evidenceSummary,
    };
  }
  return {
    verdict: "APPROVED",
    confidence: 93,
    score: 91,
    reasoning: "[MOCK] Evidence shows the rubric requirements satisfied (tests, implementation, no failures).",
    criteria,
    evidenceSummary,
  };
}
