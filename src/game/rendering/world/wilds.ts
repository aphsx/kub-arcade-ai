import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { PropAssetKey } from '@/game/assets/assetManifest'
import { WHISPERING_TEMPLE } from '@/game/world/ruins/whisperingRuinsBlueprint'
import { huntLaneDist } from '@/game/data/huntGrounds'
import { WILD_PACKS } from '@/game/data/wildPacks.generated'
import {
  CLEARINGS,
  getRoadDistance,
  getZoneAt,
  warpedClearingDist,
  WAYSTONES,
  WORLD_HALF,
  ZONES,
} from '@/game/data/zones'
import type { ResourceNode, RiverPoint, TreasureChest } from '@/game/types'
import {
  getOrganicBiomeWeights,
  sunhavenPolyDistance,
} from '@/game/world/BiomeField'
import { CALDERA_CENTER, getCalderaLavaDepth, getTerrainHeight } from '@/game/world/Heightmap'
import { PROP_KEEP_OUT } from '@/game/world/worldLayout'
import type { WorldBuilderContext } from './biomes'
import type { InstancedPropKey } from './PropInstancer'
import { ZONE_RECIPES, pickSpecies, scaleForHeight } from './treeSpecies'
import { smoothstep, type SeededNoise } from './noise'
import { getCoastDistance } from '@/game/world/worldMap'
import { buildWaterGeometry, riverEdgeDistance } from './river'

interface PoolInfo {
  x: number
  z: number
  r: number
}

/**
 * Shared macro-glade + dense-canopy forest density field across all 9 organic biomes.
 */
export function computeForestDensity(
  noise: SeededNoise,
  river: RiverPoint[],
  x: number,
  z: number,
  pools: PoolInfo[] = [],
  precomputed?: { roadDist?: number; riverEdge?: number; zoneId?: number },
): number {
  const macro = noise.fbm(x * 0.018, z * 0.018)
  const detail = (noise.vnoise(x * 0.13 + 31, z * 0.13 + 31) - 0.5) * 0.24
  const edgeBoost = (1 - smoothstep(8, 46, getCoastDistance(x, z))) * 0.28

  const rd = precomputed?.roadDist ?? getRoadDistance(x, z)
  const re = precomputed?.riverEdge ?? riverEdgeDistance(river, x, z)
  let d = macro + detail + 0.14 + edgeBoost
  d -= 0.45 * Math.exp(-rd / 3.6)
  d += 0.2 * Math.exp(-Math.max(0, re) / 6.0)
  for (const p of pools) {
    d += 0.15 * Math.exp(-Math.max(0, Math.hypot(x - p.x, z - p.z) - p.r) / 5.0)
  }

  const zoneId = precomputed?.zoneId ?? getZoneAt(x, z).id
  if (zoneId === 1) d += 0.26 // Emerald Deepwood (lush forest)
  else if (zoneId === 2) d += 0.02 // Sunlit Coast (coastal palm groves & beach scrub, never barren)
  else if (zoneId === 3) d += 0.42 // Overgrown Whispering Jungle Ruins (~80% canopy to shoreline)
  else if (zoneId === 4) d -= 0.24 // Sunscarred Badlands (arid scrub & mesas)
  else if (zoneId === 5) d += 0.06 // Ironcrag alpine pines
  else if (zoneId === 6) d += 0.12 // Frostpeak snow pines
  else if (zoneId === 7) d -= 0.22 // Ashen Caldera scorched rim
  else if (zoneId === 8) d += 0.16 // Obsidian dark pine woods

  return d
}

const ZONE_GRASS_COLORS: Record<number, number[]> = {
  0: [0x5ea844, 0x6cb84e, 0x4e943a],
  1: [0x57a63e, 0x6bbd4b, 0x468e34, 0x7bc252],
  2: [0x8eb854, 0xa4c462, 0x78a648],
  3: [0x3d8a73, 0x4ca186, 0x327562],
  4: [0xb39459, 0x9e7d47],
  5: [0x6b8268, 0x7c9178, 0x5d735c],
  6: [0xadc9d6, 0xc2dce8, 0x9ab8c7],
  7: [0x73574c, 0x61483f],
  8: [0x59447a, 0x6c5394, 0x4a3869],
}

const hslScratch = new THREE.Color()

function jitterColorHex(baseHex: number, noise: SeededNoise): number {
  hslScratch.setHex(baseHex)
  hslScratch.offsetHSL(
    noise.srange(-0.025, 0.025),
    noise.srange(-0.06, 0.06),
    noise.srange(-0.05, 0.05),
  )
  return hslScratch.getHex()
}

/**
 * Mother-Child Organic Forest & Undergrowth Generator across the 960x960 world (WORLD_HALF = 480).
 * - Per-chunk InstancedMeshes via PropInstancer + ChunkManager (60 FPS).
 * - Heavily jittered Mother Trees + 1-2 saplings + 2-4 root-hugging bushes + 1-2 rocks/logs.
 * - Sea-stack rocks along Southern Ocean Coastline & crags along Northern Mountain Ridges.
 * - Per-chunk crossed-quad grass tufts with smooth 85u -> 60u vertex-shader distance fade.
 */
export function growWilds(
  ctx: WorldBuilderContext,
  _renderer: THREE.WebGLRenderer,
  resourceNodes: ResourceNode[],
  treasureChests: TreasureChest[],
): THREE.CanvasTexture | null {
  const { noise, river, chunkManager } = ctx
  // Every solid rock scattered here also blocks movement (they used to be walk-through).
  // Radius ~ half the model footprint x scale; tiny pebbles (< 0.4) stay passable.
  const ROCK_FOOTPRINT: Record<string, number> = {
    rock_a: 1.02, rock_b: 1.06, rock_c: 1.02, rock_tall: 0.9, rock_tall2: 0.53, rock_tall3: 1.1, kn_rock_large_a: 1,
  }
  const instancer = new Proxy(ctx.instancer, {
    get(target, prop) {
      if (prop !== 'add') {
        const v = Reflect.get(target, prop, target)
        return typeof v === 'function' ? v.bind(target) : v
      }
      return (spec: Parameters<typeof ctx.instancer.add>[0]) => {
        target.add(spec)
        const fp = ROCK_FOOTPRINT[spec.key as string]
        if (fp) {
          const r = fp * (spec.scale ?? 1) * 0.5
          if (r >= 0.4) ctx.addObstacle(spec.x, spec.z, Math.min(3.6, r))
        }
      }
    },
  })
  const pools: PoolInfo[] = []

  const inHardLandmark = (x: number, z: number, pad: number): boolean => {
    if (getCoastDistance(x, z) < 3) return true
    if (sunhavenPolyDistance(x, z) < 3.5 + pad) return true
    if (riverEdgeDistance(river, x, z) < 2.0 + pad) return true
    // Wyvern arena, temple, mine shaft, pyramid, citadel, dock (see worldLayout.PROP_KEEP_OUT)
    for (const k of PROP_KEEP_OUT) {
      if (Math.hypot(x - k.x, z - k.z) < k.r + pad) return true
    }
    return false
  }

  const isClear = (x: number, z: number, pad: number): boolean =>
    !(
      inHardLandmark(x, z, pad) ||
      getRoadDistance(x, z) < 1.8 + pad ||
      CLEARINGS.some(([cx, cz, r]) => warpedClearingDist(x, z, cx, cz, r + pad) < 1.0) ||
      // wild packs stand in small glades so they are seen before they are on you
      WILD_PACKS.some((p) => Math.abs(p.x - x) < 4 + pad && Math.abs(p.z - z) < 4 + pad && Math.hypot(x - p.x, z - p.z) < 4 + pad) ||
      // and an open lane leads from each pack of a hunting ground to the next
      huntLaneDist(x, z) < 2.2 + pad ||
      WAYSTONES.some((ws) => Math.hypot(x - ws.x, z - ws.z) < 6.0 + pad) ||
      ZONES.some((zn) => Math.hypot(x - zn.spawn.x, z - zn.spawn.z) < 5.5 + pad) ||
      resourceNodes.some((n) => Math.hypot(x - n.x, z - n.z) < 2.6 + pad) ||
      treasureChests.some((c) => Math.hypot(x - c.x, z - c.z) < 2.6 + pad)
    )

  // 1) Organic Forest Water Pools (Deepwood & Jungle Ruins across full 960x960)
  const RINGS = [0, 0.25, 0.45, 0.6, 0.72, 0.82, 0.9, 0.96, 1]
  for (let gx = -360; gx < 360; gx += 28) {
    for (let gz = 10; gz < 260; gz += 28) {
      const x = gx + noise.srand() * 18
      const z = gz + noise.srand() * 18
      const zId = getZoneAt(x, z).id
      if (zId !== 1 && zId !== 3) continue
      const r = noise.srange(3.2, 5.4)
      if (noise.fbm(x * 0.04 + 300, z * 0.04 + 300) < 0.58 || noise.srand() < 0.5) continue
      if (pools.some((p) => Math.hypot(x - p.x, z - p.z) < 34) || !isClear(x, z, r + 3)) continue

      const y = getTerrainHeight(x, z)
      if (y < 0.1 || y > 2.5) continue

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

  // 2) Coastal Sea-Stack Rocks along Southern Ocean Coastline
  for (let i = 0, placed = 0; i < 600 && placed < 48; i++) {
    const sx = noise.srange(-WORLD_HALF + 20, WORLD_HALF - 20)
    const sz = noise.srange(100, WORLD_HALF - 20) // southern shores only
    const scd = getCoastDistance(sx, sz)
    if (scd > -3 || scd < -16) continue
    const sy = getTerrainHeight(sx, sz)
    if (sy > -0.15) continue
    placed++
    const rockKeys: PropAssetKey[] = ['rock_tall', 'rock_tall2', 'rock_tall3']
    instancer.add({
      key: rockKeys[Math.floor(noise.srand() * rockKeys.length)],
      x: sx,
      y: sy - 0.3,
      z: sz,
      rotY: noise.srand() * Math.PI * 2,
      rotX: noise.srange(-0.12, 0.12),
      rotZ: noise.srange(-0.12, 0.12),
      scale: noise.srange(2.6, 5.2),
      colorHex: 0x6f7f87,
      sway: false,
      canopyFade: false,
      castShadow: true,
    })
  }

  // 3) Mother-Child Organic Forest Clustering + Undergrowth + Grass Tufts (lush 960x960 12x12 chunks)
  const CELL = 6.2
  const grassTufts: Array<{ x: number; y: number; z: number; scale: number; rotY: number; colorHex: number }> = []
  const deadwood: Array<{
    x: number
    y: number
    z: number
    scale: number
    rotY: number
    lean: number
    tint: number
  }> = []
  const rockKeys: PropAssetKey[] = ['rock_a', 'rock_b', 'rock_c']
  const flowerKeys: PropAssetKey[] = ['flower_purple', 'flower_yellow']

  const getSlope = (tx: number, tz: number, h0: number): number => {
    const hx = getTerrainHeight(tx + 1.5, tz)
    const hz = getTerrainHeight(tx, tz + 1.5)
    return Math.hypot(hx - h0, hz - h0) / 1.5
  }

  const placeInstancedTree = (
    tx: number,
    tz: number,
    zoneId: number,
    sizeMult: number,
    isSapling = false,
  ) => {
    const rec = ZONE_RECIPES[zoneId] ?? ZONE_RECIPES[1]
    const ty = getTerrainHeight(tx, tz)
    if (ty < 0.08 || ty > rec.treeline) return
    // Prevent trees from clipping/sinking sideways into steep cliffs or slopes
    if (getSlope(tx, tz, ty) > rec.maxSlope) return
    // Treeline: last 40% of altitude thins out and shrinks the trees
    const alt = smoothstep(rec.treeline * 0.6, rec.treeline, ty)
    if (alt > 0 && noise.srand() < alt * 0.7) return
    const sp = pickSpecies(zoneId, noise.srand())
    const baseTint = rec.tint[Math.floor(noise.srand() * rec.tint.length)]
    // Adult height = species height * zone size * forest-depth * altitude shrink, +-12%
    const h =
      sp.h * rec.size * sizeMult * (1 - 0.35 * alt) * noise.srange(0.88, 1.12) * (isSapling ? 0.42 : 1)
    const baseScale = scaleForHeight(sp, h)

    instancer.add({
      key: sp.key,
      x: tx,
      y: ty - (isSapling ? 0.04 : 0.08),
      z: tz,
      rotY: noise.srand() * Math.PI * 2,
      rotX: noise.srange(-0.05, 0.05),
      rotZ: noise.srange(-0.05, 0.05),
      scale: baseScale,
      scaleX: baseScale * noise.srange(0.94, 1.06),
      scaleY: baseScale * noise.srange(0.96, 1.06),
      scaleZ: baseScale * noise.srange(0.94, 1.06),
      colorHex: jitterColorHex(baseTint, noise),
      sway: true,
      canopyFade: true,
      castShadow: !isSapling,
    })
    ctx.addObstacle(tx, tz, isSapling ? 0.52 : 0.88)
  }

  for (let gx = -WORLD_HALF + 8; gx < WORLD_HALF - 8; gx += CELL) {
    for (let gz = -WORLD_HALF + 8; gz < WORLD_HALF - 8; gz += CELL) {
      // Heavy jitter (±0.48 * CELL) eliminates any grid row pattern
      const x = gx + noise.srange(-0.48, 0.48) * CELL
      const z = gz + noise.srange(-0.48, 0.48) * CELL
      const coastD = getCoastDistance(x, z)
      if (coastD < -6) continue

      const y = getTerrainHeight(x, z)
      if (y < -0.15) continue

      // Single biome-weight sample per cell (shared scratch buffer)
      const bw = getOrganicBiomeWeights(x, z)
      let zoneId = 1
      if (sunhavenPolyDistance(x, z) <= 0.5) {
        zoneId = 0
      } else {
        let bestW = -1
        for (let bi = 1; bi < bw.length; bi++) {
          if (bw[bi] > bestW) {
            bestW = bw[bi]
            zoneId = bi
          }
        }
      }

      // --- Ashen Caldera exclusion rules (Spec: zero green inside volcano) ---
      const calW = bw[7]
      const arenaD = Math.hypot(x - CALDERA_CENTER.x, z - CALDERA_CENTER.z)
      const lavaD = getCalderaLavaDepth(x, z)
      // Hard exclusion: deep caldera weight, arena core, or touching lava
      const calderaBlocked =
        zoneId === 7 ||
        calW > 0.35 ||
        arenaD < 34 ||
        lavaD > 0.04 ||
        (y < 0.25 && calW > 0.18)
      // Transition belt: charred deadwood replaces ALL green foliage
      const calderaBelt = !calderaBlocked && calW > 0.2 && calW <= 0.55

      const d = computeForestDensity(noise, river, x, z, pools)
      const treeProb = smoothstep(0.34, 0.64, d)
      const roll = noise.srand()

      // Zone 3 temple clearing: keep the sunken ruins, moat and the 3 bridge
      // approaches open of canopy (SSOT radius from whisperingRuinsBlueprint).
      const templeClearing =
        zoneId === 3 &&
        Math.hypot(x - WHISPERING_TEMPLE.x, z - WHISPERING_TEMPLE.z) < 26

      // Perimeter mountain/glacier crags along North/East/NW outer boundary
      if (coastD < 14 && bw[5] + bw[6] + bw[7] + bw[8] > 0.6 && noise.srand() < 0.48) {
        instancer.add({
          key: rockKeys[Math.floor(noise.srand() * rockKeys.length)],
          x,
          y: y - 0.6,
          z,
          rotY: noise.srand() * Math.PI * 2,
          rotX: noise.srange(-0.18, 0.18),
          rotZ: noise.srange(-0.18, 0.18),
          scale: noise.srange(3.2, 5.8),
          colorHex: zoneId === 6 ? 0xc2d8e8 : zoneId === 8 ? 0x5c4f75 : 0x737d87,
          sway: false,
          canopyFade: false,
          castShadow: false,
        })
        continue
      }

      // Sunlit Coast: the beach itself stays open sand; groves start ~24u inland
      const bareBeach = zoneId === 2 && coastD < 24
      // Emerald Deepwood: sunny flower glades break up the canopy (the forest was wall-to-wall)
      const meadow = zoneId === 1 && noise.fbm(x * 0.045 + 71, z * 0.045 + 19) > 0.6

      // Layer 1: Mother Tree + Companion Saplings + Root-Hugging Bushes + Floor Rocks/Logs
      // (hard-blocked inside Ashen Caldera core / lava / transition belt)
      if (
        !bareBeach &&
        !meadow &&
        treeProb > 0.16 &&
        roll < treeProb * (ZONE_RECIPES[zoneId]?.density ?? 0.78) &&
        isClear(x, z, 0.5) &&
        !calderaBlocked &&
        !calderaBelt &&
        !templeClearing
      ) {
        placeInstancedTree(x, z, zoneId, 0.82 + 0.3 * treeProb, false)

        // 1-2 Companion Saplings around Mother Tree
        const sapCount = noise.srand() < 0.42 ? 2 : 1
        for (let s = 0; s < sapCount; s++) {
          const ang = noise.srand() * Math.PI * 2
          const dist = noise.srange(2.6, 4.4)
          const cx = x + Math.cos(ang) * dist
          const cz = z + Math.sin(ang) * dist
          if (isClear(cx, cz, 0.25) && !calderaBlocked && !calderaBelt && !templeClearing) {
            placeInstancedTree(cx, cz, zoneId, 1, true)
          }
        }

        // 2-3 Root-Hugging Bushes
        const bushCount = 2 + (noise.srand() < 0.45 ? 1 : 0)
        const bushTint =
          zoneId === 8
            ? 0x9b8bc2
            : zoneId === 7
              ? 0xb08b7a
              : zoneId === 6
                ? 0xd2e8f5
                : zoneId === 4
                  ? 0xc4a26c
                  : zoneId === 3
                    ? 0x8cc9b3
                    : 0xeaf7d8
        const bushKeys: InstancedPropKey[] =
          zoneId === 3 ? ['kn_plant_bush_large', 'kn_fern'] : ['bush', 'bush_sm']
        for (let b = 0; b < bushCount; b++) {
          const ang = noise.srand() * Math.PI * 2
          const dist = noise.srange(1.2, 3.0)
          const bx = x + Math.cos(ang) * dist
          const bz = z + Math.sin(ang) * dist
          const by = getTerrainHeight(bx, bz)
          if (by < 0.08 || getSlope(bx, bz, by) > 0.48) continue
          instancer.add({
            key: bushKeys[Math.floor(noise.srand() * bushKeys.length)],
            x: bx,
            y: by - 0.06,
            z: bz,
            rotY: noise.srand() * Math.PI * 2,
            scale: noise.srange(1.1, 2.0),
            colorHex: jitterColorHex(bushTint, noise),
            sway: true,
            canopyFade: false,
            castShadow: false,
          })
        }

        // 1 Half-buried Rock or Fallen Log Stack near base
        if (noise.srand() < 0.58) {
          const ang = noise.srand() * Math.PI * 2
          const dist = noise.srange(1.5, 3.2)
          const rx = x + Math.cos(ang) * dist
          const rz = z + Math.sin(ang) * dist
          const ry = getTerrainHeight(rx, rz)
          if (ry >= 0.05) {
            const isLog = zoneId <= 3 && noise.srand() < 0.35
            const clutterKeys: InstancedPropKey[] =
              zoneId === 3
                ? ['kn_log_stack', 'kn_stump_round', 'kn_rock_large_a']
                : ['log_stack', 'rock_a', 'rock_b']
            instancer.add({
              key:
                zoneId === 3 || isLog
                  ? clutterKeys[Math.floor(noise.srand() * clutterKeys.length)]
                  : rockKeys[Math.floor(noise.srand() * rockKeys.length)],
              x: rx,
              y: ry - (isLog ? 0.05 : 0.25),
              z: rz,
              rotY: noise.srand() * Math.PI * 2,
              scale: isLog ? noise.srange(0.9, 1.3) : noise.srange(0.7, 1.35),
              colorHex: isLog ? undefined : zoneId === 8 ? 0x8a7ea6 : 0x9aa89e,
              sway: false,
              canopyFade: false,
              castShadow: false,
            })
          }
        }
      } else if (
        // Deepwood meadows: drifts of wildflowers in the open glades (was ~4 flowers in all Zone 1)
        meadow &&
        isClear(x, z, -0.6)
      ) {
        const drift = 2 + (noise.srand() < 0.5 ? 1 : 0)
        for (let f = 0; f < drift; f++) {
          const fx = x + noise.srange(-0.45, 0.45) * CELL
          const fz = z + noise.srange(-0.45, 0.45) * CELL
          const fy = getTerrainHeight(fx, fz)
          if (fy < 0.05) continue
          instancer.add({
            key: flowerKeys[Math.floor(noise.srand() * flowerKeys.length)],
            x: fx,
            y: fy - 0.05,
            z: fz,
            rotY: noise.srand() * Math.PI * 2,
            scale: noise.srange(1.1, 1.8),
            sway: true,
            canopyFade: false,
            castShadow: false,
          })
        }
      } else if (
        // Standalone clearing-edge / road-verge shrubs & wildflowers
        ((treeProb > 0.08 && treeProb < 0.72 && noise.srand() < 0.34) ||
          (getRoadDistance(x, z) > 0.6 && getRoadDistance(x, z) < 3.4 && noise.srand() < 0.36)) &&
        isClear(x, z, -0.6) &&
        !calderaBlocked &&
        !calderaBelt &&
        !templeClearing
      ) {
        if (zoneId === 3) {
          // Zone 3 road-verge: fern & grass_large instead of open wildflowers
          instancer.add({
            key: noise.srand() < 0.6 ? 'kn_fern' : 'kn_grass_large',
            x,
            y: y - 0.06,
            z,
            rotY: noise.srand() * Math.PI * 2,
            scale: noise.srange(1.0, 1.9),
            colorHex: jitterColorHex(noise.srand() < 0.5 ? 0x8cc9b3 : 0x9ed9c4, noise),
            sway: true,
            canopyFade: false,
            castShadow: false,
          })
        } else if (zoneId <= 3 && noise.srand() < 0.32) {
          instancer.add({
            key: flowerKeys[Math.floor(noise.srand() * flowerKeys.length)],
            x,
            y: y - 0.05,
            z,
            rotY: noise.srand() * Math.PI * 2,
            scale: noise.srange(1.1, 1.7),
            sway: true,
            canopyFade: false,
            castShadow: false,
          })
        } else {
          instancer.add({
            key: noise.srand() < 0.5 ? 'bush' : 'bush_sm',
            x,
            y: y - 0.14,
            z,
            rotY: noise.srand() * Math.PI * 2,
            scale: noise.srange(1.15, 2.05),
            colorHex: zoneId === 8 ? 0x9b8bc2 : zoneId === 6 ? 0xd2e8f5 : 0xeaf7d8,
            sway: true,
            canopyFade: false,
            castShadow: false,
          })
        }
      }

      // Zone 3 Whispering Jungle — Layers 2-4 micro-clutter: fern understory,
      // fallen logs/stumps/mossy rocks and bioluminescent mushroom specks.
      if (
        zoneId === 3 &&
        !templeClearing &&
        !calderaBlocked &&
        !calderaBelt &&
        y > 0.08 &&
        getSlope(x, z, y) < 0.5 &&
        isClear(x, z, -0.6) &&
        noise.srand() < 0.42
      ) {
        const roll3 = noise.srand()
        const jitterPos = noise.srange(-0.4, 0.4) * CELL
        const cx3 = x + jitterPos
        const cz3 = z + noise.srange(-0.4, 0.4) * CELL
        const cy3 = getTerrainHeight(cx3, cz3)
        if (cy3 > 0.05) {
          if (roll3 < 0.34) {
            instancer.add({
              key: noise.srand() < 0.55 ? 'kn_fern' : 'kn_plant_bush_small',
              x: cx3,
              y: cy3 - 0.05,
              z: cz3,
              rotY: noise.srand() * Math.PI * 2,
              scale: noise.srange(0.9, 1.8),
              colorHex: jitterColorHex(0x8cc9b3, noise),
              sway: true,
              canopyFade: false,
              castShadow: false,
            })
          } else if (roll3 < 0.58) {
            instancer.add({
              key: noise.srand() < 0.5 ? 'kn_log_stack' : 'kn_stump_round',
              x: cx3,
              y: cy3 - 0.08,
              z: cz3,
              rotY: noise.srand() * Math.PI * 2,
              scale: noise.srange(0.8, 1.4),
              colorHex: 0x4a3d2c,
              sway: false,
              canopyFade: false,
              castShadow: false,
            })
          } else if (roll3 < 0.78) {
            instancer.add({
              key: noise.srand() < 0.6 ? 'kn_grass_large' : 'kn_rock_large_a',
              x: cx3,
              y: cy3 - (roll3 < 0.68 ? 0.05 : 0.2),
              z: cz3,
              rotY: noise.srand() * Math.PI * 2,
              scale: noise.srange(0.8, 1.6),
              colorHex: roll3 < 0.68 ? 0x9ed9c4 : 0x8fa399,
              sway: roll3 < 0.68,
              canopyFade: false,
              castShadow: false,
            })
          } else {
            // Layer 4: spirit-spore mushroom specks (tinted cyan / violet)
            instancer.add({
              key: 'kn_mushroom_red',
              x: cx3,
              y: cy3,
              z: cz3,
              rotY: noise.srand() * Math.PI * 2,
              scale: noise.srange(0.7, 1.5),
              colorHex: noise.srand() < 0.65 ? 0x2ee8d6 : 0x9a6bff,
              sway: false,
              canopyFade: false,
              castShadow: false,
            })
          }
        }
      }

      // Biome-specific ground formations for open/arid/highland/tundra/volcanic/obsidian zones
      // so NO biome across the 960x960 continent feels empty or bare.
      if (
        (zoneId === 2 || zoneId === 4 || zoneId === 5 || zoneId === 6 || zoneId === 7 || zoneId === 8) &&
        y > 0.05 &&
        getSlope(x, z, y) < 0.52 &&
        isClear(x, z, 0.2)
      ) {
        const biomeClutterRoll = noise.srand()
        if (zoneId === 4 && biomeClutterRoll < 0.26) {
          // Sunscarred Badlands: sandstone rock spires, boulders & desert scrub
          instancer.add({
            key: rockKeys[Math.floor(noise.srand() * rockKeys.length)],
            x,
            y: y - 0.22,
            z,
            rotY: noise.srand() * Math.PI * 2,
            scale: noise.srange(1.15, 2.5),
            colorHex: jitterColorHex(0xc4824d, noise),
            sway: false,
            canopyFade: false,
            castShadow: true,
          })
        } else if (zoneId === 2 && biomeClutterRoll < 0.22) {
          // Sunlit Coast: driftwood logs & limestone beach boulders
          const isDriftwood = noise.srand() < 0.42
          instancer.add({
            key: isDriftwood ? 'log_stack' : rockKeys[Math.floor(noise.srand() * rockKeys.length)],
            x,
            y: y - (isDriftwood ? 0.06 : 0.22),
            z,
            rotY: noise.srand() * Math.PI * 2,
            scale: isDriftwood ? noise.srange(0.95, 1.45) : noise.srange(1.0, 2.0),
            colorHex: isDriftwood ? 0xa38767 : 0xc4ba9f,
            sway: false,
            canopyFade: false,
            castShadow: false,
          })
        } else if (zoneId === 5 && biomeClutterRoll < 0.24) {
          // Ironcrag Highlands: craggy slate boulders & mining rocks
          instancer.add({
            key: rockKeys[Math.floor(noise.srand() * rockKeys.length)],
            x,
            y: y - 0.25,
            z,
            rotY: noise.srand() * Math.PI * 2,
            scale: noise.srange(1.2, 2.4),
            colorHex: jitterColorHex(0x7c8b9c, noise),
            sway: false,
            canopyFade: false,
            castShadow: true,
          })
        } else if (zoneId === 6 && biomeClutterRoll < 0.24) {
          // Frostpeak Tundra: snow-dusted glacial boulders & ice crags
          instancer.add({
            key: rockKeys[Math.floor(noise.srand() * rockKeys.length)],
            x,
            y: y - 0.22,
            z,
            rotY: noise.srand() * Math.PI * 2,
            scale: noise.srange(1.15, 2.35),
            colorHex: jitterColorHex(0xc5dfed, noise),
            sway: false,
            canopyFade: false,
            castShadow: true,
          })
        } else if (zoneId === 7 && arenaD >= 34 && lavaD < 0.04 && biomeClutterRoll < 0.26) {
          // Ashen Caldera outskirts: jagged dark volcanic basalt outcrops
          instancer.add({
            key: rockKeys[Math.floor(noise.srand() * rockKeys.length)],
            x,
            y: y - 0.22,
            z,
            rotY: noise.srand() * Math.PI * 2,
            scale: noise.srange(1.1, 2.4),
            colorHex: jitterColorHex(0x4a3f4d, noise),
            sway: false,
            canopyFade: false,
            castShadow: true,
          })
        } else if (zoneId === 8 && biomeClutterRoll < 0.22) {
          // Obsidian Frontier: dark amethyst-tinted crags
          instancer.add({
            key: rockKeys[Math.floor(noise.srand() * rockKeys.length)],
            x,
            y: y - 0.22,
            z,
            rotY: noise.srand() * Math.PI * 2,
            scale: noise.srange(1.15, 2.3),
            colorHex: jitterColorHex(0x635380, noise),
            sway: false,
            canopyFade: false,
            castShadow: true,
          })
        }
      }

      // Charred Deadwood Snags — Caldera transition belt ONLY (replaces green flora)
      if (
        calderaBelt &&
        !calderaBlocked &&
        y > 0.05 &&
        getSlope(x, z, y) < 0.55 &&
        deadwood.length < 160 &&
        noise.srand() < 0.5
      ) {
        deadwood.push({
          x,
          y: y - 0.15,
          z,
          scale: noise.srange(0.85, 1.75),
          rotY: noise.srand() * Math.PI * 2,
          lean: noise.srange(-0.14, 0.14),
          tint: [0x241f1c, 0x2e2622, 0x1c1816, 0x33291f][Math.floor(noise.srand() * 4)],
        })
      }

      // Layer 4: Per-Chunk Crossed-Quad Grass Tufts (fades smoothly 85u -> 60u in vertex shader)
      if (
        zoneId !== 0 &&
        zoneId !== 4 &&
        zoneId !== 7 &&
        !calderaBlocked &&
        !calderaBelt &&
        calW <= 0.2 &&
        arenaD > 36 &&
        lavaD <= 0.02 &&
        getRoadDistance(x, z) > 1.2 &&
        riverEdgeDistance(river, x, z) > 1.8 &&
        y > 0.08 &&
        grassTufts.length < 36000
      ) {
        const gColors = ZONE_GRASS_COLORS[zoneId] || ZONE_GRASS_COLORS[1]
        const tuftsHere = zoneId === 2 ? 1 : 2 + (treeProb > 0.2 ? 1 : 0)
        for (let k = 0; k < tuftsHere; k++) {
          const tx = x + noise.srange(-0.5, 0.5) * CELL
          const tz = z + noise.srange(-0.5, 0.5) * CELL
          const ty = getTerrainHeight(tx, tz)
          if (ty < 0.05) continue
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

  // Charred Deadwood Snags — one InstancedMesh of forked charcoal trunks with
  // faint glowing ember tips (Ashen Caldera transition belt only)
  if (deadwood.length > 0) {
    const parts: THREE.BufferGeometry[] = []
    const trunk = new THREE.CylinderGeometry(0.09, 0.27, 3.6, 5)
    trunk.translate(0, 1.8, 0)
    parts.push(trunk)
    const branchSpecs: Array<[number, number, number, number, number, number]> = [
      // [attachY, tilt, yaw, len, rBottom, rTop]
      [2.0, 0.85, 0.5, 1.6, 0.1, 0.045],
      [2.5, -0.75, 2.4, 1.4, 0.09, 0.04],
      [2.9, 1.05, 4.2, 1.2, 0.08, 0.035],
      [1.5, -0.9, 5.4, 1.1, 0.085, 0.04],
    ]
    for (const [hy, tilt, yaw, len, rb, rt] of branchSpecs) {
      const bg = new THREE.CylinderGeometry(rt, rb, len, 5)
      bg.translate(0, len / 2, 0)
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(0, hy, 0),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, yaw, 0)),
        new THREE.Vector3(1, 1, 1),
      )
      bg.applyMatrix4(m)
      parts.push(bg)
    }
    const deadGeo = mergeGeometries(parts)
    if (deadGeo) {
      const deadMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.96,
        metalness: 0,
        flatShading: true,
      })
      deadMat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = instancer.uniforms.uTime
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying float vDeadY;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDeadY = position.y;')
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            '#include <common>\nvarying float vDeadY;\nuniform float uTime;',
          )
          .replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
            float tip = smoothstep(2.6, 3.5, vDeadY);
            totalEmissiveRadiance += vec3(1.0, 0.32, 0.05) * tip * (0.4 + 0.25 * sin(uTime * 2.4 + vDeadY * 6.0));`,
          )
      }
      deadMat.customProgramCacheKey = () => 'vr_deadwood_ember_v1'

      const inst = new THREE.InstancedMesh(deadGeo, deadMat, deadwood.length)
      inst.castShadow = true
      inst.receiveShadow = true
      const dd = new THREE.Object3D()
      const dc = new THREE.Color()
      deadwood.forEach((t, i) => {
        dd.position.set(t.x, t.y, t.z)
        dd.rotation.set(t.lean, t.rotY, t.lean * 0.7)
        dd.scale.setScalar(t.scale)
        dd.updateMatrix()
        inst.setMatrixAt(i, dd.matrix)
        inst.setColorAt(i, dc.setHex(t.tint))
      })
      inst.instanceMatrix.needsUpdate = true
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true
      inst.computeBoundingSphere()
      ctx.scene.add(inst)
    }
  }

  instancer.addGrassTufts(ctx.scene, grassTufts, chunkManager)
  return null
}
