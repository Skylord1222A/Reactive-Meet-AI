// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { IPayable } from "../lib/reactive/interfaces/IPayable.sol";

/// @notice Minimal stand-in for the Reactive callback proxy: authenticates nothing itself,
///         but satisfies the IPayable surface AbstractPayer/AbstractCallback expect.
contract MockCallbackProxy is IPayable {
    receive() external payable override {}

    function debt(address) external pure override returns (uint256) {
        return 0;
    }
}
