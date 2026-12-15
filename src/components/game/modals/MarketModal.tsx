'use client'

import { Scale } from 'lucide-react'
import { useState } from 'react'
import { ItemIcon } from '@/components/game/ItemIcon'
import { ITEM_TEMPLATES } from '@/game/data/catalog'
import { RARITY_ORDER, RARITY_STYLE } from '@/game/data/rarity'
import { formatItemSpecLine } from '@/game/systems/stats'
import { countUsedCells, TOTAL_CELLS } from '@/game/systems/tetris'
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

interface MarketModalProps {
  open: boolean
  snapshot: GameUISnapshot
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

const CATEGORIES: Array<{ id: 'all' | ItemCategory; label: string }> = [
  { id: 'all', label: 'ทั้งหมด' },
  { id: 'weapon', label: '⚔️ อาวุธ' },
  { id: 'armor', label: '🛡️ เกราะ & หมวก' },
  { id: 'offhand', label: '🔰 มือรอง & ผ้าคลุม' },
  { id: 'accessory', label: '💍 เครื่องประดับ' },
  { id: 'consumable', label: '🧪 ยา/ของใช้' },
  { id: 'goods', label: '📦 วัตถุดิบ & สินค้า' },
]

const POUCH_SELL_DEFS: Array<{
  matKey: MaterialKey
  tplId: string
  label: string
  suggest: number
}> = [
  { matKey: 'wood', tplId: 'mat_wood', label: 'Sunhaven Timber', suggest: 6 },
  { matKey: 'iron', tplId: 'mat_iron', label: 'Iron Ingot', suggest: 10 },
  { matKey: 'rune', tplId: 'mat_rune', label: 'Arcane Runestone', suggest: 18 },
  { matKey: 'mythril', tplId: 'mat_mythril', label: 'Mythril Ore', suggest: 48 },
  { matKey: 'core', tplId: 'mat_core', label: 'Dragonheart Core', suggest: 380 },
]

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
  const [price, setPrice] = useState(suggest.toFixed(1))
  const st = RARITY_STYLE[item.rarity] || RARITY_STYLE.common
  const displayName = `${item.name}${item.plus ? ` +${item.plus}` : ''}${item.qty > 1 ? ` ×${item.qty}` : ''}`

  return (
    <div
      className={`rpg-slot p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
        focused ? 'ring-1 ring-[#e4c68b]' : ''
      }`}
      style={{ borderLeft: `3px solid ${st.hex}` }}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div
          className={`w-9 h-9 shrink-0 rounded-sm border ${st.border} ${st.bg} flex items-center justify-center overflow-hidden`}
        >
          <ItemIcon item={item} />
        </div>
        <div className="min-w-0">
          <div className={`text-xs font-bold ${st.text} truncate`}>{displayName}</div>
          <div className="text-[10.5px] text-[#9e9384] truncate mt-0.5">
            {formatItemSpecLine(item)} · ราคากลาง ~{suggest.toFixed(1)} KUB
          </div>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <input
          type="number"
          min="1"
          step="1"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          aria-label={`Price in KUB for ${displayName}`}
          className="w-24 bg-[#0d0b09] border border-[#b89862]/40 px-2.5 py-1.5 font-mono-code text-xs text-[#7ee2b4] rounded-sm focus:border-[#e4c68b] focus:outline-none"
        />
        <span className="font-mono-code text-[11px] text-[#9e9384]">KUB</span>
        <button
          type="button"
          onClick={() => onList(item.uid, parseFloat(price) || suggest)}
          className="rpg-btn-brass px-4 py-1.5 text-xs font-bold"
        >
          ลงขาย
        </button>
      </div>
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
  const [price, setPrice] = useState(unitSuggest.toFixed(1))

  return (
    <div
      className="rpg-slot p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      style={{ borderLeft: `3px solid ${st.hex}` }}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div
          className={`w-9 h-9 shrink-0 rounded-sm border ${st.border} ${st.bg} flex items-center justify-center overflow-hidden`}
        >
          <ItemIcon item={tpl} fallbackEmoji="🪨" />
        </div>
        <div className="min-w-0">
          <div className={`text-xs font-bold ${st.text} truncate`}>
            {label} (มี {maxQty} ชิ้น)
          </div>
          <div className="text-[10.5px] text-[#9e9384] truncate mt-0.5">
            {tpl?.desc || 'วัตถุดิบจากแดนหน้าสำหรับค้าขาย'} · ราคากลาง ~{unitSuggest.toFixed(1)} KUB
          </div>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <input
          type="number"
          min="1"
          max={maxQty}
          step="1"
          value={qty}
          onChange={(e) => setQty(e.target.value)}
          title="จำนวน"
          aria-label={`Quantity for ${label}`}
          className="w-14 bg-[#0d0b09] border border-[#b89862]/40 px-2 py-1.5 font-mono-code text-xs text-[#e6dccb] rounded-sm text-center"
        />
        <input
          type="number"
          min="1"
          step="1"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          aria-label={`Price in KUB for ${label}`}
          className="w-24 bg-[#0d0b09] border border-[#b89862]/40 px-2.5 py-1.5 font-mono-code text-xs text-[#7ee2b4] rounded-sm focus:border-[#e4c68b] focus:outline-none"
        />
        <span className="font-mono-code text-[11px] text-[#9e9384]">KUB</span>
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
          className="rpg-btn-brass px-4 py-1.5 text-xs font-bold"
        >
          ลงขาย
        </button>
      </div>
    </div>
  )
}

export function MarketModal({
  open,
  snapshot,
  onClose,
  onChangeTab,
  onChangeFilter,
  onBuyListing,
  onListGridItem,
  onListPouchMaterial,
  onCancelListing,
}: MarketModalProps) {
  const f = snapshot.marketFilter
  const buyListings = snapshot.marketListings.filter((l) => !l.isMine)
  const myListings = snapshot.marketListings.filter((l) => l.isMine)
  const usedCells = countUsedCells(snapshot.gridItems)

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

  return (
    <ModalFrame
      open={open}
      onClose={onClose}
      title="KUB Grand Exchange"
      subtitle="ตลาดกลาง P2P ซื้อขายอาวุธ ชุดเกราะ วัตถุดิบ และสินค้าทุกชนิดระหว่างผู้เล่น · ค่าธรรมเนียม Escrow 2%"
      icon={<Scale className="h-4 w-4 text-[#52c997]" />}
    >
      {/* Ledger Tab Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 border-b border-[#b89862]/20 bg-[#181511]">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['buy', `ตลาดรับซื้อ (${buyListings.length})`],
              ['sell', 'ลงขายไอเทม & สินค้า'],
              ['mine', `รายการตั้งขาย (${myListings.length})`],
              ['history', `ประวัติซื้อขาย (${snapshot.marketHistory.length})`],
            ] as Array<[MarketTab, string]>
          ).map(([tabId, label]) => (
            <button
              key={tabId}
              type="button"
              onClick={() => onChangeTab(tabId)}
              className={`px-3 py-1.5 text-xs font-semibold transition ${
                snapshot.marketTab === tabId ? 'rpg-btn-brass' : 'rpg-btn-iron'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3 font-mono-code text-xs">
          <span className="text-[#9e9384]">
            Pack: <b className="text-[#e6dccb]">{usedCells}/{TOTAL_CELLS}</b>
          </span>
          <span className="font-bold text-[#7ee2b4]">
            Balance: <span>{snapshot.kub.toFixed(1)} KUB</span>
          </span>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 p-4 overflow-y-auto">
        {snapshot.marketTab === 'buy' && (
          <>
            <div className="space-y-2.5 mb-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={f.query}
                  onChange={(e) => onChangeFilter({ query: e.target.value })}
                  placeholder="ค้นหาไอเทม, สินค้า, ชื่อผู้ขาย..."
                  className="flex-1 min-w-[180px] bg-[#0d0b09] border border-[#b89862]/40 px-3 py-1.5 text-xs text-[#f5efe4] rounded-sm focus:border-[#e4c68b] focus:outline-none"
                />
                <select
                  value={f.rarity}
                  onChange={(e) => onChangeFilter({ rarity: e.target.value as 'all' | Rarity })}
                  aria-label="Filter by rarity"
                  className="bg-[#0d0b09] border border-[#b89862]/40 px-2.5 py-1.5 text-xs text-[#e6dccb] rounded-sm"
                >
                  <option value="all">ทุกระดับหายาก</option>
                  <option value="common">Common</option>
                  <option value="uncommon">Masterwork</option>
                  <option value="rare">Rare</option>
                  <option value="epic">Epic</option>
                  <option value="mythic">Mythic</option>
                </select>
                <select
                  value={f.sort}
                  onChange={(e) => onChangeFilter({ sort: e.target.value as MarketSort })}
                  aria-label="Sort listings"
                  className="bg-[#0d0b09] border border-[#b89862]/40 px-2.5 py-1.5 text-xs text-[#e6dccb] rounded-sm"
                >
                  <option value="price_asc">ราคา: ต่ำ → สูง</option>
                  <option value="price_desc">ราคา: สูง → ต่ำ</option>
                  <option value="rarity_desc">ระดับหายากสูงสุด</option>
                </select>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onChangeFilter({ category: c.id })}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-sm border transition cursor-pointer ${
                      f.category === c.id
                        ? 'border-[#e4c68b] bg-[#2a2217] text-[#f2d69b]'
                        : 'border-[#b89862]/25 bg-[#15120e] text-[#a89b86] hover:text-[#f2eadc]'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredBuy.length > 0 ? (
              <div className="border border-[#b89862]/25 rounded-sm overflow-hidden">
                <div className="hidden sm:grid grid-cols-12 gap-2 px-3.5 py-2 bg-[#14110e] border-b border-[#b89862]/20 text-[10px] font-display uppercase tracking-wider text-[#9e9384]">
                  <div className="col-span-6">Item / Goods &amp; Specs</div>
                  <div className="col-span-2">Seller</div>
                  <div className="col-span-2 text-right">Price</div>
                  <div className="col-span-2 text-right">Action</div>
                </div>
                <div className="divide-y divide-[#b89862]/15">
                  {filteredBuy.map((l) => {
                    const it = l.item
                    const st = RARITY_STYLE[it.rarity] || RARITY_STYLE.rare
                    const displayName = `${it.name}${it.plus ? ` +${it.plus}` : ''}${it.qty > 1 ? ` ×${it.qty}` : ''}`
                    const canAfford = snapshot.kub >= l.price
                    return (
                      <div
                        key={l.id}
                        className="grid grid-cols-1 sm:grid-cols-12 items-center gap-2 px-3.5 py-2.5 bg-[#181511] hover:bg-[#201c17] transition"
                        style={{ borderLeft: `3px solid ${st.hex}` }}
                      >
                        <div className="sm:col-span-6 min-w-0 flex items-center gap-2.5">
                          <div
                            className={`w-9 h-9 shrink-0 rounded-sm border ${st.border} ${st.bg} flex items-center justify-center overflow-hidden`}
                          >
                            <ItemIcon item={it} />
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className={`text-xs font-bold ${st.text} truncate`}>
                                {displayName}
                              </span>
                              <span
                                className={`font-mono-code text-[9px] uppercase px-1 rounded-sm border ${st.border} text-[#c8bba6]`}
                              >
                                {st.label}
                              </span>
                            </div>
                            <div className="text-[10.5px] font-mono-code text-[#a89b86] truncate mt-0.5">
                              {formatItemSpecLine(it)}
                            </div>
                          </div>
                        </div>
                        <div className="sm:col-span-2">
                          <div className="font-mono-code text-[11px] text-[#e6dccb] truncate">
                            {l.seller}
                          </div>
                          {l.sellerClass && (
                            <div className="text-[9.5px] uppercase text-[#9e9384]">
                              {l.sellerClass}
                            </div>
                          )}
                        </div>
                        <div className="sm:col-span-2 sm:text-right font-mono-code text-xs font-bold text-[#7ee2b4]">
                          {l.price.toFixed(1)} KUB
                        </div>
                        <div className="sm:col-span-2 sm:text-right">
                          <button
                            type="button"
                            disabled={!canAfford}
                            onClick={() => onBuyListing(l.id)}
                            className={`${
                              canAfford ? 'rpg-btn-brass' : 'rpg-btn-iron'
                            } w-full sm:w-auto px-3.5 py-1.5 text-[11px] font-bold`}
                          >
                            {canAfford ? 'ซื้อทันที' : 'KUB ไม่พอ'}
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            ) : (
              <div className="rpg-slot p-8 text-center text-xs text-[#9e9384]">
                ไม่พบไอเทมหรือสินค้าที่ตรงกับตัวกรอง
              </div>
            )}
          </>
        )}

        {snapshot.marketTab === 'sell' && (
          <>
            <div className="text-[11px] text-[#a89b86] mb-3">
              ตั้งขายไอเทมจากกระเป๋า Tetris หรือวัตถุดิบและสินค้าในคลังได้ทุกชนิด ·
              ผู้เล่นอื่นและพ่อค้าในตลาดจะเข้าซื้อรายการที่ราคาเหมาะสมอัตโนมัติ (หัก Escrow 2%)
            </div>
            {snapshot.gridItems.length === 0 && availablePouch.length === 0 ? (
              <div className="rpg-slot p-8 text-center text-xs text-[#9e9384]">
                ไม่มีไอเทมหรือสินค้าสำหรับลงขาย — ล่ามอนสเตอร์ ขุดแร่ หรือหลอมของที่โรงตีเหล็ก [C]
              </div>
            ) : (
              <div className="space-y-2">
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
          </>
        )}

        {snapshot.marketTab === 'mine' &&
          (myListings.length > 0 ? (
            <div className="space-y-2">
              {myListings.map((l) => {
                const st = RARITY_STYLE[l.item.rarity] || RARITY_STYLE.common
                return (
                  <div
                    key={l.id}
                    className="rpg-slot p-3 flex items-center justify-between gap-2"
                    style={{ borderLeft: `3px solid ${st.hex}` }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-9 h-9 shrink-0 rounded-sm border ${st.border} ${st.bg} flex items-center justify-center overflow-hidden`}
                      >
                        <ItemIcon item={l.item} />
                      </div>
                      <div className="min-w-0">
                        <div className={`text-xs font-bold ${st.text} truncate`}>
                          {l.name || l.item.name}
                        </div>
                        <div className="text-[10.5px] text-[#7ee2b4] font-mono-code mt-0.5">
                          ตั้งขาย {l.price.toFixed(1)} KUB · Escrow 2% เมื่อขายออก
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onCancelListing(l.id)}
                      className="rpg-btn-iron px-3 py-1.5 text-[11px] font-semibold text-[#e5989b]"
                    >
                      ยกเลิก &amp; รับคืน
                    </button>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="rpg-slot p-8 text-center text-xs text-[#9e9384]">
              ยังไม่มีรายการที่ตั้งขายอยู่
            </div>
          ))}

        {snapshot.marketTab === 'history' &&
          (snapshot.marketHistory.length > 0 ? (
            <div className="space-y-1.5">
              {snapshot.marketHistory.map((h) => (
                <div
                  key={h.id}
                  className="rpg-slot px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`font-mono-code text-[10px] font-bold px-1.5 py-0.5 rounded-sm border ${
                        h.type === 'SELL'
                          ? 'bg-[#12261e] text-[#7ee2b4] border-[#2ea875]/45'
                          : 'bg-[#17212b] text-[#7dd3fc] border-[#38bdf8]/45'
                      }`}
                    >
                      {h.type}
                    </span>
                    <div>
                      <div className="font-semibold text-[#f3ead8]">{h.name}</div>
                      <div className="text-[10px] text-[#9e9384]">
                        คู่ค้า: {h.counterparty} · {h.time}
                      </div>
                    </div>
                  </div>
                  <div
                    className={`font-mono-code font-bold ${
                      h.amount >= 0 ? 'text-[#7ee2b4]' : 'text-[#fca5a5]'
                    }`}
                  >
                    {h.amount >= 0 ? '+' : ''}
                    {h.amount.toFixed(2)} KUB
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rpg-slot p-8 text-center text-xs text-[#9e9384]">
              ยังไม่มีประวัติการซื้อขายในรอบนี้
            </div>
          ))}
      </div>
    </ModalFrame>
  )
}
