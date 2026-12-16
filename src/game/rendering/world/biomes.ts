import * as THREE from 'three'
import type { PropAssetKey } from '@/game/assets/assetManifest'
import type { ProceduralTextures } from '@/game/assets/textures'
import { BRIDGES, HOME_INTERACT_RADIUS, HOME_POS } from '@/game/data/zones'
import type {
  AnimatedProp,
  ModalId,
  ResourceKind,
  RiverPoint,
  WorldObstacle,
} from '@/game/types'
import type { SeededNoise } from './noise'
import { buildBridgeMesh, buildWaterGeometry, RIVER_COLS } from './river'

export const TREE_KEYS: PropAssetKey[] = [
  'tree_oak',
  'tree_detailed',
  'tree_tall',
  'tree_pine',
  'tree_pine_round',
  'tree_fat',
  'tree_simple',
  'tree_plateau',
  'tree_small',
]

export const TREE_FALL_KEYS: PropAssetKey[] = ['tree_oak_fall', 'tree_detailed_fall']

export const DESIGN = {
  town: { cx: 0, cz: 40, halfW: 15, halfD: 14 },
  civicDist: 9.2,
  houseScale: 3.3,
  stallScale: 2.35,
  forgeScale: 3.05,
  fountainScale: 2.35,
  treeRoad: 5.6,
  treeGrove: 6.2,
} as const

export interface WorldBuilderContext {
  scene: THREE.Scene
  textures: ProceduralTextures
  waterMat: THREE.MeshPhongMaterial
  trunkMat: THREE.MeshStandardMaterial
  river: RiverPoint[]
  noise: SeededNoise
  worldObstacles: WorldObstacle[]
  animatedProps: AnimatedProp[]
  cloneAsset: (key: PropAssetKey, scale?: number) => THREE.Object3D | null
  addObstacle: (x: number, z: number, r: number) => void
  registerWorldLabel: (opts: {
    kind: 'landmark' | 'interact'
    title: string
    action?: string
    hotkey?: string
    pos: THREE.Vector3
    radius?: number
    softRadius?: number
    onInteract?: (() => void) | null
    hitRoot?: THREE.Object3D | null
    clickRadius?: number
  }) => void
  spawnResourceNode: (kind: ResourceKind, x: number, z: number, isEvent?: boolean) => void
  spawnTreasureChest: (x: number, z: number, goldAmount: number, isEvent?: boolean) => void
  openModal: (modal: ModalId) => void
  trySummonBoss: () => void
}

export function plantBush(
  ctx: WorldBuilderContext,
  x: number,
  z: number,
  scale = 1.7,
  variant = 0,
): THREE.Object3D | null {
  const m = ctx.cloneAsset(variant % 2 === 0 ? 'bush' : 'bush_sm', scale)
  if (!m) return null
  m.position.set(x, 0, z)
  m.rotation.y = variant * 0.8
  ctx.scene.add(m)
  return m
}

export function plantRock(
  ctx: WorldBuilderContext,
  x: number,
  z: number,
  scale = 3.5,
  variant = 0,
  rotY = 0,
): THREE.Object3D | null {
  const keys: PropAssetKey[] = [
    'rock_a',
    'rock_b',
    'rock_c',
    'rock_tall',
    'rock_tall2',
    'rock_tall3',
  ]
  const m = ctx.cloneAsset(keys[variant % keys.length], scale)
  if (!m) return null
  m.position.set(x, 0, z)
  m.rotation.y = rotY
  ctx.scene.add(m)
  ctx.addObstacle(x, z, Math.min(2.8, scale * 0.4))
  return m
}

export function buildStylizedTree(
  ctx: WorldBuilderContext,
  x: number,
  z: number,
  scale = 1,
  autumn = false,
  variant = 0,
): THREE.Object3D {
  const finalScale = scale * ctx.noise.srange(0.82, 1.18)
  const rotY = ctx.noise.srand() * Math.PI * 2
  const keys = autumn ? TREE_FALL_KEYS : TREE_KEYS
  const key = keys[((variant % keys.length) + keys.length) % keys.length]
  const modelScale = DESIGN.treeRoad * finalScale * (autumn ? 1.05 : 1)
  const m = ctx.cloneAsset(key, modelScale)
  if (m) {
    m.position.set(x, 0, z)
    m.rotation.y = rotY
    ctx.scene.add(m)
    ctx.animatedProps.push({ mesh: m, kind: 'sway', phase: ctx.noise.srand() * 6.28 })
    ctx.addObstacle(x, z, 0.7 * finalScale)
    return m
  }
  const g = new THREE.Group()
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22 * finalScale, 0.38 * finalScale, 2.0 * finalScale, 7),
    ctx.trunkMat,
  )
  trunk.position.y = 1.0 * finalScale
  g.add(trunk)
  const canopy = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.15 * finalScale, 1),
    new THREE.MeshStandardMaterial({
      color: autumn ? 0xd98a2b : 0x2f7d32,
      flatShading: true,
    }),
  )
  canopy.position.y = 2.3 * finalScale
  g.add(canopy)
  g.position.set(x, 0, z)
  ctx.scene.add(g)
  ctx.addObstacle(x, z, 0.7 * finalScale)
  return g
}

function placeTownPiece(
  ctx: WorldBuilderContext,
  parent: THREE.Object3D,
  key: PropAssetKey,
  x: number,
  y: number,
  z: number,
  rotY: number,
  scale: number,
): THREE.Object3D | null {
  const m = ctx.cloneAsset(key, scale)
  if (!m) return null
  m.position.set(x, y, z)
  m.rotation.y = rotY
  parent.add(m)
  return m
}

function buildTudorHouse(
  ctx: WorldBuilderContext,
  x: number,
  z: number,
  rotY = 0,
  wood = false,
  scale: number = DESIGN.houseScale,
): THREE.Group {
  const g = new THREE.Group()
  const s = scale
  const wallK: PropAssetKey = wood ? 'wall_wood' : 'wall'
  const doorK: PropAssetKey = wood ? 'wall_wood_door' : 'wall_door'
  const winK: PropAssetKey = wood ? 'wall_wood_win' : 'wall_win'
  const placed = [
    placeTownPiece(ctx, g, doorK, 0, 0, 0, -Math.PI / 2, s),
    placeTownPiece(ctx, g, winK, 0, 0, 0, Math.PI / 2, s),
    placeTownPiece(ctx, g, wallK, 0, 0, 0, Math.PI, s),
    placeTownPiece(ctx, g, wallK, 0, 0, 0, 0, s),
    placeTownPiece(ctx, g, 'roof', 0, s, 0, -Math.PI / 2, s),
    placeTownPiece(ctx, g, 'chimney', s * 0.28, s * 1.05, s * 0.05, 0, s),
  ]
  if (!placed.some(Boolean)) {
    const walls = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 2.6, 3.6),
      new THREE.MeshStandardMaterial({ map: ctx.textures.tudorWall, roughness: 0.85 }),
    )
    walls.position.y = 1.9
    g.add(walls)
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(3.4, 2.2, 4),
      new THREE.MeshStandardMaterial({ color: 0xa8432a, flatShading: true }),
    )
    roof.position.y = 4.2
    roof.rotation.y = Math.PI / 4
    g.add(roof)
  }
  g.position.set(x, 0, z)
  g.rotation.y = rotY
  ctx.scene.add(g)
  ctx.addObstacle(x, z, 2.2)
  return g
}

export function buildTerrain(ctx: WorldBuilderContext): void {
  const baseMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(170, 170),
    new THREE.MeshStandardMaterial({ map: ctx.textures.grass, roughness: 0.92 }),
  )
  baseMesh.rotation.x = -Math.PI / 2
  baseMesh.receiveShadow = true
  ctx.scene.add(baseMesh)

  const townFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 32),
    new THREE.MeshStandardMaterial({ map: ctx.textures.cobble, roughness: 0.85 }),
  )
  townFloor.rotation.x = -Math.PI / 2
  townFloor.position.set(0, 0.03, 40)
  townFloor.receiveShadow = true
  ctx.scene.add(townFloor)

  const riverMesh = new THREE.Mesh(
    buildWaterGeometry(ctx.river.length, RIVER_COLS.length, (i, j) => {
      const p = ctx.river[i]
      const s = RIVER_COLS[j]
      const hw = s < 0 ? p.hwL : p.hwR
      return [p.x + p.nx * s * hw, p.z + p.nz * s * hw, 1 - Math.abs(s), p.len / 6, (s + 1) / 2]
    }),
    ctx.waterMat,
  )
  riverMesh.position.y = 0.06
  riverMesh.receiveShadow = true
  ctx.scene.add(riverMesh)
  ctx.animatedProps.push({ mesh: riverMesh, kind: 'water' })

  BRIDGES.forEach((b) => {
    ctx.scene.add(buildBridgeMesh(b, ctx.textures, ctx.noise, ctx.cloneAsset))
  })
}

export function buildSunhavenCitadel(ctx: WorldBuilderContext): void {
  const wallMat = new THREE.MeshStandardMaterial({
    map: ctx.textures.stone,
    color: 0x9aa3ad,
    roughness: 0.88,
  })
  const { cx, cz } = DESIGN.town

  // Castle Kit curtain — footprint matches old box walls (±17 / z24–56),
  // south gate open ≈ ±5 (old segments left a ~10u gap), height ≈ 2.5.
  const S = 1.9
  const xmin = -17
  const xmax = 17
  const zmin = 24
  const zmax = 56
  const gateHalf = 5

  const placeCastle = (
    key: PropAssetKey,
    x: number,
    z: number,
    rotY: number,
    y = 0,
    scale = S,
  ): THREE.Object3D | null => {
    const m = ctx.cloneAsset(key, scale)
    if (!m) return null
    m.position.set(x, y, z)
    m.rotation.y = rotY
    ctx.scene.add(m)
    return m
  }

  const stackTower = (x: number, z: number, ti: number, faceY: number) => {
    const g = new THREE.Group()
    const base = ctx.cloneAsset('ctower_base', S)
    if (base) g.add(base)
    else {
      const fallback = new THREE.Mesh(new THREE.BoxGeometry(S, S * 1.3, S), wallMat)
      fallback.position.y = S * 0.65
      g.add(fallback)
    }
    const mid = ctx.cloneAsset(ti % 2 === 0 ? 'ctower_mid_win' : 'ctower_mid', S)
    if (mid) {
      mid.position.y = S
      g.add(mid)
    }
    const roof = ctx.cloneAsset('ctower_roof', S)
    if (roof) {
      roof.position.y = S * 2
      g.add(roof)
    }
    const flag = ctx.cloneAsset('cflag', S * 0.85) || ctx.cloneAsset('banner', 1.6)
    if (flag) {
      flag.position.set(0, S * 3.2, 0)
      flag.rotation.y = faceY
      g.add(flag)
      ctx.animatedProps.push({ mesh: flag, kind: 'sway', phase: ti * 1.3 })
    }
    g.position.set(x, 0, z)
    g.rotation.y = faceY
    ctx.scene.add(g)
    ctx.addObstacle(x, z, 2.0)
  }

  ;[
    { x: xmin, z: zmin, face: 0 },
    { x: xmax, z: zmin, face: -Math.PI / 2 },
    { x: xmin, z: zmax, face: Math.PI / 2 },
    { x: xmax, z: zmax, face: Math.PI },
  ].forEach((c, ti) => stackTower(c.x, c.z, ti, c.face))

  const along = (from: number, to: number, step: number): number[] => {
    const out: number[] = []
    for (let v = from + step; v < to - 0.01; v += step) out.push(Math.round(v * 100) / 100)
    return out
  }

  const wallHitR = 0.55
  // Clear openings match old box walls: south ~10u (±5), sides ~6u at z=40. No flank pillars.
  const sideGateHalf = 3
  const sideGateZ = 40
  const halfCell = S * 0.5
  // Skip any cell whose mesh would intrude into the clear opening
  const inSouthGate = (x: number) => Math.abs(x) < gateHalf + halfCell
  const inSideGate = (z: number) => Math.abs(z - sideGateZ) < sideGateHalf + halfCell

  // South curtain — main gate
  along(xmin, xmax, S).forEach((x) => {
    if (inSouthGate(x)) return
    placeCastle('cwall', x, zmin, 0)
    ctx.addObstacle(x, zmin, wallHitR)
  })

  // North curtain — solid
  along(xmin, xmax, S).forEach((x) => {
    placeCastle('cwall', x, zmax, Math.PI)
    ctx.addObstacle(x, zmax, wallHitR)
  })

  // West / East — plaza side exits
  along(zmin, zmax, S).forEach((z) => {
    if (inSideGate(z)) return
    placeCastle('cwall', xmin, z, Math.PI / 2)
    ctx.addObstacle(xmin, z, wallHitR)
  })
  along(zmin, zmax, S).forEach((z) => {
    if (inSideGate(z)) return
    placeCastle('cwall', xmax, z, -Math.PI / 2)
    ctx.addObstacle(xmax, z, wallHitR)
  })
  // Center plaza fountain
  const fGroup = new THREE.Group()
  const fount = ctx.cloneAsset('fountain', DESIGN.fountainScale)
  if (fount) fGroup.add(fount)
  else {
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.3, 0.7, 16), wallMat)
    basin.position.y = 0.35
    fGroup.add(basin)
  }
  fGroup.position.set(cx, 0, cz)
  ctx.scene.add(fGroup)
  ctx.addObstacle(cx, cz, 2.2)
  ctx.registerWorldLabel({
    kind: 'landmark',
    title: 'น้ำพุรักษา',
    pos: new THREE.Vector3(cx, 3.2, cz),
    softRadius: 10,
  })

  // Four lanterns around plaza (cardinal)
  ;[
    [0, 35.2],
    [0, 44.8],
    [-4.8, 40],
    [4.8, 40],
  ].forEach(([lx, lz]) => {
    const lantern = ctx.cloneAsset('lantern', 1.55)
    if (lantern) {
      lantern.position.set(lx, 0, lz)
      ctx.scene.add(lantern)
    }
  })

  // Quest board — south of fountain, facing gate
  const qbG = new THREE.Group()
  const postL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.3, 0.2), ctx.trunkMat)
  postL.position.set(-1.0, 1.15, 0)
  qbG.add(postL)
  const postR = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.3, 0.2), ctx.trunkMat)
  postR.position.set(1.0, 1.15, 0)
  qbG.add(postR)
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 1.3, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x92400e }),
  )
  board.position.set(0, 1.7, 0)
  qbG.add(board)
  qbG.position.set(0, 0, 33.2)
  ctx.scene.add(qbG)
  ctx.addObstacle(0, 33.2, 1.0)
  ctx.registerWorldLabel({
    kind: 'landmark',
    title: 'กระดานเควส',
    action: 'เปิดแผนที่ & เควส',
    hotkey: 'E',
    pos: new THREE.Vector3(0, 2.8, 33.2),
    radius: 5.5,
    softRadius: 9,
    clickRadius: 12,
    hitRoot: qbG,
    onInteract: () => ctx.openModal('atlas'),
  })

  // Forge — west civic
  const forgeG = new THREE.Group()
  const fs = DESIGN.forgeScale
  placeTownPiece(ctx, forgeG, 'wall_wood_door', 0, 0, 0, -Math.PI / 2, fs)
  placeTownPiece(ctx, forgeG, 'wall_wood_win', 0, 0, 0, Math.PI / 2, fs)
  placeTownPiece(ctx, forgeG, 'wall_wood', 0, 0, 0, Math.PI, fs)
  placeTownPiece(ctx, forgeG, 'wall_wood', 0, 0, 0, 0, fs)
  placeTownPiece(ctx, forgeG, 'roof', 0, fs, 0, -Math.PI / 2, fs)
  const fireGlow = new THREE.Mesh(
    new THREE.BoxGeometry(0.8, 0.6, 0.12),
    new THREE.MeshBasicMaterial({ color: 0xf97316 }),
  )
  fireGlow.position.set(0, 0.9, fs * 0.42)
  forgeG.add(fireGlow)
  ctx.animatedProps.push({ mesh: fireGlow, kind: 'flame', phase: 1.1 })
  forgeG.position.set(-DESIGN.civicDist, 0, 40)
  forgeG.rotation.y = Math.PI / 2
  ctx.scene.add(forgeG)
  ctx.addObstacle(-DESIGN.civicDist, 40, 2.4)
  ctx.registerWorldLabel({
    kind: 'landmark',
    title: 'โรงตีเหล็ก',
    action: 'ตีบวก & คราฟต์',
    hotkey: 'E',
    pos: new THREE.Vector3(-DESIGN.civicDist, 3.4, 40),
    radius: 6.5,
    softRadius: 10,
    clickRadius: 13,
    hitRoot: forgeG,
    onInteract: () => ctx.openModal('forge'),
  })

  // Market stalls — east civic, facing plaza
  const mktG = new THREE.Group()
  const stallN = ctx.cloneAsset('stall_g', DESIGN.stallScale)
  const stallS = ctx.cloneAsset('stall_r', DESIGN.stallScale)
  const stallMid = ctx.cloneAsset('stall', DESIGN.stallScale * 0.95)
  if (stallN) {
    stallN.position.set(0, 0, -2.05)
    stallN.rotation.y = -Math.PI / 2
    mktG.add(stallN)
  }
  if (stallMid) {
    stallMid.position.set(0, 0, 0)
    stallMid.rotation.y = -Math.PI / 2
    mktG.add(stallMid)
  }
  if (stallS) {
    stallS.position.set(0, 0, 2.05)
    stallS.rotation.y = -Math.PI / 2
    mktG.add(stallS)
  }
  const mktLantern = ctx.cloneAsset('lantern', 1.6)
  if (mktLantern) {
    mktLantern.position.set(-1.5, 0, 0)
    mktG.add(mktLantern)
  }
  mktG.position.set(DESIGN.civicDist, 0, 40)
  ctx.scene.add(mktG)
  ctx.addObstacle(DESIGN.civicDist, 40, 2.6)
  ctx.registerWorldLabel({
    kind: 'landmark',
    title: 'ร้านค้า',
    action: 'ตลาดแลกเปลี่ยน KUB',
    hotkey: 'E',
    pos: new THREE.Vector3(DESIGN.civicDist, 3.4, 40),
    radius: 7.0,
    softRadius: 10,
    clickRadius: 13,
    hitRoot: mktG,
    onInteract: () => ctx.openModal('market'),
  })

  // Houses — NW / NE / SW (Player Home & Storage Vault) / SE yards
  buildTudorHouse(ctx, -11.5, 50.5, Math.PI, false, DESIGN.houseScale)
  buildTudorHouse(ctx, 11.5, 50.5, Math.PI, true, DESIGN.houseScale)
  const homeG = buildTudorHouse(
    ctx,
    HOME_POS.x,
    HOME_POS.z,
    Math.PI * 0.5,
    true,
    DESIGN.houseScale * 0.96,
  )
  // Front-porch storage chest & warm home beacon so Player Home stands out clearly
  const porchChest = new THREE.Group()
  const chestBody = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 0.72, 0.78),
    new THREE.MeshStandardMaterial({ color: 0x7c4a1d, roughness: 0.7 }),
  )
  chestBody.position.y = 0.36
  chestBody.castShadow = true
  porchChest.add(chestBody)
  const chestTrim = new THREE.Mesh(
    new THREE.BoxGeometry(1.22, 0.14, 0.84),
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0x92400e,
      emissiveIntensity: 0.45,
      metalness: 0.5,
      roughness: 0.35,
    }),
  )
  chestTrim.position.y = 0.62
  porchChest.add(chestTrim)
  const chestGem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.18, 0),
    new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.85,
    }),
  )
  chestGem.position.set(0, 1.35, 0)
  porchChest.add(chestGem)
  ctx.animatedProps.push({ mesh: chestGem, kind: 'float', baseY: 1.35, phase: 0.4 })
  // Place chest right in front of the home's east-facing door (local +Z since homeG.rotation.y = +PI/2)
  porchChest.position.set(0, 0, 2.35)
  homeG.add(porchChest)
  const homeLantern = ctx.cloneAsset('lantern', 1.55)
  if (homeLantern) {
    homeLantern.position.set(1.45, 0, 2.1)
    homeG.add(homeLantern)
  }
  ctx.registerWorldLabel({
    kind: 'landmark',
    title: '🏠 บ้าน & คลังเก็บของ',
    action: 'เปิดคลัง / พักผ่อน',
    hotkey: 'E',
    pos: new THREE.Vector3(HOME_POS.x + 0.8, 3.6, HOME_POS.z),
    radius: 7.5,
    softRadius: 12,
    clickRadius: HOME_INTERACT_RADIUS,
    hitRoot: homeG,
    onInteract: () => ctx.openModal('storage'),
  })

  buildTudorHouse(ctx, 12.0, 30.8, -Math.PI * 0.5, false, DESIGN.houseScale * 0.92)

  // North-yard hedges only (keep all three gates clear)
  ;[
    [-4.8, 54.5],
    [4.8, 54.5],
  ].forEach(([x, z]) => {
    const h = ctx.cloneAsset('hedge', 1.8)
    if (h) {
      h.position.set(x, 0, z)
      ctx.scene.add(h)
    }
  })

  // Corner yard props — cart near market, windmill outside NE
  const cart = ctx.cloneAsset('cart', 1.75)
  if (cart) {
    cart.position.set(6.5, 0, 46.5)
    cart.rotation.y = 0.85
    ctx.scene.add(cart)
    ctx.addObstacle(6.5, 46.5, 1.1)
  }
  const wm = ctx.cloneAsset('windmill', 2.9)
  if (wm) {
    wm.position.set(24, 0, 52)
    wm.rotation.y = -0.55
    ctx.scene.add(wm)
    ctx.addObstacle(24, 52, 2.5)
  }

  // Gate-flank lanterns (outside clear openings)
  ;[
    [-6.6, 25.0],
    [6.6, 25.0],
    [-16.2, 36.2],
    [-16.2, 43.8],
    [16.2, 36.2],
    [16.2, 43.8],
  ].forEach(([x, z]) => {
    const lantern = ctx.cloneAsset('lantern', 1.5)
    if (lantern) {
      lantern.position.set(x, 0, z)
      ctx.scene.add(lantern)
    }
  })
}

/** Small authored pond with shore dressing (same language as wilds pools). */
function placeCampPond(ctx: WorldBuilderContext, x: number, z: number, r = 2.4): void {
  const rings = [0, 0.35, 0.55, 0.72, 0.86, 0.95, 1]
  const sx = 1.15
  const ax = r * sx
  const az = r / sx
  const pool = new THREE.Mesh(
    buildWaterGeometry(28, rings.length, (i, j) => {
      const a = (i / 27) * Math.PI * 2
      const f = rings[j] * (1 + 0.08 * Math.sin(a * 3 + 0.4))
      return [x + Math.cos(a) * ax * f, z + Math.sin(a) * az * f, 1 - rings[j], x / 6, z / 6]
    }),
    ctx.waterMat,
  )
  pool.position.y = 0.06
  pool.receiveShadow = true
  ctx.scene.add(pool)
  ctx.animatedProps.push({ mesh: pool, kind: 'water' })
  ctx.addObstacle(x, z, Math.max(ax, az) * 0.85)

  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.35
    const bx = x + Math.cos(a) * (r + 0.85)
    const bz = z + Math.sin(a) * (r * 0.9 + 0.7)
    plantBush(ctx, bx, bz, 1.15 + (i % 3) * 0.15, i)
  }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 1.1
    plantRock(ctx, x + Math.cos(a) * (r + 0.55), z + Math.sin(a) * (r + 0.4), 1.1 + i * 0.2, i, a)
  }
}

function buildGoblinCamp(
  ctx: WorldBuilderContext,
  cx: number,
  cz: number,
  opts: { rot: number; largeTent: boolean; phase: number },
): void {
  const back = opts.rot
  const fx = Math.sin(back)
  const fz = Math.cos(back)
  const rx = Math.cos(back)
  const rz = -Math.sin(back)

  // Tent behind fire
  const tent = ctx.cloneAsset(opts.largeTent ? 'tent' : 'tent_sm', opts.largeTent ? 2.9 : 2.55)
  if (tent) {
    tent.position.set(cx + fx * 3.2, 0, cz + fz * 3.2)
    tent.rotation.y = back + Math.PI
    ctx.scene.add(tent)
  }
  ctx.addObstacle(cx + fx * 3.2, cz + fz * 3.2, 1.9)

  // Campfire center
  const fire = ctx.cloneAsset('campfire', 2.05)
  if (fire) {
    fire.position.set(cx, 0, cz)
    ctx.scene.add(fire)
    ctx.animatedProps.push({ mesh: fire, kind: 'flame', phase: opts.phase })
  }

  // Seat logs in a front arc
  for (let i = -2; i <= 2; i++) {
    const ang = back + Math.PI + i * 0.38
    const lx = cx + Math.sin(ang) * 3.1
    const lz = cz + Math.cos(ang) * 3.1
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 1.7, 6), ctx.trunkMat)
    log.rotation.z = Math.PI / 2
    log.rotation.y = ang
    log.position.set(lx, 0.22, lz)
    ctx.scene.add(log)
  }
  ctx.addObstacle(cx - fx * 3.0, cz - fz * 3.0, 1.6)

  // Supply cart + lantern on one flank
  const cart = ctx.cloneAsset('cart', 1.65)
  if (cart) {
    cart.position.set(cx + rx * 3.6 - fx * 0.4, 0, cz + rz * 3.6 - fz * 0.4)
    cart.rotation.y = back + 0.55
    ctx.scene.add(cart)
    ctx.addObstacle(cx + rx * 3.6, cz + rz * 3.6, 1.2)
  }
  const lantern = ctx.cloneAsset('lantern', 1.55)
  if (lantern) {
    lantern.position.set(cx - rx * 2.8 + fx * 1.2, 0, cz - rz * 2.8 + fz * 1.2)
    ctx.scene.add(lantern)
  }

  // Rock + bush ring framing the clearing edge
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.2
    const dist = 6.2 + (i % 2) * 0.7
    const px = cx + Math.cos(a) * dist
    const pz = cz + Math.sin(a) * dist
    if (i % 2 === 0) plantRock(ctx, px, pz, 1.6 + (i % 3) * 0.25, i, a)
    else plantBush(ctx, px, pz, 1.45 + (i % 3) * 0.2, i)
  }

  ctx.spawnTreasureChest(cx - fx * 2.2 + rx * 1.4, cz - fz * 2.2 + rz * 1.4, 55, false)
}

export function buildEmeraldMeadow(ctx: WorldBuilderContext): void {
  buildGoblinCamp(ctx, 46, 40, { rot: Math.PI, largeTent: true, phase: 1.1 })
  buildGoblinCamp(ctx, 46, 18, { rot: 0, largeTent: false, phase: 2.4 })

  // Path pond between camps — readable landmark like wilds pools
  placeCampPond(ctx, 40.5, 29.5, 2.55)

  // Road verge dressing: East Gate → North camp
  for (let x = 22; x <= 40; x += 3.2) {
    plantBush(ctx, x, 42.6, 1.25, Math.floor(x))
    plantBush(ctx, x + 1.1, 37.4, 1.2, Math.floor(x) + 4)
  }
  // Camp spine verge
  for (let z = 22; z <= 36; z += 3.5) {
    plantBush(ctx, 43.4, z, 1.15, Math.floor(z))
    plantBush(ctx, 48.6, z, 1.2, Math.floor(z) + 2)
  }

  // Timber at clearing rim (not floating in scrub)
  ;[
    [40, 48],
    [52, 48],
    [39, 34],
    [53, 34],
    [40, 12],
    [52, 12],
    [55, 24],
  ].forEach(([nx, nz]) => ctx.spawnResourceNode('wood', nx, nz))
}

export function buildWhisperingRuins(ctx: WorldBuilderContext): void {
  const ruinStone = new THREE.MeshStandardMaterial({
    map: ctx.textures.stone,
    color: 0x94a3b8,
    roughness: 0.88,
  })
  const mossStone = new THREE.MeshStandardMaterial({
    map: ctx.textures.stone,
    color: 0x7a9a8e,
    roughness: 0.9,
  })
  const cx = -42
  const cz = 18
  const pillarR = 12

  // East processional — broken gate + lantern corridor along the road
  ;[
    [-26.5, 20.6],
    [-26.5, 15.4],
  ].forEach(([gx, gz], i) => {
    const gate = ctx.cloneAsset('pillar', 2.35)
    if (gate) {
      gate.position.set(gx, 0, gz)
      gate.rotation.y = Math.PI / 2
      ctx.scene.add(gate)
    } else {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 4.2, 8), ruinStone)
      col.position.set(gx, 2.1, gz)
      ctx.scene.add(col)
    }
    ctx.addObstacle(gx, gz, 0.7)
    const lantern = ctx.cloneAsset('lantern', 1.45)
    if (lantern) {
      lantern.position.set(gx + (i === 0 ? -1.1 : -1.1), 0, gz + (i === 0 ? 1.2 : -1.2))
      ctx.scene.add(lantern)
    }
  })
  // Low ruined lintel suggestion between gate pillars
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 5.4), mossStone)
  lintel.position.set(-26.5, 3.55, 18)
  lintel.rotation.z = 0.08
  ctx.scene.add(lintel)

  // Path edge stones / hedges framing the approach
  for (let t = 0; t < 5; t++) {
    const px = -24 - t * 2.2
    plantBush(ctx, px, 21.2, 1.2 + (t % 2) * 0.15, t)
    plantBush(ctx, px, 14.8, 1.15 + (t % 2) * 0.2, t + 3)
    if (t % 2 === 0) {
      plantRock(ctx, px - 0.4, 22.0, 1.15, t, 0.4)
      plantRock(ctx, px - 0.4, 14.0, 1.1, t + 1, -0.3)
    }
  }

  // Pillar ring — skip east gap so the processional reads as an entrance
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + Math.PI / 8
    // Skip the east-facing gap (around ang ≈ 0)
    if (Math.cos(ang) > 0.72) continue

    const px = cx + Math.cos(ang) * pillarR
    const pz = cz + Math.sin(ang) * pillarR
    const fallen = i === 2 || i === 5
    const hScale = 2.8 + (i % 3) * 0.35
    const colM = ctx.cloneAsset('pillar', hScale)

    if (fallen) {
      if (colM) {
        colM.position.set(px + Math.cos(ang) * 1.4, 0.55, pz + Math.sin(ang) * 1.4)
        colM.rotation.z = Math.PI / 2.15
        colM.rotation.y = ang
        ctx.scene.add(colM)
      } else {
        const h = 3.6
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.65, h, 8), ruinStone)
        col.rotation.z = Math.PI / 2.2
        col.position.set(px + Math.cos(ang) * 1.6, 0.45, pz + Math.sin(ang) * 1.6)
        ctx.scene.add(col)
      }
      ctx.addObstacle(px, pz, 1.1)
      plantRock(ctx, px - Math.cos(ang) * 1.2, pz - Math.sin(ang) * 1.2, 1.4, i, ang)
    } else if (colM) {
      colM.position.set(px, 0, pz)
      colM.rotation.y = ang
      ctx.scene.add(colM)
      ctx.addObstacle(px, pz, 0.8)
    } else {
      const h = 3.2 + (i % 3) * 1.0
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, h, 8), ruinStone)
      col.position.set(px, h / 2, pz)
      ctx.scene.add(col)
      ctx.addObstacle(px, pz, 0.8)
    }

    if (i % 2 === 0) {
      const mid = ang + Math.PI / 8
      plantBush(
        ctx,
        cx + Math.cos(mid) * (pillarR + 1.8),
        cz + Math.sin(mid) * (pillarR + 1.8),
        1.4,
        i,
      )
    }
  }

  const obelisk = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.05, 5.8, 6), ruinStone)
  obelisk.position.set(cx, 2.9, cz)
  ctx.scene.add(obelisk)

  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.9, 0),
    new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.9,
    }),
  )
  crystal.position.set(cx, 6.6, cz)
  ctx.scene.add(crystal)
  ctx.animatedProps.push({ mesh: crystal, kind: 'float', baseY: 6.6, phase: 1.0 })
  ctx.addObstacle(cx, cz, 1.2)

  // Side reflection pool — wilds-style landmark off the south rim
  placeCampPond(ctx, -42, 6.5, 2.2)

  // Outer boulder screen (leave east approach open)
  ;[
    [-54, 26],
    [-55, 10],
    [-48, 32],
    [-30, 30],
    [-29, 7],
    [-56, 18],
  ].forEach(([x, z], i) => plantRock(ctx, x, z, 2.5 + (i % 2) * 0.35, i, i * 0.4))

  // Runestones inside the ring, not blocking the east gate
  ;[
    [-42, 18 + pillarR * 0.5],
    [-42, 18 - pillarR * 0.5],
    [-42 - pillarR * 0.5, 18],
    [-46, 22],
  ].forEach(([nx, nz]) => ctx.spawnResourceNode('rune', nx, nz))
  ctx.spawnTreasureChest(cx - 1.2, cz - 5.8, 75, false)
  ctx.registerWorldLabel({
    kind: 'landmark',
    title: 'Whispering Ruins',
    pos: new THREE.Vector3(cx, 4.0, cz + 0.5),
    softRadius: 16,
  })
}

export function buildIroncragMines(ctx: WorldBuilderContext): void {
  const cliffMat = new THREE.MeshStandardMaterial({
    map: ctx.textures.stone,
    color: 0x5b6470,
    roughness: 0.95,
    flatShading: true,
  })
  const rim: Array<[number, number, number]> = [
    [24, -54, 4.8],
    [32, -58, 5.4],
    [42, -60, 5.8],
    [52, -56, 5.6],
    [60, -48, 5.2],
    [64, -36, 4.8],
    [64, -24, 4.4],
    [60, -12, 4.0],
  ]
  rim.forEach(([x, z, s], i) => {
    const rock = plantRock(ctx, x, z, s, i, i * 0.3)
    if (!rock) {
      const r = new THREE.Mesh(new THREE.DodecahedronGeometry(s * 0.65, 0), cliffMat)
      r.position.set(x, s * 0.35, z)
      ctx.scene.add(r)
      ctx.addObstacle(x, z, s * 0.45)
    }
  })

  const shaft = new THREE.Group()
  const darkOpening = new THREE.Mesh(
    new THREE.BoxGeometry(4.0, 3.4, 2.0),
    new THREE.MeshBasicMaterial({ color: 0x09090b }),
  )
  darkOpening.position.set(0, 1.7, 0)
  shaft.add(darkOpening)
  ;[-2.2, 2.2].forEach((bx) => {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.45, 4.0, 0.45), ctx.trunkMat)
    beam.position.set(bx, 2.0, 1.0)
    shaft.add(beam)
  })
  const topBeam = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.5, 0.55), ctx.trunkMat)
  topBeam.position.set(0, 3.9, 1.0)
  shaft.add(topBeam)
  const cartM = ctx.cloneAsset('cart', 1.8)
  if (cartM) {
    cartM.position.set(0, 0, 3.0)
    shaft.add(cartM)
  }
  shaft.position.set(48, 0, -46)
  shaft.rotation.y = -0.35
  ctx.scene.add(shaft)
  ctx.addObstacle(48, -46, 2.8)

  // Yard dressing — lantern posts + bush pockets around the shaft apron
  ;[
    [44.5, -43.5],
    [51.5, -43.0],
    [46.0, -49.5],
  ].forEach(([lx, lz], i) => {
    const lantern = ctx.cloneAsset('lantern', 1.5)
    if (lantern) {
      lantern.position.set(lx, 0, lz)
      ctx.scene.add(lantern)
    }
    plantBush(ctx, lx + (i - 1) * 0.8, lz + 1.2, 1.3, i)
  })
  plantRock(ctx, 42, -48, 2.4, 2, 0.5)
  plantRock(ctx, 54, -44, 2.2, 3, -0.4)

  // Ore veins along the approach ledge (readable farm path)
  ;[
    [30, -30],
    [36, -34],
    [42, -30],
    [34, -40],
  ].forEach(([nx, nz]) => ctx.spawnResourceNode('iron', nx, nz))
  ;[
    [50, -36],
    [54, -28],
    [44, -24],
  ].forEach(([nx, nz]) => ctx.spawnResourceNode('mythril', nx, nz))
}

export function buildWyvernSanctum(ctx: WorldBuilderContext): void {
  const obsidianMat = new THREE.MeshStandardMaterial({
    color: 0x1c1917,
    roughness: 0.75,
    flatShading: true,
  })
  for (let i = 0; i < 9; i++) {
    const ang = (i / 9) * Math.PI * 2
    const sx = -14 + Math.cos(ang) * 21
    const sz = -45 + Math.sin(ang) * 21
    if (sz > -28 && Math.abs(sx + 10) < 7) continue
    const h = 4.5 + (i % 3) * 2.2
    const spire = new THREE.Mesh(new THREE.ConeGeometry(1.8, h, 5), obsidianMat)
    spire.position.set(sx, h / 2, sz)
    spire.castShadow = true
    ctx.scene.add(spire)
    ctx.addObstacle(sx, sz, 1.5)
  }

  const altar = new THREE.Group()
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(2.6, 3.3, 24),
    new THREE.MeshBasicMaterial({ color: 0xf43f5e, side: THREE.DoubleSide }),
  )
  ring.rotation.x = -Math.PI / 2
  ring.position.y = 0.08
  altar.add(ring)

  const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.5, 1.4, 6), obsidianMat)
  ped.position.y = 0.7
  ped.castShadow = true
  altar.add(ped)

  const sigil = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.75, 0),
    new THREE.MeshStandardMaterial({
      color: 0xfb7185,
      emissive: 0xe11d48,
      emissiveIntensity: 0.9,
    }),
  )
  sigil.position.y = 2.4
  altar.add(sigil)
  ctx.animatedProps.push({ mesh: sigil, kind: 'float', baseY: 2.4, phase: 0.5 })
  altar.position.set(-14, 0, -45)
  ctx.scene.add(altar)
  ctx.addObstacle(-14, -45, 1.5)
  ctx.registerWorldLabel({
    kind: 'landmark',
    title: 'แท่น Wyvern',
    action: 'อัญเชิญบอส',
    hotkey: 'E',
    pos: new THREE.Vector3(-14, 3.4, -45),
    radius: 6.5,
    softRadius: 11,
    clickRadius: 11,
    hitRoot: altar,
    onInteract: () => ctx.trySummonBoss(),
  })
}
