'use client'

import { ArrowRightLeft, ExternalLink, RefreshCw, Scale } from 'lucide-react'
import { useMemo, useState } from 'react'
import { formatEther, formatUnits } from 'viem'
import type { SerializedOnChainListing } from '@/app/api/market/listings/route'
import { ItemIcon } from '@/components/game/ItemIcon'
import { getKubScanTxUrl } from '@/config/chains'
import { USDT_DECIMALS } from '@/config/contracts'
import { formatKubPrice, shortAddress, suggestKubPrice } from '@/config/economy'
import { ITEM_TEMPLATES } from '@/game/data/catalog'
import { RARITY_ORDER, RARITY_STYLE } from '@/game/data/rarity'
import { formatItemSpecLine } from '@/game/systems/stats'
import type { LastTxRecord } from '@/hooks/useKubWallet'
import type { OwnedOnChainRelic } from '@/hooks/useVerdantContracts'
import type {
  GameUISnapshot,
  ItemCategory,
  ItemInstance,
  MarketCurrency,
  MarketFilter,
  MarketSort,
  MarketTab,
  MaterialKey,
  Rarity,
} from '@/game/types'
import { ModalFrame } from './ModalFrame'

interface MarketOnChainWallet {
  isConnected: boolean
  isOnActiveChain: boolean
  isMainnet: boolean
  kubBalanceFormatted: string
  kubBalanceNumber: number | null
  usdtBalanceFormatted: string
  usdtBalanceNumber: number | null
  nativeSymbol: string
  chainId: number
  kubUsdtRate: number | null
  txBusyLabel: string | null
  errorMessage: string | null
  lastTx: LastTxRecord | null
  onOpenWallet: () => void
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
  onMintAndListItem: (
    item: ItemInstance,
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
  onBuyListingOnChain: (listingId: string) => Promise<boolean>
  onListGridItem: (itemUid: string, price: number, currency: MarketCurrency) => void
  onListPouchMaterial: (
    matKey: MaterialKey,
    tplId: string,
    qty: number,
    price: number,
    unitSuggest: number,
    currency: MarketCurrency,
  ) => void
  onCancelListing: (listingId: string) => void
  onPostBuyOrder: (
    templateId: string,
    qty: number,
    price: number,
    currency: MarketCurrency,
  ) => void
  onCancelBuyOrder: (orderId: string) => void
  onFulfillBuyOrder: (orderId: string) => void
}

const NAV: Array<{ id: MarketTab; label: string }> = [
  { id: 'buy', label: 'ซื้อ' },
  { id: 'bids', label: 'ตั้งรับ' },
  { id: 'sell', label: 'ตั้งขาย' },
  { id: 'mine', label: 'ของฉัน' },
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
  suggestKub: number
}> = [
  { matKey: 'wood', tplId: 'mat_wood', label: 'Timber Wood', suggestKub: 0.00001 },
  { matKey: 'iron', tplId: 'mat_iron', label: 'Iron Ore', suggestKub: 0.00002 },
  { matKey: 'rune', tplId: 'mat_rune', label: 'Runestone', suggestKub: 0.00005 },
  { matKey: 'mythril', tplId: 'mat_mythril', label: 'Mythril Ore', suggestKub: 0.0002 },
  { matKey: 'core', tplId: 'mat_core', label: 'Dragonheart Core', suggestKub: 0.001 },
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
    <div className="flex flex-1 items-center justify-center px-4 py-12 text-center text-[11px] text-[#8f8576]">
      {children}
    </div>
  )
}

function SellGridRow({
  item,
  focused,
  walletConnected,
  isMainnet,
  onOpenWallet,
  onList,
}: {
  item: ItemInstance
  focused: boolean
  walletConnected: boolean
  isMainnet: boolean
  onOpenWallet: () => void
  onList: (uid: string, price: number, currency: MarketCurrency) => void
}) {
  const suggest = suggestKubPrice(item.suggestPrice, item.qty, item.plus)
  const [price, setPrice] = useState(formatKubPrice(suggest, 'KUB'))
  const [currency, setCurrency] = useState<MarketCurrency>('KUB')
  const st = RARITY_STYLE[item.rarity] || RARITY_STYLE.common
  const name = itemLabel(item)
  const parsed = Number.parseFloat(price) || suggest

  return (
    <div
      className={`flex items-center gap-1.5 px-2.5 py-2 ${
        focused ? 'bg-[#2a2217]/80' : 'hover:bg-[#1a1612]/80'
      }`}
    >
      <Thumb item={item} hex={st.hex} border={st.border} bg={st.bg} />
      <div className="min-w-0 flex-1">
        <div className={`text-[11px] font-semibold truncate ${st.text}`}>{name}</div>
        <div className="text-[9px] text-[#8f8576]">ต่ำสุด 0.0000001 KUB / 0.000001 USDT</div>
      </div>
      <input
        type="number"
        min="0.0000001"
        step="any"
        value={price}
        onChange={(e) => setPrice(e.target.value)}
        aria-label={`ราคา ${name}`}
        className={`${field} w-[5.25rem] text-[#7ee2b4] text-right`}
      />
      <select
        value={currency}
        onChange={(e) => setCurrency(e.target.value as MarketCurrency)}
        aria-label="สกุลเงิน"
        className={`${field} px-1`}
      >
        <option value="KUB">KUB</option>
        {isMainnet && <option value="USDT">USDT</option>}
      </select>
      <button
        type="button"
        onClick={() => (walletConnected ? onList(item.uid, parsed, currency) : onOpenWallet())}
        className="rpg-btn-brass h-7 px-2 text-[10px] font-bold shrink-0"
      >
        {walletConnected ? 'ตั้งขาย' : 'Wallet'}
      </button>
    </div>
  )
}

function SellPouchRow({
  matKey,
  tplId,
  label,
  maxQty,
  unitSuggestKub,
  walletConnected,
  isMainnet,
  onOpenWallet,
  onList,
}: {
  matKey: MaterialKey
  tplId: string
  label: string
  maxQty: number
  unitSuggestKub: number
  walletConnected: boolean
  isMainnet: boolean
  onOpenWallet: () => void
  onList: (
    matKey: MaterialKey,
    tplId: string,
    qty: number,
    price: number,
    unitSuggest: number,
    currency: MarketCurrency,
  ) => void
}) {
  const tpl = ITEM_TEMPLATES[tplId]
  const st = RARITY_STYLE[tpl?.rarity || 'common']
  const [qty, setQty] = useState('1')
  const [price, setPrice] = useState(formatKubPrice(unitSuggestKub, 'KUB'))
  const [currency, setCurrency] = useState<MarketCurrency>('KUB')

  return (
    <div className="flex items-center gap-1.5 px-2.5 py-2 hover:bg-[#1a1612]/80">
      <Thumb item={tpl} hex={st.hex} border={st.border} bg={st.bg} />
      <div className="min-w-0 flex-1">
        <div className={`text-[11px] font-semibold truncate ${st.text}`}>
          {label} <span className="text-[#8f8576] font-normal">×{maxQty}</span>
        </div>
        <div className="text-[9px] text-[#8f8576]">ตั้งราคาเองได้เลย</div>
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
        min="0.0000001"
        step="any"
        value={price}
        onChange={(e) => setPrice(e.target.value)}
        aria-label={`ราคา ${label}`}
        className={`${field} w-[4.75rem] text-[#7ee2b4] text-right`}
      />
      <select
        value={currency}
        onChange={(e) => setCurrency(e.target.value as MarketCurrency)}
        aria-label="สกุลเงิน"
        className={`${field} px-1`}
      >
        <option value="KUB">KUB</option>
        {isMainnet && <option value="USDT">USDT</option>}
      </select>
      <button
        type="button"
        onClick={() =>
          walletConnected
            ? onList(
                matKey,
                tplId,
                Number.parseInt(qty, 10) || 1,
                Number.parseFloat(price) || unitSuggestKub,
                unitSuggestKub,
                currency,
              )
            : onOpenWallet()
        }
        className="rpg-btn-brass h-7 px-2 text-[10px] font-bold shrink-0"
      >
        {walletConnected ? 'ตั้งขาย' : 'Wallet'}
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
  onBuyListingOnChain,
  onListGridItem,
  onListPouchMaterial,
  onCancelListing,
  onPostBuyOrder,
  onCancelBuyOrder,
  onFulfillBuyOrder,
}: MarketModalProps) {
  const [mode, setMode] = useState<'onchain' | 'p2p'>('onchain')
  const [swapOpen, setSwapOpen] = useState(false)
  const [swapKub, setSwapKub] = useState('0.01')
  const [buyingId, setBuyingId] = useState<string | null>(null)
  const [nftPrices, setNftPrices] = useState<Record<string, string>>({})
  const [nftCurrencies, setNftCurrencies] = useState<Record<string, 'KUB' | 'USDT'>>({})
  const [bagPrices, setBagPrices] = useState<Record<string, string>>({})
  const [bagCurrencies, setBagCurrencies] = useState<Record<string, 'KUB' | 'USDT'>>({})

  const tradableTemplates = useMemo(
    () =>
      Object.values(ITEM_TEMPLATES)
        .filter((t) => t.tradable)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [],
  )
  const [bidTplId, setBidTplId] = useState<string>('mat_mythril')
  const [bidQty, setBidQty] = useState('1')
  const [bidPrice, setBidPrice] = useState('0.0001')
  const [bidCurrency, setBidCurrency] = useState<MarketCurrency>('KUB')

  const f = snapshot.marketFilter
  const buyListings = snapshot.marketListings.filter((l) => !l.isMine)
  const myListings = snapshot.marketListings.filter((l) => l.isMine)
  const otherBids = snapshot.buyOrders.filter((b) => !b.isMine)
  const myBids = snapshot.buyOrders.filter((b) => b.isMine)

  const tradableGrid = snapshot.gridItems.filter((it) => it.tradable)
  const availablePouch = POUCH_SELL_DEFS.filter((p) => (snapshot.mats[p.matKey] || 0) > 0)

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

  const badge: Partial<Record<MarketTab, number>> = {
    buy: buyListings.length,
    bids: snapshot.buyOrders.length,
    sell: tradableGrid.length + availablePouch.length,
    mine: myListings.length + myBids.length,
    history: snapshot.marketHistory.length,
  }

  const walletConnected = Boolean(onChainWallet?.isConnected)
  const walletReady = Boolean(onChainWallet?.isOnActiveChain)
  const isMainnet = Boolean(onChainWallet?.isMainnet)

  const subtitleText = walletReady
    ? `🆔 ${shortAddress(snapshot.walletAddress)} · ${onChainWallet!.kubBalanceFormatted} ${onChainWallet!.nativeSymbol}${
        isMainnet ? ` · ${onChainWallet!.usdtBalanceFormatted} USDT` : ''
      }`
    : 'เชื่อม KUB Wallet เพื่อระบุตัวตนและโอน KUB / USDT ระหว่างผู้เล่น'

  const playerHasForOrder = (templateId: string, qty: number): boolean => {
    const tpl = ITEM_TEMPLATES[templateId]
    if (tpl?.matKey && (snapshot.mats[tpl.matKey] || 0) >= qty) return true
    return snapshot.gridItems.some(
      (it) => it.templateId === templateId && it.tradable && (it.qty || 1) >= qty,
    )
  }

  return (
    <ModalFrame
      open={open}
      onClose={onClose}
      title="ตลาดกลาง KUB / USDT (P2P)"
      subtitle={subtitleText}
      icon={<Scale className="h-3.5 w-3.5 text-[#52c997]" />}
      maxWidthClass="max-w-xl"
      heightClass="h-[min(76vh,calc(100dvh-1.5rem))]"
    >
      {/* Compact KUBLERX KUB -> USDT Swap Strip (Mainnet 96) */}
      {onChainWallet?.isOnActiveChain && isMainnet && (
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
              onClick={() => setSwapOpen((v) => !v)}
              className="shrink-0 flex items-center gap-1 rounded-sm border border-[#38bdf8]/35 bg-[#152433] px-2 py-0.5 text-[9.5px] font-semibold text-[#bae6fd] hover:border-[#38bdf8]/70 cursor-pointer"
            >
              <ArrowRightLeft className="h-2.5 w-2.5" />
              <span>{swapOpen ? 'ซ่อน' : 'แลก USDT'}</span>
            </button>
          </div>

          {swapOpen && (
            <div className="mt-1.5 flex items-center gap-1.5">
              <input
                type="number"
                min="0.0001"
                step="any"
                value={swapKub}
                onChange={(e) => setSwapKub(e.target.value)}
                aria-label="จำนวน KUB สำหรับแลก USDT"
                className={`${field} w-20 text-right`}
              />
              <span className="font-mono-code text-[10px] text-[#9e9384] flex-1 truncate">
                KUB →{' '}
                <strong className="text-[#7dd3fc]">
                  {onChainWallet.kubUsdtRate && Number.parseFloat(swapKub) > 0
                    ? `~${(Number.parseFloat(swapKub) * onChainWallet.kubUsdtRate).toFixed(4)} USDT`
                    : 'USDT'}
                </strong>
              </span>
              <button
                type="button"
                disabled={Boolean(onChainWallet.txBusyLabel)}
                onClick={() => void onChainWallet.onSwapKubToUsdt(swapKub)}
                className="rpg-btn-brass h-6 px-2.5 text-[10px] font-bold shrink-0 disabled:opacity-50"
              >
                {onChainWallet.txBusyLabel ? 'รอ tx…' : 'Swap'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Mode Switch: P2P Free Market vs On-Chain NFT Contract Market */}
      <div className="shrink-0 flex items-center justify-between gap-2 border-b border-[#b89862]/20 bg-[#14110e] px-2.5 py-1.5">
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => setMode('p2p')}
            className={`px-2 py-0.5 text-[10px] font-bold rounded-sm border ${
              mode === 'p2p'
                ? 'border-[#e4c68b] bg-[#2a2217] text-[#f2d69b]'
                : 'border-[#b89862]/25 bg-[#191511] text-[#9e9384]'
            }`}
          >
            P2P Free Market ({buyListings.length})
          </button>
          <button
            type="button"
            onClick={() => setMode('onchain')}
            className={`px-2 py-0.5 text-[10px] font-bold rounded-sm border ${
              mode === 'onchain'
                ? 'border-[#2ea875] bg-[#12261e] text-[#7ee2b4]'
                : 'border-[#b89862]/25 bg-[#191511] text-[#9e9384]'
            }`}
          >
            ⛓️ NFT Contract ({onChainMarket?.listings.length ?? 0})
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
          {onChainMarket?.contractsReady && isMainnet && (
            <div className="rpg-slot px-2.5 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-[#fca5a5] truncate">
                  🔑 Boss Summoning Seal
                </div>
                <div className="text-[9.5px] font-mono-code text-[#7dd3fc]">
                  0.05 Bridged USDT · On-Chain Contract
                </div>
              </div>
              <button
                type="button"
                disabled={!onChainMarket.isConnectedOnChain || Boolean(onChainMarket.busyLabel)}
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
                ERC-721 + Marketplace Contracts Ready — รอใส่ Address ใน .env
              </div>
              <div>
                ระหว่างนี้ใช้แท็บ <b>P2P Free Market</b> ด้านบนซื้อขายด้วย KUB &amp; USDT จริง (เริ่ม 0.0000001 KUB) ได้ทันที
              </div>
            </div>
          ) : (
            <>
              <div className="space-y-1.5">
                <div className="text-[9.5px] font-display uppercase tracking-wider text-[#cfa969] font-bold">
                  Active On-Chain NFT Listings ({onChainMarket.listings.length})
                </div>
                {onChainMarket.listings.length === 0 ? (
                  <div className="rpg-slot p-3 text-center text-[10.5px] text-[#8f8576]">
                    No active on-chain NFT listings yet.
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
                          ? `${formatKubPrice(Number(formatUnits(BigInt(l.price), USDT_DECIMALS)), 'USDT')} USDT`
                          : `${formatKubPrice(Number(formatEther(BigInt(l.price))), 'KUB')} KUB`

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

              {/* Sell ANY Tradable Backpack Item Directly On-Chain (Mint ERC-721 + List on VerdantMarketplace) */}
              <div className="space-y-1.5 pt-1 border-t border-[#b89862]/20">
                <div className="text-[9.5px] font-display uppercase tracking-wider text-[#f2d69b] font-bold">
                  ขายไอเทมจากกระเป๋าขึ้น Blockchain ({tradableGrid.length} ชิ้น · เพื่อนเห็นข้ามเครื่องทันที)
                </div>
                {!onChainMarket.isConnectedOnChain ? (
                  <div className="rpg-slot p-2.5 text-[10.5px] text-[#8f8576]">
                    เชื่อม KUB Wallet (Mainnet 96) เพื่อนำไอเทมทุกชิ้นในกระเป๋าขึ้นขายบน Blockchain
                  </div>
                ) : tradableGrid.length === 0 ? (
                  <div className="rpg-slot p-2.5 text-[10.5px] text-[#8f8576]">
                    ยังไม่มีไอเทม Tradable ในกระเป๋า — ออกฟาร์มมอนหรือคราฟต์ที่ Forge [C] แล้วมาตั้งขายได้เลย
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {tradableGrid.map((it) => {
                      const st = RARITY_STYLE[it.rarity] || RARITY_STYLE.common
                      const pVal = bagPrices[it.uid] ?? '0.0001'
                      const cVal = bagCurrencies[it.uid] ?? 'KUB'
                      return (
                        <div
                          key={it.uid}
                          className="rpg-slot px-2.5 py-2 flex items-center justify-between gap-1.5"
                          style={{ borderLeft: `2px solid ${st.hex}` }}
                        >
                          <Thumb item={it} hex={st.hex} border={st.border} bg={st.bg} />
                          <div className="min-w-0 flex-1">
                            <div className={`text-[10.5px] font-bold truncate ${st.text}`}>
                              {itemLabel(it)}
                            </div>
                            <div className="text-[9px] text-[#8f8576]">
                              Mint NFT + ตั้งขายบนเชน (ต่ำสุด 0.0000001)
                            </div>
                          </div>
                          <input
                            type="number"
                            min="0.0000001"
                            step="any"
                            value={pVal}
                            onChange={(e) =>
                              setBagPrices((prev) => ({ ...prev, [it.uid]: e.target.value }))
                            }
                            aria-label={`ราคาขาย ${it.name}`}
                            className={`${field} w-20 text-right text-[#7ee2b4]`}
                          />
                          <select
                            value={cVal}
                            onChange={(e) =>
                              setBagCurrencies((prev) => ({
                                ...prev,
                                [it.uid]: e.target.value as 'KUB' | 'USDT',
                              }))
                            }
                            aria-label={`สกุลเงิน ${it.name}`}
                            className={`${field} px-1`}
                          >
                            <option value="KUB">KUB</option>
                            {isMainnet && <option value="USDT">USDT</option>}
                          </select>
                          <button
                            type="button"
                            disabled={Boolean(onChainMarket.busyLabel)}
                            onClick={() => void onChainMarket.onMintAndListItem(it, pVal, cVal)}
                            className="rpg-btn-brass h-6 px-2 text-[10px] font-bold shrink-0"
                          >
                            {onChainMarket.busyLabel ? '…' : 'ขายบนเชน'}
                          </button>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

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
                    Mint a weapon NFT in Forge [C] first, then list it here (ราคาตั้งแต่ 0.0000001 KUB)!
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {onChainMarket.myRelics.map((r) => {
                      const st = RARITY_STYLE[r.rarity] || RARITY_STYLE.common
                      const pVal = nftPrices[r.tokenId] ?? '0.0001'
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
                            min="0.0000001"
                            step="any"
                            value={pVal}
                            onChange={(e) =>
                              setNftPrices((prev) => ({ ...prev, [r.tokenId]: e.target.value }))
                            }
                            aria-label={`List price for #${r.tokenId}`}
                            className={`${field} w-20 text-right text-[#7ee2b4]`}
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
                            {isMainnet && <option value="USDT">USDT</option>}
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
        <>
          {(onChainWallet?.errorMessage || onChainWallet?.lastTx) && (
            <div className="shrink-0 border-b border-[#b89862]/15 bg-[#120f0c] px-2.5 py-1 flex flex-wrap items-center justify-between gap-2 text-[10px]">
              {onChainWallet?.errorMessage ? (
                <span className="text-[#fca5a5] truncate">{onChainWallet.errorMessage}</span>
              ) : (
                <span className="text-[#9e9384]">Tx ล่าสุด:</span>
              )}
              {onChainWallet?.lastTx && (
                <a
                  href={onChainWallet.lastTx.explorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono-code text-[#7ee2b4] hover:underline"
                >
                  <span>✓ {onChainWallet.lastTx.label}</span>
                  <ExternalLink className="h-2.5 w-2.5" />
                </a>
              )}
            </div>
          )}

          <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
            <nav
              aria-label="หมวดตลาด"
              className="flex shrink-0 border-b border-[#b89862]/20 bg-[#120f0c] sm:w-28 sm:flex-col sm:border-b-0 sm:border-r"
            >
              {NAV.map((t) => {
                const active = snapshot.marketTab === t.id
                const n = badge[t.id]
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onChangeTab(t.id)}
                    className={`flex flex-1 items-center justify-center gap-1 border-b-2 px-2.5 py-2 text-[11px] font-semibold transition sm:flex-none sm:justify-between sm:border-b-0 sm:border-l-2 sm:py-2.5 ${
                      active
                        ? 'border-[#e4c68b] bg-[#1e1913] text-[#f5e7c9]'
                        : 'border-transparent text-[#8f8576] hover:bg-[#191511] hover:text-[#e8dfd0]'
                    }`}
                  >
                    <span>{t.label}</span>
                    {n !== undefined && n > 0 && (
                      <span className="font-mono-code text-[9px] text-[#7c7264]">{n}</span>
                    )}
                  </button>
                )
              })}
            </nav>

            <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-[#16130f]">
              {snapshot.marketTab === 'buy' && (
                <>
                  <div className="shrink-0 space-y-1.5 border-b border-[#b89862]/15 px-2.5 py-2">
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={f.query}
                        onChange={(e) => onChangeFilter({ query: e.target.value })}
                        placeholder="ค้นหาไอเทมหรือผู้ขาย…"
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
                      <Empty>ยังไม่มีรายการขาย</Empty>
                    ) : (
                      <ul className="divide-y divide-[#b89862]/10">
                        {filteredBuy.map((l) => {
                          const it = l.item
                          const st = RARITY_STYLE[it.rarity] || RARITY_STYLE.rare
                          const name = itemLabel(it)
                          const cur: MarketCurrency = l.currency || 'KUB'
                          const bal =
                            cur === 'USDT'
                              ? (onChainWallet?.usdtBalanceNumber ?? 0)
                              : (onChainWallet?.kubBalanceNumber ?? 0)
                          const canAfford = walletReady && bal >= l.price
                          const busy = buyingId === l.id || Boolean(onChainWallet?.txBusyLabel)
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
                                  <div
                                    className={`font-mono-code text-[11px] font-bold ${
                                      cur === 'USDT' ? 'text-[#7dd3fc]' : 'text-[#7ee2b4]'
                                    }`}
                                  >
                                    {formatKubPrice(l.price, cur)}
                                  </div>
                                  <div className="text-[8px] uppercase tracking-wide text-[#6f675c]">
                                    {cur}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  disabled={busy || (walletReady && !canAfford)}
                                  onClick={() => {
                                    if (!walletConnected || !walletReady) {
                                      onChainWallet?.onOpenWallet()
                                      return
                                    }
                                    setBuyingId(l.id)
                                    void onBuyListingOnChain(l.id).finally(() => setBuyingId(null))
                                  }}
                                  className={`h-7 shrink-0 px-2.5 text-[10px] font-bold ${
                                    !walletReady || (canAfford && !busy)
                                      ? 'rpg-btn-brass'
                                      : 'rpg-btn-iron opacity-50'
                                  }`}
                                >
                                  {buyingId === l.id
                                    ? '…'
                                    : !walletConnected
                                      ? 'Wallet'
                                      : `ซื้อ ${cur}`}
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

              {snapshot.marketTab === 'bids' && (
                <div className="flex min-h-0 flex-1 flex-col">
                  <div className="shrink-0 border-b border-[#b89862]/20 bg-[#1a1610] p-2.5 space-y-1.5">
                    <div className="text-[10px] font-display uppercase tracking-wider text-[#cfa969] font-bold">
                      ประกาศตั้งรับซื้อ (ตั้งราคาตั้งแต่ 0.0000001 KUB / 0.000001 USDT)
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <select
                        value={bidTplId}
                        onChange={(e) => setBidTplId(e.target.value)}
                        aria-label="เลือกไอเทมที่ต้องการรับซื้อ"
                        className={`${field} min-w-0 flex-1`}
                      >
                        {tradableTemplates.map((t) => (
                          <option key={t.templateId} value={t.templateId}>
                            {t.icon} {t.name} ({t.rarity})
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min="1"
                        max="99"
                        value={bidQty}
                        onChange={(e) => setBidQty(e.target.value)}
                        aria-label="จำนวน"
                        className={`${field} w-11 text-center`}
                      />
                      <input
                        type="number"
                        min="0.0000001"
                        step="any"
                        value={bidPrice}
                        onChange={(e) => setBidPrice(e.target.value)}
                        aria-label="ราคารับซื้อ"
                        className={`${field} w-20 text-right text-[#7dd3fc]`}
                      />
                      <select
                        value={bidCurrency}
                        onChange={(e) => setBidCurrency(e.target.value as MarketCurrency)}
                        aria-label="สกุลเงินรับซื้อ"
                        className={`${field} px-1`}
                      >
                        <option value="KUB">KUB</option>
                        {isMainnet && <option value="USDT">USDT</option>}
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          if (!walletConnected) {
                            onChainWallet?.onOpenWallet()
                            return
                          }
                          onPostBuyOrder(
                            bidTplId,
                            Number.parseInt(bidQty, 10) || 1,
                            Number.parseFloat(bidPrice) || 0.00001,
                            bidCurrency,
                          )
                        }}
                        className="rpg-btn-brass h-7 px-2.5 text-[10px] font-bold shrink-0"
                      >
                        {walletConnected ? 'ตั้งรับ' : 'Wallet'}
                      </button>
                    </div>
                  </div>

                  <div className="min-h-0 flex-1 overflow-y-auto">
                    {otherBids.length === 0 ? (
                      <Empty>ยังไม่มีคำสั่งตั้งรับซื้อจากผู้เล่นอื่น</Empty>
                    ) : (
                      <ul className="divide-y divide-[#b89862]/10">
                        {otherBids.map((o) => {
                          const tpl = ITEM_TEMPLATES[o.templateId]
                          const st = RARITY_STYLE[o.rarity] || RARITY_STYLE.common
                          const cur: MarketCurrency = o.currency || 'KUB'
                          const hasItem = playerHasForOrder(o.templateId, o.qty)
                          return (
                            <li
                              key={o.id}
                              className="flex items-center gap-2 px-2.5 py-2 hover:bg-[#1a1612]/70"
                            >
                              <Thumb item={tpl} hex={st.hex} border={st.border} bg={st.bg} />
                              <div className="min-w-0 flex-1">
                                <div className={`truncate text-[11px] font-semibold ${st.text}`}>
                                  รับซื้อ: {o.itemName}
                                  {o.qty > 1 ? ` ×${o.qty}` : ''}
                                </div>
                                <div className="truncate text-[9px] text-[#8f8576]">
                                  ผู้รับซื้อ: {o.buyer}
                                </div>
                              </div>
                              <div className="shrink-0 text-right">
                                <div
                                  className={`font-mono-code text-[11px] font-bold ${
                                    cur === 'USDT' ? 'text-[#7dd3fc]' : 'text-[#7ee2b4]'
                                  }`}
                                >
                                  {formatKubPrice(o.priceKub, cur)}
                                </div>
                                <div className="text-[8px] uppercase tracking-wide text-[#6f675c]">
                                  {cur}
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={!hasItem && walletConnected}
                                onClick={() => {
                                  if (!walletConnected) {
                                    onChainWallet?.onOpenWallet()
                                    return
                                  }
                                  onFulfillBuyOrder(o.id)
                                }}
                                className={`h-7 shrink-0 px-2.5 text-[10px] font-bold ${
                                  hasItem ? 'rpg-btn-brass' : 'rpg-btn-iron opacity-50'
                                }`}
                              >
                                {!walletConnected ? 'Wallet' : hasItem ? 'ขายให้เลย' : 'ไม่มีของ'}
                              </button>
                            </li>
                          )
                        })}
                      </ul>
                    )}
                  </div>
                </div>
              )}

              {snapshot.marketTab === 'sell' && (
                <div className="min-h-0 flex-1 overflow-y-auto">
                  {tradableGrid.length === 0 && availablePouch.length === 0 ? (
                    <Empty>
                      ยังไม่มีของสำหรับตั้งขาย — ออกฟาร์มมอน/ขุดแร่ หรือคราฟต์อาวุธที่โรงตีเหล็ก [C] แล้วตั้งราคาเองได้เลย
                    </Empty>
                  ) : (
                    <div className="divide-y divide-[#b89862]/10">
                      {tradableGrid.map((it) => (
                        <SellGridRow
                          key={it.uid}
                          item={it}
                          focused={snapshot.marketFocusUid === it.uid}
                          walletConnected={walletConnected}
                          isMainnet={isMainnet}
                          onOpenWallet={() => onChainWallet?.onOpenWallet()}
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
                          unitSuggestKub={p.suggestKub}
                          walletConnected={walletConnected}
                          isMainnet={isMainnet}
                          onOpenWallet={() => onChainWallet?.onOpenWallet()}
                          onList={onListPouchMaterial}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {snapshot.marketTab === 'mine' && (
                <div className="min-h-0 flex-1 overflow-y-auto">
                  {myListings.length === 0 && myBids.length === 0 ? (
                    <Empty>ยังไม่มีรายการตั้งขายหรือตั้งรับซื้อของกระเป๋านี้</Empty>
                  ) : (
                    <ul className="divide-y divide-[#b89862]/10">
                      {myListings.map((l) => {
                        const st = RARITY_STYLE[l.item.rarity] || RARITY_STYLE.common
                        const cur: MarketCurrency = l.currency || 'KUB'
                        return (
                          <li
                            key={l.id}
                            className="flex items-center gap-2 px-2.5 py-2 hover:bg-[#1a1612]/70"
                          >
                            <Thumb item={l.item} hex={st.hex} border={st.border} bg={st.bg} />
                            <div className="min-w-0 flex-1">
                              <div className={`truncate text-[11px] font-semibold ${st.text}`}>
                                [ขาย] {l.name || l.item.name}
                              </div>
                              <div className="font-mono-code text-[9px] text-[#7ee2b4]">
                                {formatKubPrice(l.price, cur)} {cur} · โอนตรงเข้ากระเป๋าคุณ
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
                      {myBids.map((o) => {
                        const tpl = ITEM_TEMPLATES[o.templateId]
                        const st = RARITY_STYLE[o.rarity] || RARITY_STYLE.common
                        const cur: MarketCurrency = o.currency || 'KUB'
                        return (
                          <li
                            key={o.id}
                            className="flex items-center gap-2 px-2.5 py-2 hover:bg-[#1a1612]/70"
                          >
                            <Thumb item={tpl} hex={st.hex} border={st.border} bg={st.bg} />
                            <div className="min-w-0 flex-1">
                              <div className={`truncate text-[11px] font-semibold ${st.text}`}>
                                [ตั้งรับ] {o.itemName}
                                {o.qty > 1 ? ` ×${o.qty}` : ''}
                              </div>
                              <div className="font-mono-code text-[9px] text-[#7dd3fc]">
                                รับซื้อ {formatKubPrice(o.priceKub, cur)} {cur}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => onCancelBuyOrder(o.id)}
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
                    <Empty>ยังไม่มีประวัติการซื้อขาย</Empty>
                  ) : (
                    <ul className="divide-y divide-[#b89862]/10">
                      {snapshot.marketHistory.map((h) => {
                        const cur: MarketCurrency = h.currency || 'KUB'
                        return (
                          <li key={h.id} className="flex items-center gap-2 px-2.5 py-2">
                            <span
                              className={`w-8 shrink-0 text-center font-mono-code text-[9.5px] font-bold ${
                                h.type === 'SELL' ? 'text-[#7ee2b4]' : 'text-[#7dd3fc]'
                              }`}
                            >
                              {h.type === 'SELL' ? 'ขาย' : 'ซื้อ'}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[11px] font-semibold text-[#efe6d6]">
                                {h.name}
                              </div>
                              <div className="flex items-center gap-1.5 truncate text-[9px] text-[#8f8576]">
                                <span>
                                  {h.counterparty} · {h.time}
                                </span>
                                {h.txHash && (
                                  <a
                                    href={getKubScanTxUrl(h.txHash, onChainWallet?.chainId)}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-0.5 text-[#7ee2b4] hover:underline"
                                  >
                                    <span>KubScan</span>
                                    <ExternalLink className="h-2.5 w-2.5" />
                                  </a>
                                )}
                              </div>
                            </div>
                            <div
                              className={`shrink-0 font-mono-code text-[11px] font-bold ${
                                h.amount >= 0 ? 'text-[#7ee2b4]' : 'text-[#fca5a5]'
                              }`}
                            >
                              {h.amount >= 0 ? '+' : '-'}
                              {formatKubPrice(Math.abs(h.amount), cur)} {cur}
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </ModalFrame>
  )
}
