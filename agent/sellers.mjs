// MandatePay — 3 seller agents (HTTP, x402-style 402 payment terms).
// Each seller: GET /service -> HTTP 402 with payment terms; POST /claim
// with a signed Mandate -> verifies the on-chain SettlementReceipt, then
// delivers the service payload. Data is fetched live from public APIs
// (CoinGecko, CoinDesk RSS) with a clearly-labelled demo fallback.
// Node 24 stdlib http only — no framework dependency.
import http from 'node:http';
import { ethers } from 'ethers';
import { loadConfig, loadKey, getContracts, mandateHash, now } from './lib.mjs';

const CONFIG = loadConfig();
const PROVIDER = new ethers.JsonRpcProvider(CONFIG.rpc);
const { gateway } = getContracts(PROVIDER, CONFIG);
const MANDATE_TYPEHASH = await gateway.MANDATE_TYPEHASH();

const JSON_HDR = { 'content-type': 'application/json' };

async function fetchJson(url, timeoutMs = 5000) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: c.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

async function fetchText(url, timeoutMs = 5000) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: c.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.text();
  } finally { clearTimeout(t); }
}

// ---------- Live data providers (with labelled demo fallback) ----------
async function priceSnapshot() {
  try {
    const d = await fetchJson(
      'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum&vs_currencies=usd&include_24hr_change=true',
      5000);
    return {
      source: 'CoinGecko public API (live)',
      fetchedAt: new Date().toISOString(),
      assets: Object.entries(d).map(([id, v]) => ({
        id, usd: v.usd, change24hPct: Number(v.usd_24h_change?.toFixed(2)),
      })),
    };
  } catch (e) {
    return {
      source: 'DEMO FALLBACK — CoinGecko unreachable at demo time (no live data)',
      fetchedAt: new Date().toISOString(),
      assets: [
        { id: 'bitcoin', usd: 60000, change24hPct: 0 },
        { id: 'ethereum', usd: 1700, change24hPct: 0 },
      ],
    };
  }
}

function parseRssTitles(xml, n = 3) {
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, n);
  return items.map((m) => {
    const title = (m[1].match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/) || [])[1] || '';
    const link = (m[1].match(/<link>([\s\S]*?)<\/link>/) || [])[1] || '';
    return { title: title.trim().replace(/\s+/g, ' '), link: link.trim() };
  }).filter((x) => x.title);
}

async function newsSummary() {
  for (const url of ['https://www.coindesk.com/arc/outboundfeeds/rss/', 'https://cointelegraph.com/rss']) {
    try {
      const xml = await fetchText(url, 5000);
      const headlines = parseRssTitles(xml, 3);
      if (headlines.length) {
        return { source: `RSS live (${new URL(url).hostname})`, fetchedAt: new Date().toISOString(), headlines };
      }
    } catch { /* try next source */ }
  }
  return {
    source: 'DEMO FALLBACK — news RSS unreachable at demo time (no live data)',
    fetchedAt: new Date().toISOString(),
    headlines: [
      { title: 'Demo headline: crypto markets await the next catalyst', link: '' },
      { title: 'Demo headline: HSK Chain testnet activity stays quiet', link: '' },
      { title: 'Demo headline: stablecoin settlement pilots expand to AI agents', link: '' },
    ],
  };
}

async function analystNote() {
  const snap = await priceSnapshot();
  const btc = snap.assets.find((a) => a.id === 'bitcoin');
  const eth = snap.assets.find((a) => a.id === 'ethereum');
  const dir = (x) => (x == null ? 'flat' : x >= 0 ? 'up' : 'down');
  return {
    source: 'Template-generated analysis from the live price snapshot (not financial advice)',
    fetchedAt: new Date().toISOString(),
    note: `Bitcoin is ${dir(btc?.change24hPct)} ${Math.abs(btc?.change24hPct ?? 0)}% over 24h at $${btc?.usd?.toLocaleString('en-US')}, ` +
      `while Ethereum is ${dir(eth?.change24hPct)} ${Math.abs(eth?.change24hPct ?? 0)}% at $${eth?.usd?.toLocaleString('en-US')}. ` +
      `With both majors moving the same direction, short-term momentum reads as risk-on; ` +
      `a morning brief reader should watch whether BTC holds above the $60k psychological level ` +
      `before adding exposure. Basis: ${snap.source}.`,
  };
}

// ---------- Seller definitions ----------
const SELLERS = [
  {
    id: 'datafeed', name: 'DataFeed', keyFile: 'seller-data', port: 8101,
    price: '0.10', description: 'HSK morning market snapshot: BTC/ETH spot price + 24h change',
    deliver: priceSnapshot,
  },
  {
    id: 'newsagent', name: 'NewsAgent', keyFile: 'seller-news', port: 8102,
    price: '0.15', description: 'Top 3 crypto headlines with source links',
    deliver: newsSummary,
  },
  {
    id: 'analyst', name: 'AnalystAgent', keyFile: 'seller-analyst', port: 8103,
    price: '0.25', description: 'One-paragraph market analysis from the live price snapshot',
    deliver: analystNote,
  },
];

function termsFor(seller, taskId) {
  return {
    x402Version: 2,
    error: 'payment required',
    accepts: [{
      scheme: 'exact',
      network: CONFIG.network,
      chainId: CONFIG.chainId,
      amount: ethers.parseUnits(seller.price, 6).toString(), // tUSDC base units (6 decimals)
      asset: CONFIG.token,
      payTo: seller.address,
      maxTimeoutSeconds: 300,
      taskId,
      description: seller.description,
      mimeType: 'application/json',
    }],
  };
}

async function verifyReceipt(mandate) {
  const hash = mandateHash(mandate, MANDATE_TYPEHASH);
  const receipt = await gateway.receipts(hash);
  if (receipt.amount === 0n) return { ok: false, reason: 'no settlement receipt on-chain for this mandate' };
  if (receipt.payee.toLowerCase() !== mandate.payee.toLowerCase()) return { ok: false, reason: 'receipt payee mismatch' };
  if (receipt.payer.toLowerCase() !== mandate.payer.toLowerCase()) return { ok: false, reason: 'receipt payer mismatch' };
  if (receipt.token.toLowerCase() !== mandate.token.toLowerCase()) return { ok: false, reason: 'receipt token mismatch' };
  if (receipt.amount !== BigInt(mandate.amount)) return { ok: false, reason: 'receipt amount mismatch' };
  return { ok: true, hash, receipt };
}

function startSeller(seller) {
  const key = loadKey(seller.keyFile);
  seller.address = key.address;
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (req.method === 'GET' && url.pathname === '/health') {
        res.writeHead(200, JSON_HDR);
        res.end(JSON.stringify({ seller: seller.id, address: seller.address, price: seller.price, gateway: CONFIG.gateway, token: CONFIG.token }));
        return;
      }
      if (req.method === 'GET' && url.pathname === '/service') {
        const taskId = url.searchParams.get('task') || `${seller.id}-${Date.now()}`;
        res.writeHead(402, JSON_HDR);
        res.end(JSON.stringify(termsFor(seller, taskId)));
        return;
      }
      if (req.method === 'POST' && url.pathname === '/claim') {
        const body = await new Promise((resolve, reject) => {
          let b = '';
          req.on('data', (c) => { b += c; });
          req.on('end', () => resolve(b));
          req.on('error', reject);
        });
        const { mandate, signature } = JSON.parse(body);
        if (!mandate || !signature) throw new Error('mandate + signature required');
        if (mandate.payee.toLowerCase() !== seller.address.toLowerCase()) throw new Error('mandate payee is not this seller');
        if (BigInt(mandate.amount) !== ethers.parseUnits(seller.price, 6)) throw new Error('mandate amount does not match price');
        const v = await verifyReceipt(mandate);
        if (!v.ok) { res.writeHead(402, JSON_HDR); res.end(JSON.stringify({ error: 'payment not verified', reason: v.reason })); return; }
        const payload = await seller.deliver();
        res.writeHead(200, JSON_HDR);
        res.end(JSON.stringify({ seller: seller.id, mandateHash: v.hash, txBlock: Number(v.receipt.blockNumber), payload }));
        return;
      }
      res.writeHead(404, JSON_HDR);
      res.end(JSON.stringify({ error: 'not found' }));
    } catch (e) {
      res.writeHead(400, JSON_HDR);
      res.end(JSON.stringify({ error: String(e.message || e) }));
    }
  });
  return new Promise((resolve) => {
    server.listen(seller.port, '127.0.0.1', () => {
      console.log(`  seller ${seller.id} listening on http://127.0.0.1:${seller.port} (${seller.address}, ${seller.price} tUSDC)`);
      resolve(server);
    });
  });
}

export async function startSellers() {
  const servers = [];
  for (const s of SELLERS) servers.push(await startSeller(s));
  return {
    sellers: SELLERS,
    urls: Object.fromEntries(SELLERS.map((s) => [s.id, `http://127.0.0.1:${s.port}`])),
    stop: () => Promise.all(servers.map((sv) => new Promise((r) => sv.close(r)))),
  };
}

// Standalone: `node agent/sellers.mjs` keeps the 3 sellers up.
if (import.meta.url === `file://${process.argv[1]}`) {
  await startSellers();
  console.log('sellers up — Ctrl+C to stop');
}
