import * as THREE from 'three'
import type { PropAssetKey } from '@/game/assets/assetManifest'
import type { ProceduralTextures } from '@/game/assets/textures'
import { BRIDGES, ROADS } from '@/game/data/zones'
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
  plazaR: 5.2,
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
  registerWorldLabel: (text: string, pos: THREE.Vector3, onClick: (() => void) | null) => void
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
): void {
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

  const ruinsFloor = new THREE.Mesh(
    new THREE.CircleGeometry(21, 32),
    new THREE.MeshStandardMaterial({ map: ctx.textures.stone, color: 0x739c93, roughness: 0.9 }),
  )
  ruinsFloor.rotation.x = -Math.PI / 2
  ruinsFloor.position.set(-42, 0.03, 18)
  ruinsFloor.receiveShadow = true
  ctx.scene.add(ruinsFloor)

  const quarryFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(48, 31),
    new THREE.MeshStandardMaterial({ map: ctx.textures.stone, color: 0x8997a8, roughness: 0.92 }),
  )
  quarryFloor.rotation.x = -Math.PI / 2
  quarryFloor.position.set(42, 0.03, -37.5)
  quarryFloor.receiveShadow = true
  ctx.scene.add(quarryFloor)

  const bossFloor = new THREE.Mesh(
    new THREE.CircleGeometry(25, 32),
    new THREE.MeshStandardMaterial({ map: ctx.textures.volcanic, roughness: 0.88 }),
  )
  bossFloor.rotation.x = -Math.PI / 2
  bossFloor.position.set(-14, 0.05, -45)
  bossFloor.receiveShadow = true
  ctx.scene.add(bossFloor)

  const roadMat = new THREE.MeshStandardMaterial({ map: ctx.textures.dirt, roughness: 0.95 })
  ROADS.forEach((r) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(r.w, r.h), roadMat)
    m.rotation.x = -Math.PI / 2
    m.rotation.z = r.rot
    m.position.set(r.x, 0.04, r.z)
    m.receiveShadow = true
    ctx.scene.add(m)
  })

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
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x1d4ed8,
    roughness: 0.75,
    flatShading: true,
  })
  const { cx, cz } = DESIGN.town

  const corners = [
    { x: -17, z: 24 },
    { x: 17, z: 24 },
    { x: -17, z: 56 },
    { x: 17, z: 56 },
  ]
  corners.forEach((c, ti) => {
    const tower = new THREE.Group()
    const ts = 2.0
    for (let i = 0; i < 3; i++) {
      const block = ctx.cloneAsset('wall_block', ts) || ctx.cloneAsset('wall_corner', ts)
      if (block) {
        block.position.y = i * ts
        tower.add(block)
      }
    }
    const cap = ctx.cloneAsset('roof_hi_point', ts) || ctx.cloneAsset('roof_point', ts)
    if (cap) {
      cap.position.y = 3 * ts
      tower.add(cap)
    } else {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.1, 5.8, 8), wallMat)
      body.position.y = 2.9
      tower.add(body)
      const cone = new THREE.Mesh(new THREE.ConeGeometry(2.3, 2.4, 8), roofMat)
      cone.position.y = 7.0
      tower.add(cone)
    }
    const ban = ctx.cloneAsset('banner', 1.7)
    if (ban) {
      ban.position.set(0.9, 6.2, 0)
      tower.add(ban)
      ctx.animatedProps.push({ mesh: ban, kind: 'sway', phase: ti })
    }
    tower.position.set(c.x, 0, c.z)
    ctx.scene.add(tower)
    ctx.addObstacle(c.x, c.z, 2.0)
  })

  const wallSegs = [
    { x: -10.5, z: 24, w: 11, d: 1.15 },
    { x: 10.5, z: 24, w: 11, d: 1.15 },
    { x: 0, z: 56, w: 32, d: 1.15 },
    { x: -17, z: 31, w: 1.15, d: 12 },
    { x: -17, z: 49, w: 1.15, d: 12 },
    { x: 17, z: 31, w: 1.15, d: 12 },
    { x: 17, z: 49, w: 1.15, d: 12 },
  ]
  wallSegs.forEach((s) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(s.w, 2.5, s.d), wallMat)
    m.position.set(s.x, 1.25, s.z)
    m.castShadow = true
    m.receiveShadow = true
    ctx.scene.add(m)
  })

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(DESIGN.plazaR - 0.35, DESIGN.plazaR + 0.35, 48),
    new THREE.MeshStandardMaterial({ map: ctx.textures.stone, color: 0xb8c0c8, roughness: 0.9 }),
  )
  ring.rotation.x = -Math.PI / 2
  ring.position.set(cx, 0.05, cz)
  ctx.scene.add(ring)

  const streetMat = new THREE.MeshStandardMaterial({
    map: ctx.textures.dirt,
    color: 0xc4b59a,
    roughness: 0.95,
  })
  ;[
    { x: 0, z: 40, w: 4.2, h: 28 },
    { x: 0, z: 40, w: 26, h: 4.2 },
  ].forEach((s) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), streetMat)
    m.rotation.x = -Math.PI / 2
    m.position.set(s.x, 0.045, s.z)
    ctx.scene.add(m)
  })

  // Healing Fountain
  const fGroup = new THREE.Group()
  const fount = ctx.cloneAsset('fountain', DESIGN.fountainScale)
  if (fount) {
    fGroup.add(fount)
  } else {
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.3, 0.7, 16), wallMat)
    basin.position.y = 0.35
    fGroup.add(basin)
  }
  fGroup.position.set(cx, 0, cz)
  ctx.scene.add(fGroup)
  ctx.addObstacle(cx, cz, 2.2)
  ctx.registerWorldLabel('Healing Fountain', new THREE.Vector3(cx, 3.6, cz), null)

  // Quest Board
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
  qbG.position.set(0, 0, 32)
  ctx.scene.add(qbG)
  ctx.addObstacle(0, 32, 1.0)
  ctx.registerWorldLabel('Frontier Atlas & Quests [Q]', new THREE.Vector3(0, 3.0, 32), () =>
    ctx.openModal('atlas'),
  )

  // Blacksmith Forge (west)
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
  ctx.registerWorldLabel('🔨 โรงตีเหล็ก [C]', new THREE.Vector3(-DESIGN.civicDist, 4.2, 40), () =>
    ctx.openModal('forge'),
  )

  // KUB Grand Exchange (east)
  const mktG = new THREE.Group()
  const stallN = ctx.cloneAsset('stall_g', DESIGN.stallScale)
  const stallS = ctx.cloneAsset('stall_r', DESIGN.stallScale)
  const stallMid = ctx.cloneAsset('stall', DESIGN.stallScale * 0.95)
  if (stallN) {
    stallN.position.set(0.2, 0, -2.1)
    stallN.rotation.y = -Math.PI / 2
    mktG.add(stallN)
  }
  if (stallMid) {
    stallMid.position.set(0.2, 0, 0)
    stallMid.rotation.y = -Math.PI / 2
    mktG.add(stallMid)
  }
  if (stallS) {
    stallS.position.set(0.2, 0, 2.1)
    stallS.rotation.y = -Math.PI / 2
    mktG.add(stallS)
  }
  const lantern = ctx.cloneAsset('lantern', 1.7)
  if (lantern) {
    lantern.position.set(-1.5, 0, 0)
    mktG.add(lantern)
  }
  mktG.position.set(DESIGN.civicDist, 0, 40)
  ctx.scene.add(mktG)
  ctx.addObstacle(DESIGN.civicDist, 40, 2.6)
  ctx.registerWorldLabel('KUB Grand Exchange [B]', new THREE.Vector3(DESIGN.civicDist, 4.2, 40), () =>
    ctx.openModal('market'),
  )

  // Residential houses
  buildTudorHouse(ctx, -10.5, 51.2, Math.PI, false, DESIGN.houseScale)
  buildTudorHouse(ctx, 10.5, 51.2, Math.PI, true, DESIGN.houseScale)
  buildTudorHouse(ctx, -12.2, 30.5, Math.PI * 0.5, true, DESIGN.houseScale * 0.92)
  buildTudorHouse(ctx, 12.2, 30.5, -Math.PI * 0.5, false, DESIGN.houseScale * 0.92)

  // Gate hedges
  ;[
    [-4.8, 25.2],
    [4.8, 25.2],
    [-4.8, 54.5],
    [4.8, 54.5],
  ].forEach(([x, z]) => {
    const h = ctx.cloneAsset('hedge', 1.8)
    if (h) {
      h.position.set(x, 0, z)
      ctx.scene.add(h)
    }
  })

  // SE Windmill
  const wm = ctx.cloneAsset('windmill', 2.9)
  if (wm) {
    wm.position.set(26, 0, 58)
    wm.rotation.y = -0.55
    ctx.scene.add(wm)
    ctx.addObstacle(26, 58, 2.5)
  }
}

export function buildEmeraldMeadow(ctx: WorldBuilderContext): void {
  const camps = [
    { x: 46, z: 40, rot: Math.PI },
    { x: 46, z: 18, rot: 0 },
  ]
  camps.forEach((c, ci) => {
    const tent = ctx.cloneAsset(ci === 0 ? 'tent' : 'tent_sm', 2.8)
    if (tent) {
      tent.position.set(c.x + 2.0, 0, c.z)
      tent.rotation.y = c.rot
      ctx.scene.add(tent)
    }
    ctx.addObstacle(c.x + 2.0, c.z, 1.9)
    const fire = ctx.cloneAsset('campfire', 2.0)
    if (fire) {
      fire.position.set(c.x, 0, c.z)
      ctx.scene.add(fire)
      ctx.animatedProps.push({ mesh: fire, kind: 'flame', phase: ci + 1 })
    }
    for (let i = -2; i <= 2; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 1.9, 6), ctx.trunkMat)
      log.position.set(c.x - 3.4, 0.95, c.z + i * 0.65)
      ctx.scene.add(log)
    }
    ctx.addObstacle(c.x - 3.4, c.z, 1.4)
    ctx.spawnTreasureChest(c.x + 0.3, c.z + (ci === 0 ? 2.4 : -2.4), 55, false)
    plantRock(ctx, c.x + 3.2, c.z - 1.8, 2.2, ci, 0.3)
  })

  ;[
    [40, 52],
    [52, 52],
    [40, 14],
    [52, 14],
    [58, 34],
  ].forEach(([nx, nz]) => ctx.spawnResourceNode('wood', nx, nz))
}

export function buildWhisperingRuins(ctx: WorldBuilderContext): void {
  const ruinStone = new THREE.MeshStandardMaterial({
    map: ctx.textures.stone,
    color: 0x94a3b8,
    roughness: 0.88,
  })
  const cx = -42
  const cz = 18
  const pillarR = 12

  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + Math.PI / 8
    const px = cx + Math.cos(ang) * pillarR
    const pz = cz + Math.sin(ang) * pillarR
    const hScale = 2.8 + (i % 3) * 0.35
    const colM = ctx.cloneAsset('pillar', hScale)
    if (colM) {
      colM.position.set(px, 0, pz)
      colM.rotation.y = ang
      ctx.scene.add(colM)
    } else {
      const h = 3.2 + (i % 3) * 1.0
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, h, 8), ruinStone)
      col.position.set(px, h / 2, pz)
      ctx.scene.add(col)
    }
    ctx.addObstacle(px, pz, 0.8)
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

  ;[
    [-54, 26],
    [-55, 10],
    [-48, 32],
  ].forEach(([x, z], i) => plantRock(ctx, x, z, 2.8, i, i * 0.4))

  ;[
    [-34, 22],
    [-50, 22],
    [-48, 10],
    [-34, 12],
  ].forEach(([nx, nz]) => ctx.spawnResourceNode('rune', nx, nz))
  ctx.spawnTreasureChest(cx, cz - 5.5, 75, false)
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

  ;[
    [28, -28],
    [36, -34],
    [44, -28],
    [32, -40],
  ].forEach(([nx, nz]) => ctx.spawnResourceNode('iron', nx, nz))
  ;[
    [50, -36],
    [54, -22],
    [40, -22],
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
  ctx.registerWorldLabel(
    'Wyvern Altar · Summon Boss',
    new THREE.Vector3(-14, 3.8, -45),
    () => ctx.trySummonBoss(),
  )
}
