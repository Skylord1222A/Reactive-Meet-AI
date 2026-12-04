import dotenv from "dotenv";
import path from "node:path";
import { ethers } from "ethers";

dotenv.config({ path: path.resolve(__dirname, "..", "..", ".env") });

const BASE = process.env.BASE_SEPOLIA_RPC_URL!;
const LASNA = process.env.LASNA_RPC_URL!;
const REGISTRY = "0x861fd1066d72c27c21379F985FaD25FFb1E9795b";
const REACTIVE = "0x639f36b77427a847fe619F6Db58bF24Ace562997";
const ESCROW = "0xCA64550c0a73ccf088CDa703CA8B838d08756666";
const USDC = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";

async function main() {
  const base = new ethers.JsonRpcProvider(BASE);
  const lasna = new ethers.JsonRpcProvider(LASNA);
  const wallet = new ethers.Wallet(process.env.DEPLOYER_PRIVATE_KEY!);

  const [baseChain, lasnaChain] = await Promise.all([
    base.getNetwork().then((n) => n.chainId),
    lasna.getNetwork().then((n) => n.chainId),
  ]);
  console.log("base chainId:", baseChain, "lasna chainId:", lasnaChain);

  const registry = new ethers.Contract(REGISTRY, ["function evaluator() view returns (address)"], base);
  console.log("registry.evaluator:", await registry.evaluator());

  const escrow = new ethers.Contract(
    ESCROW,
    [
      "function bounties(uint256) view returns (address creator,address developer,uint256 reward,uint64 deadline,uint64 createdAt,uint8 status,string title,string rubric,string evidenceURI,uint64 lockedAt)",
      "function nextBountyId() view returns (uint256)",
      "function verdictApplied(uint256) view returns (bool)",
    ],
    base
  );
  const b1 = await escrow.bounties(1n);
  console.log("bounty1: creator", b1.creator, "status", b1.status, "reward", ethers.formatUnits(b1.reward, 6), "lockedAt", b1.lockedAt.toString());
  console.log("bounty1 title:", b1.title);
  console.log("nextBountyId:", (await escrow.nextBountyId()).toString());
  console.log("verdictApplied(1):", await escrow.verdictApplied(1n));

  const usdc = new ethers.Contract(USDC, [
    "function balanceOf(address) view returns (uint256)",
    "function allowance(address,address) view returns (uint256)",
  ], base);
  console.log("wallet USDC:", ethers.formatUnits(await usdc.balanceOf(wallet.address), 6));
  console.log("allowance(wallet->escrow):", ethers.formatUnits(await usdc.allowance(wallet.address, ESCROW), 6));
  console.log("wallet ETH:", ethers.formatEther(await base.getBalance(wallet.address)));
  console.log("escrow ETH:", ethers.formatEther(await base.getBalance(ESCROW)));
  console.log("reactive lREACT:", ethers.formatEther(await lasna.getBalance(REACTIVE)));
  const fee = await base.getFeeData();
  console.log("base gasPrice gwei:", ethers.formatUnits(fee.gasPrice ?? 0n, "gwei"));

  // Known blocker measurement: what the escrow's APPROVED path costs vs what the proxy forwards.
  const iface = new ethers.Interface(["function onVerdictCallback(address,uint256,uint8)"]);
  const data = iface.encodeFunctionData("onVerdictCallback", [REACTIVE, 3n, 1]);
  try {
    const est = await base.estimateGas({ from: "0x476F44b11F5C942c58f4c8E3d0300E5710743585", to: ESCROW, data });
    console.log("escrow APPROVED path gas estimate (bountyId 3):", est.toString());
  } catch (e: any) {
    console.log("estimate failed (bounty 3 not Submitted yet — expected):", e.shortMessage || e.message);
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
