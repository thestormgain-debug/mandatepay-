// Deploy tUSDC + HSPGateway to HSK testnet (chain 133) or a local network.
// Usage: node scripts/deploy.mjs [testnet|localhost]  (default: testnet)
// Reads deployer key from keys/deployer.json. Writes deployments/<network>.json
// and updates agent/config.json with contract addresses.
import { ethers } from 'ethers';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const NETWORKS = {
  testnet: { rpc: 'https://testnet.hsk.xyz', chainId: 133, name: 'hsk-testnet' },
  localhost: { rpc: 'http://127.0.0.1:8545', chainId: 31337, name: 'localhost' },
};
const net = process.argv[2] || 'testnet';
const cfg = NETWORKS[net];
if (!cfg) throw new Error('unknown network ' + net);

const key = JSON.parse(fs.readFileSync(path.join(root, 'keys/deployer.json'), 'utf8'));
const provider = new ethers.JsonRpcProvider(cfg.rpc);
const wallet = new ethers.Wallet(key.privateKey, provider);
console.log('network:', cfg.name, 'chainId:', (await provider.getNetwork()).chainId);
console.log('deployer:', wallet.address, 'balance:', ethers.formatEther(await provider.getBalance(wallet.address)), 'tHSK');

async function deploy(name, ...args) {
  const artifact = JSON.parse(fs.readFileSync(path.join(root, 'artifacts', name + '.json'), 'utf8'));
  const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, wallet);
  const contract = await factory.deploy(...args);
  console.log(name, 'deploy tx:', contract.deploymentTransaction().hash);
  await contract.waitForDeployment();
  const addr = await contract.getAddress();
  console.log(name, 'deployed at:', addr);
  return { contract, address: addr };
}

const tusdc = await deploy('TestUSDC');
const gateway = await deploy('HSPGateway');

const out = {
  network: cfg.name,
  chainId: cfg.chainId,
  rpc: cfg.rpc,
  deployedAt: new Date().toISOString(),
  deployer: wallet.address,
  contracts: { TestUSDC: tusdc.address, HSPGateway: gateway.address },
  // Real HSK testnet USDC (EIP-3009, 6 decimals) — switch settlement token to this
  // once testnet USDC is obtained (no public faucet yet).
  realUSDC: '0x8FE3cB719Ee4410E236Cd6b72ab1fCDC06eF53c6',
  realUSDT: '0x372325443233fEbaC1F6998aC750276468c83CC6',
};
fs.mkdirSync(path.join(root, 'deployments'), { recursive: true });
fs.writeFileSync(path.join(root, 'deployments', net + '.json'), JSON.stringify(out, null, 2));

// Update agent config with addresses
const agentDir = path.join(root, 'agent');
fs.mkdirSync(agentDir, { recursive: true });
const configPath = path.join(agentDir, 'config.json');
let agentConfig = {};
if (fs.existsSync(configPath)) agentConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
agentConfig.network = cfg.name;
agentConfig.chainId = cfg.chainId;
agentConfig.rpc = cfg.rpc;
agentConfig.gateway = gateway.address;
agentConfig.token = tusdc.address; // mock tUSDC until real testnet USDC is obtained
agentConfig.realUSDC = out.realUSDC;
fs.writeFileSync(configPath, JSON.stringify(agentConfig, null, 2));
console.log('wrote deployments/' + net + '.json + agent/config.json');
