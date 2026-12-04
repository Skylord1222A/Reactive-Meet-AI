// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { ReentrancyGuard } from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import { IPayable } from "./lib/reactive/interfaces/IPayable.sol";
import { AbstractCallback } from "./lib/reactive/base/AbstractCallback.sol";
import { IERC20 } from "./interfaces/IERC20.sol";

/// @title BountyEscrow
/// @notice Holds USDC for bounties on Base Sepolia and releases it when a Reactive Network
///         callback reports an APPROVED AI verdict. The contract is the callback recipient, so
///         every settlement is authenticated against the callback proxy (msg.sender) and the
///         reactive contract address injected into the payload's first argument.
contract BountyEscrow is AbstractCallback, ReentrancyGuard {
    enum Status {
        Open,
        Submitted,
        Paid,
        Locked,
        Cancelled
    }

    struct Bounty {
        address creator;
        address developer;
        uint256 reward;
        uint64 deadline;
        uint64 createdAt;
        uint8 status;
        string title;
        string rubric;
        string evidenceURI;
        /// @dev Set when an AI verdict locks the bounty; the creator may refund only after
        ///      LOCK_REVIEW_PERIOD has elapsed, leaving a defined human-review window.
        uint64 lockedAt;
    }

    /// @dev Verdict codes must match the backend and VerdictRegistry.
    uint8 public constant VERDICT_APPROVED = 1;
    uint8 public constant VERDICT_REJECTED = 2;
    uint8 public constant VERDICT_NEEDS_REVIEW = 3;

    /// @dev Minimum delay between an AI lock and a creator refund. The creator can always
    ///      release locked funds to the developer immediately; refunding themselves waits
    ///      for this window so a NEEDS_REVIEW outcome cannot be used as a fast rug pull.
    uint64 public constant LOCK_REVIEW_PERIOD = 7 days;

    IERC20 public immutable USDC;
    uint256 public nextBountyId = 1;
    mapping(uint256 => Bounty) public bounties;
    mapping(uint256 => bool) public verdictApplied;

    event BountyCreated(
        uint256 indexed bountyId,
        address indexed creator,
        uint256 reward,
        uint64 deadline,
        string title
    );
    event WorkSubmitted(uint256 indexed bountyId, address indexed developer, string evidenceURI);
    event VerdictApplied(
        uint256 indexed bountyId,
        uint8 indexed status,
        bool paid,
        address indexed developer,
        uint256 amount
    );
    event FundsReleased(uint256 indexed bountyId, address indexed developer, uint256 amount);
    event BountyCancelled(uint256 indexed bountyId, address indexed creator, uint256 amount);
    event LockedResolved(uint256 indexed bountyId, bool paidDeveloper, address indexed recipient, uint256 amount);

    error InvalidReward();
    error DeadlineInPast();
    error EmptyField();
    error BountyNotFound(uint256 bountyId);
    error NotOpen(uint256 bountyId);
    error DeadlinePassed(uint256 bountyId);
    error NotSubmitted(uint256 bountyId);
    error VerdictAlreadyApplied(uint256 bountyId);
    error FundingFailed();
    error NotCreator(uint256 bountyId);
    error NotCancellable(uint256 bountyId);
    error NotLocked(uint256 bountyId);
    error ReviewPeriodActive(uint256 bountyId, uint64 unlocksAt);
    error InvalidVerdictStatus(uint8 status);

    constructor(
        IERC20 usdc_,
        IPayable callbackProxy_,
        address reactiveSender_
    ) payable AbstractCallback(callbackProxy_, reactiveSender_) {
        USDC = usdc_;
    }

    /// @notice Creates a bounty and pulls the reward into escrow. Caller must approve USDC first.
    function createBounty(
        uint256 reward_,
        uint64 deadline_,
        string calldata title_,
        string calldata rubric_
    ) external nonReentrant returns (uint256 bountyId) {
        if (reward_ == 0) revert InvalidReward();
        if (deadline_ <= block.timestamp) revert DeadlineInPast();
        if (bytes(title_).length == 0 || bytes(rubric_).length == 0) revert EmptyField();

        bountyId = nextBountyId++;
        bounties[bountyId] = Bounty({
            creator: msg.sender,
            developer: address(0),
            reward: reward_,
            deadline: deadline_,
            createdAt: uint64(block.timestamp),
            status: uint8(Status.Open),
            title: title_,
            rubric: rubric_,
            evidenceURI: "",
            lockedAt: 0
        });

        if (!USDC.transferFrom(msg.sender, address(this), reward_)) revert FundingFailed();
        emit BountyCreated(bountyId, msg.sender, reward_, deadline_, title_);
    }

    /// @notice Submits work for an open bounty. The backend listens for WorkSubmitted.
    function submitWork(uint256 bountyId, string calldata evidenceURI_) external {
        Bounty storage b = _get(bountyId);
        if (b.status != uint8(Status.Open)) revert NotOpen(bountyId);
        if (block.timestamp > b.deadline) revert DeadlinePassed(bountyId);
        if (bytes(evidenceURI_).length == 0) revert EmptyField();

        b.developer = msg.sender;
        b.evidenceURI = evidenceURI_;
        b.status = uint8(Status.Submitted);

        emit WorkSubmitted(bountyId, msg.sender, evidenceURI_);
    }

    /// @notice Creator-only escape hatch for bounties nobody submitted to. Once work has been
    ///         submitted the creator can no longer cancel, so a developer is never rugged.
    function cancelBounty(uint256 bountyId) external nonReentrant {
        Bounty storage b = _get(bountyId);
        if (msg.sender != b.creator) revert NotCreator(bountyId);
        if (b.status != uint8(Status.Open)) revert NotCancellable(bountyId);

        b.status = uint8(Status.Cancelled);
        if (!USDC.transfer(b.creator, b.reward)) revert FundingFailed();
        emit BountyCancelled(bountyId, b.creator, b.reward);
    }

    /// @notice Human review of an AI-locked bounty. Only the creator may resolve it, and the
    ///         outcome is limited to paying the developer or refunding themselves.
    ///         Paying the developer is always allowed; refunding the creator is gated by
    ///         LOCK_REVIEW_PERIOD after the lock.
    function resolveLocked(uint256 bountyId, bool payDeveloper_) external nonReentrant {
        Bounty storage b = _get(bountyId);
        if (msg.sender != b.creator) revert NotCreator(bountyId);
        if (b.status != uint8(Status.Locked)) revert NotLocked(bountyId);

        if (payDeveloper_) {
            b.status = uint8(Status.Paid);
            if (!USDC.transfer(b.developer, b.reward)) revert FundingFailed();
            emit FundsReleased(bountyId, b.developer, b.reward);
            emit LockedResolved(bountyId, true, b.developer, b.reward);
        } else {
            uint64 unlocksAt = b.lockedAt + LOCK_REVIEW_PERIOD;
            if (block.timestamp < unlocksAt) revert ReviewPeriodActive(bountyId, unlocksAt);
            b.status = uint8(Status.Cancelled);
            if (!USDC.transfer(b.creator, b.reward)) revert FundingFailed();
            emit LockedResolved(bountyId, false, b.creator, b.reward);
        }
    }

    /// @notice Cross-chain entry point. Only the callback proxy may call, and only on behalf of
    ///         the reactive contract configured at construction. Called by Reactive Lasna.
    /// @param reactive_ Injected by the proxy: the reactive contract that requested this callback.
    /// @param bountyId The bounty the verdict belongs to (topic1 of VerdictRecorded).
    /// @param status_ 1 = APPROVED, 2 = REJECTED, 3 = NEEDS_REVIEW.
    function onVerdictCallback(
        address reactive_,
        uint256 bountyId,
        uint8 status_
    ) external onlyServiceProvider onlyCallbackSender(reactive_) nonReentrant {
        Bounty storage b = bounties[bountyId];
        if (b.creator == address(0)) revert BountyNotFound(bountyId);
        if (verdictApplied[bountyId]) revert VerdictAlreadyApplied(bountyId);
        // Defense in depth: the registry and reactive contract only ever produce 1..3, but an
        // explicit guard keeps an unexpected code from silently locking funds.
        if (
            status_ != VERDICT_APPROVED &&
            status_ != VERDICT_REJECTED &&
            status_ != VERDICT_NEEDS_REVIEW
        ) revert InvalidVerdictStatus(status_);
        // A callback for a bounty that is no longer awaiting a verdict is a no-op rather than a
        // revert: a revert would still be billed to this contract and surface as CallbackFailure.
        if (b.status != uint8(Status.Submitted)) return;

        verdictApplied[bountyId] = true;

        if (status_ == VERDICT_APPROVED) {
            b.status = uint8(Status.Paid);
            if (!USDC.transfer(b.developer, b.reward)) revert FundingFailed();
            emit FundsReleased(bountyId, b.developer, b.reward);
            emit VerdictApplied(bountyId, status_, true, b.developer, b.reward);
        } else {
            // REJECTED / NEEDS_REVIEW: funds stay locked until the creator resolves them.
            b.status = uint8(Status.Locked);
            b.lockedAt = uint64(block.timestamp);
            emit VerdictApplied(bountyId, status_, false, b.developer, 0);
        }
    }

    /// @notice Settles outstanding callback debt from this contract's ETH balance.
    function coverDebt() external {
        _coverDebt();
    }

    function _get(uint256 bountyId) private view returns (Bounty storage b) {
        b = bounties[bountyId];
        if (b.creator == address(0)) revert BountyNotFound(bountyId);
    }
}
