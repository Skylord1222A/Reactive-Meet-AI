import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { Config } from "../src/config";
import { validateVerdict } from "../src/validator";
import type { BountyView, Evidence } from "../src/types";

const cfg = { minApprovalConfidenceBps: 7_000 } as Config;

const bounty: BountyView = {
  id: 1n,
  creator: "0x1111111111111111111111111111111111111111",
  developer: "0x2222222222222222222222222222222222222222",
  reward: 5_000_000n,
  deadline: 0n,
  createdAt: 0n,
  status: 1,
  title: "Port the image resizer",
  rubric: "Tests pass; MIT licensed",
  evidenceURI: "https://example.com/pr/42",
};

const evidence: Evidence = {
  kind: "url",
  uri: "https://example.com/pr/42",
  text: "tests pass, MIT licensed",
  hash: "0x" + "ab".repeat(32),
};

const modelOutput = (over: Record<string, unknown> = {}) => ({
  verdict: "APPROVED",
  confidence: 92,
  score: 88,
  reasoning: "Meets rubric",
  criteria: [{ name: "Tests", met: true, note: "passing" }],
  ...over,
});

test("accepts and clamps an advisory score", () => {
  const verdict = validateVerdict(modelOutput(), bounty, evidence, cfg, "gemini-2.5-flash", "gemini");
  assert.equal(verdict.score, 88);
  assert.equal(verdict.statusName, "APPROVED");

  const high = validateVerdict(modelOutput({ score: 250 }), bounty, evidence, cfg, "m", "gemini");
  assert.equal(high.score, 100);
  const low = validateVerdict(modelOutput({ score: -5 }), bounty, evidence, cfg, "m", "gemini");
  assert.equal(low.score, 0);
});

test("rejects a missing or non-numeric score", () => {
  assert.throws(
    () => validateVerdict(modelOutput({ score: undefined }), bounty, evidence, cfg, "m", "gemini"),
    /missing a numeric score/
  );
  assert.throws(
    () => validateVerdict(modelOutput({ score: "90" }), bounty, evidence, cfg, "m", "gemini"),
    /missing a numeric score/
  );
});

test("a high score cannot override rejection or the approval safety rules", () => {
  const rejected = validateVerdict(
    modelOutput({ verdict: "REJECTED", confidence: 95, score: 100 }),
    bounty,
    evidence,
    cfg,
    "m",
    "gemini"
  );
  assert.equal(rejected.statusName, "REJECTED");

  const unavailable = { ...evidence, kind: "unavailable" as const, text: "", note: "timeout" };
  const noEvidence = validateVerdict(modelOutput({ score: 100 }), bounty, unavailable, cfg, "m", "gemini");
  assert.equal(noEvidence.statusName, "NEEDS_REVIEW");
  assert.equal(noEvidence.source, "policy");

  const lowConfidence = validateVerdict(
    modelOutput({ confidence: 60, score: 100 }),
    bounty,
    evidence,
    cfg,
    "m",
    "gemini"
  );
  assert.equal(lowConfidence.statusName, "NEEDS_REVIEW");
  assert.equal(lowConfidence.source, "policy");
});

test("rejects unsupported verdict statuses", () => {
  assert.throws(
    () => validateVerdict(modelOutput({ verdict: "CANCELLED" }), bounty, evidence, cfg, "m", "gemini"),
    /invalid verdict/
  );
});
