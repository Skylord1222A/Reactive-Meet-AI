// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { EIP712 } from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import { ECDSA } from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/// @title VerdictRegistry
/// @notice Records AI verdicts on Base Sepolia. Verdicts are authorized by an EIP-712 signature
///         from a dedicated evaluator wallet; the transaction itself can be relayed by anyone.
///         VerdictRecorded is the event the Reactive contract subscribes to.
contract VerdictRegistry is EIP712 {
    /// @dev Shared numeric encoding across backend, registry and escrow.
    enum Verdict {
        None,
        Approved,
        Rejected,
        NeedsReview
    }

    struct VerdictRecord {
        uint8 status;
        bytes32 evidenceHash;
        uint16 confidenceBps;
        address evaluator;
        address relayer;
        uint64 recordedAt;
        string reason;
    }

    struct SignedVerdict {
        uint256 bountyId;
        uint8 status;
        bytes32 evidenceHash;
        uint16 confidenceBps;
        bytes32 reasonHash;
        uint64 deadline;
    }

    bytes32 public constant VERDICT_TYPEHASH =
        keccak256(
            "Verdict(uint256 bountyId,uint8 status,bytes32 evidenceHash,uint16 confidenceBps,bytes32 reasonHash,uint64 deadline)"
        );

    address public immutable evaluator;

    mapping(uint256 => VerdictRecord) private _records;
    mapping(uint256 => bool) public recorded;

    event VerdictRecorded(
        uint256 indexed bountyId,
        uint8 indexed status,
        bytes32 evidenceHash,
        uint16 confidenceBps,
        address indexed evaluator,
        string reason
    );

    error InvalidBountyId();
    error InvalidStatus(uint8 status);
    error InvalidConfidence(uint16 confidenceBps);
    error VerdictAlreadyRecorded(uint256 bountyId);
    error SignatureExpired(uint64 deadline);
    error ReasonHashMismatch();
    error NotEvaluator(address signer, address expected);

    constructor(address evaluator_) EIP712("AutonomousComputeJudge", "1") {
        require(evaluator_ != address(0), "evaluator required");
        evaluator = evaluator_;
    }

    /// @notice Records a signed verdict. Reverts unless the signature recovers to `evaluator`.
    /// @param v The signed payload. `reasonHash` must be keccak256 of `reason_`.
    /// @param reason_ Human-readable model rationale, stored for audit.
    /// @param signature 65-byte EIP-712 signature from the evaluator wallet.
    function recordVerdict(
        SignedVerdict calldata v,
        string calldata reason_,
        bytes calldata signature
    ) external {
        if (v.bountyId == 0) revert InvalidBountyId();
        if (v.status < uint8(Verdict.Approved) || v.status > uint8(Verdict.NeedsReview)) {
            revert InvalidStatus(v.status);
        }
        if (v.confidenceBps > 10_000) revert InvalidConfidence(v.confidenceBps);
        if (recorded[v.bountyId]) revert VerdictAlreadyRecorded(v.bountyId);
        if (block.timestamp > v.deadline) revert SignatureExpired(v.deadline);
        if (keccak256(bytes(reason_)) != v.reasonHash) revert ReasonHashMismatch();

        bytes32 structHash = keccak256(
            abi.encode(
                VERDICT_TYPEHASH,
                v.bountyId,
                v.status,
                v.evidenceHash,
                v.confidenceBps,
                v.reasonHash,
                v.deadline
            )
        );
        address signer = ECDSA.recover(_hashTypedDataV4(structHash), signature);
        if (signer != evaluator) revert NotEvaluator(signer, evaluator);

        recorded[v.bountyId] = true;
        _records[v.bountyId] = VerdictRecord({
            status: v.status,
            evidenceHash: v.evidenceHash,
            confidenceBps: v.confidenceBps,
            evaluator: signer,
            relayer: msg.sender,
            recordedAt: uint64(block.timestamp),
            reason: reason_
        });

        emit VerdictRecorded(v.bountyId, v.status, v.evidenceHash, v.confidenceBps, signer, reason_);
    }

    /// @notice Returns the stored verdict for a bounty (zeroed if none).
    function getVerdict(uint256 bountyId) external view returns (VerdictRecord memory) {
        return _records[bountyId];
    }

    /// @notice Recomputes the EIP-712 digest, for off-chain parity checks and tests.
    function verdictDigest(SignedVerdict calldata v) external view returns (bytes32) {
        return
            _hashTypedDataV4(
                keccak256(
                    abi.encode(
                        VERDICT_TYPEHASH,
                        v.bountyId,
                        v.status,
                        v.evidenceHash,
                        v.confidenceBps,
                        v.reasonHash,
                        v.deadline
                    )
                )
            );
    }
}
