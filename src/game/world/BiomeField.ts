/**
 * Domain-warped Voronoi Biome Field & Polar-Warped Continent Boundary
 * for the organic 560x560 (WORLD_HALF = 280) Verdant Realms world.
 * Zero boxy borders, zero square corners.
 */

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

export const BIOME_SEEDS: BiomeSeed[] = [
  { id: 0, name: 'Sunhaven Citadel', x: 0, z: 82, weight: 0.55, mapRgb: [212, 182, 120] },
  { id: 1, name: 'Emerald Deepwood', x: 74, z: 68, weight: 1.08, mapRgb: [64, 148, 68] },
  { id: 2, name: "Sunlit Coast & Smuggler's Cove", x: -6, z: 196, weight: 1.05, mapRgb: [204, 184, 122] },
  { id: 3, name: 'Whispering Jungle Ruins', x: -124, z: 66, weight: 1.08, mapRgb: [42, 128, 114] },
  { id: 4, name: 'Sunscarred Badlands', x: 176, z: 112, weight: 1.02, mapRgb: [194, 126, 74] },
  { id: 5, name: 'Ironcrag Highlands', x: 108, z: -86, weight: 1.02, mapRgb: [96, 116, 134] },
  { id: 6, name: 'Frostpeak Tundra', x: 184, z: -176, weight: 1.04, mapRgb: [208, 226, 238] },
  { id: 7, name: 'Ashen Caldera', x: -8, z: -126, weight: 1.02, mapRgb: [108, 52, 46] },
  { id: 8, name: 'Obsidian Frontier', x: -152, z: -118, weight: 1.08, mapRgb: [64, 38, 102] },
]

/** Sunhaven 7-sided organic hilltop citadel parameters */
export const SUNHAVEN_CENTER = { x: 0, z: 82 } as const
export const SUNHAVEN_TILT = 0.192 // ~11 degrees off cardinal axes
export const SUNHAVEN_RADIUS = 25.5
export const SUNHAVEN_SIDES = 7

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
 * Signed radial distance from the 7-sided tilted Sunhaven Hilltop polygon.
 * Negative = inside Sunhaven safe zone; positive = outside.
 */
export function sunhavenPolyDistance(x: number, z: number): number {
  const dx = x - SUNHAVEN_CENTER.x
  const dz = z - SUNHAVEN_CENTER.z
  const r = Math.hypot(dx, dz)
  if (r < 0.0001) return -SUNHAVEN_RADIUS
  const ang = Math.atan2(dz, dx) - SUNHAVEN_TILT
  const sector = (Math.PI * 2) / SUNHAVEN_SIDES
  const local = (((ang % sector) + sector) % sector) - sector * 0.5
  const apothem = SUNHAVEN_RADIUS * Math.cos(sector * 0.5)
  const polyR = apothem / Math.max(0.5, Math.cos(local))
  return r - polyR
}

export function isInsideSunhaven(x: number, z: number, pad = 0): boolean {
  return sunhavenPolyDistance(x, z) <= pad
}

/**
 * Polar-warped natural continent boundary radius (~218..272u).
 * Eliminates square ±280 world corners.
 */
export function maxPlayableRadius(angleRad: number): number {
  const c = Math.cos(angleRad)
  const s = Math.sin(angleRad)
  const n1 = fbm2D(c * 1.6 + 11.3, s * 1.6 + 7.1, 3)
  const n2 = valueNoise2D(c * 3.8 + 4.2, s * 3.8 + 19.7)
  // Slightly wider E/W & N/S coves
  const organic = 224 + n1 * 36 + n2 * 14
  return Math.max(212, Math.min(274, organic))
}

/**
 * Returns 0..1 ocean coast factor along South & Southwest edges.
 */
export function getOceanCoastFactor(x: number, z: number): number {
  const ang = Math.atan2(z, x)
  // South & Southwest arc: roughly z > 95 (angle in [0.35, 2.78])
  const southArc =
    ang > 0.25 && ang < 2.88
      ? Math.sin(((ang - 0.25) / (2.88 - 0.25)) * Math.PI)
      : 0
  if (southArc <= 0.001) return 0
  const r = Math.hypot(x, z)
  const maxR = maxPlayableRadius(ang)
  const t = (r - (maxR - 46)) / 52
  const clamped = t < 0 ? 0 : t > 1 ? 1 : t
  return clamped * clamped * (3 - 2 * clamped) * Math.min(1, southArc * 1.35)
}

/**
 * Low-frequency FBM domain warp (±82u) so biome borders curve organically.
 */
export function warpCoords(x: number, z: number): { wx: number; wz: number } {
  const nx = fbm2D(x * 0.0048 + 13.7, z * 0.0048 + 5.2, 3) - 0.5
  const nz = fbm2D(x * 0.0048 + 41.3, z * 0.0048 + 29.8, 3) - 0.5
  return {
    wx: x + nx * 164,
    wz: z + nz * 164,
  }
}

const _weightsScratch = new Float32Array(NUM_BIOMES)
const _distsScratch = new Float32Array(NUM_BIOMES)

/**
 * Smooth normalized weights across all 9 biomes (natural 25-35u blended border belts).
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
  // Softmin temperature (~28u blend belt)
  const invTemp = 1 / 28
  let minD = Infinity
  const dists = _distsScratch
  dists[0] = 9999

  for (let i = 1; i < NUM_BIOMES; i++) {
    const s = BIOME_SEEDS[i]
    const d = Math.hypot(wx - s.x, wz - s.z) / s.weight
    dists[i] = d
    if (d < minD) minD = d
  }

  let sum = 0
  for (let i = 1; i < NUM_BIOMES; i++) {
    const w = Math.exp(-(dists[i] - minD) * invTemp)
    weights[i] = w
    sum += w
  }
  if (sum > 0) {
    for (let i = 1; i < NUM_BIOMES; i++) {
      weights[i] /= sum
    }
  }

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
