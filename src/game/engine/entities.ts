import * as THREE from 'three'
import { makeAnimController, type AssetLibrary } from '@/game/assets/assetLoader'
import { makeUid } from '@/game/data/catalog'
import { getTerrainHeight } from '@/game/world/Heightmap'
import type {
  EnemyEntity,
  EnemyRole,
  EnemyType,
  ResourceKind,
  ResourceNode,
  TreasureChest,
} from '@/game/types'

export const ENEMY_CONFIGS: Record<
  EnemyType,
  {
    name: string
    role: EnemyRole
    hp: number
    def: number
    dmg: number
    speed: number
    xp: number
    gold: number
    r: number
    range: number
    preferredRange: number
    vision: number
    leash: number
    patrolR: number
    windup: number
    atkInterval: number
    poise: number
    flying: boolean
    specialCd: number
  }
> = {
  goblin: {
    name: 'Goblin Scout',
    role: 'skirmisher',
    hp: 100,
    def: 10,
    dmg: 14,
    speed: 5.2,
    xp: 45,
    gold: 20,
    r: 0.72,
    range: 2.0,
    preferredRange: 0,
    vision: 13.5,
    leash: 24,
    patrolR: 3.8,
    windup: 0.28,
    atkInterval: 1.05,
    poise: 0.1,
    flying: false,
    specialCd: 99,
  },
  chieftain: {
    name: 'Goblin Chieftain',
    role: 'bruiser',
    hp: 550,
    def: 20,
    dmg: 26,
    speed: 4.5,
    xp: 165,
    gold: 68,
    r: 1.1,
    range: 2.65,
    preferredRange: 0,
    vision: 15.0,
    leash: 26,
    patrolR: 4.2,
    windup: 0.42,
    atkInterval: 1.35,
    poise: 0.55,
    flying: false,
    specialCd: 5.5,
  },
  warlord: {
    name: 'GOBLIN WARLORD',
    role: 'boss',
    hp: 2600,
    def: 35,
    dmg: 42,
    speed: 4.9,
    xp: 520,
    gold: 220,
    r: 1.45,
    range: 3.4,
    preferredRange: 0,
    vision: 18.0,
    leash: 28,
    patrolR: 5.0,
    windup: 0.48,
    atkInterval: 1.35,
    poise: 0.85,
    flying: false,
    specialCd: 4.8,
  },
  moss_golem: {
    name: 'Moss Golem',
    role: 'caster',
    hp: 380,
    def: 25,
    dmg: 24,
    speed: 3.5,
    xp: 130,
    gold: 48,
    r: 1.1,
    range: 12.0,
    preferredRange: 8.5,
    vision: 15.5,
    leash: 25,
    patrolR: 3.8,
    windup: 0.46,
    atkInterval: 1.65,
    poise: 0.4,
    flying: false,
    specialCd: 6.5,
  },
  stone_golem: {
    name: 'Ironcrag Golem',
    role: 'bruiser',
    hp: 950,
    def: 50,
    dmg: 38,
    speed: 3.3,
    xp: 260,
    gold: 88,
    r: 1.25,
    range: 2.85,
    preferredRange: 0,
    vision: 14.5,
    leash: 24,
    patrolR: 3.8,
    windup: 0.56,
    atkInterval: 1.7,
    poise: 0.85,
    flying: false,
    specialCd: 6.2,
  },
  colossus: {
    name: 'OBSIDIAN COLOSSUS',
    role: 'boss',
    hp: 5800,
    def: 70,
    dmg: 58,
    speed: 3.6,
    xp: 980,
    gold: 380,
    r: 1.85,
    range: 3.8,
    preferredRange: 0,
    vision: 20.0,
    leash: 30,
    patrolR: 5.5,
    windup: 0.62,
    atkInterval: 1.65,
    poise: 1.0,
    flying: false,
    specialCd: 4.6,
  },
  void_wraith: {
    name: 'Void Wraith',
    role: 'caster',
    hp: 2100,
    def: 130,
    dmg: 68,
    speed: 5.4,
    xp: 640,
    gold: 195,
    r: 1.15,
    range: 13.5,
    preferredRange: 9.0,
    vision: 18.0,
    leash: 30,
    patrolR: 6.0,
    windup: 0.42,
    atkInterval: 1.35,
    poise: 0.65,
    flying: true,
    specialCd: 5.0,
  },
  wyvern: {
    name: 'ELDER WYVERN',
    role: 'boss',
    hp: 15000,
    def: 90,
    dmg: 74,
    speed: 5.8,
    xp: 2400,
    gold: 750,
    r: 3.4,
    range: 5.4,
    preferredRange: 0,
    vision: 32,
    leash: 38,
    patrolR: 7.5,
    windup: 0.52,
    atkInterval: 1.45,
    poise: 1.0,
    flying: true,
    specialCd: 4.0,
  },
}

export function createResourceNodeEntity(
  scene: THREE.Scene,
  trunkMat: THREE.MeshStandardMaterial,
  kind: ResourceKind,
  x: number,
  z: number,
  isEvent = false,
): ResourceNode {
  const g = new THREE.Group()
  let maxHp = 45

  if (kind === 'wood') {
    maxHp = 40
    const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, 0.8, 7), trunkMat)
    stump.position.y = 0.4
    stump.castShadow = true
    g.add(stump)
    const log1 = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 1.6, 7), trunkMat)
    log1.rotation.z = Math.PI / 2
    log1.position.set(0.3, 0.95, 0.25)
    g.add(log1)
  } else if (kind === 'iron') {
    maxHp = 65
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.05, 0),
      new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85, flatShading: true }),
    )
    rock.position.y = 0.85
    rock.castShadow = true
    g.add(rock)
  } else if (kind === 'rune') {
    maxHp = 60
    const mat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x0891b2,
      emissiveIntensity: 0.7,
      flatShading: true,
    })
    const c1 = new THREE.Mesh(new THREE.OctahedronGeometry(0.85, 0), mat)
    c1.position.y = 1.0
    c1.scale.set(0.7, 1.4, 0.7)
    g.add(c1)
    const c2 = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), mat)
    c2.position.set(0.55, 0.65, 0.3)
    g.add(c2)
  } else if (kind === 'mythril') {
    maxHp = isEvent ? 55 : 80
    const base = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.95, 0),
      new THREE.MeshStandardMaterial({ color: 0x334155, flatShading: true }),
    )
    base.position.y = 0.6
    g.add(base)
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x0284c7,
      emissiveIntensity: 0.9,
      metalness: 0.4,
      roughness: 0.2,
      flatShading: true,
    })
    for (let i = 0; i < 3; i++) {
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.45, 5), crystalMat)
      sp.position.set((i - 1) * 0.42, 1.25, (i % 2) * 0.25)
      sp.rotation.z = (i - 1) * 0.28
      g.add(sp)
    }
  } else if (kind === 'astralOre') {
    maxHp = isEvent ? 70 : 110
    const base = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.05, 0),
      new THREE.MeshStandardMaterial({ color: 0x1e1b4b, flatShading: true }),
    )
    base.position.y = 0.65
    g.add(base)
    const astralMat = new THREE.MeshStandardMaterial({
      color: 0xd8b4fe,
      emissive: 0x9333ea,
      emissiveIntensity: 1.15,
      metalness: 0.5,
      roughness: 0.15,
      flatShading: true,
    })
    for (let i = 0; i < 4; i++) {
      const sp = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), astralMat)
      sp.position.set(Math.cos((i * Math.PI) / 2) * 0.45, 1.35, Math.sin((i * Math.PI) / 2) * 0.45)
      sp.scale.set(0.7, 1.8, 0.7)
      g.add(sp)
    }
  }

  g.position.set(x, getTerrainHeight(x, z), z)
  scene.add(g)
  return { id: makeUid('node'), kind, x, z, hp: maxHp, maxHp, mesh: g, alive: true, respawn: 0, isEvent }
}

export function createTreasureChestEntity(
  scene: THREE.Scene,
  x: number,
  z: number,
  goldAmount: number,
  isEvent = false,
): TreasureChest {
  const g = new THREE.Group()
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(1.3, 0.75, 0.9),
    new THREE.MeshStandardMaterial({ color: isEvent ? 0xd97706 : 0x78350f, roughness: 0.7 }),
  )
  box.position.y = 0.38
  box.castShadow = true
  g.add(box)

  const trim = new THREE.Mesh(
    new THREE.BoxGeometry(1.36, 0.16, 0.94),
    new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.7 }),
  )
  trim.position.y = 0.68
  g.add(trim)

  const lid = new THREE.Mesh(
    new THREE.BoxGeometry(1.3, 0.32, 0.9),
    new THREE.MeshStandardMaterial({ color: isEvent ? 0xf59e0b : 0x92400e }),
  )
  lid.position.y = 0.92
  g.add(lid)

  g.position.set(x, getTerrainHeight(x, z), z)
  scene.add(g)
  return { id: makeUid('chest'), x, z, mesh: g, lid, opened: false, respawn: 0, gold: goldAmount, isEvent }
}

const WYVERN_ANIM_ALIASES: Record<string, string[]> = {
  idle: ['Flying_Idle'],
  walk: ['Fast_Flying', 'Flying_Idle'],
  sprint: ['Fast_Flying', 'Flying_Idle'],
  // Quaternius pack has no fire-breath clip — Punch = rear-up windup, Headbutt = bite
  melee: ['Headbutt', 'Punch'],
  breath: ['Punch', 'Headbutt'],
  hit: ['HitReact'],
  death: ['Death'],
}

export function createEnemyMesh(type: EnemyType, assets: AssetLibrary): THREE.Group {
  const g = new THREE.Group()
  const assetKey =
    type === 'warlord'
      ? 'chieftain'
      : type === 'colossus'
        ? 'stone_golem'
        : type === 'void_wraith'
          ? 'moss_golem'
          : type
  const packed = assets.cloneChar(assetKey)

  if (packed) {
    const model = packed.root
    const scale =
      type === 'wyvern'
        ? 6.2
        : type === 'colossus'
          ? 2.05
          : type === 'warlord'
            ? 1.78
            : type === 'void_wraith'
              ? 1.48
              : type === 'chieftain'
                ? 1.32
                : type.includes('golem')
                  ? 1.38
                  : 0.96
    model.scale.setScalar(scale)

    if (type === 'wyvern') {
      // Quaternius Dragon Evolved → brighter crimson last-boss look
      model.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (!mesh.isMesh || !mesh.material) return
        const wasArray = Array.isArray(mesh.material)
        const src: THREE.Material[] = Array.isArray(mesh.material)
          ? mesh.material
          : [mesh.material]
        const mapped = src.map((m) => {
          const c = m.clone() as THREE.MeshStandardMaterial
          const name = (m.name || '').toLowerCase()
          if (c.color) {
            if (name.includes('horn')) c.color.setHex(0xfde68a)
            else if (name.includes('secondary')) c.color.setHex(0xfbbf24)
            else if (name.includes('eye_white') || name.includes('eye white')) c.color.setHex(0xfef3c7)
            else if (name.includes('eye_black') || name.includes('eye black')) c.color.setHex(0x0f172a)
            else {
              c.color.setHex(0xb91c1c)
              c.emissive?.setHex(0x7f1d1d)
              if (c.emissiveIntensity != null) c.emissiveIntensity = 0.35
            }
          }
          return c
        })
        mesh.material = wasArray ? mapped : mapped[0]
      })
      model.position.y = 1.1
    } else if (
      type === 'moss_golem' ||
      type === 'stone_golem' ||
      type === 'warlord' ||
      type === 'colossus' ||
      type === 'void_wraith'
    ) {
      model.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (!mesh.isMesh || !mesh.material) return
        const wasArray = Array.isArray(mesh.material)
        const src: THREE.Material[] = Array.isArray(mesh.material)
          ? mesh.material
          : [mesh.material]
        const mapped = src.map((m) => {
          const c = m.clone() as THREE.MeshStandardMaterial
          if (c.color) {
            if (type === 'moss_golem') c.color.offsetHSL(0.3, 0.25, -0.05)
            else if (type === 'warlord') {
              c.color.lerp(new THREE.Color(0xb91c1c), 0.5)
              c.emissive?.setHex(0x7f1d1d)
              if (c.emissiveIntensity != null) c.emissiveIntensity = 0.2
            } else if (type === 'colossus') {
              c.color.lerp(new THREE.Color(0x1e293b), 0.6)
              c.emissive?.setHex(0x6d28d9)
              if (c.emissiveIntensity != null) c.emissiveIntensity = 0.28
            } else if (type === 'void_wraith') {
              c.color.lerp(new THREE.Color(0x3b0764), 0.55)
              c.emissive?.setHex(0x6b21a8)
              if (c.emissiveIntensity != null) c.emissiveIntensity = 0.24
              c.transparent = true
              c.opacity = 0.84
            } else c.color.setHex(0x94a3b8)
          }
          return c
        })
        mesh.material = wasArray ? mapped : mapped[0]
      })
    }

    g.add(model)
    const mixer = new THREE.AnimationMixer(model)
    const actions =
      type === 'wyvern'
        ? assets.bindClipAnims(mixer, packed.animations, WYVERN_ANIM_ALIASES)
        : assets.bindSharedAnims(mixer, model)
    const anim = makeAnimController(mixer, actions)
    g.userData.mixer = mixer
    g.userData.anim = anim
    anim.play('idle', { force: true })

    if (type !== 'wyvern') {
      const rHand = model.getObjectByName('handslot.r') || model.getObjectByName('handslotr')
      const lHand = model.getObjectByName('handslot.l') || model.getObjectByName('handslotl')
      if (type === 'chieftain' && rHand) {
        const w = assets.cloneWeaponModel('axe')
        if (w) {
          w.rotation.set(Math.PI / 2, 0, 0)
          rHand.add(w)
        }
        if (lHand) {
          const sh = assets.cloneWeaponModel('shield')
          if (sh) {
            sh.rotation.set(0, Math.PI / 2, 0)
            lHand.add(sh)
          }
        }
      } else if (type === 'moss_golem' && rHand) {
        const st = assets.cloneWeaponModel('staff')
        if (st) {
          st.rotation.set(Math.PI / 2, 0, 0)
          rHand.add(st)
        }
      } else if ((type === 'goblin' || type === 'stone_golem') && rHand) {
        const bl = assets.cloneWeaponModel('blade')
        if (bl) {
          bl.rotation.set(Math.PI / 2, 0, 0)
          rHand.add(bl)
        }
      }
    }
  }

  if (type !== 'wyvern') {
    const isMiniBoss = type === 'warlord' || type === 'colossus'
    const isBruiser = type === 'chieftain' || type === 'stone_golem'

    // Dynamically measure scaled 3D model height so HP bar NEVER clips inside big monsters
    let topY = isMiniBoss ? 4.6 : isBruiser ? 3.2 : type === 'void_wraith' ? 3.6 : 2.3
    if (packed) {
      g.updateMatrixWorld(true)
      const box = new THREE.Box3().setFromObject(packed.root)
      if (Number.isFinite(box.max.y) && box.max.y > 0.5) {
        topY = box.max.y
      }
    }

    const barW = isMiniBoss ? 2.9 : isBruiser ? 2.15 : 1.7
    const barH = isMiniBoss ? 0.32 : isBruiser ? 0.24 : 0.2
    const pad = 0.08
    const innerW = barW - pad * 2
    const innerH = barH - pad * 2

    const barGroup = new THREE.Group()
    barGroup.name = 'hpBarGroup'
    barGroup.position.y = Math.max(2.6, topY + (isMiniBoss ? 0.85 : 0.65))

    // Outer frame (gold for Mini-Boss, amber for Bruiser, dark slate for normal)
    const borderColor = isMiniBoss ? 0xfbbf24 : isBruiser ? 0xf59e0b : 0x161820
    const barBorder = new THREE.Mesh(
      new THREE.PlaneGeometry(barW + 0.1, barH + 0.1),
      new THREE.MeshBasicMaterial({
        color: borderColor,
        side: THREE.DoubleSide,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        opacity: 0.95,
      }),
    )
    barBorder.renderOrder = 998
    barGroup.add(barBorder)

    const barBg = new THREE.Mesh(
      new THREE.PlaneGeometry(barW, barH),
      new THREE.MeshBasicMaterial({
        color: 0x09090b,
        side: THREE.DoubleSide,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        opacity: 0.92,
      }),
    )
    barBg.renderOrder = 999
    barGroup.add(barBg)

    const fillGeo = new THREE.PlaneGeometry(innerW, innerH)
    fillGeo.translate(innerW * 0.5, 0, 0)
    const fillColor = isMiniBoss
      ? 0xf43f5e
      : type === 'void_wraith'
        ? 0xc084fc
        : type === 'chieftain'
          ? 0xf59e0b
          : type === 'moss_golem'
            ? 0x22d3ee
            : 0xef4444
    const barFill = new THREE.Mesh(
      fillGeo,
      new THREE.MeshBasicMaterial({
        color: fillColor,
        side: THREE.DoubleSide,
        depthTest: false,
        depthWrite: false,
        transparent: true,
      }),
    )
    barFill.position.set(-innerW * 0.5, 0, 0.01)
    barFill.renderOrder = 1000
    barFill.name = 'hpFill'
    barGroup.add(barFill)

    g.add(barGroup)
  }

  return g
}

export function createEnemyEntity(
  scene: THREE.Scene,
  assets: AssetLibrary,
  type: EnemyType,
  x: number,
  z: number,
  homeX?: number,
  homeZ?: number,
  isEvent = false,
): EnemyEntity {
  const cfg = ENEMY_CONFIGS[type]
  const mesh = createEnemyMesh(type, assets)
  mesh.position.set(x, getTerrainHeight(x, z), z)
  scene.add(mesh)
  const hx = homeX ?? x
  const hz = homeZ ?? z
  return {
    id: makeUid('mob'),
    type,
    role: cfg.role,
    name: cfg.name,
    x,
    z,
    homeX: hx,
    homeZ: hz,
    hp: cfg.hp,
    maxHp: cfg.hp,
    def: cfg.def,
    dmg: cfg.dmg,
    speed: cfg.speed,
    xp: cfg.xp,
    gold: cfg.gold,
    r: cfg.r,
    range: cfg.range,
    preferredRange: cfg.preferredRange,
    vision: cfg.vision,
    leash: cfg.leash,
    patrolR: cfg.patrolR,
    windup: cfg.windup,
    atkInterval: cfg.atkInterval,
    poise: cfg.poise,
    flying: cfg.flying,
    aiState: 'patrol',
    patrolTx: x,
    patrolTz: z,
    think: 0.4 + Math.random() * 1.2,
    atkCd: 0.5,
    specialCd: cfg.specialCd * (0.65 + Math.random() * 0.35),
    recoverTimer: 0,
    pendingAtk: null,
    kbX: 0,
    kbZ: 0,
    phase: 1,
    isElite: false,
    eliteAffixes: [],
    statuses: [],
    isEvent,
    isRift: false,
    mesh,
  }
}
