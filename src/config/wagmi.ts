import { http, createConfig } from 'wagmi'
import { injected, walletConnect } from 'wagmi/connectors'
import { kubMainnet } from './chains'

const projectId = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID as string | undefined

const connectors = [
  injected(),
  ...(projectId
    ? [
        walletConnect({
          projectId,
          showQrModal: true,
          metadata: {
            name: 'Verdant Realms Frontier',
            description: 'AI Arcade game on KUB Chain',
            url: typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173',
            icons: [],
          },
        }),
      ]
    : []),
]

export const config = createConfig({
  chains: [kubMainnet],
  connectors,
  transports: {
    [kubMainnet.id]: http(undefined, { batch: true }),
  },
  pollingInterval: 12_000,
})

declare module 'wagmi' {
  interface Register {
    config: typeof config
  }
}
