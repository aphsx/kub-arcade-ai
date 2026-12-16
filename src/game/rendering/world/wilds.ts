import * as THREE from 'three'
import type { PropAssetKey } from '@/game/assets/assetManifest'
import { CLEARINGS, getZoneAt, ROADS, TOWN_CENTER, WORLD_HALF, ZONES } from '@/game/data/zones'
import type { ResourceNode, RiverPoint, TreasureChest } from '@/game/types'
import { getTerrainHeight } from '@/game/world/Heightmap'
import type { WorldBuilderContext } from './biomes'
import { smoothstep, type SeededNoise } from './noise'
import { buildWaterGeometry, riverEdgeDistance } from './river'

function roadDist(x: number, z: number): number {
  let best = Infinity
  for (const r of ROADS) {
    const a = x - r.x
    const b = r.z - z
    const c = Math.cos(r.rot)
    const s = Math.sin(r.rot)
    const u = Math.abs(a * c + b * s) - r.w / 2
    const v = Math.abs(b * c - a * s) - r.h / 2
    best = Math.min(best, Math.hypot(Math.max(u, 0), Math.max(v, 0)))
  }
  return best
}

interface PoolInfo {
  x: number
  z: number
  r: number
}

/**
 * Shared macro-glade + dense-canopy forest density field (~65-75% lush coverage outside roads/arenas).
 */
export function computeForestDensity(
  noise: SeededNoise,
  river: RiverPoint[],
  x: number,
  z: number,
  pools: PoolInfo[] = [],
): number {
  const macro = noise.fbm(x * 0.022, z * 0.022)
  const detail = (noise.vnoise(x * 0.14 + 31, z * 0.14 + 31) - 0.5) * 0.22
  const edgeBoost = smoothstep(WORLD_HALF - 42, WORLD_HALF - 5, Math.max(Math.abs(x), Math.abs(z))) * 0.35

  let d = macro + detail + 0.14 + edgeBoost
  d -= 0.42 * Math.exp(-roadDist(x, z) / 3.8)
  d += 0.2 * Math.exp(-Math.max(0, riverEdgeDistance(river, x, z)) / 6.0)
  for (const p of pools) {
    d += 0.15 * Math.exp(-Math.max(0, Math.hypot(x - p.x, z - p.z) - p.r) / 5.0)
  }

  const zone = getZoneAt(x, z)
  if (zone.id === 1) d += 0.12 // Emerald Meadow & Deepwood
  else if (zone.id === 2) d += 0.16 // Overgrown Whispering Ruins
  else if (zone.id === 3) d -= 0.05 // Alpine pine pockets
  else if (zone.id === 4) d -= 0.22 // Caldera scorched perimeter
  else if (zone.id === 5) d += 0.06 // Dense dark pine woods

  return d
}

const ZONE_TREE_PALETTES: Record<number, { primary: PropAssetKey[]; accent: PropAssetKey[]; tint: number[] }> = {
  0: {
    primary: ['tree_oak', 'tree_detailed', 'tree_fat', 'tree_small'],
    accent: ['tree_oak_fall', 'tree_detailed_fall'],
    tint: [0xeaf7dc, 0xd8f0c8, 0xf5e8c4],
  },
  1: {
    primary: ['tree_oak', 'tree_detailed', 'tree_fat', 'tree_small', 'tree_simple'],
    accent: ['tree_oak_fall', 'tree_detailed_fall'],
    tint: [0xe6f7d6, 0xd2edbf, 0xf7e3b5, 0xc7e6b2],
  },
  2: {
    primary: ['tree_tall', 'tree_pine_round', 'tree_plateau', 'tree_oak'],
    accent: ['tree_small'],
    tint: [0xa6dbc8, 0x8bc9b8, 0xb8e0ce],
  },
  3: {
    primary: ['tree_pine', 'tree_tall', 'tree_pine_round'],
    accent: ['tree_small'],
    tint: [0xb4d6d9, 0x9fc4cc, 0xc9dfe0],
  },
  4: {
    primary: ['tree_tall', 'tree_simple', 'tree_oak'],
    accent: ['tree_small'],
    tint: [0x59443c, 0x4a3832, 0x695046],
  },
  5: {
    primary: ['tree_pine', 'tree_tall', 'tree_plateau'],
    accent: ['tree_small'],
    tint: [0x4c4063, 0x3b3152, 0x5c4d75],
  },
}

const ZONE_GRASS_COLORS: Record<number, number[]> = {
  0: [0x5ea844, 0x6cb84e, 0x4e943a],
  1: [0x57a63e, 0x6bbd4b, 0x468e34, 0x7bc252],
  2: [0x3d8a73, 0x4ca186, 0x327562],
  3: [0x6b8268, 0x7c9178, 0x5d735c],
  4: [0x4d3a33, 0x3d2e29],
  5: [0x3c2e54, 0x4f3b6e, 0x2e2342],
}

/**
 * 4-Layer Lush Forest & Undergrowth Generator powered by PropInstancer (60 FPS).
 * Layer 1: Clustered Overstory Canopy (GLSL wind + Bayer Canopy Occlusion Fade)
 * Layer 2: Mid-Story Shrubs & Road/River Verges
 * Layer 3: Forest Floor Clutter (Moss Rocks, Glowing Mushrooms — zero collision)
 * Layer 4: 14,000+ Instanced Crossed-Quad Grass Tufts
 */
export function growWilds(
  ctx: WorldBuilderContext,
  _renderer: THREE.WebGLRenderer,
  resourceNodes: ResourceNode[],
  treasureChests: TreasureChest[],
): THREE.CanvasTexture | null {
  const { noise, river, instancer } = ctx
  const pools: PoolInfo[] = []

  const inHardLandmark = (x: number, z: number, pad: number): boolean =>
    Math.abs(x) > WORLD_HALF - 4 ||
    Math.abs(z) > WORLD_HALF - 4 ||
    (x > TOWN_CENTER.x - 26 - pad &&
      x < TOWN_CENTER.x + 26 + pad &&
      z > TOWN_CENTER.z - 26 - pad &&
      z < TOWN_CENTER.z + 26 + pad) ||
    riverEdgeDistance(river, x, z) < 1.8 + pad ||
    Math.hypot(x + 6, z + 108) < 25 + pad || // Wyvern Arena
    Math.hypot(x + 98, z - 56) < 12 + pad || // Sunken Temple inner dais
    Math.hypot(x - 116, z + 112) < 13 + pad // Mine Shaft apron

  const isClear = (x: number, z: number, pad: number): boolean =>
    !(
      inHardLandmark(x, z, pad) ||
      roadDist(x, z) < 1.8 + pad ||
      CLEARINGS.some(([cx, cz, r]) => Math.hypot(x - cx, z - cz) < r + pad) ||
      ZONES.some((zn) => Math.hypot(x - zn.spawn.x, z - zn.spawn.z) < 5.5 + pad) ||
      resourceNodes.some((n) => Math.hypot(x - n.x, z - n.z) < 2.6 + pad) ||
      treasureChests.some((c) => Math.hypot(x - c.x, z - c.z) < 2.6 + pad)
    )

  // 1) Organic Forest Water Pools (Zones 1 & 2)
  const RINGS = [0, 0.25, 0.45, 0.6, 0.72, 0.82, 0.9, 0.96, 1]
  for (let gx = -WORLD_HALF + 16; gx < WORLD_HALF - 16; gx += 18) {
    for (let gz = 14; gz < WORLD_HALF - 16; gz += 18) {
      const x = gx + noise.srand() * 14
      const z = gz + noise.srand() * 14
      const r = noise.srange(3.0, 5.2)
      if (noise.fbm(x * 0.04 + 300, z * 0.04 + 300) < 0.56 || noise.srand() < 0.45) continue
      if (pools.some((p) => Math.hypot(x - p.x, z - p.z) < 28) || !isClear(x, z, r + 3)) continue

      const y = getTerrainHeight(x, z)
      if (y > 2.4) continue

      const sx = noise.srange(0.78, 1.32)
      const ax = r * sx
      const az = r / sx
      const rot = noise.srand() * Math.PI
      const pool = new THREE.Mesh(
        buildWaterGeometry(33, RINGS.length, (i, j) => {
          const a = (i / 32) * Math.PI * 2
          const f = (1 + 0.1 * Math.sin(a * 3 + rot)) * RINGS[j]
          const lx = Math.cos(a) * ax * f
          const lz = Math.sin(a) * az * f
          const wx = x + lx * Math.cos(rot) - lz * Math.sin(rot)
          const wz = z + lx * Math.sin(rot) + lz * Math.cos(rot)
          return [wx, wz, 1 - RINGS[j], wx / 6, wz / 6]
        }),
        ctx.waterMat,
      )
      pool.position.y = y + 0.08
      pool.receiveShadow = true
      ctx.scene.add(pool)
      pools.push({ x, z, r: Math.max(ax, az) })
      ctx.addObstacle(x, z, Math.min(ax, az) * 0.85)
    }
  }

  // 2) Layer 1 & Layer 2: Clustered Multi-Tier Canopy + Shrubs (Instanced!)
  const CELL = 4.2
  const grassTufts: Array<{ x: number; y: number; z: number; scale: number; rotY: number; colorHex: number }> = []
  const rockKeys: PropAssetKey[] = ['rock_a', 'rock_b', 'rock_c']

  const placeInstancedTree = (tx: number, tz: number, zoneId: number, scaleMult: number, isCompanion = false) => {
    const pal = ZONE_TREE_PALETTES[zoneId] || ZONE_TREE_PALETTES[1]
    const useAccent =
      isCompanion ||
      (zoneId <= 1 && noise.fbm(tx * 0.03 + 500, tz * 0.03 + 500) > 0.61 && noise.srand() < 0.65)
    const keys = useAccent ? pal.accent : pal.primary
    const key = keys[Math.floor(noise.srand() * keys.length)]
    const tint = pal.tint[Math.floor(noise.srand() * pal.tint.length)]
    const finalScale = (isCompanion ? 3.8 : 5.4) * scaleMult * noise.srange(0.82, 1.2)
    const ty = getTerrainHeight(tx, tz) - 0.35

    instancer.add({
      key,
      x: tx,
      y: ty,
      z: tz,
      rotY: noise.srand() * Math.PI * 2,
      scale: finalScale,
      colorHex: tint,
      sway: true,
      canopyFade: true,
      castShadow: true,
    })
    ctx.addObstacle(tx, tz, isCompanion ? 0.55 : 0.85)
  }

  for (let gx = -WORLD_HALF + 4; gx < WORLD_HALF - 4; gx += CELL) {
    for (let gz = -WORLD_HALF + 4; gz < WORLD_HALF - 4; gz += CELL) {
      const x = gx + (noise.srand() - 0.5) * CELL * 0.85
      const z = gz + (noise.srand() - 0.5) * CELL * 0.85
      const zone = getZoneAt(x, z)
      const d = computeForestDensity(noise, river, x, z, pools)
      const treeProb = smoothstep(0.36, 0.62, d)
      const roll = noise.srand()

      // Layer 1: Overstory Canopy + Companion Grove Tree
      if (treeProb > 0.22 && roll < treeProb * 0.72 && isClear(x, z, 0.4)) {
        placeInstancedTree(x, z, zone.id, 0.85 + 0.35 * treeProb, false)
        // Clustered grove companion tree 2.4..3.8u away
        if (noise.srand() < 0.52) {
          const ang = noise.srand() * Math.PI * 2
          const dist = noise.srange(2.4, 3.8)
          const cx = x + Math.cos(ang) * dist
          const cz = z + Math.sin(ang) * dist
          if (isClear(cx, cz, 0.2)) {
            placeInstancedTree(cx, cz, zone.id, 0.85, true)
          }
        }
      } else if (
        // Layer 2: Mid-Story Shrubs & Road/River Verges
        ((treeProb > 0.08 && treeProb < 0.75 && noise.srand() < 0.48) ||
          (roadDist(x, z) > 2.4 && roadDist(x, z) < 4.6 && noise.srand() < 0.38)) &&
        isClear(x, z, -0.5)
      ) {
        const by = getTerrainHeight(x, z) - 0.15
        const bushTint =
          zone.id === 5 ? 0x4e3c6b : zone.id === 4 ? 0x5e453b : zone.id === 2 ? 0x8cc9b3 : 0xeaf7d8
        instancer.add({
          key: noise.srand() < 0.5 ? 'bush' : 'bush_sm',
          x,
          y: by,
          z,
          rotY: noise.srand() * Math.PI * 2,
          scale: noise.srange(1.2, 2.2),
          colorHex: bushTint,
          sway: true,
          canopyFade: false,
          castShadow: false,
        })
      } else if (noise.srand() < 0.1 && isClear(x, z, 0.1)) {
        // Layer 3: Half-buried forest floor rocks (non-blocking clutter)
        const ry = getTerrainHeight(x, z) - 0.25
        instancer.add({
          key: rockKeys[Math.floor(noise.srand() * rockKeys.length)],
          x,
          y: ry,
          z,
          rotY: noise.srand() * Math.PI * 2,
          scale: noise.srange(0.65, 1.35),
          colorHex: zone.id === 5 ? 0x3b314d : zone.id === 4 ? 0x3d302d : 0x9aa89e,
          sway: false,
          canopyFade: false,
          castShadow: false,
        })
      }

      // Layer 4: Instanced Grass Tufts (~14,000 tufts across 320x320, absent on roads & town)
      if (
        zone.id !== 0 &&
        roadDist(x, z) > 2.6 &&
        riverEdgeDistance(river, x, z) > 1.8 &&
        grassTufts.length < 15000
      ) {
        const gColors = ZONE_GRASS_COLORS[zone.id] || ZONE_GRASS_COLORS[1]
        const tuftsHere = zone.id === 4 ? 1 : 2 + (treeProb > 0.2 ? 1 : 0)
        for (let k = 0; k < tuftsHere; k++) {
          const tx = x + (noise.srand() - 0.5) * CELL
          const tz = z + (noise.srand() - 0.5) * CELL
          if (Math.abs(tx) > WORLD_HALF - 4 || Math.abs(tz) > WORLD_HALF - 4) continue
          const ty = getTerrainHeight(tx, tz)
          if (ty < -0.25) continue
          grassTufts.push({
            x: tx,
            y: ty - 0.04,
            z: tz,
            scale: noise.srange(0.75, 1.45),
            rotY: noise.srand() * Math.PI,
            colorHex: gColors[Math.floor(noise.srand() * gColors.length)],
          })
        }
      }
    }
  }

  instancer.addGrassTufts(ctx.scene, grassTufts)
  return null
}
