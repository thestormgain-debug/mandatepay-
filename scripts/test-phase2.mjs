// Phase 2 automated test: runs `node agent/demo.mjs` end-to-end against the
// local Hardhat node, then asserts on demo/demo-report.json.
// Usage: npx hardhat node (background) then: node scripts/test-phase2.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

let pass = 0, fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log('  PASS', name, extra); }
  else { fail++; console.log('  FAIL', name, extra); }
}

console.log('== Phase 2 test: run agent/demo.mjs ==');
const child = spawn('node', ['agent/demo.mjs'], { cwd: root, stdio: 'inherit' });
const code = await new Promise((resolve) => child.on('close', resolve));
check('demo exits 0', code === 0, 'exit=' + code);

const reportPath = path.join(root, 'demo', 'demo-report.json');
check('demo-report.json exists', fs.existsSync(reportPath));
if (!fs.existsSync(reportPath)) { console.log(`\nRESULT: ${pass} passed, ${fail} failed`); process.exit(1); }
const r = JSON.parse(fs.readFileSync(reportPath, 'utf8'));

check('3 purchases settled + delivered', r.purchases.length === 3 && r.purchases.every((p) => p.txHash && p.mandateHash && p.payload));
check('purchase sellers are datafeed/newsagent/analyst',
  ['datafeed', 'newsagent', 'analyst'].every((s) => r.purchases.some((p) => p.seller === s)));
check('purchase amounts 0.10/0.15/0.25',
  r.purchases.find((p) => p.seller === 'datafeed')?.amount === '0.1' &&
  r.purchases.find((p) => p.seller === 'newsagent')?.amount === '0.15' &&
  r.purchases.find((p) => p.seller === 'analyst')?.amount === '0.25');
check('purchase payloads carry a source label', r.purchases.every((p) => typeof p.payloadSource === 'string' && p.payloadSource.length > 0));
check('daily-cap rejection recorded + settle reverted',
  r.rejections.dailyCap.verifyReason === 'daily cap exceeded' && r.rejections.dailyCap.settleReverted === true);
check('expired rejection recorded + settle reverted',
  r.rejections.expired.verifyReason === 'expired' && r.rejections.expired.settleReverted === true);
check('recurring executed exactly 2x', r.recurring.executions === 2 && r.recurring.txHashes.length === 2);
check('brief has 3 sections', Boolean(r.brief?.sections?.prices && r.brief?.sections?.headlines && r.brief?.sections?.analysis));
check('final balances', r.balances.buyer === '9.3' && r.balances.datafeed === '0.3' && r.balances.newsagent === '0.15' && r.balances.analyst === '0.25',
  JSON.stringify(r.balances));
check('gateway + token addresses recorded', /^0x[0-9a-fA-F]{40}$/.test(r.gateway) && /^0x[0-9a-fA-F]{40}$/.test(r.token));

console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
