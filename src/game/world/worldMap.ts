/**
 * Runtime samplers for the painting-traced island (see scripts/bake-world-map.mjs).
 *
 * LEAF-ish module: only imports the generated grids. Everything that needs the
 * coastline or the painted zone borders reads them through here.
 *
 *  - getCoastDistance(x, z): signed distance to the shore in world units,
 *    + = on land, - = in the sea / the Great River channel.
 *  - sampleZoneWeights(x, z, out): painted influence of zones 1..8 (0 = Sunhaven
 *    is handled by the hub polygon in BiomeField).
 */

import {
  COAST_B64,
  COAST_N,
  COAST_SCALE,
  ZONE_B64,
  ZONE_N,
} from '@/game/world/worldMapData'
import { WORLD_HALF } from '@/game/world/worldLayout'

function decode(b64: string): Uint8Array {
  if (typeof atob === 'function') {
    const bin = atob(b64)
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out
  }
  // Node (scripts/world-check.mjs)
  return new Uint8Array(Buffer.from(b64, 'base64'))
}

let coast: Int8Array | null = null
let zones: Uint8Array | null = null

function coastGrid(): Int8Array {
  if (!coast) {
    const u = decode(COAST_B64)
    coast = new Int8Array(u.buffer, u.byteOffset, u.byteLength)
  }
  return coast
}

function zoneGrid(): Uint8Array {
  if (!zones) zones = decode(ZONE_B64)
  return zones
}

const SPAN = WORLD_HALF * 2
/** Signed distance reported beyond the baked square (open sea). */
const OPEN_SEA = -64

/** Signed distance to the painted shoreline (world units, + = land). */
export function getCoastDistance(x: number, z: number): number {
  const fx = ((x + WORLD_HALF) / SPAN) * (COAST_N - 1)
  const fz = ((z + WORLD_HALF) / SPAN) * (COAST_N - 1)
  if (fx < 0 || fz < 0 || fx > COAST_N - 1 || fz > COAST_N - 1) return OPEN_SEA
  const g = coastGrid()
  const x0 = Math.floor(fx)
  const z0 = Math.floor(fz)
  const x1 = Math.min(COAST_N - 1, x0 + 1)
  const z1 = Math.min(COAST_N - 1, z0 + 1)
  const tx = fx - x0
  const tz = fz - z0
  const a = g[z0 * COAST_N + x0]
  const b = g[z0 * COAST_N + x1]
  const c = g[z1 * COAST_N + x0]
  const d = g[z1 * COAST_N + x1]
  return (a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz) / COAST_SCALE
}

/** True when the point is dry land at least `pad` world units inside the shore. */
export function isInsideCoast(x: number, z: number, pad = 0): boolean {
  return getCoastDistance(x, z) >= pad
}

/**
 * Painted influence of zones 1..8 at (x, z). `out[0]` is left untouched.
 * Weights sum to 1 over indices 1..8.
 */
export function sampleZoneWeights(x: number, z: number, out: Float32Array): void {
  const fx = Math.max(0, Math.min(ZONE_N - 1.001, ((x + WORLD_HALF) / SPAN) * (ZONE_N - 1)))
  const fz = Math.max(0, Math.min(ZONE_N - 1.001, ((z + WORLD_HALF) / SPAN) * (ZONE_N - 1)))
  const x0 = Math.floor(fx)
  const z0 = Math.floor(fz)
  const tx = fx - x0
  const tz = fz - z0
  const g = zoneGrid()
  const plane = ZONE_N * ZONE_N
  const i00 = z0 * ZONE_N + x0
  let sum = 0
  for (let id = 1; id < 9; id++) {
    const o = id * plane
    const a = g[o + i00]
    const b = g[o + i00 + 1]
    const c = g[o + i00 + ZONE_N]
    const d = g[o + i00 + ZONE_N + 1]
    const v = a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz
    out[id] = v
    sum += v
  }
  const inv = sum > 0 ? 1 / sum : 0
  for (let id = 1; id < 9; id++) out[id] *= inv
}
