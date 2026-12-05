import type { FinalVerdict } from "./types";

export type ProviderName = "gemini" | "groq";

export interface ProviderRun {
  model: string;
  run: () => Promise<unknown>;
}

export interface EvaluationProviders {
  gemini: ProviderRun;
  groq: ProviderRun | null;
}

export interface EvaluationOutcome {
  verdict: FinalVerdict;
  provider: ProviderName | "policy";
  model: string;
  evaluatedAt: string;
}

/// Reuses the single verdict validator for every provider: no provider gets a weaker path.
export type ValidateProviderOutput = (raw: unknown, model: string, source: ProviderName) => FinalVerdict;

/// Must match the class name thrown by gemini.ts for empty/non-JSON output.
const INVALID_OUTPUT_ERROR_NAME = "GeminiInvalidOutputError";

/// The Groq fallback is reserved for genuine provider failures: timeout/abort, network
/// failure, HTTP 408, HTTP 429, and HTTP 5xx. An HTTP 404 is eligible only when its message
/// identifies an unavailable, unsupported, or nonexistent model; generic 404s, 401/403,
/// 409/425, and malformed or schema-invalid output remain terminal and route to human
/// review. A 404 is never retried.
const FALLBACK_HTTP_STATUS = new Set([408, 429]);
const MODEL_UNAVAILABLE_404_PATTERN =
  /\bmodels?\b[\s\S]{0,160}\b(?:not found|not supported|no longer available|does not exist)\b/i;
const FALLBACK_MESSAGE_PATTERN =
  /\b(?:408|429|5\d{2})\b|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EAI_AGAIN|ENOTFOUND|fetch failed|network error|socket hang up|socket error|timed? ?out|aborted/i;

export function isGenuineProviderFailure(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { status?: unknown; code?: unknown; name?: unknown; message?: unknown };

  const name = typeof e.name === "string" ? e.name : "";
  if (name === INVALID_OUTPUT_ERROR_NAME) return false;

  let status: number | null = null;
  if (typeof e.status === "number" && Number.isFinite(e.status)) status = e.status;
  else if (typeof e.code === "number" && Number.isFinite(e.code)) status = e.code;
  else if (typeof e.code === "string" && /^\d{3}$/.test(e.code)) status = Number(e.code);

  const message = typeof e.message === "string" ? e.message : String(err);

  if (status !== null) {
    if (status === 404) return MODEL_UNAVAILABLE_404_PATTERN.test(message);
    return FALLBACK_HTTP_STATUS.has(status) || (status >= 500 && status <= 599);
  }
  if (name === "AbortError" || name === "TimeoutError") return true;

  return FALLBACK_MESSAGE_PATTERN.test(message);
}

function safeMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return raw.replace(/\s+/g, " ").trim().slice(0, 200);
}

/// Gemini first. A valid Gemini verdict — including REJECTED — is final and Groq is never
/// called. Groq is only attempted when Gemini fails with a genuine provider failure.
/// Malformed or schema-invalid Gemini output routes to NEEDS_REVIEW without a fallback.
/// If Groq is called and fails or returns invalid output, the result is NEEDS_REVIEW.
export async function evaluateWithFallback(
  providers: EvaluationProviders,
  validate: ValidateProviderOutput,
  policy: (reason: string) => FinalVerdict,
  log: (message: string) => void = () => {}
): Promise<EvaluationOutcome> {
  const now = () => new Date().toISOString();

  const tryGroq = async (geminiMessage: string): Promise<EvaluationOutcome> => {
    if (!providers.groq) {
      return {
        verdict: policy(`Gemini failed (${geminiMessage}) and no fallback provider is configured.`),
        provider: "policy",
        model: "none",
        evaluatedAt: now(),
      };
    }
    try {
      const raw = await providers.groq.run();
      const verdict = validate(raw, providers.groq.model, "groq");
      log("Groq fallback produced a valid evaluation");
      return { verdict, provider: "groq", model: providers.groq.model, evaluatedAt: now() };
    } catch (groqError) {
      const groqMessage = safeMessage(groqError);
      log(`Groq fallback failed: ${groqMessage}`);
      return {
        verdict: policy(`Both AI providers failed. Gemini: ${geminiMessage}. Groq: ${groqMessage}.`),
        provider: "policy",
        model: "none",
        evaluatedAt: now(),
      };
    }
  };

  let raw: unknown;
  try {
    raw = await providers.gemini.run();
  } catch (geminiError) {
    const message = safeMessage(geminiError);
    if (!isGenuineProviderFailure(geminiError)) {
      log(`gemini failed without a genuine provider outage; routing to review: ${message}`);
      return {
        verdict: policy(
          `Gemini failed without a genuine provider outage (${message}); the fallback is reserved for timeouts, rate limits, 5xx/unavailable service, model unavailability, and network failures. Routed to human review.`
        ),
        provider: "policy",
        model: "none",
        evaluatedAt: now(),
      };
    }
    log(`gemini provider failure, considering Groq fallback: ${message}`);
    return tryGroq(message);
  }

  try {
    const verdict = validate(raw, providers.gemini.model, "gemini");
    return { verdict, provider: "gemini", model: providers.gemini.model, evaluatedAt: now() };
  } catch (validationError) {
    const message = safeMessage(validationError);
    log(`gemini output failed schema/validation; routing to review: ${message}`);
    return {
      verdict: policy(`Gemini returned output that failed schema/validation (${message}); no fallback attempted.`),
      provider: "policy",
      model: "none",
      evaluatedAt: now(),
    };
  }
}
