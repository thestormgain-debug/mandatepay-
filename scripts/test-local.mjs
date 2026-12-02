// Local end-to-end contract test against Hardhat Network (localhost:8545).
// Covers: mint/approve, EIP-712 mandate sign, verifyMandate, settle, receipt,
// replay-nonce rejection, expired-mandate rejection, daily-cap rejection,
// recurring mandate (3 executions with interval), EIP-3009 transferWithAuthorization.
// Usage: npx hardhat node  (in background)  then: node scripts/test-local.mjs
import { ethers } from 'ethers';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const provider = new ethers.JsonRpcProvider('http://127.0.0.1:8545');
const chainId = Number((await provider.getNetwork()).chainId);

let pass = 0, fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log('  PASS', name, extra); }
  else { fail++; console.log('  FAIL', name, extra); }
}
async function expectRevert(name, promise, errorName) {
  try { await promise; fail++; console.log('  FAIL', name, '(no revert)'); }
  catch (e) {
    // Revert data nests differently per error path (CALL_EXCEPTION vs -32000
    // "could not coalesce"); search the whole serialized error for the selector.
    const expected = errorName ? ethers.id(errorName + '()').slice(0, 10) : null;
    const hay = JSON.stringify(e, (k, v) => (typeof v === 'bigint' ? v.toString() : v));
    if (!expected || hay.includes(expected)) { pass++; console.log('  PASS', name, '->', errorName || '(reverted)'); }
    else { fail++; console.log('  FAIL', name, '-> revert data did not contain', expected); }
  }
}

// Contract hashes use abi.encode (not packed) — mirror hashMandate/hashRecurringMandate.
const coder = ethers.AbiCoder.defaultAbiCoder();
function mandateHash(m, typehash) {
  return ethers.keccak256(coder.encode(
    ['bytes32','address','address','address','uint256','uint256','uint256','uint256','bytes32','bytes32','uint256'],
    [typehash, m.payer, m.payee, m.token, m.amount, m.nonce, m.validAfter, m.validBefore, m.taskId, m.policyHash, m.dailyCap]));
}
function recurringHash(m, typehash) {
  return ethers.keccak256(coder.encode(
    ['bytes32','address','address','address','uint256','uint256','uint256','uint256','bytes32','bytes32','uint256','uint256','uint256'],
    [typehash, m.payer, m.payee, m.token, m.amount, m.nonce, m.validAfter, m.validBefore, m.taskId, m.policyHash, m.dailyCap, m.maxExecutions, m.intervalSeconds]));
}

const deployer = await provider.getSigner(0);
const buyer = ethers.Wallet.createRandom().connect(provider);
const sellerData = ethers.Wallet.createRandom().connect(provider);
const sellerNews = ethers.Wallet.createRandom().connect(provider);
// Fund the random wallets with local ETH for gas.
for (const w of [buyer, sellerData, sellerNews]) {
  await (await deployer.sendTransaction({ to: w.address, value: ethers.parseEther('1') })).wait();
}

const tusdcAbi = JSON.parse(fs.readFileSync(path.join(root, 'artifacts/TestUSDC.json'), 'utf8'));
const gwAbi = JSON.parse(fs.readFileSync(path.join(root, 'artifacts/HSPGateway.json'), 'utf8'));

const tusdc = await new ethers.ContractFactory(tusdcAbi.abi, tusdcAbi.bytecode, deployer).deploy();
await tusdc.waitForDeployment();
const gateway = await new ethers.ContractFactory(gwAbi.abi, gwAbi.bytecode, deployer).deploy();
await gateway.waitForDeployment();
const tusdcAddr = await tusdc.getAddress();
const gwAddr = await gateway.getAddress();
console.log('tUSDC:', tusdcAddr, '| gateway:', gwAddr, '| chain:', chainId);

const U = (x) => ethers.parseUnits(x, 6);
const F = (x) => ethers.formatUnits(x, 6);

// Fund buyer with 10 tUSDC + approve gateway
await (await tusdc.mint(buyer.address, U('10'))).wait();
await (await tusdc.connect(buyer).approve(gwAddr, ethers.MaxUint256)).wait();
check('buyer funded 10 tUSDC', (await tusdc.balanceOf(buyer.address)) === U('10'));

const domain = { name: 'MandatePay HSP Gateway', version: '1', chainId, verifyingContract: gwAddr };
const mandateTypes = {
  Mandate: [
    { name: 'payer', type: 'address' }, { name: 'payee', type: 'address' }, { name: 'token', type: 'address' },
    { name: 'amount', type: 'uint256' }, { name: 'nonce', type: 'uint256' },
    { name: 'validAfter', type: 'uint256' }, { name: 'validBefore', type: 'uint256' },
    { name: 'taskId', type: 'bytes32' }, { name: 'policyHash', type: 'bytes32' }, { name: 'dailyCap', type: 'uint256' },
  ],
};
const now = () => Math.floor(Date.now() / 1000);
const base = {
  payer: buyer.address, token: tusdcAddr, validAfter: now() - 60, validBefore: now() + 3600,
  taskId: ethers.id('task-1'), policyHash: ethers.id('policy-v1'), dailyCap: U('5'),
};
async function signMandate(m) {
  return buyer.signTypedData(domain, mandateTypes, m);
}

// 1. Happy path: 0.10 to seller-data
const m1 = { ...base, payee: sellerData.address, amount: U('0.10'), nonce: 1 };
const sig1 = await signMandate(m1);
const [ok1, reason1] = await gateway.verifyMandate(m1, sig1);
check('verifyMandate happy path ok', ok1 === true, reason1);
const tx1 = await gateway.connect(deployer).settle(m1, sig1);
const rc1 = await tx1.wait();
check('settle emits SettlementReceipt', rc1.logs.some((l) => { try { return gateway.interface.parseLog(l)?.name === 'SettlementReceipt'; } catch { return false; } }));
check('seller-data received 0.10', (await tusdc.balanceOf(sellerData.address)) === U('0.10'));
check('receipt stored on-chain', (await gateway.receipts(mandateHash(m1, await gateway.MANDATE_TYPEHASH()))).amount === U('0.10'));
check('dailySpent 0.10', (await gateway.dailySpent(buyer.address, tusdcAddr, Math.floor(now() / 86400))) === U('0.10'));

// 2. Replay same mandate -> NonceUsed
await expectRevert('replay mandate reverts', gateway.connect(deployer).settle(m1, sig1), 'NonceUsed');

// 3. Expired mandate -> Expired
const mExp = { ...base, payee: sellerNews.address, amount: U('0.15'), nonce: 2, validBefore: now() - 10 };
const sigExp = await signMandate(mExp);
await expectRevert('expired mandate reverts', gateway.connect(deployer).settle(mExp, sigExp), 'Expired');
const [okExp, reasonExp] = await gateway.verifyMandate(mExp, sigExp);
check('verifyMandate reports expired', okExp === false && reasonExp === 'expired', reasonExp);

// 4. Daily cap: spend 4.90 more (total 5.00), then 0.10 more must fail
const m2 = { ...base, payee: sellerNews.address, amount: U('4.90'), nonce: 3 };
await (await gateway.connect(deployer).settle(m2, await signMandate(m2))).wait();
check('dailySpent now 5.00', (await gateway.dailySpent(buyer.address, tusdcAddr, Math.floor(now() / 86400))) === U('5'));
const m3 = { ...base, payee: sellerNews.address, amount: U('0.10'), nonce: 4 };
await expectRevert('over daily cap reverts', gateway.connect(deployer).settle(m3, await signMandate(m3)), 'DailyCapExceeded');
const [okCap, reasonCap] = await gateway.verifyMandate(m3, await signMandate(m3));
check('verifyMandate reports daily cap', okCap === false && reasonCap === 'daily cap exceeded', reasonCap);

// 5. Recurring mandate: 0.10 x3, interval 60s, dailyCap 5 (fresh day? same day — cap already hit!)
// Use a NEW buyer wallet with fresh daily budget for the recurring test.
const buyer2 = ethers.Wallet.createRandom().connect(provider);
await (await deployer.sendTransaction({ to: buyer2.address, value: ethers.parseEther('1') })).wait();
await (await tusdc.mint(buyer2.address, U('10'))).wait();
await (await tusdc.connect(buyer2).approve(gwAddr, ethers.MaxUint256)).wait();
const recTypes = {
  RecurringMandate: [
    { name: 'payer', type: 'address' }, { name: 'payee', type: 'address' }, { name: 'token', type: 'address' },
    { name: 'amount', type: 'uint256' }, { name: 'nonce', type: 'uint256' },
    { name: 'validAfter', type: 'uint256' }, { name: 'validBefore', type: 'uint256' },
    { name: 'taskId', type: 'bytes32' }, { name: 'policyHash', type: 'bytes32' }, { name: 'dailyCap', type: 'uint256' },
    { name: 'maxExecutions', type: 'uint256' }, { name: 'intervalSeconds', type: 'uint256' },
  ],
};
const rec = {
  payer: buyer2.address, payee: sellerData.address, token: tusdcAddr, amount: U('0.10'), nonce: 1,
  validAfter: now() - 60, validBefore: now() + 3600, taskId: ethers.id('sub-datafeed'),
  policyHash: ethers.id('policy-v1'), dailyCap: U('5'), maxExecutions: 3, intervalSeconds: 60,
};
const recSig = await buyer2.signTypedData(domain, recTypes, rec);
await (await gateway.connect(deployer).settleRecurring(rec, recSig)).wait();
check('recurring exec 1 ok', (await tusdc.balanceOf(sellerData.address)) === U('0.20'));
await expectRevert('recurring too-early reverts', gateway.connect(deployer).settleRecurring(rec, recSig), 'IntervalNotElapsed');
await provider.send('evm_increaseTime', [61]); await provider.send('evm_mine', []);
await (await gateway.connect(deployer).settleRecurring(rec, recSig)).wait();
await provider.send('evm_increaseTime', [61]); await provider.send('evm_mine', []);
await (await gateway.connect(deployer).settleRecurring(rec, recSig)).wait();
check('recurring exec count 3', (await gateway.recurringExecutions(recurringHash(rec, await gateway.RECURRING_TYPEHASH()))) === 3n);
await expectRevert('recurring 4th reverts', gateway.connect(deployer).settleRecurring(rec, recSig), 'MaxExecutionsReached');

// 6. EIP-3009 transferWithAuthorization on tUSDC
const authTypes = {
  TransferWithAuthorization: [
    { name: 'from', type: 'address' }, { name: 'to', type: 'address' }, { name: 'value', type: 'uint256' },
    { name: 'validAfter', type: 'uint256' }, { name: 'validBefore', type: 'uint256' }, { name: 'nonce', type: 'bytes32' },
  ],
};
const authDomain = { name: 'Test USDC', version: '1', chainId, verifyingContract: tusdcAddr };
const auth = { from: buyer2.address, to: sellerNews.address, value: U('0.25'), validAfter: 0, validBefore: now() + 3600, nonce: ethers.id('auth-1') };
const authSig = await buyer2.signTypedData(authDomain, authTypes, auth);
const { v, r, s } = ethers.Signature.from(authSig);
await (await tusdc.connect(deployer).transferWithAuthorization(auth.from, auth.to, auth.value, auth.validAfter, auth.validBefore, auth.nonce, v, r, s)).wait();
check('EIP-3009 transfer ok', (await tusdc.balanceOf(sellerNews.address)) === U('5.15'));

console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
