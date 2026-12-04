import { formatUnits } from "ethers";

export function shortAddr(address: string): string {
  if (!address || address === "0x0000000000000000000000000000000000000000") return "—";
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function fmtUsdc(amount: bigint): string {
  const value = Number(formatUnits(amount, 6));
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

export function fmtDate(seconds: bigint | number): string {
  return new Date(Number(seconds) * 1000).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function fmtRelative(seconds: bigint | number): string {
  const diff = Number(seconds) - Math.floor(Date.now() / 1000);
  const abs = Math.abs(diff);
  const units: Array<[number, string]> = [
    [86_400, "day"],
    [3_600, "hour"],
    [60, "minute"],
  ];
  for (const [size, label] of units) {
    if (abs >= size) {
      const n = Math.round(abs / size);
      return diff >= 0 ? `in ${n} ${label}${n === 1 ? "" : "s"}` : `${n} ${label}${n === 1 ? "" : "s"} ago`;
    }
  }
  return diff >= 0 ? "in a moment" : "just now";
}

export const BOUNTY_STATUS: Record<number, { label: string; className: string }> = {
  0: { label: "Open", className: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" },
  1: { label: "Awaiting AI", className: "bg-sky-500/15 text-sky-300 border-sky-500/30" },
  2: { label: "Paid", className: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30" },
  3: { label: "Locked", className: "bg-amber-500/15 text-amber-300 border-amber-500/30" },
  4: { label: "Cancelled", className: "bg-slate-500/15 text-slate-300 border-slate-500/30" },
};

export const VERDICT_STATUS: Record<number, { label: string; className: string }> = {
  1: { label: "APPROVED", className: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" },
  2: { label: "REJECTED", className: "bg-rose-500/15 text-rose-300 border-rose-500/30" },
  3: { label: "NEEDS REVIEW", className: "bg-amber-500/15 text-amber-300 border-amber-500/30" },
};
