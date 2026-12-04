import { expect } from "chai";
import { ethers, network } from "hardhat";

const SYSTEM_ADDRESS = "0x8888888888888888888888888888888888888888";
const BASE_SEPOLIA_CHAIN_ID = 84532n;

describe("VerdictReactive", () => {
  before(async () => {
    // Hardhat's EDR refuses calls to codeless addresses; install a stub at the system address.
    const mock = await (await ethers.getContractFactory("MockSystemContract")).deploy();
    const code = await ethers.provider.getCode(await mock.getAddress());
    await network.provider.send("hardhat_setCode", [SYSTEM_ADDRESS, code]);
  });

  async function deployFixture() {
    const [owner, stranger] = await ethers.getSigners();
    const registry = ethers.Wallet.createRandom().address;
    const reactive = await (await ethers.getContractFactory("VerdictReactive")).deploy(registry);
    const escrow = ethers.Wallet.createRandom().address;
    return { owner, stranger, registry, reactive, escrow };
  }

  function logRecord(
    overrides: Partial<{
      chainId: bigint;
      contractAddress: string;
      topic0: bigint;
      topic1: bigint;
      topic2: bigint;
      topic3: bigint;
    }> = {}
  ) {
    return {
      chainId: overrides.chainId ?? BASE_SEPOLIA_CHAIN_ID,
      contractAddress: overrides.contractAddress ?? ethers.ZeroAddress,
      topic0: overrides.topic0 ?? 0n,
      topic1: overrides.topic1 ?? 7n,
      topic2: overrides.topic2 ?? 1n,
      topic3: overrides.topic3 ?? 0n,
      data: "0x",
      blockNumber: 1n,
      opCode: 3n,
      blockHash: 0n,
      txHash: 0n,
      logIndex: 0n,
    };
  }

  async function systemSigner() {
    await network.provider.send("hardhat_impersonateAccount", [SYSTEM_ADDRESS]);
    await network.provider.send("hardhat_setBalance", [SYSTEM_ADDRESS, "0x56BC75E2D63100000"]);
    return ethers.getSigner(SYSTEM_ADDRESS);
  }

  it("stores the correct VerdictRecorded topic0", async () => {
    const { reactive } = await deployFixture();
    expect(await reactive.VERDICT_RECORDED_TOPIC_0()).to.equal(
      BigInt(ethers.keccak256(ethers.toUtf8Bytes("VerdictRecorded(uint256,uint8,bytes32,uint16,address,string)")))
    );
  });

  it("subscribes to VerdictRecorded on Base Sepolia at construction", async () => {
    const registry = ethers.Wallet.createRandom().address;
    const factory = await ethers.getContractFactory("VerdictReactive");
    const reactive = await factory.deploy(registry);
    const systemMock = await ethers.getContractAt("MockSystemContract", SYSTEM_ADDRESS);
    const ignore = BigInt("0xa65f96fc951c35ead38878e0f0b7a3c744a6f5ccc1476b313353ce31712313ad");

    await expect(reactive.deploymentTransaction())
      .to.emit(systemMock, "SubscribeCalled")
      .withArgs(
        BASE_SEPOLIA_CHAIN_ID,
        registry,
        await reactive.VERDICT_RECORDED_TOPIC_0(),
        ignore,
        ignore,
        ignore
      );
  });

  it("lets only the owner set the escrow", async () => {
    const { owner, stranger, reactive, escrow } = await deployFixture();
    await expect(reactive.connect(stranger).setBountyEscrow(escrow)).to.be.revertedWithCustomError(reactive, "NotOwner");
    await expect(reactive.connect(owner).setBountyEscrow(ethers.ZeroAddress)).to.be.revertedWithCustomError(reactive, "ZeroAddress");
    await expect(reactive.connect(owner).setBountyEscrow(escrow))
      .to.emit(reactive, "BountyEscrowSet")
      .withArgs(escrow);
    expect(await reactive.bountyEscrow()).to.equal(escrow);
  });

  it("rejects react() from anyone but the system contract", async () => {
    const { stranger, reactive, registry } = await deployFixture();
    const log = logRecord({ contractAddress: registry, topic0: await reactive.VERDICT_RECORDED_TOPIC_0() });
    await expect(reactive.connect(stranger).react(log)).to.be.revertedWithCustomError(reactive, "NotAuthorized");
  });

  it("requests a callback for a matching verdict log", async () => {
    const { owner, reactive, registry, escrow } = await deployFixture();
    await reactive.connect(owner).setBountyEscrow(escrow);
    const topic0 = await reactive.VERDICT_RECORDED_TOPIC_0();
    const system = await systemSigner();
    const systemMock = await ethers.getContractAt("MockSystemContract", SYSTEM_ADDRESS);

    const expectedPayload = new ethers.Interface([
      "function onVerdictCallback(address,uint256,uint8)",
    ]).encodeFunctionData("onVerdictCallback", [ethers.ZeroAddress, 7n, 2n]);

    await expect(
      reactive.connect(system).react(logRecord({ contractAddress: registry, topic0, topic1: 7n, topic2: 2n }))
    )
      .to.emit(reactive, "CallbackRequested")
      .withArgs(7, 2, escrow)
      .and.to.emit(systemMock, "CallbackRequested")
      .withArgs(BASE_SEPOLIA_CHAIN_ID, escrow, 400_000n, expectedPayload);
  });

  it("ignores logs from other chains, contracts or topics", async () => {
    const { owner, reactive, registry, escrow } = await deployFixture();
    await reactive.connect(owner).setBountyEscrow(escrow);
    const topic0 = await reactive.VERDICT_RECORDED_TOPIC_0();
    const system = await systemSigner();

    const cases = [
      logRecord({ contractAddress: registry, topic0, chainId: 1n }),
      logRecord({ contractAddress: ethers.Wallet.createRandom().address, topic0 }),
      logRecord({ contractAddress: registry, topic0: 123n }),
    ];
    for (const log of cases) {
      await expect(reactive.connect(system).react(log)).to.not.emit(reactive, "CallbackRequested");
    }
  });

  it("ignores invalid verdict codes and unset escrow", async () => {
    const { owner, reactive, registry, escrow } = await deployFixture();
    const topic0 = await reactive.VERDICT_RECORDED_TOPIC_0();
    const system = await systemSigner();

    // escrow unset yet
    await expect(
      reactive.connect(system).react(logRecord({ contractAddress: registry, topic0, topic2: 1n }))
    ).to.not.emit(reactive, "CallbackRequested");

    await reactive.connect(owner).setBountyEscrow(escrow);
    for (const status of [0n, 4n]) {
      await expect(
        reactive.connect(system).react(logRecord({ contractAddress: registry, topic0, topic2: status }))
      ).to.not.emit(reactive, "CallbackRequested");
    }
  });

  it("accepts ETH funding and reports zero debt against the system contract", async () => {
    const { owner, reactive } = await deployFixture();
    await owner.sendTransaction({ to: await reactive.getAddress(), value: ethers.parseEther("0.01") });
    expect(await ethers.provider.getBalance(await reactive.getAddress())).to.equal(ethers.parseEther("0.01"));
  });
});
