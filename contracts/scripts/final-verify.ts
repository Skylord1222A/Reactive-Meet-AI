import dotenv from "dotenv";
import path from "node:path";
import { ethers } from "ethers";

dotenv.config({ path: path.resolve(__dirname, "..", "..", ".env") });

const REGISTRY = "0x42e936ffD69E3288eDBc4aa500E6Db0BDaB037A8";
const ESCROW = "0x8e1896C3B70b3ff7384aAA8Abe88Beea648d4A2f";
const PROXY = "0x476F44b11F5C942c58f4c8E3d0300E5710743585";
const REACTIVE = "0xCA64550c0a73ccf088CDa703CA8B838d08756666";
const VERDICT_TX = "0xad5af76156feea05daf0739bb5471f1df6f311c8bc51e1df7842c612d554a8d3";
const FAILURE_TOPIC = "0xc8313f695443128e273f1edfcec40b94b7deea8dfbeafd0043290d6601d999db";

async function main() {
  const base = new ethers.JsonRpcProvider(process.env.BASE_SEPOLIA_RPC_URL!);
  const lasna = new ethers.JsonRpcProvider(process.env.LASNA_RPC_URL!);

  const vr = await base.getTransactionReceipt(VERDICT_TX);
  console.log("verdict tx:", VERDICT_TX, "status:", vr!.status, "block:", vr!.blockNumber);

  const escrow = new ethers.Contract(ESCROW, [
    "event VerdictApplied(uint256 indexed bountyId, uint8 indexed status, bool paid, address indexed developer, uint256 amount)",
    "event FundsReleased(uint256 indexed bountyId, address indexed developer, uint256 amount)",
  ], base);

  const head = await base.getBlockNumber();
  const applied: any[] = [];
  const released: any[] = [];
  for (let from = vr!.blockNumber; from <= head; from += 200) {
    const to = Math.min(from + 199, head);
    applied.push(...(await escrow.queryFilter(escrow.filters.VerdictApplied(), from, to)));
    released.push(...(await escrow.queryFilter(escrow.filters.FundsReleased(), from, to)));
  }
  for (const l of applied) {
    console.log("VerdictApplied tx:", l.transactionHash, "block:", l.blockNumber,
      "status:", l.args[1].toString(), "paid:", l.args[2], "amount:", ethers.formatUnits(l.args[4], 6));
  }
  for (const l of released) {
    console.log("FundsReleased tx:", l.transactionHash, "block:", l.blockNumber,
      "amount:", ethers.formatUnits(l.args[2], 6));
  }

  const deliveryBlock = applied[0]?.blockNumber;
  if (deliveryBlock) {
    const block = await base.getBlock(deliveryBlock, true);
    for (const t of block!.prefetchedTransactions) {
      if (t.to && t.to.toLowerCase() === PROXY.toLowerCase()) {
        const r = await base.getTransactionReceipt(t.hash);
        const failed = r!.logs.some((l) => l.topics[0] === FAILURE_TOPIC);
        console.log("delivery tx:", t.hash, "block:", r!.blockNumber, "status:", r!.status,
          "gasUsed:", r!.gasUsed.toString(), "gasLimit:", t.gasLimit.toString(),
          "callbackFailure:", failed, "logs:", r!.logs.length);
      }
    }
  }

  const reqTopic = ethers.id("CallbackRequested(uint256,uint8,address)");
  const lhead = await lasna.getBlockNumber();
  const start = 9917538;
  for (let from = start; from <= lhead; from += 200) {
    const to = Math.min(from + 199, lhead);
    const logs = await lasna.getLogs({ address: REACTIVE, topics: [reqTopic], fromBlock: from, toBlock: to });
    for (const l of logs) {
      const r = await lasna.getTransactionReceipt(l.transactionHash);
      console.log("react tx:", l.transactionHash, "block:", l.blockNumber, "status:", r!.status,
        "bountyId:", BigInt(l.topics[1]).toString(), "status:", BigInt(l.topics[2]).toString());
    }
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
