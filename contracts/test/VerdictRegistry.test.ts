import { expect } from "chai";
import { ethers, network } from "hardhat";

const DOMAIN_NAME = "AutonomousComputeJudge";
const DOMAIN_VERSION = "1";

const VERDICT_TYPES = {
  Verdict: [
    { name: "bountyId", type: "uint256" },
    { name: "status", type: "uint8" },
    { name: "evidenceHash", type: "bytes32" },
    { name: "confidenceBps", type: "uint16" },
    { name: "reasonHash", type: "bytes32" },
    { name: "deadline", type: "uint64" },
  ],
};

async function signVerdict(
  evaluator: any,
  registryAddress: string,
  chainId: number,
  value: {
    bountyId: bigint;
    status: number;
    evidenceHash: string;
    confidenceBps: number;
    reasonHash: string;
    deadline: bigint;
  }
) {
  return evaluator.signTypedData(
    { name: DOMAIN_NAME, version: DOMAIN_VERSION, chainId, verifyingContract: registryAddress },
    VERDICT_TYPES,
    value
  );
}

describe("VerdictRegistry", () => {
  async function deployFixture() {
    const [relayer, other] = await ethers.getSigners();
    const evaluator = ethers.Wallet.createRandom().connect(ethers.provider);
    const registry = await (
      await ethers.getContractFactory("VerdictRegistry")
    ).deploy(evaluator.address);
    const chainId = Number((await ethers.provider.getNetwork()).chainId);
    return { relayer, other, evaluator, registry, chainId };
  }

  // Deadlines are anchored to chain time, not wall clock: other suites time-travel the shared
  // Hardhat network, so Date.now() can be behind block.timestamp.
  async function baseVerdict() {
    const latest = (await ethers.provider.getBlock("latest"))!;
    return {
      bountyId: 1n,
      status: 1,
      evidenceHash: ethers.keccak256(ethers.toUtf8Bytes("evidence")),
      confidenceBps: 9200,
      reasonHash: ethers.keccak256(ethers.toUtf8Bytes("Meets rubric: tests pass")),
      deadline: BigInt(latest.timestamp + 3600),
    };
  }

  it("records a properly signed verdict and emits VerdictRecorded", async () => {
    const { relayer, evaluator, registry, chainId } = await deployFixture();
    const v = await baseVerdict();
    const reason = "Meets rubric: tests pass";
    const sig = await signVerdict(evaluator, await registry.getAddress(), chainId, v);

    await expect(registry.connect(relayer).recordVerdict(v, reason, sig))
      .to.emit(registry, "VerdictRecorded")
      .withArgs(1, 1, v.evidenceHash, 9200, evaluator.address, reason);

    const record = await registry.getVerdict(1);
    expect(record.status).to.equal(1);
    expect(record.evidenceHash).to.equal(v.evidenceHash);
    expect(record.confidenceBps).to.equal(9200);
    expect(record.evaluator).to.equal(evaluator.address);
    expect(record.relayer).to.equal(relayer.address);
    expect(record.reason).to.equal(reason);
    expect(await registry.recorded(1)).to.equal(true);
  });

  it("matches the on-chain digest computation", async () => {
    const { evaluator, registry, chainId } = await deployFixture();
    const v = await baseVerdict();
    const sig = await signVerdict(evaluator, await registry.getAddress(), chainId, v);
    const digest = await registry.verdictDigest(v);
    expect(ethers.verifyTypedData(
      { name: DOMAIN_NAME, version: DOMAIN_VERSION, chainId, verifyingContract: await registry.getAddress() },
      VERDICT_TYPES,
      v,
      sig
    )).to.equal(evaluator.address);
    expect(digest).to.equal(
      ethers.TypedDataEncoder.hash(
        { name: DOMAIN_NAME, version: DOMAIN_VERSION, chainId, verifyingContract: await registry.getAddress() },
        VERDICT_TYPES,
        v
      )
    );
  });

  it("rejects a signature from anyone but the evaluator", async () => {
    const { relayer, registry, chainId } = await deployFixture();
    const v = await baseVerdict();
    const wrong = ethers.Wallet.createRandom().connect(ethers.provider);
    const sig = await signVerdict(wrong, await registry.getAddress(), chainId, v);
    await expect(registry.connect(relayer).recordVerdict(v, "Meets rubric: tests pass", sig))
      .to.be.revertedWithCustomError(registry, "NotEvaluator");
  });

  it("rejects tampering with the signed payload", async () => {
    const { relayer, evaluator, registry, chainId } = await deployFixture();
    const v = await baseVerdict();
    const sig = await signVerdict(evaluator, await registry.getAddress(), chainId, v);
    const tampered = { ...v, status: 3 };
    await expect(registry.connect(relayer).recordVerdict(tampered, "Meets rubric: tests pass", sig))
      .to.be.revertedWithCustomError(registry, "NotEvaluator");
  });

  it("prevents replay for the same bounty", async () => {
    const { relayer, evaluator, registry, chainId } = await deployFixture();
    const v = await baseVerdict();
    const sig = await signVerdict(evaluator, await registry.getAddress(), chainId, v);
    await registry.connect(relayer).recordVerdict(v, "Meets rubric: tests pass", sig);
    await expect(registry.connect(relayer).recordVerdict(v, "Meets rubric: tests pass", sig))
      .to.be.revertedWithCustomError(registry, "VerdictAlreadyRecorded");
  });

  it("rejects expired signatures", async () => {
    const { relayer, evaluator, registry, chainId } = await deployFixture();
    const v = { ...(await baseVerdict()), deadline: BigInt((await ethers.provider.getBlock("latest"))!.timestamp - 1) };
    const sig = await signVerdict(evaluator, await registry.getAddress(), chainId, v);
    await expect(registry.connect(relayer).recordVerdict(v, "Meets rubric: tests pass", sig))
      .to.be.revertedWithCustomError(registry, "SignatureExpired");
  });

  it("rejects a reason that does not match its hash", async () => {
    const { relayer, evaluator, registry, chainId } = await deployFixture();
    const v = await baseVerdict();
    const sig = await signVerdict(evaluator, await registry.getAddress(), chainId, v);
    await expect(registry.connect(relayer).recordVerdict(v, "different reason", sig))
      .to.be.revertedWithCustomError(registry, "ReasonHashMismatch");
  });

  it("validates status, confidence and bounty id", async () => {
    const { relayer, evaluator, registry, chainId } = await deployFixture();

    const sigFor = async (v: Awaited<ReturnType<typeof baseVerdict>>) =>
      signVerdict(evaluator, await registry.getAddress(), chainId, v);

    const zero = { ...(await baseVerdict()), status: 0 };
    await expect(registry.connect(relayer).recordVerdict(zero, "Meets rubric: tests pass", await sigFor(zero)))
      .to.be.revertedWithCustomError(registry, "InvalidStatus");

    const four = { ...(await baseVerdict()), status: 4 };
    await expect(registry.connect(relayer).recordVerdict(four, "Meets rubric: tests pass", await sigFor(four)))
      .to.be.revertedWithCustomError(registry, "InvalidStatus");

    const conf = { ...(await baseVerdict()), status: 2, confidenceBps: 10_001 };
    await expect(registry.connect(relayer).recordVerdict(conf, "Meets rubric: tests pass", await sigFor(conf)))
      .to.be.revertedWithCustomError(registry, "InvalidConfidence");

    const noId = { ...(await baseVerdict()), bountyId: 0n };
    await expect(registry.connect(relayer).recordVerdict(noId, "Meets rubric: tests pass", await sigFor(noId)))
      .to.be.revertedWithCustomError(registry, "InvalidBountyId");
  });
});
