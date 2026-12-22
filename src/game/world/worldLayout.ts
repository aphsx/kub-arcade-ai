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
 * Axes: +X east, +Z south, world spans ±WORLD_HALF. The coastline and the painted
 * zone borders are NOT here: they are baked from docs/world/island-map-v2-reference.webp
 * into worldMapData.ts (scripts/bake-world-map.mjs) and read through worldMap.ts.
 */

/** Bump on any world-generation change (invalidates IndexedDB splat/atlas caches). */
export const WORLD_GEN_VERSION = 'wg10'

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
  caldera: { x: -25, z: -287 }, // volcano crater (painting)
  calderaGate: { x: -14, z: -128 },
  hollowKeep: { x: -268, z: -192 },
  temple: { x: -175, z: 100 },
  ironcragMine: { x: 218, z: -162 },
  badlandsPyramid: { x: 320, z: 178 },
  frostCitadel: { x: 316, z: -302 },
  smugglerDock: { x: -10, z: 344 },
} as const

/** Abyssal Rift arena: its own flat islet in the northern sea, reached only by portal. */
export const RIFT_ISLE = { x: 0, z: -425, r: 34, y: 0.4 } as const

/** Painting px -> world (hub pinned at SUNHAVEN_CENTER); mirrors scripts/bake-world-map.mjs. */
export const fromPx = (px: number, py: number, rPx = 0): { x: number; z: number; r: number } => ({
  x: Math.round((px - 490) * 0.9375),
  z: Math.round((py - 670) * 0.9375 + 140),
  r: Math.round(rPx * 0.9375),
})

export interface Massif {
  x: number
  z: number
  /** Gaussian radius (world units). */
  r: number
  /** +1 = full mountain massif, negative = carves a valley floor. */
  k: number
}

/**
 * Mountain massifs and valley floors read off the painting's drawn peaks (px -> world).
 * Heightmap multiplies each zone's mountain amplitude by this field, so ranges sit
 * where the painting draws them and the mining / glacier valleys stay open.
 */
export const MASSIFS: ReadonlyArray<Massif> = (
  [
    // Frostpeak: ridge wall along the north coast, peaks either side of the snow valley
    [857, 60, 70, 1.0], [607, 80, 55, 0.8], [532, 92, 48, 0.7], [662, 190, 60, 0.8],
    [887, 190, 60, 0.85], [760, 105, 60, 0.7], [930, 120, 40, 0.8], [800, 195, 65, -0.55],
    // Ashen Caldera: ranges flanking the volcano, spine to the north
    [350, 200, 60, 0.8], [362, 305, 55, 0.7], [520, 118, 60, 0.8], [565, 235, 50, 0.6],
    [440, 120, 55, 0.6], [440, 430, 40, -0.4],
    // Ironcrag / Mithril: ring of peaks around the mining valley
    [560, 330, 55, 0.9], [612, 425, 40, 0.6], [790, 265, 42, 0.9], [862, 342, 46, 0.8],
    [700, 250, 45, 0.8], [740, 335, 58, -0.7],
    // Obsidian Frontier: crystal spires on a raised plateau
    [150, 160, 42, 0.5], [210, 235, 32, 0.5], [150, 330, 30, 0.35], [250, 140, 38, 0.45],
  ] as ReadonlyArray<readonly [number, number, number, number]>
).map(([px, py, rPx, k]) => {
  const p = fromPx(px, py, rPx)
  return { x: p.x, z: p.z, r: p.r, k }
})

export interface MountainPass {
  id: string
  /** Low end (x, z, ground height) and high end of the ramp centre line. */
  ax: number
  az: number
  ah: number
  bx: number
  bz: number
  bh: number
}

/** Half width of the flat floor of a pass, and the feather back to natural ground. */
export const PASS_HALF_WIDTH = 5
export const PASS_FEATHER = 7

/**
 * Walkable ramps cut through cliff lines. Cliffs are fences in both directions
 * (see groundBlock.ts), so every basin a player should enter needs at least one pass.
 * Heights are the natural ground at each end; `npm run world:check` fails if one stops connecting.
 */
export const MOUNTAIN_PASSES: ReadonlyArray<MountainPass> = [
  { id: 'caldera-gate', ax: -25, az: -264, ah: 0.5, bx: -25, bz: -220, bh: 10.4 },
  { id: 'mesa-west-in', ax: 185, az: 223, ah: 0.1, bx: 165, bz: 215, bh: 0.1 },
  { id: 'mesa-west-out', ax: 295, az: 215, ah: 1.7, bx: 312, bz: 208, bh: 2.1 },
  { id: 'mesa-north-in', ax: 222, az: 138, ah: 0.6, bx: 209, bz: 125, bh: 0.6 },
  { id: 'mesa-north-out', ax: 282, az: 160, ah: 0.4, bx: 300, bz: 160, bh: 0.4 },
  { id: 'mesa-east-in', ax: 392, az: 158, ah: 0.9, bx: 382, bz: 134, bh: 7.5 },
  { id: 'mesa-east-out', ax: 409, az: 181, ah: 1.4, bx: 429, bz: 189, bh: 8.4 },
  { id: 'mesa-south-in', ax: 355, az: 301, ah: 0.1, bx: 337, bz: 301, bh: 0.1 },
  { id: 'mesa-south-out', ax: 404, az: 312, ah: 1.0, bx: 386, bz: 294, bh: 7.7 },
  { id: 'mesa-cove-w', ax: 307, az: 371, ah: 1.6, bx: 317, bz: 347, bh: 8.1 },
  { id: 'mesa-cove-e', ax: 346, az: 378, ah: 1.5, bx: 336, bz: 354, bh: 8.2 },
  { id: 'mesa-spur', ax: 408, az: 102, ah: 0.3, bx: 398, bz: 78, bh: 3.7 },
]

/** Circles where the forest scatter must never plant (radius in world units). */
export const PROP_KEEP_OUT: ReadonlyArray<{ id: string; x: number; z: number; r: number }> = [
  { id: 'caldera-arena', ...LANDMARKS.caldera, r: 34 },
  { id: 'temple', ...LANDMARKS.temple, r: 16 },
  { id: 'ironcrag-mine', ...LANDMARKS.ironcragMine, r: 14 },
  { id: 'badlands-pyramid', ...LANDMARKS.badlandsPyramid, r: 12 },
  { id: 'frost-citadel', ...LANDMARKS.frostCitadel, r: 15 },
  { id: 'smuggler-dock', ...LANDMARKS.smugglerDock, r: 12 },
  // keep the ramps clear of trees and boulders
  ...MOUNTAIN_PASSES.flatMap((p) =>
    [0, 0.33, 0.67, 1].map((t) => ({
      id: `pass-${p.id}`,
      x: p.ax + (p.bx - p.ax) * t,
      z: p.az + (p.bz - p.az) * t,
      r: 7,
    })),
  ),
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
  /** Bridge axis direction is (sin rot, cos rot) in (x, z). */
  rot: number
  style: 'stone' | 'wood'
  /** Deck length in world units: channel width + bank overlap. */
  len: number
  /** Ruined / impassable: drawn as a broken span, never walkable. */
  broken?: boolean
}

/**
 * Bridges over the Great River channel (positions read off the painting; `len`
 * measured against the baked coastline so each deck overlaps both banks).
 * Order matters: index 0 is the West Cursed Bridge (gets the cursed gate).
 */
export const BRIDGE_SITES: ReadonlyArray<BridgeSite> = [
  { id: 'west', x: -235, z: -31, rot: 0.24, style: 'stone', len: 46 }, // → Zone 8 Obsidian (Extraction risk)
  { id: 'central', x: -17, z: -5, rot: 0.08, style: 'stone', len: 58, broken: true }, // collapsed: shortcut opens from the north
  { id: 'east', x: 197, z: -38, rot: -0.62, style: 'wood', len: 58 }, // Tribal Guard Bridge → Zones 5-6
]

/** Great River is now carved by the painted coastline (a sea-level channel); no spline. */
export const RIVER_CONTROL: ReadonlyArray<readonly [number, number]> = []

/** z-band that can contain the river (carving / edge distance). */
export const RIVER_BAND = { zMin: -130, zMax: 72 } as const
/** Slightly wider band used by walker collision so banks never pop. */
export const RIVER_COLLISION_BAND = { zMin: -135, zMax: 75 } as const
