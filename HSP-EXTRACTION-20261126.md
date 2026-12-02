# HSP Extraction — Live Browser (26 Nov 2026 19:02 WIB)

Diekstrak via live browser (cloud Env 1) dari 4 halaman: DoraHacks HSP guide,
hashkey-merchant.github.io, hashfans.io, docs.hskchain.net. Semua dibaca penuh,
tidak ada yang gagal load. TIDAK ada alamat/URL yang dikarang.

## Temuan kunci

### 1. Public RPC HSK testnet — KETEMU (risiko #1 selesai)
- **https://testnet.hsk.xyz**, chain 133, token HSK. Disepakati HashFans docs
  DAN docs.hskchain.net. Mainnet: https://mainnet.hsk.xyz, chain 177.
- Explorer testnet: ada dua host berbeda di dua sumber
  (testnet-explorer.hsk.xyz vs testnet-explorer.hskchain.net) — keduanya dikutip
  apa adanya; verifikasi saat dipakai.

### 2. Faucet HSK testnet (gas)
- **https://faucet.hsk.xyz/** (official). Hanya HSK, BUKAN USDC.
- Alternatif: bridge Sepolia ETH → WETH → testnet-bridge.hashkeychain.net.

### 3. Token USDC/USDT HSK testnet — ALAMAT RESMI KETEMU
- USDC (chain 133): **0x8FE3cB719Ee4410E236Cd6b72ab1fCDC06eF53c6**, 6 desimal, EIP-3009.
- USDT (chain 133): 0x372325443233fEbaC1F6998aC750276468c83CC6, 6 desimal, Permit2.
- Mainnet USDC: 0x054ed45810DbBAb8B27668922D110669c9D88D0a.
- **Faucet USDC testnet HSK: TIDAK ADA yang dipublikasikan.** Faucet USDC yang
  dipublikasikan adalah Circle Sepolia (0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238)
  — jaringan berbeda, tidak bisa dipakai di HSK testnet. Cara memperoleh USDC
  testnet HSK masih terbuka (tanya HSK Telegram Support Group / HashFans).

### 4. HSP QA MCP (Merchant HSP — ini HSP yang dipakai track ini)
- MCP URL: **https://mcp-qa.hashkeymerchant.com/** (Streamable HTTP).
  Health: GET /health → {"status":"ok"}.
  Config key: `hsp-agentic-payment`.
- 8 tools (wajib ada, terutama finalize_payment): get_chain_config,
  create_order, get_order, prepare_payment, finalize_payment, estimate_fee,
  submit_payment, query_payment.
- **PRASYARAT AKSES — IP ALLOWLIST:** App Key/Secret dikelola HSP, peserta
  TIDAK perlu menyediakannya. Sebagai gantinya: tim HARUS memberikan alamat IP
  egress publik environment yang akan konek ke HSP QA; HSP Operations akan
  menambahkannya ke allowlist QA. Tunggu konfirmasi allowlisting sebelum
  konek. Kalau belum dikonfirmasi, JANGAN retry endpoint yang diblokir
  berulang-ulang. IP egress VM ini (26 Nov 2026): IPv4 **104.29.200.165**,
  IPv6 2a04:4e41:0:d99::c36d:8d99. (VM bisa diganti runtime — verifikasi ulang
  IP saat akan submit allowlist.)
- Alur resmi: create_order (merchant_name, pay_to, cart_mandate; amount
  currency USD; x402Version 2; method https://www.x402.org/) → prepare_payment
  (flow_id, payer, protocol eip3009/permit2) → wallet tanda tangan EIP-712
  (TransferWithAuthorization / PermitTransferFrom) → finalize_payment
  (signature + payment_payload + payment_mandate_contents + cart_hash →
  payment_mandate_json) → submit_payment (Gateway broadcast; payer tanda
  tangan otorisasi, bukan transaksi gas sendiri) → query_payment tiap 15 detik
  (payment-submitted → verified → processing → included → safe → finalized;
  failed → lihat status_reason; timeout recoverable). Quote berlaku 5 menit.
- REST QA base: https://merchant-qa.hashkeymerchant.com (/api/v1, HMAC).
  Onboarding merchant (bukan jalur hackathon): keypair ES256K + registrasi +
  app_key/app_secret via console (URL console tidak dipublikasikan).

### 5. HSP Gateway contract address testnet — TIDAK DIPUBLIKASIKAN
- Tidak ada di keempat sumber. get_chain_config-lah yang mengembalikan
  contract_address live — JANGAN ambil dari memori, JANGAN pakai alamat token
  di atas sebagai alamat gateway. (Perlu allowlisting dulu untuk memanggilnya.)

### 6. HashFans HSP = HSP YANG BERBEDA (Settlement Protocol)
- "HSP (HashKey Settlement Protocol) is a verifiable settlement layer":
  Intent (mandate EIP-712) → Settlement (wallet payer broadcast sendiri,
  zero-custody) → Verification (verifier cek receipt vs mandate + trust policy;
  ACCEPT iff requiredCapabilities ⊆ satisfiedCapabilities).
- Sandbox-nya BELUM live: semua nilai placeholder (<COORDINATOR_URL>,
  <API_KEY>, <CHAIN>, <FAUCET_URL>, <REPO_URL>, <FACILITATOR_URL>) "shared
  once the sandbox has been deployed, typically a few days later".
- JANGAN campur dengan Merchant HSP di atas. Track HSK Seoul memakai Merchant
  HSP (panduan DoraHacks). HashFans HSP hanya relevan kalau organizer
  membagikan nilai sandbox-nya nanti.

## Implikasi untuk MandatePay (DESIGN.md)
- Rail resmi (MCP QA) ADA tapi butuh allowlist IP dulu — cari channel untuk
  submit IP (grup Telegram HSK Chain Support Group / HashFans / halaman
  hackathon). Sampai allowlisting dikonfirmasi, JANGAN panggil MCP berulang.
- Token: pakai kontrak USDC testnet ASLI 0x8FE3… (bukan mock) SEJAUH BISA —
  tapi perolehannya belum terpecahkan (tanpa faucet). Mock tUSDC tetap fallback.
- Gateway self-implemented tetap jalur yang jujur & bisa dikerjakan tanpa
  allowlist; desain sudah memisahkan rail dari logika agen.
