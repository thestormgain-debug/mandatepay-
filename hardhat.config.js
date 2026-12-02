// Minimal Hardhat config — used ONLY for the local test network (npx hardhat node).
// Contract compilation is done by scripts/compile.mjs (npm solc), not Hardhat.
/** @type import('hardhat/config').HardhatUserConfig */
export default {
  solidity: '0.8.20',
  networks: {
    hardhat: { type: 'edr-simulated', chainId: 31337 },
  },
};
