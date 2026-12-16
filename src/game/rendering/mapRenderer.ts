import { QUEST_CHAIN } from '@/game/data/quests'
import {
  BRIDGE_L,
  BRIDGES,
  EXTRACTION_SHRINES,
  HOME_POS,
  ROADS,
  SHRINES_OF_POWER,
  TOWN_CENTER,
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

export interface MinimapRenderData {
  river: RiverPoint[]
  resourceNodes: ResourceNode[]
  enemies: EnemyEntity[]
  questIndex: number
  activeEvent: WorldEventInfo | null
  playerX: number
  playerZ: number
  playerYaw: number
}

export interface WorldMapRenderData extends MinimapRenderData {
  selectedZoneId: number
  hoveredZoneId: number
  layers: MapLayerFlags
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

  // 1) Vibrant Stud-UI Biome Base Fills
  mctx.fillStyle = '#3ca33d' // Zone 1: Emerald Meadow & Timberlands
  mctx.fillRect(0, 0, w, h)

  mctx.fillStyle = '#24857e' // Zone 2: Whispering Ruins
  mctx.fillRect(0, toM(-14), toM(-24), h - toM(-14))

  mctx.fillStyle = '#5a6f87' // Zone 3: Ironcrag Highlands
  mctx.fillRect(toM(36), 0, w - toM(36), toM(-16))

  mctx.fillStyle = '#6b2c25' // Zone 4: Ashen Caldera
  mctx.fillRect(toM(-46), 0, toM(36) - toM(-46), toM(-12))

  mctx.fillStyle = '#3c1e66' // Zone 5: The Obsidian Frontier
  mctx.fillRect(0, 0, toM(-46), toM(-14))

  // Soft forest canopy texture blobs (Stud UI chunky organic feel)
  const forestDots: Array<[number, number, number, string]> = [
    [82, 118, 18, 'rgba(26, 94, 34, 0.55)'],
    [125, 65, 22, 'rgba(26, 94, 34, 0.55)'],
    [60, 42, 16, 'rgba(26, 94, 34, 0.5)'],
    [-40, 128, 22, 'rgba(26, 94, 34, 0.55)'],
    [45, 132, 20, 'rgba(26, 94, 34, 0.5)'],
    [-112, 92, 20, 'rgba(18, 84, 78, 0.55)'],
    [-68, 22, 18, 'rgba(18, 84, 78, 0.5)'],
    [-122, -58, 18, 'rgba(34, 14, 62, 0.65)'],
    [118, -42, 16, 'rgba(54, 70, 88, 0.55)'],
  ]
  for (const [fx, fz, fr, col] of forestDots) {
    mctx.fillStyle = col
    mctx.beginPath()
    mctx.arc(toM(fx), toM(fz), fr * scale, 0, Math.PI * 2)
    mctx.fill()
  }

  // 2) Roads with chunky #161820 outline + warm dirt fill
  for (const r of ROADS) {
    mctx.save()
    mctx.translate(toM(r.x), toM(r.z))
    mctx.rotate(-r.rot)
    const rw = Math.max(2.6, r.w * scale)
    const rh = Math.max(2.6, r.h * scale)
    mctx.fillStyle = 'rgba(22, 24, 32, 0.55)'
    mctx.fillRect(-rw / 2 - 1, -rh / 2 - 1, rw + 2, rh + 2)
    mctx.fillStyle = '#d9b982'
    mctx.fillRect(-rw / 2, -rh / 2, rw, rh)
    mctx.restore()
  }

  // 3) Lava Pools in Zone 4 (glowing orange + yellow core)
  for (const [lx, lz] of [
    [-34, -92],
    [22, -96],
  ]) {
    mctx.fillStyle = '#161820'
    mctx.beginPath()
    mctx.arc(toM(lx), toM(lz), 5.2, 0, Math.PI * 2)
    mctx.fill()
    mctx.fillStyle = '#ff6a1a'
    mctx.beginPath()
    mctx.arc(toM(lx), toM(lz), 4, 0, Math.PI * 2)
    mctx.fill()
    mctx.fillStyle = '#ffd624'
    mctx.beginPath()
    mctx.arc(toM(lx), toM(lz), 1.8, 0, Math.PI * 2)
    mctx.fill()
  }

  // 4) Whispering Ruins Temple Moat Ring
  mctx.strokeStyle = '#38bdf8'
  mctx.lineWidth = 2
  mctx.beginPath()
  mctx.arc(toM(-98), toM(56), 14 * scale, 0, Math.PI * 2)
  mctx.stroke()

  // 5) Winding River (chunky #161820 bank + vibrant #2ca4ff water + #7dd3fc center shine)
  mctx.lineJoin = 'round'
  mctx.lineCap = 'round'
  const drawRiverPath = () => {
    mctx.beginPath()
    data.river.forEach((p, i) =>
      i ? mctx.lineTo(toM(p.x), toM(p.z)) : mctx.moveTo(toM(p.x), toM(p.z)),
    )
    mctx.stroke()
  }
  mctx.strokeStyle = '#161820'
  mctx.lineWidth = Math.max(5.5, 10 * scale)
  drawRiverPath()
  mctx.strokeStyle = '#2ca4ff'
  mctx.lineWidth = Math.max(3.6, 7.5 * scale)
  drawRiverPath()
  mctx.strokeStyle = 'rgba(186, 230, 253, 0.55)'
  mctx.lineWidth = Math.max(1.2, 2.2 * scale)
  drawRiverPath()

  // 6) 3 Authored Bridges (chunky #161820 border + plank/stone fill)
  BRIDGES.forEach((b, idx) => {
    mctx.save()
    mctx.translate(toM(b.x), toM(b.z))
    mctx.rotate(-b.rot)
    mctx.fillStyle = '#161820'
    mctx.fillRect(-4.5, -6, 9, 12)
    mctx.fillStyle = idx === 0 ? '#a855f7' : b.style === 'stone' ? '#cbd5e1' : '#f59e0b'
    mctx.fillRect(-3.2, -4.6, 6.4, 9.2)
    mctx.restore()
  })

  // 7) Sunhaven Citadel Keep (Stud UI golden-stone fortress)
  const cx = toM(TOWN_CENTER.x - 24)
  const cy = toM(TOWN_CENTER.z - 24)
  const cw = toM(TOWN_CENTER.x + 24) - cx
  const ch = toM(TOWN_CENTER.z + 24) - cy
  mctx.fillStyle = '#161820'
  mctx.fillRect(cx - 2, cy - 2, cw + 4, ch + 4)
  mctx.fillStyle = '#e0be7b'
  mctx.fillRect(cx, cy, cw, ch)
  mctx.strokeStyle = '#fff3c4'
  mctx.lineWidth = 1.2
  mctx.strokeRect(cx + 1, cy + 1, cw - 2, ch - 2)
  // Corner towers
  mctx.fillStyle = '#161820'
  for (const [tx, ty] of [
    [cx, cy],
    [cx + cw, cy],
    [cx, cy + ch],
    [cx + cw, cy + ch],
  ]) {
    mctx.beginPath()
    mctx.arc(tx, ty, 2.6, 0, Math.PI * 2)
    mctx.fill()
  }

  // Player Home marker (gold square with dark outline)
  mctx.fillStyle = '#161820'
  mctx.fillRect(toM(HOME_POS.x) - 3.5, toM(HOME_POS.z) - 3.5, 7, 7)
  mctx.fillStyle = '#ffd624'
  mctx.fillRect(toM(HOME_POS.x) - 2.3, toM(HOME_POS.z) - 2.3, 4.6, 4.6)

  // 8) Shrines of Power (Gold diamonds) & Extraction Shrines (Pulsing Teal Beacons)
  for (const sh of SHRINES_OF_POWER) {
    const sx = toM(sh.x)
    const sy = toM(sh.z)
    mctx.save()
    mctx.translate(sx, sy)
    mctx.rotate(Math.PI / 4)
    mctx.fillStyle = '#161820'
    mctx.fillRect(-3.2, -3.2, 6.4, 6.4)
    mctx.fillStyle = '#ffd624'
    mctx.fillRect(-2.1, -2.1, 4.2, 4.2)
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
    mctx.arc(exX, exY, 3.2, 0, Math.PI * 2)
    mctx.fill()
    mctx.fillStyle = '#2dd4bf'
    mctx.beginPath()
    mctx.arc(exX, exY, 2.2, 0, Math.PI * 2)
    mctx.fill()
  }

  // 9) Resource Nodes (Mythril / Rune / Astral Ore)
  data.resourceNodes.forEach((n) => {
    if (!n.alive) return
    if (n.kind === 'mythril' || n.kind === 'rune' || n.kind === 'astralOre') {
      const nx = toM(n.x)
      const ny = toM(n.z)
      mctx.fillStyle = '#161820'
      mctx.fillRect(nx - 2.3, ny - 2.3, 4.6, 4.6)
      mctx.fillStyle =
        n.kind === 'astralOre' ? '#e879f9' : n.kind === 'mythril' ? '#60a5fa' : '#38bdf8'
      mctx.fillRect(nx - 1.5, ny - 1.5, 3, 3)
    }
  })

  // 10) Active Quest & World Event Pulsing Beacons
  const activeQ = QUEST_CHAIN[data.questIndex]
  if (activeQ && ZONES[activeQ.zoneId]) {
    const qz = ZONES[activeQ.zoneId]
    mctx.strokeStyle = '#ffd624'
    mctx.lineWidth = 2
    mctx.beginPath()
    mctx.arc(toM(qz.spawn.x), toM(qz.spawn.z), 6 + Math.sin(now * 0.006) * 2.5, 0, Math.PI * 2)
    mctx.stroke()
  }
  if (data.activeEvent) {
    mctx.strokeStyle = '#38bdf8'
    mctx.lineWidth = 2.2
    mctx.beginPath()
    mctx.arc(
      toM(data.activeEvent.x),
      toM(data.activeEvent.z),
      6 + Math.sin(now * 0.01) * 3,
      0,
      Math.PI * 2,
    )
    mctx.stroke()
  }

  // 11) Enemies (Chunky #161820 outlines; Bosses get gold halo)
  data.enemies.forEach((e) => {
    if (e.dead) return
    const ex = toM(e.x)
    const ey = toM(e.z)
    const isBoss = e.role === 'boss'
    const r = e.type === 'wyvern' ? 5.5 : isBoss ? 4.2 : 2.3
    if (isBoss) {
      mctx.strokeStyle = '#ffd624'
      mctx.lineWidth = 1.6
      mctx.beginPath()
      mctx.arc(ex, ey, r + 2, 0, Math.PI * 2)
      mctx.stroke()
    }
    mctx.fillStyle = '#161820'
    mctx.beginPath()
    mctx.arc(ex, ey, r + 1.1, 0, Math.PI * 2)
    mctx.fill()
    mctx.fillStyle =
      e.type === 'wyvern'
        ? '#ff3b5c'
        : isBoss
          ? '#ffa629'
          : e.type === 'void_wraith'
            ? '#c084fc'
            : '#ff4769'
    mctx.beginPath()
    mctx.arc(ex, ey, r, 0, Math.PI * 2)
    mctx.fill()
  })

  // 12) Player Chevron + Translucent View Cone
  const px = toM(data.playerX)
  const py = toM(data.playerZ)
  mctx.save()
  mctx.translate(px, py)
  mctx.rotate(Math.atan2(Math.sin(data.playerYaw), -Math.cos(data.playerYaw)))
  // Soft sight cone
  mctx.fillStyle = 'rgba(255, 255, 255, 0.18)'
  mctx.beginPath()
  mctx.moveTo(0, 0)
  mctx.arc(0, 0, 16, -Math.PI / 2 - 0.52, -Math.PI / 2 + 0.52)
  mctx.closePath()
  mctx.fill()
  // Crisp white + gold Stud player arrow
  mctx.fillStyle = '#ffffff'
  mctx.strokeStyle = '#161820'
  mctx.lineWidth = 2.2
  mctx.beginPath()
  mctx.moveTo(0, -7.5)
  mctx.lineTo(5.2, 5.5)
  mctx.lineTo(0, 2.5)
  mctx.lineTo(-5.2, 5.5)
  mctx.closePath()
  mctx.fill()
  mctx.stroke()
  mctx.restore()

  // Subtle top glossy arc inside circular radar
  const sheen = mctx.createLinearGradient(0, 0, 0, h * 0.45)
  sheen.addColorStop(0, 'rgba(255,255,255,0.16)')
  sheen.addColorStop(1, 'rgba(255,255,255,0)')
  mctx.fillStyle = sheen
  mctx.fillRect(0, 0, w, h * 0.45)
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

  // 1. Aged Parchment Base
  const bgGrad = ctx.createRadialGradient(W * 0.5, H * 0.5, W * 0.1, W * 0.5, H * 0.5, W * 0.72)
  bgGrad.addColorStop(0, '#d7c5a0')
  bgGrad.addColorStop(0.68, '#bfa97e')
  bgGrad.addColorStop(1, '#8c744e')
  ctx.fillStyle = bgGrad
  ctx.fillRect(0, 0, W, H)

  // 2. Watercolor Biome Washes
  ctx.save()
  ctx.fillStyle = 'rgba(72, 114, 62, 0.28)'
  ctx.beginPath()
  ctx.ellipse(toX(30), toY(28), 165, 130, -0.2, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = 'rgba(54, 108, 104, 0.30)'
  ctx.beginPath()
  ctx.ellipse(toX(-42), toY(18), 115, 135, 0.15, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = 'rgba(78, 92, 106, 0.34)'
  ctx.beginPath()
  ctx.ellipse(toX(40), toY(-32), 125, 110, 0.1, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = 'rgba(116, 48, 46, 0.36)'
  ctx.beginPath()
  ctx.ellipse(toX(-24), toY(-44), 135, 95, -0.1, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  // 3. Cartographic Grid
  ctx.strokeStyle = 'rgba(58, 42, 24, 0.12)'
  ctx.lineWidth = 1
  for (let i = 1; i < 6; i++) {
    const p = (W / 6) * i
    ctx.beginPath()
    ctx.moveTo(p, 0)
    ctx.lineTo(p, H)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(0, p)
    ctx.lineTo(W, p)
    ctx.stroke()
  }

  // 4. River & Bridges
  const riverPath = () => {
    ctx.beginPath()
    data.river.forEach((p, i) =>
      i ? ctx.lineTo(toX(p.x), toY(p.z)) : ctx.moveTo(toX(p.x), toY(p.z)),
    )
  }
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  riverPath()
  ctx.strokeStyle = 'rgba(38, 68, 82, 0.75)'
  ctx.lineWidth = (8.5 / (WORLD_HALF * 2)) * W
  ctx.stroke()
  riverPath()
  ctx.strokeStyle = 'rgba(58, 112, 132, 0.9)'
  ctx.lineWidth = (7 / (WORLD_HALF * 2)) * W
  ctx.stroke()

  ctx.fillStyle = '#c8b28b'
  ctx.strokeStyle = '#3d2c19'
  ctx.lineWidth = 1.5
  BRIDGES.forEach((b) => {
    const bh = (BRIDGE_L / (WORLD_HALF * 2)) * H
    ctx.fillRect(toX(b.x) - 10, toY(b.z) - bh / 2, 20, bh)
    ctx.strokeRect(toX(b.x) - 10, toY(b.z) - bh / 2, 20, bh)
  })

  // 5. Dotted Frontier Roads
  ctx.save()
  ctx.setLineDash([4, 5])
  ctx.strokeStyle = 'rgba(72, 50, 26, 0.55)'
  ctx.lineWidth = 2
  const hubX = toX(0)
  const hubY = toY(40)
  ZONES.slice(1).forEach((z) => {
    ctx.beginPath()
    ctx.moveTo(hubX, hubY)
    ctx.lineTo(toX(z.spawn.x), toY(z.spawn.z))
    ctx.stroke()
  })
  ctx.restore()

  // 6. Sunhaven Citadel Stone Walls
  const cLeft = toX(-18)
  const cRight = toX(18)
  const cTop = toY(23)
  const cBot = toY(57)
  ctx.fillStyle = 'rgba(182, 154, 108, 0.65)'
  ctx.fillRect(cLeft, cTop, cRight - cLeft, cBot - cTop)
  ctx.strokeStyle = '#3f2e1c'
  ctx.lineWidth = 2.5
  ctx.strokeRect(cLeft, cTop, cRight - cLeft, cBot - cTop)

  // 7. Decorative Peaks & Crater
  ctx.strokeStyle = 'rgba(54, 38, 22, 0.55)'
  ctx.lineWidth = 1.4
  ;[
    [34, -46],
    [48, -38],
    [52, -16],
    [28, -28],
  ].forEach(([mx, mz]) => {
    const px = toX(mx)
    const py = toY(mz)
    ctx.beginPath()
    ctx.moveTo(px - 8, py + 5)
    ctx.lineTo(px, py - 7)
    ctx.lineTo(px + 8, py + 5)
    ctx.stroke()
  })
  const vx = toX(-14)
  const vy = toY(-45)
  ctx.strokeStyle = 'rgba(130, 32, 28, 0.6)'
  ctx.beginPath()
  ctx.arc(vx, vy, 22, 0, Math.PI * 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(vx, vy, 12, 0, Math.PI * 2)
  ctx.stroke()

  // 8. Resource Nodes Layer
  if (data.layers.resources) {
    data.resourceNodes.forEach((n) => {
      if (!n.alive) return
      if (n.kind === 'mythril' || n.kind === 'rune') {
        const px = toX(n.x)
        const py = toY(n.z)
        ctx.fillStyle = n.kind === 'mythril' ? '#1d4ed8' : '#0e7490'
        ctx.beginPath()
        ctx.moveTo(px, py - 4)
        ctx.lineTo(px + 3.5, py)
        ctx.lineTo(px, py + 4)
        ctx.lineTo(px - 3.5, py)
        ctx.closePath()
        ctx.fill()
        ctx.strokeStyle = '#e0f2fe'
        ctx.lineWidth = 1
        ctx.stroke()
      }
    })
  }

  // 9. Enemies Layer
  if (data.layers.enemies) {
    data.enemies.forEach((e) => {
      if (e.dead) return
      const px = toX(e.x)
      const py = toY(e.z)
      ctx.fillStyle = e.type === 'wyvern' ? '#991b1b' : '#b91c1c'
      ctx.beginPath()
      ctx.arc(px, py, e.type === 'wyvern' ? 9 : 2.8, 0, Math.PI * 2)
      ctx.fill()
      if (e.type === 'wyvern') {
        ctx.strokeStyle = '#fde68a'
        ctx.lineWidth = 1.5
        ctx.stroke()
      }
    })
  }

  // 10. World Event Beacon
  if (data.activeEvent) {
    const ex = toX(data.activeEvent.x)
    const ey = toY(data.activeEvent.z)
    ctx.strokeStyle = '#0369a1'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.arc(ex, ey, 14, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = '#38bdf8'
    ctx.beginPath()
    ctx.arc(ex, ey, 4.5, 0, Math.PI * 2)
    ctx.fill()
  }

  // 11. Active Quest Target Ring
  const activeQ = QUEST_CHAIN[data.questIndex]
  if (activeQ && ZONES[activeQ.zoneId]) {
    const qz = ZONES[activeQ.zoneId]
    ctx.save()
    ctx.setLineDash([4, 3])
    ctx.strokeStyle = '#92400e'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(toX(qz.spawn.x), toY(qz.spawn.z), 20, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }

  // 12. Interactive Waypoint Pins
  if (data.layers.waypoints) {
    ZONES.forEach((z) => {
      const px = toX(z.spawn.x)
      const py = toY(z.spawn.z)
      const isSel = z.id === data.selectedZoneId
      const isHov = z.id === data.hoveredZoneId

      if (isSel || isHov) {
        ctx.strokeStyle = isSel ? '#78350f' : 'rgba(120, 53, 15, 0.5)'
        ctx.lineWidth = isSel ? 2.5 : 1.5
        ctx.beginPath()
        ctx.arc(px, py, 14, 0, Math.PI * 2)
        ctx.stroke()
      }

      ctx.fillStyle = isSel ? '#f59e0b' : '#261d14'
      ctx.strokeStyle = isSel ? '#fef3c7' : '#d4b47c'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(px, py - 8)
      ctx.lineTo(px + 8, py)
      ctx.lineTo(px, py + 8)
      ctx.lineTo(px - 8, py)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()

      ctx.fillStyle = z.color
      ctx.beginPath()
      ctx.arc(px, py, 2.8, 0, Math.PI * 2)
      ctx.fill()

      ctx.font = '700 11px Cinzel, serif'
      ctx.textAlign = 'center'
      const label = z.name.toUpperCase()
      const tw = ctx.measureText(label).width
      ctx.fillStyle = 'rgba(26, 20, 14, 0.82)'
      ctx.fillRect(px - tw / 2 - 6, py + 12, tw + 12, 16)
      ctx.strokeStyle = isSel ? '#e7c986' : 'rgba(184, 152, 98, 0.45)'
      ctx.lineWidth = 1
      ctx.strokeRect(px - tw / 2 - 6, py + 12, tw + 12, 16)
      ctx.fillStyle = isSel ? '#fde68a' : '#efe3cc'
      ctx.fillText(label, px, py + 23.5)
    })
  }

  // 13. Player Marker
  const plX = toX(data.playerX)
  const plY = toY(data.playerZ)
  ctx.save()
  ctx.translate(plX, plY)
  ctx.rotate(Math.atan2(Math.sin(data.playerYaw), -Math.cos(data.playerYaw)))
  ctx.fillStyle = '#ffffff'
  ctx.strokeStyle = '#14110e'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(0, -8)
  ctx.lineTo(6, 6)
  ctx.lineTo(0, 3)
  ctx.lineTo(-6, 6)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.restore()

  // 14. Compass Rose
  const rx = 44
  const ry = H - 44
  ctx.save()
  ctx.translate(rx, ry)
  ctx.strokeStyle = 'rgba(48, 34, 20, 0.55)'
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.arc(0, 0, 18, 0, Math.PI * 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(0, -24)
  ctx.lineTo(0, 24)
  ctx.moveTo(-24, 0)
  ctx.lineTo(24, 0)
  ctx.stroke()
  ctx.fillStyle = '#3a2714'
  ctx.font = '800 10px Cinzel, serif'
  ctx.textAlign = 'center'
  ctx.fillText('N', 0, -27)
  ctx.restore()

  // 15. Inner Ink Border
  ctx.strokeStyle = 'rgba(48, 34, 20, 0.65)'
  ctx.lineWidth = 2
  ctx.strokeRect(6, 6, W - 12, H - 12)
}
