import { strict as assert } from "node:assert";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { Store } from "../src/store";
import type { PendingWork, ProcessedRecord } from "../src/types";

function pending(key = "0xabc:1"): PendingWork {
  return {
    key,
    bountyId: "1",
    developer: "0x2222222222222222222222222222222222222222",
    evidenceURI: "https://example.com/pr/42",
    txHash: "0xabc",
    logIndex: 1,
    blockNumber: 100,
    attempts: 0,
    nextAttemptAt: new Date(0).toISOString(),
    lastError: "",
    enqueuedAt: new Date(0).toISOString(),
  };
}

const record: ProcessedRecord = {
  bountyId: "1",
  developer: "0x2222222222222222222222222222222222222222",
  statusName: "APPROVED",
  confidenceBps: 9200,
  score: 91,
  evidenceHash: "0x" + "ab".repeat(32),
  reason: "APPROVED: ok",
  model: "mock",
  source: "mock",
  workTxHash: "0xabc",
  verdictTxHash: "0xdef",
  processedAt: new Date().toISOString(),
};

async function tempDir(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), "acj-store-"));
}

test("pending work survives a restart until it settles", async () => {
  const dir = await tempDir();
  const store = new Store(dir);
  await store.load();

  await store.enqueuePending(pending());
  assert.equal(store.pendingCount(), 1);
  assert.equal(store.hasPending("0xabc:1"), true);

  // Simulate a crash: a brand-new Store must see the queued item.
  const restarted = new Store(dir);
  const loaded = await restarted.load();
  assert.equal(loaded.pending["0xabc:1"].bountyId, "1");
  assert.equal(restarted.pendingDue(Date.now()).length, 1);
});

test("failed attempts back off and stay queued", async () => {
  const dir = await tempDir();
  const store = new Store(dir);
  await store.load();
  await store.enqueuePending(pending());

  const later = new Date(Date.now() + 60_000).toISOString();
  await store.recordFailure("0xabc:1", "gemini 503", later);

  const item = store.get().pending["0xabc:1"];
  assert.equal(item.attempts, 1);
  assert.equal(item.lastError, "gemini 503");
  assert.equal(item.nextAttemptAt, later);
  assert.equal(store.pendingDue(Date.now()).length, 0, "not due until the backoff elapses");
  assert.equal(store.pendingDue(Date.parse(later) + 1).length, 1);
});

test("markProcessed removes the pending entry atomically", async () => {
  const dir = await tempDir();
  const store = new Store(dir);
  await store.load();
  await store.enqueuePending(pending());
  await store.markProcessed("0xabc:1", record);

  assert.equal(store.hasPending("0xabc:1"), false);
  assert.equal(store.isProcessed("0xabc:1"), true);

  const restarted = new Store(dir);
  const loaded = await restarted.load();
  assert.equal(Object.keys(loaded.pending).length, 0);
  assert.equal(loaded.processed["0xabc:1"].score, 91);
});

test("store loads state written before the pending queue existed", async () => {
  const dir = await tempDir();
  await fs.writeFile(
    path.join(dir, "state.json"),
    JSON.stringify({ lastBlock: 42, processed: {} }),
    "utf8"
  );
  const store = new Store(dir);
  const loaded = await store.load();
  assert.equal(loaded.lastBlock, 42);
  assert.deepEqual(loaded.pending, {});
});
