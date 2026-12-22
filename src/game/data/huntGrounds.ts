import { HUNT_GROUNDS, WILD_PACKS } from '@/game/data/wildPacks.generated'

export { HUNT_GROUNDS }

/** Straight lanes between the packs of each hunting ground, in walking order (closed loop). */
const LANES = HUNT_GROUNDS.map((g) => {
  const packs = WILD_PACKS.filter((p) => p.groundId === g.id)
  return { x: g.x, z: g.z, reach: g.r + 6, segs: packs.map((a, i) => [a, packs[(i + 1) % packs.length]] as const) }
})

/** Distance to the nearest hunting lane; Infinity away from every ground. Trees keep off the lanes. */
export function huntLaneDist(x: number, z: number): number {
  let best = Infinity
  for (const g of LANES) {
    if (Math.abs(x - g.x) > g.reach || Math.abs(z - g.z) > g.reach) continue
    for (const [a, b] of g.segs) {
      const dx = b.x - a.x
      const dz = b.z - a.z
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)))
      best = Math.min(best, Math.hypot(x - a.x - dx * t, z - a.z - dz * t))
    }
  }
  return best
}
