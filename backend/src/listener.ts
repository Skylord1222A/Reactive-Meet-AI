import { Interface, type JsonRpcProvider } from "ethers";
import { BOUNTY_ESCROW_ABI } from "./abi";
import type { Config } from "./config";
import { judgeEvent, type JudgeOutcome } from "./judge";
import type { ChainContext } from "./chain";
import { backoffDelayMs } from "./retry";
import type { Store } from "./store";
import type { PendingWork, WorkEvent } from "./types";

const escrowInterface = new Interface(BOUNTY_ESCROW_ABI);

function log(message: string, extra?: Record<string, unknown>) {
  const time = new Date().toISOString();
  console.log(`[${time}] ${message}`, extra ?? "");
}

function parseWorkLogs(
  provider: JsonRpcProvider,
  cfg: Config,
  fromBlock: number,
  toBlock: number
): Promise<WorkEvent[]> {
  return provider
    .getLogs({
      address: cfg.escrowAddress,
      fromBlock,
      toBlock,
      topics: [escrowInterface.getEvent("WorkSubmitted")!.topicHash],
    })
    .then((logs) => {
      const events: WorkEvent[] = [];
      for (const entry of logs) {
        let parsed;
        try {
          parsed = escrowInterface.parseLog(entry);
        } catch {
          continue;
        }
        if (!parsed) continue;
        events.push({
          bountyId: parsed.args.bountyId as bigint,
          developer: parsed.args.developer as string,
          evidenceURI: parsed.args.evidenceURI as string,
          txHash: entry.transactionHash,
          logIndex: entry.index,
          blockNumber: entry.blockNumber,
        });
      }
      return events;
    });
}

export interface ListenerState {
  running: boolean;
  lastPollAt: string | null;
  lastError: string | null;
  processedCount: number;
  retryCount: number;
  pendingCount: number;
}

export class Listener {
  readonly state: ListenerState = {
    running: false,
    lastPollAt: null,
    lastError: null,
    processedCount: 0,
    retryCount: 0,
    pendingCount: 0,
  };
  private stopped = false;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly cfg: Config,
    private readonly chain: ChainContext,
    private readonly store: Store
  ) {
    this.state.pendingCount = store.pendingCount();
  }

  async start(): Promise<void> {
    this.state.running = true;
    const head = await this.chain.provider.getBlockNumber();
    const persisted = this.store.get().lastBlock;
    const start = persisted ?? this.cfg.startBlock ?? head;
    log(
      persisted === null
        ? `listener starting at block ${start} (${this.cfg.startBlock === null ? "latest; set START_BLOCK to backfill" : "START_BLOCK"})`
        : `listener resuming at block ${start}`,
      { pending: this.store.pendingCount() }
    );
    await this.loop(start);
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.state.running = false;
  }

  private async loop(fromBlock: number): Promise<void> {
    let cursor = fromBlock;
    while (!this.stopped) {
      try {
        const head = await this.chain.provider.getBlockNumber();
        this.state.lastPollAt = new Date().toISOString();
        while (cursor < head) {
          if (this.stopped) return;
          const to = Math.min(cursor + this.cfg.blockChunkSize - 1, head);
          await this.processRange(cursor, to);
          // The cursor only moves once every event in the range is durably queued.
          cursor = to + 1;
          await this.store.setLastBlock(to);
        }
        this.state.lastError = null;
      } catch (err) {
        const message = (err as Error).message || String(err);
        this.state.lastError = message;
        log(`listener scan error, retrying in ${this.cfg.pollIntervalMs}ms: ${message}`);
      }

      // Progress the durable queue even when the scan is healthy.
      await this.drainDue();
      await this.delay();
    }
  }

  private delay(): Promise<void> {
    return new Promise((resolve) => {
      this.timer = setTimeout(resolve, this.cfg.pollIntervalMs);
    });
  }

  /// Discovers WorkSubmitted events and enqueues anything not already settled or queued.
  /// Judgment happens separately in drainDue() so a slow/failing judgment never blocks
  /// the scan cursor from advancing.
  private async processRange(fromBlock: number, toBlock: number): Promise<number> {
    const events = await parseWorkLogs(this.chain.provider, this.cfg, fromBlock, toBlock);
    let queued = 0;
    for (const event of events) {
      const key = `${event.txHash}:${event.logIndex}`;
      if (this.store.isProcessed(key) || this.store.hasPending(key)) continue;
      await this.store.enqueuePending(this.toPending(key, event));
      queued++;
    }
    if (queued > 0) {
      log(`found ${queued} WorkSubmitted event(s) in ${fromBlock}-${toBlock}`);
      this.state.pendingCount = this.store.pendingCount();
    }
    return queued;
  }

  private toPending(key: string, event: WorkEvent): PendingWork {
    const now = new Date();
    return {
      key,
      bountyId: event.bountyId.toString(),
      developer: event.developer,
      evidenceURI: event.evidenceURI,
      txHash: event.txHash,
      logIndex: event.logIndex,
      blockNumber: event.blockNumber,
      attempts: 0,
      nextAttemptAt: now.toISOString(),
      lastError: "",
      enqueuedAt: now.toISOString(),
    };
  }

  private async drainDue(): Promise<void> {
    const due = this.store.pendingDue(Date.now());
    for (const work of due) {
      if (this.stopped) return;
      if (this.store.isProcessed(work.key) || !this.store.hasPending(work.key)) continue;
      await this.attempt(work);
    }
  }

  private async attempt(work: PendingWork): Promise<void> {
    const event: WorkEvent = {
      bountyId: BigInt(work.bountyId),
      developer: work.developer,
      evidenceURI: work.evidenceURI,
      txHash: work.txHash,
      logIndex: work.logIndex,
      blockNumber: work.blockNumber,
    };

    let outcome: JudgeOutcome;
    try {
      outcome = await judgeEvent({ cfg: this.cfg, chain: this.chain }, event);
    } catch (err) {
      const message = (err as Error).message || String(err);
      const delay = backoffDelayMs(work.attempts, this.cfg.retryBaseMs, this.cfg.retryMaxMs);
      const next = new Date(Date.now() + delay).toISOString();
      await this.store.recordFailure(work.key, message, next);
      this.state.lastError = message;
      this.state.retryCount++;
      this.state.pendingCount = this.store.pendingCount();
      log(
        `judgment failed for bounty ${work.bountyId} (${work.key}), attempt ${work.attempts + 1}, retrying in ${Math.round(
          delay / 1000
        )}s: ${message}`
      );
      return;
    }

    if (outcome.kind === "recorded") {
      await this.store.markProcessed(work.key, outcome.record);
      this.state.processedCount++;
      this.state.pendingCount = this.store.pendingCount();
      return;
    }

    log(`skipped ${work.key}: ${outcome.reason}`);
    await this.store.markProcessed(work.key, {
      bountyId: work.bountyId,
      developer: work.developer,
      statusName: "NEEDS_REVIEW",
      confidenceBps: 0,
      score: null,
      evidenceHash: "0x" + "0".repeat(64),
      reason: `skipped: ${outcome.reason}`,
      model: "none",
      source: "policy",
      provider: "policy",
      evaluatedAt: new Date().toISOString(),
      workTxHash: work.txHash,
      verdictTxHash: "",
      processedAt: new Date().toISOString(),
    });
    this.state.pendingCount = this.store.pendingCount();
  }
}
