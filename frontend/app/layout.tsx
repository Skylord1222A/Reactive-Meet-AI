import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Autonomous Compute Judge",
  description:
    "AI-judged bounties on Base Sepolia, settled cross-chain by Reactive Lasna. Built for the Reactive Meets AI track.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen text-slate-100 antialiased">{children}</body>
    </html>
  );
}
