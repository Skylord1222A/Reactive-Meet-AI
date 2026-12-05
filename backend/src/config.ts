import path from "node:path";
import dotenv from "dotenv";
import { DEFAULT_CORS_ORIGINS } from "./api";

dotenv.config({ path: path.resolve(__dirname, "..", "..", ".env") });
dotenv.config();

export interface Config {
  baseRpcUrl: string;
  chainId: number;
  registryAddress: string;
  escrowAddress: string;
  usdcAddress: string;
  evaluatorPrivateKey: string;
  relayerPrivateKey: string;
  geminiApiKey: string;
  geminiModel: string;
  geminiTimeoutMs: number;
  geminiMaxRetries: number;
  groqApiKey: string;
  groqModel: string;
  groqTimeoutMs: number;
  groqMaxRetries: number;
  mockAi: boolean;
  startBlock: number | null;
  pollIntervalMs: number;
  blockChunkSize: number;
  retryBaseMs: number;
  retryMaxMs: number;
  evidenceTimeoutMs: number;
  evidenceMaxBytes: number;
  minApprovalConfidenceBps: number;
  signatureTtlSeconds: number;
  corsOrigins: readonly string[];
  adminApiToken: string;
  dataDir: string;
  port: number;
}

function required(name: string): string {
  const value = process.env[name];
  if (!value || value.trim() === "") {
    throw new Error(`missing environment variable ${name}`);
  }
  return value.trim();
}

function nonNegativeInt(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  if (!/^\d+$/.test(raw)) throw new Error(`${name} must be a non-negative integer`);
  return Number(raw);
}

function csvList(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
}

export function loadConfig(): Config {
  const baseRpcUrl = process.env.BASE_SEPOLIA_RPC_URL?.trim() || "https://sepolia.base.org";
  const startBlockRaw = process.env.START_BLOCK?.trim();
  if (startBlockRaw && !/^\d+$/.test(startBlockRaw)) {
    throw new Error("START_BLOCK must be a block number");
  }

  const mockAi = process.env.MOCK_AI === "1";
  const geminiApiKey = process.env.GEMINI_API_KEY?.trim() || "";
  if (!mockAi && geminiApiKey === "") {
    throw new Error("GEMINI_API_KEY is required unless MOCK_AI=1");
  }

  const corsOrigins = csvList(process.env.CORS_ORIGINS);
  if (corsOrigins.length === 0) corsOrigins.push(...DEFAULT_CORS_ORIGINS);

  const dataDirRaw = process.env.DATA_DIR?.trim();

  const evaluatorPrivateKey = required("EVALUATOR_PRIVATE_KEY");
  const relayerPrivateKey = process.env.RELAYER_PRIVATE_KEY?.trim() || evaluatorPrivateKey;

  const retryBaseMs = nonNegativeInt("RETRY_BASE_MS", 15_000);
  const retryMaxMs = nonNegativeInt("RETRY_MAX_MS", 600_000);
  if (retryMaxMs < retryBaseMs) throw new Error("RETRY_MAX_MS must be >= RETRY_BASE_MS");

  const geminiTimeoutMs = nonNegativeInt("GEMINI_TIMEOUT_MS", 30_000);
  if (geminiTimeoutMs < 1_000) throw new Error("GEMINI_TIMEOUT_MS must be at least 1000");

  const groqTimeoutMs = nonNegativeInt("GROQ_TIMEOUT_MS", 30_000);
  if (groqTimeoutMs < 1_000) throw new Error("GROQ_TIMEOUT_MS must be at least 1000");

  return {
    baseRpcUrl,
    chainId: Number(process.env.CHAIN_ID || 84532),
    registryAddress: required("VERDICT_REGISTRY_ADDRESS"),
    escrowAddress: required("BOUNTY_ESCROW_ADDRESS"),
    usdcAddress: process.env.USDC_ADDRESS?.trim() || "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
    evaluatorPrivateKey,
    relayerPrivateKey,
    geminiApiKey,
    geminiModel: process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash",
    geminiTimeoutMs,
    geminiMaxRetries: nonNegativeInt("GEMINI_MAX_RETRIES", 2),
    // Empty key or model disables the fallback; the backend logs this at startup.
    groqApiKey: process.env.GROQ_API_KEY?.trim() || "",
    groqModel: process.env.GROQ_MODEL?.trim() || "",
    groqTimeoutMs,
    groqMaxRetries: nonNegativeInt("GROQ_MAX_RETRIES", 2),
    mockAi,
    startBlock: startBlockRaw ? Number(startBlockRaw) : null,
    pollIntervalMs: Number(process.env.POLL_INTERVAL_MS || 8_000),
    blockChunkSize: Number(process.env.BLOCK_CHUNK_SIZE || 2_000),
    retryBaseMs,
    retryMaxMs,
    evidenceTimeoutMs: Number(process.env.EVIDENCE_TIMEOUT_MS || 10_000),
    evidenceMaxBytes: Number(process.env.EVIDENCE_MAX_BYTES || 262_144),
    minApprovalConfidenceBps: Number(process.env.MIN_APPROVAL_CONFIDENCE_BPS || 7_000),
    signatureTtlSeconds: Number(process.env.SIGNATURE_TTL_SECONDS || 3_600),
    corsOrigins,
    adminApiToken: process.env.ADMIN_API_TOKEN?.trim() || "",
    // DATA_DIR lets a deployment mount a persistent volume anywhere; the default keeps
    // state at backend/data regardless of whether the code runs from src/ or dist/.
    dataDir: dataDirRaw ? path.resolve(dataDirRaw) : path.resolve(__dirname, "..", "data"),
    // Railway (and similar platforms) inject PORT; BACKEND_PORT stays the local override.
    port: Number(process.env.PORT || process.env.BACKEND_PORT || 8787),
  };
}
