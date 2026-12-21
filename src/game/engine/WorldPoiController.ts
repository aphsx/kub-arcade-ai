import * as THREE from 'three'
import type { AssetLibrary } from '@/game/assets/assetLoader'
import { EXTRACTION_SHRINES, SHRINES_OF_POWER, WAYSTONES } from '@/game/data/zones'
import type { AnimatedProp, ResourceKind, WorldLabelEntry, WorldObstacle } from '@/game/types'
import { getTerrainHeight } from '@/game/world/Heightmap'
import type { SpatialHashGrid } from '@/game/world/SpatialHashGrid'

export interface WorldPoiHost {
  assets: AssetLibrary
  animatedProps: AnimatedProp[]
  worldObstacles: WorldObstacle[]
  obstacleGrid: SpatialHashGrid<WorldObstacle>
  shrineStates: Map<
    string,
    {
      cooldown: number
      orbMat: THREE.MeshStandardMaterial
      beam: THREE.Mesh
      ring: THREE.Mesh
      color: number
    }
  >
  spawnResourceNode: (
    kind: ResourceKind,
    x: number,
    z: number,
    isEvent?: boolean,
    isStarterNode?: boolean,
  ) => unknown
  attachToChunk: (obj: THREE.Object3D, x: number, z: number) => void
  registerWorldLabel: (opts: {
    kind: 'landmark' | 'interact'
    title: string
    action?: string
    hotkey?: string
    pos: THREE.Vector3
    interactPos?: THREE.Vector3 | null
    radius?: number
    softRadius?: number
    onInteract?: (() => void) | null
    hitRoot?: THREE.Object3D | null
    clickRadius?: number
  }) => void
  openAtlas: () => void
  activateShrine: (shrineId: string, kind: 'frenzy' | 'fortune' | 'aegis', label: string) => void
  extractZone5Loot: () => void
}

export function spawnUpgradedWorldPois(host: WorldPoiHost): void {
  // Starter Gathering Outskirts on clean open grass outside Sunhaven East & South Gates (capped 95% Normal / 5% Pure / 0% Pristine)
  host.spawnResourceNode('wood', 66, 26, false, true)
  host.spawnResourceNode('iron', 72, 34, false, true)
  host.spawnResourceNode('herb', 64, 42, false, true)
  host.spawnResourceNode('rune', 78, 22, false, true)
  host.spawnResourceNode('wood', 28, 76, false, true)
  host.spawnResourceNode('iron', 38, 82, false, true)

  const z1Wood: Array<[number, number]> = [
    [154, 152],
    [96, 98],
  ]
  for (const [nx, nz] of z1Wood) host.spawnResourceNode('wood', nx, nz, false)

  const z1Herbs: Array<[number, number]> = [
    [88, 122],
    [112, 156],
    [148, 108],
    [172, 134],
    [198, 114],
    [162, 62],
    [134, 88],
    [210, 146],
  ]
  for (const [nx, nz] of z1Herbs) host.spawnResourceNode('herb', nx, nz, false)

  const z2Coral: Array<[number, number]> = [
    [-44, 310],
    [-26, 344],
    [12, 338],
    [42, 318],
    [-62, 294],
    [-94, 342],
    [30, 348],
    [-4, 368],
  ]
  for (const [nx, nz] of z2Coral) host.spawnResourceNode('coral', nx, nz, false)
  for (const [nx, nz] of [
    [-28, 266],
    [18, 282],
  ] as Array<[number, number]>) {
    host.spawnResourceNode('wood', nx, nz, false)
  }

  const z3Herbs: Array<[number, number]> = [
    [-146, 128],
    [-164, 72],
    [-208, 124],
    [-224, 88],
    [-186, 144],
    [-138, 86],
  ]
  for (const [nx, nz] of z3Herbs) host.spawnResourceNode('herb', nx, nz, false)

  const z4Sunstone: Array<[number, number]> = [
    [252, 162],
    [284, 214],
    [318, 178],
    [334, 224],
    [298, 248],
    [266, 232],
    [362, 206],
    [312, 146],
  ]
  for (const [nx, nz] of z4Sunstone) host.spawnResourceNode('sunstone', nx, nz, false)

  for (const [nx, nz] of [
    [196, -98],
    [224, -158],
  ] as Array<[number, number]>) {
    host.spawnResourceNode('iron', nx, nz, false)
  }
  for (const [nx, nz] of [
    [246, -138],
    [208, -198],
  ] as Array<[number, number]>) {
    host.spawnResourceNode('mythril', nx, nz, false)
  }

  const z6Frost: Array<[number, number]> = [
    [268, -242],
    [304, -282],
    [338, -264],
    [322, -318],
    [286, -328],
    [368, -296],
    [344, -356],
    [252, -278],
  ]
  for (const [nx, nz] of z6Frost) host.spawnResourceNode('frostcrystal', nx, nz, false)

  // Zone 7: Ashen Caldera volcanic veins along the North Road & caldera ledges
  const z7Sunstone: Array<[number, number]> = [
    [-22, -104],
    [24, -118],
    [-34, -148],
    [32, -166],
    [-28, -206],
    [36, -228],
  ]
  for (const [nx, nz] of z7Sunstone) host.spawnResourceNode('sunstone', nx, nz, false)

  const z7Mythril: Array<[number, number]> = [
    [18, -138],
    [-18, -176],
    [42, -196],
    [-44, -224],
    [26, -252],
  ]
  for (const [nx, nz] of z7Mythril) host.spawnResourceNode('mythril', nx, nz, false)

  const z7Iron: Array<[number, number]> = [
    [16, -96],
    [-26, -126],
    [40, -146],
    [-38, -188],
  ]
  for (const [nx, nz] of z7Iron) host.spawnResourceNode('iron', nx, nz, false)

  const astralSpots: Array<[number, number]> = [
    [-256, -184],
    [-284, -216],
    [-248, -284],
    [-216, -134],
    [-298, -172],
    [-236, -238],
  ]
  for (const [ax, az] of astralSpots) {
    host.spawnResourceNode('astralOre', ax, az, false)
  }

  const wsBaseMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.78 })
  const wsGemMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.9,
    roughness: 0.2,
  })
  for (const ws of WAYSTONES) {
    if (ws.zoneId === 0 || ws.zoneId === 3) continue
    const wy = getTerrainHeight(ws.x, ws.z)
    const g = new THREE.Group()
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.45, 0.45, 6), wsBaseMat)
    plinth.position.y = 0.22
    plinth.receiveShadow = true
    g.add(plinth)
    const pillar = host.assets.cloneAsset('pillar', 1.45)
    if (pillar) {
      pillar.position.y = 0.4
      g.add(pillar)
    }
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), wsGemMat)
    crystal.position.y = 2.8
    g.add(crystal)
    host.animatedProps.push({ mesh: crystal, kind: 'float', baseY: 2.8, phase: ws.zoneId * 0.9 })
    g.position.set(ws.x, wy, ws.z)
    host.attachToChunk(g, ws.x, ws.z)
    host.worldObstacles.push({ x: ws.x, z: ws.z, r: 1.25 })
    host.obstacleGrid.insert({ x: ws.x, z: ws.z, r: 1.25 })
    host.registerWorldLabel({
      kind: 'interact',
      title: ws.th,
      action: 'เปิดแผนที่ Waystone [Q]',
      pos: new THREE.Vector3(ws.x, wy + 3.4, ws.z),
      radius: 6,
      softRadius: 14,
      onInteract: () => host.openAtlas(),
    })
  }

  const shrineColors = { frenzy: 0xef4444, fortune: 0xfacc15, aegis: 0x38bdf8 } as const
  const stoneBaseMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.78 })
  const stoneRimMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.82 })
  for (const sh of SHRINES_OF_POWER) {
    const sy = getTerrainHeight(sh.x, sh.z)
    const col = shrineColors[sh.kind]
    const g = new THREE.Group()

    const step1 = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.95, 0.34, 8), stoneRimMat)
    step1.position.y = 0.17
    step1.receiveShadow = true
    g.add(step1)
    const step2 = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.35, 0.28, 8), stoneBaseMat)
    step2.position.y = 0.48
    step2.receiveShadow = true
    g.add(step2)

    const runeRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.42, 0.06, 8, 24),
      new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85 }),
    )
    runeRing.rotation.x = Math.PI / 2
    runeRing.position.y = 0.38
    g.add(runeRing)

    const glbPillar = host.assets.cloneAsset('pillar', 1.75)
    if (glbPillar) {
      glbPillar.position.y = 0.55
      g.add(glbPillar)
    } else {
      const fallback = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.58, 2.4, 8), stoneBaseMat)
      fallback.position.y = 1.75
      g.add(fallback)
    }

    const orbGroup = new THREE.Group()
    const orbMat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 1.15,
      roughness: 0.2,
      metalness: 0.3,
    })
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.52, 0), orbMat)
    orb.scale.set(0.85, 1.35, 0.85)
    orbGroup.add(orb)
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.78, 0.045, 8, 24),
      new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.78 }),
    )
    halo.rotation.x = Math.PI / 3
    orbGroup.add(halo)
    orbGroup.position.y = 3.55
    g.add(orbGroup)

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.72, 6.2, 10, 1, true),
      new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    )
    beam.position.y = 3.2
    g.add(beam)

    g.position.set(sh.x, sy, sh.z)
    host.attachToChunk(g, sh.x, sh.z)
    const shrineOb = { x: sh.x, z: sh.z, r: 1.45 }
    host.worldObstacles.push(shrineOb)
    host.obstacleGrid.insert(shrineOb)
    host.shrineStates.set(sh.id, { cooldown: 0, orbMat, beam, ring: runeRing, color: col })
    host.animatedProps.push({ mesh: orbGroup, kind: 'float', baseY: 3.55, phase: sh.x * 0.2 })
    host.registerWorldLabel({
      kind: 'interact',
      title: sh.label,
      action: 'รับบัฟ 90s (CD 3 นาที)',
      hotkey: 'E',
      pos: new THREE.Vector3(sh.x, sy + 4.3, sh.z),
      radius: 5.5,
      softRadius: 14,
      hitRoot: g,
      clickRadius: 8,
      onInteract: () => host.activateShrine(sh.id, sh.kind, sh.label),
    })
  }

  const exStoneMat = new THREE.MeshStandardMaterial({ color: 0x3f3856, roughness: 0.78 })
  const exTrimMat = new THREE.MeshStandardMaterial({ color: 0x2a243b, roughness: 0.82 })
  for (const ex of EXTRACTION_SHRINES) {
    const ey = getTerrainHeight(ex.x, ex.z)
    const g = new THREE.Group()

    const base1 = new THREE.Mesh(new THREE.CylinderGeometry(2.55, 2.9, 0.3, 12), exTrimMat)
    base1.position.y = 0.15
    base1.receiveShadow = true
    g.add(base1)
    const base2 = new THREE.Mesh(new THREE.CylinderGeometry(1.95, 2.2, 0.24, 12), exStoneMat)
    base2.position.y = 0.42
    base2.receiveShadow = true
    g.add(base2)

    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2 + Math.PI / 4
      const px = Math.cos(ang) * 2.15
      const pz = Math.sin(ang) * 2.15
      const pil = host.assets.cloneAsset('pillar', 1.45)
      if (pil) {
        pil.traverse((o) => {
          const m = o as THREE.Mesh
          if (m.isMesh && m.material) {
            const cm = (Array.isArray(m.material) ? m.material[0] : m.material).clone() as THREE.MeshStandardMaterial
            if (cm.color) cm.color.setHex(0x53486e)
            m.material = cm
          }
        })
        pil.position.set(px, 0.3, pz)
        pil.rotation.y = -ang
        g.add(pil)
      }
    }

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.72, 0.08, 8, 28),
      new THREE.MeshStandardMaterial({
        color: 0x2dd4bf,
        emissive: 0x14b8a6,
        emissiveIntensity: 1.15,
      }),
    )
    ring.rotation.x = Math.PI / 2
    ring.position.y = 0.56
    g.add(ring)

    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.42, 0),
      new THREE.MeshStandardMaterial({
        color: 0x5eead4,
        emissive: 0x14b8a6,
        emissiveIntensity: 1.25,
        roughness: 0.2,
      }),
    )
    crystal.scale.set(0.8, 1.4, 0.8)
    crystal.position.y = 2.45
    g.add(crystal)
    host.animatedProps.push({ mesh: crystal, kind: 'float', baseY: 2.45, phase: ex.x * 0.15 })

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.78, 16, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x5eead4,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    )
    beam.position.y = 8.4
    g.add(beam)

    g.position.set(ex.x, ey, ex.z)
    host.attachToChunk(g, ex.x, ex.z)
    host.registerWorldLabel({
      kind: 'interact',
      title: ex.label,
      action: 'ส่งของ Zone 5 เข้าคลังปลอดภัย',
      hotkey: 'E',
      pos: new THREE.Vector3(ex.x, ey + 4.1, ex.z),
      radius: 6.5,
      softRadius: 18,
      hitRoot: g,
      clickRadius: 9,
      onInteract: () => host.extractZone5Loot(),
    })
  }
}

const TMP_POI_PROJ = new THREE.Vector3()
const lastLabelPos = new WeakMap<HTMLElement, { x: number; y: number; marker: boolean }>()

export function updateWorldPoiLabels(
  worldLabels: WorldLabelEntry[],
  playerX: number,
  playerZ: number,
  camera: THREE.Camera,
  visibleToUser: boolean,
): void {
  camera.updateMatrixWorld()
  let nearestInteract: WorldLabelEntry | null = null
  let nearestInteractD = Infinity
  for (const l of worldLabels) {
    if (l.kind !== 'interact') continue
    const ip = l.interactPos ?? l.pos
    const d = Math.hypot(ip.x - playerX, ip.z - playerZ)
    if (d <= l.radius && d < nearestInteractD) {
      nearestInteract = l
      nearestInteractD = d
    }
  }

  for (const l of worldLabels) {
    if (!l.el) continue
    const ip = l.interactPos ?? l.pos
    const d = Math.hypot(ip.x - playerX, ip.z - playerZ)
    const leavePad = 1.4
    let want: 0 | 1 | 2 = 0
    if (l.kind === 'landmark') {
      if (d <= l.softRadius) want = 2
      else if ((l.showLevel || 0) > 0 && d <= l.softRadius + leavePad) want = 2
    } else {
      if (d <= l.radius) want = nearestInteract === l ? 2 : 1
      else if (d <= l.softRadius) want = 1
      else if ((l.showLevel || 0) > 0 && d <= l.softRadius + leavePad) want = 1
    }

    const v = TMP_POI_PROJ.copy(l.pos).project(camera)
    const onScreen =
      visibleToUser && want > 0 && v.z < 1 && Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.15

    if (!onScreen) {
      if (l.showLevel !== 0) {
        l.showLevel = 0
        l.el.style.display = 'none'
      }
      continue
    }

    if (l.showLevel !== want) {
      l.showLevel = want
      const isPrompt = want === 2
      const isMarker = want === 1
      const clickable = !!l.onInteract
      l.el.className = `world-poi world-poi--${l.kind}${isMarker ? ' world-poi--marker' : ''}${
        isPrompt ? ' world-poi--prompt' : ''
      }${clickable ? ' world-poi--clickable' : ''}`
      if (l.kind === 'landmark') {
        l.el.replaceChildren()
        const title = document.createElement('span')
        title.className = 'world-poi__title'
        title.textContent = l.title
        l.el.appendChild(title)
      } else if (isMarker) {
        l.el.replaceChildren()
        const dot = document.createElement('span')
        dot.className = 'world-poi__dot'
        dot.setAttribute('aria-hidden', 'true')
        l.el.appendChild(dot)
      } else {
        l.el.replaceChildren()
        const key = document.createElement('span')
        key.className = 'world-poi__key'
        key.textContent = l.hotkey
        const copy = document.createElement('span')
        copy.className = 'world-poi__copy'
        const title = document.createElement('span')
        title.className = 'world-poi__title'
        title.textContent = l.title
        const action = document.createElement('span')
        action.className = 'world-poi__action'
        action.textContent = l.action
        copy.append(title, action)
        l.el.append(key, copy)
      }
      l.el.style.display = 'flex'
      l.el.style.opacity = isMarker ? '0.72' : '1'
    }

    const rx = Math.round((v.x * 0.5 + 0.5) * window.innerWidth * 2) * 0.5
    const ry = Math.round((-v.y * 0.5 + 0.5) * window.innerHeight * 2) * 0.5
    const isMarkerNow = want === 1
    const prev = lastLabelPos.get(l.el)
    if (!prev || prev.x !== rx || prev.y !== ry || prev.marker !== isMarkerNow) {
      lastLabelPos.set(l.el, { x: rx, y: ry, marker: isMarkerNow })
      l.el.style.transform = isMarkerNow
        ? `translate3d(${rx}px,${ry}px,0) translate(-50%,-50%)`
        : `translate3d(${rx}px,${ry}px,0) translate(-50%,-110%)`
    }
  }
}
