import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { Config } from "../src/config";
import { evaluateWithGroq, GROQ_ENDPOINT, GroqHttpError } from "../src/groq";
import type { BountyView, Evidence } from "../src/types";

const cfg = {
  groqApiKey: "gsk_test_key",
  groqModel: "groq-test-model",
  groqTimeoutMs: 5_000,
  groqMaxRetries: 0,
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
  rubric: "Tests pass; MIT licensed",
  evidenceURI: "https://example.com/pr/42",
} as BountyView;

const evidence: Evidence = {
  kind: "url",
  uri: "https://example.com/pr/42",
  text: "tests pass, MIT licensed",
  hash: "0x" + "ab".repeat(32),
};

const body = JSON.stringify({
  verdict: "APPROVED",
  confidence: 90,
  score: 87,
  reasoning: "ok",
  criteriaResults: [],
  evidenceSummary: "summary",
});

function okResponse(content: string): Response {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
}

test("calls the OpenAI-compatible endpoint with the configured model and key", async () => {
  let url = "";
  let init: RequestInit = {};
  const fetchImpl = (async (input: string, options: RequestInit) => {
    url = input;
    init = options;
    return okResponse(body);
  }) as unknown as typeof fetch;

  const result = (await evaluateWithGroq(bounty, evidence, cfg, fetchImpl)) as { score: number };
  assert.equal(result.score, 87);
  assert.equal(url, GROQ_ENDPOINT);
  assert.equal(new Headers(init.headers).get("authorization"), "Bearer gsk_test_key");

  const sent = JSON.parse(String(init.body)) as {
    model: string;
    response_format: { type: string };
    messages: Array<{ role: string; content: string }>;
  };
  assert.equal(sent.model, "groq-test-model");
  assert.equal(sent.response_format.type, "json_object");
  const userMessage = sent.messages.find((m) => m.role === "user")!;
  assert.match(userMessage.content, /Tests pass; MIT licensed/);
  assert.match(userMessage.content, /tests pass, MIT licensed/);
});

test("rejects malformed JSON content", async () => {
  const fetchImpl = (async () => okResponse("not json")) as unknown as typeof fetch;
  await assert.rejects(evaluateWithGroq(bounty, evidence, cfg, fetchImpl), /non-JSON/);
});

test("rejects an empty completion", async () => {
  const fetchImpl = (async () =>
    new Response(JSON.stringify({ choices: [] }), { status: 200 })) as unknown as typeof fetch;
  await assert.rejects(evaluateWithGroq(bounty, evidence, cfg, fetchImpl), /empty response/);
});

test("surfaces rate limits as retryable HTTP errors", async () => {
  const fetchImpl = (async () => new Response("rate limited", { status: 429 })) as unknown as typeof fetch;
  await assert.rejects(evaluateWithGroq(bounty, evidence, cfg, fetchImpl), (err) => {
    assert.ok(err instanceof GroqHttpError);
    assert.equal((err as GroqHttpError).status, 429);
    return true;
  });
});

test("retries a transient 503 before succeeding", async () => {
  let calls = 0;
  const fetchImpl = (async () => {
    calls++;
    return calls === 1 ? new Response("unavailable", { status: 503 }) : okResponse(body);
  }) as unknown as typeof fetch;

  const result = (await evaluateWithGroq(bounty, evidence, { ...cfg, groqMaxRetries: 1 }, fetchImpl)) as {
    verdict: string;
  };
  assert.equal(calls, 2);
  assert.equal(result.verdict, "APPROVED");
});

test("aborts a hung request at the configured timeout", async () => {
  const fetchImpl = ((_url: string, init: RequestInit) =>
    new Promise((_resolve, reject) => {
      init.signal?.addEventListener("abort", () =>
        reject(Object.assign(new Error("aborted"), { name: "AbortError" }))
      );
    })) as unknown as typeof fetch;

  const started = Date.now();
  await assert.rejects(evaluateWithGroq(bounty, evidence, { ...cfg, groqTimeoutMs: 50 }, fetchImpl));
  assert.ok(Date.now() - started < 2_000, "timeout should fire quickly");
});
