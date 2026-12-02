// MandatePay — end-to-end demo.
// Scenario: buyer "Raka" assembles a morning market brief by buying from
// 3 seller agents via HTTP 402 -> Payment Mandate (EIP-712) -> settle via
// HSPGateway -> audit receipt -> delivery. Then two negative proofs
// (daily-cap rejection, expired mandate) and a recurring mandate executed
// twice. Writes demo/demo-report.json. Exit 0 only if every check passes.
// Usage (localhost):  npx hardhat node (background) then: node agent/demo.mjs
// Usage (testnet):   node scripts/deploy.mjs testnet   (once, writes
//   deployments/testnet.json + agent/config.json) then:
//   node agent/demo.mjs --network testnet
//   (or MANDATEPAY_NETWORK=testnet node agent/demo.mjs)
// Testnet mode reuses the deployed contracts (no fresh deploy) and skips
// gas funding when wallets already hold faucet tHSK. Balance/dailySpent
// checks are delta-based, so a manual settle or an earlier demo run against
// the same gateway does not break them. NOTE: each demo run adds 0.70 to
// the buyer's dailySpent (cap 5.00), so ~6 same-day runs against one
// deployment is the practical limit before the demo's own purchases hit
// the daily cap — redeploy for a clean slate.
import { ethers } from 'ethers';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ROOT, loadKey, loadConfig, deployContracts, getContracts, U, F, sleep, errorHas,
} from './lib.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const NETWORKS = {
  localhost: { rpc: 'http://127.0.0.1:8545', chainId: 31337, explorer: null },
  testnet: { rpc: 'https://testnet.hsk.xyz', chainId: 133, explorer: 'https://testnet-explorer.hsk.xyz' },
};
const NETWORK = (() => {
  const i = process.argv.indexOf('--network');
  const fromArg = i >= 0 ? process.argv[i + 1] : null;
  return fromArg || process.env.MANDATEPAY_NETWORK || 'localhost';
})();
if (!NETWORKS[NETWORK]) {
  console.error(`Unknown network "${NETWORK}". Use --network localhost|testnet (or MANDATEPAY_NETWORK).`);
  process.exit(1);
}
const RPC = NETWORKS[NETWORK].rpc;
const CHAIN_ID = NETWORKS[NETWORK].chainId;
const RUN_ID = 'brief-' + new Date().toISOString().slice(0, 10);

let pass = 0, fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log('  PASS', name, extra); }
  else { fail++; console.log('  FAIL', name, extra); }
}
const log = (...a) => console.log(...a);

// Fresh clones ship without keys/ (never committed). Generate ephemeral
// agent wallets on first run so the demo works out of the box; existing
// keys are left untouched.
function ensureKeys() {
  const dir = path.join(ROOT, 'keys');
  fs.mkdirSync(dir, { recursive: true });
  for (const name of ['deployer', 'buyer', 'seller-data', 'seller-news', 'seller-analyst']) {
    const f = path.join(dir, name + '.json');
    if (!fs.existsSync(f)) {
      const w = ethers.Wallet.createRandom();
      fs.writeFileSync(f, JSON.stringify({ address: w.address, privateKey: w.privateKey }, null, 2));
      console.log('  generated fresh key:', name, w.address);
    }
  }
}
ensureKeys();

const provider = new ethers.JsonRpcProvider(RPC);
try {
  const net = await provider.getNetwork();
  if (Number(net.chainId) !== CHAIN_ID) throw new Error('chainId ' + net.chainId);
} catch (e) {
  if (NETWORK === 'localhost') {
    console.error('Local Hardhat node not reachable at ' + RPC + ':', e.message);
    console.error('Start it first: cd ~/workspace/dorahacks/hsk-seoul && npx hardhat node --port 8545');
  } else {
    console.error(`HSK testnet not reachable at ${RPC}:`, e.message);
  }
  process.exit(1);
}

log(`== MandatePay demo — ${RUN_ID} — network: ${NETWORK} (chain ${CHAIN_ID}) ==`);

let deployer; // signer used for funding + minting
let tusdc; let gateway; let tusdcAddress; let gatewayAddress;
if (NETWORK === 'localhost') {
  log('== 1. Deploy contracts (fresh, localhost) ==');
  deployer = await provider.getSigner(0);
  ({ tusdc, gateway, tusdcAddress, gatewayAddress } = await deployContracts(deployer));
  log('  tUSDC:', tusdcAddress);
  log('  HSPGateway:', gatewayAddress);
} else {
  log('== 1. Reuse deployed testnet contracts (no fresh deploy) ==');
  const depPath = path.join(ROOT, 'deployments', 'testnet.json');
  if (!fs.existsSync(depPath)) {
    console.error('deployments/testnet.json not found — deploy first: node scripts/deploy.mjs testnet');
    process.exit(1);
  }
  const dep = JSON.parse(fs.readFileSync(depPath, 'utf8'));
  if (dep.chainId !== CHAIN_ID) throw new Error('deployments/testnet.json chainId ' + dep.chainId);
  tusdcAddress = dep.contracts.TestUSDC;
  gatewayAddress = dep.contracts.HSPGateway;
  ({ tusdc, gateway } = getContracts(provider, { token: tusdcAddress, gateway: gatewayAddress }));
  for (const [name, addr] of [['tUSDC', tusdcAddress], ['HSPGateway', gatewayAddress]]) {
    if ((await provider.getCode(addr)) === '0x') throw new Error(`${name} has no code at ${addr} on testnet`);
  }
  deployer = new ethers.Wallet(loadKey('deployer').privateKey, provider);
  log('  tUSDC:', tusdcAddress);
  log('  HSPGateway:', gatewayAddress);
  log('  deployer:', deployer.address);
}

// Write configs (overwritten every run — addresses change per deploy on localhost).
const config = {
  network: NETWORK === 'testnet' ? 'hsk-testnet' : 'localhost',
  chainId: CHAIN_ID, rpc: RPC,
  gateway: gatewayAddress, token: tusdcAddress,
  realUSDC: '0x8FE3cB719Ee4410E236Cd6b72ab1fCDC06eF53c6',
};
fs.mkdirSync(path.join(ROOT, 'deployments'), { recursive: true });
if (NETWORK === 'localhost') {
  fs.writeFileSync(path.join(ROOT, 'deployments', 'localhost.json'), JSON.stringify({
    network: 'localhost', chainId: CHAIN_ID, rpc: RPC, deployedAt: new Date().toISOString(),
    deployer: await deployer.getAddress(), contracts: { TestUSDC: tusdcAddress, HSPGateway: gatewayAddress },
    realUSDC: config.realUSDC,
  }, null, 2));
}
fs.writeFileSync(path.join(ROOT, 'agent', 'config.json'), JSON.stringify(config, null, 2));

const buyerKey = loadKey('buyer');
const sellerKeys = {
  datafeed: loadKey('seller-data'),
  newsagent: loadKey('seller-news'),
  analyst: loadKey('seller-analyst'),
};
const policy = {
  version: 1,
  maxPerTx: '0.50',
  dailyCap: '5.00',
  allowedTokens: [tusdcAddress],
  allowedSellers: [sellerKeys.datafeed.address, sellerKeys.newsagent.address, sellerKeys.analyst.address],
  maxTermsTtlSeconds: 600,
  mandateTtlSeconds: 300,
};
fs.writeFileSync(path.join(ROOT, 'agent', 'policy.json'), JSON.stringify(policy, null, 2));
log('  config + policy written (gateway/token/sellers bound to this deploy)');

log('== 2. Fund wallets ==');
const buyer = new ethers.Wallet(buyerKey.privateKey, provider);
if (NETWORK === 'localhost') {
  for (const [name, k] of [['buyer', buyerKey], ...Object.entries(sellerKeys)]) {
    await (await deployer.sendTransaction({ to: k.address, value: ethers.parseEther('1') })).wait();
    log(`  funded ${name} ${k.address} with 1 ETH (gas)`);
  }
} else {
  // Testnet: wallets already hold faucet tHSK (0.1 each, 26 Nov). Top up
  // only if a wallet is nearly out of gas — deployer itself holds ~0.09.
  for (const [name, k] of [['buyer', buyerKey], ...Object.entries(sellerKeys) ]) {
    const bal = await provider.getBalance(k.address);
    log(`  ${name} ${k.address} gas balance ${ethers.formatEther(bal)} tHSK`);
    if (bal < ethers.parseEther('0.01')) {
      await (await deployer.sendTransaction({ to: k.address, value: ethers.parseEther('0.02') })).wait();
      log(`  topped up ${name} +0.02 tHSK from deployer`);
    }
  }
}
// Top the buyer up to 10 tUSDC (mint is open on testnet; fresh local deploy
// starts at 0, so this mints the full 10 there). Idempotent across re-runs.
const buyerBalBefore = await tusdc.balanceOf(buyer.address);
if (buyerBalBefore < U('10')) {
  await (await tusdc.connect(deployer).mint(buyer.address, U('10') - buyerBalBefore)).wait();
  log(`  minted ${F(U('10') - buyerBalBefore)} tUSDC to buyer (was ${F(buyerBalBefore)})`);
}
if ((await tusdc.allowance(buyer.address, gatewayAddress)) < U('10')) {
  await (await tusdc.connect(buyer).approve(gatewayAddress, ethers.MaxUint256)).wait();
  log('  buyer approved gateway (MaxUint256)');
}
check('buyer holds 10 tUSDC', (await tusdc.balanceOf(buyer.address)) === U('10'));

log('== 3. Start 3 seller agents ==');
const { startSellers } = await import('./sellers.mjs');
const sellersHandle = await startSellers();
const { urls } = sellersHandle;

const { Buyer } = await import('./buyer.mjs');
const b = await Buyer.create();
// Run-unique nonce bases (epoch seconds): a testnet re-run against the same
// gateway must not reuse one-off/recurring nonces from an earlier run.
const nonceBase = Math.floor(Date.now() / 1000);
b.nonce = nonceBase;
b.recurringNonce = nonceBase + 1000000;
// Snapshot on-chain state BEFORE the demo's own purchases, so the checks
// below assert the demo's deltas (not absolute state): a manual settle or
// an earlier demo run may already have spent/paid against this gateway.
const day = Math.floor((await b.chainNow()) / 86400);
const spentBefore = await gateway.dailySpent(buyer.address, tusdcAddress, day);
const rawBalBefore = {
  buyer: await tusdc.balanceOf(buyer.address),
  datafeed: await tusdc.balanceOf(sellerKeys.datafeed.address),
  newsagent: await tusdc.balanceOf(sellerKeys.newsagent.address),
  analyst: await tusdc.balanceOf(sellerKeys.analyst.address),
};
log(`  state before demo: dailySpent ${F(spentBefore)}, buyer ${F(rawBalBefore.buyer)} tUSDC`);
const report = { runId: RUN_ID, network: NETWORK, chainId: CHAIN_ID, gateway: gatewayAddress, token: tusdcAddress, dailySpentBefore: F(spentBefore), balancesBefore: Object.fromEntries(Object.entries(rawBalBefore).map(([k, v]) => [k, F(v)])), purchases: [], rejections: {}, recurring: {}, brief: null, balances: {} };

log('== 4. Buy the 3 services (402 -> mandate -> settle -> receipt -> claim) ==');
for (const [sellerId, task] of [['datafeed', 'price-snapshot'], ['newsagent', 'news-summary'], ['analyst', 'analysis']]) {
  const r = await b.buy(urls[sellerId], `${RUN_ID}-${task}`);
  check(`${sellerId}: settled + delivered`, r.settled === true && r.delivered === true, r.settled ? `tx ${r.txHash}` : (r.reason || 'failed'));
  if (r.settled) {
    log(`  ${sellerId}: paid ${F(r.terms.amount)} tUSDC, tx ${r.txHash}, receipt block ${r.blockNumber}`);
    report.purchases.push({
      seller: sellerId, amount: F(r.terms.amount), txHash: r.txHash,
      blockNumber: r.blockNumber, mandateHash: r.mandateHash,
      payloadSource: r.payload?.source, payload: r.payload,
    });
  }
}
const spentAfterPurchases = await gateway.dailySpent(buyer.address, tusdcAddress, day);
check('demo purchases added 0.50 to dailySpent', spentAfterPurchases - spentBefore === U('0.50'), `delta=${F(spentAfterPurchases - spentBefore)}`);

log('== 5. Negative proof A: daily-cap rejection (policy bypassed on purpose) ==');
// A buyer that ignores its own policy tries to spend 4.60 more (0.50 already
// spent today, dailyCap 5.00). The Gateway — not the buyer code — must refuse.
const capTerms = { payTo: sellerKeys.newsagent.address, asset: tusdcAddress, amount: U('4.60').toString(), taskId: RUN_ID + '-cap-test' };
const capMandate = await b.buildMandate(capTerms);
const capSig = await b.signMandate(capMandate);
const [capOk, capReason] = await gateway.verifyMandate(capMandate, capSig);
check('verifyMandate reports daily cap', capOk === false && capReason === 'daily cap exceeded', capReason);
let capReverted = false;
try { await gateway.connect(buyer).settle(capMandate, capSig); } catch (e) { capReverted = errorHas(e, 'DailyCapExceeded'); }
check('settle over daily cap reverts DailyCapExceeded', capReverted);
report.rejections.dailyCap = { attemptedAmount: '4.60', dailySpentBefore: F(spentAfterPurchases), dailyCap: '5.00', verifyReason: capReason, settleReverted: capReverted };

log('== 6. Negative proof B: expired mandate ==');
const expTerms = { payTo: sellerKeys.newsagent.address, asset: tusdcAddress, amount: U('0.10').toString(), taskId: RUN_ID + '-expired-test' };
const expMandate = await b.buildMandate(expTerms, { validBefore: (await b.chainNow()) - 10 });
const expSig = await b.signMandate(expMandate);
const [expOk, expReason] = await gateway.verifyMandate(expMandate, expSig);
check('verifyMandate reports expired', expOk === false && expReason === 'expired', expReason);
let expReverted = false;
try { await gateway.connect(buyer).settle(expMandate, expSig); } catch (e) { expReverted = errorHas(e, 'Expired'); }
check('settle expired mandate reverts Expired', expReverted);
report.rejections.expired = { verifyReason: expReason, settleReverted: expReverted };

log('== 7. Recurring mandate: DataFeed subscription 0.10, max 7, interval 10s ==');
const rec = await b.buildRecurringMandate(sellerKeys.datafeed.address, U('0.10'), { maxExecutions: 7, intervalSeconds: 10 });
const recSig = await b.signRecurringMandate(rec);
const ex1 = await b.executeRecurring(rec, recSig);
log('  execution 1:', ex1.txHash);
// Interval is enforced on chain time (block.timestamp). Testnet mines ~2s
// blocks, so wait 15s to be safely past the 10s interval.
await sleep(NETWORK === 'testnet' ? 15_000 : 11_000);
const ex2 = await b.executeRecurring(rec, recSig);
log('  execution 2:', ex2.txHash);
const { recurringHash } = await import('./lib.mjs');
const recTypehash = await gateway.RECURRING_TYPEHASH();
const execCount = await gateway.recurringExecutions(recurringHash(rec, recTypehash));
check('recurring executed 2x', execCount === 2n, `count=${execCount}`);
report.recurring = {
  payee: 'datafeed', amount: '0.10', maxExecutions: 7, intervalSeconds: 10,
  executions: Number(execCount), txHashes: [ex1.txHash, ex2.txHash],
};

log('== 8. Assemble the morning market brief ==');
const bySeller = Object.fromEntries(report.purchases.map((p) => [p.seller, p.payload]));
const brief = {
  runId: RUN_ID, generatedAt: new Date().toISOString(),
  sections: {
    prices: bySeller.datafeed ?? null,
    headlines: bySeller.newsagent ?? null,
    analysis: bySeller.analyst ?? null,
  },
};
report.brief = brief;
check('brief has all 3 sections', Boolean(brief.sections.prices && brief.sections.headlines && brief.sections.analysis));
log('--- MARKET BRIEF (' + RUN_ID + ') ---');
if (brief.sections.prices) {
  log('PRICES [' + brief.sections.prices.source + ']:');
  for (const a of brief.sections.prices.assets) log(`  ${a.id}: $${a.usd} (${a.change24hPct}% / 24h)`);
}
if (brief.sections.headlines) {
  log('HEADLINES [' + brief.sections.headlines.source + ']:');
  for (const h of brief.sections.headlines.headlines) log('  - ' + h.title);
}
if (brief.sections.analysis) log('ANALYSIS: ' + brief.sections.analysis.note);
log('--- end of brief ---');

log('== 9. Final balances ==');
report.balances = {
  buyer: F(await tusdc.balanceOf(buyer.address)),
  datafeed: F(await tusdc.balanceOf(sellerKeys.datafeed.address)),
  newsagent: F(await tusdc.balanceOf(sellerKeys.newsagent.address)),
  analyst: F(await tusdc.balanceOf(sellerKeys.analyst.address)),
};
check('buyer spent 0.70 in demo', rawBalBefore.buyer - (await tusdc.balanceOf(buyer.address)) === U('0.70'), report.balances.buyer);
check('datafeed gained 0.30 in demo (0.10 + 2x recurring 0.10)', (await tusdc.balanceOf(sellerKeys.datafeed.address)) - rawBalBefore.datafeed === U('0.30'), report.balances.datafeed);
check('newsagent gained 0.15 in demo', (await tusdc.balanceOf(sellerKeys.newsagent.address)) - rawBalBefore.newsagent === U('0.15'), report.balances.newsagent);
check('analyst gained 0.25 in demo', (await tusdc.balanceOf(sellerKeys.analyst.address)) - rawBalBefore.analyst === U('0.25'), report.balances.analyst);

fs.mkdirSync(path.join(ROOT, 'demo'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'demo', 'demo-report.json'), JSON.stringify(report, null, 2));
log('report written to demo/demo-report.json');

await sellersHandle.stop();

console.log(`\nDEMO RESULT: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
