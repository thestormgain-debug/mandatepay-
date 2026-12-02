# Agent keys (NOT in the repo)

The agent wallets live in `keys/<name>.json` as `{"address": "0x…", "privateKey": "0x…"}`.
They are NEVER committed — see `.gitignore`.

You do not need to create them by hand: `node agent/demo.mjs` generates any
missing key file automatically on first run (fresh random wallets).

To generate them explicitly (fund the deployer + buyer with HSK testnet faucet tHSK and tUSDC before running on testnet):

```bash
node -e "const {ethers}=require(\"ethers\"); for (const n of [\"deployer\",\"buyer\",\"seller-data\",\"seller-news\",\"seller-analyst\"]) { const w=ethers.Wallet.createRandom(); require(\"fs\").writeFileSync(`keys/${n}.json`, JSON.stringify({address:w.address, privateKey:w.privateKey},null,2)); console.log(n, w.address); }"
```

Local demo needs no faucet: the demo deploys fresh contracts on a local Hardhat node and funds the agents itself.
