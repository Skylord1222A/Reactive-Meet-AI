# Vendored Reactive library

These files are copied **verbatim** from the official Reactive Network repository:

- Source: https://github.com/Reactive-Network/reactive-lib-omni (`master`)
- Fetched: 2026-12-04
- Files: `src/interfaces/{IPayable,IPayer,ISubscriptionService,ISystemContract,IReactive}.sol`,
  `src/base/{AbstractPayer,AbstractReactive,AbstractCallback}.sol`

Why vendored: the library is not published to npm; the official demos consume it as a
git submodule with the Foundry remapping `reactive-lib/=lib/reactive-lib/src/`.
Hardhat has no remapping support, so the same sources are copied here and imported by
relative path. Do not edit them — re-copy from upstream if the library changes.

The upstream files carry the SPDX identifier `UNLICENSED`. They are used here under the
terms Reactive Network publishes them for developers. If you fork this project, review
that licensing note before redistributing.

The only local addition is `IERC20.sol` (OpenZeppelin-style minimal interface), which is
**not** part of Reactive.
