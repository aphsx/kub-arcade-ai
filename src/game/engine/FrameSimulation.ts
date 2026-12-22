import { CAMP_CLEAR_OF_PLAYER_R, CAMP_RESPAWN_S } from '@/game/engine/PackRespawner'
import * as THREE from 'three'
import { enemyHpFill, enemyPoiseFill } from '@/game/engine/enemyBars'
import { blastSound } from '@/game/audio/cues'
import type { GameAdapters } from '@/game/adapters'
import { applyStatusToEnemy, tickEnemyStatuses } from '@/game/combat/StatusSystem'
import { DISCOVERY_SPOTS } from '@/game/data/quests'
import { HUB_SPAWN, WAYSTONES, isSafeZoneAt } from '@/game/data/zones'
import type { ParticlePool } from '@/game/rendering/vfx/ParticlePool'
import type { VfxManager } from '@/game/rendering/vfx/VfxManager'
import type { AudioSynth } from '@/game/systems/audio'
import {
  ensureQuestSystem,
  recordQuestEvent,
  resolveQuestTargetCoords,
} from '@/game/systems/QuestManager'
import { syncPhysicalMatsMirror } from '@/game/systems/materialLedger'
import { computePlayerStats } from '@/game/systems/stats'
import type {
  AnimController,
  AoeWarning,
  EnemyEntity,
  GameState,
  ItemInstance,
  ProjectileEntity,
  Rarity,
  ResourceNode,
  RiverPoint,
  TreasureChest,
  WorldDropEntity,
  WorldObstacle,
} from '@/game/types'
import { moveWithCollisions } from '@/game/engine/collision'
import { releaseEnemyMesh } from '@/game/engine/entities'
import {
  CALDERA_CENTER,
  CALDERA_LAVA_Y,
  getCalderaLavaRepel,
  getTerrainHeight,
  getWalkableHeight,
} from '@/game/world/Heightmap'
import { RIFT_ARENA_CENTER, RIFT_ARENA_RADIUS } from '@/game/world/RiftManager'
import { updateStylizedMixer } from '@/game/rendering/style/chibiRig'

export interface FrameSimHost {
  state: GameState
  scene: THREE.Scene
  camera: THREE.Camera
  playerGroup: THREE.Group
  adapters: GameAdapters
  vfxManager: VfxManager
  audio: AudioSynth
  river: RiverPoint[]
  worldObstacles: WorldObstacle[]
  enemies: EnemyEntity[]
  projectiles: ProjectileEntity[]
  aoeWarnings: AoeWarning[]
  worldDrops: WorldDropEntity[]
  treasureChests: TreasureChest[]
  resourceNodes: ResourceNode[]
  ambientPoints: THREE.Points
  ambientPositions: Float32Array
  ambientSeeds: Float32Array
  targetFogColor: THREE.Color
  targetSunColor: THREE.Color
  targetHemiSky: THREE.Color
  targetHemiGround: THREE.Color
  targetAmbientParticleColor: THREE.Color
  sunLight: THREE.DirectionalLight
  hemiLight: THREE.HemisphereLight
  coordsEl: HTMLElement | null
  footCompassMesh: THREE.Mesh | null
  questBeaconMesh: THREE.Mesh | null
  lastBagFullWarnAt: number
  playerRadius: number
  spawnWorldDrop: (opts: {
    kind: 'gold' | 'hp_orb' | 'item'
    x: number
    z: number
    amount?: number
    item?: ItemInstance
    spread?: number
  }) => void
  rollFarmedItem: (tplId: string, tier: number) => ItemInstance | null
  applyHitToEnemy: (
    e: EnemyEntity,
    rawDmg: number,
    isMelee?: boolean,
    forceCrit?: boolean,
    poiseDmg?: number,
  ) => void
  handleEnemyKill: (e: EnemyEntity) => void
  hitResourceNode: (n: ResourceNode, hits?: number, isHeavy?: boolean) => void
  stepResourceNodes: (dt: number, tSec: number) => void
  damagePlayer: (amount: number, knockback?: { fromX: number; fromZ: number; force: number }) => void
  triggerPerfectDodge: (label?: string) => void
  spawnParticles: (x: number, y: number, z: number, colorHex: number, count?: number) => void
  spawnFireStream: (
    fromX: number,
    fromY: number,
    fromZ: number,
    dirX: number,
    dirZ: number,
    count: number,
    speed: number,
  ) => void
  spawnFloatingText: (x: number, y: number, z: number, text: string, colorClass?: string) => void
  triggerCamShake: (amount: number) => void
  disposeObject3D: (obj: THREE.Object3D) => void
  /** Enemy damage landing on a summon or decoy at this spot. True when one was struck. */
  damageAlliesAt: (x: number, z: number, radius: number, amount: number) => boolean
  canFitItemInPack: (item: ItemInstance) => boolean
  addItemToPlayerPack: (item: ItemInstance, silent?: boolean) => { ok: boolean }
  rarityBeamColor: (rarity: Rarity) => number
  rarityFeedColor: (rarity: Rarity) => string
  gainXp: (amount: number) => void
  pushFeed: (msg: string, colorClass?: string) => void
  persistWalletProfile: () => void
  emit: () => void
}

const ZONE_ATMO: Record<
  number,
  {
    color: number
    density: number
    sun: number
    sky: number
    ground: number
    hemi: number
    particle: number
    vx: number
    vy: number
    vz: number
  }
> = {
  0: { color: 0x8bc6e8, density: 0.004, sun: 0xfff3d4, sky: 0xdff4ff, ground: 0x567844, hemi: 1.45, particle: 0xfef08a, vx: 0.5, vy: 0.25, vz: 0.3 },
  1: { color: 0x7fbda8, density: 0.005, sun: 0xfef2cc, sky: 0xd1fae5, ground: 0x3b6334, hemi: 1.45, particle: 0x86efac, vx: 1.1, vy: -0.65, vz: 0.6 },
  2: { color: 0x8ad4ee, density: 0.0044, sun: 0xfff7dc, sky: 0xe0f2fe, ground: 0x789860, hemi: 1.45, particle: 0xbae6fd, vx: 2.2, vy: 0.15, vz: -1.4 },
  3: { color: 0x1d3b38, density: 0.0058, sun: 0xd8f0d8, sky: 0xbfe8d8, ground: 0x2d4f32, hemi: 1.42, particle: 0x2ee8d6, vx: 0.25, vy: 0.5, vz: -0.2 },
  4: { color: 0xd9a878, density: 0.0056, sun: 0xffd8a8, sky: 0xfef3c7, ground: 0x8c5a32, hemi: 1.45, particle: 0xfdba74, vx: 3.6, vy: -0.25, vz: 1.4 },
  5: { color: 0x8ea2b8, density: 0.0058, sun: 0xe2ecff, sky: 0xcbd5e1, ground: 0x475569, hemi: 1.45, particle: 0xcbd5e1, vx: 1.6, vy: -0.4, vz: 0.8 },
  6: { color: 0xcce2f2, density: 0.0066, sun: 0xe8f4ff, sky: 0xf0f9ff, ground: 0x94a3b8, hemi: 1.45, particle: 0xf8fafc, vx: 1.4, vy: -2.4, vz: 0.9 },
  7: { color: 0x55303a, density: 0.0064, sun: 0xffd2a1, sky: 0x9a7ba6, ground: 0xe06a24, hemi: 1.42, particle: 0xffa050, vx: 0.8, vy: 2.2, vz: 0.6 },
  8: { color: 0x1c1629, density: 0.0108, sun: 0xb794f4, sky: 0x3b1e66, ground: 0x1b122b, hemi: 1.1, particle: 0xc084fc, vx: -0.6, vy: 0.85, vz: 0.5 },
}

export function stepAmbientAtmosphere(
  host: FrameSimHost,
  zoneId: number,
  dt: number,
  tSec: number,
): void {
  const atmo = ZONE_ATMO[zoneId] || ZONE_ATMO[0]
  const lerpAmt = Math.min(1, dt * 1.8)
  host.targetFogColor.setHex(atmo.color)
  host.targetSunColor.setHex(atmo.sun)
  host.targetHemiSky.setHex(atmo.sky)
  host.targetHemiGround.setHex(atmo.ground)
  host.targetAmbientParticleColor.setHex(atmo.particle)
  if (host.scene.fog instanceof THREE.FogExp2) {
    host.scene.fog.color.lerp(host.targetFogColor, lerpAmt)
    host.scene.fog.density += (atmo.density - host.scene.fog.density) * lerpAmt
  }
  if (host.scene.background instanceof THREE.Color) {
    host.scene.background.lerp(host.targetFogColor, lerpAmt)
  }
  host.sunLight.color.lerp(host.targetSunColor, lerpAmt)
  host.hemiLight.color.lerp(host.targetHemiSky, lerpAmt)
  host.hemiLight.groundColor.lerp(host.targetHemiGround, lerpAmt)
  host.hemiLight.intensity += (atmo.hemi - host.hemiLight.intensity) * lerpAmt

  const ambMat = host.ambientPoints.material as THREE.PointsMaterial
  ambMat.color.lerp(host.targetAmbientParticleColor, lerpAmt)
  const pxAmb = host.playerGroup.position.x
  const pyAmb = host.playerGroup.position.y
  const pzAmb = host.playerGroup.position.z
  const posAttr = host.ambientPoints.geometry.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < 250; i++) {
    const i3 = i * 3
    const ph = host.ambientSeeds[i3]
    const sp = host.ambientSeeds[i3 + 1]
    let ax = host.ambientPositions[i3] + (atmo.vx + Math.sin(tSec * 1.2 + ph) * 0.45) * sp * dt
    let ay = host.ambientPositions[i3 + 1] + atmo.vy * sp * dt
    let az = host.ambientPositions[i3 + 2] + (atmo.vz + Math.cos(tSec * 1.1 + ph) * 0.45) * sp * dt

    if (ax - pxAmb > 24) ax -= 48
    else if (ax - pxAmb < -24) ax += 48
    if (az - pzAmb > 24) az -= 48
    else if (az - pzAmb < -24) az += 48
    if (ay > pyAmb + 14) ay = pyAmb + 0.5
    else if (ay < pyAmb + 0.2) ay = pyAmb + 13.5

    host.ambientPositions[i3] = ax
    host.ambientPositions[i3 + 1] = ay
    host.ambientPositions[i3 + 2] = az
  }
  posAttr.needsUpdate = true
  if (host.coordsEl) {
    // Only touch the DOM when the shown integer coords change (a text write every frame dirties
    // style/layout for the HUD even when the value is the same)
    const cx = Math.round(pxAmb)
    const cz = Math.round(pzAmb)
    if (host.coordsEl !== lastCoordsEl || cx !== lastCoordsX || cz !== lastCoordsZ) {
      lastCoordsEl = host.coordsEl
      lastCoordsX = cx
      lastCoordsZ = cz
      host.coordsEl.textContent = `${cx}, ${cz}`
    }
  }
}

let lastCoordsEl: HTMLElement | null = null
let lastCoordsX = Number.NaN
let lastCoordsZ = Number.NaN

export function stepChestsAndNodes(host: FrameSimHost, dt: number): void {
  for (const c of host.treasureChests) {
    if (!c.opened) {
      const d = Math.hypot(host.playerGroup.position.x - c.x, host.playerGroup.position.z - c.z)
      if (d < 2.2) {
        c.opened = true
        c.respawn = c.isEvent ? 999 : CAMP_RESPAWN_S
        c.lid.rotation.x = -1.1
        host.gainXp(25)
        host.audio.play('coin')
        host.spawnParticles(c.x, 1.0, c.z, 0xfbbf24, 16)

        const coins = c.isEvent ? 4 : 3
        const per = Math.max(1, Math.round(c.gold / coins))
        for (let ci = 0; ci < coins; ci++) {
          host.spawnWorldDrop({
            kind: 'gold',
            x: c.x,
            z: c.z,
            amount: ci === coins - 1 ? Math.max(1, c.gold - per * (coins - 1)) : per,
            spread: 3.4,
          })
        }

        const dropChance = c.isEvent ? 1.0 : 0.32
        if (Math.random() < dropChance) {
          const chestPool = c.isEvent
            ? [
                'wpn_mythril_bow',
                'wpn_runeblade',
                'wpn_crag_morningstar',
                'wpn_starlight_wand',
                'body_emerald_mail',
                'off_aegis_shield',
                'acc_kub_signet',
              ]
            : [
                'cons_hp_potion',
                'cons_elixir',
                'acc_lucky_charm',
                'cloak_traveler',
                'wpn_elven_bow',
                'wpn_knight_sword',
                'good_silk',
                'good_gem',
              ]
          const tplId = chestPool[Math.floor(Math.random() * chestPool.length)]
          const inst = host.rollFarmedItem(tplId, c.isEvent ? 3 : 1)
          if (inst) {
            host.spawnWorldDrop({ kind: 'item', x: c.x, z: c.z, item: inst, spread: 3.0 })
          }
        }

        host.pushFeed('🎁 เปิดหีบสมบัติ! ทองและของรางวัลกระเด็นออกมาบนพื้นแล้ว', 'text-amber-300')
        host.emit()
      }
    } else {
      c.respawn -= dt
      // Refills with its camp, and like the camp only after the player has moved on
      const d = Math.hypot(host.playerGroup.position.x - c.x, host.playerGroup.position.z - c.z)
      if (c.respawn <= 0 && d >= CAMP_CLEAR_OF_PLAYER_R) {
        c.opened = false
        c.lid.rotation.x = 0
      }
    }
  }

  host.stepResourceNodes(dt, performance.now() * 0.001)
}

export function stepProjectiles(host: FrameSimHost, dt: number): void {
  for (let i = host.projectiles.length - 1; i >= 0; i--) {
    const p = host.projectiles[i]
    if (p.returning) {
      p.returning.turnIn -= dt
      if (p.returning.turnIn <= 0) {
        // Fly home: steer at the player, and let every foe be hit once more on the way back
        if (!p.returning.turned) {
          p.returning.turned = true
          p.hitEnemyIds?.clear()
        }
        const hx = host.playerGroup.position.x - p.mesh.position.x
        const hz = host.playerGroup.position.z - p.mesh.position.z
        const hd = Math.hypot(hx, hz)
        const speed = Math.hypot(p.vx, p.vz)
        if (hd <= Math.max(0.8, speed * dt)) p.life = 0
        else {
          p.vx = (hx / hd) * speed
          p.vz = (hz / hd) * speed
          if (p.faceYaw) p.mesh.rotation.y = Math.atan2(hx, hz)
          else p.mesh.rotation.z = -Math.atan2(hx, hz)
        }
      }
    }
    const prevX = p.mesh.position.x
    const prevZ = p.mesh.position.z
    const nextX = prevX + p.vx * dt
    const nextZ = prevZ + p.vz * dt
    p.mesh.position.x = nextX
    p.mesh.position.z = nextZ
    p.mesh.position.y = getWalkableHeight(nextX, nextZ) + 1.25
    p.life -= dt
    let hit = false

    if (p.owner === 'player') {
      const segX = nextX - prevX
      const segZ = nextZ - prevZ
      const segLen2 = segX * segX + segZ * segZ
      const segMinX = Math.min(prevX, nextX)
      const segMaxX = Math.max(prevX, nextX)
      const segMinZ = Math.min(prevZ, nextZ)
      const segMaxZ = Math.max(prevZ, nextZ)
      for (let j = host.enemies.length - 1; j >= 0; j--) {
        const e = host.enemies[j]
        if (e.dead) continue
        // Cheap reject: an enemy farther than the hit radius from the segment's bounding box
        // along x or z can't pass the distance test below (tiny slack keeps it exact)
        const reach = e.r + p.radius + 0.35 + 1e-6
        if (e.x < segMinX - reach || e.x > segMaxX + reach || e.z < segMinZ - reach || e.z > segMaxZ + reach) continue
        let tSeg = 0
        if (segLen2 > 0.0001) {
          tSeg = Math.max(0, Math.min(1, ((e.x - prevX) * segX + (e.z - prevZ) * segZ) / segLen2))
        }
        const cx = prevX + segX * tSeg
        const cz = prevZ + segZ * tSeg
        const d = Math.hypot(cx - e.x, cz - e.z)
        if (d < e.r + p.radius + 0.35) {
          if (p.hitEnemyIds?.has(e.id)) continue
          p.hitEnemyIds?.add(e.id)
          host.applyHitToEnemy(e, (p.dmg || 1) * (p.dmgScale?.(e) ?? 1), false, p.forceCrit ?? false, p.poiseDmg ?? 10)
          p.onHit?.(e, cx, cz)
          if (p.inflictStatus && !e.dead) {
            const cAtk = computePlayerStats(host.state).atk
            applyStatusToEnemy(e, p.inflictStatus, 3.0, { dps: cAtk * 0.4 })
          }
          if (p.splashRadius && p.splashRadius > 0) {
            host.vfxManager.spawnFireballExplosion(
              new THREE.Vector3(cx, getWalkableHeight(cx, cz), cz),
              p.splashRadius,
            )
            const cAtk = computePlayerStats(host.state).atk
            for (const other of host.enemies) {
              if (other.dead || other.id === e.id) continue
              if (Math.hypot(other.x - cx, other.z - cz) <= p.splashRadius + other.r) {
                host.applyHitToEnemy(other, (p.dmg || 1) * 0.75, false, false, (p.poiseDmg ?? 16) * 0.7)
                if (p.inflictStatus && !other.dead) {
                  applyStatusToEnemy(other, p.inflictStatus, 3.0, { dps: cAtk * 0.4 })
                }
              }
            }
            hit = true
            break
          }
          if (p.pierceLeft && p.pierceLeft > 0) {
            p.pierceLeft -= 1
          } else {
            hit = true
            break
          }
        }
      }

      if (!hit) {
        for (const n of host.resourceNodes) {
          if (!n.alive) continue
          if (Math.hypot(p.mesh.position.x - n.x, p.mesh.position.z - n.z) < 1.75) {
            host.hitResourceNode(n, 1, false)
            hit = true
            break
          }
        }
      }
    } else {
      // Same as getZoneAt(...).id === 0, without biome noise per enemy projectile per frame
      if (isSafeZoneAt(p.mesh.position.x, p.mesh.position.z)) {
        hit = true
      } else {
        const pd = Math.hypot(
          p.mesh.position.x - host.playerGroup.position.x,
          p.mesh.position.z - host.playerGroup.position.z,
        )
        if (host.damageAlliesAt(p.mesh.position.x, p.mesh.position.z, p.radius, p.dmg)) {
          hit = true
        } else if (pd < host.playerRadius + p.radius) {
          host.spawnParticles(p.mesh.position.x, 1.2, p.mesh.position.z, p.color ?? 0x22d3ee, 8)
          if (host.state.invuln > 0) {
            host.triggerPerfectDodge('⚡ หลบเวทย์ได้!')
          } else {
            host.damagePlayer(p.dmg)
          }
          hit = true
        }
      }
    }

    if (hit || p.life <= 0) {
      host.disposeObject3D(p.mesh)
      host.projectiles.splice(i, 1)
    }
  }
}

export function stepEnemySeparationAndLava(
  host: FrameSimHost,
  visibleEnemies: EnemyEntity[],
  dt: number,
  dashing: boolean,
): void {
  const pPos = host.playerGroup.position
  for (const e of visibleEnemies) {
    if (e.dead || e.flying) continue
    if (
      Math.hypot(e.x - CALDERA_CENTER.x, e.z - CALDERA_CENTER.z) > 58 ||
      getTerrainHeight(e.x, e.z) > CALDERA_LAVA_Y - 0.02
    ) {
      continue
    }
    e.hp -= 16 * dt
    const repel = getCalderaLavaRepel(e.x, e.z)
    if (repel) {
      e.x += repel.x * 3.4 * dt
      e.z += repel.z * 3.4 * dt
      e.mesh.position.set(e.x, getWalkableHeight(e.x, e.z) + 0.05, e.z)
    }
    const eBar = enemyHpFill(e.mesh)
    if (eBar) eBar.scale.x = Math.max(0.01, e.hp / e.maxHp)
    if (e.hp <= 0) host.handleEnemyKill(e)
  }

  for (let i = 0; i < visibleEnemies.length; i++) {
    const a = visibleEnemies[i]
    if (a.dead) continue
    const barGroup =
      (a.mesh.userData.hpBarGroup as THREE.Object3D | undefined) ??
      a.mesh.getObjectByName('hpBarGroup')
    if (barGroup) {
      const distToP = Math.hypot(pPos.x - a.x, pPos.z - a.z)
      const maxBarDist = a.role === 'boss' ? 32 : 24
      const showBar = distToP <= maxBarDist && (a.hp < a.maxHp || distToP <= 15 || a.role === 'boss')
      barGroup.visible = showBar
      if (showBar) {
        barGroup.quaternion.copy(a.mesh.quaternion).invert().multiply(host.camera.quaternion)
      }
    }

    if (!a.flying) {
      for (let j = i + 1; j < visibleEnemies.length; j++) {
        const b = visibleEnemies[j]
        if (b.dead || b.flying) continue
        const sdx = b.x - a.x
        const sdz = b.z - a.z
        const minD = a.r + b.r + 0.15
        const d2 = sdx * sdx + sdz * sdz
        if (d2 < minD * minD && d2 > 0.0001) {
          const d = Math.sqrt(d2)
          const push = (minD - d) * 0.5
          const nx = sdx / d
          const nz = sdz / d
          a.x -= nx * push
          a.z -= nz * push
          b.x += nx * push
          b.z += nz * push
          // No mesh write here: every visible, live, grounded enemy gets its final
          // mesh.position.set below in this same pass, which overwrote these values
        }
      }
    }

    const safeGroundY = getWalkableHeight(a.x, a.z)
    a.mesh.position.set(a.x, a.flying ? safeGroundY + 1.15 : safeGroundY + 0.08, a.z)

    if (!dashing && !host.state.dying) {
      const pdx = pPos.x - a.x
      const pdz = pPos.z - a.z
      const minPD = a.r + host.playerRadius
      const pd2 = pdx * pdx + pdz * pdz
      if (pd2 < minPD * minPD && pd2 > 0.0001) {
        const pd = Math.sqrt(pd2)
        const overlap = minPD - pd
        const nx = pdx / pd
        const nz = pdz / pd
        const enemyShare = a.poise >= 0.9 ? 0 : 0.35
        const playerShare = 1 - enemyShare
        if (enemyShare > 0) {
          a.x -= nx * overlap * enemyShare
          a.z -= nz * overlap * enemyShare
          a.mesh.position.set(a.x, 0, a.z)
        }
        moveWithCollisions(
          pPos,
          nx * overlap * playerShare,
          nz * overlap * playerShare,
          host.playerRadius,
          host.river,
          host.worldObstacles,
        )
      }
    }
  }
}

export function stepAoeWarnings(host: FrameSimHost, dt: number): void {
  const pPos = host.playerGroup.position
  for (let i = host.aoeWarnings.length - 1; i >= 0; i--) {
    const a = host.aoeWarnings[i]
    a.timer -= dt
    const pct = Math.min(1, Math.max(0, 1 - a.timer / Math.max(0.01, a.maxTimer)))

    if (a.kind === 'breath' && a.dirX != null && a.dirZ != null) {
      a.emitAcc = (a.emitAcc || 0) + dt
      if (a.emitAcc >= 0.065) {
        a.emitAcc = 0
        host.spawnFireStream(a.fromX ?? a.x, a.fromY ?? 2.5, a.fromZ ?? a.z, a.dirX, a.dirZ, 6, 18)
      }
      const mat = (a.mesh as THREE.Mesh).material as THREE.MeshBasicMaterial
      if (mat?.opacity != null) mat.opacity = 0.2 + pct * 0.42
    } else if (a.fillMesh) {
      a.fillMesh.scale.setScalar(Math.max(0.05, pct))
      const mat = a.fillMesh.material as THREE.MeshBasicMaterial
      if (mat?.opacity != null) mat.opacity = 0.18 + pct * 0.38
    } else {
      a.mesh.scale.setScalar(0.6 + pct * 0.4)
    }

    if (a.timer <= 0) {
      if (a.kind === 'breath' && a.dirX != null && a.dirZ != null && a.length) {
        host.audio.play('breath_release', { x: a.x, z: a.z })
        const mouthX = a.fromX ?? a.x
        const mouthZ = a.fromZ ?? a.z
        const mouthY = a.fromY ?? 2.5
        host.spawnFireStream(mouthX, mouthY, mouthZ, a.dirX, a.dirZ, 28, 22)
        host.spawnParticles(a.x, 1.2, a.z, 0xef4444, 22)
        const pdx = pPos.x - mouthX
        const pdz = pPos.z - mouthZ
        const along = pdx * a.dirX + pdz * a.dirZ
        const lat = Math.hypot(pdx - a.dirX * along, pdz - a.dirZ * along)
        const halfWidth = 0.85 + (Math.max(0, along) / a.length) * 2.85
        if (along >= -0.4 && along <= a.length + 0.4 && lat <= halfWidth + host.playerRadius * 0.5) {
          if (host.state.invuln > 0) {
            host.triggerPerfectDodge('⚡ หลบไฟได้!')
          } else {
            host.damagePlayer(a.dmg)
            if (a.hitLabel) host.spawnFloatingText(pPos.x, 2.5, pPos.z, a.hitLabel, 'text-orange-400')
          }
        }
      } else {
        host.spawnParticles(a.x, 0.7, a.z, a.fxColor ?? 0xf97316, 18)
        host.audio.play(blastSound(a.fxColor ?? 0xf97316), { x: a.x, z: a.z })
        if (a.r >= 3.5) host.triggerCamShake(0.26)
        host.damageAlliesAt(a.x, a.z, a.r, a.dmg)
        if (Math.hypot(pPos.x - a.x, pPos.z - a.z) < a.r + host.playerRadius * 0.35) {
          if (host.state.invuln > 0) {
            host.triggerPerfectDodge('⚡ หลบได้!')
          } else {
            host.damagePlayer(
              a.dmg,
              a.knockback ? { fromX: a.x, fromZ: a.z, force: a.knockback } : undefined,
            )
            if (a.hitLabel) host.spawnFloatingText(pPos.x, 2.5, pPos.z, a.hitLabel, 'text-amber-300')
          }
        }
      }
      host.disposeObject3D(a.mesh)
      host.aoeWarnings.splice(i, 1)
    }
  }
}

export function stepWorldDrops(host: FrameSimHost, dt: number, tSec: number, now: number): void {
  const pPos = host.playerGroup.position
  for (let i = host.worldDrops.length - 1; i >= 0; i--) {
    const d = host.worldDrops[i]
    d.age += dt

    if (d.y > 0.48 || d.vy > 0) {
      d.x += d.vx * dt
      d.z += d.vz * dt
      d.y += d.vy * dt
      d.vy -= 18 * dt
      if (d.y <= 0.48) {
        d.y = 0.48
        if (Math.abs(d.vy) > 1.8) {
          d.vy = -d.vy * 0.35
          d.vx *= 0.5
          d.vz *= 0.5
        } else {
          d.vy = 0
          d.vx = 0
          d.vz = 0
        }
      }
    }

    const dx = pPos.x - d.x
    const dz = pPos.z - d.z
    const dist = Math.hypot(dx, dz)

    const magnetR = d.kind === 'item' ? 2.8 : 4.8
    const pickupR = d.kind === 'item' ? 1.35 : 1.25
    // The pack grid scan only matters inside the magnet radius (pickupR < magnetR), so skip it
    // for every drop the player is not near
    const itemFits = d.kind !== 'item' || (dist < magnetR && !!d.item && host.canFitItemInPack(d.item))
    if (!host.state.dying && d.age > 0.25 && itemFits && dist < magnetR && dist > 0.01) {
      const pullSpd = d.kind === 'item' ? 11 : 16
      d.x += (dx / dist) * pullSpd * dt
      d.z += (dz / dist) * pullSpd * dt
    }
    if (d.kind === 'item' && d.nextWarnAt && dist > 3.2) {
      d.nextWarnAt = 0
    }

    const groundY = getTerrainHeight(d.x, d.z)
    const hoverY = groundY + d.y + (d.vy === 0 ? Math.sin(tSec * 4.2 + i) * 0.14 : 0)
    d.mesh.position.set(d.x, hoverY, d.z)
    d.mesh.rotation.y += dt * (d.kind === 'item' ? 1.8 : 2.8)

    let collected = false
    if (!host.state.dying && d.age > 0.22 && dist < pickupR) {
      if (d.kind === 'gold') {
        const gain = d.amount || 5
        host.state.gold += gain
        host.audio.play('coin')
        host.spawnFloatingText(d.x, 1.7, d.z, `+${gain} G`, 'text-amber-300')
        host.emit()
        collected = true
      } else if (d.kind === 'hp_orb') {
        const heal = d.amount || 25
        host.state.hp = Math.min(host.state.maxHp, host.state.hp + heal)
        host.audio.play('loot')
        host.spawnParticles(pPos.x, 1.2, pPos.z, 0xf43f5e, 8)
        host.spawnFloatingText(pPos.x, 2.2, pPos.z, `+${heal} HP`, 'text-rose-300 font-bold')
        host.emit()
        collected = true
      } else if (d.kind === 'item' && d.item) {
        if (itemFits) {
          const res = host.addItemToPlayerPack(d.item, true)
          if (res.ok) {
            syncPhysicalMatsMirror(host.state)
            // Rare loot saves at once; everyday pickups ride the debounced idle-time save that
            // host.emit() schedules below (a full profile JSON write per pickup stalled the frame)
            if (d.item.rarity === 'mythic' || d.item.rarity === 'epic') host.persistWalletProfile()
            host.audio.play(d.item.rarity === 'mythic' || d.item.rarity === 'epic' ? 'levelup' : 'loot')
            host.spawnParticles(d.x, 1.1, d.z, host.rarityBeamColor(d.item.rarity), 12)
            const qtyLabel = (d.item.qty || 1) > 1 ? ` ×${d.item.qty}` : ''
            host.spawnFloatingText(
              pPos.x,
              2.5,
              pPos.z,
              `${d.item.icon || '🎒'} ${d.item.name}${qtyLabel}`,
              host.rarityFeedColor(d.item.rarity),
            )
            host.pushFeed(
              `เก็บได้ ${d.item.name}${qtyLabel} — ดูในกระเป๋า [I] หรือใช้หลอมที่ Forge [C] ได้เลย!`,
              host.rarityFeedColor(d.item.rarity),
            )
            host.emit()
            collected = true
          }
        } else if (!d.nextWarnAt && now >= host.lastBagFullWarnAt) {
          d.nextWarnAt = 1
          host.lastBagFullWarnAt = now + 10000
          host.pushFeed(
            `กระเป๋าเต็ม! ${d.item.name} ยังวางอยู่บนพื้น — กด [H] กลับบ้านไปฝากคลัง หรือกด [I] เคลียร์ช่อง`,
            'text-[#e5989b]',
          )
        }
      }
    }

    if (collected || d.age >= d.maxAge) {
      host.disposeObject3D(d.mesh)
      host.worldDrops.splice(i, 1)
    }
  }
}

export function stepCompassAndBeacon(host: FrameSimHost): void {
  if (!host.state.started) return
  const qsComp = ensureQuestSystem(host.state, () => host.adapters.rng.nextFloat())
  const compTarget = qsComp.compassEnabled ? resolveQuestTargetCoords(qsComp) : null
  if (compTarget) {
    if (!host.footCompassMesh) {
      const geo = new THREE.ConeGeometry(0.28, 0.72, 3)
      geo.rotateX(Math.PI / 2)
      host.footCompassMesh = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.85, depthWrite: false }),
      )
      host.scene.add(host.footCompassMesh)
    }
    const dx = compTarget.x - host.playerGroup.position.x
    const dz = compTarget.z - host.playerGroup.position.z
    const dist = Math.hypot(dx, dz)
    if (dist > 3.5) {
      const ang = Math.atan2(dx, dz)
      host.footCompassMesh.visible = true
      host.footCompassMesh.position.set(
        host.playerGroup.position.x + Math.sin(ang) * 1.6,
        host.playerGroup.position.y + 0.32,
        host.playerGroup.position.z + Math.cos(ang) * 1.6,
      )
      host.footCompassMesh.rotation.y = ang
    } else {
      host.footCompassMesh.visible = false
    }
    if (dist < 65 && dist > 3.0) {
      if (!host.questBeaconMesh) {
        host.questBeaconMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(0.22, 0.55, 22, 10, 1, true),
          new THREE.MeshBasicMaterial({
            color: 0xfbbf24,
            transparent: true,
            opacity: 0.22,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          }),
        )
        host.scene.add(host.questBeaconMesh)
      }
      host.questBeaconMesh.visible = true
      host.questBeaconMesh.position.set(compTarget.x, getWalkableHeight(compTarget.x, compTarget.z) + 11, compTarget.z)
    } else if (host.questBeaconMesh) {
      host.questBeaconMesh.visible = false
    }
  } else {
    if (host.footCompassMesh) host.footCompassMesh.visible = false
    if (host.questBeaconMesh) host.questBeaconMesh.visible = false
  }
}

export interface ActiveSkillZone {
  kind: 'holy'
  x: number
  z: number
  radius: number
  remaining: number
  tickAcc: number
  interval: number
  rankMul: number
  poiseMul: number
  forceCrit: boolean
}

export function stepActiveSkillZonesAndRift(
  host: {
    state: GameState
    playerGroup: THREE.Group
    enemies: EnemyEntity[]
    activeSkillZones: ActiveSkillZone[]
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
    vfxManager: VfxManager
    applyHitToEnemy: (
      e: EnemyEntity,
      rawDmg: number,
      isMelee?: boolean,
      forceCrit?: boolean,
      poiseDmg?: number,
    ) => void
    spawnRiftWave: (rift: NonNullable<GameState['activeRift']>, count: number) => void
    spawnGroundRingAoe: (opts: {
      x: number
      z: number
      r: number
      timer: number
      dmg: number
      color: number
      fxColor?: number
      hitLabel?: string
    }) => void
    clearRiftArenaVisuals: () => void
    snapCamFollow: () => void
    pushFeed: (msg: string, colorClass?: string) => void
    emit: () => void
  },
  dt: number,
): void {
  for (let zi = host.activeSkillZones.length - 1; zi >= 0; zi--) {
    const z = host.activeSkillZones[zi]
    z.remaining -= dt
    z.tickAcc += dt
    if (z.tickAcc >= z.interval) {
      z.tickAcc -= z.interval
      host.vfxManager.spawnHolyZoneTick(new THREE.Vector3(z.x, getWalkableHeight(z.x, z.z), z.z), z.radius)
      host.state.hp = Math.min(host.state.maxHp, host.state.hp + Math.round(host.state.maxHp * 0.06))
      for (const e of host.enemies) {
        if (e.dead) continue
        if (Math.hypot(e.x - z.x, e.z - z.z) <= z.radius + e.r) {
          host.applyHitToEnemy(e, 0.45 * z.rankMul, true, z.forceCrit, 16 * z.poiseMul)
          if (!e.dead) applyStatusToEnemy(e, 'armor_break', 4)
        }
      }
    }
    if (z.remaining <= 0) {
      host.activeSkillZones.splice(zi, 1)
    }
  }
  if (host.state.shrineBuffTime > 0) {
    host.state.shrineBuffTime = Math.max(0, host.state.shrineBuffTime - dt)
    if (host.state.shrineBuffTime === 0) host.state.shrineBuffType = null
  }
  for (const st of host.shrineStates.values()) {
    if (st.cooldown > 0) {
      st.cooldown = Math.max(0, st.cooldown - dt)
      if (st.cooldown === 0) {
        st.orbMat.color.setHex(st.color)
        st.orbMat.emissiveIntensity = 1.15
        st.beam.visible = true
        st.ring.visible = true
      }
    }
  }
  if (host.state.activeRift && !host.state.activeRift.completed) {
    const rift = host.state.activeRift
    rift.timeLeft = Math.max(0, rift.timeLeft - dt)
    const cx = rift.arenaX ?? RIFT_ARENA_CENTER.x
    const cz = rift.arenaZ ?? RIFT_ARENA_CENTER.z
    const maxR = (rift.arenaRadius ?? RIFT_ARENA_RADIUS) - 1.5
    const rdx = host.playerGroup.position.x - cx
    const rdz = host.playerGroup.position.z - cz
    const rDist = Math.hypot(rdx, rdz)
    if (rDist > maxR && rDist > 0.01) {
      host.playerGroup.position.x = cx + (rdx / rDist) * maxR
      host.playerGroup.position.z = cz + (rdz / rDist) * maxR
    }
    if (!rift.guardianSpawned) {
      rift.waveTimer = Math.max(0, (rift.waveTimer ?? 2.0) - dt)
      const aliveRiftMobs = host.enemies.filter((e) => !e.dead && e.isRift).length
      if (rift.waveTimer <= 0 && aliveRiftMobs < 5) {
        host.spawnRiftWave(rift, 5)
        rift.waveTimer = 3.5
      }
    }
    if (rift.mutators.some((m) => m.includes('Meteor Hazard'))) {
      rift.meteorTimer = Math.max(0, (rift.meteorTimer ?? 10.0) - dt)
      if (rift.meteorTimer <= 0) {
        rift.meteorTimer = 10.0
        host.spawnGroundRingAoe({
          x: host.playerGroup.position.x,
          z: host.playerGroup.position.z,
          r: 3.6,
          timer: 1.15,
          dmg: Math.round(90 + rift.tier * 22),
          color: 0xf97316,
          fxColor: 0xef4444,
          hitLabel: 'Meteor Hazard!',
        })
      }
    }
    if (rift.timeLeft === 0) {
      host.pushFeed('หมดเวลา Abyssal Rift! วาร์ปกลับ Sunhaven Citadel', 'text-rose-300 font-bold')
      host.clearRiftArenaVisuals()
      host.state.activeRift = null
      host.playerGroup.position.set(HUB_SPAWN.x, getWalkableHeight(HUB_SPAWN.x, HUB_SPAWN.z), HUB_SPAWN.z)
      host.snapCamFollow()
      host.emit()
    }
  }
}

export function stepEnemyStatusAndPoise(
  host: {
    enemies: EnemyEntity[]
    vfxManager: VfxManager
    spawnFloatingText: (x: number, y: number, z: number, text: string, colorClass?: string) => void
    handleEnemyKill: (e: EnemyEntity) => void
  },
  dt: number,
): void {
  for (const e of host.enemies) {
    if (e.dead) continue
    if (e.poiseBrokenTimer > 0) {
      e.poiseBrokenTimer = Math.max(0, e.poiseBrokenTimer - dt)
      if (e.poiseBrokenTimer === 0) {
        e.poiseCurrent = e.maxPoise
        const pBar = enemyPoiseFill(e.mesh)
        if (pBar) pBar.scale.x = 1
      }
    } else if (e.poiseRegenDelay > 0) {
      e.poiseRegenDelay = Math.max(0, e.poiseRegenDelay - dt)
    } else if (e.poiseCurrent < e.maxPoise) {
      e.poiseCurrent = Math.min(e.maxPoise, e.poiseCurrent + e.maxPoise * 0.2 * dt)
      const pBar = enemyPoiseFill(e.mesh)
      if (pBar) pBar.scale.x = Math.max(0.001, e.poiseCurrent / Math.max(1, e.maxPoise))
    }

    if (!e.statuses || e.statuses.length === 0) continue
    const moving = e.aiState === 'chase' || e.aiState === 'patrol'
    const { dotDamage, burnDamage, bleedDamage } = tickEnemyStatuses(e, dt, moving)
    if (dotDamage > 0) {
      e.hp -= dotDamage
      e.dotBurnAcc = (e.dotBurnAcc ?? 0) + burnDamage
      e.dotBleedAcc = (e.dotBleedAcc ?? 0) + bleedDamage
      e.dotFloatAcc = (e.dotFloatAcc ?? 0) + dt
      if (e.dotFloatAcc >= 0.55) {
        e.dotFloatAcc = 0
        if (e.dotBurnAcc >= 1) {
          const bDmg = Math.round(e.dotBurnAcc)
          e.dotBurnAcc = 0
          host.spawnFloatingText(e.x, e.type === 'wyvern' ? 3.9 : 2.1, e.z, `${bDmg}`, 'text-[#fb923c] font-bold')
          host.vfxManager.spawnStatusTick(new THREE.Vector3(e.x, getWalkableHeight(e.x, e.z), e.z), 'burn')
        }
        if (e.dotBleedAcc >= 1) {
          const blDmg = Math.round(e.dotBleedAcc)
          e.dotBleedAcc = 0
          host.spawnFloatingText(e.x + 0.35, e.type === 'wyvern' ? 3.7 : 1.95, e.z, `${blDmg}`, 'text-[#ef4444] font-bold')
          host.vfxManager.spawnStatusTick(new THREE.Vector3(e.x, getWalkableHeight(e.x, e.z), e.z), 'bleed')
        }
      }
      const bar = enemyHpFill(e.mesh)
      if (bar) bar.scale.x = Math.max(0.01, e.hp / e.maxHp)
      if (e.hp <= 0) host.handleEnemyKill(e)
    }
  }
}

export function stepZoneHazardsAndDiscoveries(
  host: {
    state: GameState
    playerGroup: THREE.Group
    adapters: GameAdapters
    audio: AudioSynth
    discoveredWaystones: Set<string>
    lavaBurnAcc: number
    damagePlayer: (amount: number) => void
    spawnParticles: (x: number, y: number, z: number, colorHex: number, count?: number) => void
    pushFeed: (msg: string, colorClass?: string) => void
    persistWalletProfile: () => void
    emit: () => void
  },
  curZoneId: number,
  dt: number,
): void {
  if (
    curZoneId === 7 &&
    !host.state.dying &&
    Math.hypot(
      host.playerGroup.position.x - CALDERA_CENTER.x,
      host.playerGroup.position.z - CALDERA_CENTER.z,
    ) < 58 &&
    getTerrainHeight(host.playerGroup.position.x, host.playerGroup.position.z) < CALDERA_LAVA_Y + 0.05
  ) {
    host.lavaBurnAcc += dt
    if (host.lavaBurnAcc >= 0.85) {
      host.lavaBurnAcc = 0
      host.damagePlayer(7)
      host.spawnParticles(
        host.playerGroup.position.x,
        host.playerGroup.position.y + 0.5,
        host.playerGroup.position.z,
        0xff6a1a,
        10,
      )
    }
  } else {
    host.lavaBurnAcc = 0
  }

  if (host.state.bossActive) {
    const b = host.state.bossActive
    const bDist = Math.hypot(host.playerGroup.position.x - b.x, host.playerGroup.position.z - b.z)
    const maxRange = Math.max(32, b.leash + 10)
    if (b.dead || curZoneId === 0 || bDist > maxRange) {
      host.state.bossActive = null
      host.emit()
    }
  }

  for (const ws of WAYSTONES) {
    if (host.discoveredWaystones.has(ws.id)) continue
    const wd = Math.hypot(host.playerGroup.position.x - ws.x, host.playerGroup.position.z - ws.z)
    if (wd <= 6.0) {
      host.discoveredWaystones.add(ws.id)
      recordQuestEvent(host.state, { kind: 'discover_waystone', zoneId: ws.zoneId, amount: 1 })
      host.audio.play('levelup')
      host.spawnParticles(ws.x, getTerrainHeight(ws.x, ws.z) + 2.2, ws.z, 0x38bdf8, 18)
      host.pushFeed(`🧭 ค้นพบ Waystone: ${ws.th}! ปลดล็อก Fast Travel ในแผนที่ [M]`, 'text-sky-300 font-bold')
      host.emit()
    }
  }

  const qsDisc = ensureQuestSystem(host.state, () => host.adapters.rng.nextFloat())
  for (const spot of DISCOVERY_SPOTS) {
    if (qsDisc.discoveredLocations?.includes(spot.locationKey)) continue
    const sd = Math.hypot(host.playerGroup.position.x - spot.x, host.playerGroup.position.z - spot.z)
    if (sd <= spot.radius) {
      recordQuestEvent(host.state, {
        kind: 'discover_location',
        targetKey: spot.locationKey,
        zoneId: spot.zoneId,
        amount: 1,
      })
      qsDisc.lastBanner = {
        id: `disc_${Date.now()}`,
        badge: `HIDDEN DISCOVERY · Z${spot.zoneId}`,
        title: spot.title,
        subtitle: 'ปลดล็อกภารกิจลับใหม่ในหน้า [J]!',
        tone: 'purple',
      }
      host.audio.play('levelup')
      host.pushFeed(`ปลดล็อกภารกิจลับ: ${spot.title}!`, 'text-purple-300 font-bold')
      host.persistWalletProfile()
      host.emit()
    }
  }
}

/** Smoothed third-person camera ground clamp (null = re-seed). */
let camFloorY: number | null = null

export function stepVfxAndCamera(
  host: {
    scene: THREE.Scene
    camera: THREE.Camera
    playerGroup: THREE.Group
    enemies: EnemyEntity[]
    particlePool: ParticlePool
    slashArcs: Array<{ mesh: THREE.Mesh; life: number; maxLife: number }>
    vfxManager: VfxManager
    camZoom: number
    camZoomTarget: number
    camZoomMin: number
    camZoomMax: number
    camFollow: THREE.Vector3
    camFollowReady: boolean
    camShake: number
    cameraMode: 'isometric' | 'third_person'
    thirdPersonYaw: number
    thirdPersonPitch: number
    thirdPersonDist: number
  },
  dt: number,
): void {
  for (let i = host.enemies.length - 1; i >= 0; i--) {
    const e = host.enemies[i]
    if (!e.dead && !e.mesh.visible) continue
    const eAnim = e.mesh.userData.anim as AnimController | undefined
    const eMixer = e.mesh.userData.mixer as THREE.AnimationMixer | undefined
    if (e.dead) {
      e.despawnIn = (e.despawnIn || 0) - dt
      eAnim?.tick(dt)
      updateStylizedMixer(eMixer, dt)
      if (e.despawnIn <= 0) {
        releaseEnemyMesh(e.mesh)
        host.enemies.splice(i, 1)
      }
      continue
    }
    eAnim?.tick(dt)
    updateStylizedMixer(eMixer, dt)
  }

  host.particlePool.update(dt)

  for (let i = host.slashArcs.length - 1; i >= 0; i--) {
    const s = host.slashArcs[i]
    s.life -= dt
    const t = Math.max(0, s.life / s.maxLife)
    const mat = s.mesh.material as THREE.MeshBasicMaterial
    mat.opacity = t * 0.62
    s.mesh.scale.setScalar(1 + (1 - t) * 0.14)
    if (s.life <= 0) {
      host.scene.remove(s.mesh)
      s.mesh.geometry.dispose()
      mat.dispose()
      host.slashArcs.splice(i, 1)
    }
  }

  host.vfxManager.update(dt)

  // Smooth PoE-style damped zoom interpolation (preserves exact isometric perspective curve)
  const zoomAlpha = 1 - Math.exp(-12 * dt)
  host.camZoom += (host.camZoomTarget - host.camZoom) * zoomAlpha

  const zoomT = Math.max(
    0,
    Math.min(1, (host.camZoom - host.camZoomMin) / (host.camZoomMax - host.camZoomMin)),
  )
  // True ARPG isometric elevation (~52-60 deg) so it reads clearly distinct from 3PS (~19 deg)
  const heightMul = 0.85 + zoomT * 0.35
  const backMul = 0.78 - zoomT * 0.12
  const lookY = 1.0 * (1 - zoomT)
  if (!host.camFollowReady || host.cameraMode === 'isometric') {
    camFloorY = null
    host.camFollow.copy(host.playerGroup.position)
    host.camFollowReady = true
  } else {
    const k = 1 - Math.exp(-14 * dt)
    host.camFollow.x += (host.playerGroup.position.x - host.camFollow.x) * k
    // Vertical follow is softer than x/z so terrain bumps and fly/ghost climbs do not jolt the view
    host.camFollow.y += (host.playerGroup.position.y - host.camFollow.y) * (1 - Math.exp(-6 * dt))
    host.camFollow.z += (host.playerGroup.position.z - host.camFollow.z) * k
  }
  let shakeX = 0
  let shakeY = 0
  if (host.camShake > 0.005) {
    if (host.cameraMode === 'third_person') {
      shakeX = (Math.random() - 0.5) * host.camShake
      shakeY = (Math.random() - 0.5) * host.camShake * 0.7
    }
    host.camShake *= Math.exp(-16 * dt)
  } else {
    host.camShake = 0
  }
  if (host.cameraMode === 'third_person') {
    const yaw = host.thirdPersonYaw
    const rightX = Math.cos(yaw)
    const rightZ = -Math.sin(yaw)
    const shoulderOffset = 0.85
    const horiz = Math.cos(host.thirdPersonPitch) * host.thirdPersonDist
    const vert = Math.sin(host.thirdPersonPitch) * host.thirdPersonDist
    const targetLookX = host.camFollow.x + rightX * shoulderOffset
    const targetLookZ = host.camFollow.z + rightZ * shoulderOffset
    const desiredX = targetLookX + Math.sin(yaw) * horiz + shakeX
    const desiredZ = targetLookZ + Math.cos(yaw) * horiz
    // Smoothed ground clamp: raw terrain height under a moving camera steps every frame on bumpy ground
    const rawFloorY = getTerrainHeight(desiredX, desiredZ) + 1.2
    camFloorY = camFloorY === null ? rawFloorY : camFloorY + (rawFloorY - camFloorY) * (1 - Math.exp(-8 * dt))
    const floorY = Math.max(camFloorY, rawFloorY - 0.35)
    const desiredY = Math.max(floorY, host.camFollow.y + 1.9 + vert + shakeY)
    const camLerp = 1 - Math.exp(-12 * dt)
    host.camera.position.x += (desiredX - host.camera.position.x) * camLerp
    host.camera.position.y += (desiredY - host.camera.position.y) * camLerp
    host.camera.position.z += (desiredZ - host.camera.position.z) * camLerp
    host.camera.lookAt(targetLookX, host.camFollow.y + 1.95, targetLookZ)
  } else {
    host.camera.position.set(
      host.camFollow.x,
      host.camFollow.y + Math.max(1.8, host.camZoom * heightMul),
      host.camFollow.z + host.camZoom * backMul,
    )
    host.camera.lookAt(host.camFollow.x, host.camFollow.y + lookY, host.camFollow.z)
  }
}
