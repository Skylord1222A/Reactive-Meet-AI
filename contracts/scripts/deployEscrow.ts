import { ethers, network } from "hardhat";
import { load, update } from "./lib/deployments";

const DEFAULT_USDC = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";
const DEFAULT_PROXY = "0x476F44b11F5C942c58f4c8E3d0300E5710743585";

/// Deploys BountyEscrow on Base Sepolia, then wires it into VerdictReactive on Lasna by
/// calling setBountyEscrow from the owner (deployer) account.
async function main() {
  if (network.name !== "baseSepolia") {
    throw new Error(`run with --network baseSepolia (got ${network.name})`);
  }
  if (!process.env.DEPLOYER_PRIVATE_KEY) {
    throw new Error("DEPLOYER_PRIVATE_KEY is not set");
  }

  const d = load();
  const reactiveAddress = d.lasna.verdictReactive;
  if (!reactiveAddress) {
    throw new Error("lasna.verdictReactive is empty: run deploy:reactive first");
  }
  const usdc = process.env.USDC_ADDRESS || DEFAULT_USDC;
  const proxy = process.env.CALLBACK_PROXY_ADDRESS || DEFAULT_PROXY;

  const [deployer] = await ethers.getSigners();
  console.log(`deployer: ${deployer.address}`);
  console.log(`usdc:     ${usdc}`);
  console.log(`proxy:    ${proxy}`);
  console.log(`reactive: ${reactiveAddress}`);

  const escrow = await (
    await ethers.getContractFactory("BountyEscrow")
  ).deploy(usdc, proxy, reactiveAddress);
  await escrow.waitForDeployment();
  const escrowAddress = await escrow.getAddress();
  const tx = escrow.deploymentTransaction()!;
  console.log(`BountyEscrow: ${escrowAddress}  (tx ${tx.hash})`);

  update((dd) => {
    dd.baseSepolia.bountyEscrow = escrowAddress;
    dd.baseSepolia.usdc = usdc;
    dd.baseSepolia.callbackProxy = proxy;
    dd.baseSepolia.transactions.deployBountyEscrow = tx.hash;
  });

  // Wire the escrow into the reactive contract (owner == deployer of VerdictReactive).
  const lasna = new ethers.JsonRpcProvider(process.env.LASNA_RPC_URL || "https://lasna-rpc.rnk.dev/");
  const owner = new ethers.Wallet(process.env.DEPLOYER_PRIVATE_KEY, lasna);
  const reactive = await ethers.getContractAt("VerdictReactive", reactiveAddress, owner);
  const current = await reactive.bountyEscrow();
  if (current.toLowerCase() === escrowAddress.toLowerCase()) {
    console.log("reactive escrow already set");
  } else {
    const wireTx = await reactive.setBountyEscrow(escrowAddress);
    console.log(`setBountyEscrow tx: ${wireTx.hash}`);
    await wireTx.wait();
    update((dd) => {
      dd.lasna.transactions.setBountyEscrow = wireTx.hash;
    });
  }

  console.log(
    "fund the escrow with ETH on Base Sepolia to cover callback fees (failed callbacks are still billed)."
  );
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
