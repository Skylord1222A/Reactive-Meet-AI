import { createHash, timingSafeEqual } from "node:crypto";
import type { IncomingHttpHeaders } from "node:http";
import type { PersistedState, ProcessedRecord } from "./types";

/// Used when CORS_ORIGINS is unset, which matches `next dev` on the default port.
export const DEFAULT_CORS_ORIGINS = ["http://localhost:3000"];

/// Public liveness payload. The unauthenticated endpoint deliberately omits listener
/// state, addresses, pending counts and error strings; keep that detail in logs.
export function publicHealth(): { ok: true } {
  return { ok: true };
}

interface PublicVerdict {
  bountyId: string;
  statusName: string;
  verdictTxHash: string;
  processedAt: string;
}

function headerValue(headers: IncomingHttpHeaders, name: string): string {
  const value = headers[name];
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

export function isOriginAllowed(origin: string | undefined, allowed: readonly string[]): boolean {
  if (!origin) return false;
  return allowed.some((entry) => entry === "*" || entry.toLowerCase() === origin.toLowerCase());
}

/// CORS headers for the current request. Requests without an Origin (curl, server-to-server)
/// get no CORS headers, which is fine; browsers only enforce them for cross-origin calls.
export function corsHeaders(origin: string | undefined, allowed: readonly string[]): Record<string, string> {
  const headers: Record<string, string> = { vary: "Origin" };
  if (isOriginAllowed(origin, allowed)) {
    // Reflect the request origin rather than sending "*", which keeps the header valid
    // for requests that carry credentials.
    headers["access-control-allow-origin"] = origin as string;
    headers["access-control-allow-methods"] = "GET, OPTIONS";
    headers["access-control-allow-headers"] = "Authorization, Content-Type, X-Admin-Token";
    headers["access-control-max-age"] = "600";
  }
  return headers;
}

/// True when the request carries the admin token in `Authorization: Bearer` or
/// `X-Admin-Token`. Compared via SHA-256 digests so the comparison is constant-time and
/// independent of token length. An empty configured token disables admin access entirely.
export function isAdminRequest(headers: IncomingHttpHeaders, token: string): boolean {
  if (token === "") return false;
  const bearer = headerValue(headers, "authorization").replace(/^Bearer\s+/i, "").trim();
  const provided = bearer || headerValue(headers, "x-admin-token").trim();
  if (provided === "") return false;
  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(token).digest();
  return timingSafeEqual(a, b);
}

/// Redacted verdict record for public consumption: enough for the frontend to link the
/// verdict transaction, without model reasoning, scores or evidence summaries.
export function toPublicVerdict(record: ProcessedRecord): PublicVerdict {
  return {
    bountyId: record.bountyId,
    statusName: record.statusName,
    verdictTxHash: record.verdictTxHash,
    processedAt: record.processedAt,
  };
}

export function publicVerdicts(state: PersistedState): Array<PublicVerdict & { eventKey: string }> {
  return Object.entries(state.processed)
    .map(([eventKey, record]) => ({ eventKey, ...toPublicVerdict(record) }))
    .sort((a, b) => (a.processedAt < b.processedAt ? 1 : -1));
}

export function fullVerdicts(state: PersistedState): Array<ProcessedRecord & { eventKey: string }> {
  return Object.entries(state.processed)
    .map(([eventKey, record]) => ({ eventKey, ...record }))
    .sort((a, b) => (a.processedAt < b.processedAt ? 1 : -1));
}
