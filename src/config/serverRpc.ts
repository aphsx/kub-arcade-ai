import { createPublicClient, fallback, http } from 'viem'
import { ACTIVE_KUB_CHAIN } from '@/config/chains'

/**
 * One read-only RPC client per server instance for the API routes (listings, tx feed, NFT
 * metadata). Reused across requests so connections stay warm, and it falls back to the
 * chain's second public RPC like the browser's wagmi transport (`config/wagmi.ts`).
 */
function createServerClient() {
  const transports = ACTIVE_KUB_CHAIN.rpcUrls.default.http.map((url) => http(url, { batch: true }))
  return createPublicClient({
    chain: ACTIVE_KUB_CHAIN,
    transport: transports.length > 1 ? fallback(transports, { rank: false }) : transports[0],
  })
}

let serverClient: ReturnType<typeof createServerClient> | null = null

export function getServerPublicClient(): ReturnType<typeof createServerClient> {
  if (!serverClient) serverClient = createServerClient()
  return serverClient
}
