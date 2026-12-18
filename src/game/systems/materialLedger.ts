import { applyIconUrlToItem } from '@/game/assets/itemIconBaker'
import { createItemInstance } from '@/game/data/catalog'
import { addItemToGrid, getStorageTier } from '@/game/systems/tetris'
import type { GameState, ItemInstance, MaterialKey } from '@/game/types'

/**
 * Physical materials stored strictly as real stackable 1x1 Tetris items
 * across Backpack (`gridItems`) + Home Vault (`storageItems`).
 */
export const PHYSICAL_MATERIAL_KEYS = [
  'wood',
  'herb',
  'coral',
  'rune',
  'sunstone',
  'iron',
  'mythril',
  'frostcrystal',
  'astralOre',
  'core',
  'pureOre',
  'pristineOre',
  'alloyIron',
  'alloyRunesteel',
  'alloySunMythril',
  'alloyDragonfrost',
  'alloyAstralVoid',
] as const satisfies readonly MaterialKey[]

export type PhysicalMaterialKey = (typeof PHYSICAL_MATERIAL_KEYS)[number]

/**
 * Non-grid pouch currencies & utility keys stored strictly in `state.mats`.
 */
export const POUCH_CURRENCY_KEYS = [
  'arcaneDust',
  'reforgeShards',
  'stabilizer',
  'blessedStabilizer',
  'dragonwardScroll',
  'dragonwardShard',
  'riftKey',
  'cardExtractor',
  'corruptionOrb',
  'seal',
  'huntContract',
] as const satisfies readonly MaterialKey[]

const PHYSICAL_SET = new Set<string>(PHYSICAL_MATERIAL_KEYS)

export const MATERIAL_TEMPLATE_MAP: Record<PhysicalMaterialKey, string> = {
  wood: 'mat_wood',
  herb: 'mat_herb',
  coral: 'mat_coral',
  rune: 'mat_rune',
  sunstone: 'mat_sunstone',
  iron: 'mat_iron',
  mythril: 'mat_mythril',
  frostcrystal: 'mat_frostcrystal',
  astralOre: 'mat_astral_ore',
  core: 'mat_core',
  pureOre: 'mat_pure_ore',
  pristineOre: 'mat_pristine_ore',
  alloyIron: 'mat_alloy_iron',
  alloyRunesteel: 'mat_alloy_runesteel',
  alloySunMythril: 'mat_alloy_sun_mythril',
  alloyDragonfrost: 'mat_alloy_dragonfrost',
  alloyAstralVoid: 'mat_alloy_astral_void',
}

export function isPhysicalMaterialKey(key: MaterialKey): key is PhysicalMaterialKey {
  return PHYSICAL_SET.has(key)
}

export interface MaterialCountBreakdown {
  bag: number
  vault: number
  total: number
}

/**
 * Single Source of Truth for material availability:
 * - Physical materials sum `gridItems` + `storageItems` (excluding `unextractedZone5` items!).
 * - Currency/pouch keys read `state.mats[key]`.
 */
export function getMaterialBreakdown(
  state: Pick<GameState, 'mats' | 'gridItems' | 'storageItems'>,
  key: MaterialKey,
): MaterialCountBreakdown {
  if (!isPhysicalMaterialKey(key)) {
    const val = Math.max(0, state.mats[key] ?? 0)
    return { bag: val, vault: 0, total: val }
  }
  let bag = 0
  for (const it of state.gridItems) {
    if (it.matKey === key && !it.unextractedZone5) {
      bag += Math.max(1, it.qty || 1)
    }
  }
  let vault = 0
  for (const it of state.storageItems) {
    if (it.matKey === key && !it.unextractedZone5) {
      vault += Math.max(1, it.qty || 1)
    }
  }
  return { bag, vault, total: bag + vault }
}

export function getTotalMaterialCount(
  state: Pick<GameState, 'mats' | 'gridItems' | 'storageItems'>,
  key: MaterialKey,
): number {
  return getMaterialBreakdown(state, key).total
}

/** Keeps `state.mats[physicalKey]` mirrored to the live Bag+Vault total for HUD/legacy readers. */
export function syncPhysicalMatsMirror(
  state: Pick<GameState, 'mats' | 'gridItems' | 'storageItems'>,
): void {
  for (const key of PHYSICAL_MATERIAL_KEYS) {
    state.mats[key] = getTotalMaterialCount(state, key)
  }
}

function deductFromItemArray(items: ItemInstance[], key: PhysicalMaterialKey, amount: number): number {
  let rem = amount
  for (let i = items.length - 1; i >= 0 && rem > 0; i--) {
    const it = items[i]
    if (it.matKey !== key || it.unextractedZone5) continue
    const q = Math.max(1, it.qty || 1)
    if (q <= rem) {
      rem -= q
      items.splice(i, 1)
    } else {
      it.qty = q - rem
      rem = 0
    }
  }
  return rem
}

/**
 * Consumes `qty` of a material cleanly:
 * - Physical keys: deducts from Backpack (`gridItems`) first, then Home Vault (`storageItems`),
 *   never touching `unextractedZone5` items.
 * - Pouch currencies: deducts from `state.mats[key]`.
 */
export function consumeMaterial(
  state: Pick<GameState, 'mats' | 'gridItems' | 'storageItems'>,
  key: MaterialKey,
  qty: number,
): boolean {
  if (qty <= 0) return true
  if (!isPhysicalMaterialKey(key)) {
    const cur = state.mats[key] ?? 0
    if (cur < qty) return false
    state.mats[key] = cur - qty
    return true
  }
  if (getTotalMaterialCount(state, key) < qty) return false
  const remAfterBag = deductFromItemArray(state.gridItems, key, qty)
  if (remAfterBag > 0) {
    deductFromItemArray(state.storageItems, key, remAfterBag)
  }
  state.mats[key] = getTotalMaterialCount(state, key)
  return true
}

export interface GrantPhysicalResult {
  addedToBag: number
  overflowToVault: number
  lost: number
}

/**
 * Grants real stackable physical material items into Backpack (`gridItems`) first,
 * overflowing cleanly into Home Vault (`storageItems`) when Backpack is full.
 */
export function grantPhysicalMaterial(
  state: Pick<GameState, 'mats' | 'gridItems' | 'storageItems' | 'storageLevel'>,
  key: PhysicalMaterialKey,
  qty: number,
  opts?: {
    origin?: ItemInstance['origin']
    tradable?: boolean
    unextractedZone5?: boolean
    preferVault?: boolean
  },
): GrantPhysicalResult {
  if (qty <= 0) return { addedToBag: 0, overflowToVault: 0, lost: 0 }
  const tplId = MATERIAL_TEMPLATE_MAP[key]
  const tier = getStorageTier(state.storageLevel)
  let remaining = qty
  let addedToBag = 0
  let overflowToVault = 0

  while (remaining > 0) {
    const sample = createItemInstance(tplId, {
      tradable: opts?.tradable ?? true,
      origin: opts?.origin ?? 'farm',
      unextractedZone5: opts?.unextractedZone5,
      qty: 1,
    })
    if (!sample) break
    const chunk = Math.min(remaining, sample.maxStack || 20)
    sample.qty = chunk
    applyIconUrlToItem(sample)

    let placed = false
    if (!opts?.preferVault) {
      const bagRes = addItemToGrid(state.gridItems, sample)
      if (bagRes.ok) {
        addedToBag += chunk
        remaining -= chunk
        placed = true
      }
    }
    if (!placed && !opts?.unextractedZone5) {
      const vaultRes = addItemToGrid(state.storageItems, sample, tier.cols, tier.rows)
      if (vaultRes.ok) {
        overflowToVault += chunk
        remaining -= chunk
        placed = true
      }
    }
    if (!placed) {
      // Both bag and vault full — stop loop
      break
    }
  }

  state.mats[key] = getTotalMaterialCount(state, key)
  return { addedToBag, overflowToVault, lost: remaining }
}

/**
 * One-time backward-compatible legacy save migration (SAVE_SCHEMA_VERSION = 2):
 * Converts any legacy `state.mats[physicalKey]` counts that exceed existing Bag+Vault stacks
 * into real physical stacks inside Home Vault (`storageItems`) so 0 items are lost and 0 double-counting occurs.
 */
export function migrateLegacyPhysicalMats(
  state: Pick<GameState, 'mats' | 'gridItems' | 'storageItems' | 'storageLevel'>,
): number {
  let migratedUnits = 0
  for (const key of PHYSICAL_MATERIAL_KEYS) {
    const legacyCount = Math.max(0, Math.floor(state.mats[key] ?? 0))
    const physicalCount = getTotalMaterialCount(state, key)
    if (legacyCount > physicalCount) {
      const delta = legacyCount - physicalCount
      grantPhysicalMaterial(state, key, delta, {
        origin: 'farm',
        tradable: true,
        preferVault: true,
      })
      migratedUnits += delta
    }
    state.mats[key] = getTotalMaterialCount(state, key)
  }
  return migratedUnits
}

/**
 * 1-Click Vault QoL: moves all non-locked, extracted `PHYSICAL_MATERIAL_KEYS` stacks
 * from Backpack (`gridItems`) into Home Vault (`storageItems`) and auto-merges partial stacks.
 */
export function depositAllMaterialsToVault(
  state: Pick<GameState, 'mats' | 'gridItems' | 'storageItems' | 'storageLevel'>,
): { movedItems: number; skippedFull: number } {
  const tier = getStorageTier(state.storageLevel)
  let movedItems = 0
  let skippedFull = 0

  for (let i = state.gridItems.length - 1; i >= 0; i--) {
    const it = state.gridItems[i]
    if (!it.matKey || !isPhysicalMaterialKey(it.matKey)) continue
    if (it.locked || it.unextractedZone5) continue
    const copy: ItemInstance = { ...it }
    const res = addItemToGrid(state.storageItems, copy, tier.cols, tier.rows)
    if (res.ok) {
      state.gridItems.splice(i, 1)
      movedItems += 1
    } else {
      skippedFull += 1
    }
  }

  syncPhysicalMatsMirror(state)
  return { movedItems, skippedFull }
}
