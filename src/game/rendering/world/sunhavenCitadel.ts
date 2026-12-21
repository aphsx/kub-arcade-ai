import * as THREE from 'three'
import { fitToBounds } from '@/game/assets/assetLoader'
import type { TownV2AssetKey } from '@/game/assets/assetManifest'
import { TOWN_CENTER, TOWN_OFFSET_Z } from '@/game/data/zones'
import type { ModalId } from '@/game/types'
import { getTerrainHeight } from '@/game/world/Heightmap'
import {
  getLandmarkInteractWorldPos,
  getLandmarkLabelWorldPos,
  getSunhavenLandmark,
  SUNHAVEN_CAMPFIRE_POS,
  SUNHAVEN_CITADEL,
  type SunhavenLandmark,
  type SunhavenLandmarkId,
} from '@/game/world/town/sunhavenLandmarks'
import type { WorldBuilderContext } from './biomes'
import { createKitTownMaterials } from './kitMaterials'
import { buildMedievalKitHouse, type KitCloner } from './medievalHouse'

// =============================================================================
// 1. DETERMINISTIC NOISE & PROTOTYPE PROCEDURAL TEXTURES (1:1 MATCH)
// =============================================================================

function hash2D(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123
  return n - Math.floor(n)
}

function valueNoise(x: number, y: number): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const ux = fx * fx * (3 - 2 * fx)
  const uy = fy * fy * (3 - 2 * fy)
  const a = hash2D(ix, iy)
  const b = hash2D(ix + 1, iy)
  const c = hash2D(ix, iy + 1)
  const d = hash2D(ix + 1, iy + 1)
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
}

function fbm(x: number, y: number): number {
  return (
    valueNoise(x, y) * 0.55 +
    valueNoise(x * 2.1, y * 2.1) * 0.3 +
    valueNoise(x * 4.3, y * 4.3) * 0.15
  )
}

function distToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax
  const dy = by - ay
  const lenSq = dx * dx + dy * dy
  let t = lenSq > 0 ? ((px - ax) * dx + (py - ay) * dy) / lenSq : 0
  t = Math.max(0, Math.min(1, t))
  const cx = ax + t * dx
  const cy = ay + t * dy
  return Math.hypot(px - cx, py - cy)
}

let cachedTownStoneTex: THREE.CanvasTexture | null = null
function getPrototypeTownStoneTexture(): THREE.CanvasTexture {
  if (cachedTownStoneTex) return cachedTownStoneTex

  const size = 1024
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    const fallback = new THREE.CanvasTexture(canvas)
    cachedTownStoneTex = fallback
    return fallback
  }

  const lm = (id: SunhavenLandmarkId) => getSunhavenLandmark(id)
  const rel = (x: number, z: number): [number, number] => [x - TOWN_CENTER.x, z - TOWN_CENTER.z]
  const gN = SUNHAVEN_CITADEL.gates[0]
  const gE = SUNHAVEN_CITADEL.gates[1]
  const gS = SUNHAVEN_CITADEL.gates[2]
  const storage = rel(lm('storage_house').x, lm('storage_house').z)
  const forge = rel(lm('forge').x, lm('forge').z)
  const market = rel(lm('market').x, lm('market').z)
  const rift = rel(lm('rift_portal').x, lm('rift_portal').z)
  const guild = rel(lm('guild_house').x, lm('guild_house').z)
  const camp = rel(SUNHAVEN_CAMPFIRE_POS.x, SUNHAVEN_CAMPFIRE_POS.z)

  const walkways: Array<[number, number, number, number]> = [
    [0, 0, gN.x, gN.z],
    [0, 0, gE.x, gE.z],
    [0, 0, gS.x, gS.z],
    [0, 0, storage[0], storage[1]],
    [0, 0, forge[0], forge[1]],
    [0, 0, market[0], market[1]],
    [0, 0, rift[0], rift[1]],
    [0, 0, guild[0], guild[1]],
    [gS.x, gS.z, camp[0], camp[1]],
  ]

  const wallVerts = SUNHAVEN_CITADEL.polygonVerts
  const img = ctx.createImageData(size, size)
  const data = img.data

  for (let py = 0; py < size; py++) {
    const wz = (py / size) * 60 - 30
    for (let px = 0; px < size; px++) {
      const wx = (px / size) * 60 - 30
      const distCenter = Math.hypot(wx, wz)

      const nLarge = fbm(wx * 0.08 + 10, wz * 0.08 + 10)
      const nMed = fbm(wx * 0.28 + 3, wz * 0.28 + 7)
      const nFine = hash2D(px * 0.5, py * 0.5)

      let minWallDist = 999
      for (let i = 0; i < wallVerts.length; i++) {
        const a = wallVerts[i]
        const b = wallVerts[(i + 1) % wallVerts.length]
        const d = distToSegment(wx, wz, a.x, a.z, b.x, b.z)
        if (d < minWallDist) minWallDist = d
      }

      let minRoadDist = 999
      for (const seg of walkways) {
        const d = distToSegment(wx, wz, seg[0], seg[1], seg[2], seg[3])
        if (d < minRoadDist) minRoadDist = d
      }

      const warpX = wx + (nMed - 0.5) * 0.55
      const warpZ = wz + (nLarge - 0.5) * 0.55

      let r: number
      let g: number
      let b: number
      let mortar = 0

      if (distCenter < 5.95) {
        const angle = Math.atan2(wz, wx)
        const ring = Math.floor(distCenter / 1.15)
        const sectors = Math.max(8, Math.floor((ring + 1) * 7))
        const ringF = (distCenter / 1.15) % 1
        const angF = (((angle + Math.PI) / (Math.PI * 2)) * sectors + (ring % 2) * 0.5) % 1
        const edge = Math.min(ringF, 1 - ringF, angF * 0.8, (1 - angF) * 0.8)
        mortar = edge < 0.065 ? 1 : 0

        const tileId = hash2D(
          ring * 13.7,
          Math.floor(((angle + Math.PI) / (Math.PI * 2)) * sectors),
        )
        const shade = 0.92 + tileId * 0.14 + (nLarge - 0.5) * 0.08
        r = 166 * shade
        g = 160 * shade
        b = 148 * shade
      } else {
        const rowH = 1.05
        const row = Math.floor(warpZ / rowH)
        const colW = 1.35 + (hash2D(row, 1.3) - 0.5) * 0.35
        const col = Math.floor((warpX + (row % 2) * 0.65) / colW)
        const fx = (warpX + (row % 2) * 0.65) / colW - col
        const fz = warpZ / rowH - row
        const edge = Math.min(fx, 1 - fx, fz, 1 - fz)
        mortar = edge < 0.075 ? 1 : 0

        const stoneVar = hash2D(col * 3.1, row * 7.7)
        const baseShade = 0.84 + stoneVar * 0.2 + (nLarge - 0.5) * 0.16

        const roadBlend = Math.max(0, Math.min(1, 1 - (minRoadDist - 1.3) / 1.3))
        const warmR = 152
        const warmG = 141
        const warmB = 126
        const coolR = 132
        const coolG = 130
        const coolB = 124

        r = (coolR + (warmR - coolR) * roadBlend) * baseShade
        g = (coolG + (warmG - coolG) * roadBlend) * baseShade
        b = (coolB + (warmB - coolB) * roadBlend) * baseShade
      }

      if (minWallDist < 3.6) {
        const grime = Math.max(0, 1 - minWallDist / 3.6) * (0.55 + nMed * 0.45)
        r = r * (1 - grime * 0.32) + 74 * grime * 0.32
        g = g * (1 - grime * 0.32) + 68 * grime * 0.32
        b = b * (1 - grime * 0.35) + 56 * grime * 0.35
      }

      if (mortar) {
        r *= 0.62
        g *= 0.6
        b *= 0.57
      }

      const grain = (nFine - 0.5) * 9
      const idx = (py * size + px) * 4
      data[idx] = Math.max(0, Math.min(255, r + grain))
      data[idx + 1] = Math.max(0, Math.min(255, g + grain))
      data[idx + 2] = Math.max(0, Math.min(255, b + grain))
      data[idx + 3] = 255
    }
  }

  ctx.putImageData(img, 0, 0)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  cachedTownStoneTex = tex
  return tex
}

let cachedGlowSpriteTex: THREE.CanvasTexture | null = null
function getGlowSpriteTexture(): THREE.CanvasTexture {
  if (cachedGlowSpriteTex) return cachedGlowSpriteTex
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2)
    grad.addColorStop(0, 'rgba(255, 240, 185, 0.95)')
    grad.addColorStop(0.35, 'rgba(255, 165, 60, 0.55)')
    grad.addColorStop(1, 'rgba(255, 120, 20, 0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  cachedGlowSpriteTex = tex
  return tex
}

let cachedDirtPatchTex: THREE.CanvasTexture | null = null
function getDirtPatchTexture(): THREE.CanvasTexture {
  if (cachedDirtPatchTex) return cachedDirtPatchTex
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.12,
      size / 2,
      size / 2,
      size * 0.5,
    )
    grad.addColorStop(0, 'rgba(138, 112, 80, 0.95)')
    grad.addColorStop(0.55, 'rgba(128, 104, 74, 0.72)')
    grad.addColorStop(0.85, 'rgba(110, 94, 65, 0.25)')
    grad.addColorStop(1, 'rgba(92, 138, 62, 0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)

    for (let i = 0; i < 350; i++) {
      const ang = hash2D(i, 5.2) * Math.PI * 2
      const rad = Math.sqrt(hash2D(i, 6.4)) * size * 0.42
      const x = size / 2 + Math.cos(ang) * rad
      const y = size / 2 + Math.sin(ang) * rad
      const rr = 1.5 + hash2D(i, 7.1) * 3.5
      ctx.fillStyle =
        hash2D(i, 8.3) > 0.5 ? 'rgba(165, 146, 118, 0.45)' : 'rgba(90, 74, 52, 0.45)'
      ctx.beginPath()
      ctx.arc(x, y, rr, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  cachedDirtPatchTex = tex
  return tex
}

function addGlowSprite(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  scale = 1.0,
  tint = 0xffbb66,
): void {
  const mat = new THREE.SpriteMaterial({
    map: getGlowSpriteTexture(),
    color: tint,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  const sp = new THREE.Sprite(mat)
  sp.position.set(x, y, z)
  sp.scale.set(scale, scale, 1)
  parent.add(sp)
}

/**
 * Loads an optional `TownV2AssetKey` via `ctx.loadTownModel` (if the user dropped
 * the CC0 `.glb` packs) and normalizes via `fitToBounds`; otherwise builds the
 * exact 3D prototype diorama geometry.
 */
function buildTownV2OrPrototype(
  ctx: WorldBuilderContext,
  key: TownV2AssetKey,
  targetW: number,
  targetH: number,
  targetD: number,
  prototypeBuilder: () => THREE.Object3D,
  tintHex?: number,
): THREE.Group {
  const wrapper = new THREE.Group()
  // Only override prototype geometry when an actual Town v2 pack asset is loaded (not built-in fallback)
  const loaded = ctx.loadTownModel?.(key, tintHex)
  if (loaded && loaded.userData.__isTownV2Native) {
    wrapper.add(loaded)
    fitToBounds(wrapper, targetW, targetH, targetD)
    return wrapper
  }
  wrapper.add(prototypeBuilder())
  return wrapper
}

// =============================================================================
// 2. EXACT 7-SIDED STONE TOWN FLOOR (100% MATCH TO PROTOTYPE)
// =============================================================================

export function buildSunhavenFloorMesh(_ctx: WorldBuilderContext): THREE.Mesh {
  const shape = new THREE.Shape()
  SUNHAVEN_CITADEL.polygonVerts.forEach((v, i) => {
    if (i === 0) shape.moveTo(v.x, -v.z)
    else shape.lineTo(v.x, -v.z)
  })
  shape.closePath()

  const geo = new THREE.ShapeGeometry(shape)
  const posAttr = geo.attributes.position
  const uvAttr = geo.attributes.uv
  for (let i = 0; i < posAttr.count; i++) {
    const lx = posAttr.getX(i)
    const lz = -posAttr.getY(i)
    uvAttr.setXY(i, (lx + 30) / 60, 1 - (lz + 30) / 60)
  }
  uvAttr.needsUpdate = true

  const mat = new THREE.MeshStandardMaterial({
    map: getPrototypeTownStoneTexture(),
    roughness: 0.9,
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.rotation.x = -Math.PI / 2
  mesh.position.set(TOWN_CENTER.x, 0.03, TOWN_CENTER.z)
  mesh.receiveShadow = true
  return mesh
}

// =============================================================================
// 3. PROTOTYPE HALF-TIMBERED MEDIEVAL HOUSE FACTORY (1:1 SILHOUETTE)
// =============================================================================

/** Set while Sunhaven is being built so house factories can use the village kit. */
let activeKitCloner: KitCloner | null = null
let kitHouseSeed = 0

function createPrototypeHalfTimberHouse(
  w: number,
  d: number,
  wallH: number,
  roofH: number,
  roofHex: number,
  mats: {
    stoneDark: THREE.Material
    plaster: THREE.Material
    wood: THREE.Material
    woodDark: THREE.Material
  },
): THREE.Group {
  // Hand-painted modular house from the CC0 Quaternius Medieval Village MegaKit when loaded
  if (activeKitCloner) {
    const kitHouse = buildMedievalKitHouse(activeKitCloner, {
      width: w,
      depth: d,
      height: 0.35 + wallH + roofH,
      roofHex,
      seed: kitHouseSeed++,
    })
    if (kitHouse) return kitHouse
  }

  const g = new THREE.Group()
  const roofMat = new THREE.MeshStandardMaterial({ color: roofHex, roughness: 0.78 })

  // Tight warm-stone plinth foundation (+0.3u around house walls)
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.35, d + 0.3), mats.stoneDark)
  plinth.position.y = 0.175
  plinth.receiveShadow = true
  g.add(plinth)

  // Cream plaster walls
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, d), mats.plaster)
  body.position.y = 0.35 + wallH / 2
  body.castShadow = true
  body.receiveShadow = true
  g.add(body)

  // Half-timber corner posts + mid horizontal beam
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, wallH, 0.24), mats.woodDark)
      post.position.set(sx * (w / 2 - 0.05), 0.35 + wallH / 2, sz * (d / 2 - 0.05))
      g.add(post)
    }
  }
  const belt = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.18, d + 0.08), mats.woodDark)
  belt.position.y = 0.35 + wallH - 0.1
  g.add(belt)

  // Front wooden door
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.75, 0.14), mats.wood)
  door.position.set(0, 0.35 + 0.875, d / 2 + 0.04)
  g.add(door)

  // Warm glowing amber windows (front + sides)
  const winMat = new THREE.MeshStandardMaterial({
    color: 0xfde68a,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.75,
  })
  for (const sx of [-1, 1]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.14), winMat)
    win.position.set(sx * (w * 0.29), 0.35 + wallH * 0.56, d / 2 + 0.04)
    g.add(win)
  }
  for (const sx of [-1, 1]) {
    const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.7, 0.7), winMat)
    sideWin.position.set(sx * (w / 2 + 0.04), 0.35 + wallH * 0.56, 0)
    g.add(sideWin)
  }

  // Pitched Gable Roof (exact prototype prism silhouette)
  const roofShape = new THREE.Shape()
  roofShape.moveTo(-(w / 2 + 0.38), 0)
  roofShape.lineTo(w / 2 + 0.38, 0)
  roofShape.lineTo(0, roofH)
  roofShape.closePath()

  const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: d + 0.65, bevelEnabled: false })
  roofGeo.translate(0, 0, -(d + 0.65) / 2)
  const roof = new THREE.Mesh(roofGeo, roofMat)
  roof.position.y = 0.35 + wallH
  roof.castShadow = true
  roof.receiveShadow = true
  g.add(roof)

  // Stone chimney
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.7, roofH + 0.85, 0.7), mats.stoneDark)
  chimney.position.set(w * 0.28, 0.35 + wallH + roofH * 0.45, -d * 0.15)
  chimney.castShadow = true
  g.add(chimney)

  return g
}

// =============================================================================
// 4. MAIN SUNHAVEN CITADEL BUILDER (1:1 PROTOTYPE PROPORTIONS & LAYOUT)
// =============================================================================

export function buildSunhavenCitadelV2(rawCtx: WorldBuilderContext): void {
  activeKitCloner = rawCtx.cloneAsset
  kitHouseSeed = 0
  const townRoot = new THREE.Group()
  townRoot.name = 'sunhaven_citadel_root'
  townRoot.position.set(0, 0, TOWN_OFFSET_Z)
  rawCtx.scene.add(townRoot)

  const ctx: WorldBuilderContext = {
    ...rawCtx,
    scene: townRoot as unknown as THREE.Scene,
    addObstacle: (x, z, r) => rawCtx.addObstacle(x, z + TOWN_OFFSET_Z, r),
    registerWorldLabel: (opts) =>
      rawCtx.registerWorldLabel({
        ...opts,
        pos: new THREE.Vector3(opts.pos.x, opts.pos.y, opts.pos.z + TOWN_OFFSET_Z),
        interactPos: opts.interactPos
          ? new THREE.Vector3(
              opts.interactPos.x,
              opts.interactPos.y,
              opts.interactPos.z + TOWN_OFFSET_Z,
            )
          : opts.interactPos,
      }),
  }

  const cx = TOWN_CENTER.x
  const cz = TOWN_CENTER.z - TOWN_OFFSET_Z

  // Uniform prototype scale multiplier (1.14x gives natural proportions with the in-game player
  // while keeping exact prototype spacing inside the 7-sided fortress polygon).
  const P = 1.14

  const lmLocal = (l: SunhavenLandmark) => ({ x: l.x, z: l.z - TOWN_OFFSET_Z })
  const lmLabelPos = (l: SunhavenLandmark) => {
    const p = getLandmarkLabelWorldPos(l)
    return new THREE.Vector3(p.x, p.y, p.z - TOWN_OFFSET_Z)
  }
  const lmInteractPos = (l: SunhavenLandmark) => {
    const p = getLandmarkInteractWorldPos(l)
    return new THREE.Vector3(p.x, 0, p.z - TOWN_OFFSET_Z)
  }
  const registerLandmark = (
    l: SunhavenLandmark,
    opts?: { hitRoot?: THREE.Object3D | null; onInteract?: (() => void) | null },
  ): void => {
    if (l.decorative || !l.label) return
    const onInteract =
      opts?.onInteract !== undefined
        ? opts.onInteract
        : l.modal
          ? () => ctx.openModal(l.modal as ModalId)
          : l.interact === 'rift'
            ? () => ctx.onRiftInteract?.()
            : null
    ctx.registerWorldLabel({
      kind: l.kind,
      title: l.label,
      action: l.action,
      hotkey: l.hotkey,
      pos: lmLabelPos(l),
      interactPos: lmInteractPos(l),
      radius: l.interactRadius,
      softRadius: l.softRadius,
      clickRadius: l.clickRadius,
      hitRoot: opts?.hitRoot ?? null,
      onInteract,
    })
  }

  // Exact prototype cohesive material palette
  const mat = {
    stoneWall: new THREE.MeshStandardMaterial({ color: 0xd7c8ab, roughness: 0.88 }),
    stoneDark: new THREE.MeshStandardMaterial({ color: 0x7d828a, roughness: 0.9 }),
    stoneLight: new THREE.MeshStandardMaterial({ color: 0xb4afa4, roughness: 0.85 }),
    stoneCap: new THREE.MeshStandardMaterial({ color: 0xc4b89e, roughness: 0.82 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x6b472d, roughness: 0.85 }),
    woodDark: new THREE.MeshStandardMaterial({ color: 0x4a3120, roughness: 0.88 }),
    plaster: new THREE.MeshStandardMaterial({ color: 0xebe2cf, roughness: 0.9 }),
    iron: new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.5, metalness: 0.65 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.35, metalness: 0.75 }),
    towerRoof: new THREE.MeshStandardMaterial({ color: 0x3b5984, roughness: 0.75 }),
    water: new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.55,
      roughness: 0.2,
      transparent: true,
      opacity: 0.88,
    }),
    ember: new THREE.MeshStandardMaterial({
      color: 0xff7a24,
      emissive: 0xff5500,
      emissiveIntensity: 1.8,
      roughness: 0.4,
    }),
    purpleGlow: new THREE.MeshStandardMaterial({
      color: 0xc084fc,
      emissive: 0x9333ea,
      emissiveIntensity: 1.6,
      roughness: 0.3,
    }),
    cyanGlow: new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.4,
      roughness: 0.3,
    }),
    bannerRed: new THREE.MeshStandardMaterial({
      color: 0xb83b36,
      roughness: 0.8,
      side: THREE.DoubleSide,
    }),
    bannerBlue: new THREE.MeshStandardMaterial({
      color: 0x2e5b88,
      roughness: 0.8,
      side: THREE.DoubleSide,
    }),
    rock: new THREE.MeshStandardMaterial({ color: 0x7c8085, roughness: 0.92, flatShading: true }),
  }

  // Hand-painted CC0 village-kit textures for all procedural town masonry & timber
  const kitMats = createKitTownMaterials(rawCtx.cloneAsset)
  if (kitMats) Object.assign(mat, kitMats)
  const useKitLook = kitMats !== null

  const dirtDecalMat = new THREE.MeshStandardMaterial({
    map: getDirtPatchTexture(),
    transparent: true,
    roughness: 0.95,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  })

  const townBox = (
    w: number,
    h: number,
    d: number,
    m: THREE.Material,
    x: number,
    y: number,
    z: number,
    opts?: { rotX?: number; rotY?: number; rotZ?: number; shadow?: boolean },
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
    mesh.position.set(x, y, z)
    if (opts?.rotX) mesh.rotation.x = opts.rotX
    if (opts?.rotY) mesh.rotation.y = opts.rotY
    if (opts?.rotZ) mesh.rotation.z = opts.rotZ
    mesh.castShadow = opts?.shadow !== false
    mesh.receiveShadow = true
    return mesh
  }

  // Strict PointLight cap (<= 5 dynamic lights inside Sunhaven Citadel)
  let townPointLightCount = 0
  const MAX_TOWN_POINT_LIGHTS = 5
  const addCappedTownLight = (
    parent: THREE.Object3D,
    color: number | string,
    intensity: number,
    distance: number,
    x: number,
    y: number,
    z: number,
    phase = 0,
  ): THREE.PointLight | null => {
    if (townPointLightCount >= MAX_TOWN_POINT_LIGHTS) return null
    townPointLightCount += 1
    const l = new THREE.PointLight(color, intensity, distance)
    l.position.set(x, y, z)
    l.userData.baseI = intensity
    parent.add(l)
    ctx.animatedProps.push({ mesh: l, kind: 'light', phase })
    return l
  }

  const createInteractRing = (radius: number, colorHex: string): THREE.Mesh => {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius - 0.16, radius, 32),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }),
    )
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.055
    return ring
  }

  const createTorch = (x: number, y: number, z: number, scale = 1): THREE.Group => {
    const g = new THREE.Group()
    const stick = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06 * scale, 0.08 * scale, 0.7 * scale, 6),
      mat.woodDark,
    )
    stick.position.y = 0.35 * scale
    g.add(stick)
    const flame = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18 * scale, 0), mat.ember)
    flame.position.y = 0.78 * scale
    g.add(flame)
    addGlowSprite(g, 0, 0.85 * scale, 0, 1.15 * scale, 0xffaa44)
    ctx.animatedProps.push({ mesh: flame, kind: 'flame', phase: x * 0.4 + z * 0.25 })
    g.position.set(x, y, z)
    return g
  }

  // =========================================================================
  // 1. 7-SIDED FORTRESS WALLS, CORNER TOWERS & 3 GATES (1:1 PROTOTYPE)
  // =========================================================================
  const verts = SUNHAVEN_CITADEL.polygonVerts.map((v) => ({ x: cx + v.x, z: cz + v.z }))
  const gatesLocal = SUNHAVEN_CITADEL.gates.map((g) => ({
    ...g,
    lx: cx + g.x,
    lz: cz + g.z,
  }))

  const buildWallSegment = (
    ax: number,
    az: number,
    bx: number,
    bz: number,
    isSouthLow: boolean,
    _edgeIdx: number,
  ) => {
    const dx = bx - ax
    const dz = bz - az
    const len = Math.hypot(dx, dz)
    if (len < 0.5) return

    const angle = Math.atan2(dx, dz)
    const h = isSouthLow ? 1.6 : 3.2
    const thick = 1.6

    // Collision chain in SpatialHashGrid
    const colSteps = Math.max(1, Math.ceil(len / 1.7))
    for (let s = 0; s <= colSteps; s++) {
      const t = s / colSteps
      ctx.addObstacle(ax + dx * t, az + dz * t, 0.82)
    }

    const g = new THREE.Group()
    g.position.set((ax + bx) * 0.5, 0, (az + bz) * 0.5)
    g.rotation.y = angle

    // Upgrade perimeter walls with town_v2 Kenney Castle GLBs normalized via fitToBounds
    // Kenney Castle wall.glb runs lengthwise along local +X; rotate 90deg so it aligns with segment Z.
    const wallKey: TownV2AssetKey = isSouthLow ? 'kc_wall_half' : 'kc_wall'
    const segCount = Math.max(1, Math.round(len / 3.0))
    const segLen = len / segCount
    let placedGlbWall = false
    for (let s = 0; s < segCount; s++) {
      const m = useKitLook ? null : ctx.loadTownModel?.(wallKey)
      if (!m) break
      fitToBounds(m, segLen + 0.22, h, thick)
      // Guarantee seamless wall-to-wall contact along local X before rotating into segment Z
      const fittedSize = new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3())
      if (fittedSize.x > 0.05 && fittedSize.x < segLen + 0.14) {
        m.scale.x *= (segLen + 0.16) / fittedSize.x
      }
      m.rotation.y = Math.PI / 2
      m.position.set(0, 0, -len * 0.5 + segLen * (s + 0.5))
      g.add(m)
      placedGlbWall = true
    }

    if (!placedGlbWall) {
      g.add(townBox(thick, h, len, mat.stoneWall, 0, h * 0.5, 0))
      g.add(townBox(thick + 0.3, 0.45, len + 0.1, mat.stoneDark, 0, 0.22, 0, { shadow: false }))
      if (isSouthLow) {
        g.add(townBox(thick + 0.25, 0.22, len + 0.1, mat.stoneCap, 0, h + 0.11, 0))
      } else {
        const count = Math.max(2, Math.floor(len / 1.85))
        const step = len / count
        for (let i = 0; i < count; i++) {
          const zOff = -len * 0.5 + step * (i + 0.5)
          g.add(townBox(0.45, 0.52, 0.9, mat.stoneCap, 0.52, h + 0.26, zOff))
        }
      }
    }
    ctx.scene.add(g)

    // Clean architectural sandstone buttress plinths hugging the outer wall base
    // (clearly part of the citadel masonry — no loose boulders that look mineable or float awkwardly).
    const outX = dz / len
    const outZ = -dx / len
    const buttressCount = Math.max(1, Math.floor(len / 6.5))
    const buttressGroup = new THREE.Group()
    buttressGroup.position.set(0, 0, 0)
    const buttressAngle = Math.atan2(dx, dz)
    for (let i = 0; i < buttressCount; i++) {
      const t = (i + 0.5) / buttressCount
      const bx = ax + dx * t + outX * 0.95
      const bz = az + dz * t + outZ * 0.95

      const nearGate = gatesLocal.some((gt) => Math.hypot(bx - gt.lx, bz - gt.lz) < 4.2)
      if (nearGate) continue

      const bh = isSouthLow ? 0.55 : 0.95
      const bw = 0.85
      const bl = 1.65
      const bMesh = townBox(bw, bh, bl, mat.stoneCap, bx, bh * 0.5, bz)
      bMesh.rotation.y = buttressAngle
      buttressGroup.add(bMesh)

      const capMesh = townBox(bw + 0.14, 0.16, bl + 0.14, mat.stoneLight, bx, bh + 0.08, bz, {
        shadow: false,
      })
      capMesh.rotation.y = buttressAngle
      buttressGroup.add(capMesh)
    }
    ctx.scene.add(buttressGroup)
  }

  for (let i = 0; i < verts.length; i++) {
    const a = verts[i]
    const b = verts[(i + 1) % verts.length]
    const isSouthLow = SUNHAVEN_CITADEL.southEdgeIndices.has(i)
    const gate = gatesLocal.find((gt) => gt.edgeIdx === i)

    if (!gate) {
      buildWallSegment(a.x, a.z, b.x, b.z, isSouthLow, i)
    } else {
      const edx = b.x - a.x
      const edz = b.z - a.z
      const elen = Math.hypot(edx, edz) || 1
      const ux = edx / elen
      const uz = edz / elen
      const halfGap = gate.gap * 0.5

      buildWallSegment(a.x, a.z, gate.lx - ux * halfGap, gate.lz - uz * halfGap, isSouthLow, i)
      buildWallSegment(gate.lx + ux * halfGap, gate.lz + uz * halfGap, b.x, b.z, isSouthLow, i)

      // Gate flanking towers & archway
      const gateAngle = Math.atan2(edx, edz)
      const gateGroup = new THREE.Group()
      gateGroup.position.set(gate.lx, 0, gate.lz)
      gateGroup.rotation.y = gateAngle

      const towerH = isSouthLow ? 3.0 : 4.3
      const towerW = isSouthLow ? 1.85 : 2.15

      for (const side of [-1, 1]) {
        const zPos = side * (halfGap + towerW * 0.44)
        const glbTower = useKitLook ? null : ctx.loadTownModel?.('kc_tower_mid')
        if (glbTower) {
          fitToBounds(glbTower, towerW, towerH, towerW)
          const tSize = new THREE.Box3().setFromObject(glbTower).getSize(new THREE.Vector3())
          if (tSize.y > 0.05) {
            glbTower.scale.y *= towerH / tSize.y
          }
          glbTower.position.set(0, 0, zPos)
          gateGroup.add(glbTower)
        } else {
          gateGroup.add(townBox(towerW, towerH, towerW, mat.stoneWall, 0, towerH * 0.5, zPos))
        }

        // Stone battlement cap seated flush on top of the pillar
        gateGroup.add(
          townBox(towerW + 0.24, 0.28, towerW + 0.24, mat.stoneCap, 0, towerH + 0.14, zPos),
        )

        const glbBanner = useKitLook ? null : ctx.loadTownModel?.('kc_flag_banner_long')
        if (glbBanner) {
          fitToBounds(glbBanner, 0.85, 1.9, 0.45)
          glbBanner.position.set(towerW * 0.48, towerH * 0.34, zPos - side * (towerW * 0.48))
          gateGroup.add(glbBanner)
        } else {
          const banner = new THREE.Mesh(
            new THREE.PlaneGeometry(0.7, 1.5),
            isSouthLow ? mat.bannerRed : mat.bannerBlue,
          )
          banner.position.set(0, towerH * 0.55, zPos - side * (towerW * 0.52))
          gateGroup.add(banner)
        }
        gateGroup.add(createTorch(towerW * 0.56, 1.8, zPos - side * 0.55, 0.95))

        const worldOffX = Math.sin(gateAngle) * zPos
        const worldOffZ = Math.cos(gateAngle) * zPos
        ctx.addObstacle(gate.lx + worldOffX, gate.lz + worldOffZ, towerW * 0.52)
      }

      // Open overhead gatehouse lintel with crenellations (clear walkable passage underneath)
      if (isSouthLow) {
        gateGroup.add(townBox(1.1, 0.48, gate.gap + 0.5, mat.wood, 0, 2.75, 0))
      } else {
        const span = gate.gap + 0.6
        gateGroup.add(townBox(1.55, 0.72, span, mat.stoneWall, 0, 3.65, 0))
        gateGroup.add(townBox(1.72, 0.22, span + 0.12, mat.stoneCap, 0, 4.12, 0))
        gateGroup.add(townBox(1.25, 0.26, span - 0.1, mat.woodDark, 0, 3.18, 0, { shadow: false }))
        // Battlement merlons along the top of the gate lintel
        for (const mz of [-span * 0.3, 0, span * 0.3]) {
          gateGroup.add(townBox(0.45, 0.42, 0.8, mat.stoneCap, 0.5, 4.42, mz))
          gateGroup.add(townBox(0.45, 0.42, 0.8, mat.stoneCap, -0.5, 4.42, mz))
        }
      }
      ctx.scene.add(gateGroup)

      // Clean gate exit transition: single smooth oval dirt apron + intentional cobblestone walkway
      // (no dark rubble clumps blocking the road, no overlapping square seams).
      const worldGateX = gate.lx
      const worldGateZ = gate.lz + TOWN_OFFSET_Z
      const perpX = -gate.outZ
      const perpZ = gate.outX
      const outAngle = Math.atan2(gate.outX, gate.outZ)

      const dirtLen = 9.5
      const dirtWid = 6.2
      const apronX = worldGateX + gate.outX * 3.4
      const apronZ = worldGateZ + gate.outZ * 3.4
      const apronY = Math.max(0.03, getTerrainHeight(apronX, apronZ))
      const apron = new THREE.Mesh(new THREE.PlaneGeometry(dirtWid, dirtLen), dirtDecalMat)
      apron.rotation.order = 'YXZ'
      apron.rotation.x = -Math.PI / 2
      apron.rotation.y = outAngle
      apron.position.set(apronX, apronY + 0.025, apronZ)
      apron.receiveShadow = true
      rawCtx.scene.add(apron)

      // Neat stepped sandstone pavers tapering outward from the archway
      const rows = 5
      for (let r = 0; r < rows; r++) {
        const dist = 0.9 + r * 1.35
        const cols = r < 2 ? 3 : r < 4 ? 2 : 1
        const spacing = 1.25
        for (let c = 0; c < cols; c++) {
          const lateral =
            (c - (cols - 1) * 0.5) * spacing + (hash2D(r * 7 + c, gate.lx) - 0.5) * 0.22
          const fx = worldGateX + gate.outX * dist + perpX * lateral
          const fz = worldGateZ + gate.outZ * dist + perpZ * lateral
          const fy = Math.max(0.03, getTerrainHeight(fx, fz))
          const pw = 0.95 + hash2D(r * 3 + c, gate.lz) * 0.22
          const pd = 0.8 + hash2D(r * 5 + c, gate.lx) * 0.2
          const paver = new THREE.Mesh(
            new THREE.BoxGeometry(pw, 0.06, pd),
            (r + c) % 2 === 0 ? mat.stoneCap : mat.stoneLight,
          )
          paver.position.set(fx, fy + 0.025, fz)
          paver.rotation.y = outAngle + (hash2D(r + c * 11, gate.lz) - 0.5) * 0.14
          paver.receiveShadow = true
          rawCtx.scene.add(paver)
        }
      }
    }
  }

  // 7 Corner Bastion Towers (exact prototype heights & roofs)
  verts.forEach((v, idx) => {
    const isSouthCorner = idx === 4 || idx === 5
    const isSE = idx === 3
    const w = isSouthCorner ? 2.2 : isSE ? 2.4 : 2.9
    const h = isSouthCorner ? 2.2 : isSE ? 3.0 : 4.8

    const tg = new THREE.Group()
    tg.position.set(v.x, 0, v.z)
    tg.add(townBox(w, h, w, mat.stoneWall, 0, h * 0.5, 0))

    if (!isSouthCorner) {
      const roof = new THREE.Mesh(new THREE.ConeGeometry(w * 0.78, 2.0, 4), mat.towerRoof)
      roof.position.y = h + 1.0
      roof.rotation.y = Math.PI / 4
      roof.castShadow = true
      tg.add(roof)
    } else {
      tg.add(townBox(w + 0.25, 0.25, w + 0.25, mat.stoneCap, 0, h + 0.12, 0))
    }

    ctx.scene.add(tg)
    ctx.addObstacle(v.x, v.z, w * 0.62)
  })

  // =========================================================================
  // 2. HEART PLAZA — 2-TIER FOUNTAIN (0, 0) + 4 BENCHES + LAMPS + SIGNPOST
  // =========================================================================
  const fountainLm = getSunhavenLandmark('fountain')
  const fLocal = lmLocal(fountainLm)
  const fGroup = new THREE.Group()

  const basin = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.35, 0.65, 16), mat.stoneLight)
  basin.position.y = 0.325
  basin.castShadow = true
  basin.receiveShadow = true
  fGroup.add(basin)

  const waterPool = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.85, 0.15, 16), mat.water)
  waterPool.position.y = 0.58
  fGroup.add(waterPool)

  const fPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.62, 1.55, 12), mat.stoneLight)
  fPillar.position.y = 1.0
  fPillar.castShadow = true
  fGroup.add(fPillar)

  const topBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.4, 0.35, 12), mat.stoneLight)
  topBowl.position.y = 1.85
  fGroup.add(topBowl)

  const topWater = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.12, 12), mat.water)
  topWater.position.y = 2.02
  fGroup.add(topWater)

  // Raised stone curb ring around Central Fountain Plaza (r = 5.8u)
  const curb = new THREE.Mesh(new THREE.RingGeometry(5.65, 6.05, 40), mat.stoneLight)
  curb.rotation.x = -Math.PI / 2
  curb.position.y = 0.04
  curb.receiveShadow = true
  fGroup.add(curb)

  // PointLight #1 of 5 (Fountain)
  addCappedTownLight(fGroup, '#38bdf8', 2.2, 12, 0, 2.4, 0, 0.3)

  // 4 Benches + Streetlamps pulled inward around plaza rim (r = 4.95)
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2 + Math.PI / 4
    const bx = Math.cos(ang) * 4.95
    const bz = Math.sin(ang) * 4.95

    const bench = new THREE.Group()
    bench.position.set(bx, 0, bz)
    bench.rotation.y = Math.atan2(-Math.cos(ang), -Math.sin(ang))
    bench.add(townBox(1.7 * P, 0.18, 0.6 * P, mat.wood, 0, 0.5, 0))
    for (const lx of [-0.65 * P, 0.65 * P]) {
      bench.add(townBox(0.2, 0.5, 0.55 * P, mat.stoneDark, lx, 0.25, 0))
    }
    fGroup.add(bench)
    ctx.addObstacle(fLocal.x + bx, fLocal.z + bz, 0.85)

    // Streetlamp beside bench (emissive + glow sprite, zero extra PointLight)
    const lampAng = ang + 0.34
    const lx = Math.cos(lampAng) * 5.2
    const lz = Math.sin(lampAng) * 5.2
    const lamp = new THREE.Group()
    lamp.position.set(lx, 0, lz)
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 2.8, 6), mat.iron)
    pole.position.y = 1.4
    pole.castShadow = true
    lamp.add(pole)
    const lantern = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), mat.ember)
    lantern.position.y = 2.85
    lamp.add(lantern)
    addGlowSprite(lamp, 0, 2.85, 0, 1.35, 0xffcc66)
    fGroup.add(lamp)
  }

  // Wooden signpost at plaza junction
  const sign = new THREE.Group()
  sign.position.set(4.1, 0, 3.2)
  const sPost = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.2, 6), mat.wood)
  sPost.position.y = 1.1
  sPost.castShadow = true
  sign.add(sPost)
  sign.add(townBox(1.2, 0.36, 0.1, mat.woodDark, 0.2, 1.8, 0, { rotY: 0.3, shadow: false }))
  fGroup.add(sign)

  fGroup.position.set(fLocal.x, 0, fLocal.z)
  ctx.scene.add(fGroup)
  ctx.addObstacle(fLocal.x, fLocal.z, fountainLm.colliderRadius)
  registerLandmark(fountainLm)

  // =========================================================================
  // 3. STORAGE HOUSE (`storage_house`, (-12.5, -9.5)) — 1:1 PROTOTYPE HOUSE
  // =========================================================================
  const storageLm = getSunhavenLandmark('storage_house')
  const storageLocal = lmLocal(storageLm)
  const storageG = new THREE.Group()
  const sW = 4.4 * P
  const sD = 3.6 * P
  storageG.add(
    createPrototypeHalfTimberHouse(sW, sD, 2.2 * P, 1.85 * P, storageLm.roofColor ?? 0xa84638, mat),
  )

  const chest = buildTownV2OrPrototype(ctx, 'kk_chest_gold', 1.1, 0.72, 0.7, () => {
    const cg = new THREE.Group()
    cg.add(townBox(0.95 * P, 0.6 * P, 0.6 * P, mat.woodDark, 0, 0.3 * P, 0))
    cg.add(townBox(1.0 * P, 0.18 * P, 0.65 * P, mat.gold, 0, 0.55 * P, 0))
    return cg
  })
  chest.position.set(-1.1 * P, 0.02, sD * 0.5 + 0.55)
  storageG.add(chest)

  const keg = buildTownV2OrPrototype(ctx, 'kk_keg_decorated', 0.85 * P, 0.9 * P, 0.85 * P, () => {
    const fallbackKeg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32 * P, 0.34 * P, 0.72 * P, 10),
      mat.wood,
    )
    fallbackKeg.position.y = 0.36 * P
    fallbackKeg.castShadow = true
    return fallbackKeg
  })
  keg.position.set(1.25 * P, 0.02, sD * 0.5 + 0.52)
  storageG.add(keg)

  const coinStack = ctx.loadTownModel?.('kk_coin_stack')
  if (coinStack) {
    fitToBounds(coinStack, 0.55 * P, 0.45 * P, 0.55 * P)
    coinStack.position.set(-0.4 * P, 0.02, sD * 0.5 + 0.58)
    storageG.add(coinStack)
  }

  const sBanner = buildTownV2OrPrototype(ctx, 'kk_banner_shield_red', 0.8 * P, 1.55 * P, 0.35 * P, () => {
    const fb = new THREE.Mesh(new THREE.PlaneGeometry(0.65 * P, 1.35 * P), mat.bannerRed)
    fb.position.y = 0.68 * P
    return fb
  })
  sBanner.position.set(-1.35 * P, 1.08 * P, sD * 0.5 + 0.1)
  storageG.add(sBanner)

  storageG.add(createTorch(1.35 * P, 1.4 * P, sD * 0.5 + 0.15, 0.95))

  const storageRing = createInteractRing(1.4, '#34d399')
  storageRing.position.set(storageLm.localInteractOffset.x, 0.055, storageLm.localInteractOffset.z)
  storageG.add(storageRing)

  storageG.position.set(storageLocal.x, 0, storageLocal.z)
  storageG.rotation.y = storageLm.rotY
  ctx.scene.add(storageG)
  ctx.addObstacle(storageLocal.x, storageLocal.z, storageLm.colliderRadius)
  registerLandmark(storageLm, { hitRoot: storageG })

  // =========================================================================
  // 4. OPEN-AIR FORGE (`forge`, (-13.5, +1.5)) — 1:1 PROTOTYPE FORGE
  // =========================================================================
  const forgeLm = getSunhavenLandmark('forge')
  const forgeLocal = lmLocal(forgeLm)
  const forgeG = new THREE.Group()

  forgeG.add(townBox(5.0 * P, 0.18, 3.8 * P, mat.stoneDark, 0, 0.09, 0, { shadow: false }))
  for (const px of [-2.1 * P, 2.1 * P]) {
    for (const pz of [-1.55 * P, 1.55 * P]) {
      forgeG.add(townBox(0.24 * P, 2.6 * P, 0.24 * P, mat.woodDark, px, 1.3 * P, pz))
    }
  }
  const forgeRoofMat = new THREE.MeshStandardMaterial({
    color: forgeLm.roofColor ?? 0x464c54,
    roughness: 0.8,
  })
  forgeG.add(
    townBox(5.3 * P, 0.28, 4.2 * P, forgeRoofMat, 0, 2.85 * P, -0.1 * P, { rotX: 0.16 }),
  )

  // Glowing furnace, coals, chimney, anvil, grindstone, quench barrel & weapon rack
  forgeG.add(townBox(1.5 * P, 1.4 * P, 1.2 * P, mat.stoneDark, -1.1 * P, 0.8 * P, -0.7 * P))
  forgeG.add(
    townBox(0.95 * P, 0.45 * P, 0.7 * P, mat.ember, -1.1 * P, 0.65 * P, -0.2 * P, {
      shadow: false,
    }),
  )
  forgeG.add(townBox(0.75 * P, 2.8 * P, 0.75 * P, mat.stoneDark, -1.1 * P, 2.4 * P, -0.75 * P))

  const glbAnvil = ctx.loadTownModel?.('ks_workbench_anvil')
  if (glbAnvil) {
    fitToBounds(glbAnvil, 1.2 * P, 1.05 * P, 0.85 * P)
    glbAnvil.position.set(0.55 * P, 0.18, 0.35 * P)
    forgeG.add(glbAnvil)
  } else {
    forgeG.add(townBox(0.6 * P, 0.5 * P, 0.45 * P, mat.iron, 0.55 * P, 0.42 * P, 0.35 * P))
    forgeG.add(townBox(1.05 * P, 0.28 * P, 0.42 * P, mat.iron, 0.55 * P, 0.78 * P, 0.35 * P))
  }

  const glbGrind = ctx.loadTownModel?.('ks_workbench_grind')
  if (glbGrind) {
    fitToBounds(glbGrind, 1.1 * P, 1.05 * P, 0.8 * P)
    glbGrind.position.set(1.65 * P, 0.18, -0.35 * P)
    forgeG.add(glbGrind)
  } else {
    const wheel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4 * P, 0.4 * P, 0.18 * P, 12),
      mat.stoneLight,
    )
    wheel.rotation.z = Math.PI / 2
    wheel.position.set(1.65 * P, 0.65 * P, -0.35 * P)
    forgeG.add(wheel)
  }

  const glbBarrel = ctx.loadTownModel?.('kk_barrel_large') ?? ctx.loadTownModel?.('ks_barrel')
  if (glbBarrel) {
    fitToBounds(glbBarrel, 0.85 * P, 0.95 * P, 0.85 * P)
    glbBarrel.position.set(-0.2 * P, 0.18, 1.05 * P)
    forgeG.add(glbBarrel)
  } else {
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.35 * P, 0.38 * P, 0.75 * P, 10),
      mat.wood,
    )
    barrel.position.set(-0.2 * P, 0.45 * P, 1.05 * P)
    forgeG.add(barrel)
  }

  const glbForgeCrates = ctx.loadTownModel?.('kk_crates_stacked')
  if (glbForgeCrates) {
    fitToBounds(glbForgeCrates, 1.15 * P, 1.05 * P, 1.05 * P)
    glbForgeCrates.position.set(1.35 * P, 0.18, -1.15 * P)
    glbForgeCrates.rotation.y = -0.3
    forgeG.add(glbForgeCrates)
  } else {
    forgeG.add(townBox(1.1 * P, 1.2 * P, 0.16 * P, mat.woodDark, 1.3 * P, 0.75 * P, -1.25 * P))
  }
  const glbSwordShield = ctx.loadTownModel?.('kk_sword_shield')
  if (glbSwordShield) {
    fitToBounds(glbSwordShield, 0.95 * P, 1.15 * P, 0.4 * P)
    glbSwordShield.position.set(2.05 * P, 1.25 * P, 0.65 * P)
    glbSwordShield.rotation.y = -Math.PI / 2
    forgeG.add(glbSwordShield)
  }

  // Chimney smoke puffs
  const smokeMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    transparent: true,
    opacity: 0.55,
    roughness: 1,
  })
  for (let i = 0; i < 6; i++) {
    const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), smokeMat)
    puff.position.set(-1.1 * P + (i % 3) * 0.22, 3.8 * P + i * 0.55, -0.75 * P)
    forgeG.add(puff)
    ctx.animatedProps.push({ mesh: puff, kind: 'float', baseY: 3.8 * P + i * 0.55, phase: i * 0.9 })
  }

  // PointLight #2 of 5 (Forge)
  addCappedTownLight(forgeG, '#ff7a24', 3.0, 12, -0.8 * P, 1.5 * P, 0.2 * P, 1.1)
  const forgeRing = createInteractRing(1.4, '#fb923c')
  forgeRing.position.set(forgeLm.localInteractOffset.x, 0.055, forgeLm.localInteractOffset.z)
  forgeG.add(forgeRing)

  forgeG.position.set(forgeLocal.x, 0, forgeLocal.z)
  forgeG.rotation.y = forgeLm.rotY
  ctx.scene.add(forgeG)
  ctx.addObstacle(forgeLocal.x, forgeLocal.z, forgeLm.colliderRadius)
  registerLandmark(forgeLm, { hitRoot: forgeG })

  // =========================================================================
  // 5. KUB MARKET NOOK (`market`, (+12.5, +3.5)) — 1:1 PROTOTYPE MARKET
  // =========================================================================
  const marketLm = getSunhavenLandmark('market')
  const marketLocal = lmLocal(marketLm)
  const mktG = new THREE.Group()

  const createMarketStall = (
    x: number,
    z: number,
    rotY: number,
    canopyHex: number,
    assetKey: 'stall_r' | 'stall_g',
  ) => {
    const st = new THREE.Group()
    st.position.set(x, 0, z)
    st.rotation.y = rotY
    const glbStall = useKitLook ? null : ctx.cloneAsset(assetKey, 1)
    if (useKitLook) {
      const crate = ctx.cloneAsset('mv_prop_crate', 0.62)
      if (crate) {
        crate.position.set(1.55 * P, 0, 0.55 * P)
        crate.rotation.y = 0.4
        st.add(crate)
      }
    }
    if (glbStall) {
      fitToBounds(glbStall, 3.0 * P, 2.75 * P, 2.1 * P)
      st.add(glbStall)
      return st
    }
    st.add(townBox(2.5 * P, 0.9 * P, 1.2 * P, mat.wood, 0, 0.45 * P, 0))
    for (const px of [-1.1 * P, 1.1 * P]) {
      const p = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.08, 2.35 * P, 6),
        mat.woodDark,
      )
      p.position.set(px, 1.175 * P, -0.45 * P)
      st.add(p)
    }
    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(2.7 * P, 0.16, 1.75 * P),
      new THREE.MeshStandardMaterial({ color: canopyHex, roughness: 0.85 }),
    )
    canopy.position.set(0, 2.35 * P, 0.05 * P)
    canopy.rotation.x = 0.22
    canopy.castShadow = true
    st.add(canopy)
    return st
  }

  mktG.add(createMarketStall(-1.6 * P, -1.1 * P, 0.25, 0x2e8b7d, 'stall_g'))
  mktG.add(createMarketStall(1.6 * P, 0.85 * P, -0.55, 0xd6983a, 'stall_r'))

  // Wooden Cart (town GLB with procedural fallback)
  const cart = new THREE.Group()
  cart.position.set(-1.3 * P, 0, 2.1 * P)
  cart.rotation.y = 0.6
  const glbCart = ctx.cloneAsset('cart', 1)
  if (glbCart) {
    fitToBounds(glbCart, 1.9 * P, 1.3 * P, 1.35 * P)
    cart.add(glbCart)
  } else {
    cart.add(townBox(1.6 * P, 0.55 * P, 1.0 * P, mat.wood, 0, 0.6 * P, 0))
    for (const wz of [-0.55 * P, 0.55 * P]) {
      const wMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.4 * P, 0.4 * P, 0.12 * P, 10),
        mat.woodDark,
      )
      wMesh.rotation.x = Math.PI / 2
      wMesh.position.set(0, 0.4 * P, wz)
      cart.add(wMesh)
    }
  }
  mktG.add(cart)

  // Stacked crates & barrels (KayKit Dungeon Pack with Kenney/procedural fallback)
  const glbMarketCrates = ctx.loadTownModel?.('kk_crates_stacked')
  const glbMarketBarrels = ctx.loadTownModel?.('kk_barrel_small_stack')
  if (glbMarketCrates) {
    fitToBounds(glbMarketCrates, 1.25 * P, 1.15 * P, 1.15 * P)
    glbMarketCrates.position.set(0.35 * P, 0, -0.2 * P)
    glbMarketCrates.rotation.y = 0.28
    mktG.add(glbMarketCrates)
    if (glbMarketBarrels) {
      fitToBounds(glbMarketBarrels, 1.0 * P, 0.95 * P, 0.95 * P)
      glbMarketBarrels.position.set(1.35 * P, 0, -0.75 * P)
      glbMarketBarrels.rotation.y = -0.45
      mktG.add(glbMarketBarrels)
    }
  } else {
    const glbCrateLg = ctx.loadTownModel?.('ks_box_large')
    const glbCrateSm = ctx.loadTownModel?.('ks_box')
    if (glbCrateLg && glbCrateSm) {
      fitToBounds(glbCrateLg, 0.85 * P, 0.8 * P, 0.85 * P)
      glbCrateLg.position.set(0.3 * P, 0, -0.2 * P)
      mktG.add(glbCrateLg)
      fitToBounds(glbCrateSm, 0.62 * P, 0.62 * P, 0.62 * P)
      glbCrateSm.position.set(0.35 * P, 0.78 * P, -0.15 * P)
      glbCrateSm.rotation.y = 0.4
      mktG.add(glbCrateSm)
    } else {
      mktG.add(townBox(0.75 * P, 0.75 * P, 0.75 * P, mat.wood, 0.3 * P, 0.375 * P, -0.2 * P))
      mktG.add(
        townBox(0.6 * P, 0.6 * P, 0.6 * P, mat.woodDark, 0.35 * P, 1.05 * P, -0.15 * P, { rotY: 0.4 }),
      )
    }
  }

  // PointLight #3 of 5 (Market)
  addCappedTownLight(mktG, '#fde047', 1.8, 10, 0, 2.6 * P, 0.5 * P, 2.2)
  const mktRing = createInteractRing(1.55, '#facc15')
  mktRing.position.set(marketLm.localInteractOffset.x, 0.055, marketLm.localInteractOffset.z)
  mktG.add(mktRing)

  mktG.position.set(marketLocal.x, 0, marketLocal.z)
  mktG.rotation.y = marketLm.rotY
  ctx.scene.add(mktG)
  ctx.addObstacle(marketLocal.x, marketLocal.z, marketLm.colliderRadius)
  registerLandmark(marketLm, { hitRoot: mktG })

  // =========================================================================
  // 6. ABYSSAL RIFT PORTAL (`rift_portal`, (-9.5, -17.5)) — 1:1 PROTOTYPE
  // =========================================================================
  const riftLm = getSunhavenLandmark('rift_portal')
  const riftLocal = lmLocal(riftLm)
  const riftG = new THREE.Group()

  const dais = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.4, 0.35, 8), mat.stoneDark)
  dais.position.y = 0.175
  dais.receiveShadow = true
  riftG.add(dais)

  for (const px of [-1.65 * P, 1.65 * P]) {
    riftG.add(townBox(0.7 * P, 3.6 * P, 0.7 * P, mat.stoneDark, px, 1.95 * P, -0.7 * P))
  }
  riftG.add(townBox(4.2 * P, 0.7 * P, 0.85 * P, mat.stoneLight, 0, 3.9 * P, -0.7 * P))

  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2 + Math.PI / 4
    const px = Math.cos(ang) * 2.55
    const pz = Math.sin(ang) * 2.55
    riftG.add(townBox(0.45, 1.85, 0.45, mat.stoneLight, px, 1.08, pz))
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), mat.purpleGlow)
    gem.position.set(px, 2.25, pz)
    riftG.add(gem)
    ctx.animatedProps.push({ mesh: gem, kind: 'float', baseY: 2.25, phase: i * 0.8 })
  }

  const riftDisc = new THREE.Mesh(
    new THREE.CircleGeometry(1.35 * P, 24),
    new THREE.MeshBasicMaterial({
      color: 0x7e22ce,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  )
  riftDisc.position.y = 2.1 * P
  riftG.add(riftDisc)

  const riftRing = new THREE.Mesh(new THREE.TorusGeometry(1.3 * P, 0.17, 12, 32), mat.purpleGlow)
  riftRing.position.y = 2.1 * P
  riftG.add(riftRing)
  ctx.animatedProps.push({ mesh: riftRing, kind: 'float', baseY: 2.1 * P, phase: 1.1 })

  // PointLight #4 of 5 (Rift)
  addCappedTownLight(riftG, '#a855f7', 3.2, 14, 0, 2.3 * P, 0.5, 0.5)
  const riftInteractRing = createInteractRing(1.65, '#c084fc')
  riftInteractRing.position.set(0, 0.37, 0)
  riftG.add(riftInteractRing)

  riftG.position.set(riftLocal.x, 0, riftLocal.z)
  riftG.rotation.y = riftLm.rotY
  ctx.scene.add(riftG)
  ctx.addObstacle(riftLocal.x, riftLocal.z, riftLm.colliderRadius)
  registerLandmark(riftLm, { hitRoot: riftG })

  // =========================================================================
  // 7. WAYSTONE (`waystone`, (+1.5, -17.5)) — 1:1 PROTOTYPE
  // =========================================================================
  const wsLm = getSunhavenLandmark('waystone')
  const wsLocal = lmLocal(wsLm)
  const wsG = new THREE.Group()

  const wsDais = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.5, 0.4, 8), mat.stoneLight)
  wsDais.position.y = 0.2
  wsDais.receiveShadow = true
  wsG.add(wsDais)

  const wsObelisk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.58, 3.5, 6), mat.stoneDark)
  wsObelisk.position.y = 2.05
  wsObelisk.castShadow = true
  wsG.add(wsObelisk)

  const wsCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.48, 0), mat.cyanGlow)
  wsCrystal.position.y = 4.15
  wsG.add(wsCrystal)
  addGlowSprite(wsG, 0, 4.15, 0, 1.9, 0x38bdf8)
  ctx.animatedProps.push({ mesh: wsCrystal, kind: 'float', baseY: 4.15, phase: 0 })

  wsG.add(createTorch(-1.7, 0.35, 0.6, 1.0))
  wsG.add(createTorch(1.7, 0.35, 0.6, 1.0))

  const wsRing = createInteractRing(1.45, '#22d3ee')
  wsRing.position.set(0, 0.42, 0)
  wsG.add(wsRing)

  wsG.position.set(wsLocal.x, 0, wsLocal.z)
  wsG.rotation.y = wsLm.rotY
  ctx.scene.add(wsG)
  ctx.addObstacle(wsLocal.x, wsLocal.z, wsLm.colliderRadius)
  registerLandmark(wsLm, { hitRoot: wsG })

  // =========================================================================
  // 8. GUILD HOUSE (`guild_house`, (+13.5, -11.5)) & BOUNTY BOARD
  // =========================================================================
  const guildLm = getSunhavenLandmark('guild_house')
  const guildLocal = lmLocal(guildLm)
  const guildG = new THREE.Group()
  guildG.add(
    createPrototypeHalfTimberHouse(
      5.2 * P,
      4.0 * P,
      2.5 * P,
      2.0 * P,
      guildLm.roofColor ?? 0x3d556e,
      mat,
    ),
  )
  // Guild tavern outdoor table, stools & keg from KayKit Dungeon Pack
  const guildTable = ctx.loadTownModel?.('kk_table_medium_decorated')
  if (guildTable) {
    fitToBounds(guildTable, 1.75 * P, 0.92 * P, 1.05 * P)
    guildTable.position.set(-1.45 * P, 0.02, 2.65 * P)
    guildG.add(guildTable)
  }
  const guildKeg = ctx.loadTownModel?.('kk_barrel_large_decorated')
  if (guildKeg) {
    fitToBounds(guildKeg, 0.9 * P, 1.0 * P, 0.9 * P)
    guildKeg.position.set(1.95 * P, 0.02, 2.35 * P)
    guildG.add(guildKeg)
  }
  guildG.position.set(guildLocal.x, 0, guildLocal.z)
  guildG.rotation.y = guildLm.rotY
  ctx.scene.add(guildG)
  ctx.addObstacle(guildLocal.x, guildLocal.z, guildLm.colliderRadius)
  registerLandmark(guildLm, { hitRoot: guildG })

  // =========================================================================
  // 9. SOUTH COTTAGES (SW ALCHEMY + SE CEDAR + COZY CAMPFIRE NOOK)
  // =========================================================================
  const alchemyLm = getSunhavenLandmark('alchemy')
  const alchemyLocal = lmLocal(alchemyLm)
  const alchemyG = new THREE.Group()
  alchemyG.add(
    createPrototypeHalfTimberHouse(
      3.8 * P,
      3.2 * P,
      2.0 * P,
      1.65 * P,
      alchemyLm.roofColor ?? 0x4e6e4a,
      mat,
    ),
  )

  // Alchemy potion table (KayKit Dungeon Pack with procedural fallback)
  const tbl = new THREE.Group()
  tbl.position.set(2.45 * P, 0, 1.15 * P)
  const glbAlchTable = ctx.loadTownModel?.('kk_table_small_decorated') ?? ctx.loadTownModel?.('kk_table_medium')
  if (glbAlchTable) {
    fitToBounds(glbAlchTable, 1.55 * P, 0.92 * P, 1.05 * P)
    tbl.add(glbAlchTable)
    const botG = ctx.loadTownModel?.('kk_bottle_a_green')
    if (botG) {
      fitToBounds(botG, 0.34, 0.45, 0.34)
      botG.position.set(-0.32, 0.84, 0.12)
      tbl.add(botG)
    }
    const botB = ctx.loadTownModel?.('kk_bottle_a_brown')
    if (botB) {
      fitToBounds(botB, 0.34, 0.45, 0.34)
      botB.position.set(0.28, 0.84, -0.08)
      tbl.add(botB)
    }
    const candle = ctx.loadTownModel?.('kk_candle_triple')
    if (candle) {
      fitToBounds(candle, 0.38, 0.42, 0.38)
      candle.position.set(0.02, 0.84, 0.04)
      tbl.add(candle)
    }
  } else {
    tbl.add(townBox(1.4 * P, 0.12, 0.8 * P, mat.wood, 0, 0.88, 0))
    tbl.add(townBox(1.2 * P, 0.85, 0.65 * P, mat.woodDark, 0, 0.42, 0))
    ;[0xef4444, 0x22c55e, 0x3b82f6].forEach((col, i) => {
      const b = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.12, 0.34, 8),
        new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.65 }),
      )
      b.position.set(-0.38 + i * 0.38, 1.1, 0)
      tbl.add(b)
    })
  }
  alchemyG.add(tbl)

  const alchRing = createInteractRing(1.25, '#4ade80')
  alchRing.position.set(alchemyLm.localInteractOffset.x, 0.055, alchemyLm.localInteractOffset.z)
  alchemyG.add(alchRing)

  alchemyG.position.set(alchemyLocal.x, 0, alchemyLocal.z)
  alchemyG.rotation.y = alchemyLm.rotY
  ctx.scene.add(alchemyG)
  ctx.addObstacle(alchemyLocal.x, alchemyLocal.z, alchemyLm.colliderRadius)
  registerLandmark(alchemyLm, { hitRoot: alchemyG })

  // SE Cedar Cottage (+12.5, +13.5)
  const seLm = getSunhavenLandmark('se_cottage')
  const seLocal = lmLocal(seLm)
  const seG = new THREE.Group()
  seG.add(
    createPrototypeHalfTimberHouse(
      3.8 * P,
      3.2 * P,
      2.0 * P,
      1.65 * P,
      seLm.roofColor ?? 0x7a5438,
      mat,
    ),
  )
  seG.position.set(seLocal.x, 0, seLocal.z)
  seG.rotation.y = seLm.rotY
  ctx.scene.add(seG)
  ctx.addObstacle(seLocal.x, seLocal.z, seLm.colliderRadius)
  registerLandmark(seLm, { hitRoot: seG })

  // Cozy Campfire Nook (+3.5, +13.5)
  const campG = new THREE.Group()
  campG.position.set(SUNHAVEN_CAMPFIRE_POS.x, 0, SUNHAVEN_CAMPFIRE_POS.z - TOWN_OFFSET_Z)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), mat.rock)
    st.position.set(Math.cos(a) * 0.75, 0.16, Math.sin(a) * 0.75)
    campG.add(st)
  }
  const fire = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.95, 6), mat.ember)
  fire.position.y = 0.48
  campG.add(fire)
  ctx.animatedProps.push({ mesh: fire, kind: 'flame', phase: 0.7 })

  for (const ang of [0.4, 2.5]) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 1.6, 8), mat.wood)
    log.rotation.z = Math.PI / 2
    log.rotation.y = ang
    log.position.set(Math.cos(ang + Math.PI / 2) * 1.9, 0.22, Math.sin(ang + Math.PI / 2) * 1.9)
    log.castShadow = true
    campG.add(log)
  }

  // PointLight #5 of 5 (Campfire)
  addCappedTownLight(campG, '#ff8c24', 2.4, 10, 0, 1.2, 0, 0.9)
  ctx.scene.add(campG)
  ctx.addObstacle(SUNHAVEN_CAMPFIRE_POS.x, SUNHAVEN_CAMPFIRE_POS.z - TOWN_OFFSET_Z, 0.95)

  // =========================================================================
  // 10. CITADEL COURTYARD GREENERY, BANNERS & ACCENT PROPS (NON-BLOCKING)
  // =========================================================================
  const hedgeSpots: ReadonlyArray<{ x: number; z: number; rotY: number; w: number }> = [
    // Perimeter interior hedges softening bare stone pockets
    { x: -19.5, z: -5.0, rotY: 1.35, w: 3.0 },
    { x: -19.0, z: 9.2, rotY: 0.95, w: 3.0 },
    { x: 19.2, z: -4.2, rotY: -1.4, w: 2.8 },
    { x: 18.8, z: 10.2, rotY: -1.2, w: 2.8 },
    { x: 7.6, z: -21.0, rotY: 0.1, w: 2.8 },
    { x: -16.5, z: 17.8, rotY: 0.55, w: 2.6 },
    // Flanking planters near the guild & cottages
    { x: 9.2, z: -8.6, rotY: -0.55, w: 2.2 },
    { x: -5.4, z: 16.4, rotY: 0.45, w: 2.1 },
  ]
  for (const hs of hedgeSpots) {
    const hMesh = ctx.cloneAsset('hedge', 1)
    if (!hMesh) continue
    fitToBounds(hMesh, hs.w, 1.15, 1.1)
    hMesh.position.set(cx + hs.x, 0, cz + hs.z)
    hMesh.rotation.y = hs.rotY
    ctx.scene.add(hMesh)
  }

  // Ceremonial KayKit Shield Banners flanking Guild House & Storage House
  const bannerSpots: ReadonlyArray<{ x: number; z: number; rotY: number; key: 'kk_banner_shield_blue' | 'kk_banner_shield_red' }> = [
    { x: 10.2, z: -9.8, rotY: -0.55, key: 'kk_banner_shield_blue' },
    { x: 16.4, z: -13.1, rotY: -0.55, key: 'kk_banner_shield_blue' },
    { x: -15.8, z: -10.8, rotY: 0.45, key: 'kk_banner_shield_red' },
  ]
  for (const bs of bannerSpots) {
    const bMesh = ctx.loadTownModel?.(bs.key) ?? ctx.cloneAsset('banner', 1)
    if (!bMesh) continue
    fitToBounds(bMesh, 1.0, 2.7, 0.7)
    bMesh.position.set(cx + bs.x, 0, cz + bs.z)
    bMesh.rotation.y = bs.rotY
    ctx.scene.add(bMesh)
  }

  // Warm flower clusters tucked beside fountain benches & cottage porches
  const flowerSpots: ReadonlyArray<{ x: number; z: number; key: 'flower_yellow' | 'flower_purple' }> = [
    { x: -5.8, z: -2.4, key: 'flower_yellow' },
    { x: 5.8, z: -2.4, key: 'flower_purple' },
    { x: -5.8, z: 2.4, key: 'flower_purple' },
    { x: 5.8, z: 2.4, key: 'flower_yellow' },
    { x: -6.8, z: 12.6, key: 'flower_yellow' },
    { x: 9.4, z: 14.8, key: 'flower_purple' },
  ]
  for (let i = 0; i < flowerSpots.length; i++) {
    const fs = flowerSpots[i]
    rawCtx.instancer.add({
      key: fs.key,
      x: cx + fs.x,
      y: 0.02,
      z: cz + fs.z + TOWN_OFFSET_Z,
      rotY: i * 1.1,
      scale: 1.35,
      castShadow: false,
    })
  }
  activeKitCloner = null
}
