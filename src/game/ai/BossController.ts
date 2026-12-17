import * as THREE from 'three'
import type { AnimController, AoeWarning, EnemyEntity, EnemyType } from '@/game/types'

export interface GroundRingAoeOpts {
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
}

export interface BossControllerContext {
  scene: THREE.Scene
  playerPos: THREE.Vector3
  aoeWarnings: AoeWarning[]
  playAudio: (sfx: 'boss' | 'swing') => void
  triggerCamShake: (intensity: number) => void
  spawnParticles: (x: number, y: number, z: number, colorHex: number, count?: number) => void
  spawnFireStream: (
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    count?: number,
    speed?: number,
  ) => void
  spawnGroundRingAoe: (opts: GroundRingAoeOpts) => void
  spawnPillar: (x: number, z: number, color: number, radius: number, duration: number) => void
  spawnExplosion: (
    x: number,
    z: number,
    color: number,
    radius: number,
    duration: number,
    height?: number,
  ) => void
  spawnEnemy: (
    type: EnemyType,
    x: number,
    z: number,
    homeX?: number,
    homeZ?: number,
    isEvent?: boolean,
  ) => void
  pushFeed: (text: string, colorClass?: string) => void
}

const wyvernMouthScratch = new THREE.Vector3()
const wyvernBoxScratch = new THREE.Box3()

/**
 * Computes the world-space position of the Elder Wyvern's mouth for breath & fire streams.
 */
export function getWyvernMouthWorld(e: EnemyEntity): THREE.Vector3 {
  e.mesh.updateMatrixWorld(true)
  const yaw = e.mesh.rotation.y
  const fwdX = Math.sin(yaw)
  const fwdZ = Math.cos(yaw)
  let mouthY = e.mesh.position.y + 3.0
  let headBonePos: THREE.Vector3 | null = null

  e.mesh.traverse((obj) => {
    if (headBonePos) return
    if ((obj as THREE.Bone).isBone && /head|jaw|snout|neck/i.test(obj.name)) {
      headBonePos = new THREE.Vector3()
      obj.getWorldPosition(headBonePos)
    }
  })

  if (headBonePos) {
    const pos = headBonePos as THREE.Vector3
    wyvernMouthScratch.set(pos.x + fwdX * 1.1, pos.y - 0.15, pos.z + fwdZ * 1.1)
    return wyvernMouthScratch.clone()
  }

  wyvernBoxScratch.setFromObject(e.mesh)
  if (!wyvernBoxScratch.isEmpty()) {
    mouthY = wyvernBoxScratch.min.y + (wyvernBoxScratch.max.y - wyvernBoxScratch.min.y) * 0.68
  }
  wyvernMouthScratch.set(e.x + fwdX * (e.r * 0.85), mouthY, e.z + fwdZ * (e.r * 0.85))
  return wyvernMouthScratch.clone()
}

export function startWyvernFireBreath(e: EnemyEntity, ctx: BossControllerContext): void {
  const eAnim = e.mesh.userData.anim as AnimController | undefined
  const castTime = e.phase >= 3 ? 0.8 : e.phase === 2 ? 0.92 : 1.05
  if (eAnim) eAnim.play('breath', { force: true, loop: false, lock: castTime + 0.2 })
  ctx.playAudio('boss')

  const px = ctx.playerPos.x
  const pz = ctx.playerPos.z
  const dx = px - e.x
  const dz = pz - e.z
  const len = Math.hypot(dx, dz) || 1
  const dirX = dx / len
  const dirZ = dz / len
  e.mesh.rotation.y = Math.atan2(dirX, dirZ)

  const startOffset = e.r * 0.65
  const startX = e.x + dirX * startOffset
  const startZ = e.z + dirZ * startOffset
  const breathLen = Math.min(16, Math.max(9.5, len - startOffset + 3.0))
  const midX = startX + dirX * (breathLen * 0.5)
  const midZ = startZ + dirZ * (breathLen * 0.5)

  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(3.6, breathLen, 18, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  )
  const quat = new THREE.Quaternion()
  quat.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(-dirX, 0, -dirZ).normalize(),
  )
  cone.quaternion.copy(quat)
  cone.position.set(midX, 1.35, midZ)
  ctx.scene.add(cone)

  const mouth = getWyvernMouthWorld(e)
  ctx.spawnFireStream(mouth.x, mouth.y, mouth.z, dirX, dirZ, 14, 16)

  ctx.aoeWarnings.push({
    x: midX,
    z: midZ,
    r: 3.6,
    timer: castTime,
    maxTimer: castTime,
    dmg: Math.round(e.dmg * 1.35),
    mesh: cone,
    kind: 'breath',
    fromX: startX,
    fromZ: startZ,
    fromY: mouth.y,
    dirX,
    dirZ,
    length: breathLen,
    emitAcc: 0,
    sourceId: e.id,
    hitLabel: '🔥 พ่นไฟ!',
  })

  e.aiState = 'windup'
  e.pendingAtk = {
    kind: 'breath',
    timer: castTime,
    maxTimer: castTime,
    dirX,
    dirZ,
    range: breathLen,
    dmg: Math.round(e.dmg * 1.35),
  }
}

export function startWyvernMeteorBarrage(e: EnemyEntity, ctx: BossControllerContext): void {
  const eAnim = e.mesh.userData.anim as AnimController | undefined
  const castTime = e.phase >= 3 ? 0.92 : e.phase === 2 ? 1.05 : 1.22
  if (eAnim) eAnim.play('breath', { force: true, loop: false, lock: castTime })
  ctx.playAudio('boss')

  const px = ctx.playerPos.x
  const pz = ctx.playerPos.z
  const dx = px - e.x
  const dz = pz - e.z
  const len = Math.hypot(dx, dz) || 1
  e.mesh.rotation.y = Math.atan2(dx, dz)

  const ringCount = e.phase >= 3 ? 4 : e.phase === 2 ? 3 : 2
  const dmg = Math.round(e.dmg * 1.25)
  for (let i = 0; i < ringCount; i++) {
    let tx = px
    let tz = pz
    if (i > 0) {
      const ang = (Math.PI * 2 * i) / ringCount + Math.random() * 0.9
      const rad = 3.8 + Math.random() * 2.8
      tx = px + Math.cos(ang) * rad
      tz = pz + Math.sin(ang) * rad
    }
    ctx.spawnGroundRingAoe({
      x: tx,
      z: tz,
      r: 3.5,
      timer: castTime + i * 0.14,
      dmg,
      color: 0xf97316,
      fxColor: 0xef4444,
      hitLabel: '☄️ อุกกาบาตไฟ!',
      sourceId: e.id,
    })
  }

  e.aiState = 'windup'
  e.pendingAtk = {
    kind: 'meteor',
    timer: 0.72,
    maxTimer: 0.72,
    dirX: dx / len,
    dirZ: dz / len,
    range: 24,
    dmg,
  }
}

export function startWyvernWingGust(e: EnemyEntity, ctx: BossControllerContext): void {
  const eAnim = e.mesh.userData.anim as AnimController | undefined
  const castTime = e.phase >= 3 ? 0.75 : e.phase === 2 ? 0.85 : 1.0
  if (eAnim) eAnim.play('melee', { force: true, loop: false, lock: castTime + 0.15 })
  ctx.playAudio('boss')

  ctx.spawnGroundRingAoe({
    x: e.x,
    z: e.z,
    r: 6.4,
    timer: castTime,
    dmg: Math.round(e.dmg * 0.95),
    color: 0xfbbf24,
    fxColor: 0xf97316,
    knockback: 18,
    hitLabel: '💨 กระพือปีก!',
    sourceId: e.id,
  })

  e.aiState = 'windup'
  e.pendingAtk = {
    kind: 'gust',
    timer: castTime,
    maxTimer: castTime,
    dirX: 0,
    dirZ: 1,
    range: 6.4,
    dmg: Math.round(e.dmg * 0.95),
  }
}

/**
 * Checks and triggers multi-phase boss transitions (Elder Wyvern 65% & 30% HP).
 */
export function checkBossPhaseTransitions(e: EnemyEntity, ctx: BossControllerContext): void {
  if (e.type === 'wyvern' && e.phase === 1 && e.hp <= e.maxHp * 0.65) {
    e.phase = 2
    e.specialCd = Math.min(e.specialCd, 1.2)
    ctx.playAudio('boss')
    ctx.triggerCamShake(0.45)
    ctx.spawnPillar(e.x, e.z, 0xf97316, 4.2, 1.1)
    ctx.spawnExplosion(e.x, e.z, 0xf97316, 8.5, 0.65, 2.0)
    ctx.spawnParticles(e.x, 3.0, e.z, 0xf97316, 26)
    ctx.spawnEnemy('goblin', e.x - 5, e.z + 3, e.homeX, e.homeZ, true)
    ctx.spawnEnemy('goblin', e.x + 5, e.z + 3, e.homeX, e.homeZ, true)
    ctx.pushFeed(
      '🔥 ELDER WYVERN Phase 2 (65% HP): เรียกลูกสมุน + ฝนดาวตกเพลิง!',
      'text-amber-300 font-bold',
    )
  } else if (e.type === 'wyvern' && e.phase === 2 && e.hp <= e.maxHp * 0.3) {
    e.phase = 3
    e.speed *= 1.2
    e.atkInterval = Math.max(0.95, e.atkInterval * 0.8)
    e.specialCd = Math.min(e.specialCd, 0.9)
    ctx.playAudio('boss')
    ctx.triggerCamShake(0.55)
    ctx.spawnPillar(e.x, e.z, 0xef4444, 5.0, 1.25)
    ctx.spawnExplosion(e.x, e.z, 0xef4444, 10.5, 0.75, 2.2)
    ctx.spawnParticles(e.x, 3.4, e.z, 0xef4444, 34)
    ctx.pushFeed(
      '🌋 ELDER WYVERN Phase 3 ENRAGE (30% HP): โจมตีไวสุดขีด + วงไฟรอบสนาม!',
      'text-rose-300 font-bold',
    )
  }
}

/**
 * Attempts to execute a boss/bruiser/caster special attack.
 * Returns true if a special ability was triggered this tick.
 */
export function tryBossOrSpecialAbility(
  e: EnemyEntity,
  dx: number,
  dz: number,
  dist: number,
  cdMul: number,
  eAnim: AnimController | undefined,
  ctx: BossControllerContext,
): boolean {
  if (e.type === 'wyvern' && dist < e.vision) {
    if (dist <= 5.8 && Math.random() < 0.45) {
      e.specialCd = 5.4 * cdMul
      startWyvernWingGust(e, ctx)
      return true
    }
    if (dist >= 4.2 && dist <= 16.5 && Math.random() < 0.58) {
      e.specialCd = 5.0 * cdMul
      startWyvernFireBreath(e, ctx)
      return true
    }
    e.specialCd = 5.6 * cdMul
    startWyvernMeteorBarrage(e, ctx)
    return true
  }

  if ((e.type === 'chieftain' || e.type === 'warlord') && dist <= 4.4) {
    const wind = 0.92
    e.specialCd = 6.2
    e.atkCd = Math.max(e.atkCd, 0.9)
    e.mesh.rotation.y = Math.atan2(dx, dz)
    if (eAnim) eAnim.play('melee_axe', { force: true, loop: false, lock: wind + 0.15 })
    ctx.playAudio('swing')
    ctx.spawnGroundRingAoe({
      x: e.x + (dx / (dist || 1)) * 1.1,
      z: e.z + (dz / (dist || 1)) * 1.1,
      r: 3.6,
      timer: wind,
      dmg: Math.round(e.dmg * 1.55),
      color: 0xf59e0b,
      fxColor: 0xf97316,
      hitLabel: '🪓 ทุบพื้น!',
      sourceId: e.id,
    })
    e.aiState = 'windup'
    e.pendingAtk = {
      kind: 'slam',
      timer: wind,
      maxTimer: wind,
      dirX: dx / (dist || 1),
      dirZ: dz / (dist || 1),
      range: 3.6,
      dmg: Math.round(e.dmg * 1.55),
    }
    return true
  }

  if ((e.type === 'stone_golem' || e.type === 'colossus') && dist <= 5.0) {
    const wind = 1.08
    e.specialCd = 6.6
    e.atkCd = Math.max(e.atkCd, 1.0)
    e.mesh.rotation.y = Math.atan2(dx, dz)
    if (eAnim) eAnim.play('melee_axe', { force: true, loop: false, lock: wind + 0.15 })
    ctx.playAudio('boss')
    ctx.spawnGroundRingAoe({
      x: e.x,
      z: e.z,
      r: 4.6,
      timer: wind,
      dmg: Math.round(e.dmg * 1.5),
      color: 0xef4444,
      fxColor: 0x94a3b8,
      knockback: 12,
      hitLabel: '💥 แผ่นดินไหว!',
      sourceId: e.id,
    })
    e.aiState = 'windup'
    e.pendingAtk = {
      kind: 'slam',
      timer: wind,
      maxTimer: wind,
      dirX: dx / (dist || 1),
      dirZ: dz / (dist || 1),
      range: 4.6,
      dmg: Math.round(e.dmg * 1.5),
    }
    return true
  }

  if (e.type === 'moss_golem' && dist <= 4.0) {
    const wind = 0.95
    e.specialCd = 6.8
    e.atkCd = Math.max(e.atkCd, 0.9)
    e.mesh.rotation.y = Math.atan2(dx, dz)
    if (eAnim) eAnim.play('shoot_magic', { force: true, loop: false, lock: wind })
    ctx.spawnGroundRingAoe({
      x: e.x,
      z: e.z,
      r: 3.8,
      timer: wind,
      dmg: Math.round(e.dmg * 1.35),
      color: 0x22d3ee,
      fxColor: 0x22d3ee,
      knockback: 10,
      hitLabel: '🔮 คลื่นรูน!',
      sourceId: e.id,
    })
    e.aiState = 'windup'
    e.pendingAtk = {
      kind: 'slam',
      timer: wind,
      maxTimer: wind,
      dirX: dx / (dist || 1),
      dirZ: dz / (dist || 1),
      range: 3.8,
      dmg: Math.round(e.dmg * 1.35),
    }
    return true
  }

  return false
}
