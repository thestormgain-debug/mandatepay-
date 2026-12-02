// MandatePay dashboard — reads REAL on-chain data from the HSK testnet RPC
// (https://testnet.hsk.xyz, chain 133) directly from the browser. No library,
// no backend: plain JSON-RPC over fetch + manual ABI decoding.
// The RPC answers `access-control-allow-origin: *` (verified 29 Nov 2026),
// so a browser fetch works. If the RPC is unreachable, the page falls back
// to dashboard/data.json — a labelled on-chain snapshot produced by
// `node dashboard/fetch-data.mjs` — and says so in the banner. It NEVER
// shows invented data as live data.
'use strict';

const RPC = 'https://testnet.hsk.xyz';
const EXPLORER = 'https://explorer.hsk.xyz';
const GATEWAY = '0x5CdB3ba0Cea97379B3A0de33DD136907b60e4f4E';
const TOKEN = '0xA72eFFA36714dE6BbcDd35fF0464e0d0DB7CEAAF';
const BUYER = '0xa2078Ef79360d5C0A9Ba72159aC2118B0825B14D';
const SELLERS = {
  '0x107d7b77df109e960f7e406c904e25530a6b2f1d': 'DataFeed',
  '0x132fbc8ddc69addce2c6c818a4e4f266afb2d9b0': 'NewsAgent',
  '0x36e590385ded94e77765007e4ebdcfe991569b76': 'AnalystAgent',
};
const DEPLOY_BLOCK = 36254519; // block of the first (manual) settle
const CHUNK = 5000; // public RPC rejects eth_getLogs ranges > 5,000 blocks
const TOPIC_RECEIPT = '0x7f358c3d9242369059a322a4eae7b336a375d3506e7b1a9a1d4759779812cb82';
const TOPIC_RECURRING = '0x98be8446cdaa08a59885ea12d8fe78c385d7b55e68e78f87f14a4d9a5d5aa75c';

const $ = (id) => document.getElementById(id);
const short = (h) => h.slice(0, 10) + '…' + h.slice(-6);
const addrLink = (a) => `<a href="${EXPLORER}/address/${a}" target="_blank" rel="noopener">${short(a)}</a>`;
const txLink = (h) => `<a href="${EXPLORER}/tx/${h}" target="_blank" rel="noopener">${short(h)}</a>`;
const hexToBig = (h) => BigInt(h);
const fmt6 = (raw) => (Number(raw) / 1e6).toFixed(2).replace(/\.?0+$/, '') || '0';
const fmtAmount = (raw) => {
  const v = Number(raw) / 1e6;
  return v.toFixed(2).replace(/0$/, '').replace(/\.$/, '.0');
};
const fmtTime = (ts) => new Date(ts * 1000).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';

let rpcId = 1;
async function rpc(method, params) {
  const res = await fetch(RPC, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: rpcId++, method, params }),
  });
  if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
  const j = await res.json();
  if (j.error) throw new Error(`RPC ${j.error.code}: ${j.error.message}`);
  return j.result;
}
const toHex = (n) => '0x' + n.toString(16);
const pad32 = (hex) => hex.replace(/^0x/, '').padStart(64, '0');

async function ethCall(data, to) {
  return rpc('eth_call', [{ to, data }, 'latest']);
}

async function getLogsChunked(topic, fromBlock, toBlock) {
  const out = [];
  for (let from = fromBlock; from <= toBlock; from += CHUNK) {
    const to = Math.min(from + CHUNK - 1, toBlock);
    const part = await rpc('eth_getLogs', [{
      address: GATEWAY, fromBlock: toHex(from), toBlock: toHex(to), topics: [topic],
    }]);
    out.push(...part);
  }
  return out;
}

// Decode one SettlementReceipt log:
//   topics[1]=mandateHash, topics[2]=payer, topics[3]=payee (indexed)
//   data = token(32B) | amount(32B) | timestamp(32B)
function decodeReceiptLog(log) {
  const data = log.data.replace(/^0x/, '');
  return {
    mandateHash: '0x' + log.topics[1].slice(-64),
    payer: '0x' + log.topics[2].slice(-40),
    payee: '0x' + log.topics[3].slice(-40),
    token: '0x' + data.slice(24, 64),
    amountRaw: hexToBig('0x' + data.slice(64, 128)),
    timestamp: Number(hexToBig('0x' + data.slice(128, 192))),
    blockNumber: parseInt(log.blockNumber, 16),
    txHash: log.transactionHash,
  };
}

async function balanceOf(addr) {
  const raw = await ethCall('0x70a08231' + pad32(addr), TOKEN);
  return hexToBig(raw);
}
async function dailySpent(day) {
  const raw = await ethCall('0xa3d0733f' + pad32(BUYER) + pad32(TOKEN) + pad32(toHex(day)), GATEWAY);
  return hexToBig(raw);
}
// receipts(bytes32) -> (mandateHash,payer,payee,token,amount,timestamp,blockNumber,executionIndex)
async function receiptOnChain(mandateHash) {
  const raw = await ethCall('0xef6cf04d' + pad32(mandateHash), GATEWAY);
  const d = raw.replace(/^0x/, '');
  return {
    amountRaw: hexToBig('0x' + d.slice(4 * 64, 5 * 64)),
    blockNumber: Number(hexToBig('0x' + d.slice(6 * 64, 7 * 64))),
    executionIndex: Number(hexToBig('0x' + d.slice(7 * 64, 8 * 64))),
  };
}

function render(data, sourceLabel) {
  $('stat-receipts').textContent = data.counts.settlementReceiptEvents;
  $('stat-recurring').textContent = data.counts.recurringExecutedEvents;
  $('stat-from').textContent = data.fromBlock.toLocaleString();
  $('stat-latest').textContent = data.latestBlock.toLocaleString();
  $('stat-daily').textContent = fmtAmount(BigInt(Math.round(parseFloat(data.dailySpent.today.amount) * 1e6))) + ' tUSDC';
  $('stat-day').textContent = data.chainDay;
  $('stat-daily-demo').textContent = data.dailySpent.demoDay.amount + ' tUSDC';
  $('stat-cap').textContent = data.policy.dailyCap;
  $('stat-buyer-bal').textContent = data.balances.buyer.balance + ' tUSDC';
  $('stat-per-tx').textContent = data.policy.maxPerTx;

  const tb = document.querySelector('#settlements tbody');
  // Recurring mandates share one mandateHash: the on-chain receipts mapping
  // keeps only the LATEST execution, so an earlier execution of the same
  // mandate can never "match" the mapping — that is expected, not a failure.
  const hashCount = {};
  data.settlements.forEach((s) => { hashCount[s.mandateHash] = (hashCount[s.mandateHash] || 0) + 1; });
  const seenHash = {};
  tb.innerHTML = data.settlements.map((s, i) => {
    const name = SELLERS[s.payee.toLowerCase()] || short(s.payee);
    const rc = s.receiptOnChain;
    const ok = rc && rc.matchesEvent;
    seenHash[s.mandateHash] = (seenHash[s.mandateHash] || 0) + 1;
    const superseded = !ok && hashCount[s.mandateHash] > 1 && seenHash[s.mandateHash] < hashCount[s.mandateHash];
    return `<tr><td>${i + 1}</td><td>${s.blockNumber.toLocaleString()}</td>` +
      `<td>${fmtTime(s.timestamp)}</td><td>${name}<br><span class="muted">${short(s.payee)}</span></td>` +
      `<td>${s.amount} tUSDC</td><td class="hash">${short(s.mandateHash)}</td>` +
      `<td>${ok ? `<span class="ok">settled ✓</span><br><span class="muted">exec #${rc.executionIndex}, block ${rc.blockNumber.toLocaleString()}</span>`
        : superseded ? '<span class="muted">recurring — superseded by a later execution of the same mandate (receipt keeps only the latest)</span>'
        : '<span class="muted">receipt lookup failed</span>'}</td>` +
      `<td class="hash">${txLink(s.txHash)}</td></tr>`;
  }).join('');

  const bb = document.querySelector('#balances tbody');
  const rows = [['buyer — Raka (Payment Agent)', data.balances.buyer],
    ['DataFeed', data.balances.datafeed], ['NewsAgent', data.balances.newsagent],
    ['AnalystAgent', data.balances.analyst]];
  bb.innerHTML = rows.map(([label, b]) =>
    `<tr><td>${label}</td><td class="hash">${addrLink(b.address)}</td><td>${b.balance} tUSDC</td></tr>`).join('');

  $('policy-list').innerHTML =
    `<li>Max per transaction: <strong>${data.policy.maxPerTx} tUSDC</strong></li>` +
    `<li>Daily cap: <strong>${data.policy.dailyCap} tUSDC</strong> (enforced on-chain by the Gateway)</li>` +
    `<li>Allowed token: <code>${data.policy.allowedTokens[0]}</code> (mock tUSDC)</li>` +
    `<li>Allowed sellers: ${data.policy.allowedSellers.map((a) => `<code>${short(a)}</code> (${SELLERS[a.toLowerCase()] || 'seller'})`).join(', ')}</li>`;

  const banner = $('source-banner');
  banner.className = 'banner ' + (sourceLabel.kind === 'live' ? 'live' : 'snapshot');
  banner.textContent = sourceLabel.text;
  $('source-note').textContent = sourceLabel.kind === 'live'
    ? 'Live RPC right now — this page queried eth_getLogs + eth_call directly from your browser.'
    : `Snapshot on-chain (data.json, taken ${data.generatedAtWib || data.generatedAt}) — live RPC was unreachable when the page loaded, so this is the last fetched snapshot, not live data.`;
}

async function loadLive() {
  const latest = parseInt(await rpc('eth_blockNumber', []), 16);
  const latestBlock = await rpc('eth_getBlockByNumber', [toHex(latest), false]);
  const chainDay = Math.floor(parseInt(latestBlock.timestamp, 16) / 86400);
  const demoDay = 20783; // 26 Nov 2026 UTC
  const receiptLogs = await getLogsChunked(TOPIC_RECEIPT, DEPLOY_BLOCK, latest);
  const recurringLogs = await getLogsChunked(TOPIC_RECURRING, DEPLOY_BLOCK, latest);
  const settlements = [];
  for (const log of receiptLogs) {
    const s = decodeReceiptLog(log);
    const rc = await receiptOnChain(s.mandateHash);
    settlements.push({
      ...s,
      amount: fmtAmount(s.amountRaw),
      receiptOnChain: {
        amount: fmtAmount(rc.amountRaw),
        blockNumber: rc.blockNumber,
        executionIndex: rc.executionIndex,
        matchesEvent: rc.amountRaw === s.amountRaw && rc.blockNumber === s.blockNumber,
      },
    });
  }
  const balances = {};
  for (const [name, addr] of [['buyer', BUYER], ...Object.entries({
    datafeed: '0x107d7b77Df109E960F7e406c904E25530A6b2F1d',
    newsagent: '0x132fBc8DdC69aDDCE2C6C818a4e4F266afb2d9B0',
    analyst: '0x36e590385deD94E77765007E4ebdcFE991569B76',
  })]) {
    balances[name] = { address: addr, balance: fmtAmount(await balanceOf(addr)) };
  }
  return {
    generatedAt: new Date().toISOString(),
    counts: { settlementReceiptEvents: receiptLogs.length, recurringExecutedEvents: recurringLogs.length },
    fromBlock: DEPLOY_BLOCK, latestBlock: latest, chainDay, demoDay,
    settlements,
    balances,
    dailySpent: {
      today: { day: chainDay, amount: fmtAmount(await dailySpent(chainDay)) },
      demoDay: { day: demoDay, amount: fmtAmount(await dailySpent(demoDay)) },
    },
    policy: { maxPerTx: '0.50', dailyCap: '5.00', allowedTokens: [TOKEN], allowedSellers: Object.values({
      datafeed: '0x107d7b77Df109E960F7e406c904E25530A6b2F1d',
      newsagent: '0x132fBc8DdC69aDDCE2C6C818a4e4F266afb2d9B0',
      analyst: '0x36e590385deD94E77765007E4ebdcFE991569B76',
    }) },
  };
}

async function loadSnapshot() {
  const res = await fetch('data.json');
  if (!res.ok) throw new Error(`data.json HTTP ${res.status}`);
  return res.json();
}

(async () => {
  try {
    const data = await loadLive();
    render(data, { kind: 'live', text: `● LIVE — data read directly from the HSK testnet RPC just now (latest block ${data.latestBlock.toLocaleString()}, ${data.counts.settlementReceiptEvents} SettlementReceipt events).` });
  } catch (e) {
    console.warn('Live RPC failed, falling back to snapshot:', e);
    try {
      const data = await loadSnapshot();
      render(data, { kind: 'snapshot', text: `◐ SNAPSHOT — live RPC unreachable (${String(e.message).slice(0, 120)}). Showing on-chain snapshot from ${data.generatedAtWib || data.generatedAt} (${data.counts.settlementReceiptEvents} SettlementReceipt events). Refresh with: node dashboard/fetch-data.mjs` });
    } catch (e2) {
      const banner = $('source-banner');
      banner.className = 'banner error';
      banner.textContent = `✕ Could not load on-chain data — live RPC failed (${String(e.message).slice(0, 100)}) and snapshot data.json failed (${String(e2.message).slice(0, 100)}). Nothing is shown rather than invented data.`;
      document.querySelector('#settlements tbody').innerHTML = '<tr><td colspan="8">No data — RPC and snapshot both unreachable.</td></tr>';
      document.querySelector('#balances tbody').innerHTML = '<tr><td colspan="3">No data.</td></tr>';
    }
  }
})();
