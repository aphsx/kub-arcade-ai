'use client'

import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  RefreshCw,
  RotateCcw,
  Scale,
  ShieldCheck,
  X,
} from 'lucide-react'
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
import type { ListingStepperState, OwnedOnChainRelic } from '@/hooks/useVerdantContracts'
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
  listingStepper?: ListingStepperState | null
  onRetryListingStep?: () => Promise<LastTxRecord | null>
  onDismissListingStepper?: () => void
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
  { matKey: 'herb', tplId: 'mat_herb', label: 'Wild Herb', defaultPrice: '0.00001' },
  { matKey: 'coral', tplId: 'mat_coral', label: 'Sea Coral', defaultPrice: '0.00002' },
  { matKey: 'iron', tplId: 'mat_iron', label: 'Iron Ore', defaultPrice: '0.00002' },
  { matKey: 'rune', tplId: 'mat_rune', label: 'Runestone', defaultPrice: '0.00005' },
  { matKey: 'sunstone', tplId: 'mat_sunstone', label: 'Sunstone', defaultPrice: '0.00008' },
  { matKey: 'mythril', tplId: 'mat_mythril', label: 'Mythril Ore', defaultPrice: '0.0002' },
  { matKey: 'frostcrystal', tplId: 'mat_frostcrystal', label: 'Frostcrystal', defaultPrice: '0.0003' },
  { matKey: 'astralOre', tplId: 'mat_astral_ore', label: 'Astral Ore', defaultPrice: '0.0008' },
  { matKey: 'core', tplId: 'mat_core', label: 'Dragonheart Core', defaultPrice: '0.001' },
  { matKey: 'pureOre', tplId: 'mat_pure_ore', label: 'Pure Ore Catalyst', defaultPrice: '0.00015' },
  { matKey: 'pristineOre', tplId: 'mat_pristine_ore', label: 'Pristine Ore Catalyst', defaultPrice: '0.0005' },
  { matKey: 'alloyIron', tplId: 'mat_alloy_iron', label: 'Tempered Iron Alloy (T1)', defaultPrice: '0.0001' },
  { matKey: 'alloyRunesteel', tplId: 'mat_alloy_runesteel', label: 'Runesteel Alloy (T2)', defaultPrice: '0.00025' },
  { matKey: 'alloySunMythril', tplId: 'mat_alloy_sun_mythril', label: 'Sun-Mythril Ingot (T3)', defaultPrice: '0.0006' },
  { matKey: 'alloyDragonfrost', tplId: 'mat_alloy_dragonfrost', label: 'Dragonfrost Alloy (T4)', defaultPrice: '0.0012' },
  { matKey: 'alloyAstralVoid', tplId: 'mat_alloy_astral_void', label: 'Astral-Void Ingot (T5)', defaultPrice: '0.0025' },
]

const field =
  'bg-[#161922] border-2 border-[#161820] px-2.5 py-1.5 font-mono-code text-xs font-bold text-white rounded-[7px] shadow-[inset_0_2px_4px_rgba(0,0,0,0.45)] focus:border-[#2ca4ff] focus:outline-none'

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
    <div className="flex shrink-0 overflow-hidden rounded-[7px] border-2 border-[#161820] shadow-[0_2px_0_#161820]">
      <button
        type="button"
        onClick={() => onChange('KUB')}
        className={`px-2.5 py-1.5 font-display text-[11px] font-extrabold cursor-pointer transition ${
          value === 'KUB'
            ? 'bg-[#16a34a] text-white stud-text-stroke-sm'
            : 'bg-[#1a1e28] text-[#8f99b0] hover:text-white'
        }`}
      >
        KUB
      </button>
      {allowUsdt && (
        <button
          type="button"
          onClick={() => onChange('USDT')}
          className={`px-2.5 py-1.5 font-display text-[11px] font-extrabold border-l-2 border-[#161820] cursor-pointer transition ${
            value === 'USDT'
              ? 'bg-[#006be6] text-white stud-text-stroke-sm'
              : 'bg-[#1a1e28] text-[#8f99b0] hover:text-white'
          }`}
        >
          USDT
        </button>
      )}
    </div>
  )
}

const RECIPE_TEMPLATE_ALIAS: Array<[string, string]> = [
  ['elven recurve bow', 'wpn_elven_bow'],
  ['mythril stormbow', 'wpn_mythril_bow'],
  ['sunforged dragonbow', 'wpn_dragon_bow'],
]

function findTemplateForRelicName(rawName: string, rarity: ItemInstance['rarity']) {
  const clean = rawName
    .replace(/\s*\[[^\]]+\]\s*/g, ' ')
    .replace(/\s*\+\d+\s*$/, '')
    .trim()
    .toLowerCase()

  for (const [alias, tplId] of RECIPE_TEMPLATE_ALIAS) {
    if (clean === alias || clean.startsWith(alias)) {
      const tpl = ITEM_TEMPLATES[tplId]
      if (tpl) return tpl
    }
  }

  const allTemplates = Object.values(ITEM_TEMPLATES)
  const exact = allTemplates.find(
    (t) => t.name.toLowerCase() === clean || clean.startsWith(t.name.toLowerCase()),
  )
  if (exact) return exact

  // Keyword fallback so crafted/renamed NFTs still render a matching 3D weapon/gear icon
  const keywordModel: Array<[RegExp, (t: (typeof allTemplates)[number]) => boolean]> = [
    [/bow/, (t) => t.weaponModel === 'bow'],
    [/dagger|sai|fang|kris/, (t) => t.weaponModel === 'dagger'],
    [/claw|knuckle|fist/, (t) => t.weaponModel === 'fist'],
    [/hammer|mace|morningstar/, (t) => t.weaponModel === 'hammer'],
    [/spear|halberd/, (t) => t.weaponModel === 'polearm'],
    [/wand/, (t) => t.weaponModel === 'wand'],
    [/blade|sword|katana|rapier/, (t) => t.weaponModel === 'blade'],
    [/axe|cleaver/, (t) => t.weaponModel === 'axe'],
    [/staff|scepter/, (t) => t.weaponModel === 'staff'],
    [/shield|buckler|aegis/, (t) => t.offhandModel === 'shield'],
    [/quiver/, (t) => t.offhandModel === 'quiver'],
    [/tome|grimoire|book/, (t) => t.offhandModel === 'tome'],
    [/helm|hood|crown|hat/, (t) => t.slot === 'head'],
    [/cloak|cape|mantle/, (t) => t.slot === 'cloak'],
    [/armor|plate|robe|jerkin|vest/, (t) => t.slot === 'body'],
    [/ring|amulet|charm|signet/, (t) => t.slot === 'accessory'],
  ]
  for (const [rx, pred] of keywordModel) {
    if (rx.test(clean)) {
      const byRarity = allTemplates.find((t) => pred(t) && t.rarity === rarity)
      if (byRarity) return byRarity
      const anyMatch = allTemplates.find(pred)
      if (anyMatch) return anyMatch
    }
  }
  return null
}

function relicToIconItem(relic: {
  name: string
  rarity: ItemInstance['rarity']
  plusLevel?: number
}): Partial<ItemInstance> {
  const match = findTemplateForRelicName(relic.name, relic.rarity)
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
  const [confirmCapUid, setConfirmCapUid] = useState<string | null>(null)

  const walletReady = Boolean(onChainWallet?.isOnActiveChain)
  const isMainnet = Boolean(onChainWallet?.isMainnet)
  const kubBal = onChainWallet?.kubBalanceNumber ?? 0
  const usdtBal = onChainWallet?.usdtBalanceNumber ?? 0

  const tradableGrid = snapshot.gridItems.filter((it) => it.tradable && !it.unextractedZone5)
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
      icon={<Scale className="h-4 w-4 text-[#ffd624]" />}
      headerGradient="linear-gradient(180deg, #3df24c 0%, #12ab22 100%)"
      maxWidthClass="max-w-[980px]"
      heightClass="h-[min(88vh,740px,calc(100dvh-1.5rem))]"
    >
      {/* Quick actions */}
      <div className="shrink-0 border-b-[3px] border-[#161820] bg-[#252a38] px-3.5 py-2 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11.5px] font-semibold text-[#cfd7e8] leading-snug">
            ซื้อขาย P2P ด้วย <b className="text-[#4ade80]">KUB</b> หรือ{' '}
            <b className="text-[#60a5fa]">USDT</b> ตามราคาที่ผู้ขายตั้ง
          </p>
          <div className="flex items-center gap-1.5 shrink-0">
            {isMainnet && onChainWallet?.isOnActiveChain && (
              <button
                type="button"
                onClick={() => setSwapOpen((v) => !v)}
                className="stud-btn stud-btn-blue inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-extrabold stud-text-stroke-sm"
              >
                <ArrowRightLeft className="h-3.5 w-3.5" />
                <span>{swapOpen ? 'ปิดแลก' : 'แลก USDT'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setHelpOpen((v) => !v)}
              className="stud-btn stud-btn-slate px-2.5 py-1 text-[11px] font-extrabold stud-text-stroke-sm"
            >
              {helpOpen ? 'ปิดวิธีใช้' : '? วิธีใช้'}
            </button>
          </div>
        </div>

        {helpOpen && (
          <div className="rpg-slot px-3 py-2.5 text-[11px] text-[#cfd7e8] space-y-1 leading-relaxed">
            <div>
              <b className="text-[#4ade80]">ซื้อของ</b> — กดซื้อ แล้วจ่ายตามสกุลเงินที่ติดป้ายราคา
            </div>
            <div>
              <b className="text-[#ffd624]">ขายของ</b> — เลือกไอเทม ใส่ราคา เลือก KUB หรือ USDT
              แล้วกดขาย
            </div>
            <div>
              <b className="text-[#60a5fa]">ขาด USDT?</b> — กด «แลก USDT» ด้านบน เปลี่ยน KUB เป็น
              USDT
            </div>
          </div>
        )}

        {swapOpen && onChainWallet?.isOnActiveChain && isMainnet && (
          <div className="rpg-slot px-3 py-2 flex items-center gap-2">
            <input
              type="number"
              min="0.0001"
              step="any"
              value={swapKub}
              onChange={(e) => setSwapKub(e.target.value)}
              aria-label="จำนวน KUB สำหรับแลก USDT"
              className={`${field} w-24 text-right`}
            />
            <span className="text-[11px] font-semibold text-[#9aa5bd] flex-1 truncate">
              KUB →{' '}
              <strong className="text-[#60a5fa]">
                {onChainWallet.kubUsdtRate && Number.parseFloat(swapKub) > 0
                  ? `~${(Number.parseFloat(swapKub) * onChainWallet.kubUsdtRate).toFixed(4)} USDT`
                  : 'USDT'}
              </strong>
            </span>
            <button
              type="button"
              disabled={Boolean(onChainWallet.txBusyLabel)}
              onClick={() => void onChainWallet.onSwapKubToUsdt(swapKub)}
              className="stud-btn stud-btn-gold h-8 px-3 text-[11px] font-extrabold shrink-0 stud-text-stroke-sm"
            >
              {onChainWallet.txBusyLabel ? 'รอ…' : 'แลกเลย'}
            </button>
          </div>
        )}
        {/* Off-Chain vs On-Chain Boundary Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-bold">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] border border-[#161820] bg-[#1b2b42] text-[#60a5fa]">
              <Link2 className="h-3 w-3" />
              <span>KUB Relic NFT · On-Chain V1 (P2P Tradable)</span>
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] border border-[#161820] bg-[#262a36] text-[#cbd5e1]">
              <ShieldCheck className="h-3 w-3 text-[#ffd624]" />
              <span>Frontier Gear · Off-Chain (+1..+15)</span>
            </span>
          </div>
          <span className="font-mono-code text-[#9aa5bd]">KUB Mainnet · Chain 96</span>
        </div>

        {/* Inline 3-Step Visual Tx Stepper (Mint -> Approve -> List) */}
        {onChainMarket?.listingStepper && (
          <div className="rpg-slot p-3 space-y-2 border-2 border-[#2ca4ff]/60 bg-[#181d28]">
            <div className="flex items-center justify-between gap-2">
              <div className="font-display text-xs font-extrabold text-[#ffd624] stud-text-stroke-sm truncate">
                วางขาย {onChainMarket.listingStepper.itemName} ({onChainMarket.listingStepper.priceInput}{' '}
                {onChainMarket.listingStepper.currency})
              </div>
              {!onChainMarket.listingStepper.active && onChainMarket.onDismissListingStepper && (
                <button
                  type="button"
                  onClick={onChainMarket.onDismissListingStepper}
                  className="text-[#9aa5bd] hover:text-white p-0.5"
                  aria-label="ปิดสถานะธุรกรรม"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[10.5px]">
              {(
                [
                  {
                    num: 1 as const,
                    label: '1. สร้าง Relic บน KUB Chain',
                    done: onChainMarket.listingStepper.mintDone,
                    skipped: false,
                  },
                  {
                    num: 2 as const,
                    label: onChainMarket.listingStepper.approveSkipped
                      ? '2. อนุญาตตลาด (ข้ามอัตโนมัติ)'
                      : '2. อนุญาต Marketplace (ครั้งเดียว)',
                    done: onChainMarket.listingStepper.approveDone,
                    skipped: onChainMarket.listingStepper.approveSkipped,
                  },
                  {
                    num: 3 as const,
                    label: '3. วางขายบนตลาด (List)',
                    done: onChainMarket.listingStepper.listDone,
                    skipped: false,
                  },
                ]
              ).map((s) => {
                const isCurrent =
                  onChainMarket.listingStepper!.active &&
                  onChainMarket.listingStepper!.step === s.num &&
                  !s.done
                const isFailed =
                  Boolean(onChainMarket.listingStepper!.error) &&
                  onChainMarket.listingStepper!.step === s.num &&
                  !s.done
                return (
                  <div
                    key={s.num}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] border-2 border-[#161820] font-bold ${
                      s.done
                        ? 'bg-emerald-950/60 text-emerald-300'
                        : isFailed
                          ? 'bg-rose-950/70 text-rose-300'
                          : isCurrent
                            ? 'bg-sky-950/70 text-sky-200'
                            : 'bg-[#202532] text-[#8f99b0]'
                    }`}
                  >
                    {s.done ? (
                      <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    ) : isFailed ? (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                    ) : isCurrent ? (
                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-400" />
                    ) : (
                      <span className="h-3.5 w-3.5 shrink-0 inline-flex items-center justify-center rounded-full border border-current text-[9px]">
                        {s.num}
                      </span>
                    )}
                    <span className="truncate">{s.label}</span>
                  </div>
                )
              })}
            </div>

            {onChainMarket.listingStepper.explorerUrl && (
              <div className="flex items-center justify-between gap-2 text-[11px] text-emerald-300 font-bold">
                <span>วางขายสำเร็จบน KUB Mainnet (96)!</span>
                <a
                  href={onChainMarket.listingStepper.explorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[#60a5fa] hover:underline font-mono-code"
                >
                  <span>ดูบน KubScan</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            )}

            {onChainMarket.listingStepper.error && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border-2 border-[#161820] bg-rose-950/60 px-2.5 py-2 text-[11px]">
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-rose-300">
                    {onChainMarket.listingStepper.error.title}
                  </div>
                  <div className="text-rose-200/90 text-[10.5px]">
                    {onChainMarket.listingStepper.error.detail}
                  </div>
                </div>
                {onChainMarket.listingStepper.error.retryable && onChainMarket.onRetryListingStep && (
                  <button
                    type="button"
                    disabled={Boolean(onChainMarket.busyLabel)}
                    onClick={() => void onChainMarket.onRetryListingStep?.()}
                    className="stud-btn stud-btn-gold px-2.5 py-1 text-[10.5px] font-extrabold stud-text-stroke-sm inline-flex items-center gap-1 shrink-0"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>
                      ลองใหม่ขั้นที่ {onChainMarket.listingStepper.step}
                      {onChainMarket.listingStepper.mintDone ? ' (ไม่ Mint ซ้ำ)' : ''}
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="shrink-0 flex items-center justify-between gap-2 border-b-[3px] border-[#161820] bg-[#222733] px-3.5 py-2">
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
            className="stud-btn stud-btn-slate px-2.5 py-1 text-[11px] font-extrabold stud-text-stroke-sm inline-flex items-center gap-1.5 shrink-0"
            title="รีเฟรชรายการ"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-[#4ade80] ${onChainMarket.isListingsLoading ? 'animate-spin' : ''}`}
            />
            <span>รีเฟรช</span>
          </button>
        )}
      </div>

      {/* Main Content */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-[#2f3442]/90 p-3 space-y-2.5">
        {(onChainMarket?.errorMessage || onChainWallet?.errorMessage) && (
          <div className="rounded-[8px] border-2 border-[#161820] bg-[#3a1620] px-3 py-2 text-[11px] font-semibold text-[#ff8aa1]">
            {onChainMarket?.errorMessage || onChainWallet?.errorMessage}
          </div>
        )}

        {latestTx && (
          <div className="rounded-[8px] border-2 border-[#161820] bg-[#143321] px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
            <span className="text-[#4ade80] font-bold truncate">✓ {latestTx.label}</span>
            <a
              href={latestTx.explorerUrl}
              target="_blank"
              rel="noreferrer"
              className="font-mono-code text-[10.5px] font-bold text-[#4ade80] underline inline-flex items-center gap-0.5 shrink-0"
            >
              <span>KubScan</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        )}

        {onChainMarket?.busyLabel && (
          <div className="rounded-[8px] border-2 border-[#161820] bg-[#2a2414] px-3 py-2.5 space-y-1">
            <div className="flex items-center gap-2 text-[11.5px] font-extrabold text-[#ffd624] stud-text-stroke-sm">
              <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0 text-[#ffd624]" />
              <span>{onChainMarket.busyLabel}</span>
            </div>
            <div className="text-[10.5px] text-[#dce4f5] leading-relaxed">
              เปิด <b>MetaMask</b> (มุมขวาบนเบราว์เซอร์) หรือแอป <b>KUB Wallet บนมือถือ</b> เพื่อกดยืนยัน (Confirm) ธุรกรรม — ห้ามปิดหน้าต่างนี้จนกว่าจะขึ้นแถบสีเขียว + ลิงก์ KubScan
            </div>
          </div>
        )}

        {!onChainMarket?.contractsReady ? (
          <div className="rpg-slot p-4 text-center text-xs font-bold text-[#ff8aa1]">
            ยังไม่ได้ตั้งค่า `NEXT_PUBLIC_RELIC_NFT_ADDRESS` และ `NEXT_PUBLIC_MARKETPLACE_ADDRESS`
          </div>
        ) : tab === 'browse' ? (
          <>
            {/* Boss Seal shortcut */}
            {isMainnet && (
              <div className="rpg-slot px-3 py-2.5 flex items-center gap-3">
                <div
                  className="stud-card relative w-12 h-12 shrink-0 flex items-center justify-center overflow-hidden text-2xl"
                  style={{ background: 'linear-gradient(180deg, #ff3b5c 0%, #c81038 100%)' }}
                >
                  <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                  <span className="relative z-10 drop-shadow">🔑</span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-display text-[13px] font-extrabold text-[#ff8aa1] stud-text-stroke-sm">
                    ตราซัมมอนบอส
                  </div>
                  <div className="text-[11px] text-[#aeb8cc] font-semibold">
                    ใช้ซัมมอน Elder Wyvern · ราคา 0.05 USDT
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
                  className="stud-btn stud-btn-gold h-9 px-3.5 text-[11.5px] font-extrabold shrink-0 stud-text-stroke-sm"
                >
                  {onChainMarket.busyLabel ? '…' : 'ซื้อ 0.05 USDT'}
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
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
                    className={`stud-btn px-2.5 py-1 text-[11px] font-extrabold stud-text-stroke-sm ${
                      payFilter === id
                        ? id === 'USDT'
                          ? 'stud-btn-blue'
                          : id === 'KUB'
                            ? 'stud-btn-green'
                            : 'stud-btn-gold'
                        : 'stud-btn-slate opacity-85'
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
                className={`${field} flex-1 min-w-[180px]`}
              />
            </div>

            {filteredListings.length === 0 ? (
              <div className="rpg-slot p-6 text-center text-xs font-bold text-[#9aa5bd]">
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
                    >
                      <Thumb
                        item={relicToIconItem(l.relic)}
                        hex={st.hex}
                        border={st.border}
                        bg={st.bg}
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-display text-[13.5px] font-extrabold truncate stud-text-stroke-sm">
                            {l.relic.name}
                            {l.relic.plusLevel > 0 ? ` +${l.relic.plusLevel}` : ''}
                          </span>
                          <span
                            className="font-display text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded-[4px] border border-[#161820] text-white stud-text-stroke-sm shrink-0 leading-none"
                            style={{ background: st.studBadgeBg }}
                          >
                            {st.label}
                          </span>
                        </div>
                        <div className="font-mono-code text-[10.5px] text-[#aeb8cc] truncate">
                          ATK {l.relic.atk}
                          {l.relic.def > 0 ? ` · DEF ${l.relic.def}` : ''}
                          {' · '}
                          {isMine ? 'ของคุณ' : `ขายโดย ${shortAddress(l.seller)}`}
                        </div>
                        {!isMine && walletReady && !canAfford && (
                          <div className="text-[10px] font-semibold text-[#ff8aa1]">
                            ยอดไม่พอ
                            {l.currency === 'USDT' ? ' — กด «แลก USDT» ด้านบน' : ''}
                          </div>
                        )}
                      </div>
                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <span
                          className={`font-mono-code text-[13.5px] font-extrabold stud-text-stroke-sm ${
                            l.currency === 'USDT' ? 'text-[#60a5fa]' : 'text-[#4ade80]'
                          }`}
                        >
                          {priceDisplay}
                        </span>
                        {isMine ? (
                          <button
                            type="button"
                            disabled={Boolean(onChainMarket.busyLabel)}
                            onClick={() => void onChainMarket.onCancelNftListing(l.listingId)}
                            className="stud-btn stud-btn-pink h-8 px-3 text-[11px] font-extrabold stud-text-stroke-sm"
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
                            className={`stud-btn h-8 px-3.5 text-[11.5px] font-extrabold stud-text-stroke-sm ${
                              canAfford || !onChainMarket.isConnectedOnChain
                                ? 'stud-btn-gold'
                                : 'stud-btn-slate'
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
            <div className="text-[11.5px] font-semibold text-[#cfd7e8] leading-relaxed">
              เลือกของ → ใส่ราคา → เลือก <b className="text-[#4ade80]">KUB</b> หรือ{' '}
              <b className="text-[#60a5fa]">USDT</b> → กดขาย
            </div>

            {!onChainMarket.isConnectedOnChain ? (
              <div className="rpg-slot p-4 text-center space-y-2.5">
                <div className="text-xs font-semibold text-[#ff8aa1]">
                  เชื่อม KUB Wallet (Mainnet 96) ก่อนตั้งขายบน Blockchain
                </div>
                <button
                  type="button"
                  onClick={() => onChainWallet?.onOpenWallet()}
                  className="stud-btn stud-btn-green px-4 py-2 text-xs font-extrabold stud-text-stroke-sm"
                >
                  เชื่อม KUB Wallet
                </button>
              </div>
            ) : tradableGrid.length === 0 &&
              availablePouch.length === 0 &&
              onChainMarket.myRelics.length === 0 ? (
              <div className="rpg-slot p-5 text-center text-xs font-bold text-[#9aa5bd]">
                ยังไม่มีไอเทมหรือแร่ในกระเป๋า — ออกฟาร์มมอน/ขุดแร่ หรือคราฟต์ที่โรงตีเหล็ก [C]
                แล้วกลับมาตั้งขายได้เลย
              </div>
            ) : (
              <div className="space-y-2">
                {tradableGrid.length > 0 && (
                  <div className="font-display text-[11px] font-extrabold uppercase tracking-wider text-[#ffd624] stud-text-stroke-sm">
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
                    >
                      <Thumb item={it} hex={st.hex} border={st.border} bg={st.bg} />
                      <div className="min-w-0 flex-1 basis-[8rem]">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-display text-[13px] font-extrabold truncate stud-text-stroke-sm">
                            {itemLabel(it)}
                          </span>
                          <span
                            className="font-display text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded-[4px] border border-[#161820] text-white stud-text-stroke-sm shrink-0 leading-none"
                            style={{ background: st.studBadgeBg }}
                          >
                            {st.label}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap text-[10px] text-[#9aa5bd] mt-0.5">
                          <span className="px-1.5 py-0.5 rounded bg-[#1d2230] border border-[#161820] text-[#7dd3fc] font-mono-code font-bold">
                            KUB V1 Market Relic (+0..+5 cap)
                          </span>
                          {it.plus > 5 && (
                            <span className="px-1.5 py-0.5 rounded bg-[#421b22] border border-[#f87171]/60 text-[#fca5a5] font-bold">
                              +{it.plus} จะถูกจำกัดเป็น +5 บนเชน
                            </span>
                          )}
                        </div>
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
                          className={`${field} w-24 text-right text-[#4ade80]`}
                          placeholder="ราคา"
                        />
                        <CurrencyPick
                          value={cVal}
                          allowUsdt={isMainnet}
                          onChange={(c) => setBagCurrencies((prev) => ({ ...prev, [it.uid]: c }))}
                        />
                        {it.plus > 5 && confirmCapUid !== it.uid ? (
                          <button
                            type="button"
                            disabled={Boolean(onChainMarket.busyLabel)}
                            onClick={() => setConfirmCapUid(it.uid)}
                            className="stud-btn stud-btn-orange h-8 px-3 text-[11px] font-extrabold shrink-0 stud-text-stroke-sm"
                          >
                            ลงขาย (+5 cap)
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={Boolean(onChainMarket.busyLabel)}
                            onClick={async () => {
                              setConfirmCapUid(null)
                              const rec = await onChainMarket.onMintAndListItem(it, pVal, cVal)
                              if (rec) setTab('browse')
                            }}
                            className={`stud-btn h-8 px-3.5 text-[11.5px] font-extrabold shrink-0 stud-text-stroke-sm ${
                              it.plus > 5 ? 'stud-btn-pink' : 'stud-btn-gold'
                            }`}
                          >
                            {it.plus > 5 ? 'ยืนยันลงขาย' : 'ลงขายในตลาด'}
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}

                {availablePouch.length > 0 && (
                  <div className="font-display text-[11px] font-extrabold uppercase tracking-wider text-[#60a5fa] stud-text-stroke-sm pt-1">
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
                    >
                      <Thumb item={tpl} hex={st.hex} border={st.border} bg={st.bg} />
                      <div className="min-w-0 flex-1 basis-[8rem]">
                        <div className="font-display text-[13px] font-extrabold truncate stud-text-stroke-sm">
                          {p.label}{' '}
                          <span className="font-mono-code text-[#aeb8cc] font-bold text-[11.5px]">
                            ×{have}
                          </span>
                        </div>
                        <div className="text-[10.5px] text-[#9aa5bd]">ขายทีละ 1 ชิ้น</div>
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
                          className={`${field} w-24 text-right text-[#4ade80]`}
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
                          className="stud-btn stud-btn-gold h-8 px-3.5 text-[11.5px] font-extrabold shrink-0 stud-text-stroke-sm"
                        >
                          ขาย
                        </button>
                      </div>
                    </div>
                  )
                })}

                {onChainMarket.myRelics.length > 0 && (
                  <div className="pt-2 border-t-2 border-[#161820]/60 space-y-2">
                    <div className="font-display text-[11px] font-extrabold uppercase tracking-wider text-[#c084fc] stud-text-stroke-sm">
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
                        >
                          <Thumb
                            item={relicToIconItem(r)}
                            hex={st.hex}
                            border={st.border}
                            bg={st.bg}
                          />
                          <div className="min-w-0 flex-1 basis-[8rem]">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-display text-[13px] font-extrabold truncate stud-text-stroke-sm">
                                {r.name}
                                {r.plusLevel > 0 ? ` +${r.plusLevel}` : ''}
                              </span>
                              <span
                                className="font-display text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded-[4px] border border-[#161820] text-white stud-text-stroke-sm shrink-0 leading-none"
                                style={{ background: st.studBadgeBg }}
                              >
                                {st.label}
                              </span>
                            </div>
                            <div className="font-mono-code text-[10.5px] text-[#aeb8cc]">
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
                              className={`${field} w-24 text-right text-[#4ade80]`}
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
                              className="stud-btn stud-btn-gold h-8 px-3.5 text-[11.5px] font-extrabold shrink-0 stud-text-stroke-sm"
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
          <div className="space-y-2.5">
            <div className="text-[11.5px] font-semibold text-[#cfd7e8] leading-relaxed">
              ประวัติซื้อขายบนเชนของทุกคน · กดดูบน KubScan ได้
            </div>

            <div className="flex flex-wrap gap-1.5">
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
                    className={`stud-btn px-2.5 py-0.5 text-[10.5px] font-extrabold stud-text-stroke-sm ${
                      txFilter === id ? 'stud-btn-blue' : 'stud-btn-slate opacity-85'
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
                  <span className={isMe ? 'text-[#4ade80] font-bold' : 'text-[#dce4f5]'}>
                    {isMe ? `คุณ (${shortAddress(addr)})` : shortAddress(addr)}
                  </span>
                )
              }

              if (rows.length === 0) {
                return (
                  <div className="rpg-slot p-5 text-center text-xs font-bold text-[#9aa5bd]">
                    {onChainMarket.isTxsLoading
                      ? 'กำลังดึงกิจกรรมตลาดจาก KUB Blockchain…'
                      : 'ยังไม่มีธุรกรรมในหมวดนี้'}
                  </div>
                )
              }

              return (
                <div className="space-y-1.5">
                  {rows.map((tx, idx) => {
                    const involvesMe = Boolean(
                      me &&
                        ((tx.seller && tx.seller.toLowerCase() === me) ||
                          (tx.buyer && tx.buyer.toLowerCase() === me)),
                    )
                    const badgeStyle =
                      tx.kind === 'SOLD'
                        ? 'bg-[#16a34a] text-white'
                        : tx.kind === 'LISTED'
                          ? 'bg-[#eb9e00] text-white'
                          : tx.kind === 'BOSS_SEAL'
                            ? 'bg-[#006be6] text-white'
                            : 'bg-[#d4113b] text-white'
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
                        className={`rounded-[8px] border-2 border-[#161820] px-3 py-2 space-y-1 ${
                          involvesMe ? 'bg-[#1a3326]' : 'bg-[#222733]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[9.5px] font-extrabold rounded-[4px] border border-[#161820] bg-[#16a34a] text-white stud-text-stroke-sm shrink-0">
                              <Check className="h-2.5 w-2.5" />
                              <span>Success</span>
                            </span>
                            <span
                              className={`px-1.5 py-0.5 text-[9.5px] font-extrabold rounded-[4px] border border-[#161820] stud-text-stroke-sm shrink-0 ${badgeStyle}`}
                            >
                              {kindLabel}
                            </span>
                            {involvesMe && (
                              <span className="px-1.5 py-0.5 text-[9px] font-extrabold rounded-[4px] border border-[#161820] bg-[#006be6] text-white stud-text-stroke-sm">
                                เกี่ยวข้องกับคุณ
                              </span>
                            )}
                            {tx.tokenId && (
                              <span className="font-mono-code text-[10.5px] font-bold text-white">
                                NFT #{tx.tokenId}
                              </span>
                            )}
                            <span className="font-mono-code text-[9.5px] text-[#8f99b0]">
                              Block #{tx.blockNumber}
                            </span>
                          </div>
                          {priceLabel && (
                            <span
                              className={`font-mono-code text-[11px] font-extrabold shrink-0 ${
                                tx.currency === 'USDT' ? 'text-[#60a5fa]' : 'text-[#4ade80]'
                              }`}
                            >
                              {priceLabel}
                            </span>
                          )}
                        </div>

                        <div className="text-[10px] font-mono-code truncate">
                          {tx.kind === 'SOLD' ? (
                            <>
                              {addrLabel(tx.seller)}
                              <span className="text-[#8f99b0]"> → ขายให้ → </span>
                              {addrLabel(tx.buyer)}
                            </>
                          ) : tx.kind === 'LISTED' || tx.kind === 'CANCELLED' ? (
                            <>
                              <span className="text-[#8f99b0]">ผู้เล่น </span>
                              {addrLabel(tx.seller)}
                            </>
                          ) : (
                            <>
                              <span className="text-[#8f99b0]">ผู้เล่น </span>
                              {addrLabel(tx.buyer)}
                            </>
                          )}
                        </div>

                        <div className="flex items-center justify-end gap-2 text-[10px] font-mono-code">
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(tx.txHash)
                              setCopiedTx(tx.txHash)
                              window.setTimeout(() => setCopiedTx(null), 1500)
                            }}
                            className="inline-flex items-center gap-1 text-[#cfd7e8] hover:text-white cursor-pointer"
                            title={`คัดลอก Tx Hash: ${tx.txHash}`}
                          >
                            {copiedTx === tx.txHash ? (
                              <Check className="h-3 w-3 text-[#4ade80]" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            <span>
                              {tx.txHash.slice(0, 10)}…{tx.txHash.slice(-6)}
                            </span>
                          </button>
                          <a
                            href={tx.explorerUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-0.5 text-[#4ade80] font-bold hover:underline"
                          >
                            <span>KubScan</span>
                            <ExternalLink className="h-3 w-3" />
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
