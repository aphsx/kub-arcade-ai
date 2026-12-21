import type { EnemyEntity, EnemyType, GameState } from '@/game/types'
import { worldToChunk } from '@/game/world/ChunkManager'

/**
 * Respawn timers (docs/world/exploration-design.md 5.2, decided 2026-12-22):
 * zone bosses come back 8 minutes after death, the Abyssal Stalker after 15 minutes.
 * Ordinary camp monsters keep their 12 s respawn. Boss timers are wall-clock deadlines stored
 * in `state.bossRespawnAt` (saved with the wallet profile), so reloading the page doesn't skip
 * them.
 */
export const CAMP_RESPAWN_MS = 12_000
export const BOSS_RESPAWN_MS = 8 * 60_000
export const APEX_RESPAWN_MS = 15 * 60_000

export function respawnDelayMs(e: Pick<EnemyEntity, 'role' | 'type'>): number {
  if (e.role !== 'boss') return CAMP_RESPAWN_MS
  return e.type === 'abyssal_stalker' ? APEX_RESPAWN_MS : BOSS_RESPAWN_MS
}

/** Stable id of one boss lair: type + rounded home position. */
export function bossRespawnKey(type: EnemyType, homeX: number, homeZ: number): string {
  return `${type}@${Math.round(homeX)},${Math.round(homeZ)}`
}

export function parseBossRespawnKey(key: string): { type: EnemyType; x: number; z: number } | null {
  const at = key.lastIndexOf('@')
  if (at <= 0) return null
  const [xs, zs] = key.slice(at + 1).split(',')
  const x = Number(xs)
  const z = Number(zs)
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null
  return { type: key.slice(0, at) as EnemyType, x, z }
}

/** True while this lair's boss is still on its respawn timer. */
export function isBossOnRespawnTimer(state: GameState, type: EnemyType, homeX: number, homeZ: number, now = Date.now()): boolean {
  const due = state.bossRespawnAt?.[bossRespawnKey(type, homeX, homeZ)]
  return typeof due === 'number' && due > now
}

export interface CampRespawnHost {
  enemies: EnemyEntity[]
  spawnEnemy: (type: EnemyType, x: number, z: number, homeX: number, homeZ: number) => EnemyEntity
}

/** The camp respawn rule as before: back near home unless that chunk already holds 10+ living monsters. */
export function respawnCampEnemy(host: CampRespawnHost, type: EnemyType, homeX: number, homeZ: number): void {
  const targetChunk = worldToChunk(homeX, homeZ)
  const sameChunkAlive = host.enemies.filter((x) => {
    if (x.dead) return false
    const c = worldToChunk(x.homeX, x.homeZ)
    return c.cx === targetChunk.cx && c.cz === targetChunk.cz
  }).length
  if (sameChunkAlive < 10) {
    host.spawnEnemy(type, homeX + (Math.random() - 0.5) * 4, homeZ + (Math.random() - 0.5) * 4, homeX, homeZ)
  }
}

// One pending timer per lair and state, so a re-applied save can't schedule a second spawn
const pendingDue = new WeakMap<GameState, Map<string, number>>()

/**
 * Schedules the boss of one lair to come back at `due` (epoch ms). The spawn only happens if the
 * lair still has that same deadline when the timer fires (a newer kill or a loaded save that
 * changed it wins).
 */
export function scheduleBossRespawn(
  state: GameState,
  type: EnemyType,
  homeX: number,
  homeZ: number,
  due: number,
  scheduleTimeout: (fn: () => void, ms: number) => void,
  host: CampRespawnHost,
): void {
  const key = bossRespawnKey(type, homeX, homeZ)
  state.bossRespawnAt = state.bossRespawnAt ?? {}
  state.bossRespawnAt[key] = due
  let pending = pendingDue.get(state)
  if (!pending) {
    pending = new Map()
    pendingDue.set(state, pending)
  }
  if (pending.get(key) === due) return
  pending.set(key, due)
  scheduleTimeout(() => {
    if (pending.get(key) === due) pending.delete(key)
    if (state.bossRespawnAt?.[key] !== due) return
    delete state.bossRespawnAt[key]
    respawnCampEnemy(host, type, homeX, homeZ)
  }, Math.max(0, due - Date.now()))
}
