'use client'

import { ArrowRightLeft, Check, Copy, ExternalLink, RefreshCw, Scale } from 'lucide-react'
import { useState } from 'react'
import { formatEther, formatUnits } from 'viem'
import type { SerializedOnChainListing } from '@/app/api/market/listings/route'
import type { SerializedMarketTx } from '@/app/api/market/txs/route'
import { ItemIcon } from '@/components/game/ItemIcon'
import { USDT_DECIMALS } from '@/config/contracts'
import { formatKubPrice, shortAddress } from '@/config/economy'
import { ITEM_TEMPLATES, createItemInstance } from '@/game/data/catalog'
import { RARITY_STYLE } from '@/game/data/rarity'
import type { LastTxRecord } from '@/hooks/useKubWallet'
import type { OwnedOnChainRelic } from '@/hooks/useVerdantContracts'
import type {
  GameUISnapshot,
  ItemInstance,
  MarketCurrency,
  MarketFilter,
  MarketTab,
  MaterialKey,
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
  txs: SerializedMarketTx[]
  isTxsLoading: boolean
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

type ChainTab = 'browse' | 'sell_bag' | 'txs'

const POUCH_SELL_DEFS: Array<{
  matKey: MaterialKey
  tplId: string
  label: string
  defaultPrice: string
}> = [
  { matKey: 'wood', tplId: 'mat_wood', label: 'Timber Wood', defaultPrice: '0.00001' },
  { matKey: 'iron', tplId: 'mat_iron', label: 'Iron Ore', defaultPrice: '0.00002' },
  { matKey: 'rune', tplId: 'mat_rune', label: 'Runestone', defaultPrice: '0.00005' },
  { matKey: 'mythril', tplId: 'mat_mythril', label: 'Mythril Ore', defaultPrice: '0.0002' },
  { matKey: 'core', tplId: 'mat_core', label: 'Dragonheart Core', defaultPrice: '0.001' },
]

const field =
  'bg-[#0c0a08] border border-[#b89862]/30 px-2 py-1 font-mono-code text-[11px] text-[#e8dfd0] rounded-sm focus:border-[#e4c68b] focus:outline-none'

function itemLabel(item: ItemInstance): string {
  return `${item.name}${item.plus ? ` +${item.plus}` : ''}${item.qty > 1 ? ` ×${item.qty}` : ''}`
}

function CurrencyPick({
  value,
  onChange,
  allowUsdt,
}: {
  value: 'KUB' | 'USDT'
  onChange: (c: 'KUB' | 'USDT') => void
  allowUsdt: boolean
}) {
  return (
    <div className="flex shrink-0 overflow-hidden rounded-md border border-[#b89862]/40">
      <button
        type="button"
        onClick={() => onChange('KUB')}
        className={`px-2.5 py-1.5 text-[11px] font-bold ${
          value === 'KUB' ? 'bg-[#12261e] text-[#7ee2b4]' : 'bg-[#0c0a08] text-[#7c7264]'
        }`}
      >
        KUB
      </button>
      {allowUsdt && (
        <button
          type="button"
          onClick={() => onChange('USDT')}
          className={`px-2.5 py-1.5 text-[11px] font-bold border-l border-[#b89862]/40 ${
            value === 'USDT' ? 'bg-[#122230] text-[#7dd3fc]' : 'bg-[#0c0a08] text-[#7c7264]'
          }`}
        >
          USDT
        </button>
      )}
    </div>
  )
}

function relicToIconItem(relic: {
  name: string
  rarity: ItemInstance['rarity']
  plusLevel?: number
}): Partial<ItemInstance> {
  const match = Object.values(ITEM_TEMPLATES).find(
    (t) => t.name === relic.name || relic.name.startsWith(t.name),
  )
  if (match) {
    return {
      templateId: match.templateId,
      name: relic.name,
      rarity: relic.rarity,
      icon: match.icon,
      iconUrl: match.iconUrl,
      plus: relic.plusLevel || 0,
    }
  }
  return { name: relic.name, rarity: relic.rarity, icon: '⚔️', plus: relic.plusLevel || 0 }
}

function Thumb({
  item,
  size = 'lg',
}: {
  item: Partial<ItemInstance> | null | undefined
  hex: string
  border: string
  bg: string
  size?: 'md' | 'lg'
}) {
  const st = RARITY_STYLE[item?.rarity || 'common'] || RARITY_STYLE.common
  const box = size === 'lg' ? 'w-14 h-14' : 'w-11 h-11'
  const img = size === 'lg' ? 'w-11 h-11' : 'w-9 h-9'
  const emoji = size === 'lg' ? 'text-3xl' : 'text-2xl'
  return (
    <div
      className={`stud-card relative ${box} shrink-0 flex items-center justify-center overflow-hidden`}
      style={{ background: st.studBg }}
    >
      <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
      <ItemIcon
        item={item}
        showBurst
        imgClassName={`${img} object-contain pointer-events-none`}
        emojiClassName={`${emoji} leading-none pointer-events-none`}
      />
    </div>
  )
}

export function MarketModal({
  open,
  snapshot,
  onChainWallet,
  onChainMarket,
  onClose,
}: MarketModalProps) {
  const [tab, setTab] = useState<ChainTab>('browse')
  const [query, setQuery] = useState('')
  const [payFilter, setPayFilter] = useState<'all' | 'KUB' | 'USDT'>('all')
  const [txFilter, setTxFilter] = useState<'all' | SerializedMarketTx['kind']>('all')
  const [copiedTx, setCopiedTx] = useState<string | null>(null)
  const [swapOpen, setSwapOpen] = useState(false)
  const [swapKub, setSwapKub] = useState('0.01')
  const [helpOpen, setHelpOpen] = useState(false)
  const [nftPrices, setNftPrices] = useState<Record<string, string>>({})
  const [nftCurrencies, setNftCurrencies] = useState<Record<string, 'KUB' | 'USDT'>>({})
  const [bagPrices, setBagPrices] = useState<Record<string, string>>({})
  const [bagCurrencies, setBagCurrencies] = useState<Record<string, 'KUB' | 'USDT'>>({})

  const walletReady = Boolean(onChainWallet?.isOnActiveChain)
  const isMainnet = Boolean(onChainWallet?.isMainnet)
  const kubBal = onChainWallet?.kubBalanceNumber ?? 0
  const usdtBal = onChainWallet?.usdtBalanceNumber ?? 0

  const tradableGrid = snapshot.gridItems.filter((it) => it.tradable)
  const availablePouch = POUCH_SELL_DEFS.filter((p) => (snapshot.mats[p.matKey] || 0) > 0)
  const allListings = onChainMarket?.listings ?? []
  const filteredListings = allListings.filter((l) => {
    if (payFilter !== 'all' && l.currency !== payFilter) return false
    if (!query.trim()) return true
    const q = query.trim().toLowerCase()
    return `${l.relic.name} ${l.seller} #${l.tokenId}`.toLowerCase().includes(q)
  })
  const kubListingCount = allListings.filter((l) => l.currency === 'KUB').length
  const usdtListingCount = allListings.filter((l) => l.currency === 'USDT').length

  const subtitleText = walletReady
    ? `${shortAddress(snapshot.walletAddress)} · ยอด ${onChainWallet!.kubBalanceFormatted} KUB${
        isMainnet ? ` · ${onChainWallet!.usdtBalanceFormatted} USDT` : ''
      }`
    : 'เชื่อมกระเป๋าก่อนซื้อขาย'

  const latestTx = onChainMarket?.lastTx ?? onChainWallet?.lastTx ?? null
  const sellCount =
    tradableGrid.length + availablePouch.length + (onChainMarket?.myRelics.length ?? 0)

  return (
    <ModalFrame
      open={open}
      onClose={onClose}
      title="ตลาด KUB"
      subtitle={subtitleText}
      icon={<Scale className="h-3.5 w-3.5 text-[#3df24c]" />}
      headerGradient="linear-gradient(180deg, #3df24c 0%, #12ab22 100%)"
      maxWidthClass="max-w-4xl"
      heightClass="h-[min(88vh,calc(100dvh-1.5rem))]"
    >
      {/* Quick actions */}
      <div className="shrink-0 border-b-[3px] border-[#161820] bg-[#363c4a] px-3 py-2 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] text-[#c9bda8] leading-snug">
            จ่ายด้วย <b className="text-[#7ee2b4]">KUB</b> หรือ{' '}
            <b className="text-[#7dd3fc]">USDT</b> ตามที่ผู้ขายตั้ง
          </p>
          <div className="flex items-center gap-1.5 shrink-0">
            {isMainnet && onChainWallet?.isOnActiveChain && (
              <button
                type="button"
                onClick={() => setSwapOpen((v) => !v)}
                className="flex items-center gap-1 rounded-md border border-[#38bdf8]/40 bg-[#152433] px-2.5 py-1 text-[11px] font-semibold text-[#bae6fd]"
              >
                <ArrowRightLeft className="h-3.5 w-3.5" />
                <span>{swapOpen ? 'ปิดแลก' : 'แลก USDT'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setHelpOpen((v) => !v)}
              className="rounded-md border border-[#b89862]/35 px-2.5 py-1 text-[11px] text-[#cfa969]"
            >
              {helpOpen ? 'ปิดวิธีใช้' : '? วิธีใช้'}
            </button>
          </div>
        </div>

        {helpOpen && (
          <div className="rounded-md border border-[#b89862]/25 bg-[#0d0b09]/90 px-3 py-2.5 text-[11px] text-[#c9bda8] space-y-1.5 leading-relaxed">
            <div>
              <b className="text-[#7ee2b4]">ซื้อของ</b> — กดซื้อ แล้วจ่ายตามสกุลเงินที่ติดป้ายราคา
            </div>
            <div>
              <b className="text-[#f2d69b]">ขายของ</b> — เลือกไอเทม ใส่ราคา เลือก KUB หรือ USDT
              แล้วกดขาย
            </div>
            <div>
              <b className="text-[#7dd3fc]">ขาด USDT?</b> — กด «แลก USDT» ด้านบน เปลี่ยน KUB เป็น
              USDT
            </div>
          </div>
        )}

        {swapOpen && onChainWallet?.isOnActiveChain && isMainnet && (
          <div className="flex items-center gap-2">
            <input
              type="number"
              min="0.0001"
              step="any"
              value={swapKub}
              onChange={(e) => setSwapKub(e.target.value)}
              aria-label="จำนวน KUB สำหรับแลก USDT"
              className={`${field} w-24 text-right text-[12px]`}
            />
            <span className="text-[11px] text-[#9e9384] flex-1 truncate">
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
              className="rpg-btn-brass h-8 px-3 text-[11px] font-bold shrink-0 disabled:opacity-50"
            >
              {onChainWallet.txBusyLabel ? 'รอ…' : 'แลกเลย'}
            </button>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="shrink-0 flex items-center justify-between gap-2 border-b border-[#b89862]/20 bg-[#14110e] px-3 py-2">
        <div className="flex gap-1.5 overflow-x-auto">
          {(
            [
              ['browse', `ซื้อของ (${allListings.length})`, tab === 'browse'],
              ['sell_bag', `ขายของ (${sellCount})`, tab === 'sell_bag'],
              ['txs', `ประวัติ (${onChainMarket?.txs.length ?? 0})`, tab === 'txs'],
            ] as const
          ).map(([id, label, active]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`stud-btn px-3 py-1 text-[12px] shrink-0 stud-text-stroke-sm ${
                active
                  ? id === 'browse'
                    ? 'stud-btn-green'
                    : id === 'sell_bag'
                      ? 'stud-btn-gold'
                      : 'stud-btn-blue'
                  : 'stud-btn-slate opacity-85'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {onChainMarket && (
          <button
            type="button"
            disabled={onChainMarket.isListingsLoading}
            onClick={() => void onChainMarket.onRefresh()}
            className="rpg-btn-iron px-2.5 py-1.5 text-[11px] text-[#7ee2b4] inline-flex items-center gap-1.5 shrink-0"
            title="รีเฟรชรายการ"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${onChainMarket.isListingsLoading ? 'animate-spin' : ''}`}
            />
            <span>รีเฟรช</span>
          </button>
        )}
      </div>

      {/* Main Content */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-[#2f3442]/90 p-2.5 space-y-2.5">
        {(onChainMarket?.errorMessage || onChainWallet?.errorMessage) && (
          <div className="rounded-sm border border-[#b92b27]/60 bg-[#291414] px-2.5 py-1.5 text-[10.5px] text-[#fca5a5]">
            {onChainMarket?.errorMessage || onChainWallet?.errorMessage}
          </div>
        )}

        {latestTx && (
          <div className="rounded-sm border border-[#2ea875]/55 bg-[#12261e] px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10.5px]">
            <span className="text-[#7ee2b4] truncate">✓ {latestTx.label}</span>
            <a
              href={latestTx.explorerUrl}
              target="_blank"
              rel="noreferrer"
              className="font-mono-code text-[10px] text-[#7ee2b4] underline inline-flex items-center gap-0.5 shrink-0"
            >
              <span>KubScan</span>
              <ExternalLink className="h-2.5 w-2.5" />
            </a>
          </div>
        )}

        {onChainMarket?.busyLabel && (
          <div className="rounded-sm border border-[#e4c68b]/70 bg-[#261d0f] px-3 py-2.5 space-y-1">
            <div className="flex items-center gap-2 text-[11px] font-bold text-[#f5d896]">
              <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0 text-[#f5d896]" />
              <span>{onChainMarket.busyLabel}</span>
            </div>
            <div className="text-[10px] text-[#d8cbb4] leading-relaxed">
              เปิด <b>MetaMask</b> (มุมขวาบนเบราว์เซอร์) หรือแอป <b>KUB Wallet บนมือถือ</b> เพื่อกดยืนยัน (Confirm) ธุรกรรม — ห้ามปิดหน้าต่างนี้จนกว่าจะขึ้นแถบสีเขียว + ลิงก์ KubScan
            </div>
          </div>
        )}

        {!onChainMarket?.contractsReady ? (
          <div className="rpg-slot p-4 text-center text-[11px] text-[#fca5a5]">
            ยังไม่ได้ตั้งค่า `NEXT_PUBLIC_RELIC_NFT_ADDRESS` และ `NEXT_PUBLIC_MARKETPLACE_ADDRESS`
          </div>
        ) : tab === 'browse' ? (
          <>
            {/* Boss Seal shortcut */}
            {isMainnet && (
              <div className="rpg-slot px-3 py-2.5 flex items-center gap-3">
                <div className="w-14 h-14 shrink-0 rounded-md border border-[#fca5a5]/40 bg-[#291414] flex items-center justify-center text-3xl">
                  🔑
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-bold text-[#fca5a5]">ตราซัมมอนบอส</div>
                  <div className="text-[11px] text-[#9e9384]">ใช้ซัมมอน Elder Wyvern · ราคา 0.05 USDT</div>
                </div>
                <button
                  type="button"
                  disabled={!onChainMarket.isConnectedOnChain || Boolean(onChainMarket.busyLabel)}
                  onClick={() =>
                    onChainMarket.isConnectedOnChain
                      ? void onChainMarket.onBuyBossSealUsdt()
                      : onChainWallet?.onOpenWallet()
                  }
                  className="rpg-btn-brass h-10 px-3 text-[12px] font-bold shrink-0"
                >
                  {onChainMarket.busyLabel ? '…' : 'ซื้อ 0.05 USDT'}
                </button>
              </div>
            )}

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['all', `ทั้งหมด (${allListings.length})`],
                  ['KUB', `ราคา KUB (${kubListingCount})`],
                  ['USDT', `ราคา USDT (${usdtListingCount})`],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPayFilter(id)}
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-md border ${
                    payFilter === id
                      ? id === 'USDT'
                        ? 'border-[#38bdf8] bg-[#122230] text-[#7dd3fc]'
                        : id === 'KUB'
                          ? 'border-[#2ea875] bg-[#12261e] text-[#7ee2b4]'
                          : 'border-[#e4c68b] bg-[#2a2217] text-[#f2d69b]'
                      : 'border-[#b89862]/25 bg-[#191511] text-[#9e9384]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ค้นหาชื่อไอเทม…"
              className={`${field} w-full text-[12px] py-1.5`}
            />

            {filteredListings.length === 0 ? (
              <div className="rpg-slot p-6 text-center text-[12px] text-[#8f8576]">
                {allListings.length === 0
                  ? 'ยังไม่มีของขาย — ไปแท็บ «ขายของ» เพื่อลงขายชิ้นแรก'
                  : `ไม่มีรายการในหมวด ${payFilter === 'all' ? 'นี้' : payFilter}`}
              </div>
            ) : (
              <div className="space-y-2">
                {filteredListings.map((l) => {
                  const st = RARITY_STYLE[l.relic.rarity] || RARITY_STYLE.common
                  const isMine =
                    Boolean(onChainMarket.walletAddress) &&
                    l.seller.toLowerCase() === onChainMarket.walletAddress!.toLowerCase()
                  const priceNum =
                    l.currency === 'USDT'
                      ? Number(formatUnits(BigInt(l.price), USDT_DECIMALS))
                      : Number(formatEther(BigInt(l.price)))
                  const priceDisplay = `${formatKubPrice(priceNum, l.currency)} ${l.currency}`
                  const bal = l.currency === 'USDT' ? usdtBal : kubBal
                  const canAfford = walletReady && bal >= priceNum
                  const buyLabel = !onChainMarket.isConnectedOnChain
                    ? 'เชื่อมกระเป๋า'
                    : !canAfford
                      ? l.currency === 'USDT'
                        ? 'USDT ไม่พอ'
                        : 'KUB ไม่พอ'
                      : 'ซื้อ'

                  return (
                    <div
                      key={l.listingId}
                      className="rpg-slot px-3 py-2.5 flex items-center gap-3"
                      style={{ borderLeft: `3px solid ${st.hex}` }}
                    >
                      <Thumb
                        item={relicToIconItem(l.relic)}
                        hex={st.hex}
                        border={st.border}
                        bg={st.bg}
                      />
                      <div className="min-w-0 flex-1">
                        <div className={`text-[13px] font-bold truncate ${st.text}`}>
                          {l.relic.name}
                          {l.relic.plusLevel > 0 ? ` +${l.relic.plusLevel}` : ''}
                        </div>
                        <div className="text-[11px] text-[#9e9384] truncate">
                          ATK {l.relic.atk}
                          {l.relic.def > 0 ? ` · DEF ${l.relic.def}` : ''}
                          {' · '}
                          {isMine ? 'ของคุณ' : `ขายโดย ${shortAddress(l.seller)}`}
                        </div>
                        {!isMine && walletReady && !canAfford && (
                          <div className="text-[10px] text-[#fca5a5]">
                            ยอดไม่พอ
                            {l.currency === 'USDT' ? ' — กด «แลก USDT» ด้านบน' : ''}
                          </div>
                        )}
                      </div>
                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <span
                          className={`text-[14px] font-bold ${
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
                            className="rpg-btn-iron h-8 px-3 text-[11px] text-[#e5989b]"
                          >
                            ยกเลิกขาย
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={
                              Boolean(onChainMarket.busyLabel) ||
                              (onChainMarket.isConnectedOnChain && !canAfford)
                            }
                            onClick={() => {
                              if (!onChainMarket.isConnectedOnChain) {
                                onChainWallet?.onOpenWallet()
                                return
                              }
                              if (!canAfford && l.currency === 'USDT') {
                                setSwapOpen(true)
                                return
                              }
                              void onChainMarket.onBuyNft(l)
                            }}
                            className={`h-8 px-3.5 text-[12px] font-bold ${
                              canAfford || !onChainMarket.isConnectedOnChain
                                ? 'rpg-btn-brass'
                                : 'rpg-btn-iron opacity-60'
                            }`}
                          >
                            {buyLabel}
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </>
        ) : tab === 'sell_bag' ? (
          <div className="space-y-2.5">
            <div className="text-[12px] text-[#b8ab96] leading-relaxed">
              เลือกของ → ใส่ราคา → เลือก <b className="text-[#7ee2b4]">KUB</b> หรือ{' '}
              <b className="text-[#7dd3fc]">USDT</b> → กดขาย
            </div>

            {!onChainMarket.isConnectedOnChain ? (
              <div className="rpg-slot p-4 text-center space-y-2">
                <div className="text-[11px] text-[#fca5a5]">
                  เชื่อม KUB Wallet (Mainnet 96) ก่อนตั้งขายบน Blockchain
                </div>
                <button
                  type="button"
                  onClick={() => onChainWallet?.onOpenWallet()}
                  className="rpg-btn-brass px-3 py-1.5 text-[11px] font-bold"
                >
                  เชื่อม KUB Wallet
                </button>
              </div>
            ) : tradableGrid.length === 0 &&
              availablePouch.length === 0 &&
              onChainMarket.myRelics.length === 0 ? (
              <div className="rpg-slot p-4 text-center text-[11px] text-[#8f8576]">
                ยังไม่มีไอเทมหรือแร่ในกระเป๋า — ออกฟาร์มมอน/ขุดแร่ หรือคราฟต์ที่โรงตีเหล็ก [C]
                แล้วกลับมาตั้งขายได้เลย
              </div>
            ) : (
              <div className="space-y-1.5">
                {tradableGrid.length > 0 && (
                  <div className="text-[11px] font-bold uppercase tracking-wide text-[#e4c68b]">
                    ไอเทมในกระเป๋า
                  </div>
                )}
                {tradableGrid.map((it) => {
                  const st = RARITY_STYLE[it.rarity] || RARITY_STYLE.common
                  const pVal = bagPrices[it.uid] ?? '0.0001'
                  const cVal = bagCurrencies[it.uid] ?? 'KUB'
                  return (
                    <div
                      key={it.uid}
                      className="rpg-slot px-3 py-2.5 flex flex-wrap items-center gap-2.5"
                      style={{ borderLeft: `3px solid ${st.hex}` }}
                    >
                      <Thumb item={it} hex={st.hex} border={st.border} bg={st.bg} />
                      <div className="min-w-0 flex-1 basis-[8rem]">
                        <div className={`text-[13px] font-bold truncate ${st.text}`}>
                          {itemLabel(it)}
                        </div>
                        <div className="text-[11px] text-[#8f8576]">ขายเป็น NFT บนเชน</div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                        <input
                          type="number"
                          min="0.0000001"
                          step="any"
                          value={pVal}
                          onChange={(e) =>
                            setBagPrices((prev) => ({ ...prev, [it.uid]: e.target.value }))
                          }
                          aria-label={`ราคาขาย ${it.name}`}
                          className={`${field} w-24 text-right text-[12px] text-[#7ee2b4]`}
                          placeholder="ราคา"
                        />
                        <CurrencyPick
                          value={cVal}
                          allowUsdt={isMainnet}
                          onChange={(c) => setBagCurrencies((prev) => ({ ...prev, [it.uid]: c }))}
                        />
                        <button
                          type="button"
                          disabled={Boolean(onChainMarket.busyLabel)}
                          onClick={async () => {
                            const rec = await onChainMarket.onMintAndListItem(it, pVal, cVal)
                            if (rec) setTab('browse')
                          }}
                          className="rpg-btn-brass h-9 px-3 text-[12px] font-bold shrink-0"
                        >
                          ขาย
                        </button>
                      </div>
                    </div>
                  )
                })}

                {availablePouch.length > 0 && (
                  <div className="text-[11px] font-bold uppercase tracking-wide text-[#7dd3fc] pt-1">
                    แร่ / วัตถุดิบ
                  </div>
                )}
                {availablePouch.map((p) => {
                  const tpl = ITEM_TEMPLATES[p.tplId]
                  const st = RARITY_STYLE[tpl?.rarity || 'common']
                  const key = `mat:${p.matKey}`
                  const pVal = bagPrices[key] ?? p.defaultPrice
                  const cVal = bagCurrencies[key] ?? 'KUB'
                  const have = snapshot.mats[p.matKey] || 0
                  return (
                    <div
                      key={key}
                      className="rpg-slot px-3 py-2.5 flex flex-wrap items-center gap-2.5"
                      style={{ borderLeft: `3px solid ${st.hex}` }}
                    >
                      <Thumb item={tpl} hex={st.hex} border={st.border} bg={st.bg} />
                      <div className="min-w-0 flex-1 basis-[8rem]">
                        <div className={`text-[13px] font-bold truncate ${st.text}`}>
                          {p.label}{' '}
                          <span className="text-[#8f8576] font-normal text-[12px]">×{have}</span>
                        </div>
                        <div className="text-[11px] text-[#8f8576]">ขายทีละ 1 ชิ้น</div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                        <input
                          type="number"
                          min="0.0000001"
                          step="any"
                          value={pVal}
                          onChange={(e) =>
                            setBagPrices((prev) => ({ ...prev, [key]: e.target.value }))
                          }
                          aria-label={`ราคาขาย ${p.label}`}
                          className={`${field} w-24 text-right text-[12px] text-[#7ee2b4]`}
                          placeholder="ราคา"
                        />
                        <CurrencyPick
                          value={cVal}
                          allowUsdt={isMainnet}
                          onChange={(c) => setBagCurrencies((prev) => ({ ...prev, [key]: c }))}
                        />
                        <button
                          type="button"
                          disabled={Boolean(onChainMarket.busyLabel)}
                          onClick={async () => {
                            const inst = createItemInstance(p.tplId, {
                              qty: 1,
                              tradable: true,
                              origin: 'farm',
                            })
                            if (inst) {
                              const rec = await onChainMarket.onMintAndListItem(inst, pVal, cVal)
                              if (rec) setTab('browse')
                            }
                          }}
                          className="rpg-btn-brass h-9 px-3 text-[12px] font-bold shrink-0"
                        >
                          ขาย
                        </button>
                      </div>
                    </div>
                  )
                })}

                {onChainMarket.myRelics.length > 0 && (
                  <div className="pt-2 border-t border-[#b89862]/20 space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wide text-[#c084fc]">
                      NFT ของฉันที่ยังไม่ได้ขาย ({onChainMarket.myRelics.length})
                    </div>
                    {onChainMarket.myRelics.map((r) => {
                      const st = RARITY_STYLE[r.rarity] || RARITY_STYLE.common
                      const pVal = nftPrices[r.tokenId] ?? '0.0001'
                      const cVal = nftCurrencies[r.tokenId] ?? 'KUB'
                      return (
                        <div
                          key={r.tokenId}
                          className="rpg-slot px-3 py-2.5 flex flex-wrap items-center gap-2.5"
                          style={{ borderLeft: `3px solid ${st.hex}` }}
                        >
                          <Thumb
                            item={relicToIconItem(r)}
                            hex={st.hex}
                            border={st.border}
                            bg={st.bg}
                          />
                          <div className="min-w-0 flex-1 basis-[8rem]">
                            <div className={`text-[13px] font-bold truncate ${st.text}`}>
                              {r.name}
                              {r.plusLevel > 0 ? ` +${r.plusLevel}` : ''}
                            </div>
                            <div className="text-[11px] text-[#8f8576]">
                              ATK {r.atk}
                              {r.def > 0 ? ` · DEF ${r.def}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                            <input
                              type="number"
                              min="0.0000001"
                              step="any"
                              value={pVal}
                              onChange={(e) =>
                                setNftPrices((prev) => ({ ...prev, [r.tokenId]: e.target.value }))
                              }
                              aria-label={`ราคาตั้งขาย #${r.tokenId}`}
                              className={`${field} w-24 text-right text-[12px] text-[#7ee2b4]`}
                              placeholder="ราคา"
                            />
                            <CurrencyPick
                              value={cVal}
                              allowUsdt={isMainnet}
                              onChange={(c) =>
                                setNftCurrencies((prev) => ({ ...prev, [r.tokenId]: c }))
                              }
                            />
                            <button
                              type="button"
                              disabled={Boolean(onChainMarket.busyLabel)}
                              onClick={async () => {
                                const rec = await onChainMarket.onListNft(r.tokenId, pVal, cVal)
                                if (rec) setTab('browse')
                              }}
                              className="rpg-btn-brass h-9 px-3 text-[12px] font-bold shrink-0"
                            >
                              ขาย
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            <div className="text-[12px] text-[#c9bda8] leading-relaxed">
              ประวัติซื้อขายบนเชนของทุกคน · กดดูบน KubScan ได้
            </div>

            <div className="flex flex-wrap gap-1">
              {(
                [
                  ['all', 'ทั้งหมด'],
                  ['LISTED', 'ตั้งขาย'],
                  ['SOLD', 'ซื้อขาย'],
                  ['CANCELLED', 'ยกเลิก'],
                  ['BOSS_SEAL', 'Boss Seal'],
                ] as const
              ).map(([id, label]) => {
                const count =
                  id === 'all'
                    ? onChainMarket.txs.length
                    : onChainMarket.txs.filter((t) => t.kind === id).length
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTxFilter(id)}
                    className={`px-2 py-0.5 text-[10px] font-bold rounded-sm border ${
                      txFilter === id
                        ? 'border-[#c084fc] bg-[#241630] text-[#e9d5ff]'
                        : 'border-[#b89862]/25 bg-[#191511] text-[#9e9384]'
                    }`}
                  >
                    {label} ({count})
                  </button>
                )
              })}
            </div>

            {(() => {
              const me = onChainMarket.walletAddress?.toLowerCase() ?? null
              const rows =
                txFilter === 'all'
                  ? onChainMarket.txs
                  : onChainMarket.txs.filter((t) => t.kind === txFilter)
              const addrLabel = (addr?: string) => {
                if (!addr) return null
                const isMe = Boolean(me && addr.toLowerCase() === me)
                return (
                  <span className={isMe ? 'text-[#7ee2b4] font-bold' : 'text-[#d9cebc]'}>
                    {isMe ? `คุณ (${shortAddress(addr)})` : shortAddress(addr)}
                  </span>
                )
              }

              if (rows.length === 0) {
                return (
                  <div className="rpg-slot p-4 text-center text-[11px] text-[#8f8576]">
                    {onChainMarket.isTxsLoading
                      ? 'กำลังดึงกิจกรรมตลาดจาก KUB Blockchain…'
                      : 'ยังไม่มีธุรกรรมในหมวดนี้'}
                  </div>
                )
              }

              return (
                <div className="divide-y divide-[#b89862]/15 border border-[#b89862]/20 rounded-sm overflow-hidden">
                  {rows.map((tx, idx) => {
                    const involvesMe = Boolean(
                      me &&
                        ((tx.seller && tx.seller.toLowerCase() === me) ||
                          (tx.buyer && tx.buyer.toLowerCase() === me)),
                    )
                    const badgeStyle =
                      tx.kind === 'SOLD'
                        ? 'bg-[#12261e] text-[#7ee2b4] border-[#2ea875]/50'
                        : tx.kind === 'LISTED'
                          ? 'bg-[#2a2217] text-[#f2d69b] border-[#e4c68b]/50'
                          : tx.kind === 'BOSS_SEAL'
                            ? 'bg-[#122230] text-[#7dd3fc] border-[#38bdf8]/50'
                            : 'bg-[#291414] text-[#fca5a5] border-[#b92b27]/50'
                    const kindLabel =
                      tx.kind === 'SOLD'
                        ? 'ขายสำเร็จ'
                        : tx.kind === 'LISTED'
                          ? 'ตั้งขายสำเร็จ'
                          : tx.kind === 'BOSS_SEAL'
                            ? 'ซื้อ Seal สำเร็จ'
                            : 'ยกเลิกสำเร็จ'
                    const priceLabel = tx.price
                      ? tx.currency === 'USDT'
                        ? `${formatKubPrice(Number(formatUnits(BigInt(tx.price), USDT_DECIMALS)), 'USDT')} USDT`
                        : `${formatKubPrice(Number(formatEther(BigInt(tx.price))), 'KUB')} KUB`
                      : null

                    return (
                      <div
                        key={`${tx.txHash}-${idx}`}
                        className={`px-2.5 py-2 space-y-1 ${
                          involvesMe
                            ? 'bg-[#12261e]/55 hover:bg-[#152c22]'
                            : 'bg-[#181511] hover:bg-[#1e1a14]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[9.5px] font-bold rounded-sm border border-[#2ea875]/55 bg-[#12261e] text-[#7ee2b4] shrink-0">
                              <Check className="h-2.5 w-2.5" />
                              <span>Success</span>
                            </span>
                            <span
                              className={`px-1.5 py-0.5 text-[9.5px] font-bold rounded-sm border shrink-0 ${badgeStyle}`}
                            >
                              {kindLabel}
                            </span>
                            {involvesMe && (
                              <span className="px-1.5 py-0.5 text-[9px] font-bold rounded-sm border border-[#2ea875]/45 bg-[#12261e] text-[#7ee2b4]">
                                เกี่ยวข้องกับคุณ
                              </span>
                            )}
                            {tx.tokenId && (
                              <span className="font-mono-code text-[10.5px] font-bold text-[#f3ead8]">
                                NFT #{tx.tokenId}
                              </span>
                            )}
                            <span className="font-mono-code text-[9px] text-[#7c7264]">
                              Block #{tx.blockNumber}
                            </span>
                          </div>
                          {priceLabel && (
                            <span
                              className={`font-mono-code text-[10.5px] font-bold shrink-0 ${
                                tx.currency === 'USDT' ? 'text-[#7dd3fc]' : 'text-[#7ee2b4]'
                              }`}
                            >
                              {priceLabel}
                            </span>
                          )}
                        </div>

                        <div className="text-[9.5px] font-mono-code truncate">
                          {tx.kind === 'SOLD' ? (
                            <>
                              {addrLabel(tx.seller)}
                              <span className="text-[#7c7264]"> → ขายให้ → </span>
                              {addrLabel(tx.buyer)}
                            </>
                          ) : tx.kind === 'LISTED' || tx.kind === 'CANCELLED' ? (
                            <>
                              <span className="text-[#7c7264]">ผู้เล่น </span>
                              {addrLabel(tx.seller)}
                            </>
                          ) : (
                            <>
                              <span className="text-[#7c7264]">ผู้เล่น </span>
                              {addrLabel(tx.buyer)}
                            </>
                          )}
                        </div>

                        <div className="flex items-center justify-end gap-1.5 text-[9.5px] font-mono-code">
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(tx.txHash)
                              setCopiedTx(tx.txHash)
                              window.setTimeout(() => setCopiedTx(null), 1500)
                            }}
                            className="inline-flex items-center gap-1 text-[#d9cebc] hover:text-white cursor-pointer"
                            title={`คัดลอก Tx Hash: ${tx.txHash}`}
                          >
                            {copiedTx === tx.txHash ? (
                              <Check className="h-2.5 w-2.5 text-[#7ee2b4]" />
                            ) : (
                              <Copy className="h-2.5 w-2.5" />
                            )}
                            <span>
                              {tx.txHash.slice(0, 10)}…{tx.txHash.slice(-6)}
                            </span>
                          </button>
                          <a
                            href={tx.explorerUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-0.5 text-[#7ee2b4] hover:underline"
                          >
                            <span>KubScan</span>
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )
            })()}
          </div>
        )}
      </div>
    </ModalFrame>
  )
}
