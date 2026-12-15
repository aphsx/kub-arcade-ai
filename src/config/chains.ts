import { defineChain } from 'viem'

export const KUB_MAINNET_ID = 96 as const
export const KUB_TESTNET_ID = 25925 as const

export const KUB_MAINNET_RPC_PRIMARY = 'https://rpc.bitkubchain.io'
export const KUB_MAINNET_RPC_FALLBACK = 'https://rpc.kubchain.io'
export const KUB_TESTNET_RPC = 'https://rpc-testnet.bitkubchain.io'

export const MULTICALL3_ADDRESS = '0xcA11bde05977b3631167028862bE2a173976CA11' as const

/** EIP-6963 RDNS for the official KUB Wallet in-app browser provider. */
export const KUB_WALLET_RDNS = 'com.kubwallet'

export const kubMainnet = defineChain({
  id: KUB_MAINNET_ID,
  name: 'KUB Mainnet',
  nativeCurrency: { name: 'KUB', symbol: 'KUB', decimals: 18 },
  rpcUrls: {
    default: { http: [KUB_MAINNET_RPC_PRIMARY, KUB_MAINNET_RPC_FALLBACK] },
  },
  blockExplorers: {
    default: { name: 'KubScan', url: 'https://www.kubscan.com' },
  },
  contracts: {
    multicall3: {
      address: MULTICALL3_ADDRESS,
    },
  },
  fees: {
    baseFeeMultiplier: 1,
  },
})

/** Dev / MetaMask only — KUB Wallet over WalletConnect supports Mainnet (96) only. */
export const kubTestnet = defineChain({
  id: KUB_TESTNET_ID,
  name: 'KUB Testnet',
  nativeCurrency: { name: 'tKUB', symbol: 'tKUB', decimals: 18 },
  rpcUrls: {
    default: { http: [KUB_TESTNET_RPC] },
  },
  blockExplorers: {
    default: { name: 'KubScan Testnet', url: 'https://testnet.kubscan.com' },
  },
  contracts: {
    multicall3: {
      address: MULTICALL3_ADDRESS,
    },
  },
  testnet: true,
  fees: {
    baseFeeMultiplier: 1,
  },
})

export const KUB_NETWORK =
  process.env.NEXT_PUBLIC_KUB_NETWORK === 'testnet' ? 'testnet' : 'mainnet'

/** Target chain for the app — defaults to KUB Mainnet (96) per hackathon submission rules. */
export const ACTIVE_KUB_CHAIN = KUB_NETWORK === 'testnet' ? kubTestnet : kubMainnet

export const IS_KUB_MAINNET = ACTIVE_KUB_CHAIN.id === KUB_MAINNET_ID

export function getKubScanBaseUrl(chainId: number = ACTIVE_KUB_CHAIN.id): string {
  return chainId === KUB_TESTNET_ID ? 'https://testnet.kubscan.com' : 'https://www.kubscan.com'
}

export function getKubScanTxUrl(txHash: string, chainId?: number): string {
  return `${getKubScanBaseUrl(chainId)}/tx/${txHash}`
}

export function getKubScanAddressUrl(address: string, chainId?: number): string {
  return `${getKubScanBaseUrl(chainId)}/address/${address}`
}
