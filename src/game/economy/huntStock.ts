import { getEnemyDef } from '@/game/ai/EnemyRegistry'
import { HUNT_GROUNDS, WILD_PACKS } from '@/game/data/wildPacks.generated'
import type { FrontierEnemySpawn } from '@/game/data/zones'
import type { GameState } from '@/game/types'

/**
 * Richness of a hunting ground (docs/world/biome-placement.md 6).
 *
 * Monsters never run out, their loot does: a ground holds a stock of rich kills that refills with
 * time. While it lasts every kill pays in full; after that the ground is thin and pays now and
 * then, so the way to earn is to move on: next ground, camp, ore, boss, and back again. It keeps
 * the hourly income of cards and gold where the market needs it without ever emptying the world.
 * Camps and loners have a small stock of their own. Wall-clock and saved, so a reload never refills it.
 */
export const GROUND_STOCK = 40
export const CAMP_STOCK = 12
/** One rich kill comes back every this many seconds */
export const GROUND_REFILL_S = 72
export const CAMP_REFILL_S = 75
/** Chance that a kill on thin ground still drops loot, and its share of XP */
export const THIN_LOOT = 0.12
export const THIN_XP = 0.5

const GROUND_OF = new Map(WILD_PACKS.filter((p) => p.groundId).map((p) => [p.id, p.groundId]))
const isGround = (key: string): boolean => key.includes('_hunt_')
const sizeOf = (key: string): number => (isGround(key) ? GROUND_STOCK : CAMP_STOCK)
const refillOf = (key: string): number => (isGround(key) ? GROUND_REFILL_S : CAMP_REFILL_S)

/** What a pack's loot is taken from: its hunting ground, or the pack itself for camps and loners. */
export const stockKey = (s: FrontierEnemySpawn): string => GROUND_OF.get(s.packId) ?? s.packId

export function huntStockLeft(state: Pick<GameState, 'huntStock'>, key: string, now = Date.now()): number {
  const saved = state.huntStock?.[key]
  if (!saved) return sizeOf(key)
  return Math.min(sizeOf(key), saved.left + Math.max(0, now - saved.at) / 1000 / refillOf(key))
}

/** Takes one kill out of the stock. `rich` = it pays in full; `ranOut` = it was the last one. */
export function takeHuntStock(state: Pick<GameState, 'huntStock'>, key: string, now = Date.now()): { rich: boolean; ranOut: boolean } {
  const left = huntStockLeft(state, key, now)
  if (left < 1) return { rich: false, ranOut: false }
  state.huntStock = state.huntStock ?? {}
  state.huntStock[key] = { left: left - 1, at: now }
  return { rich: true, ranOut: left - 1 < 1 }
}

/** Minutes until a ground is full again. */
export const huntStockMinutes = (state: Pick<GameState, 'huntStock'>, key: string, now = Date.now()): number =>
  Math.ceil(((sizeOf(key) - huntStockLeft(state, key, now)) * refillOf(key)) / 60)

/** Drops entries that are full again, and anything a broken save may hold. */
export function pruneHuntStock(stock: GameState['huntStock'], now = Date.now()): GameState['huntStock'] {
  const out: NonNullable<GameState['huntStock']> = {}
  for (const [key, v] of Object.entries(stock ?? {})) {
    if (!v || !Number.isFinite(v.left) || !Number.isFinite(v.at)) continue
    // A clock set back must not freeze a ground
    const entry = { left: Math.max(0, v.left), at: Math.min(v.at, now) }
    if (huntStockLeft({ huntStock: { [key]: entry } }, key, now) < sizeOf(key)) out[key] = entry
  }
  return out
}

/** The nearest ground worth walking to, for the hint when this one runs thin. */
export function nextRichGround(state: Pick<GameState, 'huntStock'>, fromKey: string, x: number, z: number): { name: string; dist: number } | null {
  const zoneId = HUNT_GROUNDS.find((g) => g.id === fromKey)?.zoneId
  let best: { name: string; dist: number } | null = null
  for (const g of HUNT_GROUNDS) {
    if (g.id === fromKey || g.zoneId !== zoneId || huntStockLeft(state, g.id) < GROUND_STOCK / 2) continue
    const dist = Math.round(Math.hypot(g.x - x, g.z - z))
    if (!best || dist < best.dist) best = { name: getEnemyDef(g.theme).name, dist }
  }
  return best
}
