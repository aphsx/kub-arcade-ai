import * as THREE from 'three'
import { BRIDGE_L, BRIDGE_W, BRIDGES } from '@/game/data/zones'
import type { RiverPoint } from '@/game/types'
import {
  fbm2D,
  getOceanCoastFactor,
  getOrganicBiomeWeights,
  maxPlayableRadius,
  ridgedFbm2D,
  sunhavenPolyDistance,
} from '@/game/world/BiomeField'
import { LANDMARKS, RIVER_BAND } from '@/game/world/worldLayout'
import {
  TEMPLE,
  templeBridgeFrame,
  WHISPERING_TEMPLE,
} from '@/game/world/ruins/whisperingRuinsBlueprint'

let activeRiver: RiverPoint[] = []

/**
 * Registers the exact generated river spline so Heightmap carves the REAL riverbed
 * continuously beneath all 3 bridges (no fake sine-wave mismatch or dirt dams).
 */
export function setHeightmapRiver(river: RiverPoint[]): void {
  activeRiver = river
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

// =========================================================================
// Zone 7 Ashen Caldera — organic carved lava basins & fissures
// =========================================================================

export const CALDERA_CENTER = LANDMARKS.caldera
export const HOLLOW_KEEP_CENTER = LANDMARKS.hollowKeep
/** Shared magma plane height — terrain above this clips the shoreline organically. */
export const CALDERA_LAVA_Y = -0.55
const CALDERA_LAVA_BED_Y = -1.65

export interface CalderaBasin {
  x: number
  z: number
  r: number
}

/** FBM-warped magma basins flanking the Wyvern arena + northern back pool. */
export const CALDERA_LAVA_BASINS: CalderaBasin[] = [
  { x: CALDERA_CENTER.x - 29, z: CALDERA_CENTER.z + 18, r: 12.5 },
  { x: CALDERA_CENTER.x + 30, z: CALDERA_CENTER.z + 13, r: 11.5 },
  { x: CALDERA_CENTER.x + 6, z: CALDERA_CENTER.z - 26, r: 9.0 },
]

/** Curved lava fissure polyline snaking behind the altar. */
const LAVA_FISSURE: Array<[number, number]> = [
  [CALDERA_CENTER.x - 22, CALDERA_CENTER.z - 5],
  [CALDERA_CENTER.x - 9, CALDERA_CENTER.z - 16],
  [CALDERA_CENTER.x + 9, CALDERA_CENTER.z - 21],
  [CALDERA_CENTER.x + 21, CALDERA_CENTER.z - 15],
]

/**
 * Organic basin mask (0..1): FBM domain-warped radial falloff so lava edges
 * are never circular. 1 = deep molten center, 0 = dry crater floor.
 */
function basinInfluence(x: number, z: number, b: CalderaBasin): number {
  const wx = x + (fbm2D(x * 0.13 + 7.7, z * 0.13 + 3.1, 3) - 0.5) * b.r * 1.15
  const wz = z + (fbm2D(x * 0.13 + 21.9, z * 0.13 + 13.3, 3) - 0.5) * b.r * 1.15
  const d = Math.hypot(wx - b.x, wz - b.z) / b.r
  return 1 - smoothstep(0.3, 1.0, d)
}

function pointSegDist(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const abx = bx - ax
  const abz = bz - az
  const len2 = abx * abx + abz * abz || 1
  let t = ((px - ax) * abx + (pz - az) * abz) / len2
  t = clamp01(t)
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t))
}

function fissureDistance(x: number, z: number): number {
  let best = Infinity
  for (let i = 0; i < LAVA_FISSURE.length - 1; i++) {
    const [ax, az] = LAVA_FISSURE[i]
    const [bx, bz] = LAVA_FISSURE[i + 1]
    best = Math.min(best, pointSegDist(x, z, ax, az, bx, bz))
  }
  return best
}

/** Combined lava coverage mask (basins + fissure) used by carving & gameplay. */
export function getCalderaLavaDepth(x: number, z: number): number {
  let d = 0
  for (const b of CALDERA_LAVA_BASINS) {
    d = Math.max(d, basinInfluence(x, z, b))
  }
  const fd = fissureDistance(x, z)
  const fiss =
    (1 - smoothstep(1.7, 5.0, fd + (fbm2D(x * 0.2 + 4.4, z * 0.2 + 9.1, 2) - 0.5) * 3.2)) * 0.95
  return Math.max(d, fiss)
}

/**
 * Direction pushing an entity OUT of the nearest lava feature (basin center or
 * fissure midpoint). Returns null when not meaningfully inside lava.
 */
export function getCalderaLavaRepel(x: number, z: number): { x: number; z: number } | null {
  if (getCalderaLavaDepth(x, z) < 0.35) return null
  let bx = 0
  let bz = 0
  let best = Infinity
  for (const b of CALDERA_LAVA_BASINS) {
    const d = Math.hypot(x - b.x, z - b.z)
    if (d < best) {
      best = d
      bx = b.x
      bz = b.z
    }
  }
  // Fissure repel: nearest polyline vertex
  for (const [fx, fz] of LAVA_FISSURE) {
    const d = Math.hypot(x - fx, z - fz)
    if (d < best) {
      best = d
      bx = fx
      bz = fz
    }
  }
  const dx = x - bx
  const dz = z - bz
  const len = Math.hypot(dx, dz)
  if (len < 0.001) return { x: 0, z: 1 }
  return { x: dx / len, z: dz / len }
}

/**
 * 3-Tier Stepped Obsidian Wyvern Altar walkable height (world Y).
 * Hard tier steps match the visual dais; outer band ramps down to terrain.
 */
export function getAltarDaisHeight(x: number, z: number): number | null {
  const adx = x - CALDERA_CENTER.x
  const adz = z - CALDERA_CENTER.z
  const ad = Math.hypot(adx, adz)
  if (ad > 10.5) return null
  const base = 0.45
  if (ad <= 6.2) return base + 1.2
  if (ad <= 7.8) return base + 0.8
  if (ad <= 9.5) return base + 0.4
  return base + 0.4 * (1 - smoothstep(9.5, 10.5, ad))
}

function exactRiverDistance(x: number, z: number): { dist: number; hw: number } {
  if (activeRiver.length === 0 || z < RIVER_BAND.zMin || z > RIVER_BAND.zMax) {
    return { dist: 99, hw: 3.8 }
  }
  let bestD2 = Infinity
  let bestHw = 3.8
  for (let i = 0; i < activeRiver.length; i += 2) {
    const p = activeRiver[i]
    const dx = x - p.x
    const dz = z - p.z
    const d2 = dx * dx + dz * dz
    if (d2 < bestD2) {
      bestD2 = d2
      bestHw = p.hw
    }
  }
  return { dist: Math.sqrt(bestD2), hw: bestHw }
}

/**
 * Sculpted deterministic heightmap for the organic 960x960 (WORLD_HALF = 480) Verdant Realms frontier.
 * - Sunhaven 7-sided hilltop plateau: flat y = 0.
 * - 4-octave rolling FBM + Ridged Multifractal Noise in Ironcrag/Frostpeak/Caldera.
 * - Polar-warped natural continent boundary: South/SW slopes into Ocean Coastline;
 *   North/East/NW rises into impassable Mountain/Glacier/Basalt ridges (+14..+26).
 * - Wide gentle valley (±18u) carved along the Great River spline.
 */
export function getTerrainHeight(x: number, z: number, precomputedBw?: Float32Array): number {
  // 1. Sunhaven 7-sided hilltop plateau (flat y = 0 inside citadel)
  const sunDist = sunhavenPolyDistance(x, z)
  const townMask = smoothstep(0, 14, sunDist)
  if (townMask <= 0.001) return 0

  const bw = precomputedBw ?? getOrganicBiomeWeights(x, z)

  // 2. 4-octave rolling FBM base
  const roll = (fbm2D(x * 0.011 + 4.1, z * 0.011 + 8.7, 4) - 0.42) * 5.2
  // Ridged multifractal for mountainous zones (Ironcrag 5, Frostpeak 6, Caldera 7, Obsidian 8)
  const ridged = ridgedFbm2D(x * 0.014 + 21.3, z * 0.014 + 13.9, 4)

  let h =
    roll * (0.65 + bw[1] * 0.3 + bw[4] * 0.45) +
    bw[5] * (1.8 + ridged * 6.4) +
    bw[6] * (3.2 + ridged * 9.0) +
    bw[7] * (1.2 + ridged * 5.2) +
    bw[8] * (1.1 + ridged * 4.6) +
    bw[4] * (0.9 + ridged * 2.6)

  // 3. Zone 7: Ashen Caldera flat Wyvern arena (-8, -126) + crater rim
  const caldDist = Math.hypot(x - CALDERA_CENTER.x, z - CALDERA_CENTER.z)
  if (caldDist < 62) {
    const arenaFlat = smoothstep(24, 36, caldDist)
    const rim = Math.exp(-Math.pow((caldDist - 42) / 11, 2)) * 8.2
    const baseArena = 0.45
    h = baseArena * (1 - arenaFlat) + (h + rim) * arenaFlat

    // Carve organic FBM-warped magma basins & lava fissures down to y=-1.65.
    // A single shared magma plane at y=-0.55 clips these into organic shorelines.
    const lava = getCalderaLavaDepth(x, z)
    if (lava > 0.001) {
      const bed = CALDERA_LAVA_BED_Y + (fbm2D(x * 0.35 + 3.3, z * 0.35 + 8.8, 2) - 0.5) * 0.3
      h = h * (1 - lava) + bed * lava
    }
  }

  // 4. Zone 3: Whispering Jungle Ruins — sunken temple island + carved moat.
  //    Smooth U-shaped trough (no step cuts / sawtooth teeth): raised sanctum
  //    island (r<=7.5, +0.8) -> wide smoothstep banks -> moat bed (-1.2 at
  //    r~10.5) -> gentle mossy outer ruin ring (to r=24).
  const ruinDist = Math.hypot(x - WHISPERING_TEMPLE.x, z - WHISPERING_TEMPLE.z)
  if (ruinDist < TEMPLE.sculptRadius) {
    const wIsland = 1 - smoothstep(6.9, 7.9, ruinDist)
    const wMoat =
      smoothstep(7.2, 9.8, ruinDist) * (1 - smoothstep(11.6, 14.4, ruinDist))
    const wOuter = smoothstep(13.8, 16.2, ruinDist)
    const moatRipple = (fbm2D(x * 0.22 + 11.3, z * 0.22 + 5.9, 2) - 0.5) * 0.35
    const outerUndulate = 0.16 + (fbm2D(x * 0.07 + 2.2, z * 0.07 + 9.4, 3) - 0.5) * 0.5
    const target =
      TEMPLE.islandHeight * wIsland +
      (TEMPLE.moatBedY + moatRipple) * wMoat +
      outerUndulate * wOuter
    const mask = 1 - smoothstep(TEMPLE.ruinOuterRadius, TEMPLE.sculptRadius, ruinDist)
    h = h * (1 - mask) + target * mask
  }

  // 5. Zone 8: Hollow Keep flat dais
  const keepDist = Math.hypot(x - HOLLOW_KEEP_CENTER.x, z - HOLLOW_KEEP_CENTER.z)
  if (keepDist < 24) {
    const kf = smoothstep(12, 22, keepDist)
    h = h * kf + 0.8 * (1 - kf)
  }

  // 6. Polar-warped natural continent edge
  const r = Math.hypot(x, z)
  const ang = Math.atan2(z, x)
  const maxR = maxPlayableRadius(ang)
  const oceanFactor = getOceanCoastFactor(x, z)

  if (oceanFactor > 0.001) {
    // South & Southwest: gently slope below water (-0.35) into turquoise coast (-1.8)
    const coastTarget = -1.75
    h = h * (1 - oceanFactor) + coastTarget * oceanFactor
  } else {
    // North, East & Northwest: natural impassable mountain / glacier / basalt ridges (+14..+26)
    const ridgeMask = smoothstep(maxR - 26, maxR + 18, r)
    if (ridgeMask > 0.001) {
      const crag = 14 + ridged * 12
      h += ridgeMask * crag
    }
  }

  // Apply Sunhaven hilltop flattening
  h *= townMask

  // 7. Wide gentle river valley (±18u) & continuous riverbed (NEVER dammed at bridges!)
  const { dist, hw } = exactRiverDistance(x, z)
  if (dist < hw + 18) {
    const valleyFlatten = smoothstep(hw + 18, hw + 2.8, dist)
    h = h * (1 - valleyFlatten) + 0.1 * valleyFlatten

    const channel = smoothstep(hw + 2.5, Math.max(0.5, hw - 1.2), dist)
    h = h * (1 - channel) + -1.65 * channel
  }

  return h
}

/**
 * Strict bridge-deck corridor test shared by walkable height & moat collision.
 * Returns the corridor frame only when the point is genuinely on a bridge
 * deck (narrow lateral window matching the 3.6u walkable width).
 */
function templeBridgeDeckFrame(
  x: number,
  z: number,
): { radial: number } | null {
  const f = templeBridgeFrame(x, z)
  if (!f) return null
  if (Math.abs(f.lateral) > TEMPLE.bridgeDeckLat) return null
  if (f.radial < TEMPLE.bridgeInnerR - 0.4 || f.radial > TEMPLE.bridgeOuterR + 1.8) {
    return null
  }
  return { radial: f.radial }
}

/**
 * Walkable Y of the 3 flat stone bridges crossing the Whispering Jungle moat.
 * Deck top sits 0.15u above the water plane; Math.max(deck, terrain) yields
 * smooth bank ramps where the carved island/outer-bank slopes cross deck height.
 */
export function getTempleBridgeDeckHeight(x: number, z: number): number | null {
  const f = templeBridgeDeckFrame(x, z)
  if (!f) return null
  return Math.max(TEMPLE.waterY + 0.15, getTerrainHeight(x, z))
}

/**
 * 2-tier stepped stone dais walkable height on the temple island (matches the
 * visual dais built in buildWhisperingRuins). Returns null off the island.
 */
export function getTempleDaisHeight(x: number, z: number): number | null {
  const d = Math.hypot(x - WHISPERING_TEMPLE.x, z - WHISPERING_TEMPLE.z)
  if (d > 6.9) return null
  const base = TEMPLE.islandHeight
  if (d <= 4.4) return base + 0.82
  if (d <= 6.4) return base + 0.42
  return base + 0.42 * (1 - smoothstep(6.4, 6.9, d))
}

/**
 * Sunken moat water collision: entities inside the carved moat ring are pushed
 * radially out to the nearest bank UNLESS they are on one of the 3 bridges.
 * Returns the XZ push delta, or null when the point is safe to stand on.
 */
export function getTempleMoatBlock(x: number, z: number): { x: number; z: number } | null {
  const dx = x - WHISPERING_TEMPLE.x
  const dz = z - WHISPERING_TEMPLE.z
  const r = Math.hypot(dx, dz)
  if (r < TEMPLE.moatInnerRadius - 0.05 || r > TEMPLE.moatOuterRadius + 0.05) {
    return null
  }
  const bridge = templeBridgeFrame(x, z)
  if (
    bridge &&
    bridge.radial >= TEMPLE.bridgeInnerR - 0.6 &&
    bridge.radial <= TEMPLE.bridgeOuterR + 1.8 &&
    Math.abs(bridge.lateral) <= TEMPLE.bridgeDeckLat
  ) {
    // Gently keep walkers inside the stone bridge curbs while over the moat
    const railLim = TEMPLE.bridgeHalfWidth - 0.32
    if (Math.abs(bridge.lateral) > railLim) {
      const clampedLat = Math.sign(bridge.lateral) * railLim
      const ux = Math.cos(bridge.bridge.angle)
      const uz = Math.sin(bridge.bridge.angle)
      const px = -uz
      const pz = ux
      const nx = WHISPERING_TEMPLE.x + ux * bridge.radial + px * clampedLat
      const nz = WHISPERING_TEMPLE.z + uz * bridge.radial + pz * clampedLat
      return { x: nx - x, z: nz - z }
    }
    return null
  }
  if (getTerrainHeight(x, z) > TEMPLE.waterY + 0.05) return null
  const mid = (TEMPLE.moatInnerRadius + TEMPLE.moatOuterRadius) * 0.5
  // Push OUT onto the nearest dry bank (island < 7.35 or outer bank > 13.65), NEVER back into the moat!
  const targetR =
    r < mid ? TEMPLE.moatInnerRadius - 0.2 : TEMPLE.moatOuterRadius + 0.2
  const ux = dx / (r || 1)
  const uz = dz / (r || 1)
  return {
    x: WHISPERING_TEMPLE.x + ux * targetR - x,
    z: WHISPERING_TEMPLE.z + uz * targetR - z,
  }
}

/**
 * Returns walkable surface Y for player/enemies: lifts smoothly onto bridge decks
 * when crossing over the carved riverbed!
 */
export function getWalkableHeight(x: number, z: number): number {
  const halfL = BRIDGE_L * 0.5
  for (const b of BRIDGES) {
    const dx = x - b.x
    const dz = z - b.z
    const sn = Math.sin(b.rot)
    const cs = Math.cos(b.rot)
    const along = dx * sn + dz * cs
    const across = dx * cs - dz * sn
    if (Math.abs(along) < halfL + 0.4 && Math.abs(across) < BRIDGE_W / 2 + 1.2) {
      const t = Math.max(-0.5, Math.min(0.5, along / BRIDGE_L))
      return 0.24 + 0.32 * (1 - 4 * t * t)
    }
  }
  // Whispering Jungle Ruins: 3 stone bridges over the sunken moat
  const templeDeck = getTempleBridgeDeckHeight(x, z)
  if (templeDeck !== null) return templeDeck
  // Whispering Jungle Ruins: 2-tier stepped sanctum dais on the island
  const templeDais = getTempleDaisHeight(x, z)
  if (templeDais !== null) return templeDais
  // Wyvern Sanctum: stepped obsidian boss dais is walkable (stairs on 4 cardinals)
  const dais = getAltarDaisHeight(x, z)
  if (dais !== null) return dais
  return getTerrainHeight(x, z)
}

/**
 * Fast 14-step raymarch + 4-step binary refinement against getTerrainHeight(x, z).
 */
export function raymarchTerrain(ray: THREE.Ray, out: THREE.Vector3): boolean {
  if (ray.direction.y >= -0.01) {
    const t = -ray.origin.y / Math.min(-0.01, ray.direction.y)
    out.copy(ray.origin).addScaledVector(ray.direction, Math.max(0, t))
    out.y = getTerrainHeight(out.x, out.z)
    return true
  }

  const tMax = Math.min(280, (ray.origin.y + 12) / -ray.direction.y)
  const steps = 14
  let prevT = 0
  let hitT = tMax

  for (let i = 1; i <= steps; i++) {
    const t = (i / steps) * tMax
    const px = ray.origin.x + ray.direction.x * t
    const py = ray.origin.y + ray.direction.y * t
    const pz = ray.origin.z + ray.direction.z * t
    if (py <= getTerrainHeight(px, pz)) {
      hitT = t
      break
    }
    prevT = t
  }

  let lo = prevT
  let hi = hitT
  for (let i = 0; i < 4; i++) {
    const mid = (lo + hi) * 0.5
    const px = ray.origin.x + ray.direction.x * mid
    const py = ray.origin.y + ray.direction.y * mid
    const pz = ray.origin.z + ray.direction.z * mid
    if (py <= getTerrainHeight(px, pz)) hi = mid
    else lo = mid
  }

  const finalT = (lo + hi) * 0.5
  out.set(
    ray.origin.x + ray.direction.x * finalT,
    0,
    ray.origin.z + ray.direction.z * finalT,
  )
  out.y = getTerrainHeight(out.x, out.z)
  return true
}
