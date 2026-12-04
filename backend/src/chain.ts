import { Contract, JsonRpcProvider, Wallet, type ContractTransactionResponse } from "ethers";
import type { Config } from "./config";
import { BOUNTY_ESCROW_ABI, VERDICT_REGISTRY_ABI } from "./abi";
import type { BountyView } from "./types";
import type { SignedVerdict } from "./signer";

export interface ChainContext {
  provider: JsonRpcProvider;
  escrow: Contract;
  registry: Contract;
  evaluator: Wallet;
  relayer: Wallet;
  evaluatorAddress: string;
  relayerAddress: string;
}

export function createChain(cfg: Config): ChainContext {
  const provider = new JsonRpcProvider(cfg.baseRpcUrl, cfg.chainId);
  const evaluator = new Wallet(cfg.evaluatorPrivateKey, provider);
  const relayer = new Wallet(cfg.relayerPrivateKey, provider);
  return {
    provider,
    escrow: new Contract(cfg.escrowAddress, BOUNTY_ESCROW_ABI, provider),
    registry: new Contract(cfg.registryAddress, VERDICT_REGISTRY_ABI, provider),
    evaluator,
    relayer,
    evaluatorAddress: evaluator.address,
    relayerAddress: relayer.address,
  };
}

export async function readBounty(chain: ChainContext, bountyId: bigint): Promise<BountyView> {
  const b = await chain.escrow.bounties(bountyId);
  return {
    id: bountyId,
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
}

export async function hasVerdict(chain: ChainContext, bountyId: bigint): Promise<boolean> {
  return (await chain.escrow.verdictApplied(bountyId)) as boolean;
}

/// True once the registry has recorded a verdict for this bounty. This is set earlier than
/// the escrow's verdictApplied flag (which flips only after the Reactive callback), so it is
/// the authoritative anti-duplicate check before submitting a second verdict.
export async function hasRecordedVerdict(chain: ChainContext, bountyId: bigint): Promise<boolean> {
  return (await chain.registry.recorded(bountyId)) as boolean;
}

export async function submitVerdict(
  chain: ChainContext,
  signed: SignedVerdict,
  reason: string
): Promise<ContractTransactionResponse> {
  const registry = chain.registry.connect(chain.relayer) as Contract;
  return registry.recordVerdict(signed.payload, reason, signed.signature);
}
