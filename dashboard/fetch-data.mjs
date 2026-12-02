// MandatePay dashboard — on-chain snapshot fetcher (read-only).
// Queries the HSK testnet RPC (https://testnet.hsk.xyz, chain 133) for:
//   - SettlementReceipt events from HSPGateway (chunked eth_getLogs — the
//     public RPC rejects ranges > 5,000 blocks with "block range too large",
//     verified 29 Nov 2026; chunk size 5,000 is safe)
//   - receipts(mandateHash) for every event (on-chain receipt verification)
//   - tUSDC balances of buyer + 3 sellers, dailySpent of the buyer
//     (current chain day + the demo day, 26 Nov 2026)
// Writes dashboard/data.json. The dashboard (app.js) tries the live RPC
// first from the browser and falls back to this snapshot, clearly labelled.
// This script NEVER sends a transaction, NEVER calls the official HSP MCP,
// and NEVER touches keys/ — it is 100% read-only.
import { ethers } from 'ethers';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'agent', 'config.json'), 'utf8'));
const policy = JSON.parse(fs.readFileSync(path.join(ROOT, 'agent', 'policy.json'), 'utf8'));
const deployment = JSON.parse(fs.readFileSync(path.join(ROOT, 'deployments', 'testnet.json'), 'utf8'));
const demoReport = JSON.parse(fs.readFileSync(path.join(ROOT, 'demo', 'demo-report.json'), 'utf8'));

const RPC = config.rpc;
const GATEWAY = config.gateway;
const TOKEN = config.token;
const BUYER = '0xa2078Ef79360d5C0A9Ba72159aC2118B0825B14D';
const SELLERS = {
  datafeed: '0x107d7b77Df109E960F7e406c904E25530A6b2F1d',
  newsagent: '0x132fBc8DdC69aDDCE2C6C818a4e4F266afb2d9B0',
  analyst: '0x36e590385deD94E77765007E4ebdcFE991569B76',
};
const DEPLOY_BLOCK = deployment.manualSettle.blockNumber; // 36254519, first settle
const CHUNK = 5000; // RPC rejects ranges > 5,000 blocks (verified 29 Nov 2026)

const provider = new ethers.JsonRpcProvider(RPC);
const iface = new ethers.Interface([
  'event SettlementReceipt(bytes32 indexed mandateHash, address indexed payer, address indexed payee, address token, uint256 amount, uint256 timestamp)',
  'event RecurringExecuted(bytes32 indexed mandateHash, uint256 executionIndex, uint256 timestamp)',
]);
const gateway = new ethers.Contract(GATEWAY, [
  'function receipts(bytes32) view returns (bytes32 mandateHash,address payer,address payee,address token,uint256 amount,uint256 timestamp,uint256 blockNumber,uint256 executionIndex)',
  'function dailySpent(address,address,uint256) view returns (uint256)',
  'function recurringExecutions(bytes32) view returns (uint256)',
], provider);
const token = new ethers.Contract(TOKEN, [
  'function balanceOf(address) view returns (uint256)',
  'function name() view returns (string)',
  'function symbol() view returns (string)',
  'function decimals() view returns (uint8)',
], provider);

async function getLogsChunked(topic, fromBlock, toBlock) {
  const out = [];
  for (let from = fromBlock; from <= toBlock; from += CHUNK) {
    const to = Math.min(from + CHUNK - 1, toBlock);
    out.push(...await provider.getLogs({ address: GATEWAY, fromBlock: from, toBlock: to, topics: [topic] }));
  }
  return out;
}

const latest = await provider.getBlockNumber();
const latestBlock = await provider.getBlock('latest');
const chainDay = Math.floor(Number(latestBlock.timestamp) / 86400);
// Demo day (26 Nov 2026 UTC) — the day the demo settlements happened.
const demoDay = Math.floor(1795695694 / 86400); // 20783

const receiptLogs = await getLogsChunked(iface.getEvent('SettlementReceipt').topicHash, DEPLOY_BLOCK, latest);
const recurringLogs = await getLogsChunked(iface.getEvent('RecurringExecuted').topicHash, DEPLOY_BLOCK, latest);

const settlements = [];
for (const log of receiptLogs) {
  const ev = iface.parseLog(log);
  const r = await gateway.receipts(ev.args.mandateHash);
  settlements.push({
    mandateHash: ev.args.mandateHash,
    payer: ev.args.payer,
    payee: ev.args.payee,
    token: ev.args.token,
    amount: ethers.formatUnits(ev.args.amount, 6),
    timestamp: Number(ev.args.timestamp),
    blockNumber: log.blockNumber,
    txHash: log.transactionHash,
    // On-chain receipt (gateway.receipts) — the settlement proof a seller checks.
    receiptOnChain: {
      amount: ethers.formatUnits(r.amount, 6),
      blockNumber: Number(r.blockNumber),
      timestamp: Number(r.timestamp),
      executionIndex: Number(r.executionIndex),
      matchesEvent: r.amount === ev.args.amount && Number(r.blockNumber) === log.blockNumber,
    },
    // Recurring executions share one mandateHash; the receipts mapping only
    // keeps the LATEST execution, the event log keeps the full history.
    recurringExecutionsOnChain: Number(await gateway.recurringExecutions(ev.args.mandateHash)),
  });
}

const balances = {};
for (const [name, addr] of [['buyer', BUYER], ...Object.entries(SELLERS)]) {
  balances[name] = { address: addr, balance: ethers.formatUnits(await token.balanceOf(addr), 6) };
}

const data = {
  generatedAt: new Date().toISOString(),
  generatedAtWib: new Date(Date.now() + 7 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 19) + ' WIB',
  source: 'HSK testnet RPC (read-only eth_getLogs + eth_call)',
  rpc: RPC,
  chainId: 133,
  explorer: 'https://explorer.hsk.xyz',
  gateway: GATEWAY,
  token: TOKEN,
  tokenName: await token.name(),
  tokenSymbol: await token.symbol(),
  tokenDecimals: Number(await token.decimals()),
  fromBlock: DEPLOY_BLOCK,
  latestBlock: latest,
  latestBlockTimestamp: Number(latestBlock.timestamp),
  chainDay,
  demoDay,
  counts: {
    settlementReceiptEvents: receiptLogs.length,
    recurringExecutedEvents: recurringLogs.length,
  },
  settlements,
  recurringExecuted: recurringLogs.map((l) => ({
    blockNumber: l.blockNumber, txHash: l.transactionHash,
    mandateHash: l.topics[1],
  })),
  balances,
  dailySpent: {
    buyer: BUYER,
    today: { day: chainDay, dateUtc: new Date(chainDay * 86400 * 1000).toISOString().slice(0, 10), amount: ethers.formatUnits(await gateway.dailySpent(BUYER, TOKEN, chainDay), 6) },
    demoDay: { day: demoDay, dateUtc: '2026-11-26', amount: ethers.formatUnits(await gateway.dailySpent(BUYER, TOKEN, demoDay), 6) },
  },
  policy: {
    maxPerTx: policy.maxPerTx,
    dailyCap: policy.dailyCap,
    allowedTokens: policy.allowedTokens,
    allowedSellers: policy.allowedSellers,
  },
  demoReport: {
    runId: demoReport.runId,
    purchases: demoReport.purchases.map((p) => ({ seller: p.seller, amount: p.amount, txHash: p.txHash, blockNumber: p.blockNumber, mandateHash: p.mandateHash })),
    recurringTxHashes: demoReport.recurring.txHashes,
    manualSettleTxHash: deployment.manualSettle.txHash,
  },
};

fs.writeFileSync(path.join(__dirname, 'data.json'), JSON.stringify(data, null, 2));
console.log(`snapshot written: ${data.counts.settlementReceiptEvents} SettlementReceipt events, ` +
  `${data.counts.recurringExecutedEvents} RecurringExecuted events, latest block ${latest}`);
console.log(`buyer balance ${balances.buyer.balance} tUSDC, dailySpent today ${data.dailySpent.today.amount}, demo day ${data.dailySpent.demoDay.amount}`);
