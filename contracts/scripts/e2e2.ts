import dotenv from "dotenv";
import path from "node:path";
import fs from "node:fs";
import { ethers } from "ethers";

dotenv.config({ path: path.resolve(__dirname, "..", "..", ".env") });

const USDC = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";
const ESCROW = "0x8e1896C3B70b3ff7384aAA8Abe88Beea648d4A2f";
const REWARD = 5_000_000n;
const TITLE = "Implement a CSV row validator";
const RUBRIC =
  "Required-field validation, whitespace trimming, email validation, clear error handling, automated tests passing, MIT license included.";

async function main() {
  const p = new ethers.JsonRpcProvider(process.env.BASE_SEPOLIA_RPC_URL!);
  const w = new ethers.Wallet(process.env.DEPLOYER_PRIVATE_KEY!, p);

  const usdc = new ethers.Contract(USDC, [
    "function balanceOf(address) view returns (uint256)",
    "function allowance(address,address) view returns (uint256)",
    "function approve(address,uint256) returns (bool)",
  ], w);
  const escrow = new ethers.Contract(ESCROW, JSON.parse(
    fs.readFileSync(path.resolve(__dirname, "..", "..", "shared", "abis", "BountyEscrow.json"), "utf8")
  ).abi, w);

  const evidence = fs.readFileSync(
    path.resolve(__dirname, "..", "..", "demo-evidence", "csv-validator", "evidence.txt"),
    "utf8"
  );
  console.log("evidence chars:", evidence.length);
  console.log("usdc balance:", ethers.formatUnits(await usdc.balanceOf(w.address), 6));
  const allow = await usdc.allowance(w.address, ESCROW);
  console.log("allowance before:", ethers.formatUnits(allow, 6));

  if (allow < REWARD) {
    const tx = await usdc.approve(ESCROW, REWARD);
    const r = await tx.wait();
    console.log("approve tx:", tx.hash, "status:", r!.status, "block:", r!.blockNumber);
  }

  const nextId = await escrow.nextBountyId();
  console.log("nextBountyId before create:", nextId.toString());

  const latest = await p.getBlock("latest");
  const deadline = BigInt(latest!.timestamp + 7 * 24 * 3600);

  const createGas = await escrow.createBounty.estimateGas(REWARD, deadline, TITLE, RUBRIC);
  const createTx = await escrow.createBounty(REWARD, deadline, TITLE, RUBRIC, {
    gasLimit: (createGas * 125n) / 100n,
  });
  const createRc = await createTx.wait();
  console.log("createBounty tx:", createTx.hash, "status:", createRc!.status, "block:", createRc!.blockNumber, "gasUsed:", createRc!.gasUsed.toString());

  const bountyId = nextId;
  const submitGas = await escrow.submitWork.estimateGas(bountyId, evidence);
  console.log("submitWork gas estimate:", submitGas.toString());
  const submitTx = await escrow.submitWork(bountyId, evidence, {
    gasLimit: (submitGas * 120n) / 100n,
  });
  const submitRc = await submitTx.wait();
  console.log("submitWork tx:", submitTx.hash, "status:", submitRc!.status, "block:", submitRc!.blockNumber, "gasUsed:", submitRc!.gasUsed.toString());

  const b = await escrow.bounties(bountyId);
  console.log("bounty", bountyId.toString(), "status:", b.status, "(1 = Submitted)");
  console.log("nextBountyId after:", (await escrow.nextBountyId()).toString());
  console.log("escrow USDC:", ethers.formatUnits(await usdc.balanceOf(ESCROW), 6));

  fs.writeFileSync(
    path.resolve(__dirname, "_e2e2.json"),
    JSON.stringify({
      bountyId: bountyId.toString(),
      createTx: createTx.hash,
      createBlock: createRc!.blockNumber,
      submitTx: submitTx.hash,
      submitBlock: submitRc!.blockNumber,
      evidenceChars: evidence.length,
    }, null, 2)
  );
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
