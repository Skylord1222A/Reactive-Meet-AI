"use client";

import { useState } from "react";
import { BrowserProvider, Contract } from "ethers";
import { ADDRESSES, BASESCAN, CHAIN_ID, ESCROW_ABI } from "@/lib/contracts";
import { BOUNTY_STATUS, VERDICT_STATUS, fmtDate, fmtRelative, fmtUsdc, shortAddr } from "@/lib/format";
import type { BountyRow, VerdictRow } from "@/lib/contracts";

export function BountyCard({
  bounty,
  verdict,
  verdictTxHash,
  account,
  chainId,
  onChanged,
}: {
  bounty: BountyRow;
  verdict?: VerdictRow;
  verdictTxHash?: string;
  account: string;
  chainId: number;
  onChanged: () => void;
}) {
  const [evidence, setEvidence] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const status = BOUNTY_STATUS[bounty.status] ?? BOUNTY_STATUS[0];
  const verdictMeta = verdict ? VERDICT_STATUS[verdict.status] : null;
  const isCreator = account !== "" && bounty.creator.toLowerCase() === account.toLowerCase();

  async function runAction(action: (escrow: Contract) => Promise<unknown>): Promise<boolean> {
    setError("");
    if (!window.ethereum) {
      setError("No wallet detected");
      return false;
    }
    if (chainId !== CHAIN_ID) {
      setError("Switch to Base Sepolia");
      return false;
    }
    setBusy(true);
    try {
      const provider = new BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      const escrow = new Contract(ADDRESSES.baseSepolia.bountyEscrow, ESCROW_ABI, signer);
      const tx = (await action(escrow)) as { wait: () => Promise<unknown> };
      await tx.wait();
      onChanged();
      return true;
    } catch (err: any) {
      setError(err?.shortMessage || err?.message || "Transaction failed");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function submitWork(e: React.FormEvent) {
    e.preventDefault();
    if (evidence.trim() === "") return setError("Provide a link or text describing the work");
    const ok = await runAction((escrow) => escrow.submitWork(bounty.id, evidence.trim()));
    if (ok) setEvidence("");
  }

  const evidenceIsUrl = /^https?:\/\//i.test(bounty.evidenceURI);

  return (
    <article className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-slate-500">#{bounty.id}</span>
            <h3 className="text-base font-semibold">{bounty.title}</h3>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            by <span className="font-mono">{shortAddr(bounty.creator)}</span> · deadline{" "}
            {fmtDate(bounty.deadline)} ({fmtRelative(bounty.deadline)})
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-indigo-400/30 bg-indigo-500/10 px-3 py-1 text-xs font-semibold text-indigo-200">
            {fmtUsdc(bounty.reward)} USDC
          </span>
          <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${status.className}`}>
            {status.label}
          </span>
        </div>
      </header>

      <details className="mt-3 text-sm text-slate-300">
        <summary className="cursor-pointer text-slate-400 hover:text-slate-200">Rubric</summary>
        <p className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-950/50 p-3">{bounty.rubric}</p>
      </details>

      {bounty.developer !== "0x0000000000000000000000000000000000000000" && (
        <div className="mt-3 rounded-lg bg-slate-950/40 p-3 text-sm">
          <p className="text-xs uppercase tracking-wide text-slate-500">Submission</p>
          <p className="mt-1 text-slate-300">
            by <span className="font-mono">{shortAddr(bounty.developer)}</span>
          </p>
          {evidenceIsUrl ? (
            <a
              href={bounty.evidenceURI}
              target="_blank"
              rel="noreferrer"
              className="mt-1 block truncate text-indigo-300 underline decoration-indigo-500/40 hover:text-indigo-200"
            >
              {bounty.evidenceURI}
            </a>
          ) : (
            <p className="mt-1 whitespace-pre-wrap text-slate-300">{bounty.evidenceURI}</p>
          )}
        </div>
      )}

      {verdict && verdictMeta && (
        <div className="mt-3 rounded-lg border border-white/10 bg-slate-950/50 p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${verdictMeta.className}`}>
              {verdictMeta.label}
            </span>
            <span className="text-xs text-slate-400">
              confidence {(verdict.confidenceBps / 100).toFixed(0)}% · evaluator{" "}
              <span className="font-mono">{shortAddr(verdict.evaluator)}</span>
            </span>
          </div>
          <p className="mt-2 whitespace-pre-wrap text-slate-300">{verdict.reason}</p>
          <p className="mt-2 font-mono text-[11px] text-slate-500">
            evidenceHash {verdict.evidenceHash.slice(0, 18)}… · recorded {fmtDate(verdict.recordedAt)}
          </p>
          {verdictTxHash && (
            <a
              href={`${BASESCAN}/tx/${verdictTxHash}`}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-block text-xs text-indigo-300 hover:text-indigo-200"
            >
              Verdict tx on BaseScan ↗
            </a>
          )}
        </div>
      )}

      {bounty.status === 0 && (
        <form onSubmit={submitWork} className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input
            value={evidence}
            onChange={(e) => setEvidence(e.target.value)}
            placeholder="Evidence: https://… or a short description"
            className="flex-1 rounded-lg border border-white/10 bg-slate-950/60 px-3 py-2 text-sm outline-none focus:border-indigo-400/60"
          />
          <button
            type="submit"
            disabled={busy || !account}
            className="rounded-lg bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-900 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busy ? "Submitting…" : "Submit work"}
          </button>
        </form>
      )}
      {bounty.status === 0 && isCreator && (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => runAction((escrow) => escrow.cancelBounty(bounty.id))}
            disabled={busy || !account}
            className="rounded-lg border border-white/10 px-4 py-2 text-sm font-semibold text-slate-300 transition hover:border-rose-400/40 hover:text-rose-200 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busy ? "Working…" : "Cancel & refund"}
          </button>
        </div>
      )}

      {bounty.status === 3 && (
        <div className="mt-3 rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-sm">
          <p className="text-amber-200/90">
            Locked for human review. The creator can pay the developer at any time, or refund themselves
            after the 7-day review period. No other address can release these funds.
          </p>
          {isCreator && (
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => runAction((escrow) => escrow.resolveLocked(bounty.id, true))}
                disabled={busy || !account}
                className="rounded-lg bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-900 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                Pay developer
              </button>
              <button
                type="button"
                onClick={() => runAction((escrow) => escrow.resolveLocked(bounty.id, false))}
                disabled={busy || !account}
                className="rounded-lg border border-white/10 px-4 py-2 text-sm font-semibold text-slate-300 transition hover:border-amber-400/40 hover:text-amber-200 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Refund creator
              </button>
            </div>
          )}
        </div>
      )}

      {error && <p className="mt-2 text-sm text-rose-300">{error}</p>}
    </article>
  );
}
