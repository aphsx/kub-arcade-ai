import { createConfig, createStorage, fallback, http } from 'wagmi'
import { injected, walletConnect } from 'wagmi/connectors'
import {
  KUB_MAINNET_ID,
  KUB_MAINNET_RPC_FALLBACK,
  KUB_MAINNET_RPC_PRIMARY,
  kubMainnet,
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

  return createConfig({
    chains: [kubMainnet] as const,
    connectors,
    transports: {
      [KUB_MAINNET_ID]: kubMainnetTransport,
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

// Module-level singleton: React StrictMode double-invokes the useState
// initializer in dev, which would otherwise construct two wagmi configs and
// init WalletConnect Core twice ("already initialized" + "Restore will override"
// console errors that surface as dev-overlay issues).
let sharedWagmiConfig: AppWagmiConfig | null = null
export function getWagmiConfig(): AppWagmiConfig {
  if (!sharedWagmiConfig) sharedWagmiConfig = createWagmiConfig()
  return sharedWagmiConfig
}

declare module 'wagmi' {
  interface Register {
    config: AppWagmiConfig
  }
}
