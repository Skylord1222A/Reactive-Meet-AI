import type { Config } from "./config";
import { hasRecordedVerdict, hasVerdict, readBounty, submitVerdict, type ChainContext } from "./chain";
import { evaluateWithFallback } from "./evaluator";
import { fetchEvidence } from "./evidence";
import { evaluateWithGemini } from "./gemini";
import { evaluateWithGroq } from "./groq";
import { evaluateMock } from "./mock";
import { signVerdict } from "./signer";
import { policyNeedsReview, validateVerdict } from "./validator";
import type { FinalVerdict, ProcessedRecord, WorkEvent } from "./types";

export interface JudgeDeps {
  cfg: Config;
  chain: ChainContext;
}

export type JudgeOutcome =
  | { kind: "recorded"; record: ProcessedRecord }
  | { kind: "skipped"; reason: string };

function log(message: string, extra?: Record<string, unknown>) {
  const time = new Date().toISOString();
  console.log(`[${time}] ${message}`, extra ?? "");
}

/// Full off-chain judgment pipeline for one WorkSubmitted event:
/// read bounty -> retrieve evidence -> model -> validate -> sign -> submit verdict tx.
export async function judgeEvent(deps: JudgeDeps, event: WorkEvent): Promise<JudgeOutcome> {
  const { cfg, chain } = deps;
  const bountyId = event.bountyId;

  const bounty = await readBounty(chain, bountyId);
  if (bounty.creator === "0x0000000000000000000000000000000000000000") {
    return { kind: "skipped", reason: `bounty ${bountyId} not found` };
  }
  if (bounty.status !== 1) {
    return { kind: "skipped", reason: `bounty ${bountyId} is not awaiting review (status ${bounty.status})` };
  }
  if (bounty.developer.toLowerCase() !== event.developer.toLowerCase()) {
    return { kind: "skipped", reason: `developer mismatch for bounty ${bountyId}` };
  }
  if (await hasVerdict(chain, bountyId)) {
    return { kind: "skipped", reason: `verdict already applied for bounty ${bountyId}` };
  }
  if (await hasRecordedVerdict(chain, bountyId)) {
    // The registry tx landed but the Reactive callback has not settled the escrow yet.
    return { kind: "skipped", reason: `verdict already recorded for bounty ${bountyId}` };
  }

  log(`judging bounty ${bountyId}: "${bounty.title}"`, { evidenceURI: bounty.evidenceURI });
  const evidence = await fetchEvidence(bounty.evidenceURI, {
    timeoutMs: cfg.evidenceTimeoutMs,
    maxBytes: cfg.evidenceMaxBytes,
  });
  log(`evidence ${evidence.kind}`, { hash: evidence.hash, note: evidence.note });

  let verdict: FinalVerdict;
  let provider: "gemini" | "groq" | "mock" | "policy";
  let evaluatedAt: string;

  if (cfg.mockAi) {
    verdict = validateVerdict(evaluateMock(bounty, evidence), bounty, evidence, cfg, "mock", "mock");
    provider = "mock";
    evaluatedAt = new Date().toISOString();
  } else {
    const groqEnabled = cfg.groqApiKey !== "" && cfg.groqModel !== "";
    const outcome = await evaluateWithFallback(
      {
        gemini: { model: cfg.geminiModel, run: () => evaluateWithGemini(bounty, evidence, cfg) },
        groq: groqEnabled
          ? { model: cfg.groqModel, run: () => evaluateWithGroq(bounty, evidence, cfg) }
          : null,
      },
      (raw, model, source) => validateVerdict(raw, bounty, evidence, cfg, model, source),
      (reason) => policyNeedsReview(evidence, reason),
      (message) => log(message)
    );
    verdict = outcome.verdict;
    provider = outcome.provider;
    evaluatedAt = outcome.evaluatedAt;
  }

  log(`verdict ${verdict.statusName} (${verdict.confidenceBps} bps)`, {
    provider,
    source: verdict.source,
    criteria: verdict.criteria.length,
  });

  const signed = await signVerdict(verdict, bountyId, cfg, chain.evaluator);
  let tx;
  try {
    tx = await submitVerdict(chain, signed, verdict.reason);
  } catch (err) {
    if (await hasRecordedVerdict(chain, bountyId)) {
      return { kind: "skipped", reason: `verdict already recorded for bounty ${bountyId} (duplicate prevented)` };
    }
    throw err;
  }
  log(`verdict tx submitted ${tx.hash}`, { bountyId: bountyId.toString() });
  const receipt = await tx.wait();
  if (!receipt || receipt.status !== 1) {
    // A crash after an earlier attempt can leave the verdict already on-chain; the registry
    // rejects duplicates, so treat that specific outcome as settled rather than retrying.
    if (await hasRecordedVerdict(chain, bountyId)) {
      return { kind: "skipped", reason: `verdict already recorded for bounty ${bountyId} (duplicate prevented)` };
    }
    throw new Error(`verdict transaction ${tx.hash} did not succeed`);
  }

  const record: ProcessedRecord = {
    bountyId: bountyId.toString(),
    developer: bounty.developer,
    statusName: verdict.statusName,
    confidenceBps: verdict.confidenceBps,
    score: verdict.score,
    evidenceHash: verdict.evidenceHash,
    reason: verdict.reason,
    model: verdict.model,
    source: verdict.source,
    provider,
    evaluatedAt,
    evidenceSummary: verdict.evidenceSummary,
    workTxHash: event.txHash,
    verdictTxHash: tx.hash,
    processedAt: new Date().toISOString(),
  };
  log(`verdict recorded on-chain for bounty ${bountyId}`, { tx: tx.hash, status: verdict.statusName });
  return { kind: "recorded", record };
}
