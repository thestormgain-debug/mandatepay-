# HSK Seoul — Research notes (26 Nov 2026, ~19:00 WIB)
## Sumber yang dibaca langsung + yang TIDAK berhasil diverifikasi

### A. Terverifikasi (dibaca langsung)

| # | Fakta | Sumber |
|---|---|---|
| 1 | Deadline registrasi + submit: 3 Des 2026 13:00 KST = 11:00 WIB. Demo Day 5 Des, pengumuman 6 Des, hadiah ≤14 hari kerja. | dorahacks.io/hackathon/hskchainseoul/detail (crawl 26 Nov 06:06 UTC) |
| 2 | Pool 12.000 USDT, 6.000/track; Track 2: 1st $3.000 / 2nd $2.000 / 3rd $1.000. | sama |
| 3 | Track 2: payment terms → Payment Mandate → wallet signature → HSP Gateway verify & execute. "Use HSP for the payment track. The HSP user manual is in the top menu at HashFans." | sama |
| 4 | Pemenang wajib deploy mainnet untuk klaim; tim lolos demo wajib deploy smart contract ke mainnet; in-person Seoul diprioritaskan; luar Korea boleh online. | sama |
| 5 | Kriteria juri tidak dipublikasikan (hanya "fair, comprehensive evaluation"). | sama |
| 6 | HSP = HashKey Settlement Platform/Protocol: pembayaran on-chain untuk AI agent + hardware, kompatibel x402, Mandate → hash jadi kredensial finansial audit; Master Account untuk enterprise. | Siaran pers EIN/KuCoin/BlockBeats, Nov 2026 (Pandabot Café, ONERWAY) |
| 7 | HashFans = hashfans.io (komunitas developer HashKey, 2.000+ dev). | hashfans.io (hanya header terbaca, JS-rendered) |
| 8 | Docs API merchant HashKey = hashkey-merchant.github.io ("HashKey Merchant — API Documentation", SPA). | dibuka langsung (hanya 2 baris terbaca) |
| 9 | HSK mainnet chain 177 (0xb1), OP-Stack L2, explorer explorer.hsk.xyz; testnet chain 133 (0x85). | SQD, BlockReq, DropSignal, docs.hskchain.net |
| 10 | Faucet tHSK: thirdweb universal EVM faucet, 0,01 tHSK/klaim. Docs resmi: docs.hskchain.net. | blog.thirdweb.com, docs.hskchain.net |
| 11 | HSK Chain TVL DeFi $1.205, 38 alamat aktif/24 jam (26 Nov 2026). Chain sepi. | DefiLlama |
| 12 | AgentSettle (Ultravioleta DAO, edisi Mumbai, track sama): x402 + EIP-3009 USDC + facilitator + kontrak receipt di HSK mainnet (0xb8…); "HSP integration built and tested; first QA payment pending HashKey testnet USDC"; caps 0,50 USDC/tx, 5,00/hari. | youtube.com/watch?v=EBvIWylq_n8 |
| 13 | uvd-x402-sdk (PyPI) mendukung HashKey mainnet/testnet via facilitator Ultravioleta DAO. | pypi.org/project/uvd-x402-sdk |
| 14 | Edisi Mumbai (23 Okt–5 Nov 2026): pool 10.000 USDT, 5 juri (3 ecosystem + 2 HSK Chain), "HSP Agentic Payment — Setup and Execution Guide" tercantum sebagai resource. | competehub.dev/en/competitions/dorahackshskchainindia |

### B. TIDAK berhasil diverifikasi (jangan diklaim)

| # | Item | Yang sudah dicoba |
|---|---|---|
| 1 | Isi "HSP API documentation" (link di halaman DoraHacks) | browser.open tidak mengekspos URL link; halaman JS-rendered |
| 2 | Isi "HSP Agentic Payment — Setup and Execution Guide" (dorahacks.io/hackathon/hskchainindia/agentic-payment-guide) | browser.open → HTTP 405; tidak diulang (instruksi). Butuh live browser. |
| 3 | Isi "HSP user manual" di menu atas HashFans | hashfans.io JS-rendered; hanya header terbaca. Butuh live browser. |
| 4 | Isi docs hashkey-merchant.github.io (SPA) | Hanya judul + pilihan bahasa terbaca. Butuh live browser. |
| 5 | PDF "Integration Reference" (cdn.prod.website-files.com) — ternyata BUKAN dok HSP | Dibaca 544 baris + find "HSP"/"mandate"/"x402" = 0 hasil. Ini API gateway kartu merchant (3-D Secure, OCT, /orders, authorize/rebill/refund, sertifikat klien). |
| 6 | Base URL publik API HSP / alamat kontrak Gateway HSP (testnet/mainnet) | Tidak ditemukan di semua pencarian (4 ronde query berbeda). |
| 7 | Faucet USDC testnet HSK | Tidak ditemukan; AgentSettle pun menunggu USDC testnet. |
| 8 | URL public RPC HSK testnet | Tidak ditemukan (dRPC mainnet saja/premium; Chainstack dedicated/berbayar; BlockReq belum melayani). Harus diuji empiris saat build. |
| 9 | Field submit exact di form DoraHacks event ini (repo? video wajib?) | Tidak tercantum di halaman detail; standar DoraHacks = repo + demo + video, belum terverifikasi untuk event ini. |
| 10 | Repo AgentSettle (URL lengkap) | Deskripsi YouTube terpotong (github.com/0xultravioleta/age…); pencarian tidak mengembalikan URL lengkap. |

### C. Kesimpulan riset
- Membangun mengikuti **model protokol HSP** (mandate → verify → execute → receipt) adalah jalur yang bisa dikerjakan tanpa akses permissioned. Integrasi ke Gateway/API hosted resmi dijadikan stretch goal begitu parent berhasil mengekstrak panduan via live browser.
- Dependensi keras sebelum klaim "real testnet": (1) satu RPC testnet yang menjawab, (2) tHSK faucet. Keduanya diuji hari pertama build.
- Token settlement di testnet = mock tUSDC (tidak ada USDC testnet). Kontrak dibuat token-agnostic.
