// MandatePay — 1 manual settle on HSK testnet (chain 133).
// Verifies the deployed tUSDC + HSPGateway end-to-end at contract level:
// mint -> approve -> build EIP-712 mandate -> verifyMandate -> settle ->
// on-chain receipt check. Run AFTER: node scripts/deploy.mjs testnet
// Usage: node scripts/settle-manual-testnet.mjs
// Writes the result into deployments/testnet.json under `manualSettle`.
import { ethers } from 'ethers';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, loadKey, getContracts, mandateHash, U, F } from '../agent/lib.mjs';
import { Buyer } from '../agent/buyer.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const depPath = path.join(ROOT, 'deployments', 'testnet.json');
if (!fs.existsSync(depPath)) {
  console.error('deployments/testnet.json not found — deploy first: node scripts/deploy.mjs testnet');
  process.exit(1);
}
const dep = JSON.parse(fs.readFileSync(depPath, 'utf8'));
const config = {
  network: dep.network, chainId: dep.chainId, rpc: dep.rpc,
  gateway: dep.contracts.HSPGateway, token: dep.contracts.TestUSDC,
  realUSDC: dep.realUSDC,
};
// Policy bound to the testnet deployment (same values the demo writes).
const sellerKeys = {
  datafeed: loadKey('seller-data'),
  newsagent: loadKey('seller-news'),
  analyst: loadKey('seller-analyst'),
};
const policy = {
  version: 1,
  maxPerTx: '0.50',
  dailyCap: '5.00',
  allowedTokens: [config.token],
  allowedSellers: [sellerKeys.datafeed.address, sellerKeys.newsagent.address, sellerKeys.analyst.address],
  maxTermsTtlSeconds: 600,
  mandateTtlSeconds: 300,
};
fs.writeFileSync(path.join(ROOT, 'agent', 'policy.json'), JSON.stringify(policy, null, 2));
fs.writeFileSync(path.join(ROOT, 'agent', 'config.json'), JSON.stringify(config, null, 2));

const provider = new ethers.JsonRpcProvider(config.rpc);
const { tusdc, gateway } = getContracts(provider, config);
const buyerKey = loadKey('buyer');
const buyerWallet = new ethers.Wallet(buyerKey.privateKey, provider);

console.log('network: hsk-testnet (133)  gateway:', config.gateway);
console.log('token (tUSDC):', config.token);
console.log('buyer:', buyerWallet.address, ' gas:', ethers.formatEther(await provider.getBalance(buyerWallet.address)), 'tHSK');

// 1. Mint 1 tUSDC to buyer (open mint on testnet) + approve gateway.
const balBefore = await tusdc.balanceOf(buyerWallet.address);
if (balBefore < U('1')) {
  const tx = await tusdc.connect(buyerWallet).mint(buyerWallet.address, U('1') - balBefore);
  await tx.wait();
  console.log('minted', F(U('1') - balBefore), 'tUSDC to buyer, tx', tx.hash);
}
if ((await tusdc.allowance(buyerWallet.address, config.gateway)) < U('1')) {
  const tx = await tusdc.connect(buyerWallet).approve(config.gateway, ethers.MaxUint256);
  await tx.wait();
  console.log('buyer approved gateway, tx', tx.hash);
}
console.log('buyer tUSDC balance:', F(await tusdc.balanceOf(buyerWallet.address)));

// 2. Build + sign a 0.10 tUSDC mandate to seller-data.
const b = new Buyer(config, policy);
b.nonce = Math.floor(Date.now() / 1000); // run-unique nonce base
const terms = {
  payTo: sellerKeys.datafeed.address,
  asset: config.token,
  amount: U('0.10').toString(),
  taskId: 'manual-testnet-1',
};
const mandate = await b.buildMandate(terms);
const sig = await b.signMandate(mandate);
const [ok, reason] = await gateway.verifyMandate(mandate, sig);
console.log('verifyMandate:', ok, JSON.stringify(reason));
if (!ok) { console.error('mandate rejected by gateway:', reason); process.exit(1); }

// 3. Settle on-chain.
const { txHash, blockNumber, mandateHash: settledHash } = await b.settle(mandate, sig);
console.log('settle tx:', txHash, 'block:', blockNumber);
const typehash = await gateway.MANDATE_TYPEHASH();
const hash = mandateHash(mandate, typehash);
console.log('mandateHash:', hash, '(settle log:', settledHash + ')');

// 4. Verify the receipt on-chain.
const receipt = await gateway.receipts(hash);
console.log('receipt on-chain: payer', receipt.payer, 'payee', receipt.payee,
  'token', receipt.token, 'amount', F(receipt.amount), 'tUSDC, block', Number(receipt.blockNumber));
if (receipt.amount !== U('0.10')) throw new Error('receipt amount mismatch');
if (receipt.payee.toLowerCase() !== sellerKeys.datafeed.address.toLowerCase()) throw new Error('receipt payee mismatch');
if (receipt.payer.toLowerCase() !== buyerWallet.address.toLowerCase()) throw new Error('receipt payer mismatch');
console.log('MANUAL SETTLE OK — receipt verified on-chain');

dep.manualSettle = {
  txHash, blockNumber, mandateHash: hash,
  payer: buyerWallet.address, payee: sellerKeys.datafeed.address,
  token: config.token, amount: '0.10',
  verifiedAt: new Date().toISOString(),
};
fs.writeFileSync(depPath, JSON.stringify(dep, null, 2));
console.log('recorded in deployments/testnet.json under manualSettle');
