import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  corsHeaders,
  fullVerdicts,
  isAdminRequest,
  publicHealth,
  publicVerdicts,
  toPublicVerdict,
} from "../src/api";
import type { PersistedState, ProcessedRecord } from "../src/types";

const record = (over: Partial<ProcessedRecord> = {}): ProcessedRecord => ({
  bountyId: "1",
  developer: "0x2222222222222222222222222222222222222222",
  statusName: "APPROVED",
  confidenceBps: 9_500,
  score: 92,
  evidenceHash: "0x" + "ab".repeat(32),
  reason: "sensitive model reasoning",
  model: "gemini-2.5-flash",
  source: "model",
  provider: "gemini",
  evaluatedAt: "2026-12-04T00:00:00.000Z",
  evidenceSummary: "private evidence summary",
  workTxHash: "0x" + "11".repeat(32),
  verdictTxHash: "0x" + "22".repeat(32),
  processedAt: "2026-12-04T00:01:00.000Z",
  ...over,
});

test("public health response exposes only ok", () => {
  const payload = publicHealth();
  assert.deepEqual(payload, { ok: true });
  assert.deepEqual(Object.keys(payload), ["ok"]);
  assert.equal(JSON.stringify(payload), '{"ok":true}');
});

test("CORS reflects only configured origins", () => {
  const allowed = ["https://judge.example.com"];
  assert.equal(
    corsHeaders("https://judge.example.com", allowed)["access-control-allow-origin"],
    "https://judge.example.com"
  );
  assert.equal(
    corsHeaders("https://JUDGE.example.com", allowed)["access-control-allow-origin"],
    "https://JUDGE.example.com"
  );
  assert.equal(corsHeaders("https://evil.example.net", allowed)["access-control-allow-origin"], undefined);
  assert.equal(corsHeaders(undefined, allowed)["access-control-allow-origin"], undefined);
  assert.equal(
    corsHeaders("https://any.example", ["*"])["access-control-allow-origin"],
    "https://any.example"
  );
});

test("admin token accepts bearer or x-admin-token and rejects others", () => {
  const token = "s3cret-admin-token";
  assert.equal(isAdminRequest({ authorization: `Bearer ${token}` }, token), true);
  assert.equal(isAdminRequest({ "x-admin-token": token }, token), true);
  assert.equal(isAdminRequest({ authorization: "Bearer wrong" }, token), false);
  assert.equal(isAdminRequest({}, token), false);
  assert.equal(isAdminRequest({ authorization: `Bearer ${token}` }, ""), false);
});

test("public verdicts omit reasoning, scores and evidence details", () => {
  const state: PersistedState = {
    lastBlock: 10,
    processed: { "0xaa:0": record() },
    pending: {},
  };
  const [entry] = publicVerdicts(state);
  assert.equal(entry.bountyId, "1");
  assert.equal(entry.verdictTxHash, "0x" + "22".repeat(32));
  assert.equal(Object.keys(toPublicVerdict(record())).sort().join(","), "bountyId,processedAt,statusName,verdictTxHash");
  const json = JSON.stringify(entry);
  assert.equal(json.includes("sensitive model reasoning"), false);
  assert.equal(json.includes("private evidence summary"), false);
  assert.equal(json.includes("confidenceBps"), false);
});

test("full verdicts remain available to the admin projection", () => {
  const state: PersistedState = {
    lastBlock: 10,
    processed: { "0xaa:0": record() },
    pending: {},
  };
  const [entry] = fullVerdicts(state);
  assert.equal(entry.reason, "sensitive model reasoning");
  assert.equal(entry.confidenceBps, 9_500);
});

test("verdict lists sort newest first", () => {
  const state: PersistedState = {
    lastBlock: 10,
    processed: {
      "0xaa:0": record({ processedAt: "2026-12-04T00:01:00.000Z" }),
      "0xbb:1": record({ bountyId: "2", processedAt: "2026-12-04T02:00:00.000Z" }),
    },
    pending: {},
  };
  assert.deepEqual(publicVerdicts(state).map((v) => v.bountyId), ["2", "1"]);
});
