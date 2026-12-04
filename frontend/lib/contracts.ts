import { JsonRpcProvider, Contract } from "ethers";
import addressesJson from "./abis/addresses.json";
import escrowArtifact from "./abis/BountyEscrow.json";
import registryArtifact from "./abis/VerdictRegistry.json";
import erc20Artifact from "./abis/IERC20.json";

export const CHAIN_ID = 84532;
export const CHAIN_HEX = "0x14a34";
export const PUBLIC_RPC = process.env.NEXT_PUBLIC_RPC_URL || "https://sepolia.base.org";
export const BASESCAN = "https://sepolia.basescan.org";
export const REACTSCAN = "https://lasna.reactscan.net";
export const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8787";

export interface Addresses {
  baseSepolia: {
    verdictRegistry: string;
    bountyEscrow: string;
    usdc: string;
    callbackProxy: string;
  };
  lasna: { verdictReactive: string };
  evaluator: string;
}

export const ADDRESSES = addressesJson as Addresses;

export const ESCROW_ABI = (escrowArtifact as { abi: any[] }).abi;
export const REGISTRY_ABI = (registryArtifact as { abi: any[] }).abi;
export const ERC20_ABI = (erc20Artifact as { abi: any[] }).abi;

export const isConfigured =
  ADDRESSES.baseSepolia.bountyEscrow !== "" && ADDRESSES.baseSepolia.verdictRegistry !== "";

let readProvider: JsonRpcProvider | null = null;
export function getReadProvider(): JsonRpcProvider {
  if (!readProvider) {
    readProvider = new JsonRpcProvider(PUBLIC_RPC, CHAIN_ID, { staticNetwork: true });
  }
  return readProvider;
}

export function escrowRead() {
  return new Contract(ADDRESSES.baseSepolia.bountyEscrow, ESCROW_ABI, getReadProvider());
}

export function registryRead() {
  return new Contract(ADDRESSES.baseSepolia.verdictRegistry, REGISTRY_ABI, getReadProvider());
}

export interface BountyRow {
  id: number;
  creator: string;
  developer: string;
  reward: bigint;
  deadline: bigint;
  createdAt: bigint;
  status: number;
  title: string;
  rubric: string;
  evidenceURI: string;
}

export interface VerdictRow {
  status: number;
  evidenceHash: string;
  confidenceBps: number;
  evaluator: string;
  recordedAt: bigint;
  reason: string;
}

export async function loadBounties(): Promise<BountyRow[]> {
  const escrow = escrowRead();
  const next = Number(await escrow.nextBountyId());
  if (next <= 1) return [];
  const ids = Array.from({ length: next - 1 }, (_, i) => i + 1);
  const rows = await Promise.all(
    ids.map(async (id) => {
      const b = await escrow.bounties(id);
      return {
        id,
        creator: b.creator as string,
        developer: b.developer as string,
        reward: b.reward as bigint,
        deadline: b.deadline as bigint,
        createdAt: b.createdAt as bigint,
        status: Number(b.status),
        title: b.title as string,
        rubric: b.rubric as string,
        evidenceURI: b.evidenceURI as string,
      };
    })
  );
  return rows.reverse();
}

export async function loadVerdicts(ids: number[]): Promise<Record<number, VerdictRow>> {
  const registry = registryRead();
  const out: Record<number, VerdictRow> = {};
  await Promise.all(
    ids.map(async (id) => {
      const v = await registry.getVerdict(id);
      if (Number(v.status) !== 0) {
        out[id] = {
          status: Number(v.status),
          evidenceHash: v.evidenceHash as string,
          confidenceBps: Number(v.confidenceBps),
          evaluator: v.evaluator as string,
          recordedAt: v.recordedAt as bigint,
          reason: v.reason as string,
        };
      }
    })
  );
  return out;
}

/// Optional: the backend exposes the on-chain verdict tx hash per bounty.
export async function loadBackendTxHashes(): Promise<Record<number, string>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3_000);
  try {
    const res = await fetch(`${BACKEND_URL}/verdicts`, { signal: controller.signal });
    if (!res.ok) return {};
    const data = (await res.json()) as {
      verdicts?: Array<{ bountyId: string; verdictTxHash: string }>;
    };
    const out: Record<number, string> = {};
    for (const v of data.verdicts || []) {
      if (v.verdictTxHash) out[Number(v.bountyId)] = v.verdictTxHash;
    }
    return out;
  } catch {
    return {};
  } finally {
    clearTimeout(timer);
  }
}
