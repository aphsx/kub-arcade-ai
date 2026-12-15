import { NextResponse } from 'next/server'
import { createPublicClient, http } from 'viem'
import { ACTIVE_KUB_CHAIN } from '@/config/chains'
import { GAME_CONTRACTS, INDEX_TO_RARITY, VERDANT_RELIC_NFT_ABI } from '@/config/contracts'

const RARITY_LABEL: Record<string, string> = {
  common: 'Common',
  uncommon: 'Masterwork',
  rare: 'Rare',
  epic: 'Epic',
  mythic: 'Mythic',
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ tokenId: string }> },
) {
  const { tokenId: rawId } = await context.params
  if (!/^\d+$/.test(rawId)) {
    return NextResponse.json({ error: 'Invalid tokenId' }, { status: 400 })
  }

  const tokenId = BigInt(rawId)
  if (!GAME_CONTRACTS.RELIC_NFT) {
    return NextResponse.json(
      {
        name: `Verdant Relic #${rawId}`,
        description: 'Verdant Realms: Frontier on-chain RPG Relic NFT on KUB Chain.',
        image: 'https://kub-arcade-ai.vercel.app/favicon.svg',
      },
      { headers: { 'Cache-Control': 'public, s-maxage=30' } },
    )
  }

  try {
    const client = createPublicClient({
      chain: ACTIVE_KUB_CHAIN,
      transport: http(ACTIVE_KUB_CHAIN.rpcUrls.default.http[0]),
    })

    const relic = await client.readContract({
      address: GAME_CONTRACTS.RELIC_NFT,
      abi: VERDANT_RELIC_NFT_ABI,
      functionName: 'getRelic',
      args: [tokenId],
    })

    const rarityKey = INDEX_TO_RARITY[relic.rarity] || 'common'
    const displayName = `${relic.name}${relic.plusLevel > 0 ? ` +${relic.plusLevel}` : ''}`

    return NextResponse.json(
      {
        name: `${displayName} #${rawId}`,
        description: `Forged on ${ACTIVE_KUB_CHAIN.name} in Verdant Realms: Frontier. Tradeable P2P ERC-721 RPG Relic.`,
        image: 'https://kub-arcade-ai.vercel.app/favicon.svg',
        external_url: 'https://kub-arcade-ai.vercel.app',
        attributes: [
          { trait_type: 'Rarity', value: RARITY_LABEL[rarityKey] || 'Common' },
          { trait_type: 'Enhancement', value: `+${relic.plusLevel}` },
          { trait_type: 'ATK', display_type: 'number', value: Number(relic.atk) },
          { trait_type: 'DEF', display_type: 'number', value: Number(relic.def) },
          { trait_type: 'CRIT %', display_type: 'number', value: Number(relic.critBps) / 100 },
          { trait_type: 'Multishot', display_type: 'number', value: Number(relic.multishot) },
          { trait_type: 'Quality', value: relic.isFine ? 'Fine' : 'Standard' },
          { trait_type: 'Solana Blessed', value: relic.solanaBlessed ? 'Yes' : 'No' },
          { trait_type: 'Network', value: ACTIVE_KUB_CHAIN.name },
        ],
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120',
        },
      },
    )
  } catch {
    return NextResponse.json({ error: 'Token not found' }, { status: 404 })
  }
}
