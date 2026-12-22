import * as THREE from 'three'
import { checkBossPhaseTransitions, type BossControllerContext } from '@/game/ai/BossController'
import {
  calcDamageToEnemy,
  calcDefenseMitigation,
  hasClassWeaponMastery,
} from '@/game/combat/DamageFormula'
import { CLASS_KITS, getSkillRankInfo, getSkillUnlockLevel } from '@/game/combat/SkillSystem'
import { applyStatusToEnemy, getEnemyEffectiveDef } from '@/game/combat/StatusSystem'
import { ITEM_TEMPLATES } from '@/game/data/catalog'
import { getZoneAt, HUB_SPAWN } from '@/game/data/zones'
import type { CombatVfxManager } from '@/game/rendering/combatVfx'
import type { VfxManager } from '@/game/rendering/vfx/VfxManager'
import type { AudioSynth } from '@/game/systems/audio'
import { computePlayerStats, getPlayerAps, getPlayerAtk, getPlayerCrit, getPlayerCritDmg, getPlayerDef } from '@/game/systems/stats'
import type {
  AnimController,
  DevCheatFlags,
  EnemyEntity,
  GameState,
  ItemInstance,
  ModalId,
  ProjectileEntity,
  ResourceNode,
  WeaponModelKey,
} from '@/game/types'
import {
  getSharedBasicMaterial,
  getSharedCylinderGeometry,
  getSharedSphereGeometry,
} from '@/game/rendering/sharedGpuResources'
import { getWalkableHeight } from '@/game/world/Heightmap'

export interface WeaponCombatProfile {
  mode: 'melee' | 'ranged'
  range: number
  minDot: number
  maxTargets: number
  dmgMul: number
  cdMult: number
  attack: string
  attackLock: number
  idle: string
  arcAngle: number
}

/**
 * Resolves weapon-driven combat feel (range, cleave arc, speed, animations)
 * keyed off equipped weaponModel rather than class alone.
 */
export function resolveWeaponCombatProfile(
  model: WeaponModelKey | null,
  weapon: ItemInstance | null | undefined,
): WeaponCombatProfile {
  if (model === 'bow') {
    return {
      mode: 'ranged',
      range: 25,
      minDot: -1,
      maxTargets: 1,
      dmgMul: 1.0,
      cdMult: 0.96,
      attack: 'shoot_bow',
      attackLock: 0.34,
      idle: 'idle_bow',
      arcAngle: 0,
    }
  }
  if (model === 'staff') {
    return {
      mode: 'ranged',
      range: 17,
      minDot: -1,
      maxTargets: 1,
      dmgMul: 1.12,
      cdMult: 1.08,
      attack: 'shoot_magic',
      attackLock: 0.42,
      idle: 'idle',
      arcAngle: 0,
    }
  }
  if (model === 'wand') {
    return {
      mode: 'ranged',
      range: 15,
      minDot: -1,
      maxTargets: 1,
      dmgMul: 0.92,
      cdMult: 0.78,
      attack: 'shoot_magic',
      attackLock: 0.28,
      idle: 'idle',
      arcAngle: 0,
    }
  }
  if (model === 'axe') {
    return {
      mode: 'melee',
      range: 3.35,
      minDot: 0.05,
      maxTargets: 5,
      dmgMul: 1.38,
      cdMult: 1.28,
      attack: 'melee_axe',
      attackLock: 0.5,
      idle: 'idle_2h',
      arcAngle: Math.PI * 1.05,
    }
  }
  if (model === 'hammer') {
    return {
      mode: 'melee',
      range: 3.25,
      minDot: 0.08,
      maxTargets: 4,
      dmgMul: 1.48,
      cdMult: 1.35,
      attack: 'melee_axe',
      attackLock: 0.52,
      idle: 'idle_2h',
      arcAngle: Math.PI * 0.95,
    }
  }
  if (model === 'polearm') {
    return {
      mode: 'melee',
      range: 4.35,
      minDot: 0.22,
      maxTargets: 4,
      dmgMul: 1.26,
      cdMult: 1.12,
      attack: 'melee_axe',
      attackLock: 0.42,
      idle: 'idle_2h',
      arcAngle: Math.PI * 0.72,
    }
  }
  if (model === 'dagger') {
    return {
      mode: 'melee',
      range: 2.55,
      minDot: 0.32,
      maxTargets: 2,
      dmgMul: 0.88,
      cdMult: 0.72,
      attack: 'melee',
      attackLock: 0.24,
      idle: 'idle',
      arcAngle: Math.PI * 0.55,
    }
  }
  if (model === 'fist') {
    return {
      mode: 'melee',
      range: 2.35,
      minDot: 0.35,
      maxTargets: 2,
      dmgMul: 0.82,
      cdMult: 0.62,
      attack: 'melee',
      attackLock: 0.2,
      idle: 'idle',
      arcAngle: Math.PI * 0.5,
    }
  }
  if (model === 'blade') {
    const tpl = weapon ? ITEM_TEMPLATES[weapon.templateId] : undefined
    const isDagger = Boolean(
      (weapon?.name ?? tpl?.name ?? '').toLowerCase().match(/fang|dagger|claw/),
    )
    if (isDagger) {
      return {
        mode: 'melee',
        range: 2.55,
        minDot: 0.32,
        maxTargets: 2,
        dmgMul: 0.86,
        cdMult: 0.72,
        attack: 'melee',
        attackLock: 0.24,
        idle: 'idle',
        arcAngle: Math.PI * 0.55,
      }
    }
    return {
      mode: 'melee',
      range: 3.1,
      minDot: 0.22,
      maxTargets: 3,
      dmgMul: 1.16,
      cdMult: 0.98,
      attack: 'melee',
      attackLock: 0.36,
      idle: 'idle',
      arcAngle: Math.PI * 0.78,
    }
  }
  return {
    mode: 'melee',
    range: 2.6,
    minDot: 0.3,
    maxTargets: 2,
    dmgMul: 0.85,
    cdMult: 0.85,
    attack: 'melee',
    attackLock: 0.3,
    idle: 'idle',
    arcAngle: Math.PI * 0.6,
  }
}

export function getComboStepParams(comboStep: 0 | 1 | 2): {
  dmgMul: number
  reachMul: number
  arcMul: number
  poiseDmg: number
  isFinisher: boolean
} {
  if (comboStep === 2) {
    return { dmgMul: 1.45, reachMul: 1.25, arcMul: 1.2, poiseDmg: 35, isFinisher: true }
  }
  if (comboStep === 1) {
    return { dmgMul: 1.08, reachMul: 1.0, arcMul: 1.15, poiseDmg: 15, isFinisher: false }
  }
  return { dmgMul: 0.95, reachMul: 1.0, arcMul: 1.0, poiseDmg: 14, isFinisher: false }
}

export interface CombatHost {
  state: GameState
  devCheats: DevCheatFlags
  activeModal: ModalId
  disposed: boolean
  touchMode: boolean
  scene: THREE.Scene
  playerGroup: THREE.Group
  aimPoint: THREE.Vector3
  enemies: EnemyEntity[]
  projectiles: ProjectileEntity[]
  resourceNodes: ResourceNode[]
  vfxManager: VfxManager
  combatVfx: CombatVfxManager
  audio: AudioSynth
  hurtVignette: HTMLElement | null
  combatIdleTimer: number
  hitStopTimer: number
  perfectDodgeBuff: number
  hurtInvulnTimer: number
  skillInvulnTimer: number
  comboStep: 0 | 1 | 2
  comboResetTimer: number
  mythicHitCounter: number
  killStreak: number
  killStreakTimer: number
  playerKbX: number
  playerKbZ: number
  activeSkillZones: Array<{
    kind: 'holy' | 'arrow_rain'
    x: number
    z: number
    radius: number
    remaining: number
    tickAcc: number
    interval: number
    forceCrit: boolean
    rankMul: number
    poiseMul: number
  }>
  updateTouchFacingAim: () => void
  getEquippedWeaponModel: () => WeaponModelKey | null
  getWeaponCombatProfile: () => WeaponCombatProfile
  setPlayerAnim: (
    name: string,
    opts?: { force?: boolean; loop?: boolean; lock?: number; speed?: number },
  ) => void
  startSkillMotion: (opts: {
    dirX: number
    dirZ: number
    distance: number
    duration: number
    jumpHeight?: number
    spinTurns?: number
    backflip?: boolean
    trailColor: number
    faceYaw: number
    onArrive?: (x: number, z: number) => void
  }) => void
  enemiesInMeleeArc: (reach: number, minDot: number, maxTargets: number) => EnemyEntity[]
  facingDotToward: (x: number, z: number) => number
  hasMythicPassive: (needle: string) => boolean
  hasSet4pc: (setId: string) => boolean
  flashEnemyMesh: (e: EnemyEntity) => void
  clearEnemyPendingAttack: (e: EnemyEntity) => void
  createBossControllerContext: () => BossControllerContext
  alertNearbyAllies: (source: EnemyEntity, radius?: number) => void
  handleEnemyKill: (e: EnemyEntity) => void
  tryMeleeHitResourceNode: (reach: number, minDot: number, hits?: number, isHeavy?: boolean) => boolean
  clearRiftArenaVisuals: () => void
  cancelRecallChannel: (reason?: string) => void
  snapCamFollow: () => void
  triggerCamShake: (amount: number) => void
  spawnParticles: (x: number, y: number, z: number, colorHex: number, count?: number) => void
  spawnFloatingText: (x: number, y: number, z: number, text: string, colorClass?: string) => void
  scheduleTimeout: (fn: () => void, ms: number) => void
  pushFeed: (msg: string, colorClass?: string) => void
  persistWalletProfile: () => void
  emit: () => void
}

export function fireDragonFlameWave(
  host: CombatHost,
  originX: number,
  originZ: number,
  dirX: number,
  dirZ: number,
): void {
  const yaw = Math.atan2(dirX, dirZ)
  host.vfxManager.spawnSlashArc(
    new THREE.Vector3(originX, getWalkableHeight(originX, originZ) + 1.1, originZ),
    { style: 'finisher', radius: 6.2, arcAngle: Math.PI * 0.55, yaw, roll: 0, flip: false },
  )
  for (const e of host.enemies) {
    if (e.dead) continue
    const dx = e.x - originX
    const dz = e.z - originZ
    const dist = Math.hypot(dx, dz)
    if (dist <= 6.8 + e.r) {
      const dot = (dx * dirX + dz * dirZ) / Math.max(0.01, dist)
      if (dot >= 0.35) {
        applyHitToEnemy(host, e, 0.72, false, false, 12)
        if (!e.dead) applyStatusToEnemy(e, 'burn', 3.0, { dps: getPlayerAtk(host.state) * 0.2 })
      }
    }
  }
}

export function applyPoiseDamage(host: CombatHost, e: EnemyEntity, rawPoiseDmg: number): void {
  if (e.dead || rawPoiseDmg <= 0 || e.poiseBrokenTimer > 0) return
  const computed = computePlayerStats(host.state)
  const perkMult = 1 + (host.state.masteryPerks?.poiseBreak ?? 0) * 0.05 + (computed.poiseBreakPct ?? 0)
  e.poiseCurrent = Math.max(0, e.poiseCurrent - rawPoiseDmg * perkMult)
  e.poiseRegenDelay = 4.0
  const pBar = e.mesh.getObjectByName('poiseFill')
  if (pBar) pBar.scale.x = Math.max(0.001, e.poiseCurrent / Math.max(1, e.maxPoise))

  if (e.poiseCurrent <= 0) {
    e.poiseBrokenTimer = 2.5
    host.clearEnemyPendingAttack(e)
    if (!e.statuses) e.statuses = []
    const existingStun = e.statuses.find((s) => s.kind === 'stun')
    if (existingStun) existingStun.remaining = Math.max(existingStun.remaining, 2.5)
    else e.statuses.push({ kind: 'stun', remaining: 2.5 })

    host.hitStopTimer = Math.max(host.hitStopTimer, 0.05)
    host.triggerCamShake(0.28)
    host.vfxManager.spawnPoiseBreak(new THREE.Vector3(e.x, getWalkableHeight(e.x, e.z), e.z))
    host.audio.play('crit')
    host.spawnFloatingText(
      e.x,
      e.type === 'wyvern' ? 4.8 : 2.8,
      e.z,
      'POISE BREAK!',
      'text-amber-300 font-extrabold text-sm',
    )
  }
}

export function applyHitToEnemy(
  host: CombatHost,
  e: EnemyEntity,
  mul = 1,
  isMelee = false,
  forceCrit = false,
  poiseDmg = 14,
): void {
  host.combatIdleTimer = 0
  const computed = computePlayerStats(host.state)
  const critChance = getPlayerCrit(host.state) + (host.perfectDodgeBuff > 0 ? 0.22 : 0)
  const isStealthCrit = host.state.stealthTime > 0
  const isCrit = forceCrit || isStealthCrit || Math.random() < Math.min(0.95, critChance)
  if (isStealthCrit) host.state.stealthTime = 0

  let critDmg = getPlayerCritDmg(host.state)
  if (host.state.classId === 'rogue' && host.state.level >= 5 && (host.perfectDodgeBuff > 0 || isStealthCrit)) {
    critDmg += 0.4
  }

  let bonusDmgMult = 1
  if (e.role === 'boss') bonusDmgMult += computed.bossDmg
  else bonusDmgMult += computed.normalMobDmg ?? 0
  if (e.poiseBrokenTimer > 0) bonusDmgMult *= 1.35
  if (host.state.classId === 'ranger' && host.state.level >= 5) {
    const dist = Math.hypot(e.x - host.playerGroup.position.x, e.z - host.playerGroup.position.z)
    if (dist >= 8) bonusDmgMult += 0.2
  }

  const enemyDef = getEnemyEffectiveDef(e)
  const baseDmg = calcDamageToEnemy(
    computed.atk,
    mul,
    isCrit,
    critDmg,
    enemyDef,
    computed.armorPen,
    bonusDmgMult,
  )
  const dmg = host.devCheats.oneHitKill ? Math.max(99999, e.hp + 100) : baseDmg
  e.hp -= dmg
  applyPoiseDamage(host, e, poiseDmg * (isCrit ? 1.25 : 1.0))

  if ((host.state.oilBuffTime ?? 0) > 0 && host.state.oilBuffType && !e.dead) {
    if (host.state.oilBuffType === 'flame') {
      applyStatusToEnemy(e, 'burn', 3.0, { dps: computed.atk * 0.25 })
    } else if (host.state.oilBuffType === 'bleed') {
      applyStatusToEnemy(e, 'bleed', 3.5, { dps: computed.atk * 0.25 })
    } else if (host.state.oilBuffType === 'frost') {
      applyStatusToEnemy(e, 'slow', 2.5, { magnitude: 0.4 })
    }
  }

  if (host.state.classId === 'barbarian') {
    host.state.resource = Math.min(host.state.maxResource, host.state.resource + 6)
  }

  if (computed.lifeLeech > 0 && dmg > 0) {
    const heal = Math.max(1, Math.round(dmg * computed.lifeLeech))
    host.state.hp = Math.min(host.state.maxHp, host.state.hp + heal)
  }

  const hasWyvernCard = Object.values(host.state.equipment).some((it) =>
    it?.socketedCards?.includes('card_elder_wyvern'),
  )
  if (hasWyvernCard && !e.dead) {
    applyStatusToEnemy(e, 'burn', 3.0, { dps: computed.atk * 0.28 })
  }

  if (isCrit && !e.dead && host.hasMythicPassive('armor break') && Math.random() < 0.2) {
    applyStatusToEnemy(e, 'armor_break', 4.0)
    host.vfxManager.spawnStatusTick(new THREE.Vector3(e.x, getWalkableHeight(e.x, e.z), e.z), 'armor_break')
  }

  // Artisan Modular Forging 2.0: Zone/Boss Core on-hit implicits
  const weaponCore = host.state.equipment.weapon?.craftedImplicit?.coreKey
  if (!e.dead && weaponCore === 'sunstone' && Math.random() < 0.22) {
    applyStatusToEnemy(e, 'burn', 3.5, { dps: Math.max(8, computed.atk * 0.24) })
    host.vfxManager.spawnStatusTick(new THREE.Vector3(e.x, getWalkableHeight(e.x, e.z), e.z), 'burn')
  } else if (!e.dead && weaponCore === 'frostcrystal' && Math.random() < 0.22) {
    applyStatusToEnemy(e, 'slow', 3.5)
    host.vfxManager.spawnStatusTick(new THREE.Vector3(e.x, getWalkableHeight(e.x, e.z), e.z), 'slow')
  }

  if (mul >= 0.8) {
    host.mythicHitCounter += 1
    const triggerMythicWave = host.hasMythicPassive('5th hit') && host.mythicHitCounter % 5 === 0
    const triggerCoreWave = weaponCore === 'core' && host.mythicHitCounter % 5 === 0
    const triggerSetWave = host.hasSet4pc('dragonforged_sovereign') && Math.random() < 0.15
    if (triggerMythicWave || triggerCoreWave || triggerSetWave) {
      const px = host.playerGroup.position.x
      const pz = host.playerGroup.position.z
      const dx = e.x - px
      const dz = e.z - pz
      const dlen = Math.hypot(dx, dz) || 1
      fireDragonFlameWave(host, px, pz, dx / dlen, dz / dlen)
    }
  }

  host.flashEnemyMesh(e)
  if (isCrit) {
    host.triggerCamShake(0.14)
    host.hitStopTimer = Math.max(host.hitStopTimer, 0.032)
    host.combatVfx.spawnShockwave(e.x, e.z, 0xfbbf24, Math.max(1.8, e.r * 1.4), 0.26)
  }
  host.vfxManager.spawnHitImpact(
    new THREE.Vector3(e.x, getWalkableHeight(e.x, e.z) + 1.25, e.z),
    { crit: isCrit, heavy: mul >= 1.35, color: isCrit ? 0xfbbf24 : 0xef4444 },
  )
  host.spawnFloatingText(
    e.x,
    e.type === 'wyvern' ? 4.2 : 2.3,
    e.z,
    isCrit ? `💥 ${dmg}!` : `${dmg}`,
    isCrit ? 'text-amber-300 text-sm font-bold' : 'text-white',
  )
  host.audio.play(isCrit ? 'crit' : 'hit')

  const bar = e.mesh.getObjectByName('hpFill')
  if (bar) bar.scale.x = Math.max(0.01, e.hp / e.maxHp)

  const eAnim = e.mesh.userData.anim as AnimController | undefined
  const canFlinch = e.hp > 0 && e.aiState !== 'windup' && Math.random() > e.poise
  if (eAnim && canFlinch) {
    eAnim.play('hit', { force: true, loop: false, lock: 0.22 })
  }

  if (isMelee && e.hp > 0 && e.poise < 0.95) {
    const kx = e.x - host.playerGroup.position.x
    const kz = e.z - host.playerGroup.position.z
    const klen = Math.hypot(kx, kz) || 1
    const kbStrength = (isCrit ? 8.5 : 5.5) * (1 - e.poise)
    e.kbX += (kx / klen) * kbStrength
    e.kbZ += (kz / klen) * kbStrength
  }

  if (e.hp <= 0) {
    host.handleEnemyKill(e)
    return
  }

  checkBossPhaseTransitions(e, host.createBossControllerContext())

  const homeDist = Math.hypot(e.x - e.homeX, e.z - e.homeZ)
  const inSafe = getZoneAt(host.playerGroup.position.x, host.playerGroup.position.z).id === 0
  if (!inSafe) {
    if (e.aiState === 'patrol' || (e.aiState === 'return' && homeDist < e.leash * 0.85)) {
      e.aiState = 'chase'
    }
    host.alertNearbyAllies(e, 9.5)
  }
  if (e.role === 'boss') {
    host.state.bossActive = e
    host.emit()
  }
}

/** Seconds at normal speed, matching the clips in scripts/build-riftborn-knight.mjs. */
const KNIGHT_COMBO = [
  { anim: 'melee_combo1', clip: 0.5, hit: 0.17, lock: 0.32 },
  { anim: 'melee_combo2', clip: 0.5, hit: 0.17, lock: 0.32 },
  { anim: 'melee_combo3', clip: 0.62, hit: 0.25, lock: 0.44 },
] as const

export function meleeStrike(host: CombatHost, profile?: WeaponCombatProfile): void {
  const combat = profile || host.getWeaponCombatProfile()
  const w = host.state.equipment.weapon || host.state.equipped
  const slashColor =
    w?.rarity === 'mythic'
      ? 0xf59e0b
      : w?.rarity === 'epic'
        ? 0x38bdf8
        : w?.emissiveColor || w?.visualColor || 0xe2e8f0

  const step = host.comboStep
  const stepDmgMul = step === 2 ? 1.45 : step === 1 ? 1.08 : 0.95
  const stepReach = step === 2 ? combat.range * 1.25 : combat.range
  const stepArc = step === 1 ? combat.arcAngle * 1.15 : step === 2 ? combat.arcAngle * 1.2 : combat.arcAngle
  const wModel = host.getEquippedWeaponModel()
  const basePoise = wModel === 'axe' ? 24 : wModel === 'blade' && combat.attack !== 'melee_stab' ? 18 : 12
  const stepPoise = step === 2 ? basePoise * 2.5 : basePoise

  host.comboStep = ((step + 1) % 3) as 0 | 1 | 2
  host.state.comboStep = host.comboStep
  host.comboResetTimer = 1.1

  // The knight's sword combo: the clip is fitted into the attack interval and the blade,
  // slash trail and damage all land together at the contact frame.
  const swing = host.state.classId === 'knight' && combat.attack === 'melee' && wModel === 'blade' ? KNIGHT_COMBO[step] : null
  const speed = swing ? Math.max(1, swing.clip * getPlayerAps(host.state)) : 1
  if (swing) {
    host.setPlayerAnim(swing.anim, { force: true, loop: false, lock: swing.lock / speed, speed })
    host.audio.play('swing')
  } else {
    host.setPlayerAnim(combat.attack, { force: true, loop: false, lock: combat.attackLock })
    host.audio.play(step === 2 ? 'crit' : 'swing')
  }

  const land = () => {
    const slashStyle =
      step === 2
        ? 'finisher'
        : wModel === 'axe'
          ? 'axe'
          : combat.attack === 'melee_stab'
            ? 'dagger'
            : 'sword'
    host.vfxManager.spawnSlashArc(
      new THREE.Vector3(
        host.playerGroup.position.x,
        host.playerGroup.position.y + 1.15,
        host.playerGroup.position.z,
      ),
      {
        style: slashStyle,
        radius: stepReach,
        arcAngle: stepArc,
        yaw: host.playerGroup.rotation.y,
        flip: step === 1,
        // the knight's finisher is an overhead cleave, so its trail stands upright
        roll: swing && step === 2 ? -Math.PI / 2 : undefined,
        color: step === 2 ? 0xfbbf24 : slashColor,
      },
    )

    const targets = host.enemiesInMeleeArc(stepReach, combat.minDot, combat.maxTargets)
    if (step === 2 && targets.length > 0) {
      host.hitStopTimer = Math.max(host.hitStopTimer, 0.07)
      host.triggerCamShake(0.3)
    } else if (swing && targets.length > 0) {
      host.hitStopTimer = Math.max(host.hitStopTimer, 0.03)
    }
    for (const e of targets) {
      applyHitToEnemy(host, e, combat.dmgMul * stepDmgMul, true, false, stepPoise)
    }

    const nodeReach = combat.range + 1.35
    host.tryMeleeHitResourceNode(nodeReach, combat.minDot, 1, false)
  }

  if (!swing) {
    land()
    return
  }
  host.scheduleTimeout(() => {
    if (host.disposed || host.state.dying) return
    land()
  }, (swing.hit / speed) * 1000)
}

export function triggerRmbHeavy(host: CombatHost): void {
  if (!host.state.started || host.state.dying || host.activeModal) return
  if ((host.state.rmbHeavyCd ?? 0) > 0) return
  const curZone = getZoneAt(host.playerGroup.position.x, host.playerGroup.position.z)
  if (curZone.id === 0) return

  host.state.rmbHeavyCd = host.state.rmbHeavyMaxCd ?? 2.2
  host.combatIdleTimer = 0
  if (host.touchMode) host.updateTouchFacingAim()

  const px = host.playerGroup.position.x
  const pz = host.playerGroup.position.z
  const dx = host.aimPoint.x - px
  const dz = host.aimPoint.z - pz
  const len = Math.hypot(dx, dz) || 1
  const dirX = dx / len
  const dirZ = dz / len
  const yaw = Math.atan2(dirX, dirZ)
  host.playerGroup.rotation.y = yaw

  const wModel = host.getEquippedWeaponModel()
  const combat = host.getWeaponCombatProfile()
  const isDagger = combat.attack === 'melee_stab'
  const computed = computePlayerStats(host.state)

  if (wModel === 'bow') {
    host.setPlayerAnim('shoot_bow', { force: true, loop: false, lock: 0.34 })
    host.audio.play('shoot')
    const mesh = new THREE.Mesh(getSharedCylinderGeometry(0.09, 0.04, 1.8, 6), getSharedBasicMaterial(0xfbbf24))
    mesh.rotation.x = Math.PI / 2
    mesh.rotation.z = -yaw
    const sx = px + dirX * 1.0
    const sz = pz + dirZ * 1.0
    mesh.position.set(sx, getWalkableHeight(sx, sz) + 1.28, sz)
    host.scene.add(mesh)
    host.vfxManager.spawnProjectileTrail(mesh, 0xfbbf24)
    host.projectiles.push({
      mesh,
      vx: dirX * 42,
      vz: dirZ * 42,
      life: 0.85,
      ax: dirX,
      az: dirZ,
      owner: 'player',
      dmg: 1.95,
      radius: 0.55,
      color: 0xfbbf24,
      pierceLeft: 4,
      hitEnemyIds: new Set<string>(),
      poiseDmg: 36,
    })
  } else if (wModel === 'staff') {
    host.setPlayerAnim('shoot_magic', { force: true, loop: false, lock: 0.38 })
    host.audio.play('shoot')
    const orb = new THREE.Mesh(getSharedSphereGeometry(0.36, 10, 10), getSharedBasicMaterial(0xc084fc))
    const sx = px + dirX * 1.0
    const sz = pz + dirZ * 1.0
    orb.position.set(sx, getWalkableHeight(sx, sz) + 1.28, sz)
    host.scene.add(orb)
    host.vfxManager.spawnProjectileTrail(orb, 0xc084fc)
    host.projectiles.push({
      mesh: orb,
      vx: dirX * 28,
      vz: dirZ * 28,
      life: 0.85,
      ax: dirX,
      az: dirZ,
      owner: 'player',
      dmg: 1.85,
      radius: 0.62,
      color: 0xc084fc,
      splashRadius: 3.4,
      inflictStatus: 'burn',
      poiseDmg: 34,
    })
  } else if (wModel === 'axe') {
    host.setPlayerAnim('melee_axe', { force: true, loop: false, lock: 0.45 })
    host.audio.play('crit')
    host.triggerCamShake(0.26)
    const tx = px + dirX * 1.5
    const tz = pz + dirZ * 1.5
    host.vfxManager.spawnShockwave(new THREE.Vector3(tx, getWalkableHeight(tx, tz), tz), 3.8, 0xf97316, 0.42)
    host.vfxManager.spawnSlashArc(new THREE.Vector3(px, host.playerGroup.position.y + 1.2, pz), {
      style: 'finisher',
      radius: 3.6,
      yaw,
      color: 0xf97316,
    })
    for (const e of host.enemies) {
      if (e.dead) continue
      if (Math.hypot(e.x - tx, e.z - tz) <= 3.8 + e.r) {
        applyHitToEnemy(host, e, 2.1, true, false, 58)
      }
    }
  } else if (isDagger) {
    host.setPlayerAnim('melee_stab', { force: true, loop: false, lock: 0.28 })
    host.audio.play('swing')
    const tx = px + dirX * 1.4
    const tz = pz + dirZ * 1.4
    host.combatVfx.spawnXSlash(tx, tz, 0xc084fc, 2.5)
    for (const e of host.enemies) {
      if (e.dead) continue
      if (Math.hypot(e.x - tx, e.z - tz) <= 2.8 + e.r) {
        const bonusCrit = Math.random() < 0.25
        applyHitToEnemy(host, e, 0.85, true, bonusCrit, 18)
        if (!e.dead) {
          applyHitToEnemy(host, e, 0.85, true, bonusCrit, 18)
          if (!e.dead) applyStatusToEnemy(e, 'bleed', 4.0, { dps: computed.atk * 0.35 })
        }
      }
    }
  } else {
    host.setPlayerAnim('melee_blade', { force: true, loop: false, lock: 0.36 })
    host.audio.play('crit')
    host.startSkillMotion({
      dirX,
      dirZ,
      distance: 2.3,
      duration: 0.16,
      jumpHeight: 0.2,
      trailColor: 0x38bdf8,
      faceYaw: yaw,
      onArrive: (nx, nz) => {
        if (host.disposed || host.state.dying) return
        host.vfxManager.spawnSlashArc(new THREE.Vector3(nx, getWalkableHeight(nx, nz) + 1.15, nz), {
          style: 'finisher',
          radius: 3.3,
          yaw,
          color: 0x38bdf8,
        })
        const targets = host.enemiesInMeleeArc(3.4, 0.15, 4)
        for (const e of targets) {
          applyHitToEnemy(host, e, 1.85, true, false, 46)
        }
      },
    })
  }
  // RMB Heavy Strike deals 2 fixed mining hits + heavy spark burst to nearby resource nodes
  host.tryMeleeHitResourceNode(combat.range + 1.65, -0.1, 2, true)
  host.emit()
}

/** How far ahead of the knight the Heavenfall sword lands; the knight stays inside the field. */
const HEAVENFALL_REACH = 4.5
/** Gap left between the landing knight and the giant sword. */
const HEAVENFALL_STANDOFF = 2.7

const LION_CHARGE_MIN = 2.5
const LION_CHARGE_MAX = 6

function distanceToSegment(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax
  const dz = bz - az
  const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(x - ax - dx * t, z - az - dz * t)
}

const SUNWALL_SEC = 4
/** The dome cannot be set off in the first moments, so a double press does not waste it. */
const SUNWALL_ARM_SEC = 0.4
const SUNWALL_BURST_RADIUS = 4.8

const sunwallCapacity = (state: CombatHost['state']) => Math.round(state.maxHp * 0.3)

/**
 * Ends the Sunwall in a burst that grows with the damage it soaked. Set off by hand inside a
 * Heavenfall field, it also shatters the giant sword and hits the whole field.
 */
export function burstSunwall(host: CombatHost, byHand: boolean): void {
  const { state } = host
  const soaked = Math.min(1, Math.max(0, 1 - state.shieldHp / Math.max(1, sunwallCapacity(state))))
  state.shieldHp = 0
  state.shieldTime = 0
  if (host.disposed || state.dying) return

  const { x, z } = host.playerGroup.position
  const rank = getSkillRankInfo(state.level)
  const bonus = 1 + (computePlayerStats(state).skillDmgPct ?? 0)
  const field = byHand
    ? host.activeSkillZones.findIndex((f) => f.kind === 'holy' && Math.hypot(f.x - x, f.z - z) <= f.radius)
    : -1
  const sword = field >= 0 ? host.activeSkillZones.splice(field, 1)[0] : null

  host.vfxManager.spawnSunwallBurst(new THREE.Vector3(x, getWalkableHeight(x, z), z), SUNWALL_BURST_RADIUS, soaked)
  if (sword) {
    host.vfxManager.breakHeavenfall(new THREE.Vector3(sword.x, getWalkableHeight(sword.x, sword.z), sword.z), sword.radius)
  }
  host.audio.play('boss')
  host.triggerCamShake(sword ? 0.7 : 0.35)
  host.hitStopTimer = Math.max(host.hitStopTimer, sword ? 0.08 : 0.04)

  for (const e of host.enemies) {
    if (e.dead) continue
    const byDome = Math.hypot(e.x - x, e.z - z) <= SUNWALL_BURST_RADIUS + e.r
    const bySword = sword !== null && Math.hypot(e.x - sword.x, e.z - sword.z) <= sword.radius + e.r
    if (!byDome && !bySword) continue
    const mul = (byDome ? 0.8 + 1.0 * soaked : 0) + (bySword ? 1.2 : 0)
    applyHitToEnemy(host, e, mul * rank.dmgMult * bonus, true, false, 40 * rank.poiseMult)
    if (!e.dead) applyStatusToEnemy(e, bySword ? 'stun' : 'slow', bySword ? 0.8 : 2)
  }
  host.emit()
}

export function castSkill(host: CombatHost, slot: 0 | 1 | 2): void {
  if (!host.state.started || host.state.dying || host.activeModal) return
  const curZone = getZoneAt(host.playerGroup.position.x, host.playerGroup.position.z)
  if (curZone.id === 0 && !host.devCheats.skillsInTown) {
    host.pushFeed('🛡️ อยู่ในเมืองปลอดภัย — ออกนอกเมืองเพื่อใช้สกิล', 'text-slate-300')
    return
  }
  const kit = CLASS_KITS[host.state.classId]
  const spec = kit.skills[slot]
  if (!spec) return
  const reqLv = getSkillUnlockLevel(slot)
  if (host.state.level < reqLv) {
    host.pushFeed(`🔒 สกิล ${spec.key} (${spec.name}) ปลดล็อกที่ Lv.${reqLv}`, 'text-amber-300')
    return
  }
  if (host.state.classId === 'knight' && slot === 1 && host.state.shieldTime > 0) {
    if (host.state.shieldTime <= SUNWALL_SEC - SUNWALL_ARM_SEC) {
      host.setPlayerAnim('skill_sunburst', { force: true, loop: false, lock: 0.36 })
      host.scheduleTimeout(() => {
        if (host.state.shieldTime > 0) burstSunwall(host, true)
      }, 150)
    }
    return
  }
  if (!host.devCheats.noCooldown && host.state.skillCds[slot] > 0) return

  const computed = computePlayerStats(host.state)
  const rankInfo = getSkillRankInfo(host.state.level)
  if (!hasClassWeaponMastery(host.state.classId, host.state.equipment.weapon)) {
    host.pushFeed(`⚠️ ต้องสวมอาวุธตรงสาย ${host.state.classId.toUpperCase()} เพื่อปลดล็อกสกิล ${spec.key}`, 'text-amber-300')
    return
  }
  if (!host.devCheats.noCooldown && host.state.resource < spec.cost) {
    host.pushFeed(`⚡ ${kit.resourceLabel} ไม่พอ (ต้องการ ${spec.cost})`, 'text-sky-300')
    return
  }

  if (!host.devCheats.noCooldown) {
    host.state.resource = Math.max(0, host.state.resource - spec.cost)
    const cd = Math.max(1.2, spec.cooldown * rankInfo.cdMult * (1 - computed.cdr))
    host.state.skillCds[slot] = cd
    host.state.skillMaxCds[slot] = cd
  } else {
    host.state.skillCds[slot] = 0
  }

  if (host.touchMode) {
    host.updateTouchFacingAim()
  }

  const px = host.playerGroup.position.x
  const pz = host.playerGroup.position.z
  const dx = host.aimPoint.x - px
  const dz = host.aimPoint.z - pz
  const len = Math.hypot(dx, dz) || 1
  const dirX = dx / len
  const dirZ = dz / len

  let forceCrit = false
  if (host.state.classId === 'mage' && host.state.level >= 5) {
    host.state.mageCastCount += 1
    if (host.state.mageCastCount >= 3) {
      forceCrit = true
      host.state.mageCastCount = 0
      host.pushFeed('✨ Arcane Surge! สกิลนี้ติดคริติคอล 100%', 'text-purple-300 font-bold')
    }
  }

  host.audio.play(slot === 2 ? 'boss' : 'crit')
  host.spawnFloatingText(px, 2.7, pz, `${spec.name}!`, 'text-amber-200 font-bold')

  const hitWhere = (
    inside: (e: EnemyEntity) => boolean,
    mul: number,
    statuses?: Array<{ kind: 'burn' | 'bleed' | 'freeze' | 'slow' | 'stun' | 'armor_break'; dur: number; dps?: number }>,
    poiseDmg = 28,
    overrideCrit?: boolean,
  ) => {
    for (const e of host.enemies) {
      if (e.dead) continue
      if (inside(e)) {
        applyHitToEnemy(
          host,
          e,
          mul * rankInfo.dmgMult * (1 + (computed.skillDmgPct ?? 0)),
          true,
          overrideCrit ?? forceCrit,
          poiseDmg * rankInfo.poiseMult,
        )
        if (statuses && !e.dead) {
          for (const st of statuses) {
            applyStatusToEnemy(e, st.kind, st.dur, { dps: st.dps })
            host.vfxManager.spawnStatusTick(
              new THREE.Vector3(e.x, getWalkableHeight(e.x, e.z), e.z),
              st.kind,
            )
          }
        }
      }
    }
  }

  const hitInRadius = (
    cx: number,
    cz: number,
    radius: number,
    ...hit: Parameters<typeof hitWhere> extends [unknown, ...infer Rest] ? Rest : never
  ) => hitWhere((e) => Math.hypot(e.x - cx, e.z - cz) <= radius + e.r, ...hit)

  const cls = host.state.classId
  const aimYaw = Math.atan2(dirX, dirZ)
  host.playerGroup.rotation.y = aimYaw
  if (cls === 'knight') {
    if (slot === 0) {
      // Lion Charge: ram through everything on the way, then roar at the end
      const distance = Math.min(LION_CHARGE_MAX, Math.max(LION_CHARGE_MIN, len - 0.8))
      const duration = 0.3
      host.setPlayerAnim('skill_charge', { force: true, loop: false, lock: 0.5 })
      host.startSkillMotion({
        dirX,
        dirZ,
        distance,
        duration,
        jumpHeight: 0,
        trailColor: 0xfbbf24,
        faceYaw: aimYaw,
        onArrive: (nx, nz) => {
          if (host.disposed || host.state.dying) return
          host.triggerCamShake(0.35)
          host.hitStopTimer = Math.max(host.hitStopTimer, 0.05)
          host.audio.play('boss')
          host.vfxManager.spawnLionRoar(new THREE.Vector3(nx, getWalkableHeight(nx, nz), nz), aimYaw, 4.6)
          hitWhere(
            (e) =>
              Math.hypot(e.x - nx, e.z - nz) <= 4.2 + e.r ||
              distanceToSegment(e.x, e.z, px, pz, nx, nz) <= 1.5 + e.r,
            1.75,
            [
              { kind: 'stun', dur: 1.2 },
              { kind: 'armor_break', dur: 5 },
            ],
            52,
          )
        },
      })
      host.vfxManager.spawnLionCharge(host.playerGroup, aimYaw, distance, rankInfo.rank)
    } else if (slot === 1) {
      host.setPlayerAnim('skill_bulwark', { force: true, loop: false, lock: 0.45 })
      host.state.shieldHp = sunwallCapacity(host.state)
      host.state.shieldTime = SUNWALL_SEC
      host.vfxManager.spawnSunwall(new THREE.Vector3(px, getWalkableHeight(px, pz), pz), host.state.shieldHp)
    } else {
      // Heavenfall: leap with the sword in both hands; the slam lands as the giant sword strikes ahead
      const radius = 6.5
      const reach = Math.min(HEAVENFALL_REACH, len)
      const sx = px + dirX * reach
      const sz = pz + dirZ * reach
      host.setPlayerAnim('skill_skyfall', { force: true, loop: false, lock: 0.95 })
      host.startSkillMotion({
        dirX,
        dirZ,
        distance: Math.max(0, reach - HEAVENFALL_STANDOFF),
        duration: 0.6,
        jumpHeight: 2.4,
        trailColor: 0xfbbf24,
        faceYaw: aimYaw,
      })
      host.vfxManager.spawnHeavenfall(new THREE.Vector3(sx, getWalkableHeight(sx, sz), sz), aimYaw, {
        radius,
        hold: 6.0,
        rank: rankInfo.rank,
        onImpact: () => {
          if (host.disposed || host.state.dying) return
          host.triggerCamShake(0.8)
          host.hitStopTimer = Math.max(host.hitStopTimer, 0.09)
          const p = host.playerGroup.position
          host.vfxManager.spawnSlashArc(new THREE.Vector3(p.x, p.y + 1.15, p.z), {
            style: 'finisher',
            radius: 3.6,
            yaw: aimYaw,
            roll: -Math.PI / 2,
            color: 0xfbbf24,
          })
          host.audio.play('boss')
          hitInRadius(sx, sz, radius, 1.8, [{ kind: 'stun', dur: 1.0 }], 48)
          host.activeSkillZones.push({
            kind: 'holy',
            x: sx,
            z: sz,
            radius,
            remaining: 6.0,
            tickAcc: 0,
            interval: 1.0,
            forceCrit,
            rankMul: rankInfo.dmgMult,
            poiseMul: rankInfo.poiseMult,
          })
        },
      })
    }
  } else if (cls === 'barbarian') {
    if (slot === 0) {
      host.setPlayerAnim('spin', { force: true, loop: false, lock: 0.42 })
      host.startSkillMotion({
        dirX,
        dirZ,
        distance: 1.1,
        duration: 0.36,
        spinTurns: 1.5,
        trailColor: 0xf97316,
        faceYaw: aimYaw,
      })
      host.vfxManager.spawnWhirlwindBurst(new THREE.Vector3(px, getWalkableHeight(px, pz), pz), 5.2)
      hitInRadius(px, pz, 5.2, 1.85, undefined, 34)
    } else if (slot === 1) {
      host.setPlayerAnim('cast_raise', { force: true, loop: false, lock: 0.44 })
      host.state.warCryTime = 6.0
      host.vfxManager.spawnWarCry(new THREE.Vector3(px, getWalkableHeight(px, pz), pz), 6.4)
      hitInRadius(px, pz, 6.0, 0.85, [{ kind: 'bleed', dur: 4, dps: computed.atk * 0.35 }], 26)
    } else {
      host.setPlayerAnim('jump_leap', { force: true, loop: false, lock: 0.46 })
      host.startSkillMotion({
        dirX,
        dirZ,
        distance: 4.8,
        duration: 0.34,
        jumpHeight: 2.6,
        trailColor: 0xf97316,
        faceYaw: aimYaw,
        onArrive: (nx, nz) => {
          if (host.disposed || host.state.dying) return
          host.setPlayerAnim('melee_axe', { force: true, loop: false, lock: 0.28 })
          host.triggerCamShake(0.45)
          host.audio.play('boss')
          host.vfxManager.spawnEarthshatter(new THREE.Vector3(nx, getWalkableHeight(nx, nz), nz), 6.0)
          for (const e of host.enemies) {
            if (e.dead) continue
            if (Math.hypot(e.x - nx, e.z - nz) <= 6.0 + e.r) {
              const massivePoise = e.role === 'boss' ? e.maxPoise * 0.6 : e.maxPoise * 1.1
              applyHitToEnemy(host, e, 3.2 * rankInfo.dmgMult, true, forceCrit, massivePoise)
              if (!e.dead) applyStatusToEnemy(e, 'stun', 1.4)
            }
          }
        },
      })
    }
  } else if (cls === 'mage') {
    if (slot === 0) {
      host.setPlayerAnim('cast_shoot', { force: true, loop: false, lock: 0.34 })
      const orb = new THREE.Mesh(getSharedSphereGeometry(0.38, 10, 10), getSharedBasicMaterial(0xfef08a))
      const sx = px + dirX * 1.1
      const sz = pz + dirZ * 1.1
      const sy = getWalkableHeight(sx, sz) + 1.3
      orb.position.set(sx, sy, sz)
      host.scene.add(orb)
      host.vfxManager.spawnFireballCast(new THREE.Vector3(sx, sy, sz), aimYaw)
      host.vfxManager.spawnFireballTrail(orb)
      host.projectiles.push({
        mesh: orb,
        vx: dirX * 28,
        vz: dirZ * 28,
        life: 0.9,
        ax: dirX,
        az: dirZ,
        owner: 'player',
        dmg: 2.1 * rankInfo.dmgMult,
        radius: 0.65,
        color: 0xf97316,
        splashRadius: 3.6,
        inflictStatus: 'burn',
        poiseDmg: 32 * rankInfo.poiseMult,
      })
    } else if (slot === 1) {
      host.setPlayerAnim('dodge_back', { force: true, loop: false, lock: 0.3 })
      const fromPos = new THREE.Vector3(px, getWalkableHeight(px, pz) + 1.0, pz)
      host.vfxManager.spawnFrostNova(new THREE.Vector3(px, getWalkableHeight(px, pz), pz), 5.5)
      hitInRadius(px, pz, 5.5, 1.25, [{ kind: 'freeze', dur: 2.0 }], 30)
      host.startSkillMotion({
        dirX: -dirX,
        dirZ: -dirZ,
        distance: 4.5,
        duration: 0.2,
        jumpHeight: 0.55,
        trailColor: 0x38bdf8,
        faceYaw: aimYaw,
        onArrive: (nx, nz) => {
          if (host.disposed || host.state.dying) return
          host.vfxManager.spawnArcaneBlink(fromPos, new THREE.Vector3(nx, getWalkableHeight(nx, nz) + 1.0, nz))
        },
      })
    } else {
      host.setPlayerAnim('cast_raise', { force: true, loop: false, lock: 0.52 })
      const tx = px + dirX * Math.min(15, len)
      const tz = pz + dirZ * Math.min(15, len)
      for (let m = 0; m < 6; m++) {
        const ang = (m / 6) * Math.PI * 2 + Math.random() * 0.6
        const rad = m === 0 ? 0 : 1.5 + Math.random() * 4.2
        const mx = tx + Math.cos(ang) * rad
        const mz = tz + Math.sin(ang) * rad
        host.scheduleTimeout(() => {
          if (host.disposed || host.state.dying) return
          host.vfxManager.spawnMeteorStrike(
            new THREE.Vector3(mx, getWalkableHeight(mx, mz), mz),
            4.2,
            0.46,
            () => {
              if (host.disposed || host.state.dying) return
              host.triggerCamShake(0.28)
              host.audio.play('boss')
              hitInRadius(mx, mz, 4.2, 0.95, [{ kind: 'burn', dur: 4, dps: computed.atk * 0.45 }], 24)
            },
          )
        }, m * 700)
      }
    }
  } else if (cls === 'ranger') {
    if (slot === 0) {
      host.setPlayerAnim('shoot_bow', { force: true, loop: false, lock: 0.34 })
      const w = host.state.equipment.weapon || host.state.equipped
      const count = 5 + Math.max(0, (w.multishot || 1) - 1)
      const baseAng = aimYaw
      host.vfxManager.spawnVolleyMuzzle(
        new THREE.Vector3(px + dirX * 0.8, getWalkableHeight(px, pz) + 1.25, pz + dirZ * 0.8),
        baseAng,
      )
      for (let i = 0; i < count; i++) {
        const ang = baseAng + (i - (count - 1) / 2) * 0.14
        const mesh = new THREE.Mesh(getSharedCylinderGeometry(0.08, 0.03, 1.45, 5), getSharedBasicMaterial(0x4ade80))
        mesh.rotation.x = Math.PI / 2
        mesh.rotation.z = -ang
        const sx = px + Math.sin(ang)
        const sz = pz + Math.cos(ang)
        mesh.position.set(sx, getWalkableHeight(sx, sz) + 1.28, sz)
        host.scene.add(mesh)
        host.vfxManager.spawnProjectileTrail(mesh, 0x4ade80, 'traceArrow')
        host.projectiles.push({
          mesh,
          vx: Math.sin(ang) * 38,
          vz: Math.cos(ang) * 38,
          life: 0.75,
          ax: Math.sin(ang),
          az: Math.cos(ang),
          owner: 'player',
          dmg: 1.25 * rankInfo.dmgMult,
          radius: 0.55,
          color: 0x4ade80,
          pierceLeft: 6,
          hitEnemyIds: new Set<string>(),
          poiseDmg: 16 * rankInfo.poiseMult,
        })
      }
    } else if (slot === 1) {
      host.setPlayerAnim('jump_leap', { force: true, loop: false, lock: 0.36 })
      const dropPos = new THREE.Vector3(px, getWalkableHeight(px, pz), pz)
      host.vfxManager.spawnCaltropBurst(dropPos)
      hitInRadius(px, pz, 4.8, 0.9, [{ kind: 'slow', dur: 3.5 }], 22)
      host.startSkillMotion({
        dirX: -dirX,
        dirZ: -dirZ,
        distance: 5.0,
        duration: 0.32,
        jumpHeight: 1.8,
        backflip: true,
        trailColor: 0x4ade80,
        faceYaw: aimYaw,
        onArrive: (nx, nz) => {
          if (host.disposed || host.state.dying) return
          host.vfxManager.spawnDashBurst(
            new THREE.Vector3(nx, getWalkableHeight(nx, nz) + 0.5, nz),
            new THREE.Vector3(-dirX, 0, -dirZ),
            false,
          )
        },
      })
    } else {
      host.setPlayerAnim('shoot_bow', { force: true, loop: false, lock: 0.44 })
      const tx = px + dirX * Math.min(16, len)
      const tz = pz + dirZ * Math.min(16, len)
      host.vfxManager.spawnArrowRainZone(new THREE.Vector3(tx, getWalkableHeight(tx, tz), tz), 6.5, 4.0)
      host.activeSkillZones.push({
        kind: 'arrow_rain',
        x: tx,
        z: tz,
        radius: 6.5,
        remaining: 4.0,
        tickAcc: 0.5,
        interval: 0.5,
        forceCrit: true,
        rankMul: rankInfo.dmgMult,
        poiseMul: rankInfo.poiseMult,
      })
    }
  } else if (cls === 'rogue') {
    if (slot === 0) {
      host.state.comboPoints = Math.min(5, host.state.comboPoints + 2)
      host.startSkillMotion({
        dirX,
        dirZ,
        distance: 1.6,
        duration: 0.24,
        trailColor: 0xec4899,
        faceYaw: aimYaw,
      })
      for (let s = 0; s < 3; s++) {
        host.scheduleTimeout(() => {
          if (host.disposed || host.state.dying) return
          host.setPlayerAnim('melee_stab', { force: true, loop: false, lock: 0.16, speed: 1.45 })
          const cx = host.playerGroup.position.x + dirX * 1.6
          const cz = host.playerGroup.position.z + dirZ * 1.6
          host.vfxManager.spawnShadowStrike(
            new THREE.Vector3(cx, getWalkableHeight(cx, cz) + 1.15, cz),
            aimYaw,
            s,
          )
          host.audio.play('swing')
          hitInRadius(cx, cz, 3.6, 0.68, s === 2 ? [{ kind: 'bleed', dur: 4, dps: computed.atk * 0.4 }] : undefined, 16)
        }, s * 120)
      }
    } else if (slot === 1) {
      host.setPlayerAnim('dash', { force: true, loop: false, lock: 0.28 })
      host.state.stealthTime = 2.5
      host.perfectDodgeBuff = Math.max(host.perfectDodgeBuff, 2.5)
      host.vfxManager.spawnSmokeVeil(new THREE.Vector3(px, getWalkableHeight(px, pz), pz), 3.2)
    } else {
      host.skillInvulnTimer = Math.max(host.skillInvulnTimer, 1.1)
      host.state.invuln = Math.max(host.state.invuln, 1.1)
      const bonus = 1 + host.state.comboPoints * 0.25
      host.state.comboPoints = 0
      const anchorX = px
      const anchorZ = pz
      for (let s = 0; s < 7; s++) {
        host.scheduleTimeout(() => {
          if (host.disposed || host.state.dying) return
          host.setPlayerAnim('melee_stab', { force: true, loop: false, lock: 0.16, speed: 1.6 })
          const ang = (s / 7) * Math.PI * 2
          const curX = host.playerGroup.position.x
          const curZ = host.playerGroup.position.z
          const targetX = s === 6 ? anchorX : anchorX + Math.cos(ang) * 2.4
          const targetZ = s === 6 ? anchorZ : anchorZ + Math.sin(ang) * 2.4
          const ddx = targetX - curX
          const ddz = targetZ - curZ
          const dLen = Math.hypot(ddx, ddz) || 1
          const from = new THREE.Vector3(curX, getWalkableHeight(curX, curZ) + 1, curZ)
          const to = new THREE.Vector3(targetX, getWalkableHeight(targetX, targetZ) + 1, targetZ)
          host.vfxManager.spawnShadowBlink(from, to)
          host.startSkillMotion({
            dirX: ddx / dLen,
            dirZ: ddz / dLen,
            distance: Math.min(3.8, dLen),
            duration: 0.11,
            trailColor: 0xf43f5e,
            faceYaw: Math.atan2(ddx, ddz),
          })
          host.audio.play('swing')
          hitInRadius(anchorX, anchorZ, 6.2, 0.45 * bonus, s === 6 ? [{ kind: 'bleed', dur: 4, dps: computed.atk * 0.45 }] : undefined, 14)
        }, s * 145)
      }
    }
  }
  host.emit()
}

export function damagePlayer(
  host: CombatHost,
  amount: number,
  knockback?: { fromX: number; fromZ: number; force: number },
): void {
  if (host.devCheats.godMode || host.devCheats.ghostMode || host.state.invuln > 0 || host.state.dying) return
  if (host.state.recallChannelTime > 0) {
    host.cancelRecallChannel('⚠️ การวาร์ปกลับบ้านถูกขัดจังหวะจากการโจมตี!')
  }
  host.combatIdleTimer = 0
  const def = getPlayerDef(host.state)
  let rawAmt = amount
  if (host.state.classId === 'knight' && host.state.equipment.offhand?.offhandModel === 'shield') {
    rawAmt *= 0.85
  }
  let finalDmg = calcDefenseMitigation(rawAmt, def, 0)

  if (host.state.shieldHp > 0 && host.state.shieldTime > 0) {
    const absorbed = Math.min(host.state.shieldHp, finalDmg)
    host.state.shieldHp -= absorbed
    finalDmg -= absorbed
    // spent: the engine tick bursts it, outside whatever enemy loop dealt this hit
    if (host.state.shieldHp <= 0) host.state.shieldTime = 1e-6
  }

  if (host.state.classId === 'barbarian') {
    host.state.resource = Math.min(host.state.maxResource, host.state.resource + 10)
  }

  if (finalDmg > 0 && Math.random() < 0.25) {
    const body = host.state.equipment.body
    if (body && body.durability !== undefined && body.durability > 0) {
      body.durability = Math.max(0, body.durability - 1)
    }
  }

  host.state.hp = Math.max(0, host.state.hp - finalDmg)
  host.hurtInvulnTimer = 0.28
  host.state.invuln = Math.max(host.state.invuln, 0.28)
  if (host.state.classId === 'knight' && host.state.level >= 5 && host.state.equipment.offhand?.offhandModel === 'shield') {
    for (const e of host.enemies) {
      if (e.dead) continue
      if (Math.hypot(e.x - host.playerGroup.position.x, e.z - host.playerGroup.position.z) <= e.range + 1.5) {
        applyPoiseDamage(host, e, 26)
        break
      }
    }
  }
  if (finalDmg > 0 && host.hasSet4pc('ironcrag_sentinel')) {
    const refl = Math.max(4, Math.round(finalDmg * 0.2))
    for (const e of host.enemies) {
      if (e.dead) continue
      if (Math.hypot(e.x - host.playerGroup.position.x, e.z - host.playerGroup.position.z) <= e.range + 2.0) {
        e.hp -= refl
        host.spawnFloatingText(e.x, 2.0, e.z, `-${refl}`, 'text-amber-300 text-xs font-bold')
        if (e.hp <= 0) host.handleEnemyKill(e)
        break
      }
    }
  }
  host.audio.play('hurt')
  host.triggerCamShake(finalDmg >= 18 ? 0.38 : 0.18)
  host.setPlayerAnim('hit', { force: true, loop: false, lock: 0.25 })

  if (knockback && knockback.force > 0 && host.state.shieldTime <= 0) {
    const kbResist = computePlayerStats(host.state).kbResistPct ?? 0
    const effForce = knockback.force * Math.max(0.1, 1 - kbResist)
    const kx = host.playerGroup.position.x - knockback.fromX
    const kz = host.playerGroup.position.z - knockback.fromZ
    const klen = Math.hypot(kx, kz) || 1
    host.playerKbX += (kx / klen) * effForce
    host.playerKbZ += (kz / klen) * effForce
  }

  const vig = host.hurtVignette
  if (vig) {
    vig.style.opacity = '1'
    host.scheduleTimeout(() => {
      if (host.hurtVignette) host.hurtVignette.style.opacity = '0'
    }, 160)
  }
  host.spawnFloatingText(
    host.playerGroup.position.x,
    2.3,
    host.playerGroup.position.z,
    finalDmg > 0 ? `-${finalDmg}` : '🛡️ BLOCK',
    finalDmg > 0 ? 'text-rose-400' : 'text-sky-300',
  )

  if (host.state.hp <= 0) {
    host.state.dying = true
    if (host.state.activeRift) {
      const lostLoot = host.state.activeRift.pushedDeeper
      host.clearRiftArenaVisuals()
      host.state.activeRift = null
      host.pushFeed(
        lostLoot
          ? 'พ่ายแพ้ขณะ Push Deeper! สูญเสียของรางวัลที่ยังไม่ได้ Extract ใน Rift ทั้งหมด'
          : 'พ่ายแพ้ใน Abyssal Rift — กลับสู่ Sunhaven Citadel',
        'text-rose-400 font-bold',
      )
    }
    const curZone = getZoneAt(host.playerGroup.position.x, host.playerGroup.position.z)
    const xpLost = Math.floor(host.state.xp * 0.05)
    host.state.xp = Math.max(0, host.state.xp - xpLost)
    host.killStreak = 0
    host.killStreakTimer = 0
    host.state.foodBuffTime = 0
    host.state.foodBuffType = null
    for (const it of Object.values(host.state.equipment)) {
      if (it && it.slot) {
        it.durability = Math.max(0, (it.durability ?? 100) - 10)
      }
    }

    // Strip unextracted Zone 8 items on death regardless of current zone (closes walk-out loophole)
    const before = host.state.gridItems.length
    host.state.gridItems = host.state.gridItems.filter((it) => !it.unextractedZone5)
    const droppedZ5 = before - host.state.gridItems.length

    host.setPlayerAnim('death', { force: true, loop: false, lock: 1.35 })
    host.pushFeed(
      droppedZ5 > 0 || curZone.id === 8
        ? `💀 พ่ายแพ้! เสียไอเทม Zone 8 ที่ยังไม่ Extract ${droppedZ5} ชิ้น (อุปกรณ์สวมใส่/NFT ปลอดภัย 100%)`
        : `💀 พ่ายแพ้! เสีย ${xpLost} XP (-5%), Durability -10% และบัฟอาหาร (อุปกรณ์สวมใส่ไม่หาย)`,
      'text-rose-300 font-bold',
    )
    host.persistWalletProfile()
    host.scheduleTimeout(() => {
      host.state.hp = host.state.maxHp
      host.state.dying = false
      host.state.invuln = 1.5
      host.playerKbX = 0
      host.playerKbZ = 0
      host.playerGroup.position.set(HUB_SPAWN.x, 0, HUB_SPAWN.z)
      host.playerGroup.rotation.y = Math.PI
      host.snapCamFollow()
      host.setPlayerAnim(host.getWeaponCombatProfile().idle, { force: true })
      host.emit()
    }, 1300)
  }
  host.emit()
}
