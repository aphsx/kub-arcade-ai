import { createConfig, createStorage, fallback, http } from 'wagmi'
import { injected, walletConnect } from 'wagmi/connectors'
import {
  ACTIVE_KUB_CHAIN,
  KUB_MAINNET_ID,
  KUB_MAINNET_RPC_FALLBACK,
  KUB_MAINNET_RPC_PRIMARY,
  KUB_TESTNET_ID,
  KUB_TESTNET_RPC,
  kubMainnet,
  kubTestnet,
} from './chains'

export const WALLETCONNECT_PROJECT_ID =
  process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID?.trim() || undefined

function createSafeLocalStorage() {
  if (typeof window === 'undefined') return undefined
  return {
    getItem(key: string): string | null {
      try {
        return window.localStorage.getItem(key)
      } catch {
        return null
      }
    },
    setItem(key: string, value: string): void {
      try {
        window.localStorage.setItem(key, value)
      } catch {
        // Ignore storage quota / private mode errors
      }
    },
    removeItem(key: string): void {
      try {
        window.localStorage.removeItem(key)
      } catch {
        // Ignore storage errors
      }
    },
  }
}

export function createWagmiConfig() {
  const appOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://kub-arcade-ai.vercel.app'

  const connectors = [
    injected({ shimDisconnect: true }),
    ...(WALLETCONNECT_PROJECT_ID
      ? [
          walletConnect({
            projectId: WALLETCONNECT_PROJECT_ID,
            showQrModal: true,
            customStoragePrefix: 'kubwallet',
            metadata: {
              name: 'Verdant Realms: Frontier',
              description: '3D Fantasy Open-World ARPG & NFT Marketplace on KUB Chain',
              url: appOrigin,
              icons: [`${appOrigin}/favicon.svg`],
            },
          }),
        ]
      : []),
  ]

  const kubMainnetTransport = fallback(
    [
      http(KUB_MAINNET_RPC_PRIMARY, { batch: true, retryCount: 1 }),
      http(KUB_MAINNET_RPC_FALLBACK, { batch: true, retryCount: 1 }),
    ],
    { rank: false },
  )

  const kubTestnetTransport = http(KUB_TESTNET_RPC, { batch: true, retryCount: 1 })

  const chains =
    ACTIVE_KUB_CHAIN.id === KUB_TESTNET_ID
      ? ([kubTestnet, kubMainnet] as const)
      : ([kubMainnet] as const)

  return createConfig({
    chains,
    connectors,
    transports: {
      [KUB_MAINNET_ID]: kubMainnetTransport,
      [KUB_TESTNET_ID]: kubTestnetTransport,
    },
    pollingInterval: 12_000, // Public KUB RPC bans noisy polling (Cloudflare 403 error 1006)
    storage: createStorage({
      storage: createSafeLocalStorage(),
      key: 'verdant-realms.wagmi',
    }),
    ssr: true,
    multiInjectedProviderDiscovery: true, // Auto-discovers MetaMask, Rabby, OKX, KUB Wallet (EIP-6963)
  })
}

export type AppWagmiConfig = ReturnType<typeof createWagmiConfig>

declare module 'wagmi' {
  interface Register {
    config: AppWagmiConfig
  }
}
