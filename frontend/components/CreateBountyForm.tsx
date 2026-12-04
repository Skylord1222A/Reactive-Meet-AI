"use client";

import { useState } from "react";
import { BrowserProvider, Contract, parseUnits } from "ethers";
import { ADDRESSES, CHAIN_ID, ERC20_ABI, ESCROW_ABI } from "@/lib/contracts";

function defaultDeadline(): string {
  const d = new Date(Date.now() + 7 * 24 * 3600 * 1000);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

export function CreateBountyForm({
  account,
  chainId,
  onCreated,
}: {
  account: string;
  chainId: number;
  onCreated: () => void;
}) {
  const [title, setTitle] = useState("");
  const [rubric, setRubric] = useState("");
  const [reward, setReward] = useState("5");
  const [deadline, setDeadline] = useState(defaultDeadline);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState("");
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!window.ethereum) return setError("No wallet detected");
    if (!account) return setError("Connect a wallet first");
    if (chainId !== CHAIN_ID) return setError("Switch to Base Sepolia first");

    let amount: bigint;
    try {
      amount = parseUnits(reward.trim(), 6);
    } catch {
      return setError("Reward must be a number (USDC, 6 decimals)");
    }
    if (amount <= 0n) return setError("Reward must be greater than zero");
    const deadlineSec = BigInt(Math.floor(new Date(deadline).getTime() / 1000));
    if (deadlineSec <= BigInt(Math.floor(Date.now() / 1000))) return setError("Deadline must be in the future");
    if (title.trim() === "" || rubric.trim() === "") return setError("Title and rubric are required");

    setBusy(true);
    try {
      const provider = new BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      const usdc = new Contract(ADDRESSES.baseSepolia.usdc, ERC20_ABI, signer);
      const escrow = new Contract(ADDRESSES.baseSepolia.bountyEscrow, ESCROW_ABI, signer);

      const allowance: bigint = await usdc.allowance(account, ADDRESSES.baseSepolia.bountyEscrow);
      if (allowance < amount) {
        setStep("Approving USDC…");
        const approveTx = await usdc.approve(ADDRESSES.baseSepolia.bountyEscrow, amount);
        await approveTx.wait();
      }

      setStep("Creating bounty…");
      const tx = await escrow.createBounty(amount, deadlineSec, title.trim(), rubric.trim());
      await tx.wait();
      setStep(`Created in ${tx.hash.slice(0, 10)}…`);
      setTitle("");
      setRubric("");
      onCreated();
    } catch (err: any) {
      setError(err?.shortMessage || err?.message || "Transaction failed");
      setStep("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <h2 className="text-lg font-semibold">Fund a bounty</h2>
      <p className="mt-1 text-sm text-slate-400">
        USDC is escrowed on Base Sepolia. An AI verdict recorded by the evaluator decides whether
        it is released.
      </p>

      <div className="mt-4 space-y-3">
        <label className="block text-sm">
          <span className="text-slate-300">Title</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Port the image resizer to Rust"
            className="mt-1 w-full rounded-lg border border-white/10 bg-slate-950/60 px-3 py-2 text-sm outline-none focus:border-indigo-400/60"
          />
        </label>

        <label className="block text-sm">
          <span className="text-slate-300">Rubric (what the AI judges against)</span>
          <textarea
            value={rubric}
            onChange={(e) => setRubric(e.target.value)}
            rows={4}
            placeholder="Tests pass. No regressions. MIT licensed."
            className="mt-1 w-full rounded-lg border border-white/10 bg-slate-950/60 px-3 py-2 text-sm outline-none focus:border-indigo-400/60"
          />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm">
            <span className="text-slate-300">Reward (USDC)</span>
            <input
              value={reward}
              onChange={(e) => setReward(e.target.value)}
              inputMode="decimal"
              className="mt-1 w-full rounded-lg border border-white/10 bg-slate-950/60 px-3 py-2 text-sm outline-none focus:border-indigo-400/60"
            />
          </label>
          <label className="block text-sm">
            <span className="text-slate-300">Deadline</span>
            <input
              type="datetime-local"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className="mt-1 w-full rounded-lg border border-white/10 bg-slate-950/60 px-3 py-2 text-sm outline-none focus:border-indigo-400/60"
            />
          </label>
        </div>
      </div>

      {error && <p className="mt-3 text-sm text-rose-300">{error}</p>}
      {step && !error && <p className="mt-3 text-sm text-slate-400">{step}</p>}

      <button
        type="submit"
        disabled={busy}
        className="mt-4 w-full rounded-lg bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {busy ? "Working…" : "Approve USDC & create bounty"}
      </button>
    </form>
  );
}
