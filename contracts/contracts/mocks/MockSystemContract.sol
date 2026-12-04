// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { ISystemContract } from "../lib/reactive/interfaces/ISystemContract.sol";

/// @notice Test double for the Reactive system contract. Installed at 0x8888...8888 via
///         hardhat_setCode so that reactive contracts can be deployed and exercised locally.
///         It records subscription and callback requests as events instead of performing them.
contract MockSystemContract is ISystemContract {
    event SubscribeCalled(
        uint256 chainId_,
        address contract_,
        uint256 topic0_,
        uint256 topic1_,
        uint256 topic2_,
        uint256 topic3_
    );
    event UnsubscribeCalled(
        uint256 chainId_,
        address contract_,
        uint256 topic0_,
        uint256 topic1_,
        uint256 topic2_,
        uint256 topic3_
    );
    event CallbackRequested(
        uint256 chainId_,
        address recipient_,
        uint64 gasLimit_,
        bytes payload_
    );

    receive() external payable override {}

    function debt(address) external pure override returns (uint256) {
        return 0;
    }

    function subscribe(
        uint256 chainId_,
        address contract_,
        uint256 topic0_,
        uint256 topic1_,
        uint256 topic2_,
        uint256 topic3_
    ) external override {
        emit SubscribeCalled(chainId_, contract_, topic0_, topic1_, topic2_, topic3_);
    }

    function unsubscribe(
        uint256 chainId_,
        address contract_,
        uint256 topic0_,
        uint256 topic1_,
        uint256 topic2_,
        uint256 topic3_
    ) external override {
        emit UnsubscribeCalled(chainId_, contract_, topic0_, topic1_, topic2_, topic3_);
    }

    function requestCallback(CallbackVersion, bytes memory) external pure override {
        revert("not implemented in mock");
    }

    function requestCallbackV_1_0(CallbackConfiguration_V_1_0 memory config_) external override {
        emit CallbackRequested(config_.chainId, config_.recipient, config_.gasLimit, config_.payload);
    }
}
