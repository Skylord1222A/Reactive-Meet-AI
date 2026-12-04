import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { Config } from "../src/config";
import { evaluateWithGemini, type GenerateFn, type GenerateParams } from "../src/gemini";
import type { BountyView, Evidence } from "../src/types";

const cfg = {
  geminiApiKey: "test-key",
  geminiModel: "gemini-2.5-flash",
  geminiTimeoutMs: 5_000,
  geminiMaxRetries: 2,
} as Config;

const bounty = {
  id: 1n,
  creator: "0x1111111111111111111111111111111111111111",
  developer: "0x2222222222222222222222222222222222222222",
  reward: 5_000_000n,
  deadline: 0n,
  createdAt: 0n,
  status: 1,
  title: "Port the image resizer",
  rubric: "Tests pass",
  evidenceURI: "https://example.com/pr/42",
} as BountyView;

const evidence: Evidence = {
  kind: "url",
  uri: "https://example.com/pr/42",
  text: "tests pass",
  hash: "0x" + "ab".repeat(32),
};

const payload = JSON.stringify({
  verdict: "APPROVED",
  confidence: 90,
  score: 87,
  reasoning: "ok",
  criteria: [],
});

test("requests the advisory score in the response schema", async () => {
  let seen: GenerateParams | null = null;
  const generate: GenerateFn = async (params) => {
    seen = params;
    return { text: payload };
  };
  const result = await evaluateWithGemini(bounty, evidence, cfg, generate);
  assert.equal((result as { score: number }).score, 87);
  const schema = seen!.config.responseSchema as { properties?: Record<string, unknown> };
  assert.ok(schema.properties && "score" in schema.properties);
});

test("retries transient Gemini failures without duplicating the request", async () => {
  let calls = 0;
  const generate: GenerateFn = async () => {
    calls++;
    if (calls === 1) throw Object.assign(new Error("service unavailable"), { status: 503 });
    return { text: payload };
  };
  const result = await evaluateWithGemini(bounty, evidence, { ...cfg, geminiMaxRetries: 1 }, generate);
  assert.equal(calls, 2);
  assert.equal((result as { verdict: string }).verdict, "APPROVED");
});

test("does not retry non-transient errors", async () => {
  let calls = 0;
  const generate: GenerateFn = async () => {
    calls++;
    throw Object.assign(new Error("API key not valid"), { status: 400 });
  };
  await assert.rejects(
    evaluateWithGemini(bounty, evidence, cfg, generate),
    /API key not valid/
  );
  assert.equal(calls, 1);
});

test("aborts a hung request at the configured timeout", async () => {
  const generate: GenerateFn = (params) =>
    new Promise((_resolve, reject) => {
      params.config.abortSignal?.addEventListener("abort", () =>
        reject(Object.assign(new Error("aborted"), { name: "AbortError" }))
      );
    });
  const started = Date.now();
  await assert.rejects(
    evaluateWithGemini(bounty, evidence, { ...cfg, geminiTimeoutMs: 50, geminiMaxRetries: 0 }, generate)
  );
  assert.ok(Date.now() - started < 2_000, "timeout should fire quickly");
});
