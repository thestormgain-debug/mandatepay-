# MandatePay — Build Progress (26 Nov 2026, ~19:30 WIB)

## Fase 2 Des — Submit prep + testnet re-run: SELESAI (2 Des 2026, ~20:00 WIB)

- **Testnet demo re-run (genuine, 2 Des 2026): 15/15 PASS** — 3 purchases settled
  (datafeed 0.10 tx `0x95468d…9dded` block 36514822; newsagent 0.15 tx `0xd5be49…faadf`
  block 36514825; analyst 0.25 tx `0x896c47…c81c` block 36514829), daily-cap +
  expired rejections, recurring 2x (tx `0x70a6de…c599`, `0x1f3bd1…cdd6d`), brief
  with live data (BTC $59.967, ETH $1.683,24). Report: `demo/demo-report.json`
  (runId brief-2026-12-02). Buyer 9.3 tUSDC after spending 0.70.
- **Dashboard snapshot refreshed 2 Des 20:00 WIB: 16 SettlementReceipt events**
  (11 + 3 purchases + 2 recurring), 6 RecurringExecuted, latest block 36514852.
- **Fix (public-repo readiness): `agent/demo.mjs` now auto-generates missing
  `keys/*.json`** (fresh random wallets) so a fresh clone runs out of the box;
  `keys/README.md` documents it. Verified from the clean snapshot: compile
  clean, test-local 17/17, test-phase2 12/12.
- **LESSON (caught + fixed same evening): local demo runs OVERWRITE
  `agent/config.json` + `demo/demo-report.json` with localhost values** (the
  demo writes them every run). My first local test runs clobbered the testnet
  config + the 26 Nov testnet demo-report, and a dashboard refresh then read
  the localhost config and wrote 0 receipts into `data.json`. All three files
  were restored by the genuine 2 Dec testnet re-run + a testnet dashboard
  refresh. RULE: after ANY local demo/test run, re-check `config.json` is
  testnet before running `fetch-data.mjs` or submitting.

## Fase 30 Nov — Polish dashboard + video demo: SELESAI (30 Nov 2026, ~09:25 WIB)

### ✅ Dashboard dipoles (sebelum → sesudah, screenshot headless Chrome 1280×800 + 1920×1080)
Render via headless Chrome (Muse Browser 157, CDP + jembatan RPC Node —
catatan: CLI `--screenshot` build ini tidak menghasilkan file; Chrome juga
memblokir navigasi ke localhost/127.0.0.1 (Local Network Access) dan butuh
proxy egress untuk internet, jadi render memakai `file://` + CDP Fetch-bridge
yang meneruskan request RPC page ke `https://testnet.hsk.xyz` dari Node;
JS page sendiri yang decode + render semuanya, 162 request RPC per render).
- **BUG diperbaiki — kunci alamat NewsAgent salah di `dashboard/app.js`
  (peta `SELLERS`):** kunci lama `0x132fbcd8…` (transposisi `d`/`8` di awal)
  tidak cocok dengan alamat asli `0x132fbc8d…`, sehingga baris NewsAgent
  (settlement #3, #8) tampil sebagai alamat mentah dan daftar policy
  menampilkan "(seller)". Kunci diperbaiki ke
  `0x132fbc8ddc69addce2c6c818a4e4f266afb2d9b0` dan diverifikasi
  programatik terhadap ketiga alamat asli — sekarang baris #3/#8 tampil
  "NewsAgent" dan policy "(NewsAgent)". (Perbaikan pertama sempat salah
  sasaran — mengoreksi bagian tengah kunci yang sudah benar — lalu dibetulkan
  setelah dicek karakter per karakter.)
- **"receipt lookup failed" dihapus untuk eksekusi recurring pertama
  (baris #5, #10):** itu BUKAN kegagalan — mapping `receipts()` on-chain
  hanya menyimpan eksekusi TERAKHIR tiap mandateHash, jadi eksekusi #1
  recurring memang tidak bisa "match". Sekarang tampil
  "recurring — superseded by a later execution of the same mandate (receipt
  keeps only the latest)"; teks "receipt lookup failed" hanya tersisa untuk
  mismatch asli (tidak ada).
- **Header dirapikan:** alamat Gateway + token penuh membungkus jelek dan
  menyisakan "AF" sendirian di baris kedua. Sekarang tampil singkat
  `0x5CdB…b60e4f4E` / `0xA72e…CEAAF` (alamat penuh di tooltip `title`),
  satu baris di 1280 maupun 1920.
- **Lebar konten 1100 → 1200px** (tampilan 1920 kurang sesak).
- Sebelum/sesudah tersimpan: `demo/screenshots/dashboard-{1280,1920}-{before,after}.png`.
- Sesudah perbaikan, render ulang dua ukuran: banner ● LIVE, 11 receipt,
  buyer 9,3 tUSDC, 11 baris, semua nama seller tampil, tidak ada lagi
  "receipt lookup failed". `node --check app.js` OK.

### 📊 Verifikasi angka on-chain (refresh 30 Nov 09:01 WIB, independen via curl/Node)
- Snapshot di-refresh: `node dashboard/fetch-data.mjs` (read-only) —
  `data.json` 29 Nov 09:02 WIB → **30 Nov 09:01 WIB**, latest block
  36.365.534 → **36.408.716**, chain day 20786 → **20787**.
- Verifikasi independen (curl `eth_getLogs` chunk 5.000 + `eth_call`,
  bukan lewat fetcher): **11 SettlementReceipt, 4 RecurringExecuted**,
  demo tx `0x5786…3326a` ada di log block **36.254.605**, receipt on-chain
  amount **0,10** exec **0**; saldo buyer **9,3**, datafeed **0,7**,
  newsagent **0,3**, analyst **0,5**; dailySpent hari ini (day 20787)
  **0,0**, hari demo (day 20783) **1,5** — **semua SAMA dengan dashboard +
  snapshot**. Tidak ada tx baru sejak 26 Nov; demo testnet TIDAK dijalankan
  ulang (dailySpent tidak bertambah).
- Catatan kecil: selector `dailySpent` yang benar adalah `0xa3d0733f`
  (sesuai `app.js`); tebakan pertama di script verifikasi (`0xbd7f4b57`)
  revert — sudah dikoreksi dan terverifikasi.

### 🎬 Video demo: SELESAI — `demo/mandatepay-demo.mp4`
- **1:50 (110 dtk), 1280×720, H.264 30 fps, audio senyap (teks overlay saja),
  1.981.124 byte.** Segmen: title 0:00–0:08, alur 402→mandate→settle→receipt
  0:08–0:18, scroll dashboard 0:18–0:38, scroll tabel settlement 0:38–0:58,
  3 pembelian + tx hash 0:58–1:12, bukti penolakan (cap harian + expired)
  1:12–1:26, recurring + saldo 1:26–1:38, penutup "verify it yourself"
  1:38–1:50. Detail lengkap + tx hash: `demo/VIDEO.md`.
- Dibangun dari screenshot dashboard headless Chrome 30 Nov + slide teks PIL
  (tema gelap senada dashboard), dirakit ffmpeg; memakai ulang
  `demo/demo-report.json` (run 26 Nov, 15/15 PASS dua kali) — **tanpa re-run
  demo testnet, tanpa tx baru**.
- Verifikasi: `ffprobe` 110,0 dtk / 1280×720 / 30 fps; decode penuh ke null
  **tanpa error (3.300 frame)**; 8 frame diekstrak dan diperiksa visual —
  semua terbaca (judul, alur, tabel settlement, bukti penolakan, penutup).

### ⚠️ Batasan / yang tidak bisa diverifikasi
- Render Chrome di VM ini butuh trik (CDP + Fetch-bridge) karena CLI
  `--screenshot` tidak menghasilkan file dan navigasi localhost diblokir
  kebijakan build; render tetap memakai JS dashboard asli + data RPC nyata.
- Video memakai teks overlay, tanpa narasi suara dan tanpa rekaman layar
  bergerak (tidak ada screen-recording interaktif) — cukup untuk juri yang
  butuh walkthrough ringkas, bukan demo live.
- MCP resmi TIDAK dipanggil. TIDAK ada deploy mainnet, TIDAK ada uang
  dibelanjakan, TIDAK ada akun DoraHacks dibuat, TIDAK ada submit.

### ⏭️ Berikutnya
1. 1 Des: buffer — integrasi HSP resmi JIKA allowlist didapat; kalau tidak, finalisasi.
2. **2 Des: siap submit** (deadline 3 Des 11:00 WIB).

## Fase 29 Nov — Dashboard on-chain + docs/HSP-PROTOCOL.md: SELESAI (29 Nov 2026, ~09:00 WIB)

### ✅ Selesai (terverifikasi, HSK testnet chain 133, RPC https://testnet.hsk.xyz)
- **Dashboard statis** (`dashboard/index.html` + `app.js` + `style.css`, tanpa build
  step / tanpa backend): baca data NYATA on-chain langsung dari browser via
  JSON-RPC mentah (tanpa library). Tabel riwayat settlement (mandateHash, payer,
  payee, token, amount, block, tx + link explorer), status receipt on-chain per
  settlement (`receipts(mandateHash)`), saldo tUSDC buyer + 3 seller, dailySpent
  buyer (hari ini + hari demo 26 Nov), policy buyer (cap/tx 0,50, cap/hari 5,00),
  panel kejujuran (mock tUSDC, Gateway implementasi sendiri).
- **CORS RPC: JALAN.** `POST https://testnet.hsk.xyz` dengan header `Origin`
  menjawab `access-control-allow-origin: *` → browser bisa query RPC langsung.
  Kalau RPC tidak terjangkau, dashboard fallback ke snapshot berlabel jelas
  (`dashboard/data.json`) dan TIDAK pernah menampilkan data karangan sebagai live.
- **Snapshot fetcher** (`dashboard/fetch-data.mjs`, read-only, tidak sentuh MCP /
  keys / kontrak): query RPC lalu tulis `dashboard/data.json`. Dijalankan 29 Nov
  ~09:00 WIB, latest block 36365534.
- **Temuan RPC — batas `eth_getLogs`:** rentang >5.000 blok DITOLAK
  (`"block range too large"`, -32602; rentang 110.929 blok → "query exceeds max
  block range 100000", 50.000 blok masih gagal, 5.000 OK). Dashboard + fetcher
  query dalam chunk 5.000 blok. Didokumentasikan di HSP-PROTOCOL.md §5.
- **Explorer:** `explorer.hsk.xyz/tx/<hash>` trả về 200 untuk tx testnet
  (dipakai dashboard); `testnet-explorer.hskchain.net` juga 200;
  `testnet-explorer.hsk.xyz` tidak terjangkau (000).
- **docs/HSP-PROTOCOL.md** (bahasa Inggris, untuk juri): HSP menurut deskripsi
  publik HashKey + beda Merchant HSP vs HashFans HSP; model protokol
  terms → Mandate (EIP-712) → signature → Gateway verify & execute →
  SettlementReceipt, tiap field Mandate + domain EIP-712 + policyHash + nonce +
  expiry + daily cap + recurring (merujuk HSPGateway.sol + agent/lib.mjs);
  tabel eksplisit "our implementation vs official HSP"; "What we could not
  verify" (9 item); cara juri verifikasi sendiri (curl eth_getLogs / eth_call
  receipts / balanceOf / dailySpent + explorer). Contoh curl di §6 diuji
  langsung dan jalan (chunk pertama: 11 log; receipts DataFeed: amount 100000 =
  0,10, block 36254605, exec 0). Koreksi penting yang ditulis jujur di doc:
  kontrak TIDAK punya event `MandateRejected` (tx revert tidak bisa emit event;
  penolakan lewat `verifyMandate` + custom-error revert) — draf desain awal
  sempat menyebutnya.
- **MCP resmi TIDAK dipanggil. TIDAK ada deploy mainnet, TIDAK ada uang
  dibelanjakan, TIDAK ada tx baru (dashboard + doc 100% read-only; demo.mjs
  TIDAK dijalankan — dailySpent buyer tidak bertambah).** Tidak ada akun
  DoraHacks dibuat, tidak ada submit.

### 📊 Verifikasi wajib (angka sebelum/sesudah, 29 Nov ~09:00 WIB)
| Cek | RPC langsung | Dashboard / snapshot | Hasil |
|---|---|---|---|
| (a) Jumlah `SettlementReceipt` (block 36254519 → latest 36365475) | **11** event (`eth_getLogs`, chunk 5.000) | **11** (`data.json` + tabel dashboard) | ✅ SAMA |
| (b) Saldo buyer tUSDC (`balanceOf`) | **9,3** | **9,3** | ✅ SAMA |
| (c) Tx demo di dashboard cocok `demo-report.json` | `0x5786…3326a` ada di log, block **36254605** | sama, receipt on-chain amount 0,10, exec 0 | ✅ COCOK |
| Bonus | `RecurringExecuted` events **4**; dailySpent hari demo 26 Nov (day 20783) **1,50**, hari ini (day 20786) **0,00**; saldo seller datafeed 0,7 / newsagent 0,3 / analyst 0,5 — sama persis dengan saldo akhir `demo-report.json` | | ✅ |
- Verifikasi logika mentah `app.js` (selector + decode tanpa ethers) diulang
  independen via Node: 11 event, buyer 9,3, demo tx + receipt cocok — semua ✅.
- Server statis diuji: `python3 -m http.server` di `dashboard/` → index.html,
  app.js, style.css, data.json semua HTTP 200; `node --check app.js` OK.

### ⏭️ Berikutnya
1. 30 Nov: poles (README, video demo ≤3 mnt, uji ulang penuh testnet).
2. 1 Des: buffer — integrasi HSP resmi JIKA allowlist didapat; kalau tidak, finalisasi.
3. **2 Des: siap submit** (deadline 3 Des 11:00 WIB).

## Fase 3 — Deploy testnet + demo end-to-end: SELESAI (26 Nov 2026, ~19:35 WIB)

### ✅ Selesai (terverifikasi, HSK testnet chain 133, RPC https://testnet.hsk.xyz)
- **Faucet CAIR 26 Nov 19:18 WIB** (browser task): 5 dompet agent masing-masing
  **0,1 tHSK** (bukan 1 tHSK seperti briefing awal — tetap cukup: deploy 2 kontrak
  ~0,002 tHSK, 1 tx biasa ~0,00002 tHSK; sisa deployer 0,0978 tHSK setelah semua
  run testnet). Saldo diverifikasi via RPC sebelum deploy (semua 0,1, bukan 0).
- **Deploy testnet OK:** `node scripts/deploy.mjs testnet` — tUSDC
  `0xA72eFFA36714dE6BbcDd35fF0464e0d0DB7CEAAF` (deploy tx
  `0xd50056994d185dc94cae254935df978199f7a245c20d115832c0b65e629068ad`),
  HSPGateway `0x5CdB3ba0Cea97379B3A0de33DD136907b60e4f4E` (deploy tx
  `0x2e6908941103b4b55e6f12ddee32703f8952acdb07b77412b12bd433db829544`).
  Alamat + deploy tx tercatat di `deployments/testnet.json` + `agent/config.json`.
- **1 settle manual di testnet OK** (`scripts/settle-manual-testnet.mjs`, baru):
  mint 1 tUSDC → approve → mandate 0,10 ke seller-data → `verifyMandate` true →
  settle tx `0xe0d26250819ae99a1ce6c2d7251499e7b6ec382fc516715de92a764b821d2c23`
  (block 36.254.519), receipt terverifikasi on-chain (payer/payee/token/amount
  cocok). Tercatat di `deployments/testnet.json` → `manualSettle`.
- **Demo end-to-end di testnet: 15/15 PASS — DUA KALI** (run 1 ~19:30 WIB,
  run 2 ~19:35 WIB, laporan terakhir di `demo/demo-report.json`):
  3 pembelian settled + delivered (0,10/0,15/0,25; tx run 2:
  datafeed `0x57867ace9878d315ec20d5d85fbc2497b2696eb6e1b37c851e9e0ca08d23326a`
  block 36.254.605, newsagent `0x8f450a07d5bde59c91a545591c9b57baae4afd6bd1e4b3c6007d980d0e23337b`
  block 36.254.609, analyst `0x3aea6c18b7cbf92ae15bdad65deb10c6824e3b5b6caad88fcc60bd73806bdc4e`
  block 36.254.613); penolakan cap harian + mandate kedaluwarsa (verify +
  revert); recurring 2x (tx `0x8f72e17becdc821d5b3b2cf057229a5cab603eb31bb65b027b5a7cdb4d90bc4a`,
  `0x8c5525cc782d35e339393839793615bc323a088dd12bdaf96ddaffbb88218f79`); brief
  3 seksi dengan data LIVE (BTC $60.592 +3,56%, ETH $1.700,28 +3,58%; 3 headline
  CoinDesk). Semua tx adalah tx testnet nyata, bukan simulasi.
- **Dukungan `--network testnet` / `MANDATEPAY_NETWORK` di `agent/demo.mjs`:**
  mode testnet memakai kontrak yang sudah di-deploy (tidak deploy ulang),
  tidak mendanai gas kalau dompet sudah pegang tHSK faucet (top-up hanya kalau
  saldo < 0,01), mint tUSDC top-up ke 10 (idempotent), cek allowance sebelum
  approve. Mode localhost tidak berubah.
- **Checks diubah jadi delta-based** (dailySpent + saldo diukur sebelum vs
  sesudah demo) supaya settle manual / run sebelumnya di gateway yang sama
  tidak mematahkan demo. **Nonce base dari epoch seconds** (one-off +
  recurring) supaya re-run testnet tidak reuse nonce. Interval recurring
  testnet 15 dtk (vs 11 dtk localhost — block testnet ~2 dtk).
- **Regresi localhost TETAP HIJAU setelah refactor:** `node scripts/test-phase2.mjs`
  12/12 PASS + demo localhost 15/15 (Hardhat node sementara, 26 Nov ~19:33 WIB).
  Workspace dikembalikan ke state testnet sesudahnya (config + demo-report
  testnet; run testnet ke-2 di atas).
- **MCP resmi TIDAK dipanggil** (belum ada allowlist). Tidak ada deploy mainnet,
  tidak ada uang dibelanjakan, tidak ada akun DoraHacks dibuat.
- **Batas praktis:** tiap run demo menambah 0,70 ke dailySpent buyer (cap 5,00)
  → ~6 run/hari per deployment sebelum pembelian demo mentok cap; redeploy
  untuk slate bersih.

## Fase 2 — Buyer + 3 seller + demo end-to-end: SELESAI (lokal, 26 Nov 19:30 WIB)

### ✅ Selesai (terverifikasi, Hardhat node lokal chain 31337)
- **File baru:**
  - `agent/lib.mjs` — EIP-712 domain/types, hash mandate (abi.encode, mirror kontrak),
    deploy helper, `policyHashOf` (mandate mengikat hash policy), `chainNow()`
    (jam chain, bukan jam dinding — lihat temuan di bawah), `serializeMandate`,
    `expectRevert`/`errorHas`.
  - `agent/buyer.mjs` — class Buyer ("Raka"): policy engine (cap/tx 0,50, cap/hari
    5,00, allowlist token+seller, TTL terms), `buy()` (402 → policy → sign →
    `verifyMandate` → `settle` → `/claim`), recurring mandate
    (`buildRecurringMandate`/`executeRecurring` via `settleRecurring`).
  - `agent/sellers.mjs` — 3 seller HTTP (stdlib `http`, port 8101/8102/8103):
    DataFeed 0,10 / NewsAgent 0,15 / AnalystAgent 0,25 tUSDC. `GET /service` →
    HTTP 402 terms (x402-style, `accepts[0]`); `POST /claim` → verifikasi
    receipt on-chain (`gateway.receipts(hash)` + payee/payer/token/amount) →
    kirim payload. Data LIVE: harga CoinGecko, headline RSS CoinDesk
    (fallback Cointelegraph), analisis template dari harga live — semua
    berlabel sumber; kalau feed mati, fallback demo berlabel jelas.
  - `agent/demo.mjs` — skenario lengkap + laporan `demo/demo-report.json`
    (tx hash, receipt, saldo, brief). Deploy fresh tiap run → tulis
    `deployments/localhost.json` + `agent/config.json` + `agent/policy.json`.
  - `agent/policy.json`, `agent/config.json` — ditulis demo per deploy.
  - `scripts/test-phase2.mjs` — jalankan demo sebagai subprocess + 12 asersi
    atas `demo/demo-report.json`.
  - `README.md` — cara jalanin, arsitektur, hasil, catatan kejujuran.
  - `package.json` scripts: `demo`, `test`, `test:local`, `test:phase2`.
- **Hasil demo (26 Nov 19:30 WIB, data live): 15/15 PASS**
  3 pembelian settled + delivered (0,10/0,15/0,25; tx block 90/91/92 di run
  pertama), dailySpent 0,50; penolakan cap harian — `verifyMandate` =
  "daily cap exceeded" + `settle` revert `DailyCapExceeded` (mandat 4,60
  dengan policy buyer sengaja di-bypass, bukti enforcement on-chain);
  mandate kedaluwarsa — `verifyMandate` = "expired" + revert `Expired`;
  recurring DataFeed 0,10 dieksekusi 2x (interval 10 dtk); brief 3 seksi
  (BTC $60.733 +3,83%, ETH $1.703,70 +3,96%; 3 headline CoinDesk; analisis
  template); saldo akhir eksak — buyer 9,30, datafeed 0,30, newsagent 0,15,
  analyst 0,25.
- **Tes otomatis Fase 2: 12/12 PASS** (`node scripts/test-phase2.mjs`,
  menjalankan ulang demo + asersi laporan). **Tes Fase 1 tetap 17/17 PASS.**
- **Temuan/bug yang diperbaiki saat Fase 2:**
  1. Jam block Hardhat node **410 detik di depan jam dinding VM** (tiap blok
     ≥ prev+1 dtk; drift menumpuk). Mandat `validBefore = wallNow+300` jadi
     kedaluwarsa di mata kontrak. Perbaikan: semua validity dihitung dari
     `chainNow()` (latest block timestamp) — `lib.mjs:chainNow`, dipakai
     `buildMandate`/`buildRecurringMandate` + perhitungan `day` demo.
     Pelajaran: JANGAN pernah pakai `Date.now()` untuk validity on-chain.
  2. `JSON.stringify` gagal serialisasi BigInt di claim POST → helper
     `serializeMandate` (semua field BigInt → string desimal).
- **MCP resmi TIDAK dipanggil** (belum ada allowlist) — sesuai instruksi.
  Tidak ada deploy mainnet, tidak ada uang dibelanjakan, tidak ada akun
  DoraHacks dibuat.

## Fase 1 — RPC + faucet + deploy pertama: SEBAGIAN SELESAI (blocked: faucet)

### ✅ Selesai (terverifikasi)
- **Public RPC testnet: https://testnet.hsk.xyz — JALAN.** `eth_chainId` = 0x85 (133),
  block 36.253.933 (26 Nov 19:01 WIB), gas price 1,001 gwei. Risiko R1 SELESAI.
  Thirdweb RPC (133.rpc.thirdweb.com) menjawab chainId tapi `eth_blockNumber` error — tidak dipakai.
- **Toolchain:** Node v24.22.1, ethers 6.17.0, solc 0.8.39, hardhat (local node, `npx hardhat node --port 8545`).
- **5 wallet agent** dibuat (fresh, testnet-only), private key mode 600 di `keys/`:
  - deployer 0xFD365F4E62A4A6C697204081F30A3117777f8719
  - buyer 0xa2078Ef79360d5C0A9Ba72159aC2118B0825B14D
  - seller-data 0x107d7b77Df109E960F7e406c904E25530A6b2F1d
  - seller-news 0x132fBc8DdC69aDDCE2C6C818a4e4F266afb2d9B0
  - seller-analyst 0x36e590385deD94E77765007E4ebdcFE991569B76
  - Semua saldo 0 tHSK (26 Nov 19:01 WIB) — menunggu faucet.
- **USDC testnet ASLI terverifikasi on-chain** via RPC (bukan dari ingatan):
  0x8FE3cB719Ee4410E236Cd6b72ab1fCDC06eF53c6 = "USD Coin", 6 desimal,
  totalSupply 4.012.010,011; DOMAIN_SEPARATOR + nonces() EIP-3009 berfungsi.
  USDT 0x372325443233fEbaC1F6998aC750276468c83CC6 = "HP2 Tether USD", 6 desimal,
  totalSupply 10.000.010.000. **TAPI: tidak ada cara memperoleh USDC testnet**
  (tidak ada faucet publik; totalSupply 4M dipegang entah siapa) — mock tUSDC tetap fallback.
- **Kontrak ditulis + compile bersih** (solc 0.8.39, optimizer on):
  - `contracts/HSPGateway.sol` — 6.608 byte. settle (EIP-712 verify + nonce + expiry +
    daily cap on-chain + transferFrom + receipt + SettlementReceipt), verifyMandate (view,
    alasan penolakan), settleRecurring (counter eksekusi, interval, max). Revert pakai
    custom error (InvalidSignature/NonceUsed/NotYetValid/Expired/DailyCapExceeded/
    TransferFailed/MaxExecutionsReached/IntervalNotElapsed) — TIDAK ada event
    MandateRejected (tx yang revert tidak bisa emit event; alasan penolakan disajikan
    via verifyMandate + revert error; dicatat di docs/HSP-PROTOCOL.md nanti).
  - `contracts/tUSDC.sol` — 3.559 byte. ERC-20 6 desimal + mint terbuka (testnet only)
    + transferWithAuthorization EIP-3009.
  - `scripts/compile.mjs`, `scripts/deploy.mjs` (testnet + localhost), `artifacts/` jadi.
- **Tes lokal 17/17 PASS** (`scripts/test-local.mjs` vs Hardhat node, chain 31337):
  settle happy path, receipt tersimpan on-chain, dailySpent, replay → NonceUsed,
  expired → Expired, cap harian → DailyCapExceeded, recurring 3x eksekusi +
  IntervalNotElapsed + MaxExecutionsReached, EIP-3009 transferWithAuthorization.
  (2x perbaikan test script di tengah jalan: kunci Hardhat default yang saya ingat
  salah alamat — diganti ke `provider.getSigner(0)` + funding; hash mandate harus
  abi.encode bukan packed; matcher revert harus cari selector di error terserialisasi.
  Kontrak tidak diubah karena tes — hanya test script.)
- **MCP resmi TIDAK dipanggil** (belum ada allowlist) — sesuai instruksi.

### ⚠️ Temuan penting — IP egress BERUBAH
- Egress IPv4 VM saat ini (26 Nov ~19:05 WIB): **104.29.194.187** (IPv6 2a04:4e41:20:4881::4fd6:4881).
  Parent mencatat 104.29.200.165 sebelumnya — **IP egress berputar** (rentang 104.29.x.x,
  kemungkinan NAT bersama). Allowlist HSP harus diverifikasi ulang saat akan submit,
  atau minta allowlist rentang. Jangan andalkan satu IP statis.

### ✅ Faucet — SELESAI
- **Faucet tHSK (gas): CAIR 26 Nov 19:18 WIB** (browser task) — 5 alamat
  masing-masing 0,1 tHSK. Lihat Fase 3 di atas.

### ⏳ MASIH BLOCKED — butuh parent (browser task / tanya komunitas)
1. **USDC testnet:** tidak ada faucet publik. Butuh tanya HSK Telegram Support Group /
   HashFans / organizer: cara memperoleh USDC testnet HSK (atau alamat holder yang
   bisa diminta). Sampai ada jawaban, demo pakai mock tUSDC (kontrak token-agnostic).
2. **Allowlist IP HSP MCP:** channel pengajuan IP (Telegram HSK / HashFans / halaman
   hackathon) belum diketahui — parent yang cari + ajukan (dengan IP terbaru di atas).

### ⏭️ Berikutnya
1. Fase 29 Nov: dashboard baca on-chain + `docs/HSP-PROTOCOL.md`.
2. 30 Nov: poles (README, video demo ≤3 mnt, uji ulang penuh testnet).
3. 1 Des: buffer — integrasi HSP resmi JIKA allowlist didapat; kalau tidak, finalisasi.
4. **2 Des: siap submit** (deadline 3 Des 11:00 WIB).

### Perintah berguna
- Local node: `cd ~/workspace/dorahacks/hsk-seoul && npx hardhat node --port 8545`
- Tes lokal: `node scripts/test-local.mjs` (butuh node jalan)
- Compile: `node scripts/compile.mjs` · Deploy testnet: `node scripts/deploy.mjs testnet`
- Settle manual testnet: `node scripts/settle-manual-testnet.mjs`
- Demo testnet: `node agent/demo.mjs --network testnet` (atau `MANDATEPAY_NETWORK=testnet`)
- Demo lokal: `node agent/demo.mjs` (butuh Hardhat node jalan)
- Cek saldo: `node --input-type=module -e "..."` (lihat riwayat; pakai ethers + RPC testnet.hsk.xyz)
