/// Exponential backoff with an upper bound. `attempts` is the number of failures already
/// recorded for an item (0 for the first retry), so delay = base * 2^attempts.
export function backoffDelayMs(attempts: number, baseMs: number, maxMs: number): number {
  const safeAttempts = Math.max(0, Math.min(Math.floor(attempts), 30));
  const raw = baseMs * 2 ** safeAttempts;
  return Math.min(maxMs, Math.max(0, Math.round(raw)));
}

const RETRYABLE_STATUS = new Set([408, 409, 425, 429, 500, 502, 503, 504]);

/// Classifies AI-provider/network failures. Only transient conditions are retried; auth,
/// bad-request and schema errors fail fast so a misconfiguration is visible immediately.
export function isRetryableProviderError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { status?: unknown; code?: unknown; name?: unknown; message?: unknown };

  if (typeof e.status === "number" && RETRYABLE_STATUS.has(e.status)) return true;
  if (typeof e.code === "string" && RETRYABLE_STATUS.has(Number(e.code))) return true;

  const name = typeof e.name === "string" ? e.name : "";
  if (name === "AbortError" || name === "TimeoutError") return true;

  const message = typeof e.message === "string" ? e.message : String(err);
  return /\b(?:408|409|425|429|500|502|503|504)\b|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EAI_AGAIN|ENOTFOUND|fetch failed|network error|socket hang up|socket error|timed? ?out|aborted/i.test(
    message
  );
}

/// Backwards-compatible name; the classification is provider-agnostic.
export const isRetryableGeminiError = isRetryableProviderError;
