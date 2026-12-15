import { NextResponse } from 'next/server'
import { createPublicClient, http } from 'viem'
import { ACTIVE_KUB_CHAIN } from '@/config/chains'
import {
  GAME_CONTRACTS,
  INDEX_TO_RARITY,
  VERDANT_MARKETPLACE_ABI,
  VERDANT_RELIC_NFT_ABI,
} from '@/config/contracts'

export interface SerializedOnChainListing {
  listingId: string
  seller: string
  tokenId: string
  price: string
  currency: 'KUB' | 'USDT'
  relic: {
    templateId: number
    rarity: (typeof INDEX_TO_RARITY)[number]
    plusLevel: number
    atk: number
    def: number
    critBps: number
    multishot: number
    isFine: boolean
    solanaBlessed: boolean
    name: string
  }
}

export async function GET() {
  if (!GAME_CONTRACTS.MARKETPLACE || !GAME_CONTRACTS.RELIC_NFT) {
    return NextResponse.json(
      { configured: false, chainId: ACTIVE_KUB_CHAIN.id, listings: [] },
      { headers: { 'Cache-Control': 'public, s-maxage=15' } },
    )
  }

  try {
    const client = createPublicClient({
      chain: ACTIVE_KUB_CHAIN,
      transport: http(ACTIVE_KUB_CHAIN.rpcUrls.default.http[0], { batch: true }),
    })

    const rawListings = await client.readContract({
      address: GAME_CONTRACTS.MARKETPLACE,
      abi: VERDANT_MARKETPLACE_ABI,
      functionName: 'getActiveListings',
    })

    if (rawListings.length === 0) {
      return NextResponse.json(
        { configured: true, chainId: ACTIVE_KUB_CHAIN.id, listings: [] },
        { headers: { 'Cache-Control': 'public, s-maxage=10, stale-while-revalidate=20' } },
      )
    }

    const relicResults = await client.multicall({
      contracts: rawListings.map((l) => ({
        address: GAME_CONTRACTS.RELIC_NFT!,
        abi: VERDANT_RELIC_NFT_ABI,
        functionName: 'getRelic' as const,
        args: [l.tokenId] as const,
      })),
    })

    const listings: SerializedOnChainListing[] = []
    for (let i = 0; i < rawListings.length; i++) {
      const l = rawListings[i]
      const r = relicResults[i]
      if (r.status !== 'success') continue
      const relic = r.result
      listings.push({
        listingId: l.listingId.toString(),
        seller: l.seller,
        tokenId: l.tokenId.toString(),
        price: l.price.toString(),
        currency: l.currency === 1 ? 'USDT' : 'KUB',
        relic: {
          templateId: Number(relic.templateId),
          rarity: INDEX_TO_RARITY[relic.rarity] || 'common',
          plusLevel: Number(relic.plusLevel),
          atk: Number(relic.atk),
          def: Number(relic.def),
          critBps: Number(relic.critBps),
          multishot: Number(relic.multishot),
          isFine: relic.isFine,
          solanaBlessed: relic.solanaBlessed,
          name: relic.name,
        },
      })
    }

    return NextResponse.json(
      { configured: true, chainId: ACTIVE_KUB_CHAIN.id, listings },
      { headers: { 'Cache-Control': 'public, s-maxage=10, stale-while-revalidate=20' } },
    )
  } catch (err) {
    const message = err instanceof Error ? err.message : 'RPC read error'
    return NextResponse.json(
      { configured: true, chainId: ACTIVE_KUB_CHAIN.id, listings: [], error: message },
      { status: 502 },
    )
  }
}
