import { BIOME_ROSTER } from '@/game/data/zones'
import type { EnemyEntity, EnemyType } from '@/game/types'
import { getWalkableHeight } from '@/game/world/Heightmap'
import { getDominantBiome, sunhavenPolyDistance } from '@/game/world/BiomeField'
import { getCoastDistance } from '@/game/world/worldMap'
import { ENEMY_KEEP_OUT } from '@/game/world/worldLayout'

/**
 * Frontier encounter director. The static camps (~380) are sparse, so while the player is
 * walking through ground they have NOT yet uncovered on the map, extra small packs are rolled
 * ahead of them every ~EVERY_UNITS of travel. Explored ground gets no extra packs (it falls
 * back to the normal camps), so the world calms down as the map opens. Spawned packs are
 * tracked and removed again once the player leaves them far behind.
 */
const CHECK_EVERY_S = 0.6
/** Distance walked through unexplored ground between pack rolls. */
const EVERY_UNITS = 80
const AHEAD_MIN = 34
const AHEAD_MAX = 54
const MAX_PACKS_NEAR = 4 // living director enemies within NEAR_R of the player (soft cap)
const NEAR_R = 70
const MAX_TOTAL = 18
const DESPAWN_R = 150
const CLEAR_OF_PACKS = 34

export interface EncounterHost {
  enemies: EnemyEntity[]
  isExplored: (x: number, z: number) => boolean
  spawnEnemy: (type: EnemyType, x: number, z: number, homeX: number, homeZ: number) => EnemyEntity
  removeEnemy: (e: EnemyEntity) => void
}

export class EncounterDirector {
  private acc = 0
  private walked = 0
  private lastX = Number.NaN
  private lastZ = Number.NaN
  private headX = 0
  private headZ = -1
  private readonly mine = new Set<EnemyEntity>()
  private seed = 0x9e3779b9

  private rand(): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0
    return this.seed / 4294967296
  }

  /** Call every frame with the player position. */
  public tick(dt: number, px: number, pz: number, inSafe: boolean, host: EncounterHost): void {
    if (Number.isNaN(this.lastX)) {
      this.lastX = px
      this.lastZ = pz
    }
    const mdx = px - this.lastX
    const mdz = pz - this.lastZ
    const step = Math.hypot(mdx, mdz)
    if (step > 80) {
      // teleport / respawn: don't count as walking
      this.lastX = px
      this.lastZ = pz
      return
    }
    if (step > 0.01) {
      // smoothed heading
      this.headX = this.headX * 0.9 + (mdx / step) * 0.1
      this.headZ = this.headZ * 0.9 + (mdz / step) * 0.1
      this.lastX = px
      this.lastZ = pz
      if (!inSafe && !host.isExplored(px, pz)) this.walked += step
    }

    this.acc += dt
    if (this.acc < CHECK_EVERY_S) return
    this.acc = 0

    // Housekeeping: drop dead / far-behind director enemies
    let near = 0
    for (const e of this.mine) {
      if (e.dead || !host.enemies.includes(e)) {
        this.mine.delete(e)
        continue
      }
      const d = Math.hypot(e.x - px, e.z - pz)
      if (d > DESPAWN_R && e.aiState === 'patrol') {
        host.removeEnemy(e)
        this.mine.delete(e)
      } else if (d < NEAR_R) {
        near++
      }
    }

    if (inSafe || this.walked < EVERY_UNITS) return
    if (near >= MAX_PACKS_NEAR * 3 || this.mine.size >= MAX_TOTAL) return
    this.walked = 0

    const hl = Math.hypot(this.headX, this.headZ) || 1
    const base = Math.atan2(this.headZ / hl, this.headX / hl)
    for (let attempt = 0; attempt < 6; attempt++) {
      const ang = base + (this.rand() * 2 - 1) * 0.95
      const dist = AHEAD_MIN + this.rand() * (AHEAD_MAX - AHEAD_MIN)
      const cx = px + Math.cos(ang) * dist
      const cz = pz + Math.sin(ang) * dist
      if (host.isExplored(cx, cz)) continue
      // Never on top of a camp or hunting ground: this only fills truly empty stretches
      if (host.enemies.some((e) => !e.dead && Math.hypot(e.homeX - cx, e.homeZ - cz) < CLEAR_OF_PACKS)) continue
      if (getCoastDistance(cx, cz) < 10) continue
      if (sunhavenPolyDistance(cx, cz) < 28) continue
      if (ENEMY_KEEP_OUT.some((k) => Math.hypot(cx - k.x, cz - k.z) < k.r)) continue
      if (getWalkableHeight(cx, cz) < 0.2) continue
      const biome = getDominantBiome(cx, cz)
      const roster = BIOME_ROSTER[biome]
      if (!roster || roster.length === 0) continue

      const pack = 2 + (this.rand() < 0.45 ? 1 : 0)
      for (let i = 0; i < pack; i++) {
        const a = (Math.PI * 2 * i) / pack + this.rand() * 0.7
        const d = 1.6 + this.rand() * 2.6
        const type = roster[Math.floor(this.rand() * roster.length)]
        const e = host.spawnEnemy(type, cx + Math.cos(a) * d, cz + Math.sin(a) * d, cx, cz)
        e.source = 'director'
        this.mine.add(e)
      }
      return
    }
  }
}
