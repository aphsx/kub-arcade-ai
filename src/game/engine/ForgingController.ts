import { applyIconUrlToItem } from '@/game/assets/itemIconBaker'
import { createItemInstance, ITEM_TEMPLATES } from '@/game/data/catalog'
import { rollAffixesForItem } from '@/game/economy/AffixGenerator'
import type { AudioSynth } from '@/game/systems/audio'
import {
  consumeMaterial,
  getTotalMaterialCount,
  grantPhysicalMaterial,
  type PhysicalMaterialKey,
} from '@/game/systems/materialLedger'
import { recordQuestEvent } from '@/game/systems/QuestManager'
import { createDefaultForgeMastery, syncEquippedWeaponRef } from '@/game/systems/state'
import { addItemToGrid, getStorageTier } from '@/game/systems/tetris'
import type {
  AlloyKey,
  CraftedCoreKey,
  ForgeArchetype,
  ForgeMasteryState,
  GameState,
  ItemAffix,
  ItemInstance,
  MaterialKey,
  Rarity,
} from '@/game/types'

export interface ForgingHost {
  state: GameState
  audio: AudioSynth
  nextRng: () => number
  addItemToPlayerPack: (item: ItemInstance, silent?: boolean) => { ok: boolean }
  refreshPlayerAppearance?: () => void
  pushFeed: (msg: string, colorClass?: string) => void
  persistWalletProfile: () => void
  emit: () => void
}

export interface AlloySmeltSpec {
  key: AlloyKey
  tier: 1 | 2 | 3 | 4 | 5
  name: string
  thName: string
  rarity: Rarity
  zoneHint: string
  gold: number
  mats: Partial<Record<MaterialKey, number>>
}

export const ALLOY_SMELT_RECIPES: AlloySmeltSpec[] = [
  {
    key: 'alloyIron',
    tier: 1,
    name: 'Tempered Iron',
    thName: 'เหล็กกล้าชุบแข็ง (T1)',
    rarity: 'uncommon',
    zoneHint: 'Z1 + Z5',
    gold: 20,
    mats: { wood: 3, iron: 3 },
  },
  {
    key: 'alloyRunesteel',
    tier: 2,
    name: 'Runesteel Alloy',
    thName: 'โลหะรูนสตีล (T2)',
    rarity: 'rare',
    zoneHint: 'Z2 + Z3',
    gold: 55,
    mats: { alloyIron: 1, rune: 2, coral: 2 },
  },
  {
    key: 'alloySunMythril',
    tier: 3,
    name: 'Sun-Mythril Ingot',
    thName: 'แท่งซัน-มิธริล (T3)',
    rarity: 'epic',
    zoneHint: 'Z4 + Z5',
    gold: 140,
    mats: { alloyRunesteel: 1, mythril: 2, sunstone: 2 },
  },
  {
    key: 'alloyDragonfrost',
    tier: 4,
    name: 'Dragonfrost Alloy',
    thName: 'โลหะเหมันต์มังกร (T4)',
    rarity: 'epic',
    zoneHint: 'Z5 + Z6',
    gold: 300,
    mats: { alloySunMythril: 1, frostcrystal: 3, mythril: 2 },
  },
  {
    key: 'alloyAstralVoid',
    tier: 5,
    name: 'Astral-Void Ingot',
    thName: 'แท่งดาราอนธการ (T5)',
    rarity: 'mythic',
    zoneHint: 'Z7 + Z8',
    gold: 550,
    mats: { alloyDragonfrost: 1, core: 1, astralOre: 2 },
  },
]

export interface CoreImplicitSpec {
  key: CraftedCoreKey
  name: string
  zoneLabel: string
  costQty: number
  implicitLabel: string
}

export const CORE_IMPLICIT_SPECS: CoreImplicitSpec[] = [
  {
    key: 'coral',
    name: 'Sea Coral Core',
    zoneLabel: 'Z2 Coast',
    costQty: 2,
    implicitLabel: '+10% ASPD & +6% Move Speed',
  },
  {
    key: 'sunstone',
    name: 'Sunstone Core',
    zoneLabel: 'Z4 Badlands',
    costQty: 2,
    implicitLabel: '22% chance on hit to Burn',
  },
  {
    key: 'frostcrystal',
    name: 'Frostcrystal Core',
    zoneLabel: 'Z6 Tundra',
    costQty: 2,
    implicitLabel: '22% chance on hit to Slow & +10% Armor Pen',
  },
  {
    key: 'core',
    name: 'Dragonheart Core',
    zoneLabel: 'Z7 Boss',
    costQty: 1,
    implicitLabel: '+14% Boss DMG & 5th-hit Flame Burst',
  },
  {
    key: 'astralOre',
    name: 'Astral Core',
    zoneLabel: 'Z8 Frontier',
    costQty: 2,
    implicitLabel: '+6% Life Leech & -8% Skill CDR',
  },
]

export type CatalystKey = 'none' | 'rune' | 'arcaneDust' | 'reforgeShards'
export type OreBoostKey = 'none' | 'pure' | 'pristine'

export interface ModularForgeInput {
  archetype: ForgeArchetype
  tier: 1 | 2 | 3 | 4 | 5
  oreBoost: OreBoostKey
  coreKey: CraftedCoreKey | null
  catalyst: CatalystKey
}

const ARCHETYPE_TEMPLATES: Record<ForgeArchetype, Record<1 | 2 | 3 | 4 | 5, string>> = {
  blade: {
    1: 'wpn_knight_sword',
    2: 'wpn_duelist_rapier',
    3: 'wpn_runeblade',
    4: 'wpn_vanguard_spear',
    5: 'wpn_sunforged_blade',
  },
  axe: {
    1: 'wpn_spiked_mace',
    2: 'wpn_berserker_axe',
    3: 'wpn_crag_morningstar',
    4: 'wpn_titan_cleaver',
    5: 'wpn_inferno_cleaver',
  },
  dagger: {
    1: 'wpn_iron_knuckles',
    2: 'wpn_shadow_fang',
    3: 'wpn_shadow_claws',
    4: 'wpn_phantom_dagger',
    5: 'wpn_void_fang',
  },
  bow: {
    1: 'wpn_elven_bow',
    2: 'wpn_composite_bow',
    3: 'wpn_mythril_bow',
    4: 'wpn_storm_recurve',
    5: 'wpn_dragon_bow',
  },
  staff: {
    1: 'wpn_ember_wand',
    2: 'wpn_arcane_staff',
    3: 'wpn_starlight_wand',
    4: 'wpn_astral_staff',
    5: 'wpn_celestial_staff',
  },
}

export const MODULAR_TIER_META: Record<
  1 | 2 | 3 | 4 | 5,
  { alloyKey: AlloyKey; alloyQty: number; gold: number; reqLevel: number; rarity: Rarity; baseAtk: number }
> = {
  1: { alloyKey: 'alloyIron', alloyQty: 2, gold: 60, reqLevel: 4, rarity: 'uncommon', baseAtk: 24 },
  2: { alloyKey: 'alloyRunesteel', alloyQty: 2, gold: 150, reqLevel: 12, rarity: 'rare', baseAtk: 38 },
  3: { alloyKey: 'alloySunMythril', alloyQty: 2, gold: 320, reqLevel: 22, rarity: 'epic', baseAtk: 56 },
  4: { alloyKey: 'alloyDragonfrost', alloyQty: 2, gold: 600, reqLevel: 34, rarity: 'epic', baseAtk: 74 },
  5: { alloyKey: 'alloyAstralVoid', alloyQty: 2, gold: 1000, reqLevel: 42, rarity: 'mythic', baseAtk: 96 },
}

export const FORGE_MASTERY_MAX_LEVEL = 50

export function ensureForgeMastery(state: GameState): ForgeMasteryState {
  if (!state.forgeMastery) {
    state.forgeMastery = createDefaultForgeMastery()
  }
  return state.forgeMastery
}

export function getMasteryXpNext(level: number): number {
  return 60 + level * 35
}

export function getMasteryPerks(level: number): {
  materialReturnChance: number
  masterworkBonus: number
} {
  const lv = Math.max(1, Math.min(FORGE_MASTERY_MAX_LEVEL, level))
  return {
    materialReturnChance: Math.min(0.25, lv * 0.005),
    masterworkBonus: lv * 0.004,
  }
}

export function getMaxSmeltCount(state: GameState, alloyKey: AlloyKey): number {
  const spec = ALLOY_SMELT_RECIPES.find((r) => r.key === alloyKey)
  if (!spec) return 0
  let maxCount = spec.gold > 0 ? Math.floor(state.gold / spec.gold) : 99
  for (const [k, qty] of Object.entries(spec.mats) as Array<[MaterialKey, number]>) {
    if (!qty || qty <= 0) continue
    const have = getTotalMaterialCount(state, k)
    maxCount = Math.min(maxCount, Math.floor(have / qty))
  }
  return Math.max(0, maxCount)
}

export function smeltAlloy(host: ForgingHost, alloyKey: AlloyKey, requestedCount = 1): number {
  const spec = ALLOY_SMELT_RECIPES.find((r) => r.key === alloyKey)
  if (!spec) return 0
  const maxCan = getMaxSmeltCount(host.state, alloyKey)
  const count = Math.max(0, Math.min(requestedCount, maxCan))
  if (count <= 0) {
    host.pushFeed(`วัตถุดิบไม่พอสำหรับหลอม ${spec.name}`, 'text-rose-300')
    return 0
  }

  host.state.gold -= spec.gold * count
  for (const [k, qty] of Object.entries(spec.mats) as Array<[MaterialKey, number]>) {
    if (!qty || qty <= 0) continue
    consumeMaterial(host.state, k, qty * count)
  }
  const grant = grantPhysicalMaterial(host.state, alloyKey as PhysicalMaterialKey, count, {
    origin: 'craft',
    tradable: true,
  })
  host.audio.play('forge')
  host.pushFeed(
    `หลอมสำเร็จ: ${spec.name} ×${count}${grant.overflowToVault > 0 ? ` (ส่งเข้าคลังบ้าน ×${grant.overflowToVault})` : ''}`,
    'text-amber-300 font-semibold',
  )
  if (typeof window !== 'undefined') {
    const ALLOY_ICON_MAP: Record<AlloyKey, string> = {
      alloyIron: '/stud-ui/icons_ink/alloy_iron_ink.webp',
      alloyRunesteel: '/stud-ui/icons_ink/alloy_runesteel_ink.webp',
      alloySunMythril: '/stud-ui/icons_ink/alloy_sun_mythril_ink.webp',
      alloyDragonfrost: '/stud-ui/icons_ink/alloy_dragonfrost_ink.webp',
      alloyAstralVoid: '/stud-ui/icons_ink/alloy_astral_void_ink.webp',
    }
    window.dispatchEvent(
      new CustomEvent('vr:reward-popup', {
        detail: {
          kind: 'craft',
          badge: 'Smelt Success!',
          title: `${spec.name} ×${count}`,
          subtitle: grant.overflowToVault > 0
            ? `${spec.thName} — ส่งเข้าคลังบ้าน ×${grant.overflowToVault}`
            : `${spec.thName} — เก็บเข้ากระเป๋าแล้ว`,
          rarity: spec.rarity,
          item: { matKey: alloyKey, name: spec.name, rarity: spec.rarity, iconUrl: ALLOY_ICON_MAP[alloyKey] },
          fallbackIconSrc: ALLOY_ICON_MAP[alloyKey],
          pills: [
            { label: 'TIER', value: `T${spec.tier}`, colorClass: 'text-[#ffd624]' },
            { label: 'QTY', value: `×${count}`, colorClass: 'text-[#4ade80]' },
          ],
          buttonLabel: 'รับโลหะผสม!',
        },
      }),
    )
  }
  host.persistWalletProfile()
  host.emit()
  return count
}

export function canForgeModularWeapon(
  state: GameState,
  input: ModularForgeInput,
): { ok: boolean; reason?: string } {
  const meta = MODULAR_TIER_META[input.tier]
  if (input.tier >= 2 && !input.coreKey) {
    return { ok: false, reason: 'Tier 2+ ต้องใส่ Zone/Boss Core ใน Slot 2' }
  }
  if (state.gold < meta.gold) return { ok: false, reason: `ต้องการ ${meta.gold} G` }
  if (getTotalMaterialCount(state, meta.alloyKey) < meta.alloyQty) {
    return { ok: false, reason: `ต้องการ ${meta.alloyQty}× Alloy` }
  }
  if (input.oreBoost === 'pure' && getTotalMaterialCount(state, 'pureOre') < 1) {
    return { ok: false, reason: 'ต้องการ 1× Pure Ore' }
  }
  if (input.oreBoost === 'pristine' && getTotalMaterialCount(state, 'pristineOre') < 1) {
    return { ok: false, reason: 'ต้องการ 1× Pristine Ore' }
  }
  if (input.coreKey) {
    const coreSpec = CORE_IMPLICIT_SPECS.find((c) => c.key === input.coreKey)
    if (!coreSpec) return { ok: false, reason: 'Core ไม่ถูกต้อง' }
    if (getTotalMaterialCount(state, coreSpec.key) < coreSpec.costQty) {
      return { ok: false, reason: `ต้องการ ${coreSpec.costQty}× ${coreSpec.name}` }
    }
  }
  if (input.catalyst === 'rune' && getTotalMaterialCount(state, 'rune') < 2) {
    return { ok: false, reason: 'ต้องการ 2× Runestone' }
  }
  if (input.catalyst === 'arcaneDust' && getTotalMaterialCount(state, 'arcaneDust') < 8) {
    return { ok: false, reason: 'ต้องการ 8× Arcane Dust' }
  }
  if (input.catalyst === 'reforgeShards' && getTotalMaterialCount(state, 'reforgeShards') < 2) {
    return { ok: false, reason: 'ต้องการ 2× Reforge Shards' }
  }
  return { ok: true }
}

function applyCatalystGuarantee(
  item: ItemInstance,
  catalyst: CatalystKey,
  rng: () => number,
): void {
  if (!item.affixes || item.affixes.length === 0 || catalyst === 'none') return

  if (catalyst === 'rune') {
    const hasCrit = item.affixes.some((a) => a.stat === 'critPct' || a.stat === 'critDmgPct')
    if (!hasCrit) {
      const pickCrit = rng() < 0.5
      item.affixes[0] = pickCrit
        ? { id: 'critPct_t1', label: '+9% Crit Chance', tier: 1, stat: 'critPct', value: 0.09 }
        : { id: 'critDmgPct_t1', label: '+26% Crit DMG', tier: 1, stat: 'critDmgPct', value: 0.26 }
    }
  } else if (catalyst === 'arcaneDust') {
    const hasStat = item.affixes.some(
      (a) => a.stat === 'strFlat' || a.stat === 'agiFlat' || a.stat === 'intFlat' || a.stat === 'atkPct',
    )
    if (!hasStat) {
      const statPool: ItemAffix[] = [
        { id: 'atkPct_t1', label: '+14% ATK', tier: 1, stat: 'atkPct', value: 0.14 },
        { id: 'strFlat_t1', label: '+9 STR', tier: 1, stat: 'strFlat', value: 9 },
        { id: 'agiFlat_t1', label: '+9 AGI', tier: 1, stat: 'agiFlat', value: 9 },
        { id: 'intFlat_t1', label: '+9 INT', tier: 1, stat: 'intFlat', value: 9 },
      ]
      item.affixes[0] = statPool[Math.floor(rng() * statPool.length)]
    }
  } else if (catalyst === 'reforgeShards') {
    // Upgrade 1 rolled affix to top Gold Tier (Tier 1 in AffixGenerator)
    const idx = item.affixes.findIndex((a) => a.tier > 1)
    const targetIdx = idx >= 0 ? idx : 0
    const cur = item.affixes[targetIdx]
    const boostedVal = cur.stat.endsWith('Flat')
      ? Math.max(10, Math.round(cur.value * 1.45))
      : Number(Math.max(cur.value * 1.45, 0.12).toFixed(3))
    const labelBase = cur.label.replace(/^\+\d+%?\s*/, '')
    item.affixes[targetIdx] = {
      ...cur,
      id: `${cur.stat}_t1`,
      tier: 1,
      value: boostedVal,
      label: cur.stat.endsWith('Flat')
        ? `+${boostedVal} ${labelBase}`
        : `+${Math.round(boostedVal * 100)}% ${labelBase}`,
    }
  }
}

export function forgeModularWeapon(host: ForgingHost, input: ModularForgeInput): ItemInstance | null {
  const check = canForgeModularWeapon(host.state, input)
  if (!check.ok) {
    host.pushFeed(`ไม่สามารถตีอาวุธได้: ${check.reason}`, 'text-rose-300')
    return null
  }

  const meta = MODULAR_TIER_META[input.tier]
  const masteryState = ensureForgeMastery(host.state)
  const entry = masteryState[input.archetype]
  const perks = getMasteryPerks(entry.level)
  const rng = host.nextRng

  // Deduct costs seamlessly from Bag + Home Vault
  host.state.gold -= meta.gold
  consumeMaterial(host.state, meta.alloyKey, meta.alloyQty)
  if (input.oreBoost === 'pure') {
    consumeMaterial(host.state, 'pureOre', 1)
  } else if (input.oreBoost === 'pristine') {
    consumeMaterial(host.state, 'pristineOre', 1)
  }

  let coreSpec: CoreImplicitSpec | null = null
  if (input.coreKey) {
    coreSpec = CORE_IMPLICIT_SPECS.find((c) => c.key === input.coreKey) ?? null
    if (coreSpec) {
      consumeMaterial(host.state, coreSpec.key, coreSpec.costQty)
    }
  }
  if (input.catalyst === 'rune') consumeMaterial(host.state, 'rune', 2)
  else if (input.catalyst === 'arcaneDust') consumeMaterial(host.state, 'arcaneDust', 8)
  else if (input.catalyst === 'reforgeShards') consumeMaterial(host.state, 'reforgeShards', 2)

  // Mastery Perk: Material Return chance (refunds 50% of Alloy Ingots = 1 ingot)
  let refundedAlloy = false
  if (rng() < perks.materialReturnChance) {
    grantPhysicalMaterial(host.state, meta.alloyKey as PhysicalMaterialKey, 1, {
      origin: 'craft',
      tradable: true,
    })
    refundedAlloy = true
  }

  const tplId = ARCHETYPE_TEMPLATES[input.archetype][input.tier]
  const item = createItemInstance(tplId, {
    tradable: true,
    origin: 'craft',
    rarity: meta.rarity,
    reqLevel: meta.reqLevel,
    baseAtk: Math.max(meta.baseAtk, 0),
    forgedTier: input.tier,
    forgedArchetype: input.archetype,
    oreGrade: input.oreBoost === 'none' ? 'normal' : input.oreBoost,
  })
  if (!item) return null

  rollAffixesForItem(item, Math.min(4, input.tier), rng)
  applyCatalystGuarantee(item, input.catalyst, rng)

  // Apply Ore Grade Quality & Mastery Masterwork / Socket bonuses
  const masteryBoostRoll = rng() < perks.masterworkBonus ? 4 : 0
  let quality = item.quality ?? 100
  if (input.oreBoost === 'pure') {
    quality = Math.min(114, Math.floor(100 + rng() * 13) + masteryBoostRoll)
  } else if (input.oreBoost === 'pristine') {
    quality = Math.min(120, Math.floor(108 + rng() * 13) + masteryBoostRoll)
    if ((item.sockets ?? 0) < 2 && rng() < 0.35 + perks.masterworkBonus) {
      item.sockets = 2
    }
  } else {
    quality = Math.min(115, quality + masteryBoostRoll)
    if ((item.sockets ?? 0) < 2 && rng() < perks.masterworkBonus) {
      item.sockets = (item.sockets ?? 0) + 1
    }
  }
  item.quality = quality

  // Clean existing bracket tags & apply Masterwork + Maker's Mark
  const baseName = item.name.replace(/\s*\[(Fine|Masterwork)\]/g, '')
  if (quality >= 112) {
    item.name = `${baseName} [Masterwork]`
    item.forgerName = host.state.playerName || 'Artisan'
  } else if (quality >= 107) {
    item.name = `${baseName} [Fine]`
  }

  if (coreSpec) {
    item.craftedImplicit = { coreKey: coreSpec.key, label: coreSpec.implicitLabel }
  }

  applyIconUrlToItem(item)
  const packRes = host.addItemToPlayerPack(item)
  if (!packRes.ok) {
    host.pushFeed('กระเป๋า Tetris เต็ม! เคลียร์ช่องว่างก่อนตีอาวุธ', 'text-rose-400 font-bold')
    // Refund gold & alloy on full bag
    host.state.gold += meta.gold
    grantPhysicalMaterial(host.state, meta.alloyKey as PhysicalMaterialKey, meta.alloyQty, {
      origin: 'craft',
      tradable: true,
      preferVault: true,
    })
    host.emit()
    return null
  }

  // Grant Forge Mastery XP
  const xpGain = 25 * input.tier
  entry.xp += xpGain
  let leveledUp = false
  while (entry.level < FORGE_MASTERY_MAX_LEVEL && entry.xp >= getMasteryXpNext(entry.level)) {
    entry.xp -= getMasteryXpNext(entry.level)
    entry.level += 1
    leveledUp = true
  }

  recordQuestEvent(host.state, { kind: 'craft_item', amount: 1 })
  host.audio.play(quality >= 112 ? 'levelup' : 'forge')

  host.pushFeed(
    `Artisan Forge สำเร็จ: ${item.name} (Q${quality}%${item.forgerName ? ` · By ${item.forgerName}` : ''})${refundedAlloy ? ' · คืน Alloy 50%!' : ''}${leveledUp ? ` · Mastery Lv.${entry.level}!` : ''}`,
    quality >= 112 ? 'text-amber-300 font-bold' : 'text-emerald-300 font-semibold',
  )
  if (typeof window !== 'undefined') {
    const pills: Array<{ label: string; value: string; colorClass?: string }> = []
    if (item.baseAtk) pills.push({ label: 'ATK', value: String(item.baseAtk), colorClass: 'text-[#ffd624]' })
    pills.push({ label: 'QUAL', value: `${quality}%`, colorClass: quality >= 112 ? 'text-[#fbbf24]' : 'text-[#4ade80]' })
    if (item.reqLevel) pills.push({ label: 'LV', value: `${item.reqLevel}`, colorClass: 'text-[#7dd3fc]' })
    window.dispatchEvent(
      new CustomEvent('vr:reward-popup', {
        detail: {
          kind: 'craft',
          badge: quality >= 112 ? 'Masterwork Forge!' : 'Forge Success!',
          title: item.name,
          subtitle: item.forgerName
            ? `ประทับ Maker's Mark: "${item.forgerName}"${refundedAlloy ? ' · คืน Alloy 50%!' : ''}`
            : refundedAlloy
              ? 'ตีสำเร็จ! โบนัส Mastery คืน Alloy 50%!'
              : 'ตีอาวุธสำเร็จ! เก็บเข้ากระเป๋าแล้ว',
          rarity: item.rarity,
          item,
          pills,
          buttonLabel: 'รับอาวุธ!',
        },
      }),
    )
  }

  host.persistWalletProfile()
  host.emit()
  return item
}

// =========================================================================
// PHASE 2: PERSONAL WEAPON EVOLUTION TREE (+3 / +5 / +7 / +9)
// - Half Alloy cost (1× vs 2× Fresh Forge)
// - Preserves floor(plus / 2)
// - Auto-refunds ALL socketed Soul Cards to bag or Home Vault (ZERO card loss)
// =========================================================================

/** Where a weapon sits on its evolution line, or null for weapons outside every line. */
export function getWeaponLine(
  templateId: string | undefined,
): { archetype: ForgeArchetype; tier: 1 | 2 | 3 | 4 | 5; templateIds: string[] } | null {
  for (const archetype of Object.keys(ARCHETYPE_TEMPLATES) as ForgeArchetype[]) {
    const templateIds = Object.values(ARCHETYPE_TEMPLATES[archetype])
    const idx = templateIds.findIndex((id) => id === templateId)
    if (idx >= 0) return { archetype, tier: (idx + 1) as 1 | 2 | 3 | 4 | 5, templateIds }
  }
  return null
}

export const EVOLVE_MIN_PLUS: Record<2 | 3 | 4 | 5, number> = {
  2: 3,
  3: 5,
  4: 7,
  5: 9,
}

export interface WeaponEvolutionPlan {
  ok: boolean
  reason?: string
  archetype: ForgeArchetype
  targetTier: 2 | 3 | 4 | 5
  prevTplId: string
  prevName: string
  targetTplId: string
  targetName: string
  minPlus: number
  alloyKey: AlloyKey
  alloyQty: number
  goldCost: number
  baseItem: ItemInstance | null
  baseLocation: 'equip' | 'grid' | null
  nextPlus: number
  cardsToRefund: number
}

export function getWeaponEvolutionPlan(
  state: Pick<GameState, 'equipment' | 'gridItems' | 'storageItems' | 'mats' | 'gold'>,
  archetype: ForgeArchetype,
  targetTier: 2 | 3 | 4 | 5,
  /** Evolve exactly this weapon; without it the best match is picked. */
  baseUid?: string,
): WeaponEvolutionPlan {
  const prevTier = (targetTier - 1) as 1 | 2 | 3 | 4
  const prevTplId = ARCHETYPE_TEMPLATES[archetype][prevTier]
  const targetTplId = ARCHETYPE_TEMPLATES[archetype][targetTier]
  const prevName = ITEM_TEMPLATES[prevTplId]?.name ?? prevTplId
  const targetName = ITEM_TEMPLATES[targetTplId]?.name ?? targetTplId
  const minPlus = EVOLVE_MIN_PLUS[targetTier]
  const meta = MODULAR_TIER_META[targetTier]
  const alloyQty = 1 // Personal Evolution costs HALF the Alloy of Fresh Forge (2×)
  const goldCost = Math.round(meta.gold * 0.65)

  // Prefer equipped weapon if it matches, else check unlocked grid items
  let baseItem: ItemInstance | null = null
  let baseLocation: 'equip' | 'grid' | null = null
  const eqWpn = state.equipment.weapon
  if (baseUid) {
    const worn = eqWpn?.uid === baseUid
    const picked = worn ? eqWpn : state.gridItems.find((it) => it.uid === baseUid)
    if (picked && picked.templateId === prevTplId) {
      baseItem = picked
      baseLocation = worn ? 'equip' : 'grid'
    }
  } else if (eqWpn && eqWpn.templateId === prevTplId && !eqWpn.locked) {
    baseItem = eqWpn
    baseLocation = 'equip'
  } else {
    const found = state.gridItems.find(
      (it) => it.templateId === prevTplId && !it.locked && (it.plus || 0) >= minPlus,
    )
    if (found) {
      baseItem = found
      baseLocation = 'grid'
    } else {
      const anyFound = state.gridItems.find((it) => it.templateId === prevTplId)
      if (anyFound) {
        baseItem = anyFound
        baseLocation = 'grid'
      }
    }
  }

  let reason: string | undefined
  if (!baseItem) {
    reason = `ต้องมี ${prevName} (+${minPlus} ขึ้นไป)`
  } else if (baseItem.locked) {
    reason = `ปลดล็อก ${baseItem.name} ก่อนเลื่อนขั้น`
  } else if ((baseItem.plus || 0) < minPlus) {
    reason = `${baseItem.name} ต้องตีบวกถึง +${minPlus} (ปัจจุบัน +${baseItem.plus || 0})`
  } else if (getTotalMaterialCount(state, meta.alloyKey) < alloyQty) {
    reason = `ต้องการ ${alloyQty}× ${meta.alloyKey}`
  } else if (state.gold < goldCost) {
    reason = `ต้องการ ${goldCost} G`
  }

  return {
    ok: !reason,
    reason,
    archetype,
    targetTier,
    prevTplId,
    prevName,
    targetTplId,
    targetName,
    minPlus,
    alloyKey: meta.alloyKey,
    alloyQty,
    goldCost,
    baseItem,
    baseLocation,
    nextPlus: baseItem ? Math.floor((baseItem.plus || 0) / 2) : Math.floor(minPlus / 2),
    cardsToRefund: baseItem?.socketedCards?.length ?? 0,
  }
}

export function evolveWeapon(
  host: ForgingHost,
  archetype: ForgeArchetype,
  targetTier: 2 | 3 | 4 | 5,
  baseUid?: string,
): ItemInstance | null {
  const plan = getWeaponEvolutionPlan(host.state, archetype, targetTier, baseUid)
  if (!plan.ok || !plan.baseItem || !plan.baseLocation) {
    host.pushFeed(`ไม่สามารถเลื่อนขั้นได้: ${plan.reason ?? 'เงื่อนไขไม่ครบ'}`, 'text-rose-300')
    return null
  }

  const base = plan.baseItem
  const meta = MODULAR_TIER_META[targetTier]
  const rng = host.nextRng

  // 1. Refund ALL socketed Soul Cards automatically (bag first, Home Vault fallback)
  const cards = base.socketedCards ? [...base.socketedCards] : []
  let refundedToVault = 0
  if (cards.length > 0) {
    const vaultTier = getStorageTier(host.state.storageLevel)
    for (const cardId of cards) {
      const cardInst = createItemInstance(cardId, { tradable: true, origin: 'farm' })
      if (!cardInst) continue
      applyIconUrlToItem(cardInst)
      const bagRes = addItemToGrid(host.state.gridItems, cardInst)
      if (!bagRes.ok) {
        addItemToGrid(host.state.storageItems, cardInst, vaultTier.cols, vaultTier.rows)
        refundedToVault += 1
      }
    }
  }

  // 2. Deduct half-price Alloy + Gold
  host.state.gold -= plan.goldCost
  consumeMaterial(host.state, plan.alloyKey, plan.alloyQty)

  // 3. Create evolved weapon preserving floor(plus/2), awakeningStars, quality & craftedImplicit
  const evolved = createItemInstance(plan.targetTplId, {
    tradable: base.tradable,
    origin: 'craft',
    rarity: meta.rarity,
    reqLevel: meta.reqLevel,
    baseAtk: Math.max(meta.baseAtk, 0),
    plus: Math.floor((base.plus || 0) / 2),
    quality: Math.max(base.quality ?? 100, 100),
    awakeningStars: base.awakeningStars ?? 0,
    forgedTier: targetTier,
    forgedArchetype: archetype,
    craftedImplicit: base.craftedImplicit,
    forgerName: base.forgerName ?? host.state.playerName,
    socketedCards: [],
  })
  if (!evolved) return null

  rollAffixesForItem(evolved, Math.min(4, targetTier), rng)
  applyIconUrlToItem(evolved)

  // 4. Replace base weapon cleanly in-place
  if (plan.baseLocation === 'equip') {
    host.state.equipment.weapon = evolved
    syncEquippedWeaponRef(host.state)
    host.refreshPlayerAppearance?.()
  } else {
    const idx = host.state.gridItems.findIndex((it) => it.uid === base.uid)
    if (idx >= 0) {
      evolved.gx = host.state.gridItems[idx].gx
      evolved.gy = host.state.gridItems[idx].gy
      evolved.rotated = host.state.gridItems[idx].rotated
      host.state.gridItems.splice(idx, 1, evolved)
    } else {
      host.addItemToPlayerPack(evolved, true)
    }
  }

  recordQuestEvent(host.state, { kind: 'craft_item', amount: 1 })
  host.audio.play('levelup')
  const cardMsg =
    cards.length > 0
      ? ` · คืนการ์ด ${cards.length} ใบ${refundedToVault > 0 ? ` (เข้าคลังบ้าน ${refundedToVault})` : 'เข้ากระเป๋า'}`
      : ''
  host.pushFeed(
    `เลื่อนขั้นอาวุธสำเร็จ: ${evolved.name} +${evolved.plus} (ประหยัด Alloy 50%${cardMsg})`,
    'text-amber-300 font-bold',
  )
  if (typeof window !== 'undefined') {
    const pills: Array<{ label: string; value: string; colorClass?: string }> = [
      { label: 'TIER', value: `T${targetTier}`, colorClass: 'text-[#7dd3fc]' },
      { label: 'PLUS', value: `+${evolved.plus}`, colorClass: 'text-[#ffd624]' },
    ]
    if (evolved.baseAtk) pills.push({ label: 'ATK', value: String(evolved.baseAtk), colorClass: 'text-[#4ade80]' })
    window.dispatchEvent(
      new CustomEvent('vr:reward-popup', {
        detail: {
          kind: 'enhance',
          badge: 'Evolution Success!',
          title: `${evolved.name} +${evolved.plus}`,
          subtitle: cards.length > 0 ? `เลื่อนขั้นสำเร็จ! คืนการ์ด ${cards.length} ใบแล้ว` : 'เลื่อนขั้นอาวุธคู่ใจสำเร็จ!',
          rarity: evolved.rarity,
          item: evolved,
          pills,
          buttonLabel: 'เยี่ยมเลย!',
        },
      }),
    )
  }

  host.persistWalletProfile()
  host.emit()
  return evolved
}
