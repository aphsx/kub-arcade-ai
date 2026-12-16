import type {
  ComputedStats,
  EquipmentSlotId,
  ExtractedItemStats,
  GameState,
  ItemInstance,
} from '@/game/types'

type NumericEquipKey = 'baseAtk' | 'baseDef' | 'baseHp' | 'baseCrit' | 'baseSpd'

export function sumEquipStat(state: GameState, key: NumericEquipKey): number {
  let total = 0
  const eq = state.equipment
  const slots = Object.keys(eq) as EquipmentSlotId[]
  for (const s of slots) {
    const it = eq[s]
    if (!it) continue
    const raw = it[key] || 0
    if (key === 'baseCrit') {
      total += raw > 1 ? raw / 100 : raw
    } else {
      total += raw
    }
    if (key === 'baseAtk' && s === 'weapon') total += (it.plus || 0) * 6
    if (key === 'baseDef' && s !== 'weapon') total += (it.plus || 0) * 2
  }
  return total
}

export function getPlayerMaxHp(state: GameState): number {
  return Math.round(state.baseMaxHp + (state.level - 1) * 20 + sumEquipStat(state, 'baseHp'))
}

export function getPlayerAtk(state: GameState): number {
  const wAtk = state.equipment.weapon
    ? sumEquipStat(state, 'baseAtk')
    : 10 + sumEquipStat(state, 'baseAtk')
  return Math.round(wAtk + (state.stats.str - 1) * 4 + (state.level - 1) * 2)
}

export function getPlayerDef(state: GameState): number {
  return Math.round(
    (state.baseDef || 3) + sumEquipStat(state, 'baseDef') + Math.floor((state.level - 1) * 0.5),
  )
}

export function getPlayerCrit(state: GameState): number {
  const equipCrit = sumEquipStat(state, 'baseCrit')
  const base = state.equipment.weapon ? 0 : 0.05
  return Math.min(0.8, base + equipCrit + (state.stats.luk - 1) * 0.025)
}

export function getPlayerSpeed(state: GameState): number {
  // Run baseline; walk uses a lower mult in the move loop
  const base = Math.max(
    10.5,
    12.4 + (state.stats.agi - 1) * 0.55 + sumEquipStat(state, 'baseSpd') * 0.2,
  )
  return state.restBuffTime > 0 ? base * 1.1 : base
}

export function computePlayerStats(state: GameState): ComputedStats {
  return {
    atk: getPlayerAtk(state),
    def: getPlayerDef(state),
    maxHp: getPlayerMaxHp(state),
    crit: getPlayerCrit(state),
    spd: getPlayerSpeed(state),
  }
}

export function extractItemStats(item: ItemInstance | null | undefined): ExtractedItemStats {
  if (!item) {
    return { atk: 0, def: 0, maxHp: 0, crit: 0, spd: 0, multishot: 0, heal: 0 }
  }
  const plus = Number(item.plus) || 0
  const baseAtk = Number(item.baseAtk || 0)
  const atk = baseAtk + (baseAtk > 0 ? plus * 6 : 0)
  const baseDef = Number(item.baseDef || 0)
  const def = baseDef + (baseDef > 0 && baseAtk === 0 ? plus * 2 : 0)
  const maxHp = Number(item.baseHp || 0)
  const rawCrit = Number(item.baseCrit || 0)
  const critPct = rawCrit > 0 && rawCrit <= 1 ? Math.round(rawCrit * 100) : Math.round(rawCrit)
  const spd = Number(item.baseSpd || 0)
  const multishot = Number(item.multishot || 0)
  const heal = Number(item.healAmount || 0)
  return { atk, def, maxHp, crit: critPct, spd, multishot, heal }
}

export function formatItemSpecLine(it: ItemInstance | null | undefined): string {
  if (!it) return ''
  const parts: string[] = []
  if (it.baseAtk) parts.push(`ATK ${it.baseAtk + (it.plus || 0) * 6}`)
  if (it.baseDef) parts.push(`DEF ${it.baseDef + (it.plus || 0) * 2}`)
  if (it.baseHp) parts.push(`HP +${it.baseHp}`)
  if (it.baseCrit) {
    const pct = it.baseCrit > 1 ? Math.round(it.baseCrit) : Math.round(it.baseCrit * 100)
    parts.push(`CRIT +${pct}%`)
  }
  if (it.baseSpd) parts.push(`SPD +${it.baseSpd}`)
  if (it.multishot > 1) parts.push(`Multi ×${it.multishot}`)
  if (it.healAmount) parts.push(`Heal +${it.healAmount} HP`)
  if (it.w && it.h) parts.push(`Grid ${it.w}×${it.h}`)
  return parts.join(' · ') || it.desc || ''
}

export function isItemConsumable(item: ItemInstance | null | undefined): boolean {
  if (!item) return false
  return item.category === 'consumable' || item.healAmount > 0
}
