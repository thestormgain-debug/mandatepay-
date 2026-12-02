# MandatePay — A2A Settlement Agent on HSK Chain

**HSK Chain Horizon · Seoul — Track 2: Agent Payments & A2A Settlement**

A buyer agent pays three seller agents through a **Payment Mandate**
(EIP-712 signed authorisation with spending policy) that is **verified and
executed on-chain by a Gateway**, producing an **auditable SettlementReceipt**
for every payment — plus **recurring mandates** (inter-agent subscriptions).

## Demo scenario

Buyer agent **Raka** assembles a morning market brief by buying from three
independent sellers, all over HTTP 402 (x402) → Mandate → settle → receipt:

| Seller | Service | Price |
|---|---|---|
| DataFeed | BTC/ETH spot price + 24h change (CoinGecko, live) | 0.10 tUSDC |
| NewsAgent | Top 3 crypto headlines (CoinDesk RSS, live) | 0.15 tUSDC |
| AnalystAgent | One-paragraph market analysis (template + live prices) | 0.25 tUSDC |

The demo also proves the policy is enforced **on-chain, not just in the
buyer's code**: one purchase is rejected by the Gateway for exceeding the
daily cap, and one expired mandate is rejected. A recurring DataFeed
subscription (0.10, max 7, 10s interval in the demo) executes twice.

## Dashboard (on-chain, read-only)

```bash
cd dashboard && python3 -m http.server   # then open http://localhost:8000/
node dashboard/fetch-data.mjs            # refresh the labelled on-chain snapshot (data.json)
```

The dashboard reads **real on-chain data** from the HSK testnet RPC
(`https://testnet.hsk.xyz`) directly in the browser — `SettlementReceipt`
events (chunked `eth_getLogs`, 5,000 blocks per query: the public RPC rejects
larger ranges), `receipts(mandateHash)` per settlement, `balanceOf` for buyer +
3 sellers, `dailySpent` for the buyer — with explorer links for every tx.
If the RPC is unreachable it falls back to the clearly-labelled snapshot in
`dashboard/data.json` and says so; it never shows invented data as live.
Verified 30 Nov 2026: **11** receipt events (RPC = dashboard), buyer balance
**9.3 tUSDC** (RPC = dashboard), demo tx `0x5786…3326a` matches
`demo-report.json` (block 36254605, receipt 0.10, exec 0). Re-verified
**2 Des 2026 20:00 WIB: 16 receipt events** (11 + 3 new purchases + 2 recurring
executions from the 2 Dec testnet demo re-run), buyer balance still **9.3 tUSDC**. See
`docs/HSP-PROTOCOL.md` §5–§6 for the verification numbers and the exact RPC
calls a judge can repeat. Polished 30 Nov: NewsAgent name lookup fixed,
recurring first executions labelled "superseded" instead of a misleading
"receipt lookup failed", header addresses shortened. Before/after screenshots:
`demo/screenshots/dashboard-{1280,1920}-{before,after}.png`.

## Demo video (1:50, 1280×720)

`demo/mandatepay-demo.mp4` — title, the 402 → mandate → settle → receipt flow,
a scroll-through of the live dashboard, the settlement table, the three
purchase tx hashes, the two on-chain rejections (daily cap + expired mandate),
recurring executions + final balances, and a "verify it yourself" closing.
Text overlays only, no voiceover. Built from headless-Chrome dashboard
screenshots (30 Nov) + the verified testnet run in `demo/demo-report.json`
(no new testnet run). Play with any player, e.g. `ffplay
demo/mandatepay-demo.mp4`. Segments + tx hashes: `demo/VIDEO.md`.

## How to run (local, no faucet needed)

```bash
npx hardhat node --port 8545   # terminal 1: local chain (chain 31337)
node agent/demo.mjs             # terminal 2: full end-to-end demo
node scripts/test-phase2.mjs    # automated assertions on the demo report
node scripts/test-local.mjs     # contract-level tests (17 checks)
```

## How to run (HSK testnet, chain 133)

```bash
node scripts/deploy.mjs testnet        # once: deploys tUSDC + HSPGateway, writes deployments/testnet.json
node scripts/settle-manual-testnet.mjs # optional: 1 manual settle, verifies receipt on-chain
node agent/demo.mjs --network testnet  # full end-to-end demo on testnet (or MANDATEPAY_NETWORK=testnet)
```

Testnet mode reuses the deployed contracts (no fresh deploy) and skips gas
funding when the agent wallets already hold faucet tHSK. The demo deploys
fresh contracts on every run, funds the agents, starts the
3 sellers on ports 8101–8103, runs the scenario and writes
`demo/demo-report.json` (tx hashes, receipts, balances, the brief).

## Layout

```
contracts/   HSPGateway.sol (mandate verify + settle + receipts + recurring)
             tUSDC.sol      (mock ERC-20, 6 decimals, EIP-3009)
agent/       lib.mjs        (EIP-712 signing, Gateway helpers, policy hash)
             buyer.mjs      (policy engine, mandate signer, settler, scheduler)
             sellers.mjs    (3 HTTP sellers: 402 terms -> receipt check -> deliver)
             demo.mjs       (end-to-end scenario + negative proofs + brief)
             policy.json    (per-tx cap 0.50, daily cap 5.00, token/seller allowlist)
             config.json    (written per deploy: gateway + token addresses)
dashboard/   index.html, app.js, style.css (static dashboard, live on-chain reads)
             fetch-data.mjs, data.json (labelled on-chain snapshot, refreshed 30 Nov)
docs/        HSP-PROTOCOL.md (the HSP model, own-vs-official, judge verification guide)
scripts/     compile.mjs, deploy.mjs (testnet|localhost), test-local.mjs, test-phase2.mjs
demo/        demo-report.json (latest demo run)
             mandatepay-demo.mp4 (demo video, 1:50, 1280x720) + VIDEO.md (segments + tx hashes)
             screenshots/ (dashboard before/after polish, 1280 + 1920)
```

## Results (26 Nov 2026, local Hardhat node)

- Contract tests: **17/17 PASS** (`scripts/test-local.mjs`)
- Demo: **15/15 PASS** — 3 purchases settled + delivered (0.10/0.15/0.25),
  dailySpent 0.50, cap rejection (`DailyCapExceeded`) + expired rejection
  (`Expired`) both via `verifyMandate` and via reverting `settle()`,
  recurring executed 2x, brief with 3 sections, final balances exact
  (buyer 9.30, datafeed 0.30, newsagent 0.15, analyst 0.25).
- Automated phase-2 test: **12/12 PASS** (`scripts/test-phase2.mjs`).

## Results (26 Nov 2026, HSK testnet chain 133 — live txs)

- Deploy: tUSDC `0xA72eFFA36714dE6BbcDd35fF0464e0d0DB7CEAAF`,
  HSPGateway `0x5CdB3ba0Cea97379B3A0de33DD136907b60e4f4E` (see `deployments/testnet.json`).
- Manual settle: tx `0xe0d26250819ae99a1ce6c2d7251499e7b6ec382fc516715de92a764b821d2c23`
  (block 36.254.519), receipt verified on-chain.
- Demo: **15/15 PASS, twice** — 3 purchases settled + delivered with live
  data (BTC $60.592 +3,56%, ETH $1.700,28 +3,58%; CoinDesk headlines),
  cap rejection + expired rejection, recurring 2x, brief with 3 sections.
  Latest run in `demo/demo-report.json` (purchases blocks 36.254.605 /
  36.254.609 / 36.254.613).
- **Re-run 2 Des 2026: 15/15 PASS again** — purchases blocks 36.514.822 /
  36.514.825 / 36.514.829 (BTC $59.967, ETH $1.683,24, live CoinDesk
  headlines), recurring 2x, buyer 9.3 tUSDC. Dashboard now shows
  16 SettlementReceipt events (refresh 2 Des 20:00 WIB).

## Honesty notes (read before judging)

- **The Gateway is our own implementation of the HSP model** (mandate →
  verify → execute → receipt), built from HashKey's public description of
  HSP. The official hosted HSP Gateway / QA MCP exists
  (`https://mcp-qa.hashkeymerchant.com/`) but needs an IP allowlist from HSP
  Operations before use — see `HSP-EXTRACTION-20261126.md`. The code is
  structured so the official rail can replace ours with minimal changes.
- **Settlement token is mock tUSDC** on testnet/local. Real HSK testnet USDC
  is `0x8FE3cB719Ee4410E236Cd6b72ab1fCDC06eF53c6` (verified on-chain), but no
  public faucet exists to obtain it; the Gateway is token-agnostic, so
  switching is a one-line config change. See `docs/HSP-PROTOCOL.md`
  and `RESEARCH.md`.
- **The demo runs end-to-end on HSK testnet** (chain 133) with real txs —
  see "Results (testnet)" above. The same demo also runs against a local
  Hardhat node (`node agent/demo.mjs`, no faucet needed).
- Seller data is fetched live from public APIs (CoinGecko, CoinDesk RSS);
  if a feed is unreachable the seller returns a clearly-labelled demo
  fallback instead of pretending the data is live.

## Status

- Phase 1 (RPC + contracts + local tests): done.
- Phase 2 (buyer + 3 sellers + end-to-end demo): **done, 26 Nov 2026**.
- Phase 3 (testnet deploy + manual settle + full demo on testnet): **done, 26 Nov 2026 — 15/15 PASS twice**.
- Phase 29 Nov (dashboard + HSP-PROTOCOL.md): **done, 29 Nov 2026** — dashboard
  reads live on-chain data (11 SettlementReceipt events, buyer 9.3 tUSDC,
  verified against the RPC); `docs/HSP-PROTOCOL.md` written for judges.
- Phase 30 Nov (dashboard polish + demo video): **done, 30 Nov 2026** —
  NewsAgent name lookup fixed, recurring executions labelled correctly,
  header tidied (before/after screenshots in `demo/screenshots/`); snapshot
  refreshed and re-verified against the RPC (11 receipts, buyer 9.3 tUSDC,
  demo tx `0x5786…3326a` block 36254605); demo video `demo/mandatepay-demo.mp4`
  (1:50, 1280×720, verified playable, 3,300 frames decoded cleanly).
- Blocked on parent: testnet USDC acquisition, HSP IP allowlist channel. See `PROGRESS.md`.
- Next: buffer + finalise (1 Dec), submit-ready 2 Dec 2026.
  Deadline: **3 Dec 2026 11:00 WIB**.
