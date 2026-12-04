// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { AbstractReactive } from "../lib/reactive/base/AbstractReactive.sol";
import { ISystemContract } from "../lib/reactive/interfaces/ISystemContract.sol";

/// @title VerdictReactive
/// @notice Runs on Reactive Lasna. Subscribes to VerdictRecorded on Base Sepolia and forwards
///         each verdict to the BountyEscrow there as a cross-chain callback.
/// @dev Omni pattern (no RVM): the system contract at 0x8888...8888 delivers logs to react(),
///      and callbacks are requested through SYSTEM.requestCallbackV_1_0.
contract VerdictReactive is AbstractReactive {
    uint256 public constant BASE_SEPOLIA_CHAIN_ID = 84532;

    /// @dev keccak256("VerdictRecorded(uint256,uint8,bytes32,uint16,address,string)")
    uint256 public constant VERDICT_RECORDED_TOPIC_0 =
        0x0ad7d0fd80287fdeeec98a7de285965d9480969f0226398d2d2af7dc80f61db8;

    // The destination-chain callback proxy deducts a fixed 130,000 gas (50,000 maxChargeGas +
    // 80,000 extraGas) plus intrinsic costs before forwarding, so the escrow's payout branch
    // (~96k) exceeds the ~92k it received at 250,000. 400,000 leaves ~240k of headroom.
    uint64 public constant CALLBACK_GAS_LIMIT = 400_000;

    address public immutable verdictRegistry;
    address public immutable owner;
    address public bountyEscrow;

    event BountyEscrowSet(address indexed escrow);
    event CallbackRequested(uint256 indexed bountyId, uint8 indexed status, address indexed escrow);
    event IgnoredLog(uint256 indexed chainId, address indexed contractAddress, uint256 topic0);

    error NotOwner();
    error ZeroAddress();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    constructor(address verdictRegistry_) payable {
        owner = msg.sender;
        verdictRegistry = verdictRegistry_;
        SYSTEM.subscribe(
            BASE_SEPOLIA_CHAIN_ID,
            verdictRegistry_,
            VERDICT_RECORDED_TOPIC_0,
            REACTIVE_IGNORE,
            REACTIVE_IGNORE,
            REACTIVE_IGNORE
        );
    }

    /// @notice Sets the Base Sepolia escrow that receives callbacks. Set after the escrow is deployed
    ///         (the escrow needs this contract's address at its own construction).
    function setBountyEscrow(address escrow_) external onlyOwner {
        if (escrow_ == address(0)) revert ZeroAddress();
        bountyEscrow = escrow_;
        emit BountyEscrowSet(escrow_);
    }

    function react(LogRecord memory log_) external onlySystem {
        if (log_.chainId != BASE_SEPOLIA_CHAIN_ID) return;
        if (log_.contractAddress != verdictRegistry) return;
        if (log_.topic0 != VERDICT_RECORDED_TOPIC_0) return;

        uint8 status = uint8(log_.topic2);
        // Only the three real verdict codes are actionable.
        if (status < 1 || status > 3) return;

        address escrow = bountyEscrow;
        if (escrow == address(0)) return;

        uint256 bountyId = log_.topic1;

        // The first argument MUST be an address placeholder: the callback proxy overwrites it with
        // this contract's address so the escrow can authenticate the sender.
        bytes memory payload = abi.encodeWithSignature(
            "onVerdictCallback(address,uint256,uint8)",
            address(0),
            bountyId,
            status
        );

        SYSTEM.requestCallbackV_1_0(
            ISystemContract.CallbackConfiguration_V_1_0({
                chainId: BASE_SEPOLIA_CHAIN_ID,
                recipient: escrow,
                gasLimit: CALLBACK_GAS_LIMIT,
                payload: payload
            })
        );

        emit CallbackRequested(bountyId, status, escrow);
    }
}
