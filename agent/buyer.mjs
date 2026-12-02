// MandatePay — buyer agent ("Raka", the Payment Agent).
// Flow per purchase: GET seller /service -> HTTP 402 terms -> policy check
// -> sign EIP-712 Payment Mandate -> settle via HSPGateway -> POST /claim
// with the mandate -> seller verifies the on-chain receipt -> delivers.
// Also: recurring mandates (subscriptions) via settleRecurring.
import { ethers } from 'ethers';
import {
  loadConfig, loadKey, loadPolicy, getContracts, policyHashOf,
  domainFor, MANDATE_TYPES, RECURRING_TYPES, U, F, chainNow, serializeMandate,
} from './lib.mjs';

export class Buyer {
  constructor(config, policy) {
    this.config = config;
    this.policy = policy;
    this.provider = new ethers.JsonRpcProvider(config.rpc);
    const key = loadKey('buyer');
    this.wallet = new ethers.Wallet(key.privateKey, this.provider);
    const { tusdc, gateway } = getContracts(this.provider, config);
    this.tusdc = tusdc;
    this.gateway = gateway;
    this.domain = domainFor(config.gateway, config.chainId);
    this.policyHash = policyHashOf(policy);
    this.nonce = 0; // one-off mandate nonces, incremented per signed mandate
    this.recurringNonce = 1000; // separate range for recurring mandates
  }

  static async create() {
    const config = loadConfig();
    const policy = loadPolicy();
    return new Buyer(config, policy);
  }

  nextNonce() { return ++this.nonce; }
  nextRecurringNonce() { return ++this.recurringNonce; }

  // Policy engine: per-tx cap, daily cap (local view), token + seller allowlists.
  // Returns { ok, reason }. The Gateway enforces the same caps on-chain as
  // the last line of defence (demo proves it with a bypassed policy).
  checkPolicy(terms) {
    const p = this.policy;
    if (BigInt(terms.amount) > U(p.maxPerTx)) return { ok: false, reason: `amount ${F(terms.amount)} exceeds per-tx cap ${p.maxPerTx}` };
    if (terms.asset.toLowerCase() !== p.allowedTokens[0].toLowerCase()) return { ok: false, reason: `token ${terms.asset} not in allowlist` };
    if (!p.allowedSellers.some((a) => a.toLowerCase() === terms.payTo.toLowerCase())) return { ok: false, reason: `seller ${terms.payTo} not in allowlist` };
    if (terms.maxTimeoutSeconds > p.maxTermsTtlSeconds) return { ok: false, reason: 'terms TTL too long' };
    return { ok: true, reason: '' };
  }

  async requestTerms(serviceUrl, taskId) {
    const r = await fetch(`${serviceUrl}/service?task=${encodeURIComponent(taskId)}`);
    if (r.status !== 402) throw new Error(`expected HTTP 402 from seller, got ${r.status}`);
    const body = await r.json();
    const terms = body.accepts?.[0];
    if (!terms) throw new Error('seller 402 carried no payment terms');
    return terms;
  }

  async chainNow() { return chainNow(this.provider); }

  async buildMandate(terms, { validAfter, validBefore } = {}) {
    const t = await this.chainNow(); // chain clock, not wall clock (see lib.mjs)
    return {
      payer: this.wallet.address,
      payee: terms.payTo,
      token: terms.asset,
      amount: BigInt(terms.amount),
      nonce: this.nextNonce(),
      validAfter: validAfter ?? t - 60,
      validBefore: validBefore ?? t + 300,
      taskId: ethers.id('task:' + terms.taskId),
      policyHash: this.policyHash,
      dailyCap: U(this.policy.dailyCap),
    };
  }

  async signMandate(m) {
    return this.wallet.signTypedData(this.domain, MANDATE_TYPES, m);
  }

  async settle(m, sig) {
    const tx = await this.gateway.connect(this.wallet).settle(m, sig);
    const rc = await tx.wait();
    const log = rc.logs.map((l) => { try { return this.gateway.interface.parseLog(l); } catch { return null; } })
      .find((p) => p?.name === 'SettlementReceipt');
    return { txHash: tx.hash, blockNumber: rc.blockNumber, mandateHash: log?.args?.mandateHash };
  }

  // Full purchase: 402 -> policy -> mandate -> settle -> claim.
  async buy(serviceUrl, taskId) {
    const terms = await this.requestTerms(serviceUrl, taskId);
    const policy = this.checkPolicy(terms);
    if (!policy.ok) return { settled: false, terms, rejectedBy: 'buyer-policy', reason: policy.reason };
    const mandate = await this.buildMandate(terms);
    const sig = await this.signMandate(mandate);
    const [ok, reason] = await this.gateway.verifyMandate(mandate, sig);
    if (!ok) return { settled: false, terms, mandate, rejectedBy: 'gateway-verify', reason };
    const settle = await this.settle(mandate, sig);
    const claimRes = await fetch(`${serviceUrl}/claim`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ mandate: serializeMandate(mandate), signature: sig }),
    });
    if (claimRes.status !== 200) {
      const err = await claimRes.json().catch(() => ({}));
      return { settled: true, terms, mandate, signature: sig, ...settle, delivered: false, claimError: err };
    }
    const claim = await claimRes.json();
    return { settled: true, terms, mandate, signature: sig, ...settle, delivered: true, payload: claim.payload, mandateHash: claim.mandateHash };
  }

  // ---------- Recurring mandate (subscription) ----------
  async buildRecurringMandate(payee, amount, { maxExecutions, intervalSeconds, validDays = 7 } = {}) {
    const t = await this.chainNow(); // chain clock, not wall clock (see lib.mjs)
    return {
      payer: this.wallet.address,
      payee,
      token: this.config.token,
      amount: BigInt(amount),
      nonce: this.nextRecurringNonce(),
      validAfter: t - 60,
      validBefore: t + validDays * 86400,
      taskId: ethers.id('sub:' + payee.slice(0, 10) + ':' + Date.now()),
      policyHash: this.policyHash,
      dailyCap: U(this.policy.dailyCap),
      maxExecutions,
      intervalSeconds,
    };
  }

  async signRecurringMandate(m) {
    return this.wallet.signTypedData(this.domain, RECURRING_TYPES, m);
  }

  async executeRecurring(m, sig) {
    const tx = await this.gateway.connect(this.wallet).settleRecurring(m, sig);
    const rc = await tx.wait();
    return { txHash: tx.hash, blockNumber: rc.blockNumber };
  }
}
