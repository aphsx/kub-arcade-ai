import * as THREE from 'three'
import { ENEMY_REGISTRY, getEnemyDef } from '@/game/ai/EnemyRegistry'
import { makeAnimController, type AssetLibrary } from '@/game/assets/assetLoader'
import { makeUid } from '@/game/data/catalog'
import {
  applyShieldAttachTransform,
  applyWeaponAttachTransform,
} from '@/game/rendering/equipmentVisuals'
import { getTerrainHeight } from '@/game/world/Heightmap'
import type {
  EnemyEntity,
  EnemyType,
  ResourceKind,
  ResourceNode,
  TreasureChest,
} from '@/game/types'

/** Re-exported data-driven Bestiary from EnemyRegistry (23 archetypes + 6 bosses). */
export const ENEMY_CONFIGS = ENEMY_REGISTRY

// Shared HP bar geometries & materials + per-archetype cached bounding height
// (avoids 188x Box3 skinned-mesh traversals & 564 geometry/material allocations on startup)
const cachedEnemyTopY = new Map<EnemyType, number>()
const sharedHpGeoCache = new Map<string, THREE.PlaneGeometry>()
const sharedHpMatCache = new Map<string, THREE.MeshBasicMaterial>()

function getSharedHpGeo(key: string, w: number, h: number, translateHalfX = false): THREE.PlaneGeometry {
  let geo = sharedHpGeoCache.get(key)
  if (!geo) {
    geo = new THREE.PlaneGeometry(w, h)
    if (translateHalfX) geo.translate(w * 0.5, 0, 0)
    sharedHpGeoCache.set(key, geo)
  }
  return geo
}

function getSharedHpMat(color: number, opacity: number): THREE.MeshBasicMaterial {
  const key = `${color}_${opacity}`
  let mat = sharedHpMatCache.get(key)
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      opacity,
    })
    sharedHpMatCache.set(key, mat)
  }
  return mat
}

export function createResourceNodeEntity(
  parent: THREE.Object3D,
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
  } else if (kind === 'herb') {
    maxHp = 30
    const leafMat = new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      emissive: 0x16a34a,
      emissiveIntensity: 0.45,
      roughness: 0.65,
      flatShading: true,
    })
    const bloomMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xeab308,
      emissiveIntensity: 0.7,
      roughness: 0.4,
    })
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2
      const frond = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.9, 5), leafMat)
      frond.position.set(Math.cos(a) * 0.35, 0.42, Math.sin(a) * 0.35)
      frond.rotation.z = Math.cos(a) * 0.38
      frond.rotation.x = -Math.sin(a) * 0.38
      g.add(frond)
    }
    const bloom = new THREE.Mesh(new THREE.DodecahedronGeometry(0.26, 0), bloomMat)
    bloom.position.y = 0.85
    g.add(bloom)
  } else if (kind === 'coral') {
    maxHp = 50
    const coralMat = new THREE.MeshStandardMaterial({
      color: 0xfb7185,
      emissive: 0xe11d48,
      emissiveIntensity: 0.45,
      roughness: 0.5,
      flatShading: true,
    })
    const pearlMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.65,
      metalness: 0.3,
      roughness: 0.15,
    })
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4
      const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.28, 1.15, 6), coralMat)
      branch.position.set(Math.cos(a) * 0.32, 0.58, Math.sin(a) * 0.32)
      branch.rotation.z = Math.cos(a) * 0.3
      branch.rotation.x = -Math.sin(a) * 0.3
      g.add(branch)
    }
    const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 8), pearlMat)
    pearl.position.y = 0.55
    g.add(pearl)
  } else if (kind === 'sunstone') {
    maxHp = 75
    const base = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.9, 0),
      new THREE.MeshStandardMaterial({ color: 0x9a3412, flatShading: true }),
    )
    base.position.y = 0.55
    g.add(base)
    const sunMat = new THREE.MeshStandardMaterial({
      color: 0xfb923c,
      emissive: 0xf97316,
      emissiveIntensity: 0.9,
      metalness: 0.35,
      roughness: 0.25,
      flatShading: true,
    })
    for (let i = 0; i < 3; i++) {
      const sp = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), sunMat)
      sp.position.set((i - 1) * 0.4, 1.15, (i % 2) * 0.2)
      sp.scale.set(0.75, 1.65, 0.75)
      g.add(sp)
    }
  } else if (kind === 'frostcrystal') {
    maxHp = 90
    const iceMat = new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.95,
      metalness: 0.25,
      roughness: 0.12,
      flatShading: true,
    })
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2
      const shard = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.55, 5), iceMat)
      shard.position.set(Math.cos(a) * 0.36, 0.95, Math.sin(a) * 0.36)
      shard.rotation.z = Math.cos(a) * 0.24
      shard.rotation.x = -Math.sin(a) * 0.24
      g.add(shard)
    }
  }

  g.position.set(x, getTerrainHeight(x, z), z)
  parent.add(g)
  return { id: makeUid('node'), kind, x, z, hp: maxHp, maxHp, mesh: g, alive: true, respawn: 0, isEvent }
}

export function createTreasureChestEntity(
  parent: THREE.Object3D,
  x: number,
  z: number,
  goldAmount: number,
  isEvent = false,
  assets?: AssetLibrary,
): TreasureChest {
  const g = new THREE.Group()
  let lid: THREE.Object3D | null = null

  const chestKey = isEvent || goldAmount >= 80 ? 'kk_chest_gold' : 'kk_chest'
  const glbChest = assets?.clonePropOrTownV2(chestKey, 0.92)
  if (glbChest) {
    glbChest.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true
        o.receiveShadow = true
      }
      if (!lid && o.name.toLowerCase().includes('lid')) {
        lid = o
      }
    })
    g.add(glbChest)
    if (!lid) {
      const dummyLid = new THREE.Object3D()
      g.add(dummyLid)
      lid = dummyLid
    }
  } else {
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

    const fallbackLid = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 0.32, 0.9),
      new THREE.MeshStandardMaterial({ color: isEvent ? 0xf59e0b : 0x92400e }),
    )
    fallbackLid.position.y = 0.92
    g.add(fallbackLid)
    lid = fallbackLid
  }

  g.position.set(x, getTerrainHeight(x, z), z)
  parent.add(g)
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

const ROOTWOKEN_BASIC_ANIM_ALIASES: Record<string, string[]> = {
  idle: ['idle-loop'],
  walk: ['move-loop'],
  sprint: ['run-loop', 'move-loop'],
  melee: ['signature', 'juggle'],
  melee_axe: ['signature', 'juggle'],
  shoot_magic: ['juggle', 'signature'],
  hit: ['hit'],
  death: ['death'],
  spawn: ['spawn'],
}

const ROOTWOKEN_SWORDSMAN_ANIM_ALIASES: Record<string, string[]> = {
  idle: ['idle-loop'],
  walk: ['move-loop'],
  sprint: ['run-loop', 'move-loop'],
  melee: ['slash', 'side_swipe'],
  melee_axe: ['overhead', 'side_swipe', 'slash'],
  shoot_magic: ['side_swipe', 'signature'],
  breath: ['signature', 'overhead'],
  hit: ['hit'],
  death: ['death'],
  spawn: ['spawn'],
}

export function createEnemyMesh(type: EnemyType, assets: AssetLibrary): THREE.Group {
  const g = new THREE.Group()
  const def = getEnemyDef(type)
  const packed = assets.loadModelWithFallback(
    def.modelKey,
    def.fallbackModelKey,
    type === 'wyvern' ? undefined : def.tintColor,
    def.scale,
  )

  if (packed) {
    const model = packed.root

    if (type === 'wyvern') {
      // Quaternius Dragon Evolved -> brighter crimson world-boss look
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
    } else if (def.flying) {
      model.position.y = 0.85
    }

    g.add(model)
    const mixer = new THREE.AnimationMixer(model)
    const isDragonRig = def.fallbackModelKey === 'wyvern' && packed.isFallback !== false
    const isRootwokenBasic = def.fallbackModelKey === 'rootwoken_skeleton' && packed.isFallback !== false
    const isRootwokenSwordsman = def.fallbackModelKey === 'rootwoken_swordsman' && packed.isFallback !== false
    const isCustomAnimatedRig = isDragonRig || isRootwokenBasic || isRootwokenSwordsman
    const actions = isDragonRig
      ? assets.bindClipAnims(mixer, packed.animations, WYVERN_ANIM_ALIASES)
      : isRootwokenBasic
        ? assets.bindClipAnims(mixer, packed.animations, ROOTWOKEN_BASIC_ANIM_ALIASES)
        : isRootwokenSwordsman
          ? assets.bindClipAnims(mixer, packed.animations, ROOTWOKEN_SWORDSMAN_ANIM_ALIASES)
          : packed.animMap && !packed.isFallback
            ? assets.bindClipAnims(mixer, packed.animations, {
                idle: packed.animMap.idle ? [packed.animMap.idle] : ['Idle'],
                walk: packed.animMap.walk ? [packed.animMap.walk] : ['Walk'],
                sprint: packed.animMap.sprint ? [packed.animMap.sprint] : ['Run'],
                melee: packed.animMap.attack ? [packed.animMap.attack] : ['Attack'],
                melee_axe: packed.animMap.attack ? [packed.animMap.attack] : ['Attack'],
                shoot_magic: packed.animMap.attack ? [packed.animMap.attack] : ['Attack'],
                hit: packed.animMap.hit ? [packed.animMap.hit] : ['Hit'],
                death: packed.animMap.death ? [packed.animMap.death] : ['Death'],
              })
            : assets.bindSharedAnims(mixer, model)
    const anim = makeAnimController(mixer, actions)
    g.userData.mixer = mixer
    g.userData.anim = anim
    anim.play('idle', { force: true })

    if (!isCustomAnimatedRig && packed.isFallback !== false) {
      const rHand = model.getObjectByName('handslot.r') || model.getObjectByName('handslotr')
      const lHand = model.getObjectByName('handslot.l') || model.getObjectByName('handslotl')
      if (def.weaponKey) {
        const wHand = def.weaponKey === 'bow' ? lHand || rHand : rHand || lHand
        if (wHand) {
          const w = assets.cloneWeaponModel(def.weaponKey)
          if (w) {
            applyWeaponAttachTransform(w, def.weaponKey, false)
            wHand.add(w)
          }
        }
      }
      if (def.shield && lHand) {
        const sh = assets.cloneWeaponModel('shield')
        if (sh) {
          applyShieldAttachTransform(sh)
          lHand.add(sh)
        }
      }
    }
  }

  if (type !== 'wyvern') {
    const isMiniBoss = def.role === 'boss'
    const isBruiser = def.role === 'bruiser'

    // Dynamically measure scaled 3D model height once per archetype so HP bar NEVER clips inside big monsters
    let topY = cachedEnemyTopY.get(type)
    if (topY === undefined) {
      topY = isMiniBoss ? 4.6 : isBruiser ? 3.2 : type === 'void_wraith' ? 3.6 : 2.3
      if (packed) {
        g.updateMatrixWorld(true)
        const box = new THREE.Box3().setFromObject(packed.root)
        if (Number.isFinite(box.max.y) && box.max.y > 0.5) {
          topY = box.max.y
        }
      }
      cachedEnemyTopY.set(type, topY)
    }

    const tierKey = isMiniBoss ? 'boss' : isBruiser ? 'bruiser' : 'normal'
    const barW = isMiniBoss ? 2.9 : isBruiser ? 2.15 : 1.7
    const barH = isMiniBoss ? 0.32 : isBruiser ? 0.24 : 0.2
    const pad = 0.08
    const innerW = barW - pad * 2
    const innerH = barH - pad * 2

    const barGroup = new THREE.Group()
    barGroup.name = 'hpBarGroup'
    barGroup.position.y = Math.max(2.6, topY + (isMiniBoss ? 0.85 : 0.65))
    g.userData.hpBarGroup = barGroup

    // Outer frame (gold for Mini-Boss, amber for Bruiser, dark slate for normal)
    const borderColor = isMiniBoss ? 0xfbbf24 : isBruiser ? 0xf59e0b : 0x161820
    const barBorder = new THREE.Mesh(
      getSharedHpGeo(`border_${tierKey}`, barW + 0.1, barH + 0.1),
      getSharedHpMat(borderColor, 0.95),
    )
    barBorder.renderOrder = 998
    barGroup.add(barBorder)

    const barBg = new THREE.Mesh(
      getSharedHpGeo(`bg_${tierKey}`, barW, barH),
      getSharedHpMat(0x09090b, 0.92),
    )
    barBg.renderOrder = 999
    barGroup.add(barBg)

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
      getSharedHpGeo(`fill_${tierKey}`, innerW, innerH, true),
      getSharedHpMat(fillColor, 1),
    )
    barFill.position.set(-innerW * 0.5, 0, 0.01)
    barFill.renderOrder = 1000
    barFill.name = 'hpFill'
    barGroup.add(barFill)

    // Optional gold Poise bar beneath HP bar for Bosses & Bruisers
    if (isMiniBoss || isBruiser) {
      const pH = isMiniBoss ? 0.11 : 0.08
      const pBg = new THREE.Mesh(
        getSharedHpGeo(`pbg_${tierKey}`, barW, pH),
        getSharedHpMat(0x161820, 0.92),
      )
      pBg.position.set(0, -(barH * 0.5 + pH * 0.5 + 0.04), 0)
      pBg.renderOrder = 999
      barGroup.add(pBg)

      const pFillGeo = new THREE.PlaneGeometry(innerW, Math.max(0.04, pH - 0.03))
      pFillGeo.translate(innerW * 0.5, 0, 0)
      const pFill = new THREE.Mesh(pFillGeo, getSharedHpMat(0xfbbf24, 0.96))
      pFill.name = 'poiseFill'
      pFill.position.set(-innerW * 0.5, -(barH * 0.5 + pH * 0.5 + 0.04), 0.01)
      pFill.renderOrder = 1000
      barGroup.add(pFill)
    }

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
  forceElite = false,
): EnemyEntity {
  const cfg = ENEMY_CONFIGS[type]
  const mesh = createEnemyMesh(type, assets)
  mesh.position.set(x, getTerrainHeight(x, z), z)

  const canBeElite = cfg.role !== 'boss'
  const eliteChance = cfg.zoneId >= 6 ? 0.16 : 0.12
  const isElite = canBeElite && (forceElite || Math.random() < eliteChance)
  const eliteAffixes: Array<'vampiric' | 'fire_ring' | 'teleporter' | 'frost_aura'> = []

  let hp = cfg.hp
  let dmg = cfg.dmg
  let xp = cfg.xp
  let gold = cfg.gold
  let maxPoise =
    cfg.role === 'boss'
      ? Math.min(600, 240 + cfg.zoneId * 48)
      : cfg.role === 'bruiser'
        ? Math.min(220, 120 + cfg.zoneId * 12)
        : Math.min(100, 40 + cfg.zoneId * 8)

  if (isElite) {
    mesh.scale.multiplyScalar(1.25)
    hp = Math.round(hp * 2.6)
    dmg = Math.round(dmg * 1.35)
    xp = Math.round(xp * 3.5)
    gold = Math.round(gold * 4.0)
    maxPoise = Math.min(220, Math.round(maxPoise * 1.8))

    const affixPool: Array<'vampiric' | 'fire_ring' | 'teleporter' | 'frost_aura'> = [
      'vampiric',
      'fire_ring',
      'teleporter',
      'frost_aura',
    ]
    const count = cfg.zoneId >= 5 || forceElite ? 2 : 1
    for (let i = 0; i < count && affixPool.length > 0; i++) {
      const idx = Math.floor(Math.random() * affixPool.length)
      eliteAffixes.push(affixPool.splice(idx, 1)[0])
    }

    // Golden elite ground ring aura
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(cfg.r * 0.95, cfg.r * 1.28, 24),
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    )
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.08
    mesh.add(ring)
  }

  scene.add(mesh)
  const hx = homeX ?? x
  const hz = homeZ ?? z

  return {
    id: makeUid('mob'),
    type,
    role: cfg.role,
    name: isElite ? `[ELITE] ${cfg.name}` : cfg.name,
    x,
    z,
    homeX: hx,
    homeZ: hz,
    hp,
    maxHp: hp,
    def: cfg.def,
    dmg,
    speed: cfg.speed,
    xp,
    gold,
    r: isElite ? cfg.r * 1.15 : cfg.r,
    range: cfg.range,
    preferredRange: cfg.preferredRange,
    vision: cfg.vision,
    leash: cfg.leash,
    patrolR: cfg.patrolR,
    windup: cfg.windup,
    atkInterval: cfg.atkInterval,
    poise: cfg.poise,
    maxPoise,
    poiseCurrent: maxPoise,
    poiseBrokenTimer: 0,
    poiseRegenDelay: 0,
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
    isElite,
    eliteAffixes,
    eliteAffixCd: isElite ? 3.5 + Math.random() * 2.5 : 0,
    archetypeCd: 2.5 + Math.random() * 2.0,
    statuses: [],
    isEvent,
    isRift: false,
    mesh,
  }
}
