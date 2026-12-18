'use client'

import { ExternalLink, Hammer, RefreshCw, ShieldCheck, Swords, Wrench } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ItemIcon } from '@/components/game/ItemIcon'
import { hasClassWeaponMastery, WEAPON_ARCHETYPE_META } from '@/game/combat/DamageFormula'
import { ITEM_TEMPLATES } from '@/game/data/catalog'
import { RARITY_STYLE } from '@/game/data/rarity'
import { FORGE_RECIPES } from '@/game/data/recipes'
import { calcRepairAllCost, getEnhanceRule, MAX_ENHANCE_LEVEL } from '@/game/economy/EnhancementSystem'
import {
  canAwakenWithFodder,
  canImbueEssenceOnItem,
  ESSENCE_EXTRACT_COST,
  ESSENCE_IMBUE_COST,
  getAwakeningCost,
  getExtractableT3Affixes,
  MAX_AWAKENING_STARS,
} from '@/game/economy/ItemUtilitySystem'
import type { EquipmentSlotId, ForgeRecipe, GameUISnapshot, ItemInstance } from '@/game/types'
import type { LastTxRecord } from '@/hooks/useKubWallet'
import type { OwnedOnChainRelic } from '@/hooks/useVerdantContracts'
import { ModalFrame } from './ModalFrame'

interface ForgeOnChainProps {
  contractsReady: boolean
  isConnectedOnChain: boolean
  myRelics: OwnedOnChainRelic[]
  busyLabel: string | null
  errorMessage: string | null
  lastTx: LastTxRecord | null
  onEnhanceNft: (tokenId: string, name: string) => Promise<LastTxRecord | null>
}

interface ForgeModalProps {
  open: boolean
  snapshot: GameUISnapshot
  onChainForge?: ForgeOnChainProps
  onClose: () => void
  onEnhance: () => void
  onEnhanceSlot?: (slotId: EquipmentSlotId, useProtection: boolean) => void
  onRepairAll?: () => void
  onReforgeItem?: (itemUid: string, lockedAffixIndex?: number) => void
  onCorruptItem?: (itemUid: string) => void
  onSynthesizeCards?: (cardUids: string[]) => void
  onAwakenGear?: (targetUid: string, fodderUid: string) => void
  onExtractEssence?: (itemUid: string, affixIdx: number) => void
  onImbueEssence?: (targetUid: string, essenceId: string, replaceIdx: number) => void
  onCraft: (recipeId: string) => void
}

const RECIPE_TEMPLATE_MAP: Record<string, string> = {
  craft_seal: 'mat_seal',
  craft_elven_bow: 'wpn_elven_bow',
  craft_mythril_bow: 'wpn_mythril_bow',
  craft_dragon_bow: 'wpn_dragon_bow',
}

function recipeToIconItem(recipe: ForgeRecipe): Partial<ItemInstance> {
  if (recipe.type === 'seal') {
    return {
      templateId: 'mat_seal',
      matKey: 'seal',
      name: recipe.name,
      rarity: recipe.rarity,
      icon: '🔑',
    }
  }
  const tplId = recipe.templateId || RECIPE_TEMPLATE_MAP[recipe.id]
  const tpl = tplId ? ITEM_TEMPLATES[tplId] : undefined
  if (tpl) {
    return {
      templateId: tpl.templateId,
      name: recipe.name,
      rarity: recipe.rarity,
      icon: tpl.icon,
      iconUrl: tpl.iconUrl,
      weaponModel: tpl.weaponModel,
      offhandModel: tpl.offhandModel,
      meshKey: tpl.meshKey,
    }
  }
  return { name: recipe.name, rarity: recipe.rarity, icon: '⚔️' }
}

function relicToIconItem(relic: OwnedOnChainRelic): Partial<ItemInstance> {
  const clean = relic.name
    .replace(/\s*\[[^\]]+\]\s*/g, ' ')
    .replace(/\s*\+\d+\s*$/, '')
    .trim()
    .toLowerCase()
  const aliasMap: Array<[string, string]> = [
    ['elven recurve bow', 'wpn_elven_bow'],
    ['mythril stormbow', 'wpn_mythril_bow'],
    ['sunforged dragonbow', 'wpn_dragon_bow'],
  ]
  for (const [alias, tplId] of aliasMap) {
    if (clean === alias || clean.startsWith(alias)) {
      const tpl = ITEM_TEMPLATES[tplId]
      if (tpl) {
        return {
          templateId: tpl.templateId,
          name: relic.name,
          rarity: relic.rarity,
          icon: tpl.icon,
          iconUrl: tpl.iconUrl,
          plus: relic.plusLevel,
        }
      }
    }
  }
  const all = Object.values(ITEM_TEMPLATES)
  const match =
    all.find((t) => t.name.toLowerCase() === clean || clean.startsWith(t.name.toLowerCase())) ||
    (clean.includes('bow')
      ? all.find((t) => t.weaponModel === 'bow' && t.rarity === relic.rarity) ||
        all.find((t) => t.weaponModel === 'bow')
      : undefined)
  if (match) {
    return {
      templateId: match.templateId,
      name: relic.name,
      rarity: relic.rarity,
      icon: match.icon,
      iconUrl: match.iconUrl,
      plus: relic.plusLevel,
    }
  }
  return { name: relic.name, rarity: relic.rarity, icon: '⚔️', plus: relic.plusLevel }
}

function CostChip({ label, need, have }: { label: string; need: number; have: number }) {
  const ok = have >= need
  return (
    <span
      className={`px-2 py-0.5 rounded-[5px] border-2 border-[#161820] font-mono-code text-[10px] font-extrabold ${
        ok ? 'bg-[#1e232e] text-[#cfd7e8]' : 'bg-[#3a1620] text-[#ff8aa1]'
      }`}
    >
      {label} {need}
    </span>
  )
}

export function ForgeModal({
  open,
  snapshot,
  onChainForge,
  onClose,
  onEnhance,
  onEnhanceSlot,
  onRepairAll,
  onReforgeItem,
  onCorruptItem,
  onSynthesizeCards,
  onAwakenGear,
  onExtractEssence,
  onImbueEssence,
  onCraft,
}: ForgeModalProps) {
  const [forgingKey, setForgingKey] = useState<string | null>(null)
  const [selectedSlot, setSelectedSlot] = useState<EquipmentSlotId>('weapon')
  const [useProtection, setUseProtection] = useState(false)
  const [synthPicked, setSynthPicked] = useState<string[]>([])
  const [craftFilter, setCraftFilter] = useState<'all' | 'my_class' | 'weapon' | 'armor' | 'utility'>('all')

  const filteredRecipes = useMemo(() => {
    return FORGE_RECIPES.filter((r) => {
      if (craftFilter === 'all') return true
      const tpl = r.templateId ? ITEM_TEMPLATES[r.templateId] : undefined
      if (craftFilter === 'my_class') {
        if (tpl?.slot === 'weapon') return hasClassWeaponMastery(snapshot.classId, tpl)
        return r.classId === snapshot.classId
      }
      if (craftFilter === 'weapon') return r.type === 'weapon' || tpl?.slot === 'weapon'
      if (craftFilter === 'armor') {
        return tpl?.slot === 'head' || tpl?.slot === 'body' || tpl?.slot === 'cloak' || tpl?.slot === 'offhand' || tpl?.slot === 'accessory'
      }
      return r.type === 'seal' || r.type === 'material' || r.type === 'consumable'
    })
  }, [craftFilter, snapshot.classId])
  const forgeTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (forgeTimerRef.current !== null) window.clearTimeout(forgeTimerRef.current)
    }
  }, [])

  const runWithForgeAnim = (key: string, fn: () => void) => {
    if (forgingKey) return
    setForgingKey(key)
    forgeTimerRef.current = window.setTimeout(() => {
      forgeTimerRef.current = null
      setForgingKey(null)
      fn()
    }, 380)
  }

  const targetItem = snapshot.equipment[selectedSlot]
  const equippedStyle = RARITY_STYLE[targetItem?.rarity || 'common'] || RARITY_STYLE.common
  const enhRule = targetItem ? getEnhanceRule(targetItem.plus || 0) : null
  const maxEnhanced = !targetItem || (targetItem.plus || 0) >= MAX_ENHANCE_LEVEL
  const repairCost = calcRepairAllCost(Object.values(snapshot.equipment))
  const protCount =
    enhRule?.protectionMat ? snapshot.mats[enhRule.protectionMat] || 0 : 0
  const canEnhance =
    Boolean(targetItem && enhRule) &&
    snapshot.mats.iron >= (enhRule?.ironCost ?? 0) &&
    snapshot.gold >= (enhRule?.goldCost ?? 0) &&
    snapshot.mats.arcaneDust >= (enhRule?.dustCost ?? 0) &&
    (!useProtection || !enhRule?.protectionMat || protCount > 0)

  const pouchCards = [
    { label: 'Gold', value: `${snapshot.gold.toLocaleString()} G`, icon: '/stud-ui/icons_ink/gold_coin.svg', color: 'text-[#ffd624]' },
    { label: 'Timber', value: String(snapshot.mats.wood), icon: '/stud-ui/icons_ink/torch_ink.webp', color: 'text-[#ffa629]' },
    { label: 'Iron', value: String(snapshot.mats.iron), icon: '/stud-ui/icons_ink/gear_ink.webp', color: 'text-[#e2e8f0]' },
    { label: 'Rune', value: String(snapshot.mats.rune), icon: '/stud-ui/icons_ink/orb_ink.webp', color: 'text-[#60a5fa]' },
    { label: 'Mythril', value: String(snapshot.mats.mythril), icon: '/stud-ui/icons_ink/orb_ink.webp', color: 'text-[#93c5fd]' },
    { label: 'Core', value: String(snapshot.mats.core), icon: '/stud-ui/icons_ink/chest_ink.webp', color: 'text-[#ff8aa1]' },
    { label: 'Dust', value: String(snapshot.mats.arcaneDust), icon: '/stud-ui/icons_ink/orb_ink.webp', color: 'text-[#c084fc]' },
    { label: 'Rift Key', value: String(snapshot.mats.riftKey), icon: '/stud-ui/icons_ink/key_ink.webp', color: 'text-[#e879f9]' },
  ]

  return (
    <ModalFrame
      open={open}
      onClose={onClose}
      title="Sunhaven Blacksmith"
      subtitle="ตีบวกอาวุธ Soulbound หรือหลอมอาวุธ Tradable สำหรับตลาด KUB"
      icon={<Hammer className="h-4 w-4 text-[#ffd624]" />}
      headerGradient="linear-gradient(180deg, #ffa629 0%, #e06200 100%)"
      maxWidthClass="max-w-[980px]"
      heightClass="h-[min(88vh,740px,calc(100dvh-1.5rem))]"
    >
      <div className="grid min-h-0 flex-1 grid-cols-1 divide-y-[3px] divide-[#161820] overflow-y-auto md:grid-cols-12 md:divide-x-[3px] md:divide-y-0 md:overflow-hidden">
        {/* Left Pane: Enhancement & Materials */}
        <div className="md:col-span-5 md:min-h-0 md:overflow-y-auto p-3.5 space-y-3.5 bg-[#363c4a]/90">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-display uppercase tracking-wider font-extrabold text-[#ffd624] stud-text-stroke-sm">
                Gear Enhancement (+1..+15)
              </div>
              {repairCost > 0 && onRepairAll && (
                <button
                  type="button"
                  onClick={onRepairAll}
                  className="stud-btn stud-btn-blue px-2.5 py-0.5 text-[10px] font-mono-code font-extrabold stud-text-stroke-sm inline-flex items-center gap-1 cursor-pointer"
                >
                  <Wrench className="h-3 w-3" />
                  <span>Repair ({repairCost} G)</span>
                </button>
              )}
            </div>
            <div className="grid grid-cols-6 gap-1">
              {(['weapon', 'head', 'body', 'offhand', 'cloak', 'accessory'] as EquipmentSlotId[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSelectedSlot(s)}
                  className={`py-1 rounded-[6px] text-[9px] font-display font-extrabold uppercase border-2 border-[#161820] shadow-[0_2px_0_#161820] cursor-pointer transition ${
                    selectedSlot === s
                      ? 'bg-[#ffd624] text-white stud-text-stroke-sm'
                      : 'bg-[#222631] text-[#aeb8cc] hover:brightness-110'
                  }`}
                >
                  {s.slice(0, 4)}
                </button>
              ))}
            </div>
            <div className="rpg-slot p-3 space-y-2.5">
              <div className="flex items-center gap-3">
                <div
                  className="stud-card relative w-14 h-14 shrink-0 flex items-center justify-center overflow-hidden"
                  style={{ background: equippedStyle.studBg }}
                >
                  <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                  {targetItem ? (
                    <ItemIcon
                      item={targetItem}
                      showBurst
                      imgClassName="w-10 h-10 object-contain pointer-events-none"
                    />
                  ) : (
                    <Hammer className="relative z-10 h-6 w-6 text-white drop-shadow-[0_2px_0_#161820]" />
                  )}
                  {targetItem && targetItem.plus > 0 && (
                    <span className="absolute top-0.5 right-0.5 z-20 font-mono-code text-[8.5px] font-extrabold px-1 rounded-[4px] bg-[#ffd624] border-2 border-[#161820] text-white stud-text-stroke-sm leading-tight">
                      +{targetItem.plus}
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-display text-sm font-extrabold stud-text-stroke-sm truncate">
                    {targetItem ? `${targetItem.name} (+${targetItem.plus})` : `Empty ${selectedSlot}`}
                  </div>
                  <div className="font-mono-code text-[10.5px] font-bold text-[#ffd624] mt-0.5">
                    ATK {snapshot.computedStats.atk} · DEF {snapshot.computedStats.def}
                  </div>
                  <div className="text-[10px] text-[#aeb8cc] mt-0.5 leading-snug">
                    {!targetItem
                      ? 'สวมใส่อุปกรณ์ในช่องนี้ก่อนตีบวก'
                      : !enhRule
                        ? 'อุปกรณ์ชิ้นนี้ตีบวกเต็มขั้น +15 แล้ว'
                        : `โอกาสติด ${Math.round(enhRule.successRate * 100)}% · ${enhRule.goldCost}G · Iron ${enhRule.ironCost}${enhRule.dustCost ? ` · Dust ${enhRule.dustCost}` : ''} · ${enhRule.penalty === 'safe' ? 'ปลอดภัย' : enhRule.penalty === 'destroy' ? 'เสี่ยงแตก!' : 'พลาดลดระดับ'}`}
                  </div>
                </div>
              </div>
              {enhRule?.protectionMat && (
                <button
                  type="button"
                  onClick={() => setUseProtection((v) => !v)}
                  className={`w-full flex items-center justify-between text-[10.5px] font-mono-code font-bold px-2.5 py-1.5 rounded-[7px] border-2 border-[#161820] shadow-[0_2px_0_#161820] cursor-pointer transition ${
                    useProtection
                      ? 'bg-[#12ad22]/30 text-[#b8ffbf]'
                      : 'bg-[#1e232e] text-[#cfd7e8] hover:brightness-110'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck
                      className={`h-3.5 w-3.5 ${useProtection ? 'text-[#4ade80]' : 'text-[#9aa5bd]'}`}
                    />
                    <span>
                      {useProtection ? 'เปิดใช้: ' : 'ป้องกัน: '}
                      {enhRule.protectionLabel}
                    </span>
                  </span>
                  <span className={protCount > 0 ? 'text-[#4ade80]' : 'text-[#ff8aa1]'}>
                    มี {protCount}
                  </span>
                </button>
              )}
              <button
                type="button"
                disabled={!canEnhance || Boolean(forgingKey)}
                onClick={() =>
                  runWithForgeAnim('enhance', () => {
                    if (onEnhanceSlot) onEnhanceSlot(selectedSlot, useProtection)
                    else onEnhance()
                  })
                }
                className="stud-btn stud-btn-gold w-full py-2 text-xs font-extrabold tracking-wide stud-text-stroke-sm inline-flex items-center justify-center gap-1.5"
              >
                <Hammer className={`h-3.5 w-3.5 ${forgingKey === 'enhance' ? 'animate-bounce' : ''}`} />
                <span>
                  {forgingKey === 'enhance'
                    ? 'กำลังตีบวก…'
                    : maxEnhanced
                      ? targetItem
                        ? 'ตีบวกเต็มขั้น (+15)'
                        : 'ไม่มีอุปกรณ์'
                      : `ตีบวก (+${(targetItem?.plus || 0) + 1})`}
                </span>
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-[10.5px]">
              <span className="font-display uppercase tracking-[0.14em] text-[#cfd7e8] font-extrabold stud-text-stroke-sm">
                Materials in Pouch
              </span>
              <span className="font-mono-code text-[10px] font-extrabold px-2 py-0.5 rounded-[5px] bg-[#222631] border-2 border-[#161820] text-[#c084fc]">
                LUK {snapshot.stats.luk}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono-code">
              {pouchCards.map((m) => (
                <div key={m.label} className="rpg-slot px-2.5 py-1.5 flex items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1.5 text-[#aeb8cc] font-bold">
                    <img
                      src={m.icon}
                      alt={m.label}
                      draggable={false}
                      className="w-4 h-4 object-contain shrink-0 pointer-events-none"
                    />
                    <span>{m.label}</span>
                  </span>
                  <b className={`${m.color} stud-text-stroke-sm`}>{m.value}</b>
                </div>
              ))}
            </div>
            {targetItem && !targetItem.corrupted && onReforgeItem && (
              <button
                type="button"
                disabled={snapshot.mats.arcaneDust < 5 || snapshot.mats.reforgeShards < 1 || snapshot.gold < 120 || Boolean(forgingKey)}
                onClick={() => runWithForgeAnim('reforge', () => onReforgeItem(targetItem.uid))}
                className={`stud-btn w-full py-1.5 text-[11px] font-extrabold stud-text-stroke-sm inline-flex items-center justify-center gap-1.5 ${
                  snapshot.mats.arcaneDust >= 5 && snapshot.mats.reforgeShards >= 1 && snapshot.gold >= 120 ? 'stud-btn-blue' : 'stud-btn-slate'
                }`}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Reforge Affixes (5 Dust + 1 Shard + 120 G)</span>
              </button>
            )}
            {targetItem && !targetItem.corrupted && !targetItem.locked && onCorruptItem && (
              <button
                type="button"
                disabled={(snapshot.mats.corruptionOrb ?? 0) < 1 || Boolean(forgingKey)}
                onClick={() => runWithForgeAnim('corrupt', () => onCorruptItem(targetItem.uid))}
                className={`stud-btn w-full py-1.5 text-[11px] font-extrabold stud-text-stroke-sm ${
                  (snapshot.mats.corruptionOrb ?? 0) >= 1 ? 'stud-btn-pink' : 'stud-btn-slate opacity-60'
                }`}
              >
                Abyssal Corrupt (1 Orb · Have {snapshot.mats.corruptionOrb ?? 0})
              </button>
            )}
            {/* Duplicate Awakening (★1 -> ★3) */}
            {targetItem && onAwakenGear && (() => {
              const stars = targetItem.awakeningStars || 0
              const cost = getAwakeningCost(stars)
              const fodders = snapshot.gridItems.filter((it) => canAwakenWithFodder(targetItem, it))
              return (
                <div className="rpg-slot p-2 space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-mono-code">
                    <span className="font-bold text-[#fbbf24]">
                      Duplicate Awakening (★{stars}/{MAX_AWAKENING_STARS})
                    </span>
                    <span className="text-[#94a3b8]">
                      {cost ? `${cost.gold} G + ${cost.arcaneDust} Dust` : 'MAX ★3 (+18%)'}
                    </span>
                  </div>
                  {!cost ? (
                    <div className="text-[9.5px] text-emerald-300 font-semibold">
                      ปลุกพลังสูงสุด ★3 แล้ว (+18% Base ATK/DEF/HP)
                    </div>
                  ) : fodders.length === 0 ? (
                    <div className="text-[9.5px] text-[#94a3b8]">
                      ต้องมีอุปกรณ์ซ้ำ/ระดับเดียวกันที่ปลดล็อกแล้วในกระเป๋าเพื่อรวมปลุกพลัง (+6%/ขั้น)
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1 max-h-16 overflow-y-auto">
                      {fodders.map((f) => (
                        <button
                          key={f.uid}
                          type="button"
                          disabled={snapshot.gold < cost.gold || snapshot.mats.arcaneDust < cost.arcaneDust}
                          onClick={() => runWithForgeAnim('awaken', () => onAwakenGear(targetItem.uid, f.uid))}
                          className="stud-btn stud-btn-gold px-2 py-0.5 text-[9.5px] font-extrabold stud-text-stroke-sm disabled:opacity-45"
                        >
                          รวม {f.name} → ★{stars + 1}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )
            })()}

            {/* Affix Essence (Extract T3 Gold Affix & Imbue) */}
            {(onExtractEssence || onImbueEssence) && (() => {
              const extractable = snapshot.gridItems
                .map((it) => ({ item: it, t3s: getExtractableT3Affixes(it) }))
                .filter((x) => x.t3s.length > 0)
              const essences = snapshot.affixEssences ?? []
              const canImbueTarget = Boolean(targetItem && canImbueEssenceOnItem(targetItem))
              return (
                <div className="rpg-slot p-2 space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-mono-code">
                    <span className="font-bold text-[#38bdf8]">
                      Affix Essence (มี {essences.length})
                    </span>
                    <span className="text-[#94a3b8]">
                      สกัด {ESSENCE_EXTRACT_COST.gold}G+{ESSENCE_EXTRACT_COST.arcaneDust}D
                    </span>
                  </div>
                  {essences.length > 0 && canImbueTarget && targetItem && onImbueEssence && (
                    <div className="space-y-1">
                      <div className="text-[9.5px] text-amber-200 font-semibold">
                        ถ่ายทอดลง {targetItem.name} ({ESSENCE_IMBUE_COST.gold}G + {ESSENCE_IMBUE_COST.arcaneDust}D + {ESSENCE_IMBUE_COST.reforgeShards}S):
                      </div>
                      <div className="flex flex-wrap gap-1 max-h-16 overflow-y-auto">
                        {essences.map((ess) => (
                          <button
                            key={ess.id}
                            type="button"
                            disabled={
                              snapshot.gold < ESSENCE_IMBUE_COST.gold ||
                              snapshot.mats.arcaneDust < ESSENCE_IMBUE_COST.arcaneDust ||
                              snapshot.mats.reforgeShards < ESSENCE_IMBUE_COST.reforgeShards
                            }
                            onClick={() =>
                              runWithForgeAnim('imbue', () => onImbueEssence(targetItem.uid, ess.id, 0))
                            }
                            className="stud-btn stud-btn-blue px-2 py-0.5 text-[9.5px] font-extrabold stud-text-stroke-sm disabled:opacity-45"
                          >
                            ใส่ {ess.affix.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {onExtractEssence && extractable.length > 0 ? (
                    <div className="space-y-1">
                      <div className="text-[9.5px] text-slate-300">สกัดออฟทอง T3 จากของในกระเป๋า:</div>
                      <div className="flex flex-wrap gap-1 max-h-16 overflow-y-auto">
                        {extractable.flatMap(({ item, t3s }) =>
                          t3s.map(({ index, affix }) => (
                            <button
                              key={`${item.uid}_${index}`}
                              type="button"
                              disabled={
                                snapshot.gold < ESSENCE_EXTRACT_COST.gold ||
                                snapshot.mats.arcaneDust < ESSENCE_EXTRACT_COST.arcaneDust
                              }
                              onClick={() =>
                                runWithForgeAnim('extract', () => onExtractEssence(item.uid, index))
                              }
                              className="px-1.5 py-0.5 rounded bg-amber-950/60 border border-amber-400/60 text-amber-200 text-[9px] font-bold hover:bg-amber-900/70 disabled:opacity-45"
                            >
                              สกัด {affix.label} ({item.name})
                            </button>
                          )),
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="text-[9.5px] text-[#94a3b8]">
                      เมื่อดรอปของต่างสายที่ติด Affix สีทอง (T3) สามารถสกัดเก็บไว้ยัดใส่ชิ้นหลักได้ที่นี่
                    </div>
                  )}
                </div>
              )
            })()}

            {onSynthesizeCards && (() => {
              const unlockedCards = snapshot.gridItems.filter((it) => Boolean(it.cardId) && !it.locked)
              return (
                <div className="rpg-slot p-2 space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-mono-code">
                    <span className="font-bold text-[#fde68a]">Soul Card Synthesis (3→1)</span>
                    <span className="text-[#94a3b8]">10 Dust + 180 G</span>
                  </div>
                  {unlockedCards.length < 3 ? (
                    <div className="text-[9.5px] text-[#94a3b8]">
                      ต้องการ Soul Card ที่ปลดล็อกแล้ว 3 ใบในกระเป๋า (มี {unlockedCards.length})
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap gap-1 max-h-16 overflow-y-auto">
                        {unlockedCards.map((c) => {
                          const picked = synthPicked.includes(c.uid)
                          return (
                            <button
                              key={c.uid}
                              type="button"
                              onClick={() =>
                                setSynthPicked((prev) =>
                                  prev.includes(c.uid)
                                    ? prev.filter((x) => x !== c.uid)
                                    : [...prev.slice(-2), c.uid],
                                )
                              }
                              className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${
                                picked
                                  ? 'bg-[#eab308] text-[#161820] border-[#161820]'
                                  : 'bg-[#1e222d] text-[#cbd5e1] border-[#334155]'
                              }`}
                            >
                              {c.name}
                            </button>
                          )
                        })}
                      </div>
                      <button
                        type="button"
                        disabled={synthPicked.length < 3 || snapshot.mats.arcaneDust < 10 || snapshot.gold < 180}
                        onClick={() => {
                          onSynthesizeCards(synthPicked)
                          setSynthPicked([])
                        }}
                        className="stud-btn stud-btn-gold w-full py-1 text-[10.5px] font-extrabold stud-text-stroke-sm disabled:opacity-55"
                      >
                        Synthesize 3→1 Card ({synthPicked.length}/3)
                      </button>
                    </>
                  )}
                </div>
              )
            })()}
          </div>

          {/* On-Chain Owned NFT Relics + Enhance */}
          <div className="space-y-2 pt-2 border-t-2 border-[#161820]/60">
            <div className="flex items-center justify-between text-[10.5px]">
              <span className="font-display uppercase tracking-[0.12em] text-[#4ade80] font-extrabold stud-text-stroke-sm">
                My On-Chain Relics ({onChainForge?.myRelics.length ?? 0})
              </span>
            </div>
            {!onChainForge?.contractsReady ? (
              <div className="rpg-slot px-3 py-2 text-[10.5px] text-[#9aa5bd] font-semibold">
                Waiting for KUB contract deploy…
              </div>
            ) : !onChainForge.isConnectedOnChain ? (
              <div className="rpg-slot px-3 py-2 text-[10.5px] text-[#9aa5bd] font-semibold">
                Connect KUB Wallet at the top bar to enhance on-chain ERC-721 relics (list gear via Market [B]).
              </div>
            ) : onChainForge.myRelics.length === 0 ? (
              <div className="rpg-slot px-3 py-2 text-[10.5px] text-[#9aa5bd] font-semibold">
                No on-chain relics yet — craft or farm tradable gear and click <b>List on Market</b> in Market [B].
              </div>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
                {onChainForge.myRelics.map((r) => {
                  const st = RARITY_STYLE[r.rarity] || RARITY_STYLE.common
                  return (
                    <div
                      key={r.tokenId}
                      className="rpg-slot px-2.5 py-1.5 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          className="stud-card relative w-9 h-9 shrink-0 flex items-center justify-center overflow-hidden"
                          style={{ background: st.studBg }}
                        >
                          <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                          <ItemIcon
                            item={relicToIconItem(r)}
                            showBurst
                            imgClassName="w-7 h-7 object-contain pointer-events-none"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="font-display text-[11px] font-extrabold truncate stud-text-stroke-sm">
                            #{r.tokenId} {r.name}
                            {r.plusLevel > 0 ? ` +${r.plusLevel}` : ''}
                          </div>
                          <div className="font-mono-code text-[9.5px] text-[#aeb8cc]">
                            ATK {r.atk} · CRT {(r.critBps / 100).toFixed(0)}%
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={r.plusLevel >= 5 || Boolean(onChainForge.busyLabel)}
                        onClick={() => void onChainForge.onEnhanceNft(r.tokenId, r.name)}
                        className="stud-btn stud-btn-gold px-2.5 py-1 text-[10px] font-extrabold stud-text-stroke-sm shrink-0"
                      >
                        {r.plusLevel >= 5 ? 'MAX' : `+${r.plusLevel + 1}`}
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Pane: Recipes */}
        <div className="md:col-span-7 md:min-h-0 md:overflow-y-auto p-3.5 space-y-2.5 bg-[#2f3442]/90">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] font-display uppercase tracking-wider font-extrabold text-[#ffd624] stud-text-stroke-sm">
              Crafting Blueprints
            </div>
            {onChainForge?.busyLabel && (
              <span className="font-mono-code text-[10px] font-bold text-[#4ade80]">
                {onChainForge.busyLabel}
              </span>
            )}
          </div>

          {onChainForge?.errorMessage && (
            <div className="rounded-[8px] border-2 border-[#161820] bg-[#3a1620] px-3 py-2 text-[11px] font-semibold text-[#ff8aa1]">
              {onChainForge.errorMessage}
            </div>
          )}

          {onChainForge?.lastTx && (
            <div className="rounded-[8px] border-2 border-[#161820] bg-[#143321] px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
              <span className="text-[#4ade80] font-bold truncate">✓ {onChainForge.lastTx.label}</span>
              <a
                href={onChainForge.lastTx.explorerUrl}
                target="_blank"
                rel="noreferrer"
                className="font-mono-code text-[10px] font-bold text-[#4ade80] underline inline-flex items-center gap-1 shrink-0"
              >
                <span>KubScan</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}

          {/* Stud UI Recipe Filter Bar */}
          <div className="flex flex-wrap items-center gap-1.5 pb-1">
            {(
              [
                ['all', 'ทั้งหมด'],
                ['my_class', 'สายอาชีพฉัน'],
                ['weapon', 'อาวุธ'],
                ['armor', 'เกราะ/โล่'],
                ['utility', 'ไอเทมอื่น'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setCraftFilter(key)}
                className={`stud-btn px-2.5 py-1 text-[10px] font-extrabold stud-text-stroke-sm inline-flex items-center gap-1 ${
                  craftFilter === key ? 'stud-btn-gold' : 'stud-btn-slate'
                }`}
              >
                {key === 'weapon' && <Swords className="h-3 w-3" />}
                <span>{label}</span>
              </button>
            ))}
            <span className="ml-auto font-mono-code text-[10px] font-bold text-[#9aa5bd]">
              {filteredRecipes.length} สูตร
            </span>
          </div>

          <div className="space-y-2.5">
            {filteredRecipes.map((r) => {
              const st = RARITY_STYLE[r.rarity]
              const tpl = r.templateId ? ITEM_TEMPLATES[r.templateId] : undefined
              const wMeta = tpl?.weaponModel ? WEAPON_ARCHETYPE_META[tpl.weaponModel] : null
              const isClassMastery = tpl?.slot === 'weapon' ? hasClassWeaponMastery(snapshot.classId, tpl) : false
              const dustNeed = r.cost.arcaneDust ?? 0
              const herbNeed = r.cost.herb ?? 0
              const coralNeed = r.cost.coral ?? 0
              const sunstoneNeed = r.cost.sunstone ?? 0
              const frostNeed = r.cost.frostcrystal ?? 0
              const astralNeed = r.cost.astralOre ?? 0
              const wardShardNeed = r.cost.dragonwardShard ?? 0
              const can =
                snapshot.gold >= r.cost.gold &&
                snapshot.mats.wood >= r.cost.wood &&
                snapshot.mats.iron >= r.cost.iron &&
                snapshot.mats.rune >= r.cost.rune &&
                snapshot.mats.mythril >= r.cost.mythril &&
                snapshot.mats.core >= r.cost.core &&
                snapshot.mats.arcaneDust >= dustNeed &&
                (snapshot.mats.herb ?? 0) >= herbNeed &&
                (snapshot.mats.coral ?? 0) >= coralNeed &&
                (snapshot.mats.sunstone ?? 0) >= sunstoneNeed &&
                (snapshot.mats.frostcrystal ?? 0) >= frostNeed &&
                (snapshot.mats.astralOre ?? 0) >= astralNeed &&
                (snapshot.mats.dragonwardShard ?? 0) >= wardShardNeed

              return (
                <div
                  key={r.id}
                  className="rpg-slot p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div
                      className="stud-card relative w-14 h-14 shrink-0 flex items-center justify-center overflow-hidden"
                      style={{ background: st.studBg }}
                    >
                      <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                      <ItemIcon
                        item={recipeToIconItem(r)}
                        showBurst
                        imgClassName="w-11 h-11 object-contain pointer-events-none"
                        emojiClassName="text-3xl leading-none pointer-events-none"
                      />
                    </div>
                    <div className="min-w-0 space-y-1 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-display text-[13px] font-extrabold stud-text-stroke-sm">
                          {r.name}
                        </span>
                        <span
                          className="font-display text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded-[4px] border border-[#161820] text-white stud-text-stroke-sm leading-none"
                          style={{ background: st.studBadgeBg }}
                        >
                          {st.label}
                        </span>
                        {wMeta && (
                          <span className="font-mono-code text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded-[4px] border border-[#161820] bg-[#2a3142] text-[#e2e8f0] leading-none">
                            {wMeta.label} · {wMeta.styleTag}
                          </span>
                        )}
                        {isClassMastery && (
                          <span className="font-mono-code text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded-[4px] border border-[#161820] bg-[#15803d] text-[#dcfce7] leading-none">
                            Mastery +25%
                          </span>
                        )}
                        <span
                          className={`font-mono-code text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded-[4px] border border-[#161820] leading-none ${
                            r.tradable
                              ? 'bg-[#16a34a] text-white stud-text-stroke-sm'
                              : 'bg-[#222631] text-[#9aa5bd]'
                          }`}
                        >
                          {r.tradable ? 'Tradable · KUB' : 'Soulbound'}
                        </span>
                      </div>
                      <p className="max-h-[60px] overflow-y-auto pr-1 text-[11px] text-[#cfd7e8] leading-snug">
                        {r.desc}
                      </p>
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {r.cost.gold > 0 && (
                          <CostChip label="Gold" need={r.cost.gold} have={snapshot.gold} />
                        )}
                        {r.cost.wood > 0 && (
                          <CostChip label="Timber" need={r.cost.wood} have={snapshot.mats.wood} />
                        )}
                        {r.cost.iron > 0 && (
                          <CostChip label="Iron" need={r.cost.iron} have={snapshot.mats.iron} />
                        )}
                        {r.cost.rune > 0 && (
                          <CostChip label="Rune" need={r.cost.rune} have={snapshot.mats.rune} />
                        )}
                        {r.cost.mythril > 0 && (
                          <CostChip label="Mythril" need={r.cost.mythril} have={snapshot.mats.mythril} />
                        )}
                        {r.cost.core > 0 && (
                          <CostChip label="Core" need={r.cost.core} have={snapshot.mats.core} />
                        )}
                        {dustNeed > 0 && (
                          <CostChip label="Dust" need={dustNeed} have={snapshot.mats.arcaneDust} />
                        )}
                        {herbNeed > 0 && (
                          <CostChip label="Herb" need={herbNeed} have={snapshot.mats.herb ?? 0} />
                        )}
                        {coralNeed > 0 && (
                          <CostChip label="Coral" need={coralNeed} have={snapshot.mats.coral ?? 0} />
                        )}
                        {sunstoneNeed > 0 && (
                          <CostChip label="Sunstone" need={sunstoneNeed} have={snapshot.mats.sunstone ?? 0} />
                        )}
                        {frostNeed > 0 && (
                          <CostChip label="Frost" need={frostNeed} have={snapshot.mats.frostcrystal ?? 0} />
                        )}
                        {astralNeed > 0 && (
                          <CostChip label="Astral" need={astralNeed} have={snapshot.mats.astralOre ?? 0} />
                        )}
                        {wardShardNeed > 0 && (
                          <CostChip label="WardShard" need={wardShardNeed} have={snapshot.mats.dragonwardShard ?? 0} />
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex sm:flex-col gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={!can || Boolean(forgingKey)}
                      onClick={() => runWithForgeAnim(r.id, () => onCraft(r.id))}
                      className={`stud-btn px-3.5 py-1.5 text-[11px] font-extrabold stud-text-stroke-sm inline-flex items-center justify-center gap-1.5 ${
                        can ? 'stud-btn-gold' : 'stud-btn-slate'
                      }`}
                    >
                      {forgingKey === r.id ? (
                        <>
                          <Hammer className="h-3.5 w-3.5 animate-bounce" />
                          <span>กำลังตีเหล็ก…</span>
                        </>
                      ) : can ? (
                        'หลอมไอเทม'
                      ) : (
                        'วัตถุดิบไม่พอ'
                      )}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </ModalFrame>
  )
}
