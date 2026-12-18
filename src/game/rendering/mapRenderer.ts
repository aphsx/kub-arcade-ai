import { ATLAS_CACHE_VER, getCached, setCached } from '@/game/assets/clientCache'
import { QUEST_CHAIN } from '@/game/data/quests'
import { SUNHAVEN_CITADEL, SUNHAVEN_LANDMARKS } from '@/game/world/town/sunhavenLandmarks'
import {
  BRIDGE_L,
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
  ResourceNode,
  RiverPoint,
  WorldEventInfo,
} from '@/game/types'
import {
  BIOME_SEEDS,
  getOrganicBiomeWeights,
  NUM_BIOMES,
} from '@/game/world/BiomeField'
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
}

export interface WorldMapRenderData extends MinimapRenderData {
  selectedZoneId: number
  hoveredZoneId: number
  layers: MapLayerFlags
}

let cachedTopoCanvas: HTMLCanvasElement | null = null
let cachedMinimapCanvas: HTMLCanvasElement | null = null

function getBakedMinimapCanvas(river: RiverPoint[]): HTMLCanvasElement | null {
  if (cachedMinimapCanvas) return cachedMinimapCanvas
  const topo = getBakedTopographicCanvas(river)
  if (!topo || typeof document === 'undefined') return topo
  const mini = document.createElement('canvas')
  mini.width = 256
  mini.height = 256
  const ctx = mini.getContext('2d')
  if (ctx) {
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(topo, 0, 0, 256, 256)
    cachedMinimapCanvas = mini
    return mini
  }
  return topo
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
    const bh = Math.max(16, BRIDGE_L * scale)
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

export function drawMinimap(
  canvas: HTMLCanvasElement,
  data: MinimapRenderData,
): void {
  const mctx = canvas.getContext('2d')
  if (!mctx) return
  const w = canvas.width
  const h = canvas.height
  const scale = w / (WORLD_HALF * 2)
  const toM = (val: number) => (val + WORLD_HALF) * scale
  const now = performance.now()

  const topo = getBakedMinimapCanvas(data.river)
  if (topo) {
    mctx.drawImage(topo, 0, 0, w, h)
  } else {
    mctx.fillStyle = '#2d4a3a'
    mctx.fillRect(0, 0, w, h)
  }

  // Player Home marker
  mctx.fillStyle = '#161820'
  mctx.fillRect(toM(HOME_POS.x) - 3.5, toM(HOME_POS.z) - 3.5, 7, 7)
  mctx.fillStyle = '#ffd624'
  mctx.fillRect(toM(HOME_POS.x) - 2.3, toM(HOME_POS.z) - 2.3, 4.6, 4.6)

  // 9 Waystones
  for (const ws of WAYSTONES) {
    const discovered = ws.zoneId === 0 || Boolean(data.discoveredWaystones?.has(ws.id))
    const wx = toM(ws.x)
    const wy = toM(ws.z)
    mctx.save()
    mctx.translate(wx, wy)
    mctx.rotate(Math.PI / 4)
    mctx.fillStyle = '#161820'
    mctx.fillRect(-3.2, -3.2, 6.4, 6.4)
    mctx.fillStyle = discovered ? '#38bdf8' : '#64748b'
    mctx.fillRect(-2.1, -2.1, 4.2, 4.2)
    mctx.restore()
  }

  // Sunhaven Citadel landmarks (single source of truth — icons move with buildings)
  for (const lm of SUNHAVEN_LANDMARKS) {
    // storage_house & waystone already have dedicated Home/Waystone markers
    if (lm.decorative || lm.id === 'storage_house' || lm.id === 'waystone') continue
    const mx = toM(lm.x)
    const my = toM(lm.z)
    mctx.fillStyle = '#161820'
    mctx.fillRect(mx - 2.6, my - 2.6, 5.2, 5.2)
    mctx.fillStyle = lm.mapColor
    mctx.fillRect(mx - 1.6, my - 1.6, 3.2, 3.2)
  }

  // Shrines of Power & Extraction Shrines
  for (const sh of SHRINES_OF_POWER) {
    const sx = toM(sh.x)
    const sy = toM(sh.z)
    mctx.save()
    mctx.translate(sx, sy)
    mctx.rotate(Math.PI / 4)
    mctx.fillStyle = '#161820'
    mctx.fillRect(-2.8, -2.8, 5.6, 5.6)
    mctx.fillStyle = '#ffd624'
    mctx.fillRect(-1.8, -1.8, 3.6, 3.6)
    mctx.restore()
  }

  const exPulse = 0.5 + 0.5 * Math.sin(now * 0.006)
  for (const ex of EXTRACTION_SHRINES) {
    const exX = toM(ex.x)
    const exY = toM(ex.z)
    mctx.strokeStyle = `rgba(45, 212, 191, ${0.4 + exPulse * 0.5})`
    mctx.lineWidth = 1.6
    mctx.beginPath()
    mctx.arc(exX, exY, 4.2 + exPulse * 2.4, 0, Math.PI * 2)
    mctx.stroke()
    mctx.fillStyle = '#161820'
    mctx.beginPath()
    mctx.arc(exX, exY, 3.0, 0, Math.PI * 2)
    mctx.fill()
    mctx.fillStyle = '#2dd4bf'
    mctx.beginPath()
    mctx.arc(exX, exY, 2.0, 0, Math.PI * 2)
    mctx.fill()
  }

  // Rare Resource Nodes
  data.resourceNodes.forEach((n) => {
    if (!n.alive) return
    if (
      n.kind === 'mythril' ||
      n.kind === 'rune' ||
      n.kind === 'astralOre' ||
      n.kind === 'herb' ||
      n.kind === 'coral' ||
      n.kind === 'sunstone' ||
      n.kind === 'frostcrystal'
    ) {
      const nx = toM(n.x)
      const ny = toM(n.z)
      mctx.fillStyle = '#161820'
      mctx.fillRect(nx - 2.2, ny - 2.2, 4.4, 4.4)
      mctx.fillStyle =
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
                    : '#bae6fd'
      mctx.fillRect(nx - 1.4, ny - 1.4, 2.8, 2.8)
    }
  })

  // Active Quest & World Event Beacons
  const activeQ = QUEST_CHAIN[data.questIndex]
  if (activeQ && ZONES[activeQ.zoneId]) {
    const qz = ZONES[activeQ.zoneId]
    mctx.strokeStyle = '#ffd624'
    mctx.lineWidth = 2
    mctx.beginPath()
    mctx.arc(toM(qz.spawn.x), toM(qz.spawn.z), 6 + Math.sin(now * 0.006) * 2.5, 0, Math.PI * 2)
    mctx.stroke()
  }
  if (data.questTarget) {
    const qx = toM(data.questTarget.x)
    const qy = toM(data.questTarget.z)
    mctx.save()
    mctx.translate(qx, qy)
    mctx.rotate(Math.PI / 4)
    mctx.fillStyle = '#161820'
    mctx.fillRect(-5.2, -5.2, 10.4, 10.4)
    mctx.fillStyle = '#ffd624'
    mctx.fillRect(-3.6, -3.6, 7.2, 7.2)
    mctx.restore()
    mctx.strokeStyle = '#ffd624'
    mctx.lineWidth = 1.8
    mctx.beginPath()
    mctx.arc(qx, qy, 7 + Math.sin(now * 0.01) * 2.5, 0, Math.PI * 2)
    mctx.stroke()
  }
  if (data.activeEvent) {
    mctx.strokeStyle = '#38bdf8'
    mctx.lineWidth = 2.2
    mctx.beginPath()
    mctx.arc(
      toM(data.activeEvent.x),
      toM(data.activeEvent.z),
      5 + Math.sin(now * 0.01) * 2.5,
      0,
      Math.PI * 2,
    )
    mctx.stroke()
  }

  // Enemies (bosses pulsing orange, normal red)
  data.enemies.forEach((e) => {
    if (e.dead) return
    const ex = toM(e.x)
    const ey = toM(e.z)
    if (e.role === 'boss') {
      mctx.fillStyle = '#161820'
      mctx.beginPath()
      mctx.arc(ex, ey, 4.8, 0, Math.PI * 2)
      mctx.fill()
      mctx.fillStyle = '#ff6a1a'
      mctx.beginPath()
      mctx.arc(ex, ey, 3.4, 0, Math.PI * 2)
      mctx.fill()
    } else {
      mctx.fillStyle = '#161820'
      mctx.beginPath()
      mctx.arc(ex, ey, 2.6, 0, Math.PI * 2)
      mctx.fill()
      mctx.fillStyle = '#ff4b5c'
      mctx.beginPath()
      mctx.arc(ex, ey, 1.7, 0, Math.PI * 2)
      mctx.fill()
    }
  })

  // Player Directional Arrow
  const px = toM(data.playerX)
  const pz = toM(data.playerZ)
  mctx.save()
  mctx.translate(px, pz)
  mctx.rotate(-data.playerYaw + Math.PI)
  mctx.fillStyle = '#161820'
  mctx.beginPath()
  mctx.moveTo(0, -7.8)
  mctx.lineTo(5.6, 5.8)
  mctx.lineTo(0, 2.8)
  mctx.lineTo(-5.6, 5.8)
  mctx.closePath()
  mctx.fill()
  mctx.fillStyle = '#ffffff'
  mctx.beginPath()
  mctx.moveTo(0, -5.6)
  mctx.lineTo(3.8, 4.0)
  mctx.lineTo(0, 1.8)
  mctx.lineTo(-3.8, 4.0)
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
  const toX = (wx: number) => ((wx + WORLD_HALF) / (WORLD_HALF * 2)) * W
  const toY = (wz: number) => ((wz + WORLD_HALF) / (WORLD_HALF * 2)) * H
  const now = performance.now()

  // 1) Baked 1024x1024 Organic Topographic Map
  const topo = getBakedTopographicCanvas(data.river)
  if (topo) {
    ctx.drawImage(topo, 0, 0, W, H)
  } else {
    ctx.fillStyle = '#263445'
    ctx.fillRect(0, 0, W, H)
  }

  // Subtle parchment vignette edge
  const vig = ctx.createRadialGradient(W * 0.5, H * 0.5, W * 0.32, W * 0.5, H * 0.5, W * 0.72)
  vig.addColorStop(0, 'rgba(0,0,0,0)')
  vig.addColorStop(1, 'rgba(14, 18, 28, 0.42)')
  ctx.fillStyle = vig
  ctx.fillRect(0, 0, W, H)

  // 2) Resource Nodes layer
  if (data.layers.resources) {
    data.resourceNodes.forEach((n) => {
      if (!n.alive) return
      const nx = toX(n.x)
      const ny = toY(n.z)
      ctx.fillStyle = '#161820'
      ctx.beginPath()
      ctx.arc(nx, ny, 3.6, 0, Math.PI * 2)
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

  // 3) Hostiles layer
  if (data.layers.enemies) {
    data.enemies.forEach((e) => {
      if (e.dead) return
      const ex = toX(e.x)
      const ey = toY(e.z)
      ctx.fillStyle = '#161820'
      ctx.beginPath()
      ctx.arc(ex, ey, e.role === 'boss' ? 6 : 3.2, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = e.role === 'boss' ? '#ff6a1a' : '#ef4444'
      ctx.beginPath()
      ctx.arc(ex, ey, e.role === 'boss' ? 4.2 : 2.1, 0, Math.PI * 2)
      ctx.fill()
    })
  }

  // 4) Extraction Shrines (Zone 8)
  const pulse = 0.5 + 0.5 * Math.sin(now * 0.005)
  for (const ex of EXTRACTION_SHRINES) {
    const x = toX(ex.x)
    const y = toY(ex.z)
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
      ctx.fillStyle = discovered ? z.color : '#64748b'
      ctx.fillRect(-4.5, -4.5, 9, 9)
      ctx.restore()

      // Biome label pill
      ctx.font = 'bold 10px sans-serif'
      ctx.textAlign = 'center'
      const label = z.name.split('&')[0].trim()
      const tw = ctx.measureText(label).width
      ctx.fillStyle = 'rgba(22, 24, 32, 0.82)'
      ctx.fillRect(wx - tw / 2 - 5, wy + 10, tw + 10, 15)
      ctx.fillStyle = discovered ? '#f8fafc' : '#94a3b8'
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
}
