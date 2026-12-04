import { strict as assert } from "node:assert";
import { test } from "node:test";
import { backoffDelayMs, isRetryableGeminiError } from "../src/retry";

test("backoffDelayMs grows exponentially and caps at maxMs", () => {
  assert.equal(backoffDelayMs(0, 1_000, 60_000), 1_000);
  assert.equal(backoffDelayMs(1, 1_000, 60_000), 2_000);
  assert.equal(backoffDelayMs(5, 1_000, 60_000), 32_000);
  assert.equal(backoffDelayMs(6, 1_000, 60_000), 60_000);
  assert.equal(backoffDelayMs(50, 1_000, 60_000), 60_000);
  assert.equal(backoffDelayMs(-3, 1_000, 60_000), 1_000);
});

test("isRetryableGeminiError retries transient failures", () => {
  for (const status of [429, 500, 502, 503, 504]) {
    assert.equal(isRetryableGeminiError(Object.assign(new Error("boom"), { status })), true, String(status));
  }
  assert.equal(isRetryableGeminiError(new Error("fetch failed")), true);
  assert.equal(isRetryableGeminiError(new Error("ETIMEDOUT")), true);
  assert.equal(isRetryableGeminiError(Object.assign(new Error("x"), { name: "AbortError" })), true);
  assert.equal(isRetryableGeminiError(new Error("Request timeout after 30000ms")), true);
});

test("isRetryableGeminiError fails fast on configuration errors", () => {
  for (const status of [400, 401, 403, 404]) {
    assert.equal(isRetryableGeminiError(Object.assign(new Error("bad"), { status })), false, String(status));
  }
  assert.equal(isRetryableGeminiError(new Error("API key not valid")), false);
  assert.equal(isRetryableGeminiError(new Error("Gemini returned non-JSON output: {")), false);
  assert.equal(isRetryableGeminiError(null), false);
});
