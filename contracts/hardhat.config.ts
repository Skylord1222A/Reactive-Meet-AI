import { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-ethers";
import "@nomicfoundation/hardhat-chai-matchers";
import "@typechain/hardhat";
import path from "node:path";
import dotenv from "dotenv";

// The documented setup keeps a single .env at the repo root. Load that first, then an
// optional contracts/.env for overrides; dotenv never overwrites already-set values.
dotenv.config({ path: path.resolve(__dirname, "..", ".env") });
dotenv.config();

const accounts = (key?: string) => (key && key.length > 0 ? [key] : []);

const config: HardhatUserConfig = {
  solidity: {
    version: "0.8.29",
    settings: {
      optimizer: { enabled: true, runs: 200 },
      // Base Sepolia and Reactive Lasna both accept Cancun-era bytecode.
      evmVersion: "cancun",
    },
  },
  networks: {
    hardhat: {
      chainId: 31337,
    },
    baseSepolia: {
      url: process.env.BASE_SEPOLIA_RPC_URL || "https://sepolia.base.org",
      chainId: 84532,
      accounts: accounts(process.env.DEPLOYER_PRIVATE_KEY),
    },
    lasna: {
      url: process.env.LASNA_RPC_URL || "https://lasna-rpc.rnk.dev/",
      chainId: 5318007,
      accounts: accounts(process.env.DEPLOYER_PRIVATE_KEY),
    },
  },
  paths: {
    sources: "./contracts",
    tests: "./test",
    cache: "./cache",
    artifacts: "./artifacts",
  },
  mocha: {
    timeout: 120000,
  },
  typechain: {
    outDir: "typechain-types",
    target: "ethers-v6",
  },
};

export default config;
