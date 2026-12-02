// MandatePay — shared agent library (buyer + sellers).
// EIP-712 mandate signing, Gateway interaction, policy helpers.
// Node 24 stdlib + ethers v6 only. No network calls to HSP official MCP
// (allowlist pending) — settlement goes through our self-implemented
// HSPGateway contract (see contracts/HSPGateway.sol).
import { ethers } from 'ethers';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');

export const GATEWAY_NAME = 'MandatePay HSP Gateway';
export const GATEWAY_VERSION = '1';

export const MANDATE_TYPES = {
  Mandate: [
    { name: 'payer', type: 'address' },
    { name: 'payee', type: 'address' },
    { name: 'token', type: 'address' },
    { name: 'amount', type: 'uint256' },
    { name: 'nonce', type: 'uint256' },
    { name: 'validAfter', type: 'uint256' },
    { name: 'validBefore', type: 'uint256' },
    { name: 'taskId', type: 'bytes32' },
    { name: 'policyHash', type: 'bytes32' },
    { name: 'dailyCap', type: 'uint256' },
  ],
};

export const RECURRING_TYPES = {
  RecurringMandate: [
    ...MANDATE_TYPES.Mandate,
    { name: 'maxExecutions', type: 'uint256' },
    { name: 'intervalSeconds', type: 'uint256' },
  ],
};

const coder = ethers.AbiCoder.defaultAbiCoder();

export function mandateHash(m, typehash) {
  return ethers.keccak256(coder.encode(
    ['bytes32', 'address', 'address', 'address', 'uint256', 'uint256', 'uint256', 'uint256', 'bytes32', 'bytes32', 'uint256'],
    [typehash, m.payer, m.payee, m.token, m.amount, m.nonce, m.validAfter, m.validBefore, m.taskId, m.policyHash, m.dailyCap]));
}

export function recurringHash(m, typehash) {
  return ethers.keccak256(coder.encode(
    ['bytes32', 'address', 'address', 'address', 'uint256', 'uint256', 'uint256', 'uint256', 'bytes32', 'bytes32', 'uint256', 'uint256', 'uint256'],
    [typehash, m.payer, m.payee, m.token, m.amount, m.nonce, m.validAfter, m.validBefore, m.taskId, m.policyHash, m.dailyCap, m.maxExecutions, m.intervalSeconds]));
}

export function loadKey(name) {
  const k = JSON.parse(fs.readFileSync(path.join(ROOT, 'keys', name + '.json'), 'utf8'));
  return k;
}

export function loadConfig() {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'agent', 'config.json'), 'utf8'));
}

export function loadPolicy() {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'agent', 'policy.json'), 'utf8'));
}

// Canonical policy hash: keccak256 of the policy JSON with sorted keys.
// The mandate commits to this hash, so a seller/gateway auditor can check
// the buyer really settled under the stated policy.
export function policyHashOf(policy) {
  const canon = JSON.stringify(policy, Object.keys(policy).sort());
  return ethers.keccak256(ethers.toUtf8Bytes(canon));
}

export function domainFor(gatewayAddress, chainId) {
  return { name: GATEWAY_NAME, version: GATEWAY_VERSION, chainId, verifyingContract: gatewayAddress };
}

export function getContracts(provider, config) {
  const tusdcAbi = JSON.parse(fs.readFileSync(path.join(ROOT, 'artifacts', 'TestUSDC.json'), 'utf8'));
  const gwAbi = JSON.parse(fs.readFileSync(path.join(ROOT, 'artifacts', 'HSPGateway.json'), 'utf8'));
  const tusdc = new ethers.Contract(config.token, tusdcAbi.abi, provider);
  const gateway = new ethers.Contract(config.gateway, gwAbi.abi, provider);
  return { tusdc, gateway, tusdcAbi, gwAbi };
}

export async function deployContracts(signer) {
  const tusdcAbi = JSON.parse(fs.readFileSync(path.join(ROOT, 'artifacts', 'TestUSDC.json'), 'utf8'));
  const gwAbi = JSON.parse(fs.readFileSync(path.join(ROOT, 'artifacts', 'HSPGateway.json'), 'utf8'));
  const tusdc = await new ethers.ContractFactory(tusdcAbi.abi, tusdcAbi.bytecode, signer).deploy();
  await tusdc.waitForDeployment();
  const gateway = await new ethers.ContractFactory(gwAbi.abi, gwAbi.bytecode, signer).deploy();
  await gateway.waitForDeployment();
  return { tusdc, gateway, tusdcAddress: await tusdc.getAddress(), gatewayAddress: await gateway.getAddress() };
}

export const U = (x) => ethers.parseUnits(String(x), 6);
export const F = (x) => ethers.formatUnits(x, 6);
export const now = () => Math.floor(Date.now() / 1000);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// JSON-safe copy of a mandate (all BigInt fields -> decimal strings).
// The seller side converts back with BigInt(...) where needed.
export function serializeMandate(m) {
  return Object.fromEntries(Object.entries(m).map(([k, v]) => [k, typeof v === 'bigint' ? v.toString() : v]));
}

// Chain clock: mandate validity is judged against block.timestamp, and a
// local Hardhat node drifts ahead of wall-clock time (each mined block is
// >= prev timestamp + 1s). Always base validAfter/validBefore on this.
export async function chainNow(provider) {
  const b = await provider.getBlock('latest');
  return Number(b.timestamp);
}

// Revert reason matcher: Hardhat/ethers nest revert data differently;
// search the whole serialized error for the custom-error selector.
export function errorHas(error, errorName) {
  const sel = ethers.id(errorName + '()').slice(0, 10);
  const hay = JSON.stringify(error, (k, v) => (typeof v === 'bigint' ? v.toString() : v));
  return hay.includes(sel);
}

export async function expectRevert(promise, errorName) {
  try {
    await promise;
    return { reverted: false, errorName: null };
  } catch (e) {
    return { reverted: errorHas(e, errorName), errorName, raw: String(e?.message || e).slice(0, 200) };
  }
}
