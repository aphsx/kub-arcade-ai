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

export function MarketModal({
  open,
  snapshot,
  onChainWallet,
  onChainMarket,
  onClose,
}: MarketModalProps) {
  const [tab, setTab] = useState<ChainTab>('browse')
  const [query, setQuery] = useState('')
  const [txFilter, setTxFilter] = useState<'all' | SerializedMarketTx['kind']>('all')
  const [copiedTx, setCopiedTx] = useState<string | null>(null)
  const [swapOpen, setSwapOpen] = useState(false)
  const [swapKub, setSwapKub] = useState('0.01')
  const [nftPrices, setNftPrices] = useState<Record<string, string>>({})
  const [nftCurrencies, setNftCurrencies] = useState<Record<string, 'KUB' | 'USDT'>>({})
  const [bagPrices, setBagPrices] = useState<Record<string, string>>({})
  const [bagCurrencies, setBagCurrencies] = useState<Record<string, 'KUB' | 'USDT'>>({})

  const walletReady = Boolean(onChainWallet?.isOnActiveChain)
  const isMainnet = Boolean(onChainWallet?.isMainnet)

  const tradableGrid = snapshot.gridItems.filter((it) => it.tradable)
  const availablePouch = POUCH_SELL_DEFS.filter((p) => (snapshot.mats[p.matKey] || 0) > 0)
  const allListings = onChainMarket?.listings ?? []
  const filteredListings = allListings.filter((l) => {
    if (!query.trim()) return true
    const q = query.trim().toLowerCase()
    return `${l.relic.name} ${l.seller} #${l.tokenId}`.toLowerCase().includes(q)
  })

  const subtitleText = walletReady
    ? `🆔 ${shortAddress(snapshot.walletAddress)} · ${onChainWallet!.kubBalanceFormatted} ${onChainWallet!.nativeSymbol}${
        isMainnet ? ` · ${onChainWallet!.usdtBalanceFormatted} USDT` : ''
      }`
    : 'เชื่อม KUB Wallet (Mainnet 96) เพื่อซื้อขายบน Blockchain'

  const latestTx = onChainMarket?.lastTx ?? onChainWallet?.lastTx ?? null

  return (
    <ModalFrame
      open={open}
      onClose={onClose}
      title="ตลาดกลาง KUB Blockchain (100% On-Chain)"
      subtitle={subtitleText}
      icon={<Scale className="h-3.5 w-3.5 text-[#52c997]" />}
      maxWidthClass="max-w-xl"
      heightClass="h-[min(78vh,calc(100dvh-1.5rem))]"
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

      {/* Pure On-Chain Navigation Tabs + Live Refresh */}
      <div className="shrink-0 flex items-center justify-between gap-2 border-b border-[#b89862]/20 bg-[#14110e] px-2.5 py-1.5">
        <div className="flex gap-1 overflow-x-auto">
          <button
            type="button"
            onClick={() => setTab('browse')}
            className={`px-2.5 py-1 text-[10.5px] font-bold rounded-sm border shrink-0 ${
              tab === 'browse'
                ? 'border-[#2ea875] bg-[#12261e] text-[#7ee2b4]'
                : 'border-[#b89862]/25 bg-[#191511] text-[#9e9384]'
            }`}
          >
            ⛓️ ตลาดซื้อขาย ({allListings.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('sell_bag')}
            className={`px-2.5 py-1 text-[10.5px] font-bold rounded-sm border shrink-0 ${
              tab === 'sell_bag'
                ? 'border-[#e4c68b] bg-[#2a2217] text-[#f2d69b]'
                : 'border-[#b89862]/25 bg-[#191511] text-[#9e9384]'
            }`}
          >
            ตั้งขาย (
            {tradableGrid.length +
              availablePouch.length +
              (onChainMarket?.myRelics.length ?? 0)}
            )
          </button>
          <button
            type="button"
            onClick={() => setTab('txs')}
            className={`px-2.5 py-1 text-[10.5px] font-bold rounded-sm border shrink-0 ${
              tab === 'txs'
                ? 'border-[#c084fc] bg-[#241630] text-[#e9d5ff]'
                : 'border-[#b89862]/25 bg-[#191511] text-[#9e9384]'
            }`}
          >
            กิจกรรมตลาด ({onChainMarket?.txs.length ?? 0})
          </button>
        </div>
        {onChainMarket && (
          <button
            type="button"
            disabled={onChainMarket.isListingsLoading}
            onClick={() => void onChainMarket.onRefresh()}
            className="rpg-btn-iron px-2 py-1 text-[10px] text-[#7ee2b4] inline-flex items-center gap-1 shrink-0"
            title="ดึงรายการล่าสุดจาก KUB Blockchain"
          >
            <RefreshCw
              className={`h-3 w-3 ${onChainMarket.isListingsLoading ? 'animate-spin' : ''}`}
            />
            <span>รีเฟรช</span>
          </button>
        )}
      </div>

      {/* Main Content */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-[#16130f] p-2.5 space-y-2.5">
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
            {/* 1-Click USDT Boss Seal Utility (Mainnet 96) */}
            {isMainnet && (
              <div className="rpg-slot px-2.5 py-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-[#fca5a5] truncate">
                    🔑 Boss Summoning Seal (On-Chain)
                  </div>
                  <div className="text-[9.5px] font-mono-code text-[#7dd3fc]">
                    0.05 Bridged USDT · ซื้อผ่าน Smart Contract
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!onChainMarket.isConnectedOnChain || Boolean(onChainMarket.busyLabel)}
                  onClick={() =>
                    onChainMarket.isConnectedOnChain
                      ? void onChainMarket.onBuyBossSealUsdt()
                      : onChainWallet?.onOpenWallet()
                  }
                  className="rpg-btn-brass h-7 px-2.5 text-[10px] font-bold shrink-0"
                >
                  {onChainMarket.busyLabel ? '…' : 'Buy 0.05 USDT'}
                </button>
              </div>
            )}

            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ค้นหาชื่อไอเทม, #TokenID, หรือกระเป๋าเพื่อน (0x...)…"
              className={`${field} w-full`}
            />

            {filteredListings.length === 0 ? (
              <div className="rpg-slot p-5 text-center text-[11px] text-[#8f8576]">
                ยังไม่มีรายการขายบน Blockchain — ไปที่แท็บ <b>ตั้งขายจากกระเป๋า</b> เพื่อลงขายชิ้นแรกได้เลย
              </div>
            ) : (
              <div className="divide-y divide-[#b89862]/15 border border-[#b89862]/20 rounded-sm overflow-hidden">
                {filteredListings.map((l) => {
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
                      className="flex items-center justify-between gap-2 px-2.5 py-2 bg-[#181511] hover:bg-[#1e1a14]"
                      style={{ borderLeft: `3px solid ${st.hex}` }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className={`text-[11px] font-bold truncate ${st.text}`}>
                          #{l.tokenId} {l.relic.name}
                          {l.relic.plusLevel > 0 ? ` +${l.relic.plusLevel}` : ''}
                        </div>
                        <div className="font-mono-code text-[9.5px] text-[#9e9384] truncate">
                          ผู้ขาย: {isMine ? 'คุณ' : shortAddress(l.seller)} · ATK {l.relic.atk}
                          {l.relic.def > 0 ? ` · DEF ${l.relic.def}` : ''}
                          {l.relic.critBps > 0 ? ` · CRT ${(l.relic.critBps / 100).toFixed(0)}%` : ''}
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
                            ยกเลิก
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={Boolean(onChainMarket.busyLabel)}
                            onClick={() =>
                              onChainMarket.isConnectedOnChain
                                ? void onChainMarket.onBuyNft(l)
                                : onChainWallet?.onOpenWallet()
                            }
                            className="rpg-btn-brass h-6 px-2.5 text-[10px] font-bold"
                          >
                            {onChainMarket.isConnectedOnChain ? 'ซื้อ' : 'Wallet'}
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
          <div className="space-y-2">
            <div className="text-[10px] text-[#b8ab96] leading-relaxed">
              ทุกชิ้นจะถูก Mint เป็น ERC-721 NFT และขึ้นขายบน <b>VerdantMarketplace (KUB Mainnet 96)</b> — เพื่อนที่เปิดจากอีกเครื่องจะเห็นและกดซื้อด้วย KUB/USDT จริงได้ทันที (ตั้งราคาต่ำสุด <code className="text-[#7ee2b4]">0.0000001 KUB</code> / <code className="text-[#7dd3fc]">0.000001 USDT</code>)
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
                        <div className="text-[9px] text-[#8f8576]">Mint NFT + ตั้งขายบนเชน</div>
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
                        onClick={async () => {
                          const rec = await onChainMarket.onMintAndListItem(it, pVal, cVal)
                          if (rec) setTab('browse')
                        }}
                        className="rpg-btn-brass h-6 px-2 text-[10px] font-bold shrink-0"
                      >
                        ขายบนเชน
                      </button>
                    </div>
                  )
                })}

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
                      className="rpg-slot px-2.5 py-2 flex items-center justify-between gap-1.5"
                      style={{ borderLeft: `2px solid ${st.hex}` }}
                    >
                      <Thumb item={tpl} hex={st.hex} border={st.border} bg={st.bg} />
                      <div className="min-w-0 flex-1">
                        <div className={`text-[10.5px] font-bold truncate ${st.text}`}>
                          {p.label} <span className="text-[#8f8576] font-normal">×{have}</span>
                        </div>
                        <div className="text-[9px] text-[#8f8576]">Mint วัตถุดิบ + ตั้งขายบนเชน</div>
                      </div>
                      <input
                        type="number"
                        min="0.0000001"
                        step="any"
                        value={pVal}
                        onChange={(e) =>
                          setBagPrices((prev) => ({ ...prev, [key]: e.target.value }))
                        }
                        aria-label={`ราคาขาย ${p.label}`}
                        className={`${field} w-20 text-right text-[#7ee2b4]`}
                      />
                      <select
                        value={cVal}
                        onChange={(e) =>
                          setBagCurrencies((prev) => ({
                            ...prev,
                            [key]: e.target.value as 'KUB' | 'USDT',
                          }))
                        }
                        aria-label={`สกุลเงิน ${p.label}`}
                        className={`${field} px-1`}
                      >
                        <option value="KUB">KUB</option>
                        {isMainnet && <option value="USDT">USDT</option>}
                      </select>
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
                        className="rpg-btn-brass h-6 px-2 text-[10px] font-bold shrink-0"
                      >
                        ขายบนเชน
                      </button>
                    </div>
                  )
                })}

                {onChainMarket.myRelics.length > 0 && (
                  <div className="pt-2 border-t border-[#b89862]/20 space-y-1.5">
                    <div className="text-[9.5px] font-display uppercase tracking-wider text-[#7dd3fc] font-bold">
                      NFT บนเชนที่ยังไม่ได้ตั้งขาย ({onChainMarket.myRelics.length})
                    </div>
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
                              {r.plusLevel > 0 ? ` +${r.plusLevel}` : ''}
                            </div>
                            <div className="font-mono-code text-[9px] text-[#8f8576]">
                              ATK {r.atk}
                              {r.def > 0 ? ` · DEF ${r.def}` : ''} · ตั้งขายซ้ำได้เลย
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
                            aria-label={`ราคาตั้งขาย #${r.tokenId}`}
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
                            aria-label={`สกุลเงิน #${r.tokenId}`}
                            className={`${field} px-1`}
                          >
                            <option value="KUB">KUB</option>
                            {isMainnet && <option value="USDT">USDT</option>}
                          </select>
                          <button
                            type="button"
                            disabled={Boolean(onChainMarket.busyLabel)}
                            onClick={async () => {
                              const rec = await onChainMarket.onListNft(r.tokenId, pVal, cVal)
                              if (rec) setTab('browse')
                            }}
                            className="rpg-btn-brass h-6 px-2 text-[10px] font-bold shrink-0"
                          >
                            ตั้งขาย
                          </button>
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
            <div className="rpg-slot px-2.5 py-2 text-[10px] text-[#c9bda8] leading-relaxed">
              <b className="text-[#e9d5ff]">ฟีดสาธารณะ · ทุกคนเห็นเหมือนกัน</b> — ดึง event
              จริงจาก Smart Contract ตลาดกลาง (ตั้งขาย / ซื้อขาย / ยกเลิก / Boss Seal) ของ{' '}
              <b className="text-[#7ee2b4]">ผู้เล่นทุกกระเป๋า</b> ไม่ใช่ประวัติส่วนตัว · กดคัดลอก
              Tx Hash หรือเปิด KubScan ได้ทุกบรรทัด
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
