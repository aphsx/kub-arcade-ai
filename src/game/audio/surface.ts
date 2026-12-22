/** What the hero is standing on, for footsteps. */
import type { Surface } from '@/game/audio/recipes/foley'
import { BRIDGE_W, getRoadDistance, getZoneAt, WALKABLE_BRIDGES } from '@/game/data/zones'
import { getTempleBridgeDeckHeight, getTempleDaisHeight } from '@/game/world/Heightmap'

/** Ground of each zone, by zone id */
const ZONE_SURFACE: readonly Surface[] = [
  'stone', // Sunhaven
  'grass', // Emerald Deepwood
  'sand', // Sunlit Coast
  'leaves', // Whispering Jungle
  'sand', // Sunscarred Badlands
  'rock', // Ironcrag
  'snow', // Frostpeak
  'ash', // Ashen Caldera
  'crystal', // Obsidian Frontier
]

export function surfaceAt(x: number, z: number): Surface {
  for (const b of WALKABLE_BRIDGES) {
    const dx = x - b.x
    const dz = z - b.z
    const sn = Math.sin(b.rot)
    const cs = Math.cos(b.rot)
    if (Math.abs(dx * sn + dz * cs) < b.len * 0.5 && Math.abs(dx * cs - dz * sn) < BRIDGE_W / 2 + 1.2) {
      return b.style === 'wood' ? 'wood' : 'stone'
    }
  }
  if (getTempleBridgeDeckHeight(x, z) !== null || getTempleDaisHeight(x, z) !== null) return 'stone'
  const zone = getZoneAt(x, z).id
  // snow and ash lie over the trails too
  if (zone !== 0 && zone !== 6 && zone !== 7 && getRoadDistance(x, z) <= 0) return 'dirt'
  return ZONE_SURFACE[zone] ?? 'grass'
}
