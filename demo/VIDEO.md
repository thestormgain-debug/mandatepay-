# MandatePay — demo video

**File:** `demo/mandatepay-demo.mp4`
**Duration:** 1:50 (110 s) · **Resolution:** 1280×720 · **Video:** H.264, 30 fps ·
**Audio:** silent AAC track (no voiceover — text overlays only) ·
**Size:** 1,981,124 bytes · **Verified:** `ffprobe` (110.0 s, 1280×720, 30/1) +
full decode to null with zero errors (3,300 frames) + 8 frames extracted and
visually checked for legibility (30 Nov 2026).

**Play it:** any video player, e.g. `ffplay demo/mandatepay-demo.mp4` or
`vlc demo/mandatepay-demo.mp4`, or open the file in a browser.

## Segments

| Time | Segment | Content |
|---|---|---|
| 0:00–0:08 | Title | MandatePay — A2A Settlement Agent on HSK Chain; Track 2 Agent Payments; demo on HSK testnet chain 133, 26 Nov 2026, 15/15 checks passed |
| 0:08–0:18 | How one purchase works | 402 terms → policy check + EIP-712 mandate → Gateway verify & execute → SettlementReceipt |
| 0:18–0:38 | Dashboard walkthrough | Slow scroll of the real on-chain dashboard (LIVE banner, 11 receipts, 4 recurring, buyer 9.3 tUSDC) |
| 0:38–0:58 | Settlement history | Slow scroll of the settlement table: 11 rows, settled ✓ / recurring-superseded, tx links |
| 0:58–1:12 | Three purchases | DataFeed 0.10 / NewsAgent 0.15 / AnalystAgent 0.25 tUSDC with tx hashes + blocks |
| 1:12–1:26 | Negative proofs | Daily-cap rejection (4.60 attempted, `DailyCapExceeded`) + expired mandate (`Expired`) |
| 1:26–1:38 | Recurring + balances | Recurring DataFeed 0.10 executed 2×; final balances buyer 9.30 / datafeed 0.70 / newsagent 0.30 / analyst 0.50 |
| 1:38–1:50 | Verify it yourself | Gateway + token addresses, 11 receipts / 4 recurring / buyer 9.3 tUSDC, `docs/HSP-PROTOCOL.md` |

## Sources used (all already verified, no new testnet run)

- Dashboard screenshots: headless Chrome render of `dashboard/index.html`
  (30 Nov 2026, live RPC read: 11 SettlementReceipt events, latest block
  36,409,246) — see `demo/screenshots/`.
- All tx hashes, amounts, blocks and rejection proofs: `demo/demo-report.json`
  (testnet run 26 Nov 2026, 15/15 PASS twice). The demo was **not** re-run for
  this video, so no new on-chain state was created (dailySpent unchanged).

## Tx hashes shown in the video

- DataFeed 0.10: `0x57867ace9878d315ec20d5d85fbc2497b2696eb6e1b37c851e9e0ca08d23326a`
  (block 36,254,605)
- NewsAgent 0.15: `0x8f450a07d5bde59c91a545591c9b57baae4afd6bd1e4b3c6007d980d0e23337b`
  (block 36,254,609)
- AnalystAgent 0.25: `0x3aea6c18b7cbf92ae15bdad65deb10c6824e3b5b6caad88fcc60bd73806bdc4e`
  (block 36,254,613)
- Explorer: `https://explorer.hsk.xyz/tx/<hash>` for each of the above.
