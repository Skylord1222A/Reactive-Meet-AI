import { promises as dns } from "node:dns";
import net from "node:net";
import { keccak256, toUtf8Bytes } from "ethers";
import type { Evidence } from "./types";

const MAX_REDIRECTS = 3;

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateIpv6(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized === "::" || normalized === "::1") return true;
  if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true;
  if (normalized.startsWith("fe8") || normalized.startsWith("fe9")) return true;
  if (normalized.startsWith("fea") || normalized.startsWith("feb")) return true;
  const mapped = normalized.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIpv4(mapped[1]);
  return false;
}

async function assertPublicHost(hostname: string): Promise<void> {
  const lowered = hostname.toLowerCase();
  if (
    lowered === "localhost" ||
    lowered.endsWith(".localhost") ||
    lowered.endsWith(".local") ||
    lowered.endsWith(".internal")
  ) {
    throw new Error(`host ${hostname} is not allowed`);
  }
  if (net.isIP(hostname)) {
    if (isPrivateIpv4(hostname) || isPrivateIpv6(hostname)) {
      throw new Error(`address ${hostname} is private`);
    }
    return;
  }
  const records = await dns.lookup(hostname, { all: true, verbatim: true });
  if (records.length === 0) throw new Error(`host ${hostname} did not resolve`);
  for (const record of records) {
    const bad = record.family === 4 ? isPrivateIpv4(record.address) : isPrivateIpv6(record.address);
    if (bad) throw new Error(`host ${hostname} resolves to a private address`);
  }
}

function stripHtml(input: string): string {
  return input
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

async function readBodyCapped(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      chunks.push(value.subarray(0, Math.max(0, value.byteLength - (total - maxBytes))));
      break;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString("utf8");
}

export interface FetchOptions {
  timeoutMs: number;
  maxBytes: number;
}

/// Retrieves the evidence the developer pointed at. HTTPS only, public hosts only,
/// bounded size and time. Returns an "unavailable" record rather than throwing so the
/// verdict can be recorded as NEEDS_REVIEW with a traceable hash of the URI.
export async function fetchEvidence(uri: string, opts: FetchOptions): Promise<Evidence> {
  const trimmed = uri.trim();
  if (!/^https?:\/\//i.test(trimmed)) {
    const text = trimmed.slice(0, 8_000);
    return {
      kind: "inline",
      uri: trimmed,
      text,
      hash: keccak256(toUtf8Bytes(`inline:${text}`)),
      note: "evidence treated as inline text (not a URL)",
    };
  }

  let current = new URL(trimmed);
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (current.protocol !== "https:") {
        throw new Error(`only https evidence URLs are fetched (got ${current.protocol})`);
      }
      await assertPublicHost(current.hostname);

      const res = await fetch(current, {
        redirect: "manual",
        signal: AbortSignal.timeout(opts.timeoutMs),
        headers: {
          "user-agent": "AutonomousComputeJudge/1.0 (buildathon MVP)",
          accept: "text/plain, text/html, application/json;q=0.9, */*;q=0.1",
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        if (!location) throw new Error(`redirect without location (status ${res.status})`);
        current = new URL(location, current);
        continue;
      }
      if (!res.ok) throw new Error(`evidence endpoint returned HTTP ${res.status}`);

      const contentType = (res.headers.get("content-type") || "").toLowerCase();
      const allowed =
        contentType === "" ||
        contentType.includes("text/") ||
        contentType.includes("application/json") ||
        contentType.includes("application/xml");
      if (!allowed) throw new Error(`unsupported content type ${contentType}`);

      const raw = await readBodyCapped(res, opts.maxBytes);
      const text = (contentType.includes("html") ? stripHtml(raw) : raw).trim();
      if (text.length === 0) throw new Error("evidence document was empty");

      return {
        kind: "url",
        uri: current.toString(),
        text,
        hash: keccak256(toUtf8Bytes(text)),
        note: `fetched ${text.length} chars from ${current.hostname}`,
      };
    }
    throw new Error("too many redirects");
  } catch (err) {
    const message = (err as Error).message;
    return {
      kind: "unavailable",
      uri: trimmed,
      text: `Evidence could not be retrieved: ${message}`,
      hash: keccak256(toUtf8Bytes(`unavailable:${trimmed}`)),
      note: message,
    };
  }
}
