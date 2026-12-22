import { NextResponse } from 'next/server'
import { parseAbiItem, type GetLogsReturnType } from 'viem'
import { ACTIVE_KUB_CHAIN, getKubScanTxUrl } from '@/config/chains'
import { getServerPublicClient } from '@/config/serverRpc'
import { GAME_CONTRACTS } from '@/config/contracts'

export interface SerializedMarketTx {
  txHash: string
  blockNumber: string
  kind: 'LISTED' | 'SOLD' | 'CANCELLED' | 'BOSS_SEAL'
  listingId?: string
  tokenId?: string
  seller?: string
  buyer?: string
  price?: string
  currency: 'KUB' | 'USDT'
  explorerUrl: string
}

const EV_LISTED = parseAbiItem(
  'event ItemListed(uint256 indexed listingId, address indexed seller, uint256 indexed tokenId, uint256 price, uint8 currency)',
)
const EV_SOLD = parseAbiItem(
  'event ItemSold(uint256 indexed listingId, address indexed buyer, address indexed seller, uint256 tokenId, uint256 price, uint8 currency, uint256 fee)',
)
const EV_CANCELLED = parseAbiItem(
  'event ListingCancelled(uint256 indexed listingId, address indexed seller, uint256 tokenId)',
)
const EV_BOSS_SEAL = parseAbiItem(
  'event BossSealPurchased(address indexed player, uint256 priceUsdt, uint256 totalPurchased)',
)

export async function GET() {
  if (!GAME_CONTRACTS.MARKETPLACE) {
    return NextResponse.json(
      { configured: false, chainId: ACTIVE_KUB_CHAIN.id, txs: [] },
      { headers: { 'Cache-Control': 'public, s-maxage=10' } },
    )
  }

  try {
    const client = getServerPublicClient()

    const latest = await client.getBlockNumber()
    // KUB ~5s block time -> 40,000 blocks covers ~55 hours (more than full hackathon window)
    const fromBlock = latest > 40_000n ? latest - 40_000n : 0n
    const address = GAME_CONTRACTS.MARKETPLACE

    // One eth_getLogs for all four events (topic0 OR) instead of four scans of the same range
    const logs = await client.getLogs({
      address,
      events: [EV_LISTED, EV_SOLD, EV_CANCELLED, EV_BOSS_SEAL],
      fromBlock,
      toBlock: latest,
    })
    // Same per-event lists (and decoded args) the four separate calls returned
    const listedLogs = logs.filter((l) => l.eventName === 'ItemListed') as unknown as GetLogsReturnType<typeof EV_LISTED>
    const soldLogs = logs.filter((l) => l.eventName === 'ItemSold') as unknown as GetLogsReturnType<typeof EV_SOLD>
    const cancelledLogs = logs.filter((l) => l.eventName === 'ListingCancelled') as unknown as GetLogsReturnType<
      typeof EV_CANCELLED
    >
    const sealLogs = logs.filter((l) => l.eventName === 'BossSealPurchased') as unknown as GetLogsReturnType<
      typeof EV_BOSS_SEAL
    >

    const rows: Array<SerializedMarketTx & { _sortBlock: bigint; _sortLog: number }> = []

    for (const log of listedLogs) {
      if (!log.transactionHash) continue
      rows.push({
        txHash: log.transactionHash,
        blockNumber: (log.blockNumber ?? 0n).toString(),
        kind: 'LISTED',
        listingId: log.args.listingId?.toString(),
        tokenId: log.args.tokenId?.toString(),
        seller: log.args.seller,
        price: log.args.price?.toString(),
        currency: log.args.currency === 1 ? 'USDT' : 'KUB',
        explorerUrl: getKubScanTxUrl(log.transactionHash, ACTIVE_KUB_CHAIN.id),
        _sortBlock: log.blockNumber ?? 0n,
        _sortLog: log.logIndex ?? 0,
      })
    }

    for (const log of soldLogs) {
      if (!log.transactionHash) continue
      rows.push({
        txHash: log.transactionHash,
        blockNumber: (log.blockNumber ?? 0n).toString(),
        kind: 'SOLD',
        listingId: log.args.listingId?.toString(),
        tokenId: log.args.tokenId?.toString(),
        seller: log.args.seller,
        buyer: log.args.buyer,
        price: log.args.price?.toString(),
        currency: log.args.currency === 1 ? 'USDT' : 'KUB',
        explorerUrl: getKubScanTxUrl(log.transactionHash, ACTIVE_KUB_CHAIN.id),
        _sortBlock: log.blockNumber ?? 0n,
        _sortLog: log.logIndex ?? 0,
      })
    }

    for (const log of cancelledLogs) {
      if (!log.transactionHash) continue
      rows.push({
        txHash: log.transactionHash,
        blockNumber: (log.blockNumber ?? 0n).toString(),
        kind: 'CANCELLED',
        listingId: log.args.listingId?.toString(),
        tokenId: log.args.tokenId?.toString(),
        seller: log.args.seller,
        currency: 'KUB',
        explorerUrl: getKubScanTxUrl(log.transactionHash, ACTIVE_KUB_CHAIN.id),
        _sortBlock: log.blockNumber ?? 0n,
        _sortLog: log.logIndex ?? 0,
      })
    }

    for (const log of sealLogs) {
      if (!log.transactionHash) continue
      rows.push({
        txHash: log.transactionHash,
        blockNumber: (log.blockNumber ?? 0n).toString(),
        kind: 'BOSS_SEAL',
        buyer: log.args.player,
        price: log.args.priceUsdt?.toString(),
        currency: 'USDT',
        explorerUrl: getKubScanTxUrl(log.transactionHash, ACTIVE_KUB_CHAIN.id),
        _sortBlock: log.blockNumber ?? 0n,
        _sortLog: log.logIndex ?? 0,
      })
    }

    rows.sort((a, b) => {
      if (b._sortBlock !== a._sortBlock) return b._sortBlock > a._sortBlock ? 1 : -1
      return b._sortLog - a._sortLog
    })

    // Global public feed — every wallet's marketplace events (not filtered by caller).
    const txs: SerializedMarketTx[] = rows.slice(0, 150).map(({ _sortBlock, _sortLog, ...rest }) => {
      void _sortBlock
      void _sortLog
      return rest
    })

    return NextResponse.json(
      { configured: true, chainId: ACTIVE_KUB_CHAIN.id, scope: 'global', txs },
      { headers: { 'Cache-Control': 'public, s-maxage=5, stale-while-revalidate=10' } },
    )
  } catch (err) {
    const message = err instanceof Error ? err.message : 'RPC log read error'
    return NextResponse.json({ configured: true, chainId: ACTIVE_KUB_CHAIN.id, txs: [], error: message })
  }
}
