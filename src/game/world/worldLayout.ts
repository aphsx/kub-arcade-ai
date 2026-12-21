/**
 * World layout — single source of truth for terrain-level coordinates.
 *
 * LEAF MODULE: imports nothing, so BiomeField, Heightmap, zones, river, wilds,
 * collision and the client caches can all read from here without cycles.
 *
 * Rules:
 *  - Never type a landmark / bridge / river coordinate as a literal elsewhere.
 *  - Gameplay anchor tables (ZONES, WAYSTONES, boss lairs, shrines, clearings,
 *    roads) stay authored in `data/zones.ts`; `npm run world:check` verifies
 *    that every one of them is on walkable ground and reachable.
 *  - Bump `WORLD_GEN_VERSION` whenever terrain, biomes, river, bridges, props
 *    or landmark positions change, so cached splatmaps / atlas rebuild.
 *
 * Axes: +X east, +Z south, world spans ±WORLD_HALF (polar-warped coast inside).
 */

/** Bump on any world-generation change (invalidates IndexedDB splat/atlas caches). */
export const WORLD_GEN_VERSION = 'wg1'

export const WORLD_HALF = 480

export const SUNHAVEN_CENTER = { x: 0, z: 140 } as const

export interface BiomeSite {
  x: number
  z: number
  /** Relative influence radius multiplier. */
  weight: number
}

/** Voronoi biome seeds, indexed by zone id (0 = Sunhaven hub … 8 = Obsidian). */
export const BIOME_SITES: ReadonlyArray<BiomeSite> = [
  { x: 0, z: 140, weight: 0.55 }, // 0 Sunhaven Citadel
  { x: 128, z: 116, weight: 1.08 }, // 1 Emerald Deepwood
  { x: -10, z: 336, weight: 1.05 }, // 2 Sunlit Coast
  { x: -212, z: 112, weight: 1.08 }, // 3 Whispering Jungle Ruins
  { x: 302, z: 192, weight: 1.02 }, // 4 Sunscarred Badlands
  { x: 185, z: -148, weight: 1.02 }, // 5 Ironcrag Highlands
  { x: 316, z: -302, weight: 1.04 }, // 6 Frostpeak Tundra
  { x: -14, z: -216, weight: 1.02 }, // 7 Ashen Caldera
  { x: -260, z: -202, weight: 1.08 }, // 8 Obsidian Frontier
]

/** Sculpted set-piece centres that terrain carving and prop scatter key off. */
export const LANDMARKS = {
  caldera: { x: -14, z: -216 },
  calderaGate: { x: -14, z: -128 },
  hollowKeep: { x: -268, z: -192 },
  temple: { x: -175, z: 100 },
  ironcragMine: { x: 218, z: -162 },
  badlandsPyramid: { x: 320, z: 178 },
  frostCitadel: { x: 316, z: -302 },
  smugglerDock: { x: -10, z: 348 },
} as const

/** Circles where the forest scatter must never plant (radius in world units). */
export const PROP_KEEP_OUT: ReadonlyArray<{ id: string; x: number; z: number; r: number }> = [
  { id: 'caldera-arena', ...LANDMARKS.caldera, r: 34 },
  { id: 'temple', ...LANDMARKS.temple, r: 16 },
  { id: 'ironcrag-mine', ...LANDMARKS.ironcragMine, r: 14 },
  { id: 'badlands-pyramid', ...LANDMARKS.badlandsPyramid, r: 12 },
  { id: 'frost-citadel', ...LANDMARKS.frostCitadel, r: 15 },
  { id: 'smuggler-dock', ...LANDMARKS.smugglerDock, r: 12 },
]

/** Circles where random enemy camps must not spawn. */
export const ENEMY_KEEP_OUT: ReadonlyArray<{ id: string; x: number; z: number; r: number }> = [
  { id: 'caldera-arena', ...LANDMARKS.caldera, r: 34 },
  { id: 'temple-moat', ...LANDMARKS.temple, r: 24 },
]

/** Great River z-band excluded from random enemy camps (centre z, half width). */
export const RIVER_ENEMY_EXCLUDE = { z: -28, half: 22 } as const

export interface BridgeSite {
  id: 'west' | 'central' | 'east'
  x: number
  z: number
  rot: number
  style: 'stone' | 'wood'
}

/** Order matters: index 0 is the West Cursed Bridge (gets the cursed gate). */
export const BRIDGE_SITES: ReadonlyArray<BridgeSite> = [
  { id: 'west', x: -202, z: -28, rot: 0.14, style: 'stone' }, // → Zone 8 Obsidian
  { id: 'central', x: -14, z: -24, rot: 0.08, style: 'stone' }, // → Zone 7 Caldera
  { id: 'east', x: 175, z: -31, rot: -0.07, style: 'wood' }, // → Zones 5-6
]

const bridgeAt = (id: BridgeSite['id']): readonly [number, number] => {
  const b = BRIDGE_SITES.find((s) => s.id === id)!
  return [b.x, b.z]
}

/**
 * Great River centre-line control points (NE headwaters → western estuary).
 * Bridge sites are spliced in by reference so the river always passes under them.
 */
export const RIVER_CONTROL: ReadonlyArray<readonly [number, number]> = [
  [495, -112], // NE Frostpeak mountain headwaters
  [392, -88],
  [294, -56],
  bridgeAt('east'),
  [88, -16], // gentle valley bend past Emerald Watermill
  bridgeAt('central'),
  [-108, -36], // broad northern arc around Whispering Jungle
  bridgeAt('west'),
  [-312, -10], // sweeping descent toward the western coast
  [-418, 22],
  [-505, 52], // western estuary draining into the sea
]

/** z-band that can contain the river (carving / edge distance). */
export const RIVER_BAND = { zMin: -130, zMax: 72 } as const
/** Slightly wider band used by walker collision so banks never pop. */
export const RIVER_COLLISION_BAND = { zMin: -135, zMax: 75 } as const
