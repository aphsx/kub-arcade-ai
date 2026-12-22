import { CAMP_BAND_MUL, FRONTIER_ENEMY_SPAWNS, type CampBand, type FrontierEnemySpawn } from '@/game/data/zones'
import { WILD_PACKS } from '@/game/data/wildPacks.generated'
import type { EnemyEntity } from '@/game/types'

/**
 * Packs come back whole, never one by one (docs/world/biome-placement.md 5).
 * The clock restarts on every kill in the pack; when it runs out the missing members return
 * together, but only once the player has moved on. So a cleared spot stays clear while you stand
 * on it, and is full again by the time you have walked the loop of a hunting ground.
 * A fast farmer never outruns it: a wild pack also returns once the player has cleared the
 * packs on the far side of the loop, whatever the clock says.
 *
 * Nothing ever appears in front of the player: a pack returns out of the camera's sight, at a
 * random point of its walk, so the same spot never refills the same way twice.
 *
 * Clearing most packs of a hunting ground is one lap: the next pack to return brings an Alpha
 * (a guaranteed elite), so walking the loop beats camping one spot.
 */
export const WILD_RESPAWN_S = 25
/** Loners between the grounds are scenery, not a farm */
export const STRAY_RESPAWN_S = 90
export const CAMP_RESPAWN_S = 60
export const DEEP_CAMP_RESPAWN_S = 45
/** How far the player must be from the pack's home: wild packs return behind them as they cross the field. */
export const WILD_CLEAR_R = 28
export const CAMP_CLEAR_OF_PLAYER_R = 40
/** From here on a returning monster is too small on screen to be seen appearing */
const OUT_OF_SIGHT_R = 75
/** Share of a ground's packs that makes a lap, so nobody has to hunt for the last straggler */
const LAP_SHARE = 0.8
const CHECK_EVERY_S = 0.5

export interface PackHost {
  enemies: EnemyEntity[]
  spawnFrontier: (s: FrontierEnemySpawn, alpha: boolean, x: number, z: number) => EnemyEntity
  /** Would something standing here be on screen right now? */
  inView: (x: number, z: number) => boolean
  onLapDone: () => void
}

/** Deeper = tougher: the same monster, scaled by depth band. */
export function applyBand(e: EnemyEntity, band: CampBand | undefined): void {
  if (!band) return
  const m = CAMP_BAND_MUL[band]
  e.hp = e.maxHp = Math.round(e.maxHp * m)
  e.dmg = Math.round(e.dmg * m)
  e.xp = Math.round(e.xp * m)
  e.gold = Math.round(e.gold * m)
}

interface Waiting {
  missing: FrontierEnemySpawn[]
  since: number
  /** Other packs of the same ground cleared since; enough of them and this one returns early */
  passed: number
}

const PACK_SIZE = new Map<string, number>()
for (const s of FRONTIER_ENEMY_SPAWNS) PACK_SIZE.set(s.packId, (PACK_SIZE.get(s.packId) ?? 0) + 1)
const IN_GROUNDS = WILD_PACKS.filter((p) => p.groundId)
const GROUND_OF = new Map(IN_GROUNDS.map((p) => [p.id, p.groundId]))
const PACKS_IN_GROUND = new Map<string, number>()
for (const p of IN_GROUNDS) PACKS_IN_GROUND.set(p.groundId, (PACKS_IN_GROUND.get(p.groundId) ?? 0) + 1)

function respawnDelay(s: FrontierEnemySpawn): number {
  if (s.route) return GROUND_OF.has(s.packId) ? WILD_RESPAWN_S : STRAY_RESPAWN_S
  return s.band === 'deep' ? DEEP_CAMP_RESPAWN_S : CAMP_RESPAWN_S
}

export class PackRespawner {
  private clock = 0
  private acc = 0
  private readonly waiting = new Map<string, Waiting>()
  /** Packs cleared in the current lap, per hunting ground */
  private readonly laps = new Map<string, Set<string>>()
  private readonly alphaDue = new Set<string>()

  /** Call for every pack member that dies (bosses keep their own saved timer). */
  public onKilled(e: EnemyEntity, host: PackHost): void {
    const s = e.spawn
    if (!s) return
    const w = this.waiting.get(s.packId)
    if (w) {
      w.missing.push(s)
      w.since = this.clock
      w.passed = 0
    } else {
      this.waiting.set(s.packId, { missing: [s], since: this.clock, passed: 0 })
    }
    const ground = GROUND_OF.get(s.packId)
    if (!ground || (this.waiting.get(s.packId)?.missing.length ?? 0) < (PACK_SIZE.get(s.packId) ?? 1)) return
    for (const [id, other] of this.waiting) {
      if (id !== s.packId && GROUND_OF.get(id) === ground) other.passed++
    }
    const lap = this.laps.get(ground) ?? new Set<string>()
    this.laps.set(ground, lap.add(s.packId))
    if (lap.size < Math.ceil((PACKS_IN_GROUND.get(ground) ?? 1) * LAP_SHARE)) return
    lap.clear()
    this.alphaDue.add(ground)
    host.onLapDone()
  }

  public tick(dt: number, px: number, pz: number, host: PackHost): void {
    this.clock += dt
    this.acc += dt
    if (this.acc < CHECK_EVERY_S) return
    this.acc = 0
    for (const [id, w] of this.waiting) {
      const s0 = w.missing[0]
      const ground = GROUND_OF.get(id)
      // Fast farmers set the pace: with all but two of the others cleared, this one is ready
      const lapped = ground !== undefined && w.passed >= (PACKS_IN_GROUND.get(ground) ?? 0) - 2
      if (!lapped && this.clock - w.since < respawnDelay(s0)) continue
      const away = s0.route ? WILD_CLEAR_R : CAMP_CLEAR_OF_PLAYER_R
      const hidden = (x: number, z: number) => {
        const d = Math.hypot(x - px, z - pz)
        return d >= away && (d >= OUT_OF_SIGHT_R || !host.inView(x, z))
      }
      if (!hidden(s0.homeX, s0.homeZ)) continue
      // Wild: somewhere along its walk. Camps: back at their posts.
      const stops = s0.route?.filter(([x, z]) => hidden(x, z)) ?? []
      const at = stops.length > 0 ? stops[Math.floor(Math.random() * stops.length)] : null
      // Survivors still fighting: wait until they have gone home
      if (host.enemies.some((e) => !e.dead && e.spawn?.packId === id && e.aiState !== 'patrol')) continue
      this.waiting.delete(id)
      const alpha = ground !== undefined && this.alphaDue.delete(ground)
      w.missing.forEach((s, i) => {
        const a = Math.random() * Math.PI * 2
        const r = i === 0 ? 0 : 1.4 + Math.random()
        host.spawnFrontier(s, alpha && i === 0, at ? at[0] + Math.cos(a) * r : s.x, at ? at[1] + Math.sin(a) * r : s.z)
      })
    }
  }
}

/** The authored post of a boss, for the depth band it had on load. */
export function findBossSpawn(type: string, homeX: number, homeZ: number): FrontierEnemySpawn | undefined {
  return FRONTIER_ENEMY_SPAWNS.find((s) => s.type === type && s.homeX === homeX && s.homeZ === homeZ)
}
