require('@nomicfoundation/hardhat-toolbox')
const path = require('path')
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env.local') })

const rawKey = process.env.DEPLOYER_PRIVATE_KEY || process.env.PRIVATE_KEY || ''
const accounts = rawKey ? [rawKey.startsWith('0x') ? rawKey : `0x${rawKey}`] : []

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: '0.8.24',
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: 'istanbul', // REQUIRED for KUB Mainnet (no PUSH0 / MCOPY / TSTORE)
    },
  },
  networks: {
    hardhat: {
      hardfork: 'istanbul',
      chains: { 96: { hardforkHistory: { merge: 0 } } },
    },
    kubMainnet: {
      url: 'https://rpc.bitkubchain.io',
      chainId: 96,
      accounts,
    },
    kubTestnet: {
      url: 'https://rpc-testnet.bitkubchain.io',
      chainId: 25925,
      accounts,
    },
  },
  etherscan: {
    apiKey: { kubMainnet: 'no-api-key', kubTestnet: 'no-api-key' },
    customChains: [
      {
        network: 'kubMainnet',
        chainId: 96,
        urls: {
          apiURL: 'https://www.kubscan.com/api',
          browserURL: 'https://www.kubscan.com',
        },
      },
      {
        network: 'kubTestnet',
        chainId: 25925,
        urls: {
          apiURL: 'https://testnet.kubscan.com/api',
          browserURL: 'https://testnet.kubscan.com',
        },
      },
    ],
  },
}
