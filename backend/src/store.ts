import { promises as fs } from "node:fs";
import path from "node:path";
import type { PendingWork, PersistedState } from "./types";

function emptyState(): PersistedState {
  return { lastBlock: null, processed: {}, pending: {} };
}

function asRecord<T>(value: unknown): Record<string, T> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, T>)
    : {};
}

export class Store {
  private state: PersistedState = emptyState();
  private readonly file: string;

  constructor(dataDir: string) {
    this.file = path.join(dataDir, "state.json");
  }

  async load(): Promise<PersistedState> {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    try {
      const raw = await fs.readFile(this.file, "utf8");
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      this.state = {
        lastBlock: typeof parsed.lastBlock === "number" ? parsed.lastBlock : null,
        processed: asRecord(parsed.processed),
        pending: asRecord(parsed.pending),
      };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
      this.state = emptyState();
    }
    return this.state;
  }

  get(): PersistedState {
    return this.state;
  }

  isProcessed(key: string): boolean {
    return key in this.state.processed;
  }

  hasPending(key: string): boolean {
    return key in this.state.pending;
  }

  pendingCount(): number {
    return Object.keys(this.state.pending).length;
  }

  /// Pending items whose next attempt is due, oldest deadline first.
  pendingDue(nowMs: number): PendingWork[] {
    return Object.values(this.state.pending)
      .filter((item) => {
        const at = Date.parse(item.nextAttemptAt);
        return Number.isNaN(at) || at <= nowMs;
      })
      .sort((a, b) => Date.parse(a.nextAttemptAt) - Date.parse(b.nextAttemptAt));
  }

  /// Durably queues a submission. Called before the scan cursor advances, so a crash
  /// between discovery and judgment cannot lose the event.
  async enqueuePending(work: PendingWork): Promise<void> {
    this.state.pending[work.key] = work;
    await this.save();
  }

  /// Records a failed attempt; `nextAttemptAt` is an ISO timestamp computed by the caller.
  async recordFailure(key: string, message: string, nextAttemptAt: string): Promise<void> {
    const item = this.state.pending[key];
    if (!item) return;
    item.attempts += 1;
    item.lastError = message.slice(0, 400);
    item.nextAttemptAt = nextAttemptAt;
    await this.save();
  }

  async dropPending(key: string): Promise<void> {
    if (!(key in this.state.pending)) return;
    delete this.state.pending[key];
    await this.save();
  }

  /// Marks an event settled and removes it from the pending queue atomically.
  async markProcessed(key: string, record: PersistedState["processed"][string]): Promise<void> {
    this.state.processed[key] = record;
    delete this.state.pending[key];
    await this.save();
  }

  async setLastBlock(block: number): Promise<void> {
    this.state.lastBlock = block;
    await this.save();
  }

  private async save(): Promise<void> {
    const tmp = `${this.file}.tmp`;
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    await fs.writeFile(tmp, JSON.stringify(this.state, null, 2) + "\n", "utf8");
    await fs.rename(tmp, this.file);
  }
}
