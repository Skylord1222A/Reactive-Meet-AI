import { GoogleGenAI, Type, type GenerateContentConfig } from "@google/genai";
import type { Config } from "./config";
import { buildEvaluationPrompt } from "./prompt";
import { backoffDelayMs, isRetryableProviderError } from "./retry";
import type { BountyView, Evidence } from "./types";

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    verdict: {
      type: Type.STRING,
      enum: ["APPROVED", "REJECTED", "NEEDS_REVIEW"],
      description: "Final decision for this submission.",
    },
    confidence: {
      type: Type.INTEGER,
      description: "Confidence in the verdict, 0-100.",
    },
    score: {
      type: Type.INTEGER,
      description:
        "Quality score of the submission against the rubric, 0-100. Advisory only: it never changes the verdict.",
    },
    reasoning: {
      type: Type.STRING,
      description: "Concise justification grounded in the rubric and the evidence. Max 600 chars.",
    },
    criteriaResults: {
      type: Type.ARRAY,
      description: "Per-criterion results from the rubric.",
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          met: { type: Type.BOOLEAN },
          note: { type: Type.STRING },
        },
        required: ["name", "met", "note"],
      },
    },
    evidenceSummary: {
      type: Type.STRING,
      description: "Brief summary of what the submitted evidence actually shows.",
    },
  },
  required: ["verdict", "confidence", "score", "reasoning", "criteriaResults", "evidenceSummary"],
  propertyOrdering: ["verdict", "confidence", "score", "reasoning", "criteriaResults", "evidenceSummary"],
};

const RETRY_BASE_MS = 1_000;
const RETRY_MAX_MS = 8_000;

export interface GenerateParams {
  model: string;
  contents: string;
  config: GenerateContentConfig;
}

/// Empty or non-JSON output is an *output* problem, not a provider outage. Tagging it keeps
/// it out of the retry path and out of the Groq fallback (it routes to human review).
export class GeminiInvalidOutputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GeminiInvalidOutputError";
  }
}

export type GenerateFn = (params: GenerateParams) => Promise<{ text?: string }>;

function defaultGenerate(apiKey: string): GenerateFn {
  const ai = new GoogleGenAI({ apiKey });
  return (params) => ai.models.generateContent(params);
}

async function generateOnce(
  generate: GenerateFn,
  bounty: BountyView,
  evidence: Evidence,
  cfg: Config
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.geminiTimeoutMs);
  try {
    const response = await generate({
      model: cfg.geminiModel,
      contents: buildEvaluationPrompt(bounty, evidence),
      config: {
        responseMimeType: "application/json",
        responseSchema: RESPONSE_SCHEMA,
        temperature: 0.2,
        maxOutputTokens: 2_048,
        abortSignal: controller.signal,
      },
    });

    const text = response.text;
    if (!text) throw new GeminiInvalidOutputError("Gemini returned an empty response");
    try {
      return JSON.parse(text);
    } catch {
      throw new GeminiInvalidOutputError(`Gemini returned non-JSON output: ${text.slice(0, 200)}`);
    }
  } finally {
    clearTimeout(timer);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/// Calls Gemini with a JSON response schema and returns the raw parsed object. Transient
/// failures (429/5xx/timeout/network) are retried with a bounded in-process backoff; any
/// other error propagates immediately. Empty/non-JSON output is surfaced as
/// GeminiInvalidOutputError (not retried, not eligible for the Groq fallback). Shape
/// validation happens in validator.ts.
export async function evaluateWithGemini(
  bounty: BountyView,
  evidence: Evidence,
  cfg: Config,
  generate: GenerateFn = defaultGenerate(cfg.geminiApiKey)
): Promise<unknown> {
  const maxAttempts = 1 + Math.max(0, cfg.geminiMaxRetries);
  let lastError: unknown;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await generateOnce(generate, bounty, evidence, cfg);
    } catch (err) {
      lastError = err;
      const retryable = !(err instanceof GeminiInvalidOutputError) && isRetryableProviderError(err);
      if (attempt + 1 >= maxAttempts || !retryable) throw err;
      await sleep(backoffDelayMs(attempt, RETRY_BASE_MS, RETRY_MAX_MS));
    }
  }
  throw lastError;
}
