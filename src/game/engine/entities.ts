import * as THREE from 'three'
import { makeAnimController, type AssetLibrary } from '@/game/assets/assetLoader'
import { makeUid } from '@/game/data/catalog'
import type {
  EnemyEntity,
  EnemyType,
  ResourceKind,
  ResourceNode,
  TreasureChest,
} from '@/game/types'

export const ENEMY_CONFIGS: Record<
  EnemyType,
  {
    name: string
    hp: number
    dmg: number
    speed: number
    xp: number
    gold: number
    r: number
    range: number
    vision: number
    leash: number
    patrolR: number
  }
> = {
  goblin: {
    name: 'Goblin Scout',
    hp: 65,
    dmg: 9,
    speed: 5.0,
    xp: 32,
    gold: 18,
    r: 0.9,
    range: 2.15,
    vision: 12.5,
    leash: 22,
    patrolR: 3.6,
  },
  chieftain: {
    name: 'Goblin Chieftain',
    hp: 220,
    dmg: 16,
    speed: 4.5,
    xp: 95,
    gold: 55,
    r: 1.35,
    range: 2.55,
    vision: 14.5,
    leash: 26,
    patrolR: 4.2,
  },
  moss_golem: {
    name: 'Moss Golem',
    hp: 155,
    dmg: 15,
    speed: 3.6,
    xp: 68,
    gold: 34,
    r: 1.35,
    range: 2.45,
    vision: 13.5,
    leash: 20,
    patrolR: 4.0,
  },
  stone_golem: {
    name: 'Ironcrag Golem',
    hp: 250,
    dmg: 22,
    speed: 3.4,
    xp: 105,
    gold: 52,
    r: 1.45,
    range: 2.65,
    vision: 14,
    leash: 22,
    patrolR: 3.8,
  },
  wyvern: {
    name: 'ELDER WYVERN',
    hp: 1050,
    dmg: 30,
    speed: 5.6,
    xp: 420,
    gold: 220,
    r: 4.8,
    range: 5.6,
    vision: 32,
    leash: 48,
    patrolR: 10,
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
  }

  g.position.set(x, 0, z)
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

  g.position.set(x, 0, z)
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
  const packed = assets.cloneChar(type)

  if (packed) {
    const model = packed.root
    const scale =
      type === 'wyvern' ? 6.2 : type === 'chieftain' ? 1.32 : type.includes('golem') ? 1.38 : 0.96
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
    } else if (type === 'moss_golem' || type === 'stone_golem') {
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
            else c.color.setHex(0x94a3b8)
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
    const barBg = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 0.2),
      new THREE.MeshBasicMaterial({ color: 0x09090b, side: THREE.DoubleSide }),
    )
    barBg.position.y = type === 'chieftain' ? 3.1 : type.includes('golem') ? 3.3 : 2.55
    barBg.rotation.x = -0.7
    g.add(barBg)

    const barFill = new THREE.Mesh(
      new THREE.PlaneGeometry(1.42, 0.14),
      new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide }),
    )
    barFill.position.set(0, barBg.position.y, 0.02)
    barFill.rotation.x = -0.7
    barFill.name = 'hpFill'
    g.add(barFill)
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
): EnemyEntity {
  const cfg = ENEMY_CONFIGS[type]
  const mesh = createEnemyMesh(type, assets)
  mesh.position.set(x, 0, z)
  scene.add(mesh)
  const hx = homeX ?? x
  const hz = homeZ ?? z
  return {
    id: makeUid('mob'),
    type,
    name: cfg.name,
    x,
    z,
    homeX: hx,
    homeZ: hz,
    hp: cfg.hp,
    maxHp: cfg.hp,
    dmg: cfg.dmg,
    speed: cfg.speed,
    xp: cfg.xp,
    gold: cfg.gold,
    r: cfg.r,
    range: cfg.range,
    vision: cfg.vision,
    leash: cfg.leash,
    patrolR: cfg.patrolR,
    aiState: 'patrol',
    patrolTx: x,
    patrolTz: z,
    think: 0.4 + Math.random() * 1.2,
    atkCd: 0.8,
    specialCd: 3.5,
    mesh,
  }
}
