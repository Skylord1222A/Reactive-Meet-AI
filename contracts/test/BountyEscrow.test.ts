import { expect } from "chai";
import { ethers, network } from "hardhat";

const SYSTEM_ADDRESS = "0x8888888888888888888888888888888888888888";

const STATUS = { Open: 0, Submitted: 1, Paid: 2, Locked: 3, Cancelled: 4 };
const VERDICT = { APPROVED: 1, REJECTED: 2, NEEDS_REVIEW: 3 };

async function latestDeadline(offsetSeconds = 3600): Promise<bigint> {
  const block = await ethers.provider.getBlock("latest");
  return BigInt(block!.timestamp + offsetSeconds);
}

async function increaseTime(seconds: number) {
  await network.provider.send("evm_increaseTime", [seconds]);
  await network.provider.send("evm_mine", []);
}

async function impersonate(address: string) {
  await network.provider.send("hardhat_impersonateAccount", [address]);
  await network.provider.send("hardhat_setBalance", [address, "0x56BC75E2D63100000"]);
  return ethers.getSigner(address);
}

describe("BountyEscrow", () => {
  async function deployFixture() {
    const [creator, developer, stranger] = await ethers.getSigners();

    const usdc = await (await ethers.getContractFactory("MockUSDC")).deploy();
    const proxy = await (await ethers.getContractFactory("MockCallbackProxy")).deploy();
    const reactive = ethers.Wallet.createRandom().address;

    const escrow = await (
      await ethers.getContractFactory("BountyEscrow")
    ).deploy(await usdc.getAddress(), await proxy.getAddress(), reactive);

    const reward = 1_000_000n; // 1 USDC
    await usdc.mint(creator.address, reward * 10n);
    await usdc.connect(creator).approve(await escrow.getAddress(), ethers.MaxUint256);

    return { creator, developer, stranger, usdc, proxy, reactive, escrow, reward };
  }

  async function createAndSubmit() {
    const ctx = await deployFixture();
    const deadline = await latestDeadline();
    await ctx.escrow
      .connect(ctx.creator)
      .createBounty(ctx.reward, deadline, "Port a library", "Tests pass, no regressions, MIT licensed");
    await ctx.escrow.connect(ctx.developer).submitWork(1, "https://example.com/pr/1");
    return { ...ctx, deadline };
  }

  it("creates a bounty and escrows USDC", async () => {
    const { creator, usdc, escrow, reward } = await deployFixture();
    const deadline = await latestDeadline();

    await expect(escrow.connect(creator).createBounty(reward, deadline, "Port a library", "rubric"))
      .to.emit(escrow, "BountyCreated")
      .withArgs(1, creator.address, reward, deadline, "Port a library");

    expect(await usdc.balanceOf(await escrow.getAddress())).to.equal(reward);
    const bounty = await escrow.bounties(1);
    expect(bounty.creator).to.equal(creator.address);
    expect(bounty.status).to.equal(STATUS.Open);
    expect(bounty.title).to.equal("Port a library");
    expect(bounty.rubric).to.equal("rubric");
  });

  it("rejects zero rewards, past deadlines and empty fields", async () => {
    const { creator, escrow } = await deployFixture();
    const deadline = await latestDeadline();
    const past = BigInt((await ethers.provider.getBlock("latest"))!.timestamp - 1);

    await expect(escrow.connect(creator).createBounty(0, deadline, "t", "r")).to.be.revertedWithCustomError(escrow, "InvalidReward");
    await expect(escrow.connect(creator).createBounty(1n, past, "t", "r")).to.be.revertedWithCustomError(escrow, "DeadlineInPast");
    await expect(escrow.connect(creator).createBounty(1n, deadline, "", "r")).to.be.revertedWithCustomError(escrow, "EmptyField");
  });

  it("accepts work submission and emits WorkSubmitted", async () => {
    const { creator, developer, escrow, reward } = await deployFixture();
    const deadline = await latestDeadline();
    await escrow.connect(creator).createBounty(reward, deadline, "t", "r");

    await expect(escrow.connect(developer).submitWork(1, "ipfs://bafy"))
      .to.emit(escrow, "WorkSubmitted")
      .withArgs(1, developer.address, "ipfs://bafy");

    const bounty = await escrow.bounties(1);
    expect(bounty.developer).to.equal(developer.address);
    expect(bounty.status).to.equal(STATUS.Submitted);
    expect(bounty.evidenceURI).to.equal("ipfs://bafy");
  });

  it("accepts submissions up to the deadline, then rejects once passed", async () => {
    const { creator, developer, escrow, reward } = await deployFixture();
    const deadline = await latestDeadline(100);
    await escrow.connect(creator).createBounty(reward, deadline, "t", "r");
    await increaseTime(200);
    await expect(escrow.connect(developer).submitWork(1, "late")).to.be.revertedWithCustomError(escrow, "DeadlinePassed");
  });

  it("only the callback proxy may deliver a verdict", async () => {
    const { escrow, reactive, stranger } = await createAndSubmit();
    await expect(
      escrow.connect(stranger).onVerdictCallback(reactive, 1, VERDICT.APPROVED)
    ).to.be.revertedWithCustomError(escrow, "NotAuthorized");
  });

  it("rejects a verdict whose injected sender is not the configured reactive contract", async () => {
    const { escrow, proxy } = await createAndSubmit();
    const proxySigner = await impersonate(await proxy.getAddress());
    await expect(
      escrow.connect(proxySigner).onVerdictCallback(ethers.Wallet.createRandom().address, 1, VERDICT.APPROVED)
    ).to.be.revertedWithCustomError(escrow, "CallbackNotAuthorized");
  });

  it("pays the developer on APPROVED", async () => {
    const { escrow, proxy, reactive, developer, usdc, reward } = await createAndSubmit();
    const proxySigner = await impersonate(await proxy.getAddress());

    await expect(escrow.connect(proxySigner).onVerdictCallback(reactive, 1, VERDICT.APPROVED))
      .to.emit(escrow, "FundsReleased")
      .withArgs(1, developer.address, reward)
      .and.to.emit(escrow, "VerdictApplied")
      .withArgs(1, VERDICT.APPROVED, true, developer.address, reward);

    expect(await usdc.balanceOf(developer.address)).to.equal(reward);
    expect(await usdc.balanceOf(await escrow.getAddress())).to.equal(0);
    expect((await escrow.bounties(1)).status).to.equal(STATUS.Paid);
    expect(await escrow.verdictApplied(1)).to.equal(true);
  });

  it("locks funds on REJECTED and NEEDS_REVIEW", async () => {
    const { escrow, proxy, reactive, usdc, reward } = await createAndSubmit();
    const proxySigner = await impersonate(await proxy.getAddress());

    await expect(escrow.connect(proxySigner).onVerdictCallback(reactive, 1, VERDICT.REJECTED))
      .to.emit(escrow, "VerdictApplied")
      .withArgs(1, VERDICT.REJECTED, false, (await escrow.bounties(1)).developer, 0);

    expect((await escrow.bounties(1)).status).to.equal(STATUS.Locked);
    expect(await usdc.balanceOf(await escrow.getAddress())).to.equal(reward);
  });

  it("treats NEEDS_REVIEW as locked", async () => {
    const { escrow, proxy, reactive } = await createAndSubmit();
    const proxySigner = await impersonate(await proxy.getAddress());
    await escrow.connect(proxySigner).onVerdictCallback(reactive, 1, VERDICT.NEEDS_REVIEW);
    expect((await escrow.bounties(1)).status).to.equal(STATUS.Locked);
  });

  it("prevents a second verdict for the same bounty", async () => {
    const { escrow, proxy, reactive } = await createAndSubmit();
    const proxySigner = await impersonate(await proxy.getAddress());
    await escrow.connect(proxySigner).onVerdictCallback(reactive, 1, VERDICT.REJECTED);
    await expect(
      escrow.connect(proxySigner).onVerdictCallback(reactive, 1, VERDICT.APPROVED)
    ).to.be.revertedWithCustomError(escrow, "VerdictAlreadyApplied");
  });

  it("silently ignores verdicts for bounties not awaiting review", async () => {
    const { creator, escrow, proxy, reactive, reward } = await deployFixture();
    const deadline = await latestDeadline();
    await escrow.connect(creator).createBounty(reward, deadline, "t", "r");
    const proxySigner = await impersonate(await proxy.getAddress());

    const tx = await escrow.connect(proxySigner).onVerdictCallback(reactive, 1, VERDICT.APPROVED);
    await expect(tx).to.not.emit(escrow, "VerdictApplied");
    expect((await escrow.bounties(1)).status).to.equal(STATUS.Open);
  });

  it("reverts for unknown bounties", async () => {
    const { escrow, proxy, reactive } = await deployFixture();
    const proxySigner = await impersonate(await proxy.getAddress());
    await expect(
      escrow.connect(proxySigner).onVerdictCallback(reactive, 99, VERDICT.APPROVED)
    ).to.be.revertedWithCustomError(escrow, "BountyNotFound");
  });

  it("accepts ETH for callback fees and covers debt", async () => {
    const { creator, escrow } = await deployFixture();
    await creator.sendTransaction({ to: await escrow.getAddress(), value: ethers.parseEther("0.001") });
    expect(await ethers.provider.getBalance(await escrow.getAddress())).to.equal(ethers.parseEther("0.001"));
    await expect(escrow.coverDebt()).to.not.be.reverted; // proxy returns 0 debt
  });

  it("lets only the creator cancel an open bounty and refunds the reward", async () => {
    const { creator, stranger, escrow, usdc, reward } = await deployFixture();
    const deadline = await latestDeadline();
    await escrow.connect(creator).createBounty(reward, deadline, "t", "r");
    const before = await usdc.balanceOf(creator.address);

    await expect(escrow.connect(stranger).cancelBounty(1)).to.be.revertedWithCustomError(escrow, "NotCreator");
    await expect(escrow.connect(creator).cancelBounty(1))
      .to.emit(escrow, "BountyCancelled")
      .withArgs(1, creator.address, reward);

    expect(await usdc.balanceOf(creator.address)).to.equal(before + reward);
    expect(await usdc.balanceOf(await escrow.getAddress())).to.equal(0);
    expect((await escrow.bounties(1)).status).to.equal(STATUS.Cancelled);
    await expect(escrow.connect(creator).cancelBounty(1)).to.be.revertedWithCustomError(escrow, "NotCancellable");
  });

  it("cannot cancel after work was submitted", async () => {
    const { creator, escrow } = await createAndSubmit();
    await expect(escrow.connect(creator).cancelBounty(1)).to.be.revertedWithCustomError(escrow, "NotCancellable");
  });

  it("lets the creator pay the developer out of a locked bounty immediately", async () => {
    const { creator, developer, escrow, proxy, reactive, usdc, reward } = await createAndSubmit();
    const proxySigner = await impersonate(await proxy.getAddress());
    await escrow.connect(proxySigner).onVerdictCallback(reactive, 1, VERDICT.REJECTED);

    await expect(escrow.connect(creator).resolveLocked(1, true))
      .to.emit(escrow, "LockedResolved")
      .withArgs(1, true, developer.address, reward);
    expect(await usdc.balanceOf(developer.address)).to.equal(reward);
    expect((await escrow.bounties(1)).status).to.equal(STATUS.Paid);
  });

  it("gates a creator refund behind the review period, then allows it once", async () => {
    const { creator, stranger, escrow, proxy, reactive, usdc, reward } = await createAndSubmit();
    const proxySigner = await impersonate(await proxy.getAddress());
    await escrow.connect(proxySigner).onVerdictCallback(reactive, 1, VERDICT.NEEDS_REVIEW);
    const before = await usdc.balanceOf(creator.address);

    await expect(escrow.connect(stranger).resolveLocked(1, false)).to.be.revertedWithCustomError(
      escrow,
      "NotCreator"
    );
    await expect(escrow.connect(creator).resolveLocked(1, false)).to.be.revertedWithCustomError(
      escrow,
      "ReviewPeriodActive"
    );

    await increaseTime(7 * 24 * 3600 + 1);

    await expect(escrow.connect(creator).resolveLocked(1, false))
      .to.emit(escrow, "LockedResolved")
      .withArgs(1, false, creator.address, reward);
    expect(await usdc.balanceOf(creator.address)).to.equal(before + reward);
    expect((await escrow.bounties(1)).status).to.equal(STATUS.Cancelled);
    await expect(escrow.connect(creator).resolveLocked(1, false)).to.be.revertedWithCustomError(
      escrow,
      "NotLocked"
    );
  });

  it("rejects resolving a bounty that is not locked", async () => {
    const { creator, escrow } = await createAndSubmit();
    await expect(escrow.connect(creator).resolveLocked(1, true)).to.be.revertedWithCustomError(escrow, "NotLocked");
  });

  it("rejects unsupported verdict status codes explicitly", async () => {
    const { escrow, proxy, reactive } = await createAndSubmit();
    const proxySigner = await impersonate(await proxy.getAddress());
    for (const status of [0, 4, 255]) {
      await expect(
        escrow.connect(proxySigner).onVerdictCallback(reactive, 1, status)
      ).to.be.revertedWithCustomError(escrow, "InvalidVerdictStatus");
    }
  });
});
