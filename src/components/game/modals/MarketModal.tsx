'use client'

import { ArrowRightLeft, ExternalLink, RefreshCw, Scale } from 'lucide-react'
import { useState } from 'react'
import { formatEther, formatUnits } from 'viem'
import type { SerializedOnChainListing } from '@/app/api/market/listings/route'
import { ItemIcon } from '@/components/game/ItemIcon'
import { USDT_DECIMALS } from '@/config/contracts'
import { ITEM_TEMPLATES } from '@/game/data/catalog'
import { RARITY_ORDER, RARITY_STYLE } from '@/game/data/rarity'
import { formatItemSpecLine } from '@/game/systems/stats'
import type { LastTxRecord } from '@/hooks/useKubWallet'
import type { OwnedOnChainRelic } from '@/hooks/useVerdantContracts'
import type {
  GameUISnapshot,
  ItemCategory,
  ItemInstance,
  MarketFilter,
  MarketSort,
  MarketTab,
  MaterialKey,
  Rarity,
} from '@/game/types'
import { ModalFrame } from './ModalFrame'

interface MarketOnChainWallet {
  isOnActiveChain: boolean
  isMainnet: boolean
  kubBalanceFormatted: string
  usdtBalanceFormatted: string
  nativeSymbol: string
  chainId: number
  kubUsdtRate: number | null
  txBusyLabel: string | null
  errorMessage: string | null
  lastTx: LastTxRecord | null
  onSwapKubToUsdt: (
    kubAmountInput: string,
  ) => Promise<(LastTxRecord & { usdtEstimated: string }) | null>
}

interface MarketOnChainContracts {
  contractsReady: boolean
  isConnectedOnChain: boolean
  walletAddress?: string
  myRelics: OwnedOnChainRelic[]
  listings: SerializedOnChainListing[]
  isListingsLoading: boolean
  busyLabel: string | null
  errorMessage: string | null
  lastTx: LastTxRecord | null
  onRefresh: () => Promise<void>
  onListNft: (
    tokenId: string,
    priceInput: string,
    currency: 'KUB' | 'USDT',
  ) => Promise<LastTxRecord | null>
  onBuyNft: (listing: SerializedOnChainListing) => Promise<LastTxRecord | null>
  onCancelNftListing: (listingId: string) => Promise<LastTxRecord | null>
  onBuyBossSealUsdt: () => Promise<LastTxRecord | null>
}

interface MarketModalProps {
  open: boolean
  snapshot: GameUISnapshot
  onChainWallet?: MarketOnChainWallet
  onChainMarket?: MarketOnChainContracts
  onClose: () => void
  onChangeTab: (tab: MarketTab) => void
  onChangeFilter: (partial: Partial<MarketFilter>) => void
  onBuyListing: (listingId: string) => void
  onListGridItem: (itemUid: string, price: number) => void
  onListPouchMaterial: (
    matKey: MaterialKey,
    tplId: string,
    qty: number,
    price: number,
    unitSuggest: number,
  ) => void
  onCancelListing: (listingId: string) => void
}

const NAV: Array<{ id: MarketTab; label: string }> = [
  { id: 'buy', label: 'ซื้อ' },
  { id: 'sell', label: 'ขาย' },
  { id: 'mine', label: 'ตั้งขาย' },
  { id: 'history', label: 'ประวัติ' },
]

const CATEGORIES: Array<{ id: 'all' | ItemCategory; label: string }> = [
  { id: 'all', label: 'ทั้งหมด' },
  { id: 'weapon', label: 'อาวุธ' },
  { id: 'armor', label: 'เกราะ' },
  { id: 'offhand', label: 'มือรอง' },
  { id: 'accessory', label: 'เครื่องประดับ' },
  { id: 'consumable', label: 'ของใช้' },
  { id: 'goods', label: 'วัตถุดิบ' },
]

const POUCH_SELL_DEFS: Array<{
  matKey: MaterialKey
  tplId: string
  label: string
  suggest: number
}> = [
  { matKey: 'wood', tplId: 'mat_wood', label: 'ไม้', suggest: 6 },
  { matKey: 'iron', tplId: 'mat_iron', label: 'เหล็ก', suggest: 10 },
  { matKey: 'rune', tplId: 'mat_rune', label: 'รูน', suggest: 18 },
  { matKey: 'mythril', tplId: 'mat_mythril', label: 'มิธริล', suggest: 48 },
  { matKey: 'core', tplId: 'mat_core', label: 'แกนมังกร', suggest: 380 },
]

const field =
  'bg-[#0c0a08] border border-[#b89862]/30 px-2 py-1 font-mono-code text-[11px] text-[#e8dfd0] rounded-sm focus:border-[#e4c68b] focus:outline-none'

function itemLabel(item: ItemInstance): string {
  return `${item.name}${item.plus ? ` +${item.plus}` : ''}${item.qty > 1 ? ` ×${item.qty}` : ''}`
}

function Thumb({
  item,
  hex,
  border,
  bg,
}: {
  item: Partial<ItemInstance> | null | undefined
  hex: string
  border: string
  bg: string
}) {
  return (
    <div
      className={`relative w-8 h-8 shrink-0 rounded-sm border ${border} ${bg} flex items-center justify-center overflow-hidden`}
      style={{ boxShadow: `inset 0 0 0 1px ${hex}33` }}
    >
      <ItemIcon
        item={item}
        imgClassName="w-6 h-6 object-contain pointer-events-none"
        emojiClassName="text-sm leading-none pointer-events-none"
      />
    </div>
  )
}

function Empty({ children }: { children: string }) {
  return (
    <div className="flex flex-1 items-center justify-center px-4 py-12 text-[11px] text-[#8f8576]">
      {children}
    </div>
  )
}

function SellGridRow({
  item,
  focused,
  onList,
}: {
  item: ItemInstance
  focused: boolean
  onList: (uid: string, price: number) => void
}) {
  const suggest = Math.max(
    5,
    Math.round((item.suggestPrice || 20) * (item.qty || 1) * (1 + (item.plus || 0) * 0.2)),
  )
  const [price, setPrice] = useState(String(suggest))
  const st = RARITY_STYLE[item.rarity] || RARITY_STYLE.common
  const name = itemLabel(item)

  return (
    <div
      className={`flex items-center gap-2 px-2.5 py-2 ${
        focused ? 'bg-[#2a2217]/80' : 'hover:bg-[#1a1612]/80'
      }`}
    >
      <Thumb item={item} hex={st.hex} border={st.border} bg={st.bg} />
      <div className="min-w-0 flex-1">
        <div className={`text-[11px] font-semibold truncate ${st.text}`}>{name}</div>
        <div className="text-[9px] text-[#8f8576]">แนะนำ {suggest} KUB</div>
      </div>
      <input
        type="number"
        min="1"
        value={price}
        onChange={(e) => setPrice(e.target.value)}
        aria-label={`ราคา ${name}`}
        className={`${field} w-[4.25rem] text-[#7ee2b4] text-right`}
      />
      <button
        type="button"
        onClick={() => onList(item.uid, parseFloat(price) || suggest)}
        className="rpg-btn-brass h-7 px-2.5 text-[10px] font-bold shrink-0"
      >
        ลงขาย
      </button>
    </div>
  )
}

function SellPouchRow({
  matKey,
  tplId,
  label,
  maxQty,
  unitSuggest,
  onList,
}: {
  matKey: MaterialKey
  tplId: string
  label: string
  maxQty: number
  unitSuggest: number
  onList: (
    matKey: MaterialKey,
    tplId: string,
    qty: number,
    price: number,
    unitSuggest: number,
  ) => void
}) {
  const tpl = ITEM_TEMPLATES[tplId]
  const st = RARITY_STYLE[tpl?.rarity || 'common']
  const [qty, setQty] = useState('1')
  const [price, setPrice] = useState(String(unitSuggest))

  return (
    <div className="flex items-center gap-2 px-2.5 py-2 hover:bg-[#1a1612]/80">
      <Thumb item={tpl} hex={st.hex} border={st.border} bg={st.bg} />
      <div className="min-w-0 flex-1">
        <div className={`text-[11px] font-semibold truncate ${st.text}`}>
          {label} <span className="text-[#8f8576] font-normal">×{maxQty}</span>
        </div>
        <div className="text-[9px] text-[#8f8576]">~{unitSuggest} /ชิ้น</div>
      </div>
      <input
        type="number"
        min="1"
        max={maxQty}
        value={qty}
        onChange={(e) => setQty(e.target.value)}
        aria-label={`จำนวน ${label}`}
        className={`${field} w-10 text-center`}
      />
      <input
        type="number"
        min="1"
        value={price}
        onChange={(e) => setPrice(e.target.value)}
        aria-label={`ราคา ${label}`}
        className={`${field} w-[4.25rem] text-[#7ee2b4] text-right`}
      />
      <button
        type="button"
        onClick={() =>
          onList(
            matKey,
            tplId,
            parseInt(qty, 10) || 1,
            parseFloat(price) || unitSuggest,
            unitSuggest,
          )
        }
        className="rpg-btn-brass h-7 px-2.5 text-[10px] font-bold shrink-0"
      >
        ลงขาย
      </button>
    </div>
  )
}

export function MarketModal({
  open,
  snapshot,
  onChainWallet,
  onChainMarket,
  onClose,
  onChangeTab,
  onChangeFilter,
  onBuyListing,
  onListGridItem,
  onListPouchMaterial,
  onCancelListing,
}: MarketModalProps) {
  const [swapOpen, setSwapOpen] = useState(false)
  const [swapKub, setSwapKub] = useState('0.1')
  const [mode, setMode] = useState<'onchain' | 'demo'>('onchain')
  const [nftPrices, setNftPrices] = useState<Record<string, string>>({})
  const [nftCurrencies, setNftCurrencies] = useState<Record<string, 'KUB' | 'USDT'>>({})
  const f = snapshot.marketFilter
  const buyListings = snapshot.marketListings.filter((l) => !l.isMine)
  const myListings = snapshot.marketListings.filter((l) => l.isMine)

  const filteredBuy = buyListings
    .filter((l) => {
      if (f.category !== 'all' && l.item.category !== f.category) return false
      if (f.rarity !== 'all' && l.item.rarity !== f.rarity) return false
      if (f.query.trim()) {
        const q = f.query.trim().toLowerCase()
        const hay = `${l.item.name} ${l.seller} ${l.item.desc}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
    .sort((a, b) => {
      if (f.sort === 'price_desc') return b.price - a.price
      if (f.sort === 'rarity_desc') {
        const ra = RARITY_ORDER[a.item.rarity] || 1
        const rb = RARITY_ORDER[b.item.rarity] || 1
        return rb - ra || a.price - b.price
      }
      return a.price - b.price
    })

  const availablePouch = POUCH_SELL_DEFS.filter((p) => (snapshot.mats[p.matKey] || 0) > 0)
  const badge: Partial<Record<MarketTab, number>> = {
    buy: buyListings.length,
    mine: myListings.length,
    history: snapshot.marketHistory.length,
  }

  const subtitleText = onChainWallet?.isOnActiveChain
    ? onChainWallet.isMainnet
      ? `⛓️ ${onChainWallet.kubBalanceFormatted} ${onChainWallet.nativeSymbol} · ${onChainWallet.usdtBalanceFormatted} USDT · Escrow 2%`
      : `⛓️ ${onChainWallet.kubBalanceFormatted} ${onChainWallet.nativeSymbol} (Testnet) · Escrow 2%`
    : `${snapshot.kub.toFixed(1)} KUB (Demo) · ค่าธรรมเนียม 2%`

  return (
    <ModalFrame
      open={open}
      onClose={onClose}
      title="ร้านค้า"
      subtitle={subtitleText}
      icon={<Scale className="h-3.5 w-3.5 text-[#52c997]" />}
      maxWidthClass="max-w-xl"
      heightClass="h-[min(68vh,calc(100dvh-1.5rem))]"
    >
      {/* Compact KUBLERX KUB -> USDT Swap Strip (Mainnet 96) */}
      {onChainWallet?.isOnActiveChain && onChainWallet.isMainnet && (
        <div className="shrink-0 border-b border-[#38bdf8]/25 bg-[#101821] px-2.5 py-1.5">
          <div className="flex items-center justify-between gap-2 text-[10px]">
            <span className="font-mono-code text-[#7dd3fc] truncate">
              KUBLERX ·{' '}
              {onChainWallet.kubUsdtRate !== null
                ? `1 KUB ≈ ${onChainWallet.kubUsdtRate.toFixed(3)} USDT`
                : 'KUB → USDT'}
            </span>
            <button
              type="button"
              onClick={() => setSwapOpen((prev) => !prev)}
              className="rpg-btn-iron px-2 py-0.5 text-[10px] text-[#7dd3fc] inline-flex items-center gap-1 shrink-0"
            >
              <ArrowRightLeft className="h-2.5 w-2.5" />
              <span>{swapOpen ? 'ซ่อน' : 'แลก USDT'}</span>
            </button>
          </div>
          {swapOpen && (
            <div className="mt-1.5 space-y-1.5">
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min="0.01"
                  step="0.05"
                  value={swapKub}
                  onChange={(e) => setSwapKub(e.target.value)}
                  aria-label="จำนวน KUB สำหรับแลก USDT"
                  className={`${field} w-16 text-[#7ee2b4] text-right`}
                />
                <span className="font-mono-code text-[10px] text-[#a89b86] truncate flex-1">
                  KUB →{' '}
                  <b className="text-[#7dd3fc]">
                    {onChainWallet.kubUsdtRate && Number.parseFloat(swapKub) > 0
                      ? `~${(Number.parseFloat(swapKub) * onChainWallet.kubUsdtRate).toFixed(3)} USDT`
                      : 'USDT'}
                  </b>
                </span>
                <button
                  type="button"
                  disabled={Boolean(onChainWallet.txBusyLabel)}
                  onClick={() => void onChainWallet.onSwapKubToUsdt(swapKub)}
                  className="rpg-btn-brass h-6 px-2.5 text-[10px] font-bold shrink-0"
                >
                  {onChainWallet.txBusyLabel ? 'กำลังแลก…' : 'Swap'}
                </button>
              </div>
              {onChainWallet.errorMessage && (
                <div className="text-[10px] text-[#fca5a5]">{onChainWallet.errorMessage}</div>
              )}
              {onChainWallet.lastTx && (
                <a
                  href={onChainWallet.lastTx.explorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono-code text-[10px] text-[#7ee2b4] underline inline-flex items-center gap-1"
                >
                  <span>ดูธุรกรรมบน KubScan</span>
                  <ExternalLink className="h-2.5 w-2.5" />
                </a>
              )}
            </div>
          )}
        </div>
      )}
      {/* Mode Switch: On-Chain NFT Marketplace vs Local Demo Shop */}
      <div className="shrink-0 flex items-center justify-between gap-2 border-b border-[#b89862]/20 bg-[#14110e] px-2.5 py-1.5">
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => setMode('onchain')}
            className={`px-2 py-0.5 text-[10px] font-bold rounded-sm border ${
              mode === 'onchain'
                ? 'border-[#2ea875] bg-[#12261e] text-[#7ee2b4]'
                : 'border-[#b89862]/25 bg-[#191511] text-[#9e9384]'
            }`}
          >
            ⛓️ NFT Market ({onChainMarket?.listings.length ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setMode('demo')}
            className={`px-2 py-0.5 text-[10px] font-bold rounded-sm border ${
              mode === 'demo'
                ? 'border-[#e4c68b] bg-[#2a2217] text-[#f2d69b]'
                : 'border-[#b89862]/25 bg-[#191511] text-[#9e9384]'
            }`}
          >
            Demo Shop
          </button>
        </div>
        {mode === 'onchain' && onChainMarket && (
          <button
            type="button"
            disabled={onChainMarket.isListingsLoading}
            onClick={() => void onChainMarket.onRefresh()}
            className="rpg-btn-iron p-1 text-[#a89b86]"
            title="Refresh on-chain listings"
            aria-label="Refresh on-chain listings"
          >
            <RefreshCw
              className={`h-3 w-3 ${onChainMarket.isListingsLoading ? 'animate-spin' : ''}`}
            />
          </button>
        )}
      </div>

      {mode === 'onchain' ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-[#16130f] p-2.5 space-y-2.5">
          {onChainMarket?.errorMessage && (
            <div className="rounded-sm border border-[#b92b27]/60 bg-[#291414] px-2.5 py-1.5 text-[10.5px] text-[#fca5a5]">
              {onChainMarket.errorMessage}
            </div>
          )}

          {onChainMarket?.lastTx && (
            <div className="rounded-sm border border-[#2ea875]/55 bg-[#12261e] px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10.5px]">
              <span className="text-[#7ee2b4] truncate">✓ {onChainMarket.lastTx.label}</span>
              <a
                href={onChainMarket.lastTx.explorerUrl}
                target="_blank"
                rel="noreferrer"
                className="font-mono-code text-[10px] text-[#7ee2b4] underline inline-flex items-center gap-0.5 shrink-0"
              >
                <span>KubScan</span>
                <ExternalLink className="h-2.5 w-2.5" />
              </a>
            </div>
          )}

          {/* 1-Click USDT Boss Seal Utility (Mainnet 96) */}
          {onChainMarket?.contractsReady && onChainWallet?.isMainnet && (
            <div className="rpg-slot px-2.5 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-[#fca5a5] truncate">
                  🔑 Boss Summoning Seal
                </div>
                <div className="text-[9.5px] font-mono-code text-[#7dd3fc]">
                  0.05 Bridged USDT · On-Chain
                </div>
              </div>
              <button
                type="button"
                disabled={
                  !onChainMarket.isConnectedOnChain || Boolean(onChainMarket.busyLabel)
                }
                onClick={() => void onChainMarket.onBuyBossSealUsdt()}
                className="rpg-btn-brass h-7 px-2.5 text-[10px] font-bold shrink-0"
              >
                {onChainMarket.busyLabel ? '…' : 'Buy USDT'}
              </button>
            </div>
          )}

          {!onChainMarket?.contractsReady ? (
            <div className="rpg-slot p-4 text-center text-[11px] text-[#9e9384] space-y-1">
              <div className="font-semibold text-[#e7c986]">
                Contracts Ready — Awaiting KUB Deploy
              </div>
              <div>
                Once deployed, real ERC-721 weapon NFTs priced in KUB &amp; USDT appear here.
                Switch to <b>Demo Shop</b> anytime to test local trading.
              </div>
            </div>
          ) : (
            <>
              {/* Active On-Chain Listings */}
              <div className="space-y-1.5">
                <div className="text-[9.5px] font-display uppercase tracking-wider text-[#cfa969] font-bold">
                  Active On-Chain Listings ({onChainMarket.listings.length})
                </div>
                {onChainMarket.listings.length === 0 ? (
                  <div className="rpg-slot p-3 text-center text-[10.5px] text-[#8f8576]">
                    No active on-chain listings yet.
                  </div>
                ) : (
                  <div className="divide-y divide-[#b89862]/15 border border-[#b89862]/20 rounded-sm overflow-hidden">
                    {onChainMarket.listings.map((l) => {
                      const st = RARITY_STYLE[l.relic.rarity] || RARITY_STYLE.common
                      const isMine =
                        Boolean(onChainMarket.walletAddress) &&
                        l.seller.toLowerCase() === onChainMarket.walletAddress!.toLowerCase()
                      const priceDisplay =
                        l.currency === 'USDT'
                          ? `${Number(formatUnits(BigInt(l.price), USDT_DECIMALS)).toFixed(2)} USDT`
                          : `${Number(formatEther(BigInt(l.price))).toFixed(3)} KUB`

                      return (
                        <div
                          key={l.listingId}
                          className="flex items-center justify-between gap-2 px-2.5 py-2 bg-[#181511]"
                          style={{ borderLeft: `3px solid ${st.hex}` }}
                        >
                          <div className="min-w-0">
                            <div className={`text-[11px] font-bold truncate ${st.text}`}>
                              #{l.tokenId} {l.relic.name}
                              {l.relic.plusLevel > 0 ? ` +${l.relic.plusLevel}` : ''}
                            </div>
                            <div className="font-mono-code text-[9.5px] text-[#9e9384] truncate">
                              ATK {l.relic.atk} · CRT {(l.relic.critBps / 100).toFixed(0)}%
                              {l.relic.solanaBlessed ? ' · ✨SOL' : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={`font-mono-code text-[10.5px] font-bold ${
                                l.currency === 'USDT' ? 'text-[#7dd3fc]' : 'text-[#7ee2b4]'
                              }`}
                            >
                              {priceDisplay}
                            </span>
                            {isMine ? (
                              <button
                                type="button"
                                disabled={Boolean(onChainMarket.busyLabel)}
                                onClick={() => void onChainMarket.onCancelNftListing(l.listingId)}
                                className="rpg-btn-iron h-6 px-2 text-[10px] text-[#e5989b]"
                              >
                                Cancel
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={
                                  !onChainMarket.isConnectedOnChain ||
                                  Boolean(onChainMarket.busyLabel)
                                }
                                onClick={() => void onChainMarket.onBuyNft(l)}
                                className="rpg-btn-brass h-6 px-2.5 text-[10px] font-bold"
                              >
                                Buy
                              </button>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              {/* List Your Owned NFTs */}
              <div className="space-y-1.5 pt-1 border-t border-[#b89862]/20">
                <div className="text-[9.5px] font-display uppercase tracking-wider text-[#7ee2b4] font-bold">
                  List Your On-Chain NFTs ({onChainMarket.myRelics.length})
                </div>
                {!onChainMarket.isConnectedOnChain ? (
                  <div className="rpg-slot p-2.5 text-[10.5px] text-[#8f8576]">
                    Connect KUB Wallet to list your forged ERC-721 relics.
                  </div>
                ) : onChainMarket.myRelics.length === 0 ? (
                  <div className="rpg-slot p-2.5 text-[10.5px] text-[#8f8576]">
                    Mint a weapon NFT in Forge [C] first, then list it here!
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {onChainMarket.myRelics.map((r) => {
                      const st = RARITY_STYLE[r.rarity] || RARITY_STYLE.common
                      const pVal = nftPrices[r.tokenId] ?? '0.05'
                      const cVal = nftCurrencies[r.tokenId] ?? 'KUB'
                      return (
                        <div
                          key={r.tokenId}
                          className="rpg-slot px-2.5 py-2 flex items-center justify-between gap-1.5"
                          style={{ borderLeft: `2px solid ${st.hex}` }}
                        >
                          <div className="min-w-0 flex-1">
                            <div className={`text-[10.5px] font-bold truncate ${st.text}`}>
                              #{r.tokenId} {r.name}
                            </div>
                          </div>
                          <input
                            type="number"
                            min="0.001"
                            step="0.01"
                            value={pVal}
                            onChange={(e) =>
                              setNftPrices((prev) => ({ ...prev, [r.tokenId]: e.target.value }))
                            }
                            aria-label={`List price for #${r.tokenId}`}
                            className={`${field} w-14 text-right text-[#7ee2b4]`}
                          />
                          <select
                            value={cVal}
                            onChange={(e) =>
                              setNftCurrencies((prev) => ({
                                ...prev,
                                [r.tokenId]: e.target.value as 'KUB' | 'USDT',
                              }))
                            }
                            aria-label={`Currency for #${r.tokenId}`}
                            className={`${field} px-1`}
                          >
                            <option value="KUB">KUB</option>
                            {onChainWallet?.isMainnet && <option value="USDT">USDT</option>}
                          </select>
                          <button
                            type="button"
                            disabled={Boolean(onChainMarket.busyLabel)}
                            onClick={() => void onChainMarket.onListNft(r.tokenId, pVal, cVal)}
                            className="rpg-btn-brass h-6 px-2 text-[10px] font-bold shrink-0"
                          >
                            List
                          </button>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      ) : (
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left nav */}
        <nav className="flex w-[4.25rem] shrink-0 flex-col gap-0.5 border-r border-[#b89862]/20 bg-[#12100d] p-1.5">
          {NAV.map((t) => {
            const active = snapshot.marketTab === t.id
            const n = badge[t.id]
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onChangeTab(t.id)}
                className={`relative rounded-sm px-1 py-2 text-center text-[10px] font-semibold leading-tight transition ${
                  active
                    ? 'bg-[#2a2217] text-[#f2d69b] shadow-[inset_2px_0_0_0_#e4c68b]'
                    : 'text-[#9a8f7e] hover:bg-[#1a1612] hover:text-[#e8dfd0]'
                }`}
              >
                {t.label}
                {n != null && n > 0 ? (
                  <span className="mt-0.5 block font-mono-code text-[9px] font-bold text-[#7ee2b4]/90">
                    {n}
                  </span>
                ) : null}
              </button>
            )
          })}
        </nav>

        {/* Main panel */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-[#16130f]">
          {snapshot.marketTab === 'buy' && (
            <>
              <div className="shrink-0 space-y-1.5 border-b border-[#b89862]/15 px-2.5 py-2">
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={f.query}
                    onChange={(e) => onChangeFilter({ query: e.target.value })}
                    placeholder="ค้นหา…"
                    className={`${field} min-w-0 flex-1`}
                  />
                  <select
                    value={f.sort}
                    onChange={(e) => onChangeFilter({ sort: e.target.value as MarketSort })}
                    aria-label="เรียง"
                    className={field}
                  >
                    <option value="price_asc">ราคา ↑</option>
                    <option value="price_desc">ราคา ↓</option>
                    <option value="rarity_desc">หายาก</option>
                  </select>
                  <select
                    value={f.rarity}
                    onChange={(e) =>
                      onChangeFilter({ rarity: e.target.value as 'all' | Rarity })
                    }
                    aria-label="ระดับ"
                    className={field}
                  >
                    <option value="all">ทุกระดับ</option>
                    <option value="common">Common</option>
                    <option value="uncommon">Uncommon</option>
                    <option value="rare">Rare</option>
                    <option value="epic">Epic</option>
                    <option value="mythic">Mythic</option>
                  </select>
                </div>
                <div className="flex gap-1 overflow-x-auto pb-0.5 [scrollbar-width:none]">
                  {CATEGORIES.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onChangeFilter({ category: c.id })}
                      className={`shrink-0 rounded-sm px-2 py-0.5 text-[10px] font-medium transition ${
                        f.category === c.id
                          ? 'bg-[#2a2217] text-[#f2d69b]'
                          : 'text-[#8f8576] hover:text-[#e8dfd0]'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto">
                {filteredBuy.length === 0 ? (
                  <Empty>ไม่พบสินค้า</Empty>
                ) : (
                  <ul className="divide-y divide-[#b89862]/10">
                    {filteredBuy.map((l) => {
                      const it = l.item
                      const st = RARITY_STYLE[it.rarity] || RARITY_STYLE.rare
                      const name = itemLabel(it)
                      const canAfford = snapshot.kub >= l.price
                      const spec = formatItemSpecLine(it)
                      return (
                        <li key={l.id}>
                          <div className="flex items-center gap-2 px-2.5 py-2 hover:bg-[#1a1612]/70">
                            <div
                              className="h-8 w-0.5 shrink-0 rounded-full"
                              style={{ background: st.hex }}
                              aria-hidden
                            />
                            <Thumb item={it} hex={st.hex} border={st.border} bg={st.bg} />
                            <div className="min-w-0 flex-1">
                              <div className={`truncate text-[11px] font-semibold ${st.text}`}>
                                {name}
                              </div>
                              <div className="truncate text-[9px] text-[#8f8576]">
                                {l.seller}
                                {spec ? ` · ${spec}` : ''}
                              </div>
                            </div>
                            <div className="shrink-0 text-right">
                              <div className="font-mono-code text-[11px] font-bold text-[#7ee2b4]">
                                {l.price.toFixed(1)}
                              </div>
                              <div className="text-[8px] uppercase tracking-wide text-[#6f675c]">
                                KUB
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={!canAfford}
                              onClick={() => onBuyListing(l.id)}
                              className={`h-7 shrink-0 px-2.5 text-[10px] font-bold ${
                                canAfford ? 'rpg-btn-brass' : 'rpg-btn-iron opacity-50'
                              }`}
                            >
                              ซื้อ
                            </button>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            </>
          )}

          {snapshot.marketTab === 'sell' && (
            <div className="min-h-0 flex-1 overflow-y-auto">
              {snapshot.gridItems.length === 0 && availablePouch.length === 0 ? (
                <Empty>ไม่มีของให้ขาย</Empty>
              ) : (
                <div className="divide-y divide-[#b89862]/10">
                  {snapshot.gridItems.map((it) => (
                    <SellGridRow
                      key={it.uid}
                      item={it}
                      focused={snapshot.marketFocusUid === it.uid}
                      onList={onListGridItem}
                    />
                  ))}
                  {availablePouch.map((p) => (
                    <SellPouchRow
                      key={p.matKey}
                      matKey={p.matKey}
                      tplId={p.tplId}
                      label={p.label}
                      maxQty={snapshot.mats[p.matKey]}
                      unitSuggest={p.suggest}
                      onList={onListPouchMaterial}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {snapshot.marketTab === 'mine' && (
            <div className="min-h-0 flex-1 overflow-y-auto">
              {myListings.length === 0 ? (
                <Empty>ยังไม่มีรายการตั้งขาย</Empty>
              ) : (
                <ul className="divide-y divide-[#b89862]/10">
                  {myListings.map((l) => {
                    const st = RARITY_STYLE[l.item.rarity] || RARITY_STYLE.common
                    return (
                      <li
                        key={l.id}
                        className="flex items-center gap-2 px-2.5 py-2 hover:bg-[#1a1612]/70"
                      >
                        <Thumb item={l.item} hex={st.hex} border={st.border} bg={st.bg} />
                        <div className="min-w-0 flex-1">
                          <div className={`truncate text-[11px] font-semibold ${st.text}`}>
                            {l.name || l.item.name}
                          </div>
                          <div className="font-mono-code text-[9px] text-[#7ee2b4]">
                            {l.price.toFixed(1)} KUB
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onCancelListing(l.id)}
                          className="rpg-btn-iron h-7 px-2.5 text-[10px] font-semibold text-[#e5989b]"
                        >
                          ยกเลิก
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          )}

          {snapshot.marketTab === 'history' && (
            <div className="min-h-0 flex-1 overflow-y-auto">
              {snapshot.marketHistory.length === 0 ? (
                <Empty>ยังไม่มีประวัติ</Empty>
              ) : (
                <ul className="divide-y divide-[#b89862]/10">
                  {snapshot.marketHistory.map((h) => (
                    <li key={h.id} className="flex items-center gap-2 px-2.5 py-2">
                      <span
                        className={`w-5 shrink-0 text-center font-mono-code text-[10px] font-bold ${
                          h.type === 'SELL' ? 'text-[#7ee2b4]' : 'text-[#7dd3fc]'
                        }`}
                      >
                        {h.type === 'SELL' ? 'ขาย' : 'ซื้อ'}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[11px] font-semibold text-[#efe6d6]">
                          {h.name}
                        </div>
                        <div className="truncate text-[9px] text-[#8f8576]">
                          {h.counterparty} · {h.time}
                        </div>
                      </div>
                      <div
                        className={`shrink-0 font-mono-code text-[11px] font-bold ${
                          h.amount >= 0 ? 'text-[#7ee2b4]' : 'text-[#fca5a5]'
                        }`}
                      >
                        {h.amount >= 0 ? '+' : ''}
                        {h.amount.toFixed(1)}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
      )}
    </ModalFrame>
  )
}
