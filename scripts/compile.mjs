// Compile contracts/*.sol with the npm solc package -> artifacts/<Name>.json {abi, bytecode}
import solc from 'solc';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const contractsDir = path.join(root, 'contracts');
const outDir = path.join(root, 'artifacts');
fs.mkdirSync(outDir, { recursive: true });

const sources = {};
for (const f of fs.readdirSync(contractsDir).filter((f) => f.endsWith('.sol'))) {
  sources[f] = { content: fs.readFileSync(path.join(contractsDir, f), 'utf8') };
}

const input = {
  language: 'Solidity',
  sources,
  settings: { optimizer: { enabled: true, runs: 200 }, outputSelection: { '*': { '*': ['abi', 'evm.bytecode'] } } },
};
const output = JSON.parse(solc.compile(JSON.stringify(input)));
if (output.errors) {
  for (const e of output.errors) {
    console.log(e.severity.toUpperCase(), e.formattedMessage);
    if (e.severity === 'error') process.exitCode = 1;
  }
}
if (process.exitCode) process.exit(process.exitCode);
for (const [file, contracts] of Object.entries(output.contracts)) {
  for (const [name, c] of Object.entries(contracts)) {
    const artifact = { contractName: name, sourceName: file, abi: c.abi, bytecode: '0x' + c.evm.bytecode.object };
    fs.writeFileSync(path.join(outDir, name + '.json'), JSON.stringify(artifact, null, 2));
    console.log('compiled', name, 'bytecode', (c.evm.bytecode.object.length / 2) | 0, 'bytes');
  }
}
