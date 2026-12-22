import * as THREE from 'three'
import { SKILL_TUNING } from '@/game/combat/skillTuning'
import { applyStatusToEnemy } from '@/game/combat/StatusSystem'
import { getZoneAt } from '@/game/data/zones'
import { addRage, applyHitToEnemy, distanceToSegment, type CombatHost } from '@/game/engine/CombatController'
import {
  getSharedBasicMaterial,
  getSharedCylinderGeometry,
  getSharedSphereGeometry,
} from '@/game/rendering/sharedGpuResources'
import { getPlayerAtk } from '@/game/systems/stats'
import type { EnemyEntity, ProjectileEntity } from '@/game/types'
import { getWalkableHeight } from '@/game/world/Heightmap'

/** Right-click heavy attack of the equipped weapon. Numbers live in combat/weaponProfiles.ts. */
export function triggerRmbHeavy(host: CombatHost): void {
  const { state } = host
  if (!state.started || state.dying || host.activeModal) return
  if ((state.rmbHeavyCd ?? 0) > 0) return
  const p = host.playerGroup.position
  if (getZoneAt(p.x, p.z).id === 0) return

  const combat = host.getWeaponCombatProfile()
  const { heavy } = combat
  state.rmbHeavyMaxCd = heavy.cd
  state.rmbHeavyCd = heavy.cd
  host.combatIdleTimer = 0
  if (host.touchMode) host.updateTouchFacingAim()

  const px = p.x
  const pz = p.z
  const len = Math.hypot(host.aimPoint.x - px, host.aimPoint.z - pz) || 1
  const dirX = (host.aimPoint.x - px) / len
  const dirZ = (host.aimPoint.z - pz) / len
  const yaw = Math.atan2(dirX, dirZ)
  host.playerGroup.rotation.y = yaw

  const at = (x: number, z: number, lift = 0) => new THREE.Vector3(x, getWalkableHeight(x, z) + lift, z)
  const anim = (name: string, lock: number, speed = 1) => host.setPlayerAnim(name, { force: true, loop: false, lock, speed })
  /** Hits everything inside once and returns nothing; `after` runs on survivors. */
  const hit = (inside: (e: EnemyEntity) => boolean, push: boolean, after?: (e: EnemyEntity) => void) => {
    let landed = false
    for (const e of host.enemies) {
      if (e.dead || !inside(e)) continue
      applyHitToEnemy(host, e, heavy.mul, push, false, heavy.poise)
      landed = true
      if (!e.dead) after?.(e)
    }
    if (landed) addRage(host, SKILL_TUNING.berserker.rage.heavy)
  }
  const circle = (x: number, z: number, r: number) => (e: EnemyEntity) => Math.hypot(e.x - x, e.z - z) <= r + e.r
  const shoot = (mesh: THREE.Mesh, speed: number, color: number, extra: Partial<ProjectileEntity>) => {
    const o = host.playerGroup.position
    mesh.position.copy(at(o.x + dirX, o.z + dirZ, 1.28))
    host.scene.add(mesh)
    host.vfxManager.spawnProjectileTrail(mesh, color)
    host.projectiles.push({
      mesh, vx: dirX * speed, vz: dirZ * speed, life: 0.85, ax: dirX, az: dirZ, owner: 'player',
      dmg: heavy.mul, radius: 0.5, color, poiseDmg: heavy.poise, ...extra,
    })
  }
  /** Runs a blow at its contact frame, unless the player died meanwhile. */
  const later = (sec: number, fn: () => void) => host.skills.after(sec, fn)

  host.audio.play(`voice_${state.classId}_effort`)
  switch (combat.kind) {
    case 'bow': {
      anim('shoot_bow', 0.34)
      host.audio.play('heavy_bow')
      const arrow = new THREE.Mesh(getSharedCylinderGeometry(0.09, 0.04, 1.8, 6), getSharedBasicMaterial(0xfbbf24))
      arrow.rotation.x = Math.PI / 2
      arrow.rotation.z = -yaw
      shoot(arrow, 42, 0xfbbf24, { radius: 0.55, pierceLeft: 4, hitEnemyIds: new Set<string>() })
      break
    }
    case 'staff': {
      anim('shoot_magic', 0.38)
      host.audio.play('heavy_staff')
      const orb = new THREE.Mesh(getSharedSphereGeometry(0.36, 10, 10), getSharedBasicMaterial(0xc084fc))
      shoot(orb, 28, 0xc084fc, { radius: 0.62, splashRadius: 3.4, inflictStatus: 'burn' })
      break
    }
    case 'wand': {
      anim('shoot_magic', 0.42)
      for (let i = 0; i < 3; i++) {
        later(i * 0.1, () => {
          host.audio.play('heavy_wand')
          const bolt = new THREE.Mesh(getSharedSphereGeometry(0.24, 10, 10), getSharedBasicMaterial(0x38bdf8))
          shoot(bolt, 36, 0x38bdf8, { radius: 0.45, life: 0.55 })
        })
      }
      break
    }
    case 'axe':
    case 'hammer': {
      const quake = combat.kind === 'hammer'
      const r = quake ? 4.2 : 3.8
      anim('melee_axe', 0.5)
      later(combat.hitDelay, () => {
        const o = host.playerGroup.position
        const x = o.x + dirX * 1.5
        const z = o.z + dirZ * 1.5
        host.audio.play(quake ? 'heavy_hammer' : 'heavy_axe')
        host.triggerCamShake(quake ? 0.4 : 0.26)
        host.hitStopTimer = Math.max(host.hitStopTimer, 0.04)
        host.vfxManager.spawnShockwave(at(x, z), r, quake ? 0xfbbf24 : 0xf97316, 0.42)
        if (!quake) host.vfxManager.spawnSlashArc(at(o.x, o.z, 1.2), { style: 'finisher', radius: 3.6, yaw, color: 0xf97316 })
        hit(circle(x, z, r), true, quake ? (e) => applyStatusToEnemy(e, 'stun', 0.5) : undefined)
      })
      break
    }
    case 'polearm': {
      const reach = 6.5
      anim('melee_stab', 0.4)
      host.startSkillMotion({ dirX, dirZ, distance: 0.8, duration: 0.18, trailColor: 0xe2e8f0, faceYaw: yaw })
      later(host.getWeaponCombo() ? 0.18 : 0.14, () => {
        const o = host.playerGroup.position
        const ex = o.x + dirX * reach
        const ez = o.z + dirZ * reach
        host.audio.play('heavy_polearm')
        host.triggerCamShake(0.22)
        for (let d = 1.5; d <= reach; d += 1.5) {
          host.vfxManager.spawnMotionTrail(at(o.x + dirX * d, o.z + dirZ * d, 1.1), new THREE.Vector3(dirX, 0, dirZ), 0xe2e8f0)
        }
        hit((e) => distanceToSegment(e.x, e.z, o.x, o.z, ex, ez) <= 0.9 + e.r, true)
      })
      break
    }
    case 'dagger': {
      anim('melee_stab', 0.34, 1.3)
      for (let i = 0; i < 2; i++) {
        later(0.06 + i * 0.13, () => {
          const o = host.playerGroup.position
          const x = o.x + dirX * 1.4
          const z = o.z + dirZ * 1.4
          host.audio.play('heavy_dagger')
          host.combatVfx.spawnXSlash(x, z, 0xc084fc, 2.5)
          hit(circle(x, z, 2.4), false, (e) => {
            if (i === 1) applyStatusToEnemy(e, 'bleed', 4, { dps: getPlayerAtk(state) * 0.35 })
          })
        })
      }
      break
    }
    case 'fist':
    case 'unarmed': {
      for (let i = 0; i < 4; i++) {
        later(0.04 + i * 0.09, () => {
          const o = host.playerGroup.position
          const x = o.x + dirX * 1.3
          const z = o.z + dirZ * 1.3
          anim(host.getWeaponCombo() ? `melee_combo${(i % 2) + 1}` : 'melee_unarmed', 0.12, 2)
          host.audio.play(combat.kind === 'fist' ? 'heavy_fist' : 'heavy_unarmed')
          host.vfxManager.spawnSlashArc(at(o.x, o.z, 1.1), { style: 'dagger', radius: 2.2, yaw, flip: i % 2 === 1, color: 0xfde68a })
          hit(circle(x, z, 2), i === 3)
        })
      }
      break
    }
    default: {
      anim('melee_blade', 0.36)
      host.audio.play('heavy_blade')
      host.startSkillMotion({
        dirX,
        dirZ,
        distance: 2.3,
        duration: 0.16,
        jumpHeight: 0.2,
        trailColor: 0x38bdf8,
        faceYaw: yaw,
        onArrive: (x, z) => {
          if (host.disposed || state.dying) return
          host.vfxManager.spawnSlashArc(at(x, z, 1.15), { style: 'finisher', radius: 3.3, yaw, color: 0x38bdf8 })
          for (const e of host.enemiesInMeleeArc(3.4, 0.15, 4)) applyHitToEnemy(host, e, heavy.mul, true, false, heavy.poise)
        },
      })
    }
  }
  // A heavy also deals 2 fixed mining hits to nearby resource nodes
  host.tryMeleeHitResourceNode(combat.range + 1.65, -0.1, 2, true)
  host.emit()
}
