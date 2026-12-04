import dotenv from "dotenv";
import path from "node:path";
import { ethers } from "ethers";

dotenv.config({ path: path.resolve(__dirname, "..", "..", ".env") });

const ESCROW = "0x8e1896C3B70b3ff7384aAA8Abe88Beea648d4A2f";
const USDC = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";

async function main() {
  const p = new ethers.JsonRpcProvider(process.env.BASE_SEPOLIA_RPC_URL!);
  const w = new ethers.Wallet(process.env.DEPLOYER_PRIVATE_KEY!);
  const escrow = new ethers.Contract(ESCROW, [
    "function bounties(uint256) view returns (address creator,address developer,uint256 reward,uint64 deadline,uint64 createdAt,uint8 status,string title,string rubric,string evidenceURI,uint64 lockedAt)",
    "function verdictApplied(uint256) view returns (bool)",
  ], p);
  const usdc = new ethers.Contract(USDC, ["function balanceOf(address) view returns (uint256)"], p);

  const b = await escrow.bounties(1n);
  const applied = await escrow.verdictApplied(1n);
  const [dev, esc, wal] = await Promise.all([
    usdc.balanceOf(b.developer),
    usdc.balanceOf(ESCROW),
    usdc.balanceOf(w.address),
  ]);
  console.log(JSON.stringify({
    status: Number(b.status),
    verdictApplied: applied,
    developerUSDC: ethers.formatUnits(dev, 6),
    escrowUSDC: ethers.formatUnits(esc, 6),
    walletUSDC: ethers.formatUnits(wal, 6),
  }));
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
