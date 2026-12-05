# Autonomous Compute Judge

**AI-powered digital-work verification with automated escrow settlement.**

Autonomous Compute Judge lets a creator escrow USDC against an on-chain rubric. When a
developer submits evidence of completed work, an off-chain Node.js service asks **Gemini**
to evaluate it against that rubric, validates the result, and signs an EIP-712 verdict with
a dedicated evaluator key. The signed verdict is recorded in **VerdictRegistry** on Base
Sepolia; **Reactive Lasna** observes `VerdictRecorded` and issues a cross-chain callback to
**BountyEscrow**, which pays the developer on `APPROVED` and locks the funds for human
review on any other outcome. If Gemini cannot return a valid evaluation because of an
eligible availability, timeout, rate-limit, network or service failure, **Groq** is used as
a fallback under the same rubric, evidence, schema and validator.

Built for the Reactive Omni Buildathon, **Reactive Meets AI** track.

## Live Testnet Evidence

**Live demo:** <https://reactive-meet-ai.vercel.app>

**Networks:** Base Sepolia (chain ID 84532) and Reactive Lasna (chain ID 5318007). These are
testnets; **no mainnet deployment exists**.

**Deployed contracts**

| Contract | Network | Address |
|---|---|---|
| BountyEscrow | Base Sepolia | [`0x8e1896C3B70b3ff7384aAA8Abe88Beea648d4A2f`](https://sepolia.basescan.org/address/0x8e1896C3B70b3ff7384aAA8Abe88Beea648d4A2f) |
| VerdictRegistry | Base Sepolia | [`0x42e936ffD69E3288eDBc4aa500E6Db0BDaB037A8`](https://sepolia.basescan.org/address/0x42e936ffD69E3288eDBc4aa500E6Db0BDaB037A8) |
| VerdictReactive | Reactive Lasna | [`0xCA64550c0a73ccf088CDa703CA8B838d08756666`](https://lasna.reactscan.net/address/0xCA64550c0a73ccf088CDa703CA8B838d08756666) |

### Bounty #1 — paid end to end

- Submission: **Implement a CSV row validator**
- Reward: **5 USDC**
- AI verdict: **APPROVED at 100% confidence**
- Evidence: **6/6 tests passing**, **MIT licence** included
- Settlement: **confirmed Reactive callback** and **successful 5 USDC payout**
- Payout block: **67242510**
- Payout transaction:
  [`0x187166290038f4ef27a7b30a606ad0e7eba3b95ae725ea41384bd6a11c765da0`](https://sepolia.basescan.org/tx/0x187166290038f4ef27a7b30a606ad0e7eba3b95ae725ea41384bd6a11c765da0)

The complete six-transaction Bounty #1 trail is listed in the
[on-chain transaction ledger](#complete-on-chain-transaction-ledger).

**Demo video:** [**Full 3-Minute Demo (Parts 1–3)**](https://youtu.be/aJhC6EkcxLw?is=P46isNoznzH-xrS9).
Part 3 demonstrates the actual testnet payout.

> **Status (verified 5 December 2026):** V2 is deployed on Base Sepolia and Reactive Lasna.
> Seven bounties were created and submitted on the current contracts: **15 USDC funded,
> 10 USDC paid, 5 USDC locked** (2 APPROVED, 4 REJECTED, 1 NEEDS_REVIEW). Bounty #1 and
> #3 settled through the Reactive callback; #2 and #4–#7 remain locked. Local verification:
> 43/43 Hardhat tests and 50/50 backend tests. **Testnets only — there is no mainnet
> deployment.**

> **Demo note:** this testnet demonstration used a single test wallet for the bounty creator, developer, and evaluator roles, for convenience. In the design, the evaluator is a separate signing key, and disputed submissions stay locked for human review.

## Judge quick facts

- **What it does:** verifies submitted digital work with AI, records the verdict on-chain,
  and settles an escrowed bounty automatically when the verdict is approved.
- **Problem it solves:** creators and developers need an inspectable decision step before
  money moves. This project places AI evaluation off-chain, the signed verdict on-chain, and
  the USDC release behind a Reactive Network callback.
- **Core stack:** Solidity 0.8.29 (Hardhat) · Node.js + TypeScript backend · Next.js 15
  frontend · Gemini with Groq fallback · Reactive Network (Lasna).
- **Proof of execution:** [Seven-Bounty Test Results](#seven-bounty-test-results) — seven
  current bounties, 15 USDC funded, 10 USDC paid, 5 USDC locked. Bounty #1's payout is at
  block 67242510; the full hash trail is in the
  [transaction ledger](#complete-on-chain-transaction-ledger).
- **Current bounty count:** **seven** on-chain bounties (IDs 1–7). There is no eighth bounty.
- **Networks:** Base Sepolia (chain ID 84532) and Reactive Lasna (chain ID 5318007).

## Project Links

| Resource | URL |
|----------|-----|
| GitHub repository | https://github.com/Skylord1222A/Reactive-Meet-AI |
| Live application | https://reactive-meet-ai.vercel.app |
| Backend health check | https://reactive-meet-ai-production.up.railway.app/health |
| **Full 3-Minute Demo (Parts 1–3)** | https://youtu.be/aJhC6EkcxLw?is=P46isNoznzH-xrS9 |

The health endpoint is a liveness probe and intentionally returns only `{"ok":true}`;
operational detail is kept in backend logs and the persisted state file. **Part 3** of the
[Full 3-Minute Demo (Parts 1–3)](https://youtu.be/aJhC6EkcxLw?is=P46isNoznzH-xrS9)
demonstrates the actual testnet payout.

## Seven-Bounty Test Results

Seven current on-chain bounties (IDs **1–7**) were created and submitted. There is **no
eighth bounty**: `nextBountyId()` is `8`, so IDs only 1–7 exist.

| Bounty ID | Submission | Reward | AI verdict | Confidence | On-chain status | Funds |
|---|---|---:|---|---:|---|---|
| #1 | CSV Row Validator | 5 USDC | APPROVED | 100% | Paid | 5 USDC paid |
| #2 | Contact Validator | 1 USDC | NEEDS_REVIEW | 0% | Locked | 1 USDC locked |
| #3 | Product Inventory Validator | 5 USDC | APPROVED | 100% | Paid | 5 USDC paid |
| #4 | Customer Email Validator | 1 USDC | REJECTED | 100% | Locked | 1 USDC locked |
| #5 | Phone Number Validator | 1 USDC | REJECTED | 100% | Locked | 1 USDC locked |
| #6 | Username Validator | 1 USDC | REJECTED | 100% | Locked | 1 USDC locked |
| #7 | CSV Import Validator | 1 USDC | REJECTED | 100% | Locked | 1 USDC locked |

**Totals:** 7 bounties created and submitted; **15 USDC funded**; **10 USDC paid**;
**5 USDC remains locked**; **2 APPROVED, 4 REJECTED, 1 NEEDS_REVIEW**.

### Why Bounty #2 is NEEDS_REVIEW

Bounty #2 was evaluated before the model-unavailable 404 classifier was fixed. Gemini
returned a `404` stating that `models/gemini-2.5-flash` was no longer available. The
classifier in the earlier deployment treated that response as a terminal provider error, so
the Groq fallback did not activate and the verdict was recorded as **NEEDS_REVIEW with 0%**
confidence. That verdict remains on-chain.

A later code fix added narrow handling for model-unavailable 404 errors, together with
regression tests, and the updated deployment was verified. This fix affects future
evaluations only; **Bounty #2 was not retrospectively re-evaluated**.

The legacy Image Resizer record found in old local state files is **not** a current bounty
and is deliberately excluded from this table.

## Complete On-Chain Transaction Ledger

Every hash below is a real testnet transaction. The step codes are:

- **C** — `BountyCreated` (BountyEscrow, Base Sepolia)
- **S** — `WorkSubmitted` (BountyEscrow, Base Sepolia)
- **V** — `VerdictRecorded` (VerdictRegistry, Base Sepolia)
- **L** — `CallbackRequested` (VerdictReactive, Reactive Lasna)
- **A** — `VerdictApplied` callback delivery (BountyEscrow, Base Sepolia)

All recovered transaction receipts report **status 1 (success)**. A successful callback
transaction does **not** by itself mean funds were paid: the `VerdictApplied` event includes a
`paid` flag, and only #1 and #3 emitted `FundsReleased`.

Base Sepolia explorer: `https://sepolia.basescan.org/tx/<hash>` · Reactive Lasna explorer:
`https://lasna.reactscan.net/tx/<hash>`.

### Bounty #1 — CSV Row Validator

- **Approval — USDC approval (Base Sepolia):** `0xcc4203db099d97c1c2b2335ffa7734c32929df9c78dd19b4e7b48271e4892e34`
- **C — BountyCreated (Base Sepolia):** `0xa54d05512a14aa418d25492327ce6b7c33251c0ab082315c3012921e513d067a`
- **S — WorkSubmitted (Base Sepolia):** `0x71086de243a172629b9ca3d8d10c12f598041409afe9815c59745b29545f5a87`
- **V — VerdictRecorded (Base Sepolia):** `0xad5af76156feea05daf0739bb5471f1df6f311c8bc51e1df7842c612d554a8d3`
- **L — CallbackRequested (Reactive Lasna):** `0x19694ca1dfc4585d5d78702583feec0c1b92ee61372b276e68c73a3ae1f7b03e`
- **A — Base callback and payout (Base Sepolia):** `0x187166290038f4ef27a7b30a606ad0e7eba3b95ae725ea41384bd6a11c765da0`

### Bounty #2 — Contact Validator

- **C — BountyCreated (Base Sepolia):** `0x5fa313d516e0513ad59e44e9c4dee041e3a8f779e4c51926c5bada32f735d249`
- **S — WorkSubmitted (Base Sepolia):** `0xf2359bc1d47567fe74dce826082e14ccc97897cf390d71c49195df2832e86e3d`
- **V — VerdictRecorded (Base Sepolia):** `0xed574994a35a564dd52931f0b97ea0acdaef90cb36443002440a142674fc441d`
- **L — CallbackRequested (Reactive Lasna):** `0x8e8d6ee8f631879a162a3507e61087b3dc9669763c4f1714405b695d9be99b8c`
- **A — Base callback (Base Sepolia):** `0x3e3c6e048ab6419594f91af9f6974b8f3a0b71c66f9f2ad5f5e0761dece74ccf`

### Bounty #3 — Product Inventory Validator

- **C — BountyCreated (Base Sepolia):** `0x1aca11a493ce7c3cbcc564065e68164d6244ede1e81d3a9e93cf65a02e6f421b`
- **S — WorkSubmitted (Base Sepolia):** `0x9e989a54084cc0918203bd50e00468ac0c0bd77416c3d5c067f6e1584bcd10fc`
- **V — VerdictRecorded (Base Sepolia):** `0xa73d7838a96e236cb7f6ccba18c937886ec4d26db1c6616d4b7c0a24e9e170e0`
- **L — CallbackRequested (Reactive Lasna):** `0xe01fca4821015515604ae07a52fa11686a81998342440687c6396ae310a577fc`
- **A — Base callback and payout (Base Sepolia):** `0x7e5f7660bca4cdc42760a9a0f1aebebeea55a312953b1571004160efa68654f8`

### Bounty #4 — Customer Email Validator

- **C — BountyCreated (Base Sepolia):** `0x0bc397a9a0fe1e1f2f5c9af98b6dd1419bae4bc798b0a41997454ef987bb6e45`
- **S — WorkSubmitted (Base Sepolia):** `0x134129b4a95b11d9afdbc38dff39109ec940cabdc35c11e87818f91f0a062fb3`
- **V — VerdictRecorded (Base Sepolia):** `0x433a8f39748af25484e8af453c71fe3e6303d885c8e72890c1cb8e4af14fba5c`
- **L — CallbackRequested (Reactive Lasna):** `0xfebdede2f0b5803b9d5f688a49f9b35870a6d65bbc01faf83650e08c7a2f3033`
- **A — Base callback (Base Sepolia):** `0xefc1dbb0081ebc90330ef360843a71986cca7fa0b5921e95ede7dec1c84669cc`

### Bounty #5 — Phone Number Validator

- **C — BountyCreated (Base Sepolia):** `0x38dfb380bb6e5ce0b3b6263678fc4b6b5ed546a2b06906ff2d1a2b879c111b99`
- **S — WorkSubmitted (Base Sepolia):** `0xde0cbce55b8b59bc7ca34b8c394e0c2b337a46a12794836b8debdacebf151a15`
- **V — VerdictRecorded (Base Sepolia):** `0xdb8b5cc4ba2ac14ba1bb3e18c257fbef5d802250ed81d302f99b77143c7c9a1b`
- **L — CallbackRequested (Reactive Lasna):** `0xd35d082e4df897d1e31e65ea7d106f637dc37986b988bee4d26f41750ad4d08f`
- **A — Base callback (Base Sepolia):** `0xc40f9f6396d304b66c62b794b7d709bacf20936b12f8eb01b22f5fcd13c1874c`

### Bounty #6 — Username Validator

- **C — BountyCreated (Base Sepolia):** `0xeca42054b36aed9bf62661f3aada2feeb77d30d1ff0f0237dafd5b25c1ec2f77`
- **S — WorkSubmitted (Base Sepolia):** `0xcb0a8170804d928953a230d24e1d0a2bb7c9fe4cb7540b7c3bc1efab5d0fc8c6`
- **V — VerdictRecorded (Base Sepolia):** `0x92af5f22599d938f725e2cd6d7be3538a2dea1be567a00a7736a2fa92db593a9`
- **L — CallbackRequested (Reactive Lasna):** `0x3b77bd2798488ebf537d56b13675f48542ceaa7f9754c0ac2ea13e535ae90298`
- **A — Base callback (Base Sepolia):** `0xa573e6403f0fafd4e2012fd254bb21eb66ecd6a8c86bb7e6f674cd1b679125a5`

### Bounty #7 — CSV Import Validator

- **C — BountyCreated (Base Sepolia):** `0x11eed0f1a6392abff494a0269fa76d92c0e331543febb8d0c13412fee38337dc`
- **S — WorkSubmitted (Base Sepolia):** `0xa10103096ff457d281dded45a3ac9bc6c8f2a29bf8ff221446481b77d45d043c`
- **V — VerdictRecorded (Base Sepolia):** `0x59f38870ddb2829365b83dfc94606898950ea8655d1e4305b6b214787bd8118c`
- **L — CallbackRequested (Reactive Lasna):** `0xecae154a449fafef8d14291557fed5d3ec1d16100c7aa37e34815822d7d5d4f2`
- **A — Base callback (Base Sepolia):** `0x6be7c18ce1d52899ab207dc1974257215d9573c10de593a3569743b69f131da1`

### Settlement check

| Bounty | Callback `paid` flag | `FundsReleased` | Result |
|---|---|---|---|
| #1 | `true` | yes | Paid 5 USDC |
| #2 | `false` | no | Locked |
| #3 | `true` | yes | Paid 5 USDC |
| #4 | `false` | no | Locked |
| #5 | `false` | no | Locked |
| #6 | `false` | no | Locked |
| #7 | `false` | no | Locked |

Only #1 and #3 emitted `FundsReleased` and paid the developer. Bounties #2 and #4–#7 remain
**Locked**; their callback records show `paid=false`. **No settlement or payout transaction
exists for them**, and none is fabricated here.

Supporting repository records: the original Bounty #1 creation/submission hashes and block
numbers are in [`contracts/scripts/_e2e2.json`](contracts/scripts/_e2e2.json), and the
read-only Bounty #1 verification script is
[`contracts/scripts/final-verify.ts`](contracts/scripts/final-verify.ts).

## AI Evaluation Architecture

1. **Gemini is the primary evaluator.** It receives the rubric and untrusted evidence
   off-chain and returns structured JSON.
2. **Groq is the backup provider.** It is attempted only when Gemini cannot return a valid
   evaluation because of an eligible availability, timeout, rate-limit, network, or service
   failure, including a `404` that specifically identifies a model as unavailable.
3. **Both providers pass the same checks.** Their output goes through the same structured
   schema validation, policy rules and confidence floor. There is no weaker Groq path.
4. **Groq is not a second vote.** A valid Gemini result — including `REJECTED` — is final.
   Groq does not review or override it.
5. **No valid evaluation means `NEEDS_REVIEW`.** Malformed output, disallowed failures, or
   provider exhaustion produce a non-paying verdict; funds remain locked for human review.
6. **Neither provider holds keys.** Gemini and Groq do not sign or submit transactions. A
   separate evaluator key signs the validated verdict, and the relayer submits it.

The later model-unavailable `404` fix is present in commit `ff49b7f` and covered by backend
regression tests. It applies to future evaluations and did not change historical verdicts,
including Bounty #2. The detailed classifier rules remain in **AI provider fallback** under
Architecture.

## How It Works

1. **Bounty Creation:** a creator approves USDC and calls `createBounty` through the
   application. `BountyEscrow` pulls the reward into escrow together with the deadline,
   title and on-chain rubric.
2. **Work Submission:** a developer submits evidence (a description or HTTPS link) with
   `submitWork`. The escrow emits `WorkSubmitted`, which the backend listener persists
   before advancing its scan cursor.
3. **AI Evaluation:** the backend fetches the evidence over HTTPS, then asks **Gemini** to
   evaluate it against the rubric off-chain. A validator enforces the output schema, policy
   rules and confidence floor; **Groq** is attempted only for eligible Gemini availability,
   timeout, rate-limit, network or service failures. It is not a second vote.
4. **Verdict Signing:** a validated result is signed as an EIP-712 payload by the dedicated
   evaluator key. The AI model itself holds no keys; signing is a separate backend step.
5. **On-chain Recording:** the relayer submits `recordVerdict` to **VerdictRegistry**, which
   verifies the signature against the immutable evaluator, checks the deadline and reason
   hash, blocks replays, stores the record and emits `VerdictRecorded`.
6. **Reactive Monitoring:** **VerdictReactive** on Lasna is subscribed to that registry
   event. Its `react()` handler validates the source and requests a cross-chain callback
   with a 400,000-gas limit.
7. **Automated Settlement:** the Reactive callback proxy invokes `onVerdictCallback` on
   **BountyEscrow**. For `APPROVED`, the escrow transfers the USDC reward to the developer;
   the escrow authenticates both the proxy and the configured reactive contract.
8. **Dispute Handling:** `REJECTED` and `NEEDS_REVIEW` verdicts do not pay out. The escrow
   moves to `Locked`, and the creator decides whether to pay the developer or, after the
   7-day review period, refund the reward. Nothing is released automatically.

**Separation of responsibilities**

- **Gemini (or the Groq fallback)** performs off-chain AI evaluation only. Neither provider
  signs or submits transactions.
- **The AI model holds no private keys** and **cannot directly control escrow funds**.
- **VerdictRegistry** verifies the evaluator signature, records verdict information and
  emits the event consumed by Reactive.
- **Reactive Network** monitors the registry event and initiates the cross-chain callback.
  It does not call an AI provider, evaluate work, or make the verdict.
- **BountyEscrow** enforces the payment conditions and moves USDC according to the callback.

## Limitations

- **AI evaluation runs off-chain.** Neither Gemini nor Groq is on-chain; the blockchain
  stores only the signed verdict and reason hash.
- This is a **testnet prototype, not production-ready**. The deployed contracts and the
  cross-chain workflow run on Base Sepolia and Reactive Lasna only; no mainnet funds exist.
- Seven bounties reached on-chain verdicts. **#1 and #3 paid** through `FundsReleased`;
  **#2 and #4–#7 remain Locked** and require human review or the contract's creator-driven
  resolution.
- **Disputed submissions remain locked.** `REJECTED` and `NEEDS_REVIEW` do not auto-pay.
  The creator can pay the developer or, after the 7-day review window, refund the reward.
- **Callback failures may require operator intervention.** Delivery is effectively
  one-shot; a failed callback does not retry automatically and may leave the bounty stuck in
  `Submitted` until a human resolves the contract state and fee debt.
- **A recorded AI verdict and escrow settlement are separate stages.** A successful
  `VerdictRecorded` or callback transaction does not guarantee payment; settlement depends on
  the verdict and the escrow branch that executes.
- The approved payout path was executed for #1 and #3. Locked outcomes were **not**
  resolved, so this project does **not** claim that disputes or human intervention are
  unnecessary.
- The 7-day refund window is the entire human-review mechanism; there is no on-chain dispute
  or arbitration escalation beyond the creator's choice.
- No rate limiting on the read-only backend endpoints. `MockUSDC` is only for local tests.
  Contracts are not verified on BaseScan by the scripts; verify manually if desired.

## Demo Wallet and Test Environment

The testnet demonstration used **one dedicated testnet wallet** for the bounty creator,
developer, and evaluator roles for convenience. This is a demo simplification, not the
production design. Production should separate these roles, with an independently controlled
evaluator signing key and appropriate access controls. **No mainnet funds were used.**

## How to Reproduce

1. Clone the repository:
   `git clone https://github.com/Skylord1222A/Reactive-Meet-AI.git`
2. Review [Prerequisites](#4-prerequisites) and the environment names in
   [Deploy](#5-deploy-base-sepolia--lasna). Copy `.env.example` to `.env` and fill values
   locally. Never commit secrets or private keys.
3. Install dependencies in `contracts/`, `backend/`, and `frontend/` as shown in the
   prerequisites.
4. To redeploy rather than use the live deployment, run the existing scripts in order:
   `npm run deploy:registry`, `npm run deploy:reactive`, `npm run deploy:escrow`, then
   `npm run export-abi` (all from `contracts/`). Fund the reactive contract with lREACT and
   the escrow with Base Sepolia ETH before expecting settlement.
5. Open the live demo: <https://reactive-meet-ai.vercel.app>.
6. Connect a Base Sepolia test wallet and switch to chain ID `84532`.
7. Create and fund a bounty in the UI: approve the USDC transaction, then submit the
   `createBounty` transaction.
8. Submit work and evidence from another test account.
9. Inspect the verdict in the UI, through the backend's `/verdicts` endpoint, or as a
   `VerdictRecorded` event on BaseScan.
10. Verify the Reactive Lasna `CallbackRequested` transaction on Reactscan and the Base
    Sepolia `VerdictApplied`/escrow state on BaseScan. `cd contracts && npm run check`
    performs a read-only configuration check.

Do not expose secrets, private keys, or funded wallet material in commands, logs, or issues.

---

## 1. Architecture

```
 Base Sepolia (chainId 84532)
 ┌──────────────────────────┐        ┌────────────────────────────┐
 │ BountyEscrow             │        │ VerdictRegistry (EIP-712)  │
 │ - USDC escrow            │        │ - evaluator (immutable)    │
 │ - createBounty / submit  │        │ - recordVerdict(...)       │
 │ - onVerdictCallback      │◄──┐    │ - emits VerdictRecorded    │
 └──────────▲───────────────┘   │    └─────────────┬──────────────┘
            │ cross-chain        │                  │ event
            │ callback           │                  ▼
            │                    │    Reactive Lasna (chainId 5318007)
            │                    │    ┌────────────────────────────┐
            │                    └────│ VerdictReactive            │
            │                         │ - subscribes to the event  │
            │                         │ - react() -> requestCallback│
            │                         └────────────────────────────┘
            │
 ┌──────────┴───────────────────────────────────────────────────────┐
 │ Node.js service (off-chain)                                      │
 │ listener → evidence fetch (SSRF-safe) → Gemini, Groq on failure   │
 │ → validation/policy → EIP-712 sign → recordVerdict tx             │
 └──────────────────────────────────────────────────────────────────┘
```

The AI is **off-chain by design**: Reactive contracts cannot make HTTP calls. The reactive
contract only reacts to the registry event and requests a callback; it never touches Gemini.

### Verdict encoding (shared by all components)

| value | meaning | escrow outcome |
|-------|---------|----------------|
| 0 | none / not a verdict | ignored (callback is a no-op) |
| 1 | APPROVED | USDC released to developer |
| 2 | REJECTED | funds locked for review |
| 3 | NEEDS_REVIEW | funds locked for review |
| any other | unsupported | rejected on-chain (`InvalidVerdictStatus`) |

Escrow statuses: `0 Open → 1 Submitted → 2 Paid`, or `→ 3 Locked` (REJECTED/NEEDS_REVIEW),
or `4 Cancelled` (creator refund, see below).

### Backend policy layer

The model output is untrusted. `backend/src/validator.ts` enforces:

- schema/enum checks — malformed model output is rejected, never coerced into APPROVED;
- evidence that could not be retrieved (non-HTTPS, private host, HTTP error, empty body)
  can never settle as APPROVED — it is recorded as `NEEDS_REVIEW`;
- APPROVED with confidence below `MIN_APPROVAL_CONFIDENCE_BPS` (default 70%) is downgraded
  to `NEEDS_REVIEW`;
- the model's advisory `score` (0–100) is validated and clamped, but it can never change the
  verdict, downgrade, or approval rules above;
- the reason string is hashed and checked on-chain (`reasonHash`), and the signature expires
  (`SIGNATURE_TTL_SECONDS`, default 1 hour).

### AI provider fallback (Gemini → Groq)

Both providers produce the same normalized fields: `verdict`, `score` (0–100),
`confidence`, `reasoning`, `criteriaResults`, `evidenceSummary`. The same prompt and the
same `validateVerdict` policy run for both — there is no weaker Groq path.

1. Gemini is attempted first. A **valid** Gemini result (including `REJECTED`) is final;
   Groq is never called for it.
2. Groq is attempted only for a **genuine Gemini failure**: timeout, network failure,
   HTTP 408, HTTP 429, HTTP 5xx, or an HTTP 404 whose message specifically identifies an
   unavailable, unsupported, or nonexistent model. The model-unavailable 404 is not retried;
   Groq is attempted once.
3. If Gemini returns malformed JSON or output that fails schema/validation, or fails with any
   other status (HTTP 409/425, 401/403, or a generic 404 that does not identify a
   model-availability problem), the submission goes straight to `NEEDS_REVIEW`; Groq is
   **not** called. Invalid output is never retried as if it were an outage.
4. Groq output goes through the identical validator, policy downgrades, confidence floor and
   scoring rules. If Groq is called and fails or returns invalid output, the result is
   `NEEDS_REVIEW`. If Groq is not configured, a Gemini outage also yields `NEEDS_REVIEW`
   (confidence 0, score 0, reason names the failure). Funds stay locked for human review;
   nothing is approved.
5. Neither provider ever signs or submits transactions. Only the existing signer/relayer
   path can settle a validated verdict.

Groq is called through its OpenAI-compatible chat-completions endpoint with
`response_format: { type: "json_object" }` plus strict local validation, because JSON-Schema
mode support varies by model; no model-specific capability is assumed. Set `GROQ_API_KEY`
and `GROQ_MODEL` to enable the fallback (read from env; never logged). `GROQ_TIMEOUT_MS` and
`GROQ_MAX_RETRIES` bound request time and transient retries.

Each stored evaluation records the actual `provider` (`gemini`/`groq`/`policy`), `model`,
`evaluatedAt`, and `evidenceSummary`; these are returned only in the admin
(`ADMIN_API_TOKEN`) view of `/verdicts`.

### Reliable event processing

`backend/src/listener.ts` scans `WorkSubmitted` logs in chunks. Every discovered event is
persisted to `backend/data/state.json` as a **pending** item *before* the scan cursor
advances. Judgments run from that durable queue, so a Gemini, evidence, RPC or process
failure cannot skip a submission:

- failures are retried with exponential backoff (`RETRY_BASE_MS` → `RETRY_MAX_MS`);
- a restart resumes at the saved block and drains anything still pending;
- duplicates are prevented by the `processed` set, the registry's `recorded` flag (checked
  before submitting and again after a failed receipt), and the escrow's `verdictApplied`;
- Gemini calls have a per-request timeout (`GEMINI_TIMEOUT_MS`) and bounded retries
  (`GEMINI_MAX_RETRIES`) for 429/5xx/timeout/network errors. Retries happen **before** a
  verdict is signed; a failed on-chain submission is never blindly re-sent.
- A terminal `NEEDS_REVIEW` verdict (malformed Gemini output, schema/validation failure, or
  a non-retryable provider error) is a normal recorded verdict: it is marked processed and
  leaves the pending queue, so it cannot retry forever after a restart. Only transient
  failures (scan, evidence, provider outage, submission) stay queued and back off.

`recordVerdict` only succeeds if `ECDSA.recover(digest, signature) == evaluator`, so the
relayer cannot forge or alter a verdict. Replays are blocked by `recorded[bountyId]` in the
registry and by `verdictApplied[bountyId]` in the escrow.

---

## 2. Verified network configuration

Everything below was taken from official documentation on 2026-12-04. Re-verify before you
deploy.

| Item | Value | Source |
|------|-------|--------|
| Base Sepolia chain ID | `84532` | Base docs / Chainlist |
| Base Sepolia RPC | `https://sepolia.base.org` | Base docs |
| Base Sepolia USDC | `0x036CbD53842c5426634e7929541eC2318f3dCF7e` (6 decimals) | Circle docs |
| Base Sepolia callback proxy | `0x476F44b11F5C942c58f4c8E3d0300E5710743585` | Reactive docs (Omni) |
| Reactive Lasna chain ID | `5318007` | Reactive docs |
| Reactive Lasna RPC | `https://lasna-rpc.rnk.dev/` | Reactive docs |
| Reactive Lasna explorer | `https://lasna.reactscan.net/` | Reactive docs |
| Reactive system contract (Lasna + mainnet) | `0x8888888888888888888888888888888888888888` | reactive-lib-omni |
| `REACTIVE_IGNORE` wildcard | `0xa65f96fc951c35ead38878e0f0b7a3c744a6f5ccc1476b313353ce31712313ad` | reactive-lib-omni |
| REACT faucet | send Base Sepolia ETH to `0x2afaFD298b23b62760711756088F75B7409f5967`, or call `request(address)` | Reactive docs |

Canonical APIs used (all from `reactive-lib-omni@master`):

- `SYSTEM.subscribe(uint256 chainId, address contract, uint256 topic0..topic3)` — six
  arguments, equality matching, `REACTIVE_IGNORE` per topic.
- `SYSTEM.requestCallbackV_1_0({chainId, recipient, gasLimit, payload})` — the payload's
  **first ABI argument must be an `address` placeholder**; the proxy overwrites it with the
  reactive contract address for authentication.
- `react(LogRecord)` with `onlySystem`; `LogRecord` fields are
  `chainId, contractAddress, topic0..topic3, data, blockNumber, opCode, blockHash, txHash, logIndex`.
- Callback receivers inherit `AbstractCallback(IPayable proxy, address reactive)` and use
  **both** `onlyServiceProvider` and `onlyCallbackSender`.

Base Sepolia produces blocks every ~200 ms, so all deadlines use timestamps, never block
counts.

The library is **not published to npm**, so it is vendored verbatim in
`contracts/contracts/lib/reactive/` with a provenance note (`NOTICE.md`). Upstream SPDX is
`UNLICENSED` — review the license before redistributing this repo.

---

## 3. Repository layout

```
contracts/                 Hardhat 2 + solc 0.8.29 + TypeChain
  contracts/
    BountyEscrow.sol       USDC escrow + callback receiver
    VerdictRegistry.sol    EIP-712 verdict store + VerdictRecorded
    reactive/VerdictReactive.sol  subscription + requestCallbackV_1_0
    lib/reactive/          vendored reactive-lib-omni (see NOTICE.md)
    mocks/                 MockUSDC, MockCallbackProxy, MockSystemContract
  scripts/                 deployRegistry, deployReactive, deployEscrow, check,
                           export-abi, demo, local-deploy, local-settle
  test/                    43 tests (contracts + deployment config regressions)
backend/                   Node + TypeScript service (tsx)
  src/config.ts            env parsing and safety checks
  src/evidence.ts          SSRF-safe HTTPS evidence fetcher
  src/prompt.ts            shared rubric/evidence prompt + JSON output contract
  src/gemini.ts            structured-output Gemini call (timeout + bounded retries)
  src/groq.ts              OpenAI-compatible Groq fallback (json_object + strict validation)
  src/evaluator.ts         Gemini→Groq fallback orchestration, then policy NEEDS_REVIEW
  src/validator.ts         schema validation + policy (score is advisory only)
  src/signer.ts            EIP-712 signing
  src/judge.ts             per-event pipeline (duplicate-safe submission)
  src/retry.ts             exponential backoff + transient-error classification
  src/listener.ts          chunked getLogs polling + durable pending queue
  src/store.ts             atomic JSON state (pending queue + processed records)
  src/index.ts             HTTP (/health, /verdicts) + graceful shutdown
  test/                    50 tests (retry, validator, store, Gemini, Groq, fallback)
frontend/                  Next.js 15 + Tailwind v4
  app/page.tsx             dashboard
  components/              create form, bounty cards (submit/cancel/resolve)
  scripts/sync-abi.mjs     copies shared ABIs into the app
shared/
  abis/                    generated by `npm run export-abi`
  deployments.json         written by deploy scripts (commit after deploying)
```

---

## 4. Prerequisites

- Node.js 20–22 officially supported by Hardhat 2 (this repo was also compiled under newer
  Node; if you hit toolchain issues, use Node 20/22).
- Three funded Base Sepolia wallets/keys: deployer, evaluator, relayer. The evaluator only
  signs off-chain; the relayer submits transactions.
- Base Sepolia ETH: <https://portal.cdp.coinbase.com/products/faucet>
- Circle testnet USDC (creators need some to escrow): <https://faucet.circle.com>
- A Gemini API key from Google AI Studio for the real AI path (`MOCK_AI=0`).

```bash
cp .env.example .env         # one file at the repo root; fill in keys (names are documented)
cd contracts && npm install
cd ../backend && npm install
cd ../frontend && npm install
```

Both the Hardhat scripts (run from `contracts/`) and the backend load this root `.env`, so
you do not need per-package env files. `contracts/.env`, if present, is loaded afterwards as
an override.

The evaluator is configured by `EVALUATOR_ADDRESS` and/or `EVALUATOR_PRIVATE_KEY`. If the
key is set, the address is derived from it; if both are set they must match. Deploys **fail
loudly** when neither is configured — there is no fallback to the deployer address. Optional
`DEPLOYMENTS_FILE` paths are resolved against the repository root, so the documented
`./shared/deployments.json` works from any working directory.

---

## 5. Deploy (Base Sepolia + Lasna)

Order matters: the registry address is needed by the reactive contract, and the reactive
address is needed by the escrow.

```bash
cd contracts

# 1) VerdictRegistry on Base Sepolia (evaluator from EVALUATOR_ADDRESS/EVALUATOR_PRIVATE_KEY;
#    the script aborts if neither is set or if they disagree)
npm run deploy:registry

# 2) VerdictReactive on Lasna (constructor subscribes to VerdictRecorded on 84532)
npm run deploy:reactive

# 3) BountyEscrow on Base Sepolia, then wires setBountyEscrow on Lasna (owner tx)
npm run deploy:escrow

# 4) Export ABIs + addresses for backend/frontend
npm run export-abi
```

Each script writes addresses and tx hashes to `shared/deployments.json`.

### Funding (required or the loop will not settle)

1. **Reactive contract must hold lREACT** — reactive transactions are billed in lREACT and a
   contract in debt is not served. Use the REACT faucet: send Base Sepolia ETH to
   `0x2afaFD298b23b62760711756088F75B7409f5967` (credits the sender) or call
   `request(address)` to credit another address such as your reactive contract.
   1 ETH → 100 lREACT; do not send more than 5 ETH in one transaction (the excess is lost).
2. **Escrow must hold ETH on Base Sepolia** — callbacks are billed to the recipient in the
   destination chain's native currency, and failed callbacks are still charged. Send a small
   amount of ETH to the escrow address; `coverDebt()` is exposed if it ever falls into debt.
3. Set `START_BLOCK` in `.env` to the escrow deployment block so the listener does not scan
   history from genesis (if unset and no saved state exists, it starts from the current head
   and will not see older `WorkSubmitted` events).

### Callback delivery and recovery

Callback delivery is effectively one-shot. `react()` requests the callback once per
`VerdictRecorded` log, the registry records a verdict per bounty exactly once
(`recorded[bountyId]`), and the reactive contract never re-fires a log it already handled.
There is **no automatic retry**: if the escrow call reverts, the proxy emits
`CallbackFailure(target, payload)` and the bounty stays in `Submitted`.

A `Submitted` bounty cannot be cancelled or resolved by anyone — `cancelBounty` requires
`Open`, `resolveLocked` requires `Locked` — so a failed callback leaves the reward locked
until a human intervenes at the contract level.

Inspecting and settling callback-fee debt:

1. Read the escrow's debt from the callback proxy `0x476F44b11F5C942c58f4c8E3d0300E5710743585`
   with a read-only call: `_debts(escrow)` (and `_reserves(escrow)` for pre-paid balance).
   A positive debt makes the next delivery revert with `InDebt` before any callback runs.
2. Send ETH to the escrow address (anyone can top it up; `receive()` accepts ETH).
3. Call `escrow.coverDebt()` — public, no arguments; it queries the proxy for the debt and pays
   it from the escrow's ETH balance.

Operational risk: a failed callback is terminal for that verdict. Because the registry is
replay-protected and the log will not be re-emitted, the same verdict can never be delivered
again, so the escrowed USDC remains stuck in `Submitted`. Prevention is the only remedy: keep
escrow ETH reserves funded (failed callbacks are still billed), monitor Reactscan for
`CallbackFailure`, and keep `CALLBACK_GAS_LIMIT` comfortably above the ~96,000-gas payout
path (v2 uses 400,000).

### Sanity check

```bash
npm run check   # read-only: chain IDs, bytecode presence, evaluator, escrow wiring, balances
```

---

## 6. Run

```bash
# backend (listener + Gemini + relayer)
cd backend
npm run dev            # http://localhost:8787/health, /verdicts

# frontend
cd frontend
npm run dev            # http://localhost:3000
```

Connect MetaMask on Base Sepolia, create a bounty (approve USDC + create), then submit work
from another account. Within one poll interval the backend writes the verdict; Lasna then
delivers the callback and the card flips to **Paid** or **Locked**.

`MOCK_AI=1` runs a deterministic evaluator instead of Gemini — useful for demos without an
API key. Every mock verdict is prefixed `[MOCK]` in its reason.

### Production deployment (single persistent Node.js worker)

The backend compiles to `dist/` and runs on plain Node — no TypeScript runner at runtime:

```bash
cd backend
npm ci
npm run build
rm -rf node_modules
npm ci --omit=dev
node dist/index.js        # or: npm start
```

`tsx` is only used for development and tests, so the production install needs no dev
dependencies. The build first copies the shared ABIs into `src/abis`, which `tsc` emits to
`dist/abis`, so `dist/` is self-contained: deploy it together with `package.json`,
`package-lock.json` and the production `node_modules`. `backend/.env.production.example`
lists every production variable by name; provide values through the platform's secret
store (or an `EnvironmentFile` with `0600` permissions), never a committed file.

Requirements for a correct worker:

- **Exactly one instance.** Cursor and retry queue live in a JSON file with no locking;
  two workers would judge the same `WorkSubmitted` events twice.
- **Persistent storage.** `state.json` is written atomically (tmp + rename) to
  `backend/data/state.json` by default, or to `DATA_DIR` when set. Mount a volume at one
  of those paths so the cursor and pending queue survive restarts and redeploys. Without
  it the listener starts again from `START_BLOCK` (or the chain head if unset) and
  already-settled work may be re-evaluated. Back the file up; `processed` is the only
  record of judged events and grows over time.
- **Always-on process.** The listener is a long-running poller; serverless platforms are
  unsuitable. It needs egress to the Base Sepolia RPC, Gemini/Groq, and public HTTPS
  evidence URLs.
- **Startup checks.** Before the HTTP port opens, the backend reads `registry.evaluator()`
  and the escrow bytecode. An unreachable RPC or a key that does not match the deployed
  evaluator makes the process exit, so allow a generous start period and let the
  supervisor restart it.
- **Healthcheck.** `GET /health` on `BACKEND_PORT` (default 8787) returns only
  `{"ok":true}`; listener state, addresses, pending counts and errors stay in the process
  log and the persisted state file. Terminate with `SIGTERM`; the handler closes the HTTP
  server and exits cleanly.

Example systemd unit:

```ini
[Unit]
Description=Autonomous Compute Judge backend
After=network-online.target

[Service]
WorkingDirectory=/opt/autonomous-compute-judge/backend
EnvironmentFile=/etc/autonomous-compute-judge/backend.env
ExecStart=/usr/bin/node dist/index.js
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
```

API exposure:

- `CORS_ORIGINS` is a comma-separated allowlist (default `http://localhost:3000`).
  Requests from other browser origins receive no CORS headers.
- `GET /verdicts` is public but redacted: it returns `bountyId`, `statusName`,
  `verdictTxHash` and `processedAt` only. Add `ADMIN_API_TOKEN` and send
  `Authorization: Bearer <token>` (or `X-Admin-Token`) to receive full records with model
  reasoning, scores and evidence summaries.
- Both endpoints are unauthenticated reads; terminate TLS at a reverse proxy and expose
  only what you intend to make public.

### Railway deployment (backend)

The root `Dockerfile` builds only the backend, and the build context is the repository
root so `shared/abis` is available. Railway uses it automatically when the service's root
directory is the repository root.

1. Create a Railway project from the GitHub repo. Keep the service root at `/` and the
   Dockerfile path at `Dockerfile`; do not set a custom start command — the image runs
   `node dist/index.js`.
2. Add the variables from `backend/.env.production.example`. Railway injects `PORT`
   automatically, so leave it alone (the backend prefers `PORT` and falls back to
   `BACKEND_PORT` for local use).
3. Attach a volume mounted at **`/app/backend/data`**. `state.json` lives there, and the
   entrypoint fixes ownership so the non-root `node` user can write to it.
4. Keep the service at **exactly one replica**. The listener and retry queue use a local
   JSON file with no distributed lock, so a second instance would double-judge events.
5. Set the healthcheck to HTTP path **`/health`** on Railway's `PORT`. The image also
   declares a Docker `HEALTHCHECK` against the same path; allow about 60 seconds of start
   period because startup verifies the RPC, the evaluator key and the escrow contract
   before the HTTP server listens.
6. Set `CORS_ORIGINS` to the deployed frontend origin(s). Set `ADMIN_API_TOKEN` only if you
   need the full `/verdicts` records.

Build the image locally (no deployment):

```bash
docker build -t acj-backend .
```

The image contains no `.env` and no private keys; secrets come from Railway variables.
Deploy the frontend as a separate service and set its build-time
`NEXT_PUBLIC_BACKEND_URL` to this service's public URL.

---

## 7. Local end-to-end rehearsal (no keys, no testnet)

This is the exact loop that was verified in this repo:

```bash
# terminal 1
cd contracts && npx hardhat node

# terminal 2 — deploy to localhost and submit a bounty from Hardhat account #1
cd contracts
EVALUATOR_ADDRESS=0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC \
  npx hardhat run scripts/local-deploy.ts --network localhost

# terminal 3 — backend against the local node (keys are public Hardhat test keys)
REG=$(node -p "require('./shared/local.json').registry")
ESC=$(node -p "require('./shared/local.json').escrow")
BASE_SEPOLIA_RPC_URL=http://127.0.0.1:8545 CHAIN_ID=31337 \
VERDICT_REGISTRY_ADDRESS=$REG BOUNTY_ESCROW_ADDRESS=$ESC \
EVALUATOR_PRIVATE_KEY=0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a \
RELAYER_PRIVATE_KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80 \
MOCK_AI=1 START_BLOCK=0 POLL_INTERVAL_MS=1500 \
  npx --prefix backend tsx backend/src/index.ts

# terminal 4 — simulate what Lasna does: react() then deliver the callback
cd contracts && npx hardhat run scripts/local-settle.ts --network localhost
# → bounty status 2 (Paid), developer USDC 5.0, "LOCAL E2E OK"
```

To view the UI against this local stack, write the local addresses to
`frontend/lib/abis/addresses.json`, then run
`NEXT_PUBLIC_RPC_URL=http://127.0.0.1:8545 NEXT_PUBLIC_BACKEND_URL=http://127.0.0.1:8787 npx next dev`.
(`shared/local.json` and `frontend/lib/abis/` are gitignored.)

The public Hardhat test keys above are well-known and must never hold real funds.

---

## 8. Contracts API

**BountyEscrow** (`AbstractCallback`)

- `createBounty(uint256 reward, uint64 deadline, string title, string rubric)` — pulls USDC
  via `transferFrom`; caller must approve first.
- `submitWork(uint256 bountyId, string evidenceURI)` — any account, before the deadline,
  while `Open`; emits `WorkSubmitted(bountyId, developer, evidenceURI)`.
- `cancelBounty(uint256 bountyId)` — creator only, `Open` only (nobody has submitted):
  cancels the bounty and refunds the full reward. Once work is submitted this path closes,
  so a developer can never be rugged mid-review.
- `resolveLocked(uint256 bountyId, bool payDeveloper)` — creator only, `Locked` only.
  `payDeveloper=true` pays the developer immediately (human override of a reject). `false`
  refunds the creator only after `LOCK_REVIEW_PERIOD` (7 days) from the lock. No third party
  can release locked funds.
- `onVerdictCallback(address reactive, uint256 bountyId, uint8 status)` — callable only by
  the callback proxy and only for the configured reactive contract. Statuses outside 1–3
  revert with `InvalidVerdictStatus`. `APPROVED` pays the developer; other codes set
  `Locked` and stamp `lockedAt`. A bounty not awaiting review is a silent no-op
  (reverting would still be billed as a failed callback).
- `coverDebt()` — pays outstanding callback debt from the contract's ETH balance.
- `bounties(uint256)` returns
  `(creator, developer, reward, deadline, createdAt, status, title, rubric, evidenceURI, lockedAt)`.

**VerdictRegistry** (`EIP712`)

- Domain: `{ name: "AutonomousComputeJudge", version: "1", chainId, verifyingContract }`
- Type: `Verdict(uint256 bountyId,uint8 status,bytes32 evidenceHash,uint16 confidenceBps,bytes32 reasonHash,uint64 deadline)`
- `recordVerdict(SignedVerdict v, string reason, bytes signature)` — validations: id ≠ 0,
  status 1–3, confidence ≤ 10000, not already recorded, `block.timestamp ≤ v.deadline`,
  `keccak256(reason) == v.reasonHash`, signer == immutable evaluator.
- Emits `VerdictRecorded(uint256 indexed bountyId, uint8 indexed status, bytes32 evidenceHash, uint16 confidenceBps, address indexed evaluator, string reason)`
  — topic0 `0x0ad7d0fd80287fdeeec98a7de285965d9480969f0226398d2d2af7dc80f61db8`.

**VerdictReactive** (`AbstractReactive`)

- Constructor subscribes: chain `84532`, `VerdictRegistry`, topic0 = the hash above,
  `REACTIVE_IGNORE` for topics 1–3.
- `react(LogRecord)` (`onlySystem`) verifies chain/contract/topic, skips statuses outside
  1–3, then requests a callback to the escrow with
  `abi.encodeWithSignature("onVerdictCallback(address,uint256,uint8)", address(0), bountyId, status)`
  and `gasLimit = 400_000`.
- Why 400,000: the destination-chain `CallbackProxy` (`0x476F…3585`) calls the recipient with
  `gasleft() - (80,000 _extraGas + 50,000 _maxChargeGas)`, i.e. it keeps 130,000 gas plus the
  transaction's intrinsic cost before forwarding. At `250_000` the escrow received only
  ~92,000 gas, just below the ~96,000 the APPROVED branch needs on the real USDC token
  (external `transfer` plus storage writes), so payouts reverted with `CallbackFailure`.
  `400_000` leaves the escrow roughly 240,000 gas of headroom.
- `setBountyEscrow(address)` (`onlyOwner`) — set after the escrow exists.
- `bountyEscrow()` is readable on Reactscan/`npm run check`.

---

## 9. Security properties

- AI cannot move funds directly: only the registry (signed verdict) can trigger settlement,
  and only the reactive callback path reaches the escrow. The Groq fallback cannot sign or
  submit transactions; it only produces untrusted output for the same validator, and a
  provider failure routes to `NEEDS_REVIEW` (funds stay locked).
- Escrow authenticates **both** the proxy (`msg.sender`) and the reactive contract address
  injected into the payload's first argument.
- Verdicts are EIP-712 signed by an immutable evaluator, with replay protection on both the
  registry and the escrow.
- Evidence fetching: HTTPS only, DNS resolution checked against private/link-local/loopback
  ranges on every redirect hop (max 3), content-type allowlist, 256 KB cap, 10 s timeout.
- Evidence text is treated as untrusted data in the prompt; instructions inside it are
  ignored by policy.
- Checks-effects-interactions and `nonReentrant` around USDC transfers.
- The relayer cannot alter a verdict; it can only choose when to submit a valid signature
  before its deadline.
- Locked funds can only be released by the bounty creator: to the developer immediately, or
  back to themselves after a 7-day review period. Arbitrary callers cannot release funds.

Known limitations (deliberate MVP scope):

- The 7-day refund window is the entire human-review mechanism; there is no on-chain dispute
  or arbitration escalation beyond the creator's choice.
- No rate limiting on the read-only backend endpoints.
- `MockUSDC` is only for local tests; Base Sepolia uses Circle USDC.
- Contracts are not verified on BaseScan by the scripts; verify manually if desired.

---

## 10. What could not be verified / assumptions

1. **Same-chain origin and destination.** This build subscribes to Base Sepolia and calls
   back to Base Sepolia. Docs state origins and destinations may differ; a cross-chain pair
   should be a small config change (`BASE_SEPOLIA_CHAIN_ID` in the reactive contract).
2. **Callback proxy address** is the documented Omni proxy for Base Sepolia; confirm against
   the live docs before deploying.
3. **Faucet semantics** (1 ETH → 100 lREACT, 5 ETH cap, credits the sender) are from the
   docs; the `request(address)` path exists to credit a contract.
4. **Subscription liveness** is enforced by the Reactive node (not contract storage); if the
   contract is out of lREACT, emissions stop until funded. Reactscan shows activity.
5. **USDC faucet availability** depends on Circle's testnet faucet.
6. The vendored library is licensed `UNLICENSED` upstream — see `NOTICE.md`.
7. **Demo video:** [Full 3-Minute Demo (Parts 1–3)](https://youtu.be/aJhC6EkcxLw?is=P46isNoznzH-xrS9)
   — Part 3 demonstrates the actual testnet payout.
8. **Local state file:** `backend/data/state.json` is a local operational artifact and is
   not the authoritative seven-bounty ledger. Old local records from the superseded
   deployment (including the Image Resizer entry) must not be counted as current bounties;
   the current escrow's on-chain IDs 1–7 are authoritative.

---

## 11. Verification results in this repo

| Check | Result |
|-------|--------|
| `npx hardhat compile` (solc 0.8.29, cancun) | PASS |
| `npx hardhat test` | **43 passing** (escrow payout/lock/auth/replay/cancel/resolve, registry signature suite, reactive routing/payload, deployment-config regressions) |
| `npm test` (backend, `node:test`) | **50 passing** (retry/backoff, score + policy, pending-queue persistence, Gemini timeout/retry, Groq request/retry/timeout, fallback only on 408/429/5xx/timeout/network/model-unavailable 404, generic 404/409/425 + malformed/schema-invalid output → NEEDS_REVIEW without fallback, terminal NEEDS_REVIEW marked processed across restart) |
| `npm run demo` (in-process full loop) | PASS — END-TO-END LOOP OK |
| Backend against a live local node (`MOCK_AI=1`) | PASS — detected `WorkSubmitted`, signed and submitted verdict tx, persisted `score` |
| Backend crash/restart | PASS — resumed at saved block, no duplicate verdict, empty pending queue |
| Simulated reactive callback → escrow payout | PASS — status Paid, developer received 5 USDC |
| `tsc --noEmit` (contracts, backend, frontend) | PASS |
| Mainnet configuration present | **NONE** — only Base Sepolia 84532 and Lasna 5318007 |
| Base Sepolia / Lasna V2 deployment | **EXECUTED** — see [Live Testnet Evidence](#live-testnet-evidence) |
| Seven-bounty testnet execution | **EXECUTED** — 7 created/submitted, 15 USDC funded, 10 USDC paid, 5 USDC locked; 2 APPROVED, 4 REJECTED, 1 NEEDS_REVIEW |
| Reactive callback delivery | **EXECUTED** — all seven `VerdictApplied` callbacks; only #1/#3 emitted `FundsReleased`; #2/#4–#7 have `paid=false` and remain Locked |
| Live approved payouts | PASS — Bounty #1's six-transaction trail ends at block 67242510; Bounty #1 and #3 each emitted `FundsReleased` for 5 USDC |

---

## 12. Demo checklist (< 3 minutes)

1. Open the live demo and show the seven-bounty results table (2 paid, 4 rejected,
   1 needs-review; 10 USDC paid, 5 USDC locked).
2. Show the BaseScan escrow address and the Reactscan reactive contract address.
3. Create a bounty in the UI (approve + create tx hashes are visible in the wallet).
4. Submit work from a second account → point at the `WorkSubmitted` tx.
5. Show backend logs: evidence fetched, Gemini verdict, signed payload, `recordVerdict` tx.
6. Show the `VerdictRecorded` event on BaseScan.
7. Show the callback on Reactscan (reactive tx + callback) and the escrow `FundsReleased`
   for an approved bounty.
8. Show the UI flipping to **Paid** with the verdict reason and confidence. For a rejected
   or needs-review example, show the callback's `paid=false` and the **Locked** state.

---

## 13. Troubleshooting

| Symptom | Cause / fix |
|---------|-------------|
| Reactscan shows no activity | Reactive contract unfunded (needs lREACT) or subscription not indexed yet |
| `CallbackFailure` / no payout | Escrow has no ETH for callback fees, or the callback ran out of gas; fund the escrow and call `coverDebt()`. A failure does not retry on its own — see "Callback delivery and recovery" above |
| Backend says evaluator mismatch | `EVALUATOR_PRIVATE_KEY` does not match `registry.evaluator()` |
| Submission never settles | Check the backend log and `pending[]` in the persisted state (`backend/data/state.json` by default) for `attempts`/`lastError`; the item keeps retrying with backoff and survives restarts. Fix the cause (RPC, Gemini key, escrow status) and it will drain. |
| Gemini 429/5xx/timeouts | Retried automatically (`GEMINI_MAX_RETRIES`, `GEMINI_TIMEOUT_MS`), then Groq is attempted if configured (`GROQ_*`); if both fail the verdict is `NEEDS_REVIEW` (funds stay locked, nothing silently skipped) |
| Gemini says the model is unavailable (404) | Eligible **only** when the 404 message specifically identifies an unavailable, unsupported, or nonexistent model; Groq is attempted once. Generic 404s remain terminal and route to `NEEDS_REVIEW` |
| Callback succeeded but no payout | Check `VerdictApplied.paid` and whether `FundsReleased` was emitted. A `paid=false` callback locks the bounty instead of paying it; only `APPROVED` pays |
| Creator cannot refund a locked bounty | Refunds are gated for `LOCK_REVIEW_PERIOD` (7 days) after the lock; paying the developer is always allowed |
| Listener misses old submissions | Set `START_BLOCK` to the escrow deployment block and clear `backend/data/state.json` |
| Public RPC rate-limits getLogs | Lower `BLOCK_CHUNK_SIZE`, use a dedicated RPC URL |
| Gemini returns empty/invalid JSON | The submission is routed to `NEEDS_REVIEW` without calling Groq (malformed output is not a provider outage); check the prompt/model, never silently approved |
| Frontend shows "not configured" | Run `npm run export-abi` in `contracts/` and restart the frontend (predev re-syncs ABIs) |
| Wallet on wrong network | Use the "Switch to Base Sepolia" button |
