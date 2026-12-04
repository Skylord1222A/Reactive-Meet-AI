"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BountyCard } from "@/components/BountyCard";
import { CreateBountyForm } from "@/components/CreateBountyForm";
import {
  ADDRESSES,
  BACKEND_URL,
  BASESCAN,
  CHAIN_HEX,
  CHAIN_ID,
  PUBLIC_RPC,
  REACTSCAN,
  isConfigured,
  loadBackendTxHashes,
  loadBounties,
  loadVerdicts,
  type BountyRow,
  type VerdictRow,
} from "@/lib/contracts";
import { shortAddr } from "@/lib/format";

const PIPELINE = [
  "Creator escrows USDC (Base Sepolia)",
  "WorkSubmitted event",
  "Node service → Gemini verdict",
  "Evaluator signs → VerdictRecorded",
  "Reactive Lasna → callback → payout",
];

export default function Home() {
  const [account, setAccount] = useState("");
  const [chainId, setChainId] = useState(0);
  const [bounties, setBounties] = useState<BountyRow[]>([]);
  const [verdicts, setVerdicts] = useState<Record<number, VerdictRow>>({});
  const [txHashes, setTxHashes] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    if (!isConfigured) {
      setLoading(false);
      return;
    }
    try {
      setError("");
      const rows = await loadBounties();
      setBounties(rows);
      const [v, tx] = await Promise.all([
        loadVerdicts(rows.map((r) => r.id)),
        loadBackendTxHashes(),
      ]);
      setVerdicts(v);
      setTxHashes(tx);
    } catch (err: any) {
      setError(err?.shortMessage || err?.message || "Failed to read contracts");
    } finally {
      setLoading(false);
    }
  }, []);

  const syncAccount = useCallback(async () => {
    if (!window.ethereum) return;
    const accounts = (await window.ethereum.request({ method: "eth_accounts" })) as string[];
    setAccount(accounts[0] || "");
    const hex = (await window.ethereum.request({ method: "eth_chainId" })) as string;
    setChainId(Number.parseInt(hex, 16));
  }, []);

  useEffect(() => {
    void syncAccount();
    void refresh();
    const interval = setInterval(() => void refresh(), 12_000);
    const onAccounts = (...args: any[]) => setAccount((args[0]?.[0] as string) || "");
    const onChain = (...args: any[]) => setChainId(Number.parseInt(args[0] as string, 16));
    window.ethereum?.on?.("accountsChanged", onAccounts);
    window.ethereum?.on?.("chainChanged", onChain);
    return () => {
      clearInterval(interval);
      window.ethereum?.removeListener?.("accountsChanged", onAccounts);
      window.ethereum?.removeListener?.("chainChanged", onChain);
    };
  }, [refresh, syncAccount]);

  async function connect() {
    if (!window.ethereum) {
      setError("Install MetaMask or another browser wallet");
      return;
    }
    try {
      const accounts = (await window.ethereum.request({ method: "eth_requestAccounts" })) as string[];
      setAccount(accounts[0] || "");
      await syncAccount();
    } catch (err: any) {
      setError(err?.message || "Connection rejected");
    }
  }

  async function switchNetwork() {
    if (!window.ethereum) return;
    try {
      await window.ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: CHAIN_HEX }],
      });
    } catch (err: any) {
      if (err?.code === 4902) {
        await window.ethereum.request({
          method: "wallet_addEthereumChain",
          params: [
            {
              chainId: CHAIN_HEX,
              chainName: "Base Sepolia",
              rpcUrls: [PUBLIC_RPC],
              blockExplorerUrls: [BASESCAN],
              nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
            },
          ],
        });
      }
    }
    await syncAccount();
  }

  const onWrongChain = account !== "" && chainId !== 0 && chainId !== CHAIN_ID;

  return (
    <main className="mx-auto max-w-6xl px-5 py-10">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-indigo-300">
            Reactive Meets AI · Buildathon MVP
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
            Autonomous Compute Judge
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-400">
            Bounties escrowed in USDC on Base Sepolia. A Node service has Gemini evaluate
            submissions against the on-chain rubric, an evaluator key signs the verdict, and
            Reactive Lasna triggers cross-chain settlement.
          </p>
        </div>

        <div className="flex flex-col items-end gap-2">
          {account ? (
            <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2 text-right">
              <p className="font-mono text-sm">{shortAddr(account)}</p>
              <p className="text-xs text-slate-400">
                {chainId === CHAIN_ID ? "Base Sepolia" : `chain ${chainId || "?"}`}
              </p>
            </div>
          ) : (
            <button
              onClick={connect}
              className="rounded-xl bg-white px-4 py-2 text-sm font-semibold text-slate-900 transition hover:bg-slate-200"
            >
              Connect wallet
            </button>
          )}
          {onWrongChain && (
            <button
              onClick={switchNetwork}
              className="rounded-lg border border-amber-400/40 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-400/10"
            >
              Switch to Base Sepolia
            </button>
          )}
          <div className="flex gap-3 text-xs">
            {isConfigured && (
              <>
                <Link className="text-slate-400 hover:text-white" href={`${BASESCAN}/address/${ADDRESSES.baseSepolia.bountyEscrow}`} target="_blank">
                  Escrow ↗
                </Link>
                <Link className="text-slate-400 hover:text-white" href={`${REACTSCAN}/address/${ADDRESSES.lasna.verdictReactive}`} target="_blank">
                  Reactive contract ↗
                </Link>
              </>
            )}
            <Link className="text-slate-400 hover:text-white" href={`${BACKEND_URL}/health`} target="_blank">
              Judge service ↗
            </Link>
          </div>
        </div>
      </header>

      <ol className="mt-8 grid gap-2 text-xs text-slate-400 sm:grid-cols-5">
        {PIPELINE.map((step, i) => (
          <li key={step} className="rounded-lg border border-white/10 bg-white/[0.02] p-3">
            <span className="mr-1 font-mono text-indigo-300">{i + 1}.</span>
            {step}
          </li>
        ))}
      </ol>

      {!isConfigured && (
        <section className="mt-8 rounded-2xl border border-amber-400/30 bg-amber-400/5 p-5 text-sm text-amber-200">
          <p className="font-semibold">Contracts not configured yet</p>
          <p className="mt-1 text-amber-200/80">
            Deploy the stack (see README), then refresh <code className="font-mono">shared/deployments.json</code>{" "}
            and re-run the frontend so <code className="font-mono">lib/abis/addresses.json</code> is regenerated.
          </p>
        </section>
      )}

      {error && (
        <p className="mt-6 rounded-xl border border-rose-400/30 bg-rose-500/10 p-4 text-sm text-rose-200">
          {error}
        </p>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
        <div className="space-y-4">
          <CreateBountyForm account={account} chainId={chainId} onCreated={() => void refresh()} />
          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 text-xs text-slate-400">
            <p className="font-semibold text-slate-300">How settlement works</p>
            <ul className="mt-2 list-disc space-y-1 pl-4">
              <li>APPROVED verdicts release USDC to the developer.</li>
              <li>REJECTED and NEEDS_REVIEW verdicts lock funds for human review.</li>
              <li>If evidence cannot be fetched, the backend records NEEDS_REVIEW.</li>
              <li>Approvals below the confidence floor are downgraded to NEEDS_REVIEW.</li>
            </ul>
          </div>
        </div>

        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Bounties</h2>
            <button
              onClick={() => void refresh()}
              className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-300 hover:bg-white/5"
            >
              Refresh
            </button>
          </div>

          {loading && <p className="text-sm text-slate-400">Reading contracts…</p>}
          {!loading && isConfigured && bounties.length === 0 && (
            <p className="rounded-xl border border-white/10 bg-white/[0.02] p-5 text-sm text-slate-400">
              No bounties yet. Create the first one on the left.
            </p>
          )}
          {bounties.map((bounty) => (
            <BountyCard
              key={bounty.id}
              bounty={bounty}
              verdict={verdicts[bounty.id]}
              verdictTxHash={txHashes[bounty.id]}
              account={account}
              chainId={chainId}
              onChanged={() => void refresh()}
            />
          ))}
        </section>
      </div>

      <footer className="mt-12 border-t border-white/10 pt-5 text-xs text-slate-500">
        <p>
          Escrow <span className="font-mono">{ADDRESSES.baseSepolia.bountyEscrow || "—"}</span> · Registry{" "}
          <span className="font-mono">{ADDRESSES.baseSepolia.verdictRegistry || "—"}</span> · Reactive{" "}
          <span className="font-mono">{ADDRESSES.lasna.verdictReactive || "—"}</span>
        </p>
        <p className="mt-1">
          AI runs off-chain; verdicts are signed with EIP-712 and settled by Reactive callbacks. Testnet only.
        </p>
      </footer>
    </main>
  );
}
