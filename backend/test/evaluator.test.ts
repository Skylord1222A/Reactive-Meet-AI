import { strict as assert } from "node:assert";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { Config } from "../src/config";
import { evaluateWithFallback, type EvaluationProviders } from "../src/evaluator";
import { evaluateWithGemini } from "../src/gemini";
import { evaluateWithGroq } from "../src/groq";
import { Store } from "../src/store";
import { policyNeedsReview, validateVerdict } from "../src/validator";
import type { BountyView, Evidence, PendingWork, ProcessedRecord } from "../src/types";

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
  criteriaResults: [{ name: "Tests", met: true, note: "passing" }],
  evidenceSummary: "PR shows passing tests and an MIT license.",
  ...over,
});

function runFallback(providers: EvaluationProviders) {
  return evaluateWithFallback(
    providers,
    (raw, model, source) => validateVerdict(raw, bounty, evidence, cfg, model, source),
    (reason) => policyNeedsReview(evidence, reason)
  );
}

function countingGroq(output: () => Promise<unknown>) {
  const state = { calls: 0 };
  return {
    state,
    provider: {
      model: "groq-test-model",
      run: () => {
        state.calls++;
        return output();
      },
    },
  };
}

test("Gemini success: Groq is never called", async () => {
  const groq = countingGroq(async () => modelOutput());
  const outcome = await runFallback({
    gemini: { model: "gemini-test", run: async () => modelOutput() },
    groq: groq.provider,
  });
  assert.equal(outcome.provider, "gemini");
  assert.equal(outcome.model, "gemini-test");
  assert.equal(groq.state.calls, 0);
  assert.ok(!Number.isNaN(Date.parse(outcome.evaluatedAt)));
});

test("Gemini timeout triggers the Groq fallback", async () => {
  const groq = countingGroq(async () => modelOutput());
  const outcome = await runFallback({
    gemini: {
      model: "gemini-test",
      run: async () => {
        throw Object.assign(new Error("aborted"), { name: "AbortError" });
      },
    },
    groq: groq.provider,
  });
  assert.equal(groq.state.calls, 1);
  assert.equal(outcome.provider, "groq");
});

test("Gemini rate limit triggers the Groq fallback", async () => {
  const groq = countingGroq(async () => modelOutput());
  const outcome = await runFallback({
    gemini: {
      model: "gemini-test",
      run: async () => {
        throw Object.assign(new Error("rate limited"), { status: 429 });
      },
    },
    groq: groq.provider,
  });
  assert.equal(groq.state.calls, 1);
  assert.equal(outcome.provider, "groq");
});

test("Gemini network failure triggers the Groq fallback", async () => {
  const groq = countingGroq(async () => modelOutput());
  const outcome = await runFallback({
    gemini: {
      model: "gemini-test",
      run: async () => {
        throw new Error("fetch failed");
      },
    },
    groq: groq.provider,
  });
  assert.equal(groq.state.calls, 1);
  assert.equal(outcome.provider, "groq");
});

test("Gemini HTTP 408 triggers the Groq fallback", async () => {
  const groq = countingGroq(async () => modelOutput());
  const outcome = await runFallback({
    gemini: {
      model: "gemini-test",
      run: async () => {
        throw Object.assign(new Error("request timeout"), { status: 408 });
      },
    },
    groq: groq.provider,
  });
  assert.equal(groq.state.calls, 1);
  assert.equal(outcome.provider, "groq");
});

for (const status of [409, 425]) {
  test(`Gemini HTTP ${status} is excluded from the fallback: Groq is not called`, async () => {
    const groq = countingGroq(async () => modelOutput());
    const outcome = await runFallback({
      gemini: {
        model: "gemini-test",
        run: async () => {
          throw Object.assign(new Error(`Gemini responded HTTP ${status}`), { status });
        },
      },
      groq: groq.provider,
    });
    assert.equal(groq.state.calls, 0, `HTTP ${status} must not invoke Groq`);
    assert.equal(outcome.provider, "policy");
    assert.equal(outcome.verdict.statusName, "NEEDS_REVIEW");
    assert.match(outcome.verdict.reason, /without a genuine provider outage/i);
  });
}

test("Gemini model-unavailable 404 triggers the Groq fallback", async () => {
  const groq = countingGroq(async () => modelOutput());
  const outcome = await runFallback({
    gemini: {
      model: "gemini-test",
      run: async () => {
        throw Object.assign(
          new Error(
            "models/gemini-2.5-flash is not found for API version v1beta, or is not supported for generateContent."
          ),
          { status: 404 }
        );
      },
    },
    groq: groq.provider,
  });

  assert.equal(groq.state.calls, 1);
  assert.equal(outcome.provider, "groq");
  assert.equal(outcome.verdict.statusName, "APPROVED");
});

test("generic Gemini 404 is terminal: Groq is not called", async () => {
  const groq = countingGroq(async () => modelOutput());
  const outcome = await runFallback({
    gemini: {
      model: "gemini-test",
      run: async () => {
        throw Object.assign(new Error("404 page not found"), { status: 404 });
      },
    },
    groq: groq.provider,
  });

  assert.equal(groq.state.calls, 0);
  assert.equal(outcome.provider, "policy");
  assert.equal(outcome.verdict.statusName, "NEEDS_REVIEW");
  assert.match(outcome.verdict.reason, /without a genuine provider outage/i);
});

test("Gemini model-unavailable 404 with no Groq configured yields NEEDS_REVIEW", async () => {
  const outcome = await runFallback({
    gemini: {
      model: "gemini-test",
      run: async () => {
        throw Object.assign(new Error("model gemini-2.5-flash does not exist"), { status: 404 });
      },
    },
    groq: null,
  });

  assert.equal(outcome.provider, "policy");
  assert.equal(outcome.verdict.statusName, "NEEDS_REVIEW");
  assert.match(outcome.verdict.reason, /no fallback provider/);
});

test("Gemini HTTP 403 is terminal: Groq is not called", async () => {
  const groq = countingGroq(async () => modelOutput());
  const outcome = await runFallback({
    gemini: {
      model: "gemini-test",
      run: async () => {
        throw Object.assign(new Error("permission denied"), { status: 403 });
      },
    },
    groq: groq.provider,
  });

  assert.equal(groq.state.calls, 0);
  assert.equal(outcome.provider, "policy");
  assert.equal(outcome.verdict.statusName, "NEEDS_REVIEW");
});

test("Gemini malformed JSON is not a provider failure: Groq is not called, result is NEEDS_REVIEW", async () => {
  const groq = countingGroq(async () => modelOutput());
  const geminiCfg = {
    geminiModel: "gemini-test",
    geminiTimeoutMs: 1_000,
    geminiMaxRetries: 2,
  } as Config;
  let generateCalls = 0;

  const outcome = await runFallback({
    gemini: {
      model: "gemini-test",
      run: () =>
        evaluateWithGemini(bounty, evidence, geminiCfg, async () => {
          generateCalls++;
          return { text: "{ this is not json" };
        }),
    },
    groq: groq.provider,
  });

  assert.equal(generateCalls, 1, "invalid output must not be retried");
  assert.equal(groq.state.calls, 0, "Groq must not be called for malformed output");
  assert.equal(outcome.provider, "policy");
  assert.equal(outcome.verdict.statusName, "NEEDS_REVIEW");
  assert.match(outcome.verdict.reason, /without a genuine provider outage/i);
});

test("Gemini output failing schema validation: Groq is not called, result is NEEDS_REVIEW", async () => {
  const groq = countingGroq(async () => modelOutput());
  const outcome = await runFallback({
    gemini: { model: "gemini-test", run: async () => modelOutput({ verdict: "MAYBE" }) },
    groq: groq.provider,
  });

  assert.equal(groq.state.calls, 0, "Groq must not be called for schema-invalid output");
  assert.equal(outcome.provider, "policy");
  assert.equal(outcome.verdict.statusName, "NEEDS_REVIEW");
  assert.match(outcome.verdict.reason, /failed schema\/validation/i);
  assert.match(outcome.verdict.reason, /no fallback attempted/i);
});

test("Gemini authentication error is not a genuine outage: Groq is not called", async () => {
  const groq = countingGroq(async () => modelOutput());
  const outcome = await runFallback({
    gemini: {
      model: "gemini-test",
      run: async () => {
        throw Object.assign(new Error("invalid api key"), { status: 401 });
      },
    },
    groq: groq.provider,
  });

  assert.equal(groq.state.calls, 0);
  assert.equal(outcome.provider, "policy");
  assert.equal(outcome.verdict.statusName, "NEEDS_REVIEW");
});

test("a valid Gemini REJECTED is final and Groq is not called", async () => {
  const groq = countingGroq(async () => modelOutput());
  const outcome = await runFallback({
    gemini: { model: "gemini-test", run: async () => modelOutput({ verdict: "REJECTED", confidence: 95 }) },
    groq: groq.provider,
  });
  assert.equal(outcome.provider, "gemini");
  assert.equal(outcome.verdict.statusName, "REJECTED");
  assert.equal(groq.state.calls, 0);
});

test("Gemini fails, Groq succeeds: normalized result passes existing validation", async () => {
  const outcome = await runFallback({
    gemini: {
      model: "gemini-test",
      run: async () => {
        throw Object.assign(new Error("service unavailable"), { status: 503 });
      },
    },
    groq: { model: "groq-test-model", run: async () => modelOutput() },
  });

  assert.equal(outcome.provider, "groq");
  assert.equal(outcome.model, "groq-test-model");
  assert.equal(outcome.verdict.status, 1);
  assert.equal(outcome.verdict.statusName, "APPROVED");
  assert.equal(outcome.verdict.source, "groq");
  assert.equal(outcome.verdict.confidenceBps, 9200);
  assert.equal(outcome.verdict.score, 88);
  assert.equal(outcome.verdict.evidenceSummary, "PR shows passing tests and an MIT license.");
  assert.equal(outcome.verdict.criteria.length, 1);
});

test("both providers fail: result is NEEDS_REVIEW (funds retained for human review)", async () => {
  const outcome = await runFallback({
    gemini: {
      model: "gemini-test",
      run: async () => {
        throw Object.assign(new Error("timeout"), { name: "TimeoutError" });
      },
    },
    groq: {
      model: "groq-test-model",
      run: async () => {
        throw Object.assign(new Error("bad gateway"), { status: 502 });
      },
    },
  });

  assert.equal(outcome.provider, "policy");
  assert.equal(outcome.verdict.status, 3);
  assert.equal(outcome.verdict.statusName, "NEEDS_REVIEW");
  assert.equal(outcome.verdict.confidenceBps, 0);
  assert.equal(outcome.verdict.score, 0);
  assert.match(outcome.verdict.reason, /Both AI providers failed/);
});

test("Gemini fails with no Groq configured: result is NEEDS_REVIEW", async () => {
  const outcome = await runFallback({
    gemini: {
      model: "gemini-test",
      run: async () => {
        throw new Error("fetch failed");
      },
    },
    groq: null,
  });
  assert.equal(outcome.provider, "policy");
  assert.equal(outcome.verdict.statusName, "NEEDS_REVIEW");
  assert.match(outcome.verdict.reason, /no fallback provider/);
});

test("Groq malformed JSON: result is NEEDS_REVIEW", async () => {
  const groqCfg = {
    groqApiKey: "gsk_test",
    groqModel: "groq-test-model",
    groqTimeoutMs: 5_000,
    groqMaxRetries: 0,
  } as Config;
  const fetchImpl = (async () =>
    new Response(JSON.stringify({ choices: [{ message: { content: "not json at all" } }] }), {
      status: 200,
    })) as unknown as typeof fetch;

  const outcome = await runFallback({
    gemini: {
      model: "gemini-test",
      run: async () => {
        throw Object.assign(new Error("unavailable"), { status: 503 });
      },
    },
    groq: { model: "groq-test-model", run: () => evaluateWithGroq(bounty, evidence, groqCfg, fetchImpl) },
  });
  assert.equal(outcome.provider, "policy");
  assert.equal(outcome.verdict.statusName, "NEEDS_REVIEW");
});

test("Groq invalid verdict: validation rejects it and the result is NEEDS_REVIEW", async () => {
  const outcome = await runFallback({
    gemini: {
      model: "gemini-test",
      run: async () => {
        throw Object.assign(new Error("rate limited"), { status: 429 });
      },
    },
    groq: { model: "groq-test-model", run: async () => modelOutput({ verdict: "MAYBE" }) },
  });
  assert.equal(outcome.provider, "policy");
  assert.equal(outcome.verdict.statusName, "NEEDS_REVIEW");
  assert.match(outcome.verdict.reason, /invalid verdict/i);
});

test("Groq score is clamped to 0-100 by the shared validator", async () => {
  const providers = (score: number): EvaluationProviders => ({
    gemini: {
      model: "gemini-test",
      run: async () => {
        throw Object.assign(new Error("down"), { status: 500 });
      },
    },
    groq: { model: "groq-test-model", run: async () => modelOutput({ score }) },
  });

  const high = await runFallback(providers(150));
  assert.equal(high.provider, "groq");
  assert.equal(high.verdict.score, 100);

  const low = await runFallback(providers(-20));
  assert.equal(low.provider, "groq");
  assert.equal(low.verdict.score, 0);
});

test("provider metadata is persisted in the evaluation record", async () => {
  const outcome = await runFallback({
    gemini: {
      model: "gemini-test",
      run: async () => {
        throw Object.assign(new Error("unavailable"), { status: 503 });
      },
    },
    groq: { model: "groq-test-model", run: async () => modelOutput() },
  });

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "acj-provider-"));
  const store = new Store(dir);
  await store.load();

  const record: ProcessedRecord = {
    bountyId: "1",
    developer: bounty.developer,
    statusName: outcome.verdict.statusName,
    confidenceBps: outcome.verdict.confidenceBps,
    score: outcome.verdict.score,
    evidenceHash: outcome.verdict.evidenceHash,
    reason: outcome.verdict.reason,
    model: outcome.model,
    source: outcome.verdict.source,
    provider: outcome.provider,
    evaluatedAt: outcome.evaluatedAt,
    evidenceSummary: outcome.verdict.evidenceSummary,
    workTxHash: "0xabc",
    verdictTxHash: "0xdef",
    processedAt: new Date().toISOString(),
  };
  await store.markProcessed("0xabc:0", record);

  const restarted = new Store(dir);
  const loaded = await restarted.load();
  const saved = loaded.processed["0xabc:0"];
  assert.equal(saved.provider, "groq");
  assert.equal(saved.model, "groq-test-model");
  assert.equal(saved.evaluatedAt, outcome.evaluatedAt);
  assert.equal(saved.evidenceSummary, outcome.verdict.evidenceSummary);
});

function pendingWork(key: string, logIndex: number): PendingWork {
  return {
    key,
    bountyId: "1",
    developer: bounty.developer,
    evidenceURI: bounty.evidenceURI,
    txHash: "0xterm",
    logIndex,
    blockNumber: 100,
    attempts: 0,
    nextAttemptAt: new Date(0).toISOString(),
    lastError: "",
    enqueuedAt: new Date(0).toISOString(),
  };
}

test("terminal NEEDS_REVIEW outcomes are marked processed and survive a restart", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "acj-terminal-"));
  const geminiCfg = { geminiModel: "gemini-test", geminiTimeoutMs: 1_000, geminiMaxRetries: 0 } as Config;

  const cases: Array<{ name: string; key: string; logIndex: number; run: () => Promise<unknown> }> = [
    {
      name: "malformed Gemini output",
      key: "0xterm:0",
      logIndex: 0,
      run: () => evaluateWithGemini(bounty, evidence, geminiCfg, async () => ({ text: "not json" })),
    },
    {
      name: "schema validation failure",
      key: "0xterm:1",
      logIndex: 1,
      run: async () => modelOutput({ score: "high" }),
    },
    {
      name: "non-retryable provider error (409)",
      key: "0xterm:2",
      logIndex: 2,
      run: async () => {
        throw Object.assign(new Error("conflict"), { status: 409 });
      },
    },
  ];

  const store = new Store(dir);
  await store.load();

  for (const c of cases) {
    const outcome = await runFallback({
      gemini: { model: "gemini-test", run: c.run },
      groq: null,
    });
    assert.equal(outcome.provider, "policy", c.name);
    assert.equal(outcome.verdict.statusName, "NEEDS_REVIEW", c.name);

    await store.enqueuePending(pendingWork(c.key, c.logIndex));
    assert.equal(store.hasPending(c.key), true, c.name);
    await store.markProcessed(c.key, {
      bountyId: "1",
      developer: bounty.developer,
      statusName: outcome.verdict.statusName,
      confidenceBps: outcome.verdict.confidenceBps,
      score: outcome.verdict.score,
      evidenceHash: outcome.verdict.evidenceHash,
      reason: outcome.verdict.reason,
      model: outcome.model,
      source: outcome.verdict.source,
      provider: outcome.provider,
      evaluatedAt: outcome.evaluatedAt,
      workTxHash: "0xterm",
      verdictTxHash: "0xtermv",
      processedAt: new Date().toISOString(),
    });
  }

  assert.equal(store.pendingCount(), 0, "terminal verdicts must leave the pending queue");

  const restarted = new Store(dir);
  const loaded = await restarted.load();
  assert.equal(Object.keys(loaded.pending).length, 0, "nothing may remain pending after restart");
  for (const c of cases) {
    assert.equal(loaded.processed[c.key].statusName, "NEEDS_REVIEW", c.name);
    assert.equal(loaded.processed[c.key].provider, "policy", c.name);
  }
});
