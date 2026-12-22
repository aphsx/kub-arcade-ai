import * as THREE from 'three'
import { enemyHpFill, enemyPoiseFill } from '@/game/engine/enemyBars'
import { SWING_PEAK, type MeleeKind } from '@/game/audio/recipes/weapons'
import { monsterSound, SKILL_CAST, WEAPON_HIT } from '@/game/audio/cues'
import { checkBossPhaseTransitions, type BossControllerContext } from '@/game/ai/BossController'
import {
  calcDamageToEnemy,
  calcDefenseMitigation,
  hasClassWeaponMastery,
} from '@/game/combat/DamageFormula'
import { CLASS_KITS, getSkillRankInfo, getSkillUnlockLevel } from '@/game/combat/SkillSystem'
import { applyStatusToEnemy, getEnemyEffectiveDef } from '@/game/combat/StatusSystem'
import { ITEM_TEMPLATES } from '@/game/data/catalog'
import { getZoneAt, HUB_SPAWN, isSafeZoneAt } from '@/game/data/zones'
import type { WeaponCombatProfile } from '@/game/combat/weaponProfiles'
import type { WeaponStance } from '@/game/combat/weaponStances'
import { gainRage, hurtRage, isBerserk, swingRage } from '@/game/combat/rage'
import { SKILL_TUNING } from '@/game/combat/skillTuning'
import type { ClassSkills } from '@/game/engine/ClassSkills'
import type { CombatVfxManager } from '@/game/rendering/combatVfx'
import type { VfxManager } from '@/game/rendering/vfx/VfxManager'
import type { AudioSynth } from '@/game/systems/audio'
import { computePlayerStats, getPlayerAps, getPlayerAtk, getPlayerCrit, getPlayerCritDmg, getPlayerDef } from '@/game/systems/stats'
import type {
  AnimController,
  DevCheatFlags,
  EnemyEntity,
  GameState,
  ModalId,
  ProjectileEntity,
  ResourceNode,
  WeaponModelKey,
} from '@/game/types'
import { getWalkableHeight } from '@/game/world/Heightmap'

export interface CombatHost {
  state: GameState
  devCheats: DevCheatFlags
  activeModal: ModalId
  disposed: boolean
  touchMode: boolean
  /** Class skills, summons and decoys */
  skills: ClassSkills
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
    kind: 'holy'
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
  /** The three blows of the held weapon, or nothing for heroes without weapon clips */
  getWeaponCombo: () => WeaponStance['combo']
  /** Hides the hero's body while something else plays its part (Thousand Cuts) */
  setPlayerHidden: (hidden: boolean) => void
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
  emitHud: () => void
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
  const pBar = enemyPoiseFill(e.mesh)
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
    host.audio.play('poise_break', { x: e.x, z: e.z })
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
  /** A repeating tick (lava, breath, summon bite): no camera shake or hit stop */
  quiet = false,
): void {
  host.combatIdleTimer = 0
  host.skills.noteHit(e)
  const computed = computePlayerStats(host.state)
  const critChance = getPlayerCrit(host.state) + (host.perfectDodgeBuff > 0 ? 0.22 : 0)
  const isStealthCrit = host.state.stealthTime > 0
  const isCrit = forceCrit || isStealthCrit || Math.random() < Math.min(0.95, critChance)
  if (isStealthCrit) host.state.stealthTime = 0

  let critDmg = getPlayerCritDmg(host.state)
  if (host.state.classId === 'rogue' && host.state.level >= 5 && (host.perfectDodgeBuff > 0 || isStealthCrit)) {
    critDmg += SKILL_TUNING.assassin.ambush.critDmg
  }

  let bonusDmgMult = 1
  if (e.role === 'boss') bonusDmgMult += computed.bossDmg
  else bonusDmgMult += computed.normalMobDmg ?? 0
  if (e.poiseBrokenTimer > 0) bonusDmgMult *= 1.35
  if (host.state.classId === 'ranger' && host.state.level >= 5) {
    const dist = Math.hypot(e.x - host.playerGroup.position.x, e.z - host.playerGroup.position.z)
    if (dist >= SKILL_TUNING.ranger.deadeye.range) bonusDmgMult += SKILL_TUNING.ranger.deadeye.bonus
  }

  bonusDmgMult += host.skills.bonusAgainst(e)
  const backstab = host.skills.isBackstab(e)
  if (backstab) bonusDmgMult += SKILL_TUNING.assassin.ambush.backMul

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

  const critColor = host.state.classId === 'rogue' ? 0xec1f7a : host.state.classId === 'mage' ? 0x4f7bff : 0xfbbf24
  // the cuts of Thousand Cuts come too fast to flash each one: the foe would just stay white
  if (!host.skills.vanished) host.flashEnemyMesh(e)
  if (isCrit && !quiet) {
    host.triggerCamShake(0.14)
    host.hitStopTimer = Math.max(host.hitStopTimer, 0.032)
    host.combatVfx.spawnShockwave(e.x, e.z, critColor, Math.max(1.8, e.r * 1.4), 0.26)
  }
  host.vfxManager.spawnHitImpact(
    new THREE.Vector3(e.x, getWalkableHeight(e.x, e.z) + 1.25, e.z),
    { crit: isCrit, heavy: mul >= 1.35, color: isCrit ? critColor : 0xef4444 },
  )
  host.spawnFloatingText(
    e.x,
    e.type === 'wyvern' ? 4.2 : 2.3,
    e.z,
    isCrit ? `💥 ${dmg}!` : `${dmg}`,
    backstab ? 'text-pink-300 text-sm font-bold' : isCrit ? 'text-amber-300 text-sm font-bold' : 'text-white',
  )
  playHit(host, e, isCrit, quiet)

  const bar = enemyHpFill(e.mesh)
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
  const inSafe = isSafeZoneAt(host.playerGroup.position.x, host.playerGroup.position.z)
  if (!inSafe) {
    if (e.aiState === 'patrol' || (e.aiState === 'return' && homeDist < e.leash * 0.85)) {
      e.aiState = 'chase'
    }
    host.alertNearbyAllies(e, 9.5)
  }
  if (e.role === 'boss') {
    if (host.state.bossActive !== e) {
      host.state.bossActive = e
      host.emit()
    } else {
      // Same boss: only its HP/poise bar moved, which the HUD fast patch carries (bossInfo)
      host.emitHud()
    }
  }
}

/** The weapon's own voice where it lands; the creature answers now and then. */
function playHit(host: CombatHost, e: EnemyEntity, isCrit: boolean, quiet: boolean): void {
  const at = { x: e.x, z: e.z }
  if (quiet) {
    host.audio.play('hit_tick', at)
    return
  }
  const kind = host.state.classId === 'summoner' ? 'spirit' : WEAPON_HIT[host.getWeaponCombatProfile().kind]
  host.audio.play(`hit_${kind}`, at)
  if (isCrit) host.audio.play('hit_crit', at)
  if (e.hp > 0 && Math.random() < 0.4) {
    const cry = monsterSound(e.type, 'hurt')
    host.audio.play(cry.id, { ...at, rate: cry.rate })
  }
}

/** Berserker only: feeds the rage meter and announces Berserk when it fills. */
export function addRage(host: CombatHost, amount: number): void {
  if (!gainRage(host.state, amount)) return
  const p = host.playerGroup.position
  host.vfxManager.igniteBerserk(new THREE.Vector3(p.x, getWalkableHeight(p.x, p.z), p.z))
  host.spawnFloatingText(p.x, 2.9, p.z, 'BERSERK!', 'text-red-300 font-bold')
  host.audio.play('voice_barbarian_big')
  host.triggerCamShake(0.3)
  host.emit()
}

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
  // Berserker's Blood Howl: every swing throws a fire wave
  const howl = host.state.classId === 'barbarian' && host.state.warCryTime > 0
  const stepReach = step === 2 ? combat.range * 1.25 : combat.range
  const stepArc = step === 1 ? combat.arcAngle * 1.15 : step === 2 ? combat.arcAngle * 1.2 : combat.arcAngle
  const wModel = host.getEquippedWeaponModel()
  const stepPoise = step === 2 ? combat.poise * 2.5 : combat.poise

  host.comboStep = ((step + 1) % 3) as 0 | 1 | 2
  host.state.comboStep = host.comboStep
  host.comboResetTimer = 1.1

  // The clip is fitted into the attack interval, and the weapon, slash trail and damage all land
  // together at its contact frame.
  const swing = host.getWeaponCombo()?.[step]
  const aps = getPlayerAps(host.state)
  const speed = swing ? Math.max(1, swing.clip * aps) : 1
  const kage = host.state.classId === 'rogue'
  if (swing) {
    host.setPlayerAnim(`melee_combo${step + 1}`, { force: true, loop: false, lock: swing.lock / speed, speed })
  } else {
    host.setPlayerAnim(combat.attack, { force: true, loop: false, lock: combat.attackLock })
  }
  // Everyone else's blow lands at the weapon's own contact time, always before the next swing starts
  const hitAt = swing ? swing.hit / speed : Math.min(combat.hitDelay, 0.4 / aps)
  // the air is loudest just as the weapon arrives
  if (combat.mode === 'melee') {
    const kind = combat.kind as MeleeKind
    const id = `swing_${kind}${step === 2 ? '_big' : ''}` as const
    host.audio.play(id, { delay: Math.max(0, hitAt - SWING_PEAK) })
    if (kage && step === 2) host.audio.play(`swing_${kind}`, { delay: hitAt + 0.08 / speed - SWING_PEAK, rate: 1.15 })
  }
  if (step === 2 || Math.random() < 0.3) host.audio.play(`voice_${host.state.classId}_effort`)

  if (kage) host.skills.shadowSwing(step, speed)

  /** `share` splits one blow into several cuts */
  const land = (share: number, cut: number) => {
    const slashStyle =
      step === 2
        ? 'finisher'
        : wModel === 'axe' || wModel === 'hammer'
          ? 'axe'
          : combat.kind === 'dagger' || combat.kind === 'fist'
            ? 'dagger'
            : 'sword'
    if (kage) host.skills.drawSwing(host.playerGroup.position, host.playerGroup.rotation.y, step, cut, stepReach, false)
    else if (host.state.classId === 'knight' && swing?.trail !== 'thrust') host.vfxManager.swingSunblade(host.playerGroup, step, stepReach)
    else if (host.state.classId === 'barbarian' && swing?.trail !== 'thrust') host.vfxManager.swingFireAxe(host.playerGroup.position, host.playerGroup.rotation.y, step, stepReach, howl || isBerserk(host.state))
    else host.vfxManager.spawnSlashArc(
      new THREE.Vector3(
        host.playerGroup.position.x,
        host.playerGroup.position.y + 1.15,
        host.playerGroup.position.z,
      ),
      {
        style: slashStyle,
        radius: stepReach,
        // a thrust leaves a narrow streak, an overhead blow an upright one
        arcAngle: swing?.trail === 'thrust' ? Math.PI * 0.3 : stepArc,
        yaw: host.playerGroup.rotation.y,
        flip: swing ? swing.trail === 'backhand' : step === 1,
        roll: swing?.trail === 'overhead' ? -Math.PI / 2 : undefined,
        color: howl ? 0xf97316 : step === 2 ? 0xfbbf24 : slashColor,
      },
    )

    const targets = host.enemiesInMeleeArc(stepReach, combat.minDot, combat.maxTargets)
    if (step === 2 && targets.length > 0) {
      host.hitStopTimer = Math.max(host.hitStopTimer, 0.07)
      host.triggerCamShake(0.3)
    } else if (swing && targets.length > 0) {
      host.hitStopTimer = Math.max(host.hitStopTimer, 0.03)
    }
    addRage(host, swingRage(targets.length, step === 2))
    for (const e of targets) {
      applyHitToEnemy(host, e, combat.dmgMul * stepDmgMul * share, true, false, stepPoise * share)
    }
    if (host.state.classId === 'knight') host.skills.sunSwing(step, stepReach, targets)
    if (kage) host.skills.noteSwing(step, cut, targets.length, combat.dmgMul * stepDmgMul * share)

    if (howl) host.skills.throwEmberWave(step)

    const nodeReach = combat.range + 1.35
    host.tryMeleeHitResourceNode(nodeReach, combat.minDot, 1, false)
  }

  if (kage && step === 2) {
    // The Assassin's third swing is a spin with both blades: two cuts
    host.skills.after(hitAt, () => land(0.5, 0))
    host.skills.after(hitAt + 0.08 / speed, () => land(0.5, 1))
  } else host.skills.after(hitAt, () => land(1, 0))
}

/** Gap left between the landing knight and the giant sword. */
const HEAVENFALL_STANDOFF = 2.7

export function distanceToSegment(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax
  const dz = bz - az
  const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(x - ax - dx * t, z - az - dz * t)
}

const KNIGHT = SKILL_TUNING.knight

const sunwallCapacity = (state: CombatHost['state']) => Math.round(state.maxHp * KNIGHT.wall.hpPct)

const holyFieldAt = (host: CombatHost, x: number, z: number) =>
  host.activeSkillZones.findIndex((f) => f.kind === 'holy' && Math.hypot(f.x - x, f.z - z) <= f.radius)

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
  const field = byHand ? holyFieldAt(host, x, z) : -1
  const sword = field >= 0 ? host.activeSkillZones.splice(field, 1)[0] : null

  host.vfxManager.spawnSunwallBurst(new THREE.Vector3(x, getWalkableHeight(x, z), z), KNIGHT.wall.radius, soaked)
  if (sword) {
    host.vfxManager.breakHeavenfall(new THREE.Vector3(sword.x, getWalkableHeight(sword.x, sword.z), sword.z), sword.radius)
  }
  host.audio.play('knight_wall_burst')
  host.triggerCamShake(sword ? 0.7 : 0.35)
  host.hitStopTimer = Math.max(host.hitStopTimer, sword ? 0.08 : 0.04)

  for (const e of host.enemies) {
    if (e.dead) continue
    const byDome = Math.hypot(e.x - x, e.z - z) <= KNIGHT.wall.radius + e.r
    const bySword = sword !== null && Math.hypot(e.x - sword.x, e.z - sword.z) <= sword.radius + e.r
    if (!byDome && !bySword) continue
    const mul = (byDome ? KNIGHT.wall.mul + KNIGHT.wall.soakMul * soaked : 0) + (bySword ? KNIGHT.wall.swordMul : 0)
    applyHitToEnemy(host, e, mul * rank.dmgMult * bonus, true, false, 40 * rank.poiseMult)
    if (!e.dead) applyStatusToEnemy(e, bySword ? 'stun' : 'slow', bySword ? KNIGHT.wall.swordStun : KNIGHT.wall.slowSec)
  }
  host.emit()
}

/** Rank and Skill DMG scaling shared by every class skill and summon. */
export function getSkillPower(state: GameState): { power: number; poise: number } {
  const rank = getSkillRankInfo(state.level)
  return { power: rank.dmgMult * (1 + (computePlayerStats(state).skillDmgPct ?? 0)), poise: rank.poiseMult }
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
    host.audio.play('ui_deny')
    host.pushFeed(`🔒 สกิล ${spec.key} (${spec.name}) ปลดล็อกที่ Lv.${reqLv}`, 'text-amber-300')
    return
  }
  if (host.state.classId === 'knight' && slot === 1 && host.state.shieldTime > 0) {
    // It cannot be set off in the first moments, so a double press does not waste it
    if (host.state.shieldTime <= KNIGHT.wall.sec - KNIGHT.wall.arm) {
      host.setPlayerAnim('skill_sunburst', { force: true, loop: false, lock: 0.36 })
      host.audio.play('voice_knight_effort')
      host.skills.after(0.15, () => {
        if (host.state.shieldTime > 0) burstSunwall(host, true)
      })
    }
    return
  }
  if (host.skills.recast(slot)) return
  if (!host.devCheats.noCooldown && host.state.skillCds[slot] > 0) return

  const computed = computePlayerStats(host.state)
  const rankInfo = getSkillRankInfo(host.state.level)
  const { power } = getSkillPower(host.state)
  if (!hasClassWeaponMastery(host.state.classId, host.state.equipment.weapon)) {
    host.audio.play('ui_deny')
    host.pushFeed(`⚠️ ต้องสวมอาวุธตรงสาย ${host.state.classId.toUpperCase()} เพื่อปลดล็อกสกิล ${spec.key}`, 'text-amber-300')
    return
  }
  const berserk = isBerserk(host.state)
  if (!host.devCheats.noCooldown && host.state.resource < spec.cost && !berserk) {
    host.audio.play('ui_deny')
    host.pushFeed(`⚡ ${kit.resourceLabel} ไม่พอ (ต้องการ ${spec.cost})`, 'text-sky-300')
    return
  }

  if (!host.devCheats.noCooldown) {
    if (!berserk) host.state.resource = Math.max(0, host.state.resource - spec.cost)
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

  const forceCrit = host.skills.spendStars(slot)

  host.audio.play(SKILL_CAST[host.state.classId][slot])
  host.audio.play(`voice_${host.state.classId}_${slot === 2 ? 'big' : 'effort'}`)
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
          mul * power,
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
      const T = KNIGHT.lion
      const pride = holyFieldAt(host, px, pz) >= 0
      const halfWidth = T.halfWidth + (pride ? T.prideWidth : 0)
      const distance = Math.min(T.max, Math.max(T.min, len - 0.8))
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
          host.triggerCamShake(pride ? 0.65 : 0.5)
          host.hitStopTimer = Math.max(host.hitStopTimer, 0.07)
          host.audio.play('knight_roar')
          host.vfxManager.spawnLionRoar(new THREE.Vector3(nx, getWalkableHeight(nx, nz), nz), aimYaw, 4.6)
          const inside = (e: EnemyEntity) =>
            Math.hypot(e.x - nx, e.z - nz) <= T.radius + (pride ? T.prideWidth : 0) + e.r ||
            distanceToSegment(e.x, e.z, px, pz, nx, nz) <= halfWidth + e.r
          if (host.enemies.some((e) => !e.dead && inside(e))) host.skills.gainValor()
          hitWhere(
            inside,
            T.mul + (pride ? T.prideMul : 0),
            [
              { kind: 'stun', dur: T.stun },
              { kind: 'armor_break', dur: T.breakSec },
            ],
            52,
          )
        },
      })
      host.vfxManager.spawnLionCharge(host.playerGroup, aimYaw, distance, rankInfo.rank, pride)
    } else if (slot === 1) {
      host.setPlayerAnim('skill_bulwark', { force: true, loop: false, lock: 0.45 })
      host.state.shieldHp = sunwallCapacity(host.state)
      host.state.shieldTime = KNIGHT.wall.sec
      host.vfxManager.spawnSunwall(new THREE.Vector3(px, getWalkableHeight(px, pz), pz), host.state.shieldHp)
    } else {
      // Heavenfall: leap with the sword in both hands; the slam lands as the giant sword strikes ahead
      const T = KNIGHT.sword
      const { radius } = T
      const reach = Math.min(T.reach, len)
      const valor = host.skills.takeValor()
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
        hold: T.sec,
        rank: rankInfo.rank,
        onImpact: () => {
          if (host.disposed || host.state.dying) return
          host.triggerCamShake(0.8)
          host.hitStopTimer = Math.max(host.hitStopTimer, 0.09)
          host.vfxManager.swingSunblade(host.playerGroup, 2, 3.4)
          host.audio.play('knight_heaven_slam')
          hitInRadius(sx, sz, radius, T.mul, [{ kind: 'stun', dur: T.stun }], 48)
          const field: CombatHost['activeSkillZones'][number] = {
            kind: 'holy',
            x: sx,
            z: sz,
            radius,
            remaining: T.sec,
            tickAcc: 0,
            interval: 1.0,
            forceCrit,
            rankMul: power,
            poiseMul: rankInfo.poiseMult,
          }
          host.activeSkillZones.push(field)
          const center = new THREE.Vector3(sx, getWalkableHeight(sx, sz), sz)
          for (let i = 0; i < valor; i++) {
            host.skills.after(T.valorFirst + i * T.valorEvery, () => {
              host.vfxManager.dropValorSword(center, radius, i)
              host.audio.play('knight_valor')
              host.triggerCamShake(0.35)
              hitInRadius(sx, sz, radius, T.valorMul, undefined, 14)
            })
          }
          // Shattered early by the Sunwall, there is nothing left to burst
          host.skills.after(T.sec - 0.05, () => {
            if (!host.activeSkillZones.includes(field)) return
            host.vfxManager.burstHeavenfall(center, radius)
            host.triggerCamShake(0.5)
            host.audio.play('knight_heaven_burst')
            hitInRadius(sx, sz, radius, T.burstMul, undefined, 30)
          })
        },
      })
    }
  } else {
    host.skills.cast(cls, { slot, px, pz, len, dirX, dirZ, yaw: aimYaw, power, poise: rankInfo.poiseMult, forceCrit, atk: computed.atk })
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
    host.skills.gainValor()
    // spent: the engine tick bursts it, outside whatever enemy loop dealt this hit
    if (host.state.shieldHp <= 0) host.state.shieldTime = 1e-6
  }

  if (host.state.classId === 'summoner' && host.state.level >= 5) finalDmg = host.skills.allies.shareDamage(finalDmg)

  if (finalDmg > 0) addRage(host, hurtRage(host.state, finalDmg))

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
  if (finalDmg > 0) {
    host.audio.play('hurt_impact')
    if (host.state.hp > 0) host.audio.play(`voice_${host.state.classId}_hurt`)
  } else host.audio.play('block')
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
    host.audio.play(`voice_${host.state.classId}_death`)
    host.audio.play('body_fall', { delay: 0.6 })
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
