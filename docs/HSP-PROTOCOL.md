# HSP Protocol — What MandatePay Implements, and What It Does Not Claim

**Project:** MandatePay — HSK Chain Horizon · Seoul, Track 2: Agent Payments & A2A Settlement
**Network:** HSK Chain testnet, chain ID 133. RPC: `https://testnet.hsk.xyz`. Explorer: `https://explorer.hsk.xyz`
**Status of this document:** 29 Nov 2026. Everything below is either (a) quoted from a
public source named in-line, (b) read directly from the code in this repository, or
(c) measured live against the HSK testnet RPC on the date stated. Nothing else is claimed.

---

## 1. What HSP is, according to HashKey's public material

HSP is the **HashKey Settlement Platform / Protocol**: an on-chain payment solution for
**AI agents and physical devices**, **compatible with x402**. Its core idea, as described in
HashKey's November 2026 press material (reported by EIN Presswire / KuCoin / BlockBeats):

> A **Mandate** (a payment authorisation created by an agent) is hashed on-chain and
> turned into an **auditable financial credential**. Payments are embedded in HTTP
> flows, work multi-chain, and enterprise funds can be aggregated through a
> "Master Account".

Publicly named real-world uses: **ONERWAY** (September 2026) and **Pandabot Café**
(12 November 2026 — paying in stablecoin / HSK from an EVM wallet).

The track itself (DoraHacks event page, verbatim) defines what a Track 2 entry must do:

> *"Use HSP's API for agent-to-agent payments. The Payment Agent takes the receiving
> agent's payment terms and creates a Payment Mandate. After completing the wallet
> signature, it uses HSP's existing Gateway to verify and execute the on-chain payment."*

That sentence is the specification this project implements: **payment terms →
Payment Mandate → wallet signature → Gateway verify & execute**.

### 1.1 Two different things both called "HSP" — do not confuse them

Live-browser extraction on 26 Nov 2026 (see `HSP-EXTRACTION-20261126.md`) found two
distinct HSP surfaces, and this project is explicit about which one it follows:

| | Merchant HSP (this track) | HashFans "Settlement Protocol" HSP |
|---|---|---|
| Entry point | QA MCP `https://mcp-qa.hashkeymerchant.com/` (Streamable HTTP) + REST QA `https://merchant-qa.hashkeymerchant.com/api/v1` | HashFans docs (hashfans.io), "HSP user manual" in the top menu |
| Flow | `create_order` → `prepare_payment` → wallet signs EIP-712 (EIP-3009 / Permit2) → `finalize_payment` → `submit_payment` (Gateway broadcasts) → `query_payment` every 15 s (payment-submitted → verified → processing → included → safe → finalized) | Intent (EIP-712 mandate) → Settlement (payer wallet broadcasts itself, zero-custody) → Verification (verifier checks receipt vs mandate + trust policy) |
| Access | **IP allowlist**: the team must give HSP Operations the public egress IP of the environment connecting to QA; App Key/Secret are managed by HSP, participants do not supply them | Sandbox **not live** at time of writing: all values are placeholders (`<COORDINATOR_URL>`, `<API_KEY>`, `<CHAIN>`, …) "shared once the sandbox has been deployed" |

The DoraHacks guide for this track points at the **Merchant HSP**. Our on-chain model
(mandate → verify → execute → receipt) matches the Merchant flow's settlement step and
the HashFans Intent → Settlement → Verification shape; where the two differ, we follow
the Merchant flow, because that is what the track guide describes.

---

## 2. The protocol model implemented in MandatePay

```
Seller terms (HTTP 402, x402-style)
        │
        ▼
Buyer checks terms against policy (cap/tx, daily cap, allowlists, TTL)
        │
        ▼
Payment Mandate (EIP-712) ──► buyer wallet signature
        │
        ▼
HSPGateway.settle(mandate, signature)  ──► verify → execute → receipt
        │
        ▼
SettlementReceipt event + receipts[mandateHash] stored on-chain
        │
        ▼
Seller verifies receipt on-chain, then delivers the service (POST /claim)
```

### 2.1 Step 1 — Payment terms (HTTP 402)

A seller answers `GET /service` with **HTTP 402** and x402-style payment terms
(`accepts[0]`: price, token, payee, expiry, task id). See `agent/sellers.mjs`.
No money moves in this step; the terms are an offer the buyer may accept or refuse.

### 2.2 Step 2 — Policy check (off-chain, before signing)

The buyer agent (`agent/buyer.mjs`) checks the terms against `agent/policy.json`:

| Policy field | Value (testnet demo) | Meaning |
|---|---|---|
| `maxPerTx` | `0.50` tUSDC | No single purchase may exceed 0.50 |
| `dailyCap` | `5.00` tUSDC | Buyer may not spend more than 5.00 per UTC day |
| `allowedTokens` | mock tUSDC `0xA72e…CEAAF` | Only this token is accepted |
| `allowedSellers` | 3 seller addresses | Only the three known sellers |
| `maxTermsTtlSeconds` | 600 | Terms older than 10 min are stale |
| `mandateTtlSeconds` | 300 | A mandate is valid for 5 min from signing |

A violating offer is refused **before any signature exists**. The Gateway then
re-enforces the daily cap and expiry on-chain (§2.4), so a compromised or
misconfigured buyer cannot overspend by signing anyway.

### 2.3 Step 3 — Payment Mandate (EIP-712)

The Mandate struct (`contracts/HSPGateway.sol`, mirrored in `agent/lib.mjs`):

```solidity
struct Mandate {
    address payer;        // who pays (buyer agent wallet)
    address payee;        // who is paid (seller agent wallet)
    address token;        // ERC-20 settled (testnet: mock tUSDC)
    uint256 amount;       // in token base units (tUSDC: 6 decimals)
    uint256 nonce;        // one use per (payer, nonce); replay is rejected
    uint256 validAfter;   // not valid before this chain timestamp
    uint256 validBefore;  // expired after this chain timestamp
    bytes32 taskId;       // binds the payment to one task / service call
    bytes32 policyHash;   // keccak256 of the canonical buyer policy (see below)
    uint256 dailyCap;     // cap the payer commits to for that UTC day
}
```

**EIP-712 domain** (`HSPGateway.sol`, `lib.mjs:domainFor`):

- `name`: `"MandatePay HSP Gateway"`, `version`: `"1"`, `chainId`: 133 (testnet),
  `verifyingContract`: the deployed Gateway address.
- Type string:
  `Mandate(address payer,address payee,address token,uint256 amount,uint256 nonce,uint256 validAfter,uint256 validBefore,bytes32 taskId,bytes32 policyHash,uint256 dailyCap)`
- The mandate hash is `keccak256(abi.encode(MANDATE_TYPEHASH, …fields))` — plain
  `abi.encode`, not packed encoding (this matters: an early test failed exactly
  because the off-chain hash used packed encoding; see `PROGRESS.md` Fase 1).

**`policyHash`** binds the mandate to the buyer's stated policy: `policyHashOf`
in `agent/lib.mjs` hashes the canonical JSON of `policy.json` (keys sorted) with
keccak256. An auditor holding the policy file can recompute the hash and confirm
the mandate was created under that policy.

**Validity uses chain time, not wall-clock time.** All `validAfter`/`validBefore`
values are computed from `chainNow()` — the latest block's timestamp
(`lib.mjs:chainNow`). This was a real bug found in Phase 2: a local Hardhat node
runs ~410 s ahead of wall-clock time, so mandates built from `Date.now()` expired
instantly in the contract's eyes. Never use wall-clock time for on-chain validity.

**Recurring mandates** (inter-agent subscriptions) add two fields
(`contracts/HSPGateway.sol`, `RECURRING_TYPEHASH`):

```solidity
struct RecurringMandate { Mandate fields…; uint256 maxExecutions; uint256 intervalSeconds; }
```

One signature authorises up to `maxExecutions` settlements, at least
`intervalSeconds` apart. Each execution is its own transaction and its own
`SettlementReceipt` event. The demo subscription: DataFeed, 0.10 tUSDC, max 7,
10 s interval (the demo waits 15 s between executions to be safely past the
interval — see `agent/demo.mjs`).

### 2.4 Step 4 — Gateway verify & execute (`HSPGateway.settle`)

`settle(Mandate m, bytes signature)` performs, in order:

1. **Signature** — `ecrecover` over the EIP-712 digest must equal `m.payer`
   (`InvalidSignature` otherwise).
2. **Nonce** — `nonceUsed[payer][nonce]` must be false; it is set true before the
   transfer (`NonceUsed` on replay).
3. **Window** — `block.timestamp` must be within `[validAfter, validBefore]`
   (`NotYetValid` / `Expired`).
4. **Daily cap** — `dailySpent[payer][token][day] + amount` must be ≤ `m.dailyCap`,
   where `day = block.timestamp / 1 days` (`DailyCapExceeded`).
5. **Transfer** — `token.transferFrom(payer, payee, amount)`; the buyer must have
   approved the Gateway first (`TransferFailed` if the transfer returns false).
6. **Receipt** — stores `receipts[mandateHash]` and emits `SettlementReceipt`.

`verifyMandate(m, signature)` is the **view-only pre-check** sellers (and anyone)
can call for free. It returns `(ok, reason)` — `"invalid signature"`,
`"nonce used"`, `"not yet valid"`, `"expired"`, `"daily cap exceeded"`,
`"allowance too low"`, `"balance too low"` — and is how the demo proves rejections
without spending gas on a reverting transaction.

**There is no `MandateRejected` event.** A reverting transaction cannot emit an
event, so rejection reasons are surfaced through `verifyMandate` and through the
custom-error revert (`InvalidSignature`, `NonceUsed`, `NotYetValid`, `Expired`,
`DailyCapExceeded`, `TransferFailed`, `MaxExecutionsReached`,
`IntervalNotElapsed`, `BadSignatureLength`). An early design draft mentioned a
`MandateRejected` event; the shipped contract deliberately does not have one.

`settleRecurring` mirrors `settle` with two additions: an execution counter
(`recurringExecutions[mandateHash]`, `MaxExecutionsReached` at the limit) and an
interval check against `recurringLastExecuted[mandateHash]`
(`IntervalNotElapsed`). It also emits `RecurringExecuted(mandateHash, executionIndex, timestamp)`.

**One subtlety judges should know:** for a recurring mandate, `receipts[mandateHash]`
is overwritten on every execution — it always holds the **latest** execution.
The **event log** is the complete history: each execution emits its own
`SettlementReceipt`. The dashboard (§5) shows both and labels them accordingly.

### 2.5 Step 5 — SettlementReceipt (the audit credential)

```solidity
event SettlementReceipt(
    bytes32 indexed mandateHash,
    address indexed payer,
    address indexed payee,
    address token,
    uint256 amount,
    uint256 timestamp
);
```

plus the stored record:

```solidity
struct Receipt {
    bytes32 mandateHash; address payer; address payee; address token;
    uint256 amount; uint256 timestamp; uint256 blockNumber; uint256 executionIndex;
}
```

This is the HSP idea in its smallest honest form: the mandate hash becomes an
auditable financial credential — anyone can take a `mandateHash`, call
`receipts(mandateHash)` on the Gateway, and confirm payer, payee, token, amount,
block and execution index without trusting the buyer or the seller. The seller's
`POST /claim` endpoint does exactly this before delivering the service
(`agent/sellers.mjs`).

---

## 3. What is our own implementation vs official HSP

This section is the honest core of the document. Please read it before judging.

| Aspect | Official HSP (Merchant) | MandatePay (this project) |
|---|---|---|
| Gateway that verifies & executes | Hosted Gateway operated by HashKey; address returned live by `get_chain_config` on the QA MCP | **Our own contract** `HSPGateway.sol`, deployed by us on HSK testnet at `0x5CdB3ba0Cea97379B3A0de33DD136907b60e4f4E`. It implements the same mandate → verify → execute → receipt model, from HashKey's public description. It is **not** the official hosted Gateway. |
| API / MCP | QA MCP `https://mcp-qa.hashkeymerchant.com/` (8 tools: `get_chain_config`, `create_order`, `get_order`, `prepare_payment`, `finalize_payment`, `estimate_fee`, `submit_payment`, `query_payment`) + REST QA `https://merchant-qa.hashkeymerchant.com/api/v1` | **Not called.** Access requires an IP allowlist from HSP Operations; our VM's egress IP was not allowlisted at build time (and the egress IP rotates — observed `104.29.194.187` on 26 Nov vs `104.29.200.165` earlier). We were instructed not to retry blocked endpoints. |
| Settlement token | HSK testnet USDC `0x8FE3cB719Ee4410E236Cd6b72ab1fCDC06eF53c6` (6 decimals, EIP-3009) | **Mock tUSDC** `0xA72eFFA36714dE6BbcDd35fF0464e0d0DB7CEAAF` (our own ERC-20, 6 decimals, EIP-3009 `transferWithAuthorization`). The real testnet USDC address was verified on-chain (name "USD Coin", 6 decimals, totalSupply 4,012,010,011) but **no public faucet exists** to obtain any, so it cannot be used for a demo. The Gateway is token-agnostic: switching to real testnet USDC is a one-line config change (`agent/config.json: token`). |
| Payment authorisation | EIP-712 `TransferWithAuthorization` / Permit2 signed by the payer; Gateway broadcasts | EIP-712 Mandate signed by the payer; the buyer submits the `settle` transaction itself (the payer pays gas). Same signature pattern, different broadcaster. |
| Order / cart layer | `create_order` with `merchant_name`, `pay_to`, `cart_mandate`, USD amounts, x402 v2 | HTTP 402 terms served directly by each seller (`agent/sellers.mjs`); no merchant order object. Functionally equivalent for a 3-seller demo; not a claim of API compatibility. |
| Receipt / audit | `query_payment` status machine (payment-submitted → verified → processing → included → safe → finalized) | `SettlementReceipt` event + `receipts[mandateHash]` on-chain; no status machine. A receipt either exists on-chain or it does not. |

**Why we built our own Gateway instead of waiting:** the official rail is
permissioned (IP allowlist + no testnet USDC faucet), and no public documentation
we could read exposes the Gateway's testnet address or a self-serve sandbox
(§4). Building the protocol model as an on-chain contract was the only way to
produce a working, verifiable agent-to-agent payment on HSK testnet within the
hackathon window. The code is structured so the official rail can replace ours:
the agent layer (`buyer.mjs`, `sellers.mjs`, `lib.mjs`) talks to "the Gateway"
through a small interface; swapping the settlement call for the MCP flow
(`prepare_payment` → sign → `finalize_payment` → `submit_payment`) does not
change the mandate, policy, or receipt model.

**What this means for scoring:** judge the *protocol behaviour* — terms →
mandate → signature → on-chain verify → execute → auditable receipt, with policy
enforced on-chain and negative cases proven — not the brand of the Gateway.
Every transaction cited in this repo is a real HSK testnet transaction, linked
below and in the dashboard.

---

## 4. What we could not verify

| # | Item | What was tried | Impact |
|---|---|---|---|
| 1 | Contents of the official "HSP API documentation" linked from the DoraHacks event page | The page is JS-rendered; `browser.open` does not expose the link URL | We cannot confirm whether the official mandate format has fields ours lacks. Our Mandate covers every field the track description names (terms, mandate, signature, Gateway verify/execute). |
| 2 | "HSP Agentic Payment — Setup and Execution Guide" (`dorahacks.io/hackathon/hskchainindia/agentic-payment-guide`) | `browser.open` → HTTP 405 | Same as (1). A live-browser read was requested from the organiser side; not obtained by 29 Nov. |
| 3 | "HSP user manual" in the HashFans top menu (hashfans.io) | Site JS-rendered; only the header was readable | Same as (1). Note HashFans HSP appears to be a *different* HSP surface (§1.1), so its manual may not even describe this track's rail. |
| 4 | Docs at `hashkey-merchant.github.io` (SPA) | Only the title + language picker readable | The MCP tool list and flow in §1.1 come from the live-browser extraction of 26 Nov 19:02 WIB (`HSP-EXTRACTION-20261126.md`), not from these docs. |
| 5 | Official HSP Gateway contract address (testnet or mainnet) | Four rounds of search + the extraction above | **Not published anywhere we could find.** It is returned live by `get_chain_config`, which needs the IP allowlist. Hence our own Gateway (§3). |
| 6 | Public base URL of the HSP API | Same searches | Not found. Only the MCP URL and REST QA base above are known. |
| 7 | HSK testnet USDC faucet | No faucet found; the reference implementer AgentSettle (Ultravioleta DAO, Mumbai edition) publicly states its "first QA payment is pending HashKey testnet USDC" | Systemic, not specific to us: no participant we know of has completed a real-USDC HSP testnet payment. Hence mock tUSDC (§3). |
| 8 | Exact submission-form fields for this event (repo? video required?) | Not listed on the event detail page | Standard DoraHacks practice is repo + demo + video; treated as unconfirmed until the form is seen. |
| 9 | Judge criteria | Event page only: *"Judges will review projects for a fair, comprehensive evaluation"* | No published rubric; this project is therefore judged against the Track 2 description itself (§1). |

If any of (1)–(6) is resolved before the 3 Dec submission deadline, the honest
move is to integrate the official rail and update this document — the design
already isolates the settlement rail from the agent logic.

---

## 5. Results on HSK testnet (measured, 26–29 Nov 2026)

Demo run 2 (26 Nov 2026, `demo/demo-report.json`): **15/15 checks passed**, twice.

| Settlement | Tx hash | Block |
|---|---|---|
| Manual settle (0.10, DataFeed) | `0xe0d26250819ae99a1ce6c2d7251499e7b6ec382fc516715de92a764b821d2c23` | 36254519 |
| DataFeed 0.10 | `0x57867ace9878d315ec20d5d85fbc2497b2696eb6e1b37c851e9e0ca08d23326a` | 36254605 |
| NewsAgent 0.15 | `0x8f450a07d5bde59c91a545591c9b57baae4afd6bd1e4b3c6007d980d0e23337b` | 36254609 |
| AnalystAgent 0.25 | `0x3aea6c18b7cbf92ae15bdad65deb10c6824e3b5b6caad88fcc60bd73806bdc4e` | 36254613 |
| Recurring #1 (0.10, DataFeed) | `0x8f72e17becdc821d5b3b2cf057229a5cab603eb31bb65b027b5a7cdb4d90bc4a` | 36254619 |
| Recurring #2 (0.10, DataFeed) | `0x8c5525cc782d35e339393839793615bc323a088dd12bdaf96ddaffbb88218f79` | 36254630 |

Negative proofs in the same run: a 4.60 purchase rejected (`verifyMandate` =
`"daily cap exceeded"`, `settle` reverts `DailyCapExceeded`) and an expired
mandate rejected (`verifyMandate` = `"expired"`, `settle` reverts `Expired`).

**Dashboard verification (29 Nov 2026, ~09:00 WIB, latest block 36365534):**
the dashboard (`dashboard/`) queries `eth_getLogs` for `SettlementReceipt` from
the deploy block (36254519) to latest and cross-checks every event against
`receipts(mandateHash)`:

- `SettlementReceipt` events returned by the RPC: **11**; shown by the dashboard: **11** — match.
- `RecurringExecuted` events: **4** (2 from demo run 1, 2 from run 2).
- Buyer tUSDC balance via `balanceOf`: **9.3** (RPC) = **9.3** (dashboard) — match.
  Sellers: DataFeed 0.7, NewsAgent 0.3, AnalystAgent 0.5 — exactly the demo
  report's final balances.
- Buyer `dailySpent`: demo day 26 Nov 2026 (chain day 20783) = **1.50** (0.80
  before run 2 + 0.70 spent in run 2); today (29 Nov, day 20786) = **0.00**.
- Every demo tx hash above appears in the event log; e.g. the DataFeed purchase
  `0x5786…3326a` is event #7, block 36254605, receipt on-chain amount 0.10,
  execution index 0.

**RPC quirk found while building the dashboard:** the public RPC rejects
`eth_getLogs` ranges above 5,000 blocks (`"block range too large"`, code
-32602; a 110,929-block range first failed with "query exceeds max block range
100000", a 50,000-block range still failed, 5,000 works). The dashboard and
`dashboard/fetch-data.mjs` therefore query in 5,000-block chunks. The RPC
answers `access-control-allow-origin: *`, so the dashboard can query it
directly from a browser; if it ever cannot, it falls back to the labelled
on-chain snapshot `dashboard/data.json` and says so.

**Practical limit:** each demo run adds 0.70 to the buyer's dailySpent (cap
5.00), so ~6 runs per day per deployment before purchases hit the cap; a fresh
deployment resets the slate. No demo run was executed for this dashboard phase
— the dashboard is 100% read-only.

---

## 6. How a judge can verify this (no trust required)

Contracts (HSK testnet, chain 133):

- HSPGateway: `0x5CdB3ba0Cea97379B3A0de33DD136907b60e4f4E`
- tUSDC (mock): `0xA72eFFA36714dE6BbcDd35fF0464e0d0DB7CEAAF`
- Real testnet USDC (reference only, no faucet): `0x8FE3cB719Ee4410E236Cd6b72ab1fCDC06eF53c6`

**A. Count the settlements** (needs `node` + `ethers`, or any JSON-RPC client):

```bash
# from the project root — prints every SettlementReceipt event + receipt check
node dashboard/fetch-data.mjs
# then inspect dashboard/data.json (counts.settlementReceiptEvents should be 11
# as of 29 Nov 2026; it grows only if a new demo run settles)
```

**B. Raw `eth_getLogs` with curl** (chunk ≤ 5,000 blocks — the RPC rejects more):

```bash
curl -s https://testnet.hsk.xyz -X POST -H 'Content-Type: application/json' -d '{
  "jsonrpc":"2.0","id":1,"method":"eth_getLogs","params":[{
    "address":"0x5CdB3ba0Cea97379B3A0de33DD136907b60e4f4E",
    "fromBlock":"0x2293337","toBlock":"0x22946B7",
    "topics":["0x7f358c3d9242369059a322a4eae7b336a375d3506e7b1a9a1d4759779812cb82"]
  }]}'
# topic = keccak256("SettlementReceipt(bytes32,address,address,address,uint256,uint256)")
# 0x2293337 = 36254519 (deploy block), 0x22946B7 = 36259511 (first 5,000-block chunk)
```

**C. Check one receipt on-chain** (`receipts(bytes32)`, selector `0xef6cf04d`):

```bash
# mandateHash of the DataFeed purchase 0x5786…3326a:
# 0xe09ab59f2782e88c17208d600af72b40c8838b4fd39142be92f37bc7ac37607c
curl -s https://testnet.hsk.xyz -X POST -H 'Content-Type: application/json' -d '{
  "jsonrpc":"2.0","id":1,"method":"eth_call","params":[{
    "to":"0x5CdB3ba0Cea97379B3A0de33DD136907b60e4f4E",
    "data":"0xef6cf04de09ab59f2782e88c17208d600af72b40c8838b4fd39142be92f37bc7ac37607c"
  },"latest"]}'
# decodes to (mandateHash, payer 0xa207…B14D, payee 0x107d…2F1d,
# token 0xA72e…CEAAF, amount 100000 = 0.10 tUSDC, …, block 36254605, exec 0)
```

**D. Balances and daily cap:**

```bash
# balanceOf buyer: selector 0x70a08231 + padded buyer address, to the tUSDC contract
# dailySpent buyer today: selector 0xa3d0733f + buyer + token + day (uint256), to the Gateway
# day = floor(block.timestamp / 86400); demo day 26 Nov 2026 = 20783 -> 1.50 tUSDC
```

**E. Open the dashboard:** serve `dashboard/` statically
(`python3 -m http.server` inside `dashboard/`, then open `index.html`) — it
queries the RPC live from the browser and shows the source (LIVE vs SNAPSHOT)
in the banner. Or read `dashboard/data.json` directly.

**F. Explorer links:** any tx hash in §5 at
`https://explorer.hsk.xyz/tx/<hash>` (verified reachable for testnet txs on
29 Nov 2026; `testnet-explorer.hskchain.net` also answers, `testnet-explorer.hsk.xyz` does not).

---

## 7. Repository map (for the judge)

```
contracts/HSPGateway.sol   Gateway: settle / verifyMandate / settleRecurring / receipts
contracts/tUSDC.sol        mock tUSDC (ERC-20, 6 decimals, EIP-3009)
agent/lib.mjs              EIP-712 domain/types, mandate hashing, policyHashOf, chainNow
agent/buyer.mjs            policy engine, mandate signer, settler, recurring scheduler
agent/sellers.mjs          3 sellers: HTTP 402 terms -> on-chain receipt check -> deliver
agent/demo.mjs             end-to-end scenario (15 checks) + demo/demo-report.json
agent/policy.json          maxPerTx 0.50, dailyCap 5.00, token/seller allowlists
agent/config.json          gateway + token addresses (testnet)
dashboard/                 index.html + app.js + style.css (live RPC, no backend)
                           + fetch-data.mjs + data.json (labelled on-chain snapshot)
deployments/testnet.json   deploy txs, manual settle, real USDC/USDT addresses
docs/HSP-PROTOCOL.md       this document
DESIGN.md / RESEARCH.md / HSP-EXTRACTION-20261126.md / PROGRESS.md
                           design, verified sources, live-browser extraction, build log
```

**Deliberately not in this repo:** no mainnet deployment, no real funds, no
DoraHacks account automation, no call to the official HSP MCP (allowlist
pending). Mainnet deployment is a post-win step, only with the owner's approval.
