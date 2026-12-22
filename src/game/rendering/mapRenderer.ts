import { getEnemyDef } from '@/game/ai/EnemyRegistry'
import { HUNT_GROUNDS } from '@/game/data/wildPacks.generated'
import { ATLAS_CACHE_VER, getCached, setCached } from '@/game/assets/clientCache'
import { HARVEST_SITES } from '@/game/data/harvestSites'
import { QUEST_CHAIN } from '@/game/data/quests'
import { SUNHAVEN_CITADEL, SUNHAVEN_LANDMARKS } from '@/game/world/town/sunhavenLandmarks'
import {
  BRIDGES,
  EXTRACTION_SHRINES,
  HOME_POS,
  ROAD_SPLINES,
  SHRINES_OF_POWER,
  TOWN_CENTER,
  WAYSTONES,
  WORLD_HALF,
  ZONES,
} from '@/game/data/zones'
import type {
  EnemyEntity,
  MapLayerFlags,
  MapViewTransform,
  ResourceNode,
  RiverPoint,
  WorldEventInfo,
} from '@/game/types'
import {
  BIOME_SEEDS,
  getOrganicBiomeWeights,
  NUM_BIOMES,
} from '@/game/world/BiomeField'
import type { FogOfWar } from '@/game/world/FogOfWar'
import { CALDERA_CENTER, getCalderaLavaDepth, getTerrainHeight } from '@/game/world/Heightmap'
import { TEMPLE, TEMPLE_BRIDGES, WHISPERING_TEMPLE } from '@/game/world/ruins/whisperingRuinsBlueprint'

export interface MinimapRenderData {
  river: RiverPoint[]
  resourceNodes: ResourceNode[]
  enemies: EnemyEntity[]
  questIndex: number
  activeEvent: WorldEventInfo | null
  playerX: number
  playerZ: number
  playerYaw: number
  discoveredWaystones?: Set<string>
  questTarget?: { x: number; z: number; label?: string } | null
  fogOfWar?: FogOfWar
  highlightRareNodes?: boolean
}

export interface WorldMapRenderData extends MinimapRenderData {
  /** Boss lairs on their respawn timer (drawn as a dim ring + m:ss countdown). */
  bossRespawns?: Array<{ x: number; z: number; msLeft: number }>
  /** Hunting grounds out of rich loot -> minutes until full (drawn grey). */
  thinGrounds?: Map<string, number>
  selectedZoneId: number
  hoveredZoneId: number
  layers: MapLayerFlags
  view?: MapViewTransform
}

let cachedTopoCanvas: HTMLCanvasElement | null = null

/**
 * Minimap + Atlas background = the hand-painted island map (public/maps/island-map.webp, the same
 * painting worldMapData is baked from). Painting px -> world: x = (px - 490) * K, z = (py - 670) * K + 140
 * with K = 960/1024, so the 960u world square lines up 1:1 on a 1024px canvas offset by (22, -8.7).
 * Falls back to the procedural topographic bake if the image fails to load.
 */
const PAINTED_MAP_URL = '/maps/island-map.webp'
let paintedCanvas: HTMLCanvasElement | null = null
let paintedFailed = false

function getPaintedMapCanvas(): HTMLCanvasElement | null {
  if (paintedFailed || typeof document === 'undefined') return null
  if (paintedCanvas) return paintedCanvas
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 1024
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#3f8fa0' // sea colour until the painting arrives (and beyond its bottom edge)
  ctx.fillRect(0, 0, 1024, 1024)
  paintedCanvas = canvas
  const img = new Image()
  img.onload = () => {
    ctx.fillStyle = '#3f8fa0'
    ctx.fillRect(0, 0, 1024, 1024)
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(img, 22, -8.7, 1024, 1024)
  }
  img.onerror = () => {
    paintedFailed = true
    paintedCanvas = null
  }
  img.src = PAINTED_MAP_URL
  return canvas
}

/**
 * Bakes a 1024x1024 Organic Topographic Map Canvas once on first call:
 * - Domain-warped 9-biome colors (zero rectangular zone boxes)
 * - NW hill-shading + elevation contour lines every 3.5u
 * - Winding Southern Ocean Coastline & Northern Mountain Ridges
 * - Curved CatmullRom spline roads, Great River + 3 Bridges, 7-sided Sunhaven Citadel
 */
/**
 * Hydrates the 1024x1024 Topographic Atlas canvas from IndexedDB on reload
 * so CPU heightmap/biome sampling is skipped completely.
 */
export async function warmTopographicAtlasFromCache(): Promise<boolean> {
  if (cachedTopoCanvas || typeof document === 'undefined') return Boolean(cachedTopoCanvas)
  const blob = await getCached<Blob>(ATLAS_CACHE_VER)
  if (!(blob instanceof Blob) || blob.size === 0) return false
  try {
    const bmp = await createImageBitmap(blob)
    if (cachedTopoCanvas) {
      bmp.close()
      return true
    }
    const canvas = document.createElement('canvas')
    canvas.width = bmp.width || 1024
    canvas.height = bmp.height || 1024
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      bmp.close()
      return false
    }
    ctx.drawImage(bmp, 0, 0)
    bmp.close()
    cachedTopoCanvas = canvas
    return true
  } catch {
    return false
  }
}

function getBakedTopographicCanvas(river: RiverPoint[]): HTMLCanvasElement | null {
  if (cachedTopoCanvas) return cachedTopoCanvas
  if (typeof document === 'undefined') return null

  const SIZE = 1024
  const SAMPLE = 256 // Sample height/biomes at 256x256, upscale smoothly + crisp vector overlays at 1024x1024
  const sampleCanvas = document.createElement('canvas')
  sampleCanvas.width = SAMPLE
  sampleCanvas.height = SAMPLE
  const sctx = sampleCanvas.getContext('2d')
  if (!sctx) return null

  const img = sctx.createImageData(SAMPLE, SAMPLE)
  const px = img.data
  const heights = new Float32Array(SAMPLE * SAMPLE)
  const worldSpan = WORLD_HALF * 2

  for (let y = 0; y < SAMPLE; y++) {
    const wz = (y / (SAMPLE - 1)) * worldSpan - WORLD_HALF
    for (let x = 0; x < SAMPLE; x++) {
      const wx = (x / (SAMPLE - 1)) * worldSpan - WORLD_HALF
      heights[y * SAMPLE + x] = getTerrainHeight(wx, wz)
    }
  }

  for (let y = 0; y < SAMPLE; y++) {
    const wz = (y / (SAMPLE - 1)) * worldSpan - WORLD_HALF
    for (let x = 0; x < SAMPLE; x++) {
      const wx = (x / (SAMPLE - 1)) * worldSpan - WORLD_HALF
      const idx = (y * SAMPLE + x) * 4
      const h = heights[y * SAMPLE + x]

      // Blended 9-biome base color
      const bw = getOrganicBiomeWeights(wx, wz)

      // NW hill-shading from height finite differences
      const hL = heights[y * SAMPLE + Math.max(0, x - 1)]
      const hR = heights[y * SAMPLE + Math.min(SAMPLE - 1, x + 1)]
      const hU = heights[Math.max(0, y - 1) * SAMPLE + x]
      const hD = heights[Math.min(SAMPLE - 1, y + 1) * SAMPLE + x]
      const slopeX = hR - hL
      const slopeZ = hD - hU
      const shade = Math.max(0.7, Math.min(1.25, 1.0 - (slopeX + slopeZ) * 0.14))

      // Ashen Caldera check FIRST: the carved lava basins dip below the water
      // level, but must NEVER bake as blue ocean/river pixels on the 2D map.
      const calderaW = bw[7]
      const calderaDist = Math.hypot(wx - CALDERA_CENTER.x, wz - CALDERA_CENTER.z)
      const lava = calderaDist < 72 ? getCalderaLavaDepth(wx, wz) : 0
      if (calderaW > 0.35 || lava > 0.12) {
        // Scorched basalt charcoal floor with organic magma basin mask
        const m = Math.min(1, Math.max(0, (lava - 0.12) / 0.72))
        const rim = Math.min(1, Math.max(0, (lava - 0.04) / 0.3)) * (1 - m)
        let r = 38 + (255 - 38) * m
        let g = 33 + (110 - 33) * m
        let b = 39 + (30 - 39) * m
        // Hot yellow-white core of the deepest melt
        const core = Math.min(1, Math.max(0, (lava - 0.55) / 0.4))
        r += (255 - r) * core * 0.55
        g += (222 - g) * core * 0.55
        b += (80 - b) * core * 0.55
        // Cooling basalt rim between dry floor and melt
        r = r * (1 - rim * 0.4) + 96 * rim * 0.4
        g = g * (1 - rim * 0.4) + 42 * rim * 0.4
        b = b * (1 - rim * 0.4) + 34 * rim * 0.4
        px[idx] = Math.max(0, Math.min(255, Math.round(r * shade)))
        px[idx + 1] = Math.max(0, Math.min(255, Math.round(g * shade)))
        px[idx + 2] = Math.max(0, Math.min(255, Math.round(b * shade)))
        px[idx + 3] = 255
        continue
      }

      // Ocean coastline & deep water
      if (h < -0.35) {
        const depthT = Math.min(1, (-0.35 - h) / 1.4)
        px[idx] = Math.round(52 - depthT * 32)
        px[idx + 1] = Math.round(168 - depthT * 78)
        px[idx + 2] = Math.round(218 - depthT * 52)
        px[idx + 3] = 255
        continue
      }

      let r = 0
      let g = 0
      let b = 0
      for (let bi = 0; bi < NUM_BIOMES; bi++) {
        const w = bw[bi]
        if (w <= 0.001) continue
        const rgb = BIOME_SEEDS[bi].mapRgb
        r += rgb[0] * w
        g += rgb[1] * w
        b += rgb[2] * w
      }

      // High-altitude snow/stone tint on outer ridges
      if (h > 11) {
        const ridgeT = Math.min(1, (h - 11) / 10)
        r = r * (1 - ridgeT * 0.55) + 128 * ridgeT * 0.55
        g = g * (1 - ridgeT * 0.55) + 138 * ridgeT * 0.55
        b = b * (1 - ridgeT * 0.55) + 148 * ridgeT * 0.55
      }

      // Elevation contour lines every 3.5u
      const band = Math.floor(h / 3.5)
      const isContour =
        band !== Math.floor(hR / 3.5) || band !== Math.floor(hD / 3.5)
      const contourMul = isContour ? 0.78 : 1.0

      px[idx] = Math.max(0, Math.min(255, Math.round(r * shade * contourMul)))
      px[idx + 1] = Math.max(0, Math.min(255, Math.round(g * shade * contourMul)))
      px[idx + 2] = Math.max(0, Math.min(255, Math.round(b * shade * contourMul)))
      px[idx + 3] = 255
    }
  }
  sctx.putImageData(img, 0, 0)

  const canvas = document.createElement('canvas')
  canvas.width = SIZE
  canvas.height = SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  ctx.imageSmoothingEnabled = true
  ctx.drawImage(sampleCanvas, 0, 0, SIZE, SIZE)

  const toX = (wx: number) => ((wx + WORLD_HALF) / worldSpan) * SIZE
  const toY = (wz: number) => ((wz + WORLD_HALF) / worldSpan) * SIZE
  const scale = SIZE / worldSpan

  // Curved Spline Roads
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const sp of ROAD_SPLINES) {
    if (sp.points.length < 2) continue
    ctx.beginPath()
    sp.points.forEach((pt, i) =>
      i ? ctx.lineTo(toX(pt.x), toY(pt.z)) : ctx.moveTo(toX(pt.x), toY(pt.z)),
    )
    ctx.strokeStyle = 'rgba(22, 24, 32, 0.55)'
    ctx.lineWidth = Math.max(6, 7.6 * scale)
    ctx.stroke()
    ctx.strokeStyle = '#d9b982'
    ctx.lineWidth = Math.max(3.6, 5.2 * scale)
    ctx.stroke()
  }

  // Whispering Jungle Ruins — sunken temple island, moat ring & 3 bridges
  // (Single Source of Truth: whisperingRuinsBlueprint)
  {
    const tx = toX(WHISPERING_TEMPLE.x)
    const tz = toY(WHISPERING_TEMPLE.z)
    // Outer ruin ring (faint)
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.28)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(tx, tz, TEMPLE.ruinOuterRadius * scale, 0, Math.PI * 2)
    ctx.stroke()
    // Moat water ring
    ctx.fillStyle = 'rgba(31, 110, 108, 0.6)'
    ctx.beginPath()
    ctx.arc(tx, tz, TEMPLE.moatOuterRadius * scale, 0, Math.PI * 2)
    ctx.arc(tx, tz, TEMPLE.moatInnerRadius * scale, 0, Math.PI * 2, true)
    ctx.fill('evenodd')
    ctx.strokeStyle = '#2dd4bf'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.arc(tx, tz, TEMPLE.moatOuterRadius * scale, 0, Math.PI * 2)
    ctx.stroke()
    // Raised sanctum island
    ctx.fillStyle = '#4a6350'
    ctx.beginPath()
    ctx.arc(tx, tz, TEMPLE.islandRadius * scale, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#8fb8a4'
    ctx.lineWidth = 1.5
    ctx.stroke()
    // 3 walkable stone bridges across the moat
    ctx.save()
    ctx.translate(tx, tz)
    for (const b of TEMPLE_BRIDGES) {
      ctx.save()
      ctx.rotate(b.angle)
      const r0 = (TEMPLE.bridgeInnerR - 0.1) * scale
      const r1 = 15.5 * scale
      const hw = TEMPLE.bridgeHalfWidth * scale
      ctx.fillStyle = '#161820'
      ctx.fillRect(r0 - 2, -hw - 1.5, r1 - r0 + 4, hw * 2 + 3)
      ctx.fillStyle = '#9fb3a4'
      ctx.fillRect(r0, -hw, r1 - r0, hw * 2)
      ctx.restore()
    }
    ctx.restore()
  }

  // Great River
  if (river.length > 1) {
    const traceRiver = () => {
      ctx.beginPath()
      river.forEach((p, i) =>
        i ? ctx.lineTo(toX(p.x), toY(p.z)) : ctx.moveTo(toX(p.x), toY(p.z)),
      )
      ctx.stroke()
    }
    ctx.strokeStyle = '#161820'
    ctx.lineWidth = Math.max(10, 11.5 * scale)
    traceRiver()
    ctx.strokeStyle = '#2ca4ff'
    ctx.lineWidth = Math.max(7, 8.2 * scale)
    traceRiver()
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.55)'
    ctx.lineWidth = Math.max(2.2, 2.8 * scale)
    traceRiver()
  }

  // 3 Authored Bridges
  BRIDGES.forEach((b, idx) => {
    ctx.save()
    ctx.translate(toX(b.x), toY(b.z))
    ctx.rotate(-b.rot)
    const bw = Math.max(10, 8 * scale)
    const bh = Math.max(16, (b.broken ? b.len * 0.6 : b.len) * scale)
    ctx.fillStyle = '#161820'
    ctx.fillRect(-bw / 2 - 2, -bh / 2 - 2, bw + 4, bh + 4)
    ctx.fillStyle = idx === 0 ? '#a855f7' : b.style === 'stone' ? '#cbd5e1' : '#f59e0b'
    ctx.fillRect(-bw / 2, -bh / 2, bw, bh)
    ctx.restore()
  })

  // Exact 7-Sided Sunhaven Citadel Polygon (from SUNHAVEN_CITADEL)
  ctx.save()
  ctx.translate(toX(TOWN_CENTER.x), toY(TOWN_CENTER.z))
  const traceSunhavenPoly = (expandPx: number) => {
    ctx.beginPath()
    SUNHAVEN_CITADEL.polygonVerts.forEach((v, i) => {
      const len = Math.hypot(v.x, v.z) || 1
      const vx = v.x * scale + (v.x / len) * expandPx
      const vy = v.z * scale + (v.z / len) * expandPx
      if (i === 0) ctx.moveTo(vx, vy)
      else ctx.lineTo(vx, vy)
    })
    ctx.closePath()
  }
  traceSunhavenPoly(3.5)
  ctx.fillStyle = '#161820'
  ctx.fill()
  traceSunhavenPoly(0)
  ctx.fillStyle = '#c9beaa'
  ctx.fill()
  ctx.strokeStyle = '#fff3c4'
  ctx.lineWidth = 2.2
  ctx.stroke()
  // 7 corner towers
  ctx.fillStyle = '#161820'
  SUNHAVEN_CITADEL.polygonVerts.forEach((v, idx) => {
    const isSouthPier = idx === 4 || idx === 5
    ctx.beginPath()
    ctx.arc(v.x * scale, v.z * scale, isSouthPier ? 3.5 : 5, 0, Math.PI * 2)
    ctx.fill()
  })
  // 3 Gate openings (North, East, South)
  ctx.fillStyle = '#d9b982'
  for (const g of SUNHAVEN_CITADEL.gates) {
    ctx.beginPath()
    ctx.arc(g.x * scale, g.z * scale, 4.2, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()

  cachedTopoCanvas = canvas
  try {
    canvas.toBlob(
      (b) => {
        if (b) void setCached(ATLAS_CACHE_VER, b)
      },
      'image/webp',
      0.9,
    )
  } catch {
    // Ignore canvas serialization errors
  }
  return canvas
}

const MINIMAP_VIEW_HALF = 115

const SITE_KIND_COLOR: Record<string, string> = {
  astralOre: '#e879f9',
  mythril: '#60a5fa',
  rune: '#22d3ee',
  herb: '#4ade80',
  coral: '#fb7185',
  sunstone: '#fb923c',
  frostcrystal: '#bae6fd',
  iron: '#e2e8f0',
  wood: '#d4a05a',
}

export function drawMinimap(
  canvas: HTMLCanvasElement,
  data: MinimapRenderData,
): void {
  const mctx = canvas.getContext('2d')
  if (!mctx) return
  const w = canvas.width
  const h = canvas.height
  const cx = w * 0.5
  const cy = h * 0.5
  const scale = w / (MINIMAP_VIEW_HALF * 2)
  const toMX = (wx: number) => cx + (wx - data.playerX) * scale
  const toMY = (wz: number) => cy + (wz - data.playerZ) * scale
  const inBounds = (x: number, y: number, pad = 12) =>
    x >= -pad && x <= w + pad && y >= -pad && y <= h + pad
  const now = performance.now()
  const fog = data.fogOfWar

  // Deep POE void backdrop outside world edges
  mctx.fillStyle = '#090b10'
  mctx.fillRect(0, 0, w, h)

  const worldLeft = toMX(-WORLD_HALF)
  const worldTop = toMY(-WORLD_HALF)
  const worldSizePx = WORLD_HALF * 2 * scale

  // Crisp local crop of the 1024x1024 topographic map centered on player
  const topo = getPaintedMapCanvas() ?? getBakedTopographicCanvas(data.river)
  if (topo) {
    mctx.imageSmoothingEnabled = true
    mctx.drawImage(topo, worldLeft, worldTop, worldSizePx, worldSizePx)
  } else {
    mctx.fillStyle = '#1f332a'
    mctx.fillRect(worldLeft, worldTop, worldSizePx, worldSizePx)
  }

  // Player Home marker
  const hx = toMX(HOME_POS.x)
  const hy = toMY(HOME_POS.z)
  if (inBounds(hx, hy)) {
    mctx.fillStyle = '#161820'
    mctx.fillRect(hx - 4.5, hy - 4.5, 9, 9)
    mctx.fillStyle = '#ffd624'
    mctx.fillRect(hx - 3, hy - 3, 6, 6)
  }

  // Sunhaven Citadel landmarks
  for (const lm of SUNHAVEN_LANDMARKS) {
    if (lm.decorative || lm.id === 'storage_house' || lm.id === 'waystone') continue
    const mx = toMX(lm.x)
    const my = toMY(lm.z)
    if (!inBounds(mx, my)) continue
    mctx.fillStyle = '#161820'
    mctx.fillRect(mx - 3.5, my - 3.5, 7, 7)
    mctx.fillStyle = lm.mapColor
    mctx.fillRect(mx - 2.3, my - 2.3, 4.6, 4.6)
  }

  // Shrines of Power & Extraction Shrines (only in explored areas)
  for (const sh of SHRINES_OF_POWER) {
    if (fog && !fog.isExplored(sh.x, sh.z)) continue
    const sx = toMX(sh.x)
    const sy = toMY(sh.z)
    if (!inBounds(sx, sy)) continue
    mctx.save()
    mctx.translate(sx, sy)
    mctx.rotate(Math.PI / 4)
    mctx.fillStyle = '#161820'
    mctx.fillRect(-3.6, -3.6, 7.2, 7.2)
    mctx.fillStyle = '#ffd624'
    mctx.fillRect(-2.3, -2.3, 4.6, 4.6)
    mctx.restore()
  }

  const exPulse = 0.5 + 0.5 * Math.sin(now * 0.006)
  for (const ex of EXTRACTION_SHRINES) {
    if (fog && !fog.isExplored(ex.x, ex.z)) continue
    const exX = toMX(ex.x)
    const exY = toMY(ex.z)
    if (!inBounds(exX, exY)) continue
    mctx.strokeStyle = `rgba(45, 212, 191, ${0.4 + exPulse * 0.5})`
    mctx.lineWidth = 1.8
    mctx.beginPath()
    mctx.arc(exX, exY, 5 + exPulse * 2.5, 0, Math.PI * 2)
    mctx.stroke()
    mctx.fillStyle = '#161820'
    mctx.beginPath()
    mctx.arc(exX, exY, 3.6, 0, Math.PI * 2)
    mctx.fill()
    mctx.fillStyle = '#2dd4bf'
    mctx.beginPath()
    mctx.arc(exX, exY, 2.4, 0, Math.PI * 2)
    mctx.fill()
  }

  const hasGoblinMinerCard = Boolean(data.highlightRareNodes)

  // Rare Resource Nodes (only inside explored fog; Goblin Miner Card highlights Pure & Pristine veins)
  data.resourceNodes.forEach((n) => {
    if (!n.alive) return
    const isRareGrade = n.grade === 'pure' || n.grade === 'pristine'
    if (
      (hasGoblinMinerCard && isRareGrade) ||
      n.kind === 'mythril' ||
      n.kind === 'rune' ||
      n.kind === 'astralOre' ||
      n.kind === 'herb' ||
      n.kind === 'coral' ||
      n.kind === 'sunstone' ||
      n.kind === 'frostcrystal'
    ) {
      const nx = toMX(n.x)
      const ny = toMY(n.z)
      if (!inBounds(nx, ny)) return
      if (fog && !fog.isExplored(n.x, n.z) && !(hasGoblinMinerCard && isRareGrade)) return
      if (hasGoblinMinerCard && isRareGrade) {
        mctx.strokeStyle = n.grade === 'pristine' ? '#fbbf24' : '#22d3ee'
        mctx.lineWidth = 1.6
        mctx.beginPath()
        mctx.arc(nx, ny, n.grade === 'pristine' ? 5.2 : 4.2, 0, Math.PI * 2)
        mctx.stroke()
      }
      mctx.fillStyle = '#161820'
      mctx.fillRect(nx - 2.8, ny - 2.8, 5.6, 5.6)
      mctx.fillStyle =
        n.grade === 'pristine'
          ? '#fbbf24'
          : n.kind === 'astralOre'
            ? '#e879f9'
            : n.kind === 'mythril'
              ? '#60a5fa'
              : n.kind === 'rune'
                ? '#22d3ee'
                : n.kind === 'herb'
                  ? '#4ade80'
                  : n.kind === 'coral'
                    ? '#fb7185'
                    : n.kind === 'sunstone'
                      ? '#fb923c'
                      : '#bae6fd'
      mctx.fillRect(nx - 1.8, ny - 1.8, 3.6, 3.6)
    }
  })

  // Enemies (only inside explored fog)
  data.enemies.forEach((e) => {
    if (e.dead) return
    const ex = toMX(e.x)
    const ey = toMY(e.z)
    if (!inBounds(ex, ey)) return
    if (fog && !fog.isExplored(e.x, e.z)) return
    if (e.role === 'boss') {
      mctx.fillStyle = '#161820'
      mctx.beginPath()
      mctx.arc(ex, ey, 5.6, 0, Math.PI * 2)
      mctx.fill()
      mctx.fillStyle = '#ff6a1a'
      mctx.beginPath()
      mctx.arc(ex, ey, 4.0, 0, Math.PI * 2)
      mctx.fill()
    } else {
      mctx.fillStyle = '#161820'
      mctx.beginPath()
      mctx.arc(ex, ey, 3.3, 0, Math.PI * 2)
      mctx.fill()
      mctx.fillStyle = '#ff4b5c'
      mctx.beginPath()
      mctx.arc(ex, ey, 2.2, 0, Math.PI * 2)
      mctx.fill()
    }
  })

  // POE-style Dark Fog of War Shroud
  const fogCanvas = fog?.getFogCanvas()
  if (fogCanvas) {
    mctx.imageSmoothingEnabled = true
    mctx.drawImage(fogCanvas, worldLeft, worldTop, worldSizePx, worldSizePx)
  }

  // 9 Waystones (drawn above fog so discovered/nearby waystones stay crisp)
  for (const ws of WAYSTONES) {
    const discovered = ws.zoneId === 0 || Boolean(data.discoveredWaystones?.has(ws.id))
    const wx = toMX(ws.x)
    const wy = toMY(ws.z)
    if (!inBounds(wx, wy)) continue
    if (!discovered && fog && !fog.isExplored(ws.x, ws.z)) continue
    mctx.save()
    mctx.translate(wx, wy)
    mctx.rotate(Math.PI / 4)
    mctx.fillStyle = '#161820'
    mctx.fillRect(-4.2, -4.2, 8.4, 8.4)
    mctx.fillStyle = discovered ? '#38bdf8' : '#64748b'
    mctx.fillRect(-2.8, -2.8, 5.6, 5.6)
    mctx.restore()
  }

  // Helper to draw directional edge pip when a quest/event beacon is outside local minimap radius
  const rimR = w * 0.455
  const drawBeaconOrRimPip = (tx: number, tz: number, color: string, diamond: boolean) => {
    const bx = toMX(tx)
    const by = toMY(tz)
    const dx = bx - cx
    const dy = by - cy
    const dist = Math.hypot(dx, dy)
    if (dist <= rimR - 4) {
      if (diamond) {
        mctx.save()
        mctx.translate(bx, by)
        mctx.rotate(Math.PI / 4)
        mctx.fillStyle = '#161820'
        mctx.fillRect(-5.2, -5.2, 10.4, 10.4)
        mctx.fillStyle = color
        mctx.fillRect(-3.6, -3.6, 7.2, 7.2)
        mctx.restore()
      }
      mctx.strokeStyle = color
      mctx.lineWidth = 2
      mctx.beginPath()
      mctx.arc(bx, by, 7 + Math.sin(now * 0.01) * 2.5, 0, Math.PI * 2)
      mctx.stroke()
    } else {
      const ang = Math.atan2(dy, dx)
      const rx = cx + Math.cos(ang) * (rimR - 3)
      const ry = cy + Math.sin(ang) * (rimR - 3)
      mctx.save()
      mctx.translate(rx, ry)
      mctx.rotate(ang)
      mctx.fillStyle = '#161820'
      mctx.beginPath()
      mctx.moveTo(6.5, 0)
      mctx.lineTo(-4.5, -5)
      mctx.lineTo(-2.5, 0)
      mctx.lineTo(-4.5, 5)
      mctx.closePath()
      mctx.fill()
      mctx.fillStyle = color
      mctx.beginPath()
      mctx.moveTo(4.5, 0)
      mctx.lineTo(-3, -3.2)
      mctx.lineTo(-1.5, 0)
      mctx.lineTo(-3, 3.2)
      mctx.closePath()
      mctx.fill()
      mctx.restore()
    }
  }

  // Active Quest & World Event Beacons
  if (data.questTarget) {
    drawBeaconOrRimPip(data.questTarget.x, data.questTarget.z, '#ffd624', true)
  } else {
    const activeQ = QUEST_CHAIN[data.questIndex]
    if (activeQ && ZONES[activeQ.zoneId]) {
      const qz = ZONES[activeQ.zoneId]
      drawBeaconOrRimPip(qz.spawn.x, qz.spawn.z, '#ffd624', false)
    }
  }
  if (data.activeEvent) {
    drawBeaconOrRimPip(data.activeEvent.x, data.activeEvent.z, '#38bdf8', false)
  }

  // Subtle dark POE-style circular rim vignette
  const vig = mctx.createRadialGradient(cx, cy, w * 0.34, cx, cy, w * 0.52)
  vig.addColorStop(0, 'rgba(0,0,0,0)')
  vig.addColorStop(1, 'rgba(6, 8, 13, 0.55)')
  mctx.fillStyle = vig
  mctx.fillRect(0, 0, w, h)

  // Player Directional Arrow (centered)
  mctx.save()
  mctx.translate(cx, cy)
  mctx.rotate(-data.playerYaw + Math.PI)
  mctx.fillStyle = '#161820'
  mctx.beginPath()
  mctx.moveTo(0, -8.2)
  mctx.lineTo(5.8, 6.0)
  mctx.lineTo(0, 3.0)
  mctx.lineTo(-5.8, 6.0)
  mctx.closePath()
  mctx.fill()
  mctx.fillStyle = '#ffffff'
  mctx.beginPath()
  mctx.moveTo(0, -5.8)
  mctx.lineTo(4.0, 4.2)
  mctx.lineTo(0, 1.9)
  mctx.lineTo(-4.0, 4.2)
  mctx.closePath()
  mctx.fill()
  mctx.restore()
}

export function drawWorldMapCanvas(
  canvas: HTMLCanvasElement,
  data: WorldMapRenderData,
): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const W = canvas.width
  const H = canvas.height
  const zoom = Math.max(1, Math.min(4, data.view?.zoom ?? 1))
  const panX = data.view?.panX ?? 0
  const panY = data.view?.panY ?? 0
  const worldSpan = WORLD_HALF * 2
  const toX = (wx: number) => (((wx + WORLD_HALF) / worldSpan) * W - W * 0.5) * zoom + W * 0.5 + panX
  const toY = (wz: number) => (((wz + WORLD_HALF) / worldSpan) * H - H * 0.5) * zoom + H * 0.5 + panY
  const now = performance.now()
  const fog = data.fogOfWar

  // Deep POE backdrop
  ctx.fillStyle = '#090b10'
  ctx.fillRect(0, 0, W, H)

  const mapLeft = toX(-WORLD_HALF)
  const mapTop = toY(-WORLD_HALF)
  const mapW = W * zoom
  const mapH = H * zoom

  // 1) Baked 1024x1024 Organic Topographic Map
  const topo = getPaintedMapCanvas() ?? getBakedTopographicCanvas(data.river)
  if (topo) {
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(topo, mapLeft, mapTop, mapW, mapH)
  } else {
    ctx.fillStyle = '#1a2330'
    ctx.fillRect(mapLeft, mapTop, mapW, mapH)
  }

  // 2) Resource Nodes layer (only inside explored fog)
  if (data.layers.resources) {
    // Harvest sites read as one icon (kind colour + alive/active count) until zoomed in
    const showSites = zoom < 2.5
    if (showSites) {
      for (const site of HARVEST_SITES) {
        if (fog && !fog.isExplored(site.x, site.z)) continue
        const sx = toX(site.x)
        const sy = toY(site.z)
        if (sx < -12 || sx > W + 12 || sy < -12 || sy > H + 12) continue
        let alive = 0
        let rare = false
        for (const n of data.resourceNodes) {
          if (n.siteId !== site.id || !n.alive) continue
          alive++
          if (n.grade !== 'normal') rare = true
        }
        const col = SITE_KIND_COLOR[site.kind] ?? '#cbd5e1'
        if (rare) {
          ctx.strokeStyle = '#fbbf24'
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.arc(sx, sy, 9.5, 0, Math.PI * 2)
          ctx.stroke()
        }
        ctx.fillStyle = '#161820'
        ctx.beginPath()
        ctx.arc(sx, sy, 7, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = alive > 0 ? col : '#475569'
        ctx.beginPath()
        ctx.arc(sx, sy, 5.4, 0, Math.PI * 2)
        ctx.fill()
        ctx.font = 'bold 9px sans-serif'
        ctx.textAlign = 'center'
        ctx.fillStyle = '#0f172a'
        ctx.fillText(String(alive), sx, sy + 3.2)
      }
    }
    data.resourceNodes.forEach((n) => {
      if (!n.alive) return
      if (showSites && n.siteId) return
      if (fog && !fog.isExplored(n.x, n.z)) return
      // Plain ore/wood veins are noise at world scale: only valuable resources until zoomed in
      const valuable =
        n.kind === 'astralOre' || n.kind === 'mythril' || n.kind === 'rune' || n.kind === 'herb' ||
        n.kind === 'coral' || n.kind === 'sunstone' || n.kind === 'frostcrystal' ||
        n.grade === 'pure' || n.grade === 'pristine'
      if (!valuable && zoom < 2) return
      const nx = toX(n.x)
      const ny = toY(n.z)
      if (nx < -8 || nx > W + 8 || ny < -8 || ny > H + 8) return
      ctx.fillStyle = '#161820'
      ctx.beginPath()
      ctx.arc(nx, ny, 3.2, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle =
        n.kind === 'astralOre'
          ? '#e879f9'
          : n.kind === 'mythril'
            ? '#60a5fa'
            : n.kind === 'rune'
              ? '#22d3ee'
              : n.kind === 'herb'
                ? '#4ade80'
                : n.kind === 'coral'
                  ? '#fb7185'
                  : n.kind === 'sunstone'
                    ? '#fb923c'
                    : n.kind === 'frostcrystal'
                      ? '#bae6fd'
                      : '#cbd5e1'
      ctx.beginPath()
      ctx.arc(nx, ny, 2.3, 0, Math.PI * 2)
      ctx.fill()
    })
  }

  // 3) Hostiles layer (explored ground only). World scale shows DANGER, not 380 dots:
  //    one soft red haze per 36u cell (size = pack count), bosses as marked rings;
  //    individual dots return when zoomed in (>= 2.5x).
  if (data.layers.enemies) {
    const CELL = 36
    const cells = new Map<number, { x: number; z: number; n: number }>()
    for (const e of data.enemies) {
      if (e.dead) continue
      if (fog && !fog.isExplored(e.x, e.z)) continue
      const ex = toX(e.x)
      const ey = toY(e.z)
      if (ex < -20 || ex > W + 20 || ey < -20 || ey > H + 20) continue
      if (e.role === 'boss') {
        ctx.strokeStyle = '#ff6a1a'
        ctx.lineWidth = 2.5
        ctx.beginPath()
        ctx.arc(ex, ey, 8 + 1.5 * Math.sin(now * 0.004), 0, Math.PI * 2)
        ctx.stroke()
        ctx.fillStyle = '#161820'
        ctx.beginPath()
        ctx.arc(ex, ey, 5, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = '#ff6a1a'
        ctx.beginPath()
        ctx.arc(ex, ey, 3.4, 0, Math.PI * 2)
        ctx.fill()
        continue
      }
      if (zoom >= 2.5) {
        ctx.fillStyle = '#161820'
        ctx.beginPath()
        ctx.arc(ex, ey, 3.2, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = '#ef4444'
        ctx.beginPath()
        ctx.arc(ex, ey, 2.1, 0, Math.PI * 2)
        ctx.fill()
        continue
      }
      const key = Math.floor((e.x + WORLD_HALF) / CELL) * 1000 + Math.floor((e.z + WORLD_HALF) / CELL)
      const c = cells.get(key)
      if (c) {
        c.x += e.x
        c.z += e.z
        c.n++
      } else {
        cells.set(key, { x: e.x, z: e.z, n: 1 })
      }
    }
    // Boss lairs waiting to respawn: dim ring + countdown where the boss will return
    for (const b of data.bossRespawns ?? []) {
      if (fog && !fog.isExplored(b.x, b.z)) continue
      const bx = toX(b.x)
      const by = toY(b.z)
      if (bx < -20 || bx > W + 20 || by < -20 || by > H + 20) continue
      ctx.save()
      ctx.strokeStyle = 'rgba(255, 106, 26, 0.55)'
      ctx.lineWidth = 2
      ctx.setLineDash([3, 3])
      ctx.beginPath()
      ctx.arc(bx, by, 7, 0, Math.PI * 2)
      ctx.stroke()
      ctx.setLineDash([])
      const secs = Math.ceil(b.msLeft / 1000)
      const label = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`
      ctx.font = 'bold 10px ui-monospace, monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'top'
      ctx.lineWidth = 3
      ctx.strokeStyle = '#161820'
      ctx.strokeText(label, bx, by + 9)
      ctx.fillStyle = '#ffb27a'
      ctx.fillText(label, bx, by + 9)
      ctx.restore()
    }
    for (const c of cells.values()) {
      const cx = toX(c.x / c.n)
      const cy = toY(c.z / c.n)
      const r = (9 + Math.min(c.n, 5) * 2.6) * Math.min(1.6, zoom)
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
      g.addColorStop(0, `rgba(239, 68, 68, ${0.42 + Math.min(c.n, 5) * 0.06})`)
      g.addColorStop(1, 'rgba(239, 68, 68, 0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(cx, cy, r, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // Hunting grounds: a dashed loop named after the monster you farm there
  if (data.layers.enemies) {
    ctx.save()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    for (const g of HUNT_GROUNDS) {
      if (fog && !fog.isExplored(g.x, g.z)) continue
      const gx = toX(g.x)
      const gy = toY(g.z)
      const gr = ((g.r - 8) / (WORLD_HALF * 2)) * mapW
      if (gx < -gr - 60 || gx > W + gr + 60 || gy < -gr - 20 || gy > H + gr + 20) continue
      const thin = data.thinGrounds?.get(g.id)
      ctx.strokeStyle = thin === undefined ? 'rgba(252, 165, 165, 0.85)' : 'rgba(148, 163, 184, 0.7)'
      ctx.lineWidth = 1.5
      ctx.setLineDash([5, 4])
      ctx.beginPath()
      ctx.arc(gx, gy, gr, 0, Math.PI * 2)
      ctx.stroke()
      ctx.setLineDash([])
      if (zoom < 1.8) continue
      const label = `ทุ่ง ${getEnemyDef(g.theme).name}${thin === undefined ? '' : ` (ฟื้นเต็มใน ${thin} นาที)`}`
      ctx.font = 'bold 10px sans-serif'
      ctx.lineWidth = 3
      ctx.strokeStyle = '#161820'
      ctx.strokeText(label, gx, gy + 3)
      ctx.fillStyle = thin === undefined ? '#fecaca' : '#cbd5e1'
      ctx.fillText(label, gx, gy + 3)
    }
    ctx.restore()
  }

  // 3.5) POE-style Dark Fog of War Shroud
  const fogCanvas = fog?.getFogCanvas()
  if (fogCanvas) {
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(fogCanvas, mapLeft, mapTop, mapW, mapH)
  }

  // Subtle dark parchment vignette edge
  const vig = ctx.createRadialGradient(W * 0.5, H * 0.5, W * 0.34, W * 0.5, H * 0.5, W * 0.72)
  vig.addColorStop(0, 'rgba(0,0,0,0)')
  vig.addColorStop(1, 'rgba(8, 10, 16, 0.5)')
  ctx.fillStyle = vig
  ctx.fillRect(0, 0, W, H)

  // 4) Extraction Shrines (Zone 8 — visible once explored)
  const pulse = 0.5 + 0.5 * Math.sin(now * 0.005)
  for (const ex of EXTRACTION_SHRINES) {
    if (fog && !fog.isExplored(ex.x, ex.z)) continue
    const x = toX(ex.x)
    const y = toY(ex.z)
    if (x < -16 || x > W + 16 || y < -16 || y > H + 16) continue
    ctx.strokeStyle = `rgba(45, 212, 191, ${0.45 + pulse * 0.45})`
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(x, y, 7 + pulse * 3, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = '#161820'
    ctx.beginPath()
    ctx.arc(x, y, 4.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#2dd4bf'
    ctx.beginPath()
    ctx.arc(x, y, 3, 0, Math.PI * 2)
    ctx.fill()
  }

  // 5) 9 Clickable Waystones & Biome Labels
  if (data.layers.waypoints) {
    WAYSTONES.forEach((ws) => {
      const z = ZONES[ws.zoneId]
      if (!z) return
      const wx = toX(ws.x)
      const wy = toY(ws.z)
      if (wx < -60 || wx > W + 60 || wy < -40 || wy > H + 40) return
      const selected = data.selectedZoneId === ws.zoneId
      const hovered = data.hoveredZoneId === ws.zoneId
      const discovered = ws.zoneId === 0 || Boolean(data.discoveredWaystones?.has(ws.id))

      if (selected || hovered) {
        ctx.strokeStyle = selected ? '#ffd624' : '#ffffff'
        ctx.lineWidth = 2.5
        ctx.beginPath()
        ctx.arc(wx, wy, selected ? 13 + pulse * 2.5 : 12, 0, Math.PI * 2)
        ctx.stroke()
      }

      // Diamond Waystone pin
      ctx.save()
      ctx.translate(wx, wy)
      ctx.rotate(Math.PI / 4)
      ctx.fillStyle = '#161820'
      ctx.fillRect(-6.5, -6.5, 13, 13)
      ctx.fillStyle = discovered ? z.color : '#475569'
      ctx.fillRect(-4.5, -4.5, 9, 9)
      ctx.restore()

      // Biome label pill
      ctx.font = 'bold 10px sans-serif'
      ctx.textAlign = 'center'
      const lvMatch = /LV\s*([0-9]+\s*-\s*[0-9]+|[0-9]+\+?)/i.exec(z.tier)
      const label = z.name.split('&')[0].trim() + (lvMatch ? ` · Lv ${lvMatch[1].replace(/\s/g, '')}` : '')
      const tw = ctx.measureText(label).width
      ctx.fillStyle = discovered ? 'rgba(22, 24, 32, 0.86)' : 'rgba(12, 14, 20, 0.72)'
      ctx.fillRect(wx - tw / 2 - 5, wy + 10, tw + 10, 15)
      ctx.fillStyle = discovered ? '#f8fafc' : '#64748b'
      ctx.fillText(label, wx, wy + 21)
    })
  }

  // 6) Active Quest / Hunt Contract Diamond & Pulsing Highlight Ring
  if (data.questTarget) {
    const qx = toX(data.questTarget.x)
    const qy = toY(data.questTarget.z)
    ctx.strokeStyle = '#ffd624'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(qx, qy, 16 + pulse * 5, 0, Math.PI * 2)
    ctx.stroke()
    ctx.save()
    ctx.translate(qx, qy)
    ctx.rotate(Math.PI / 4)
    ctx.fillStyle = '#161820'
    ctx.fillRect(-7.5, -7.5, 15, 15)
    ctx.fillStyle = '#ffd624'
    ctx.fillRect(-5.2, -5.2, 10.4, 10.4)
    ctx.restore()
  } else {
    const activeQ = QUEST_CHAIN[data.questIndex]
    if (activeQ && ZONES[activeQ.zoneId]) {
      const qz = ZONES[activeQ.zoneId]
      ctx.strokeStyle = '#ffd624'
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.arc(toX(qz.spawn.x), toY(qz.spawn.z), 14 + pulse * 4, 0, Math.PI * 2)
      ctx.stroke()
    }
  }
  if (data.activeEvent) {
    ctx.strokeStyle = '#38bdf8'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.arc(toX(data.activeEvent.x), toY(data.activeEvent.z), 12 + pulse * 4, 0, Math.PI * 2)
    ctx.stroke()
  }

  // 6.5) Great River crossings: walkable bridges + the collapsed central span (the northern gate)
  for (const b of BRIDGES) {
    const bx = toX(b.x)
    const by = toY(b.z)
    if (bx < -20 || bx > W + 20 || by < -20 || by > H + 20) continue
    ctx.save()
    ctx.translate(bx, by)
    if (b.broken) {
      ctx.strokeStyle = '#161820'
      ctx.lineWidth = 5
      ctx.beginPath()
      ctx.moveTo(-6, -6); ctx.lineTo(6, 6); ctx.moveTo(6, -6); ctx.lineTo(-6, 6)
      ctx.stroke()
      ctx.strokeStyle = '#ef4444'
      ctx.lineWidth = 2.5
      ctx.stroke()
    } else {
      ctx.rotate(b.rot + Math.PI / 2)
      ctx.fillStyle = '#161820'
      ctx.fillRect(-4.5, -10, 9, 20)
      ctx.fillStyle = b.style === 'stone' ? '#b8b0c8' : '#d6a15e'
      ctx.fillRect(-2.8, -8.5, 5.6, 17)
    }
    ctx.restore()
  }

  // 6.8) Legend (what each marker means)
  {
    const items: Array<[string, string]> = [
      ['diamond', 'เสาวาร์ป'],
      ['bridge', 'สะพาน'],
      ['cross', 'สะพานพัง (ทางลัดเหนือ)'],
      ['haze', 'พื้นที่มอน'],
      ['boss', 'บอส'],
    ]
    ctx.font = 'bold 10px sans-serif'
    ctx.textAlign = 'left'
    const lw = 150
    const lh = items.length * 16 + 10
    const lx = 10
    const ly = H - lh - 10
    ctx.fillStyle = 'rgba(12, 15, 22, 0.82)'
    ctx.fillRect(lx, ly, lw, lh)
    ctx.strokeStyle = 'rgba(255, 214, 36, 0.4)'
    ctx.lineWidth = 1
    ctx.strokeRect(lx, ly, lw, lh)
    items.forEach(([icon, text], i) => {
      const iy = ly + 14 + i * 16
      const ix = lx + 14
      ctx.save()
      ctx.translate(ix, iy - 3)
      if (icon === 'diamond') {
        ctx.rotate(Math.PI / 4)
        ctx.fillStyle = '#38bdf8'
        ctx.fillRect(-3.5, -3.5, 7, 7)
      } else if (icon === 'bridge') {
        ctx.fillStyle = '#d6a15e'
        ctx.fillRect(-2.5, -5, 5, 10)
      } else if (icon === 'cross') {
        ctx.strokeStyle = '#ef4444'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.moveTo(-4, -4); ctx.lineTo(4, 4); ctx.moveTo(4, -4); ctx.lineTo(-4, 4)
        ctx.stroke()
      } else if (icon === 'haze') {
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 6)
        g.addColorStop(0, 'rgba(239,68,68,0.85)')
        g.addColorStop(1, 'rgba(239,68,68,0)')
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.arc(0, 0, 6, 0, Math.PI * 2)
        ctx.fill()
      } else {
        ctx.strokeStyle = '#ff6a1a'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(0, 0, 4.5, 0, Math.PI * 2)
        ctx.stroke()
      }
      ctx.restore()
      ctx.fillStyle = '#e2e8f0'
      ctx.fillText(text, lx + 28, iy)
    })
  }

  // 7) Player Marker
  const px = toX(data.playerX)
  const py = toY(data.playerZ)
  ctx.save()
  ctx.translate(px, py)
  ctx.rotate(-data.playerYaw + Math.PI)
  ctx.fillStyle = '#161820'
  ctx.beginPath()
  ctx.moveTo(0, -10)
  ctx.lineTo(7, 7)
  ctx.lineTo(0, 3.5)
  ctx.lineTo(-7, 7)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.moveTo(0, -7.2)
  ctx.lineTo(4.6, 4.8)
  ctx.lineTo(0, 2.2)
  ctx.lineTo(-4.6, 4.8)
  ctx.closePath()
  ctx.fill()
  ctx.restore()

  // 8) Subtle Exploration Progress Badge (top-left of Atlas)
  if (fog) {
    const pct = fog.getExploredPercent()
    const badge = `สำรวจแล้ว ${pct}%`
    ctx.font = 'bold 11px sans-serif'
    ctx.textAlign = 'left'
    const bw = ctx.measureText(badge).width + 16
    ctx.fillStyle = 'rgba(12, 15, 22, 0.88)'
    ctx.fillRect(10, 10, bw, 22)
    ctx.strokeStyle = 'rgba(255, 214, 36, 0.55)'
    ctx.lineWidth = 1.5
    ctx.strokeRect(10, 10, bw, 22)
    ctx.fillStyle = '#ffd624'
    ctx.fillText(badge, 18, 25)
  }
}
