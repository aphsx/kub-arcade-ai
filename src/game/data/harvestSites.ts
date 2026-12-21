import { getRoadDistance } from '@/game/data/zones'
import type { OreGrade, ResourceKind } from '@/game/types'
import { isGroundBlocked } from '@/game/world/groundBlock'
import { getTerrainHeight } from '@/game/world/Heightmap'
import { getCoastDistance } from '@/game/world/worldMap'

/**
 * Harvest Sites: a farmable spot is a small field of slots, not a lone node.
 * Only `active` slots hold a node at once and a respawning node moves to another free slot.
 * Design: docs/world/harvest-and-zone1-design.md. Sites cover Zone 1 only for now; other zones
 * still use hand-placed nodes.
 */
export type HarvestBand = 'starter' | 'outer' | 'mid' | 'deep'

export interface HarvestSite {
  id: string
  zoneId: number
  kind: ResourceKind
  x: number
  z: number
  /** Slots are scattered inside this radius. */
  r: number
  slots: number
  /** Nodes alive at once. */
  active: number
  band: HarvestBand
  /** Camp that watches over the site (data/zones camps), informational until camps are banded. */
  guardCampId?: string
  /** Highest grade this site can roll (e.g. Zone 4 mythril tops out at Pure). */
  maxGrade?: OreGrade
}

export const HARVEST_SITES: HarvestSite[] = [
  // Starter: right outside Sunhaven, 95% Normal / 5% Pure
  { id: 'z1_starter_iron', zoneId: 1, kind: 'iron', x: 30, z: 92, r: 6, slots: 2, active: 1, band: 'starter' },
  { id: 'z1_starter_wood', zoneId: 1, kind: 'wood', x: 86, z: 48, r: 6, slots: 2, active: 1, band: 'starter' },
  { id: 'z1_starter_herb', zoneId: 1, kind: 'herb', x: 92, z: 70, r: 6, slots: 3, active: 2, band: 'starter' },
  // Outer
  { id: 'z1_ruin_quarry', zoneId: 1, kind: 'iron', x: 22, z: 24, r: 12, slots: 5, active: 3, band: 'outer' },
  { id: 'z1_ruin_rune', zoneId: 1, kind: 'rune', x: 40, z: 34, r: 6, slots: 3, active: 1, band: 'outer' },
  { id: 'z1_riverbend', zoneId: 1, kind: 'iron', x: 112, z: -12, r: 10, slots: 4, active: 2, band: 'outer' },
  { id: 'z1_woodcutter', zoneId: 1, kind: 'wood', x: 60, z: 62, r: 12, slots: 4, active: 3, band: 'outer' },
  { id: 'z1_south_logs', zoneId: 1, kind: 'wood', x: 117, z: 182, r: 12, slots: 4, active: 3, band: 'outer', guardCampId: 'z1_south_camp' },
  { id: 'z1_meadow', zoneId: 1, kind: 'herb', x: 104, z: 112, r: 10, slots: 5, active: 3, band: 'outer' },
  { id: 'z1_reeds', zoneId: 1, kind: 'herb', x: 66, z: -4, r: 9, slots: 5, active: 3, band: 'outer' },
  // Mid
  { id: 'z1_glade_stream', zoneId: 1, kind: 'herb', x: 220, z: 56, r: 10, slots: 6, active: 4, band: 'mid' },
  { id: 'z1_lower_stream', zoneId: 1, kind: 'herb', x: 197, z: 112, r: 9, slots: 5, active: 3, band: 'mid' },
  // Deep
  { id: 'z1_canyon_lip', zoneId: 1, kind: 'iron', x: 175, z: 205, r: 12, slots: 5, active: 3, band: 'deep', guardCampId: 'z1_warlord_fort' },
  { id: 'z1_giants_fall', zoneId: 1, kind: 'wood', x: 211, z: 27, r: 14, slots: 5, active: 3, band: 'deep', guardCampId: 'z1_wolf_den' },
  { id: 'z1_pine_coast', zoneId: 1, kind: 'wood', x: 361, z: 37, r: 14, slots: 4, active: 3, band: 'deep', guardCampId: 'z1_pine_raiders' },
  { id: 'z1_sea_herbs', zoneId: 1, kind: 'herb', x: 375, z: 70, r: 9, slots: 5, active: 3, band: 'deep', guardCampId: 'z1_pine_raiders' },

  // Zone 2: Sunlit Coast (coral reefs on the beach, drift timber)
  { id: 'z2_coral_west', zoneId: 2, kind: 'coral', x: -70, z: 318, r: 18, slots: 6, active: 4, band: 'mid' },
  { id: 'z2_coral_cove', zoneId: 2, kind: 'coral', x: -10, z: 345, r: 16, slots: 6, active: 4, band: 'outer' },
  { id: 'z2_coral_east', zoneId: 2, kind: 'coral', x: 36, z: 332, r: 14, slots: 6, active: 4, band: 'outer' },
  { id: 'z2_driftwood', zoneId: 2, kind: 'wood', x: -5, z: 274, r: 16, slots: 4, active: 3, band: 'outer' },

  // Zone 3: Whispering Jungle Ruins
  { id: 'z3_herb_east', zoneId: 3, kind: 'herb', x: -150, z: 100, r: 18, slots: 5, active: 3, band: 'mid' },
  { id: 'z3_herb_west', zoneId: 3, kind: 'herb', x: -205, z: 115, r: 18, slots: 5, active: 3, band: 'mid' },
  { id: 'z3_rune_ring', zoneId: 3, kind: 'rune', x: -175, z: 100, r: 17, slots: 6, active: 4, band: 'mid' },
  { id: 'z3_rune_north', zoneId: 3, kind: 'rune', x: -171, z: 56, r: 12, slots: 4, active: 2, band: 'deep' },

  // Zone 4: Sunscarred Badlands
  { id: 'z4_sun_north', zoneId: 4, kind: 'sunstone', x: 285, z: 160, r: 20, slots: 6, active: 4, band: 'deep' },
  { id: 'z4_sun_mid', zoneId: 4, kind: 'sunstone', x: 300, z: 228, r: 22, slots: 6, active: 4, band: 'deep' },
  { id: 'z4_sun_east', zoneId: 4, kind: 'sunstone', x: 362, z: 206, r: 10, slots: 4, active: 3, band: 'deep' },
  { id: 'z4_caravan_mythril', zoneId: 4, kind: 'mythril', x: 330, z: 190, r: 10, slots: 3, active: 2, band: 'deep', maxGrade: 'pure' },

  // Zone 5: Ironcrag Highlands
  { id: 'z5_iron_lower', zoneId: 5, kind: 'iron', x: 170, z: -100, r: 18, slots: 6, active: 4, band: 'deep' },
  { id: 'z5_iron_upper', zoneId: 5, kind: 'iron', x: 205, z: -155, r: 16, slots: 6, active: 4, band: 'deep' },
  { id: 'z5_mythril_mine', zoneId: 5, kind: 'mythril', x: 232, z: -165, r: 20, slots: 5, active: 3, band: 'deep' },
  { id: 'z5_mythril_ledge', zoneId: 5, kind: 'mythril', x: 252, z: -132, r: 12, slots: 4, active: 2, band: 'deep' },

  // Zone 6: Frostpeak Tundra
  { id: 'z6_frost_west', zoneId: 6, kind: 'frostcrystal', x: 270, z: -255, r: 20, slots: 6, active: 4, band: 'deep' },
  { id: 'z6_frost_mid', zoneId: 6, kind: 'frostcrystal', x: 320, z: -310, r: 22, slots: 6, active: 4, band: 'deep' },
  { id: 'z6_frost_east', zoneId: 6, kind: 'frostcrystal', x: 365, z: -296, r: 10, slots: 4, active: 3, band: 'deep' },

  // Zone 7: Ashen Caldera
  { id: 'z7_sun_south', zoneId: 7, kind: 'sunstone', x: 0, z: -125, r: 26, slots: 6, active: 4, band: 'deep' },
  { id: 'z7_sun_north', zoneId: 7, kind: 'sunstone', x: 0, z: -215, r: 26, slots: 5, active: 3, band: 'deep' },
  { id: 'z7_mythril_mid', zoneId: 7, kind: 'mythril', x: 15, z: -175, r: 28, slots: 5, active: 3, band: 'deep' },
  { id: 'z7_mythril_north', zoneId: 7, kind: 'mythril', x: -5, z: -235, r: 28, slots: 4, active: 2, band: 'deep' },
  { id: 'z7_iron', zoneId: 7, kind: 'iron', x: 0, z: -135, r: 30, slots: 5, active: 3, band: 'deep' },

  // Zone 8: Obsidian Frontier
  { id: 'z8_astral_west', zoneId: 8, kind: 'astralOre', x: -275, z: -190, r: 22, slots: 6, active: 4, band: 'deep' },
  { id: 'z8_astral_south', zoneId: 8, kind: 'astralOre', x: -240, z: -250, r: 30, slots: 6, active: 4, band: 'deep' },
]

const SITE_BY_ID = new Map(HARVEST_SITES.map((s) => [s.id, s]))
export function getHarvestSite(id: string): HarvestSite | undefined {
  return SITE_BY_ID.get(id)
}

/** [normal, pure, pristine] base odds per band. Streak/surge bonuses are added on top (pure only for outer). */
export const BAND_GRADE_ODDS: Record<Exclude<HarvestBand, 'starter'>, { pure: number; pristine: number }> = {
  outer: { pure: 0.08, pristine: 0 },
  mid: { pure: 0.18, pristine: 0.04 },
  deep: { pure: 0.28, pristine: 0.1 },
}

export function bandMaxGrade(band: HarvestBand): OreGrade {
  return band === 'deep' || band === 'mid' ? 'pristine' : 'pure'
}

export interface HarvestSlot {
  x: number
  z: number
}

const MIN_SLOT_GAP = 2.6
const MAX_LOCAL_SLOPE = 1.1 // max height change over 1.5u (~36 deg)

function hashSeed(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

export function isHarvestGround(x: number, z: number): boolean {
  return getCoastDistance(x, z) > 3 && getTerrainHeight(x, z) > -0.1 && getRoadDistance(x, z) >= 4 && !isGroundBlocked(x, z)
}

const slotCache = new Map<string, HarvestSlot[]>()

/**
 * Deterministic slot layout for a site (same on every machine). Needs the heightmap river to be
 * set already, so call it lazily. Slots are dry, off the road and on gentle ground; fewer than
 * `site.slots` means the site could not be laid out (world:check fails on that).
 */
export function getSiteSlots(site: HarvestSite): HarvestSlot[] {
  const cached = slotCache.get(site.id)
  if (cached) return cached
  let seed = hashSeed(site.id)
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const out: HarvestSlot[] = []
  for (let attempt = 0; attempt < 240 && out.length < site.slots; attempt++) {
    const a = rand() * Math.PI * 2
    const d = Math.sqrt(rand()) * site.r
    const x = Math.round((site.x + Math.cos(a) * d) * 10) / 10
    const z = Math.round((site.z + Math.sin(a) * d) * 10) / 10
    if (!isHarvestGround(x, z)) continue
    const h0 = getTerrainHeight(x, z)
    if (Math.abs(getTerrainHeight(x + 1.5, z) - h0) > MAX_LOCAL_SLOPE || Math.abs(getTerrainHeight(x, z + 1.5) - h0) > MAX_LOCAL_SLOPE) continue
    if (out.some((s) => Math.hypot(s.x - x, s.z - z) < MIN_SLOT_GAP)) continue
    out.push({ x, z })
  }
  slotCache.set(site.id, out)
  return out
}
