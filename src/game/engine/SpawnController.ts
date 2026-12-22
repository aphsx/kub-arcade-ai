import * as THREE from 'three'
import { monsterSound } from '@/game/audio/cues'
import {
  buildTerrainConformingArc,
  buildTerrainConformingDisc,
  buildTerrainConformingRing,
} from '@/game/rendering/vfx/terrainDecal'
import { fitToBounds, type AssetLibrary } from '@/game/assets/assetLoader'
import { getMultishotPerProjectileMul } from '@/game/combat/DamageFormula'
import { makeUid } from '@/game/data/catalog'
import type { VfxManager } from '@/game/rendering/vfx/VfxManager'
import type { AudioSynth } from '@/game/systems/audio'
import type {
  AoeWarning,
  EnemyEntity,
  ItemInstance,
  ProjectileEntity,
  ProjectileStyle,
  Rarity,
  WorldDropEntity,
} from '@/game/types'
import {
  getSharedBasicMaterial,
  getSharedCylinderGeometry,
  getSharedSphereGeometry,
  markSharedGpuResources,
} from '@/game/rendering/sharedGpuResources'
import { getWalkableHeight } from '@/game/world/Heightmap'

export interface SpawnHost {
  scene: THREE.Scene
  playerGroup: THREE.Group
  aimPoint: THREE.Vector3
  aoeWarnings: AoeWarning[]
  projectiles: ProjectileEntity[]
  worldDrops: WorldDropEntity[]
  vfxManager: VfxManager
  audio: AudioSynth
  assets?: AssetLibrary
  rarityBeamColor: (rarity: Rarity) => number
}

export function spawnGroundRingAoe(
  host: SpawnHost,
  opts: {
    x: number
    z: number
    r: number
    timer: number
    dmg: number
    color: number
    fxColor?: number
    knockback?: number
    hitLabel?: string
    sourceId?: string
  },
): void {
  const group = new THREE.Group()
  const { geo: borderGeo, baseY } = buildTerrainConformingRing(
    opts.x,
    opts.z,
    Math.max(0.2, opts.r - 0.24),
    opts.r,
    32,
    0.18,
  )
  group.position.set(opts.x, baseY, opts.z)

  const border = new THREE.Mesh(
    borderGeo,
    new THREE.MeshBasicMaterial({
      color: opts.color,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  )
  group.add(border)

  const { geo: fillGeo } = buildTerrainConformingDisc(opts.x, opts.z, opts.r, 24, 4, 0.14)
  const fill = new THREE.Mesh(
    fillGeo,
    new THREE.MeshBasicMaterial({
      color: opts.color,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  )
  fill.scale.setScalar(0.05)
  group.add(fill)

  host.scene.add(group)
  host.aoeWarnings.push({
    x: opts.x,
    z: opts.z,
    r: opts.r,
    timer: opts.timer,
    maxTimer: opts.timer,
    dmg: opts.dmg,
    mesh: group,
    fillMesh: fill,
    kind: 'ring',
    knockback: opts.knockback,
    hitLabel: opts.hitLabel,
    fxColor: opts.fxColor ?? opts.color,
    sourceId: opts.sourceId,
  })
}

export function spawnEnemyMeleeTelegraph(
  host: SpawnHost,
  e: EnemyEntity,
  range: number,
  arcAngle: number,
  colorHex: number,
): THREE.Mesh {
  const outerR = Math.max(1.2, range)
  const innerR = Math.max(0.3, e.r * 0.45)
  const { geo, baseY } = buildTerrainConformingArc(
    e.x,
    e.z,
    innerR,
    outerR,
    e.mesh.rotation.y,
    arcAngle,
    14,
    3,
    0.16,
  )
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.36,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.position.set(e.x, baseY, e.z)
  host.scene.add(mesh)
  return mesh
}

export function spawnEnemyProjectile(
  host: SpawnHost,
  e: EnemyEntity,
  dirX: number,
  dirZ: number,
  speed: number,
  dmg: number,
  color: number,
  radius = 0.42,
): void {
  const len = Math.hypot(dirX, dirZ) || 1
  const nx = dirX / len
  const nz = dirZ / len
  const orb = new THREE.Mesh(getSharedSphereGeometry(radius, 10, 10), getSharedBasicMaterial(color))
  const spawnDist = e.r + 0.5
  orb.position.set(e.x + nx * spawnDist, 1.45, e.z + nz * spawnDist)
  host.scene.add(orb)
  host.projectiles.push({
    mesh: orb,
    vx: nx * speed,
    vz: nz * speed,
    life: 1.85,
    ax: nx,
    az: nz,
    owner: 'enemy',
    dmg,
    radius,
    color,
  })
  const shot = monsterSound(e.type, 'shot')
  host.audio.play(shot.id, { x: e.x, z: e.z, rate: shot.rate })
}

export function spawnWorldDrop(
  host: SpawnHost,
  opts: {
    kind: 'gold' | 'hp_orb' | 'item'
    x: number
    z: number
    amount?: number
    item?: ItemInstance
    spread?: number
  },
): void {
  const group = new THREE.Group()
  const ang = Math.random() * Math.PI * 2
  const spd = (opts.spread ?? 3.6) * (0.55 + Math.random() * 0.65)
  const vx = Math.cos(ang) * spd
  const vz = Math.sin(ang) * spd
  const vy = opts.kind === 'item' ? 6.2 + Math.random() * 1.8 : 4.8 + Math.random() * 1.6

  if (opts.kind === 'gold') {
    const coin = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24, 0),
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xd97706,
        emissiveIntensity: 0.75,
        metalness: 0.7,
        roughness: 0.2,
      }),
    )
    group.add(coin)
  } else if (opts.kind === 'hp_orb') {
    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 10, 10),
      new THREE.MeshStandardMaterial({
        color: 0xf43f5e,
        emissive: 0xe11d48,
        emissiveIntensity: 0.9,
        roughness: 0.2,
      }),
    )
    group.add(orb)
  } else if (opts.item) {
    const col = host.rarityBeamColor(opts.item.rarity)
    const isHigh = opts.item.rarity === 'epic' || opts.item.rarity === 'mythic'
    const isRare = opts.item.rarity === 'rare' || isHigh

    const matKey = opts.item.matKey
    const dropGlbKey =
      matKey === 'wood'
        ? ('ks_resource_wood' as const)
        : matKey === 'iron' || matKey === 'mythril'
          ? ('ks_resource_iron' as const)
          : matKey === 'herb'
            ? ('flower_yellow' as const)
            : matKey === 'coral'
              ? ('kn_mushroom_red' as const)
              : matKey === 'rune' ||
                  matKey === 'sunstone' ||
                  matKey === 'frostcrystal' ||
                  matKey === 'astralOre' ||
                  matKey === 'pureOre' ||
                  matKey === 'pristineOre' ||
                  opts.item.oreGrade === 'pure' ||
                  opts.item.oreGrade === 'pristine'
                ? ('crys_shard' as const)
                : null
    const shardGlb =
      dropGlbKey && host.assets ? host.assets.clonePropOrTownV2(dropGlbKey, 1) : null
    if (shardGlb) {
      // The clone shares the prop template's geometry/materials: picking the drop up must not free them
      markSharedGpuResources(shardGlb)
      fitToBounds(shardGlb, 0.72, 0.78, 0.72)
      shardGlb.position.y = -0.22
      group.add(shardGlb)
    } else {
      const gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(isHigh ? 0.38 : 0.3, 0),
        new THREE.MeshStandardMaterial({
          color: col,
          emissive: col,
          emissiveIntensity: 0.85,
          metalness: 0.4,
          roughness: 0.2,
        }),
      )
      group.add(gem)
    }

    const halo = new THREE.Mesh(
      new THREE.RingGeometry(0.35, isHigh ? 0.85 : 0.6, 20),
      new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: isHigh ? 0.65 : 0.42,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    )
    halo.rotation.x = -Math.PI / 2
    halo.position.y = -0.32
    group.add(halo)

    if (opts.item.rarity !== 'common') {
      const beamH = opts.item.rarity === 'mythic' ? 7.5 : opts.item.rarity === 'epic' ? 5.5 : isRare ? 3.8 : 2.2
      const beamR = opts.item.rarity === 'mythic' ? 0.24 : opts.item.rarity === 'epic' ? 0.18 : 0.12
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(beamR * 0.45, beamR, beamH, 10, 1, true),
        new THREE.MeshBasicMaterial({
          color: col,
          transparent: true,
          opacity: isHigh ? 0.38 : 0.24,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      )
      beam.position.y = beamH * 0.5 - 0.3
      group.add(beam)
      if (opts.item.rarity === 'rare' || opts.item.rarity === 'epic' || opts.item.rarity === 'mythic') {
        host.vfxManager.spawnLootBeamParticles(
          new THREE.Vector3(opts.x, getWalkableHeight(opts.x, opts.z), opts.z),
          opts.item.rarity,
        )
      }
    }
  }

  group.position.set(opts.x, 0.8, opts.z)
  host.scene.add(group)
  host.worldDrops.push({
    id: makeUid('drp'),
    kind: opts.kind,
    x: opts.x,
    y: 0.8,
    z: opts.z,
    vx,
    vy,
    vz,
    amount: opts.amount,
    item: opts.item,
    mesh: group,
    age: 0,
    maxAge: opts.kind === 'item' ? 50 : 28,
  })
}

export function spawnWeaponProjectiles(
  host: SpawnHost,
  pStyle: ProjectileStyle,
  w: ItemInstance,
  maxRange: number,
  dmgMul: number,
): void {
  const dx = host.aimPoint.x - host.playerGroup.position.x
  const dz = host.aimPoint.z - host.playerGroup.position.z
  const baseAngle = Math.atan2(dx, dz)
  const count = w.multishot || 1
  const spread = count > 1 ? 0.16 : 0
  const color = pStyle.mesh
    ? pStyle.color
    : w.rarity === 'mythic'
      ? 0xf59e0b
      : w.rarity === 'epic'
        ? 0x38bdf8
        : w.emissiveColor || pStyle.color || 0xfef08a

  for (let i = 0; i < count; i++) {
    const ang = baseAngle + (i - (count - 1) / 2) * spread
    let proj: THREE.Mesh
    if (pStyle.mesh) {
      proj = pStyle.mesh(ang)
    } else if (pStyle.shape === 'orb') {
      proj = new THREE.Mesh(
        getSharedSphereGeometry(0.24 * (pStyle.size || 1), 8, 8),
        getSharedBasicMaterial(color),
      )
    } else {
      proj = new THREE.Mesh(
        getSharedCylinderGeometry(0.06, 0.06, 1.25, 5),
        getSharedBasicMaterial(color),
      )
      proj.rotation.x = Math.PI / 2
      proj.rotation.z = -ang
    }
    const sx = host.playerGroup.position.x + Math.sin(ang) * 0.9
    const sz = host.playerGroup.position.z + Math.cos(ang) * 0.9
    const sy = getWalkableHeight(sx, sz) + 1.28
    proj.position.set(sx, sy, sz)
    host.scene.add(proj)
    if (i === 0) {
      host.vfxManager.spawnMuzzleFlash(
        new THREE.Vector3(sx, sy, sz),
        new THREE.Vector3(Math.sin(ang), 0, Math.cos(ang)),
        color,
      )
    }
    const spd = pStyle.speed || 34
    const perProjMul = dmgMul * getMultishotPerProjectileMul(count)
    host.projectiles.push({
      mesh: proj,
      vx: Math.sin(ang) * spd,
      vz: Math.cos(ang) * spd,
      life: Math.max(0.25, maxRange / spd),
      ax: Math.sin(ang),
      az: Math.cos(ang),
      owner: 'player',
      dmg: perProjMul,
      radius: pStyle.shape === 'orb' ? 0.52 : 0.45,
      color,
      poiseDmg: 10,
      onHit: pStyle.onHit,
      ...(pStyle.pierce ? { pierceLeft: pStyle.pierce, hitEnemyIds: new Set<string>() } : {}),
    })
  }
  const shot = pStyle.sound ?? (pStyle.shape === 'orb' ? (w.weaponModel === 'wand' ? 'shot_wand' : 'shot_staff') : 'shot_bow')
  // the heavier third shot sounds deeper
  host.audio.play(shot, { rate: pStyle.pierce || pStyle.size >= 0.5 ? 0.85 : 1 })
}
