# MandatePay — A2A Settlement Agent on HSK Chain
## DESIGN.md — HSK Chain Horizon · Seoul, Track 2: Agent Payments & A2A Settlement
### Status: DESAIN — menunggu konfirmasi parent sebelum build (26 Nov 2026, ~19:00 WIB)

---

## 1. Fakta terverifikasi (26 Nov 2026)

### 1.1 Event (halaman detail DoraHacks, dibaca langsung)
- Event: HSK Chain Horizon Hackathon · Seoul. Timeline 20 Nov–5 Des 2026.
- **Deadline registrasi + submit: 3 Des 2026 13:00 KST = 11:00 WIB.** Demo Day 5 Des (Seoul), pengumuman pemenang 6 Des, hadiah ≤14 hari kerja.
- Total pool 12.000 USDT, 6.000 USDT/track. **Track 2: 1st $3.000 / 2nd $2.000 / 3rd $1.000 USDT.**
- Track 2 (verbatim): *"Use HSP's API for agent-to-agent payments. The Payment Agent takes the receiving agent's payment terms and creates a Payment Mandate. After completing the wallet signature, it uses HSP's existing Gateway to verify and execute the on-chain payment."*
- **Pemenang WAJIB deploy di HSK Chain mainnet untuk klaim hadiah.** (Build + test kita tetap 100% testnet — mainnet hanya pasca-menang, butuh persetujuan Bayu.)
- *"Use HSP for the payment track. The HSP user manual is in the top menu at HashFans."*
- *"Using the officially recommended products and frameworks earns bonus points."*
- Tim yang lolos demo WAJIB deploy smart contract ke HSK Chain Mainnet (untuk demo).
- Peserta luar Korea boleh presentasi online; yang hadir langsung di Seoul diprioritaskan untuk slot demo.
- **Kriteria juri TIDAK dipublikasikan di halaman event** — hanya *"Judges will review projects for a fair, comprehensive evaluation."* (Mumbai edition: 5 juri — 3 ecosystem + 2 HSK Chain.)
- Syarat submit di halaman event TIDAK merinci field form (repo? video?). Standar DoraHacks: nama proyek, deskripsi, repo GitHub publik, demo URL, video demo, info tim — **belum terverifikasi untuk event ini**; parent perlu cek form submit saat registrasi.

### 1.2 HSP — apa itu sebenarnya (terverifikasi dari siaran pers resmi HashKey, Nov 2026)
- HSP = HashKey Settlement Platform / Protocol: solusi pembayaran on-chain untuk **AI agent + perangkat fisik**, **kompatibel x402**. Inti: **Mandate** (otorisasi pembayaran agent) → hash on-chain diubah jadi **kredensial finansial yang bisa diaudit**. Mendukung HTTP embedding, multi-chain. Ada "Master Account" untuk agregasi dana enterprise.
- Mitra nyata: ONERWAY (Sep 2026), Pandabot Café (12 Nov 2026, bayar stablecoin/HSK via wallet EVM).
- **Yang TIDAK berhasil diverifikasi (jujur):**
  - Link "HSP API documentation" di halaman DoraHacks tidak bisa dibaca sebagai teks (URL tidak terekspos); halaman DoraHacks JS-rendered.
  - "HSP Agentic Payment — Setup and Execution Guide" (dorahacks.io/hackathon/hskchainindia/agentic-payment-guide) — **browser.open 405**. Isinya tidak bisa dibaca dari sini.
  - HashFans = **hashfans.io** (komunitas developer HashKey) — situs JS-rendered, menu "HSP user manual" tidak bisa dibaca dari sini.
  - Docs API HSP = **hashkey-merchant.github.io** ("HashKey Merchant — API Documentation") — SPA JS-rendered, tidak bisa dibaca dari sini. PDF "Integration Reference" yang ditemukan via pencarian adalah API gateway kartu merchant (3-D Secure, OCT, /orders, authorize/rebill/refund, autentikasi sertifikat klien) — **TIDAK mengandung kata "HSP", "mandate", atau "x402" sama sekali** (dicek via find). Itu API merchant permissioned (butuh onboarding + API key), bukan API self-serve untuk peserta hackathon.
  - **Tidak ditemukan**: base URL publik API HSP, alamat kontrak Gateway HSP di testnet/mainnet, faucet USDC testnet HSK.
  - Preseden: AgentSettle (Ultravioleta DAO, proyek track yang sama di edisi Mumbai, video 24 hari lalu) — x402 + EIP-3009 USDC + facilitator + kontrak receipt di HSK mainnet (chain 177, `0xb8…`). Pernyataan mereka: *"HSP Agentic Payment integration is built and tested. Its first QA payment is pending HashKey testnet USDC."* → **bahkan implementor referensi belum bisa menyelesaikan satu pembayaran HSP testnet pun karena tidak ada USDC testnet.** Ini risiko sistemik, bukan kegagalan kita.
  - SDK x402 publik `uvd-x402-sdk` (Ultravioleta DAO, PyPI) mendukung HashKey mainnet/testnet lewat facilitator mereka — rail x402 nyata yang bisa dipakai.

### 1.3 HSK Chain — jaringan (terverifikasi)
- Mainnet: chain ID **177** (0xb1), OP-Stack L2 (Superchain), token gas HSK, explorer **explorer.hsk.xyz**. Aktivitas sangat rendah: TVL DeFi $1.205, 38 alamat aktif/24 jam, fee $21/24 jam (DefiLlama, 26 Nov 2026).
- Testnet: chain ID **133** (0x85), token gas tHSK. Faucet tHSK: thirdweb universal EVM faucet (0,01 tHSK per klaim). Docs resmi: docs.hskchain.net.
- **Public RPC testnet TIDAK ditemukan lewat pencarian** (dRPC: mainnet 177 saja, premium; Chainstack: dedicated node, butuh akun + 1–2 hari kerja; BlockReq: belum melayani HashKey). → Harus diuji empiris saat build (registry chainid.network, thirdweb RPC, kandidat public RPC — hanya yang menjawab `eth_blockNumber` yang dipakai; tidak ada URL yang dikarang di dokumen ini).
- HSK Chain punya Chainlink CCIP testnet (router, chain selector 4356164186791070119) — opsional, bukan inti.

---

## 2. Konsep yang dipilih: MandatePay

**Satu kalimat:** Agen pembeli yang membayar agen penjual lewat **Payment Mandate** (otorisasi bertanda tangan EIP-712 dengan batas belanja) yang **diverifikasi dan dieksekusi oleh Gateway on-chain**, lengkap dengan **receipt audit** untuk setiap pembayaran — plus **mandat berulang** (langganan antar-agen).

**Kenapa konsep ini (bukan sekadar x402 mentah):**
1. Ini yang diminta track secara harfiah: *payment terms → Payment Mandate → wallet signature → Gateway verify & execute*.
2. Ini inti inovasi HSP menurut HashKey sendiri (mandate + hash jadi kredensial audit) — bukan sekadar "bayar pakai USDC".
3. Beda dari AgentSettle (kompetitor yang sudah diketahui): mereka bayar per-task via x402 + receipt. Kita tambah **kebijakan belanja di dalam Mandate** (cap per-transaksi, cap harian, allowlist penerima/token, expiry) + **mandat berulang** (bayar langganan data harian tanpa tanda tangan ulang) + **orkestrasi multi-agen** (satu tugas beli dari 3 agen sekaligus, semua tercatat di satu ledger receipt).
4. Semua bisa didemo end-to-end di testnet TANPA tergantung pada API key/akses HSP yang tidak bisa kita peroleh — karena kita mengimplementasikan protokol HSP itu sendiri sebagai kontrak on-chain (HSP adalah "settlement protocol and technical framework" menurut HashKey).

**Skenario demo (nyata, bukan mock):**
- Buyer agent "Raka" (Payment Agent) punya tugas: *susun market brief pagi*. Ia butuh 3 layanan dari 3 seller agent independen:
  1. **DataFeed agent** — menjual snapshot harga HSK/USDC (0,10 tUSDC per call).
  2. **NewsAgent** — menjual ringkasan 3 berita kripto (0,15 tUSDC per call).
  3. **AnalystAgent** — menjual 1 paragraf analisis (0,25 tUSDC per call).
- Alur per pembelian (semua langkah nyata):
  1. Buyer minta layanan → seller jawab **HTTP 402** (x402) berisi payment terms (harga, token, penerima, expiry, id tugas).
  2. Buyer cek terms terhadap **kebijakan** (cap 0,50/tx, 5,00/hari, hanya token allowlist, hanya seller allowlist) — tolak kalau melanggar.
  3. Buyer buat **Payment Mandate** (EIP-712): {payer, payee, token, amount, nonce, validBefore, validAfter, taskId, policyHash} → tanda tangan dengan wallet buyer.
  4. Buyer kirim mandate ke **HSPGateway** (kontrak on-chain, HSK testnet) → Gateway verifikasi signature + nonce belum dipakai + masih dalam masa berlaku + dalam cap → eksekusi `transferFrom` → emit `SettlementReceipt` (mandateHash, txHash, jumlah, para pihak, waktu).
  5. Seller verifikasi receipt on-chain → kirim hasil layanan → buyer terima + tampilkan di dashboard.
- **Mandat berulang (langganan):** buyer juga membuat satu Recurring Mandate ke DataFeed (0,10/hari, maks 7 kali, expiry 7 hari). Scheduler mengeksekusi 2–3 kali selama demo; setiap eksekusi = 1 tx + 1 receipt. Ini menunjukkan "repeating payment" ala HSP/merchant API.
- **Kegagalan yang didemokan (penting buat juri):** satu pembelian DITOLAK gateway karena melebihi cap harian (bukti policy ditegakkan on-chain, bukan janji di UI), dan satu mandate kedaluwarsa ditolak. Demo negatif = bukti keamanan.

---

## 3. Arsitektur

```
                 ┌─────────────────────┐
                 │  Dashboard (web)    │  ← lihat mandates, receipts, saldo, policy
                 │  static HTML + JS   │     (baca on-chain via RPC; tanpa backend)
                 └────────┬────────────┘
                          │ HTTP
   ┌──────────────────────┼───────────────────────────────────┐
   │ Buyer agent (Node.js)│  Seller agents (Node.js, x3)     │
   │ - policy engine      │  - serve HTTP 402 terms          │
   │ - mandate signer     │  - verify receipt → deliver      │
   │ - scheduler (recurring)                               │
   └──────┬───────────────┴──────────────┬────────────────────┘
          │ JSON-RPC (HSK testnet 133)   │
   ┌──────┴──────────────────────────────────────────────────┐
   │ HSK Chain testnet (chain 133)                           │
   │  • HSPGateway.sol   — verify mandate + execute + receipt│
   │  • tUSDC.sol        — mock stablecoin (ERC-20 + EIP-3009)│
   │  • ReceiptLedger    — (bagian dari Gateway: event + map)│
   └─────────────────────────────────────────────────────────┘
```

### 3.1 Kontrak (Solidity, `contracts/`)
| Kontrak | Isi |
|---|---|
| `HSPGateway.sol` | `settle(Mandate, signature)`: verifikasi EIP-712 (domain HSPGateway, chain 133), cek nonce, expiry, cap harian per payer (disimpan on-chain), eksekusi `transferFrom` token → payee, simpan receipt `{mandateHash, payer, payee, token, amount, txHash, timestamp}`, emit `SettlementReceipt` + `MandateRejected` (alasan). `settleRecurring` untuk mandat berulang (counter eksekusi, maks kali). Fungsi `verifyMandate` (view) untuk seller cek sebelum kirim layanan. |
| `tUSDC.sol` | ERC-20 mock "Test USDC" 6 desimal + `transferWithAuthorization` (EIP-3009) + `mint` faucet bebas (hanya testnet). **Dilabeli jelas sebagai test token**; kontrak gateway token-agnostic — ganti ke USDC asli = 1 baris config. |
| `MandateLib.sol` (atau di dalam Gateway) | Struct Mandate + EIP-712 typehash + hashing. |

### 3.2 Agen + backend (Node.js 24, ethers v6, `agent/`)
| Modul | Isi |
|---|---|
| `buyer.mjs` | Policy engine (cap/tx, cap/hari, allowlist token+seller, expiry), pembuat + penanda tangan Mandate (EIP-712 via ethers), pengirim ke Gateway, scheduler mandat berulang, pencatat receipt. |
| `sellers.mjs` | 3 seller HTTP (port berbeda): endpoint layanan → 402 terms; endpoint klaim → verifikasi receipt on-chain → kirim hasil (data nyata: harga dari API publik CoinGecko — tanpa API key; berita dari RSS publik; analisis = template + data harga — jujur dilabeli sebagai layanan demo). |
| `demo.mjs` | Skrip demo end-to-end (CLI): jalankan skenario lengkap, cetak setiap tx hash + link explorer, termasuk 1 penolakan cap + 1 mandate kedaluwarsa. |
| `server.mjs` | Server statis dashboard + API baca (saldo, mandates, receipts via RPC). |

### 3.3 Dashboard (`dashboard/`)
- Halaman statis (HTML/CSS/JS, tanpa build step): kartu saldo buyer/seller, tabel mandates (status: pending/settled/rejected/expired), tabel receipts (link explorer.hsk.xyz testnet), panel policy, tombol "Run demo task".
- Semua data dibaca langsung dari chain (RPC) + event log Gateway — bukan data mock.

### 3.4 File proyek
```
~/workspace/dorahacks/hsk-seoul/
├── DESIGN.md            ← file ini
├── RESEARCH.md          ← catatan verifikasi (sumber + yang tidak terverifikasi)
├── README.md            ← cara jalanin, arsitektur, alamat kontrak, link demo
├── contracts/           ← HSPGateway.sol, tUSDC.sol (+ tes Foundry/Hardhat)
├── agent/               ← buyer.mjs, sellers.mjs, demo.mjs, server.mjs, policy.json
├── dashboard/           ← index.html, app.js, style.css
├── scripts/             ← deploy.mjs, fund.mjs, verify.mjs
├── docs/                ← HSP-PROTOCOL.md (penjelasan model HSP + kejujuran soal API resmi)
└── demo/                ← rekaman demo (video ≤3 mnt, kalau diwajibkan) + screenshot
```

### 3.5 Toolchain
- Node.js 24 (sudah ada di VM) + ethers v6 (npm). Solidity: `solc` via npm (`solc` package) atau Foundry (install via foundryup — butuh download; putuskan saat build, utamakan yang paling cepat jalan). Tes kontrak: node + ethers di local fork (Anvil kalau Foundry terpasang; kalau tidak, Hardhat network via npx).
- **Tidak ada biaya**: semua di testnet; tHSK dari faucet gratis; tUSDC di-mint sendiri.

---

## 4. Rencana eksekusi (target siap submit 2 Des 2026)

| Hari | Kerja | Bukti selesai |
|---|---|---|
| 27 Nov | RPC testnet + faucet tHSK + wallet agent; deploy tUSDC + Gateway ke testnet; 1 settle manual berhasil | tx hash di explorer |
| 28 Nov | Buyer + 3 seller + alur 402→mandate→settle→receipt jalan end-to-end (CLI) | `demo.mjs` lolos, semua tx tercatat |
| 29 Nov | Mandat berulang + penolakan (cap/expiry) + dashboard baca on-chain | dashboard tampilkan data chain nyata |
| 30 Nov | Poles: README, HSP-PROTOCOL.md, video demo (screen recording ≤3 mnt), uji ulang penuh | video + README lengkap |
| 1 Des | Buffer: integrasi HSP resmi JIKA parent berhasil dapatkan guide/kredensial; kalau tidak, finalisasi | — |
| 2 Des | **Siap submit**: repo rapi, demo jalan, semua bahan submit dicek | checklist submit lengkap |

## 5. Risiko terbesar (jujur)

| # | Risiko | Dampak | Mitigasi |
|---|---|---|---|
| R1 | **Public RPC HSK testnet belum ditemukan.** Tanpa RPC, tidak bisa deploy/uji di testnet sama sekali. | FATAL untuk klaim "real testnet" | Uji empiris saat build: registry chainid.network, thirdweb RPC, kandidat public RPC lain; fallback Chainstack free trial (butuh akun — parent); fallback terakhir: local fork (Anvil/Hardhat) untuk tes logika + deploy testnet belakangan begitu RPC didapat. |
| R2 | **Faucet tHSK hanya 0,01 per klaim** (thirdweb). Belum tahu cukup untuk berapa deploy + demo. | Sedang | Gas HSK murah; klaim berkali-kali / beberapa alamat; Chainstack faucet sebagai cadangan. |
| R3 | **Tidak ada USDC testnet asli** → pakai mock tUSDC. Juri bisa menilai "bukan pembayaran beneran". | Sedang | Kontrak token-agnostic (ganti USDC asli = 1 baris); dokumentasikan dengan jujur; minta USDC testnet via grup Telegram HSK / HashFans (parent). AgentSettle pun stuck di titik yang sama — ini masalah semua peserta, bukan cuma kita. |
| R4 | **Panduan resmi HSP tidak terbaca** (DoraHacks 405, docs SPA). Mungkin ada detail wajib yang kita lewatkan (alamat Gateway testnet, API key sandbox, format mandate resmi). | Sedang–Tinggi | Parent ekstrak via live browser SECEPATNYA; kalau terungkap Gateway testnet resmi / sandbox API, integrasikan sebagai rail utama dan jadikan kontrak kita fallback. Desain ini sudah memisahkan "rail" dari logika agen, jadi pergantian rail murah. |
| R5 | **AgentSettle sudah mengerjakan x402+HSP untuk track ini (Mumbai).** Juri Seoul mungkin sudah melihatnya. | Sedang | Diferensiasi nyata: mandate+kebijakan on-chain, mandat berulang, orkestrasi multi-agen, ledger receipt audit. Bukan kloningan x402. |
| R6 | Demo Day prioritaskan hadir di Seoul; kita remote. | Rendah (di luar kendali) | Online presentation diizinkan; video demo harus sangat jelas supaya tidak butuh kehadiran fisik. |
| R7 | Waktu: 5 hari kerja efektif. | Sedang | Scope dikunci seperti di atas; TIDAK tambah fitur di tengah jalan. |

## 6. Yang saya butuhkan dari parent (SEBELUM / PARALEL build)

1. **Konfirmasi desain ini** (atau revisi) — baru saya mulai build.
2. **Ekstrak panduan HSP via live browser** (saya tidak bisa): buka https://dorahacks.io/hackathon/hskchainindia/agentic-payment-guide dan https://hashkey-merchant.github.io/ dan https://hashfans.io/ (menu atas → HSP user manual). Tempel isinya / screenshot teksnya. Kalau ada alamat Gateway testnet / sandbox API / cara minta USDC testnet → kabari segera.
3. **Tanya di grup Telegram HSK Chain (Support Group) / HashFans**: (a) URL public RPC HSK testnet, (b) cara dapat USDC testnet / akses sandbox HSP, (c) apakah ada Gateway testnet resmi yang harus dipakai.
4. **Akun DoraHacks**: email Bayu sudah ada (thestormgain@gmail.com, 26 Nov 18:57 WIB). Akun belum dibuat — parent yang urus (butuh kode verifikasi email dari Bayu kalau ada). JANGAN buat akun sebelum desain dikonfirmasi? Tidak — akun bisa dibuat paralel; tapi submit HANYA setelah proyek siap (2 Des).
5. **Keputusan**: kalau R1 (RPC) ternyata buntu total setelah 27 Nov, apakah tetap lanjut dengan local-fork demo + deploy testnet menyusul, atau pivot? Saya rekomendasikan tetap lanjut — kontrak + agen + dashboard tetap bisa dinilai dari repo + video.

## 7. Kejujuran yang akan tertulis di README (agar juri tidak merasa ditipu)

- HSP adalah protokol; Gateway di proyek ini adalah **implementasi kontrak dari model HSP** (mandate → verify → execute → receipt), karena Gateway hosted resmi butuh onboarding merchant dan tidak self-serve. Ditulis eksplisit di `docs/HSP-PROTOCOL.md`.
- Token yang dipakai di testnet adalah **mock tUSDC** (tidak ada faucet USDC testnet HSK yang ditemukan); kontrak menerima ERC-20 apa pun.
- Semua tx demo adalah tx testnet nyata (hash + link explorer dicantumkan), bukan simulasi.
