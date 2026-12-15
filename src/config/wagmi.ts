import { http, createConfig } from 'wagmi'
import { injected, walletConnect } from 'wagmi/connectors'
import { kubMainnet } from './chains'

export const WALLETCONNECT_PROJECT_ID =
  process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID || undefined

export function createWagmiConfig() {
  const connectors = [
    injected(),
    ...(typeof window !== 'undefined' && WALLETCONNECT_PROJECT_ID
      ? [
          walletConnect({
            projectId: WALLETCONNECT_PROJECT_ID,
            showQrModal: true,
            metadata: {
              name: 'KUB Arcade AI',
              description: 'AI Arcade game on KUB Chain',
              url: window.location.origin,
              icons: [],
            },
          }),
        ]
      : []),
  ]

  return createConfig({
    chains: [kubMainnet],
    connectors,
    transports: {
      [kubMainnet.id]: http(undefined, { batch: true }),
    },
    pollingInterval: 12_000,
    ssr: true,
  })
}

export type AppWagmiConfig = ReturnType<typeof createWagmiConfig>

declare module 'wagmi' {
  interface Register {
    config: AppWagmiConfig
  }
}
