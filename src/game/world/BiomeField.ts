/**
 * Domain-warped Voronoi Biome Field & Polar-Warped Continent Boundary
 * for the organic 960x960 (WORLD_HALF = 480) Verdant Realms world.
 * Zero boxy borders, zero square corners.
 */

import { BIOME_SITES, SUNHAVEN_CENTER } from '@/game/world/worldLayout'
import { getCoastDistance, sampleZoneWeights } from '@/game/world/worldMap'

export const NUM_BIOMES = 9

export interface BiomeSeed {
  id: number
  name: string
  x: number
  z: number
  /** Relative influence radius multiplier */
  weight: number
  /** RGB tint for topographic map baking */
  mapRgb: [number, number, number]
}

/** Names + map tints per biome id; positions/weights live in `worldLayout.ts`. */
const BIOME_META: ReadonlyArray<{ name: string; mapRgb: [number, number, number] }> = [
  { name: 'Sunhaven Citadel', mapRgb: [212, 182, 120] },
  { name: 'Emerald Deepwood', mapRgb: [64, 148, 68] },
  { name: "Sunlit Coast & Smuggler's Cove", mapRgb: [204, 184, 122] },
  { name: 'Whispering Jungle Ruins', mapRgb: [42, 128, 114] },
  { name: 'Sunscarred Badlands', mapRgb: [194, 126, 74] },
  { name: 'Ironcrag Highlands', mapRgb: [96, 116, 134] },
  { name: 'Frostpeak Tundra', mapRgb: [208, 226, 238] },
  { name: 'Ashen Caldera', mapRgb: [108, 52, 46] },
  { name: 'Obsidian Frontier', mapRgb: [64, 38, 102] },
]

export const BIOME_SEEDS: BiomeSeed[] = BIOME_META.map((m, id) => ({
  id,
  name: m.name,
  x: BIOME_SITES[id].x,
  z: BIOME_SITES[id].z,
  weight: BIOME_SITES[id].weight,
  mapRgb: m.mapRgb,
}))

/** Sunhaven 7-sided organic hilltop citadel parameters (compact inner footprint) */
export { SUNHAVEN_CENTER }
export const SUNHAVEN_TILT = 0.192 // legacy alias preserved for compatibility
export const SUNHAVEN_RADIUS = 27.5
export const SUNHAVEN_SIDES = 7

/**
 * Exact 7-sided Sunhaven Fortress polygon vertices relative to SUNHAVEN_CENTER (0, 140).
 * Clockwise in XZ (+X East, +Z South):
 *   V0(-14,-24), V1(+11,-26), V2(+27,-8), V3(+24,+15),
 *   V4(+6,+27),  V5(-15,+23), V6(-27,+2)
 */
export const SUNHAVEN_POLYGON_VERTS: ReadonlyArray<{ readonly x: number; readonly z: number }> = [
  { x: -14, z: -24 }, // V0 (NW)
  { x: 11, z: -26 },  // V1 (NE)
  { x: 27, z: -8 },   // V2 (E-N)
  { x: 24, z: 15 },   // V3 (SE)
  { x: 6, z: 27 },    // V4 (S-E)
  { x: -15, z: 23 },  // V5 (S-W)
  { x: -27, z: 2 },   // V6 (W)
] as const

/**
 * 3 Citadel Gates relative to SUNHAVEN_CENTER (0, 140).
 * South edges (edgeIdx 3, 4, 5: V3->V4->V5->V6) use camera-safe low parapets.
 */
export const SUNHAVEN_GATES = [
  {
    id: 'north' as const,
    x: -1.5,
    z: -25.0,
    gap: 5.6,
    edgeIdx: 0,
    outX: -0.0797,
    outZ: -0.9968,
    isSouthLow: false,
  },
  {
    id: 'east' as const,
    x: 25.5,
    z: 3.5,
    gap: 5.2,
    edgeIdx: 2,
    outX: 0.9916,
    outZ: 0.1293,
    isSouthLow: false,
  },
  {
    id: 'south' as const,
    x: -4.5,
    z: 25.0,
    gap: 6.0,
    edgeIdx: 4,
    outX: -0.1871,
    outZ: 0.9823,
    isSouthLow: true,
  },
] as const

function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123
  return n - Math.floor(n)
}

export function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x)
  const iz = Math.floor(z)
  const fx = x - ix
  const fz = z - iz
  const ux = fx * fx * (3 - 2 * fx)
  const uz = fz * fz * (3 - 2 * fz)
  const a = hash2(ix, iz)
  const b = hash2(ix + 1, iz)
  const c = hash2(ix, iz + 1)
  const d = hash2(ix + 1, iz + 1)
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz
}

export function fbm2D(x: number, z: number, octaves = 4): number {
  let sum = 0
  let amp = 0.5
  let freq = 1
  let norm = 0
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise2D(x * freq, z * freq)
    norm += amp
    freq *= 2.03
    amp *= 0.5
  }
  return sum / norm
}

export function ridgedFbm2D(x: number, z: number, octaves = 4): number {
  let sum = 0
  let amp = 0.5
  let freq = 1
  let norm = 0
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(valueNoise2D(x * freq, z * freq) * 2 - 1)
    sum += amp * n * n
    norm += amp
    freq *= 2.07
    amp *= 0.5
  }
  return sum / norm
}

/**
 * Exact signed distance from the 7-sided convex Sunhaven Fortress polygon.
 * Negative = inside Sunhaven safe zone; positive = outside.
 */
export function sunhavenPolyDistance(x: number, z: number): number {
  const lx = x - SUNHAVEN_CENTER.x
  const lz = z - SUNHAVEN_CENTER.z
  const n = SUNHAVEN_POLYGON_VERTS.length
  let minDist2 = Infinity
  let inside = true

  for (let i = 0; i < n; i++) {
    const a = SUNHAVEN_POLYGON_VERTS[i]
    const b = SUNHAVEN_POLYGON_VERTS[(i + 1) % n]
    const ex = b.x - a.x
    const ez = b.z - a.z
    const px = lx - a.x
    const pz = lz - a.z

    // Outward normal for CW XZ polygon is (ez, -ex).
    // Positive dot product means point is outside this half-plane.
    if (px * ez - pz * ex > 0) {
      inside = false
    }

    const len2 = ex * ex + ez * ez
    let t = len2 > 0 ? (px * ex + pz * ez) / len2 : 0
    if (t < 0) t = 0
    else if (t > 1) t = 1
    const dx = px - ex * t
    const dz = pz - ez * t
    const d2 = dx * dx + dz * dz
    if (d2 < minDist2) minDist2 = d2
  }

  const dist = Math.sqrt(minDist2)
  return inside ? -dist : dist
}

export function isInsideSunhaven(x: number, z: number, pad = 0): boolean {
  return sunhavenPolyDistance(x, z) <= pad
}

/**
 * 0..1 "how close to / under the sea" factor: 0 inland (>=16u from the shore),
 * 1 once 8u out to sea. Used for wet-sand tinting and prop/camp exclusion.
 */
export function getOceanCoastFactor(x: number, z: number): number {
  const cd = getCoastDistance(x, z)
  const t = (16 - cd) / 24
  const c = t < 0 ? 0 : t > 1 ? 1 : t
  return c * c * (3 - 2 * c)
}

/** Low-amplitude FBM wobble (+-13u) so painted zone borders are not ruler-straight. */
export function warpCoords(x: number, z: number): { wx: number; wz: number } {
  const nx = fbm2D(x * 0.012 + 13.7, z * 0.012 + 5.2, 3) - 0.5
  const nz = fbm2D(x * 0.012 + 41.3, z * 0.012 + 29.8, 3) - 0.5
  return { wx: x + nx * 26, wz: z + nz * 26 }
}

const _weightsScratch = new Float32Array(NUM_BIOMES)

/**
 * Smooth normalized weights across all 9 biomes. Zones 1..8 come from the painted
 * zone grid (worldMap.ts); zone 0 is the Sunhaven hub polygon with a feathered halo.
 * Zero-allocation: reuses module scratch buffer (consume values before next call).
 */
export function getOrganicBiomeWeights(x: number, z: number): Float32Array {
  const weights = _weightsScratch
  weights.fill(0)

  // Zone 0: Sunhaven hilltop polygon takes clean precedence inside safe perimeter
  const sunDist = sunhavenPolyDistance(x, z)
  if (sunDist <= -1.5) {
    weights[0] = 1
    return weights
  }

  const { wx, wz } = warpCoords(x, z)
  sampleZoneWeights(wx, wz, weights)

  // Smooth transition halo around Sunhaven outer wall (sunDist in [-1.5, 8.5])
  if (sunDist < 8.5) {
    const t = Math.max(0, Math.min(1, (sunDist + 1.5) / 10))
    const hubW = 1 - t * t * (3 - 2 * t)
    weights[0] = hubW
    const rem = 1 - hubW
    for (let i = 1; i < NUM_BIOMES; i++) {
      weights[i] *= rem
    }
  }

  return weights
}

/**
 * Returns the dominant biome id (0..8) at world (x, z).
 */
export function getDominantBiome(x: number, z: number): number {
  if (sunhavenPolyDistance(x, z) <= 0.5) return 0
  const weights = getOrganicBiomeWeights(x, z)
  let bestId = 1
  let bestW = -1
  for (let i = 1; i < NUM_BIOMES; i++) {
    if (weights[i] > bestW) {
      bestW = weights[i]
      bestId = i
    }
  }
  return bestId
}
