import * as THREE from 'three'
import { strideRate, strikeRate, type MonsterRig } from '@/game/data/monsterRigs'
import { enemyHpFill } from '@/game/engine/enemyBars'
import type { MonsterEvent } from '@/game/audio/bank'
import { MONSTER_VOICE, monsterSound } from '@/game/audio/cues'
import { getEnemyDef } from '@/game/ai/EnemyRegistry'
import { wildHabit } from '@/game/data/wildHabits'
import { getEnemySpeedMultiplier, hasEnemyStatus } from '@/game/combat/StatusSystem'
import { moveWithCollisions, settleOnGround } from '@/game/engine/collision'
import type { AnimController, EnemyAiState, EnemyEntity, RiverPoint, WorldObstacle } from '@/game/types'
import { currentWaypoint, requestPath } from '@/game/ai/pathfinding'
import { getWalkableHeight } from '@/game/world/Heightmap'
import type { Ally } from '@/game/engine/AllyController'
import type { ChunkManager } from '@/game/world/ChunkManager'
import type { SpatialHashGrid } from '@/game/world/SpatialHashGrid'
import {
  getWyvernMouthWorld,
  tryBossOrSpecialAbility,
  type BossControllerContext,
} from '@/game/ai/BossController'

export interface AiTickContext extends BossControllerContext {
  inSafe: boolean
  playerDying: boolean
  playerInvuln: number
  playerRadius: number
  river: RiverPoint[]
  worldObstacles: WorldObstacle[]
  obstacleGrid: SpatialHashGrid<WorldObstacle>
  chunkManager: ChunkManager
  enemyPosScratch: THREE.Vector3
  clearEnemyPendingAttack: (e: EnemyEntity) => void
  alertNearbyAllies: (source: EnemyEntity, radius: number) => void
  triggerPerfectDodge: (label: string) => void
  damagePlayer: (rawDmg: number) => void
  spawnEnemyProjectile: (
    e: EnemyEntity,
    dirX: number,
    dirZ: number,
    speed: number,
    dmg: number,
    colorHex: number,
    radius: number,
  ) => void
  spawnEnemyMeleeTelegraph: (
    e: EnemyEntity,
    range: number,
    arcAngle: number,
    colorHex: number,
  ) => THREE.Mesh
  onBossRegen: (e: EnemyEntity) => void
  /** The summon or decoy that taunted this enemy, if any: it fights that instead of the player */
  tauntTarget: (e: EnemyEntity) => Ally | null
  damageAlly: (ally: Ally, rawDmg: number) => void
}

/**
 * Combat "feel" layer kept off EnemyEntity: notice beat on first sight, hit-and-run back-off
 * after a strike, pack attack tokens (max 2 striking at once) and low-HP fleeing.
 */
interface CombatFeel {
  prev: EnemyAiState
  notice: number
  backoff: number
  side: 1 | -1
  flee: number
  fled: boolean
  /** Pack patrol: follow this mate at a fixed offset while calm */
  leader: EnemyEntity | null
  offX: number
  offZ: number
  packT: number
  /** Seconds before it follows its leader again, and whether it is walking there */
  lag: number
  trailing: boolean
  /** Ground covered since the last stomp, and where it was measured from */
  stride: number
  lastX: number
  lastZ: number
}
/** A calm wild monster minds its own business until you come this close (share of its vision). */
const WILD_CALM_SIGHT = 0.7
/** Wild monsters calm down once back in their own range, not on one exact spot. */
const WILD_HOME_R = 5
const tauntPos = new THREE.Vector3()
const feel = new WeakMap<EnemyEntity, CombatFeel>()
function combatFeel(e: EnemyEntity): CombatFeel {
  let c = feel.get(e)
  if (!c) {
    c = { prev: e.aiState, notice: 0, backoff: 0, side: Math.random() < 0.5 ? 1 : -1, flee: 0, fled: false, leader: null, offX: 0, offZ: 0, packT: Math.random() * 2, lag: 0, trailing: false, stride: 0, lastX: e.x, lastZ: e.z }
    feel.set(e, c)
  }
  return c
}

function voice(ctx: AiTickContext, e: EnemyEntity, event: MonsterEvent): void {
  const cry = monsterSound(e.type, event)
  ctx.playAudio(cry.id, e, cry.rate)
}

/** The heavy ones are heard walking: one thud for every stride of ground covered. */
function stomp(e: EnemyEntity, ctx: AiTickContext): void {
  const body = MONSTER_VOICE[e.type]
  if (!body.stomp) return
  const cf = combatFeel(e)
  const moved = Math.hypot(e.x - cf.lastX, e.z - cf.lastZ)
  cf.lastX = e.x
  cf.lastZ = e.z
  // a jump this long is a teleport or a leap, not walking
  if (moved > 1) return
  cf.stride += moved
  if (cf.stride < 1.6 + e.r * 0.8) return
  cf.stride = 0
  ctx.playAudio('step_rock', e, body.rate * 0.7, 3)
}

/**
 * Runs the enemy AI state machine, status effect gating (Slow/Freeze/Stun),
 * chunk sleep/wake culling, obstacle avoidance steering, and telegraphed attacks.
 */
export function updateEnemiesAi(
  enemies: EnemyEntity[],
  dt: number,
  ctx: AiTickContext,
): void {
  const { inSafe, playerPos } = ctx

  for (const e of enemies) {
    if (e.dead) continue

    // Chunk sleep/wake gating: distant idle/patrolling enemies sleep at 0 AI cost
    if (!ctx.chunkManager.isEnemyAwake(e, playerPos.x, playerPos.z)) {
      continue
    }

    stomp(e, ctx)
    const decoy = ctx.tauntTarget(e)
    const pPos: { x: number; z: number } = decoy ?? playerPos

    const dx = pPos.x - e.x
    const dz = pPos.z - e.z
    const dist = Math.hypot(dx, dz)
    const homeDist = Math.hypot(e.x - e.homeX, e.z - e.homeZ)
    const eAnim = e.mesh.userData.anim as AnimController | undefined
    const cdMul = e.type === 'wyvern' ? (e.phase >= 3 ? 0.65 : e.phase === 2 ? 0.78 : 1.0) : 1.0

    // Tick cooldowns
    if (e.atkCd > 0) e.atkCd = Math.max(0, e.atkCd - dt)
    if (e.specialCd > 0) e.specialCd = Math.max(0, e.specialCd - dt)
    if ((e.eliteAffixCd ?? 0) > 0) e.eliteAffixCd = Math.max(0, (e.eliteAffixCd ?? 0) - dt)
    if ((e.archetypeCd ?? 0) > 0) e.archetypeCd = Math.max(0, (e.archetypeCd ?? 0) - dt)

    // Apply & decay knockback velocity
    if (Math.abs(e.kbX) > 0.05 || Math.abs(e.kbZ) > 0.05) {
      ctx.enemyPosScratch.set(e.x, 0, e.z)
      moveWithCollisions(ctx.enemyPosScratch, e.kbX * dt, e.kbZ * dt, e.r, ctx.river, ctx.worldObstacles, {
        flying: e.flying,
        avoidSafeZone: true,
        obstacleGrid: ctx.obstacleGrid,
      })
      e.x = ctx.enemyPosScratch.x
      e.z = ctx.enemyPosScratch.z
      e.mesh.position.set(e.x, getWalkableHeight(e.x, e.z) + 0.05, e.z)
      const damp = Math.exp(-10 * dt)
      e.kbX *= damp
      e.kbZ *= damp
    } else {
      e.kbX = 0
      e.kbZ = 0
    }

    // Hard Crowd Control (Stun / Freeze): cancels windup telegraphs & active motion
    if (hasEnemyStatus(e, 'stun') || hasEnemyStatus(e, 'freeze')) {
      if (e.motion) {
        e.motion = null
        e.mesh.position.set(e.x, getWalkableHeight(e.x, e.z) + 0.05, e.z)
      }
      if (e.aiState === 'windup') {
        ctx.clearEnemyPendingAttack(e)
        e.aiState = 'chase'
      }
      if (eAnim && !eAnim.locked()) eAnim.play('idle')
      continue
    }

    const statusSpdMul = getEnemySpeedMultiplier(e)
    const collisionOpts = {
      flying: e.flying,
      avoidSafeZone: true,
      obstacleGrid: ctx.obstacleGrid,
    }

    // Active smooth motion (charge, pounce, flank, burrow, phase_glide) — natural windup + bounded travel
    if (e.motion) {
      const m = e.motion
      const mdx = m.targetX - m.startX
      const mdz = m.targetZ - m.startZ
      if (mdx * mdx + mdz * mdz > 0.01) {
        e.mesh.rotation.y = Math.atan2(mdx, mdz)
      }

      // Windup telegraph phase before moving (gives player clear visual cue)
      if (m.windupLeft > 0) {
        m.windupLeft -= dt
        m.trailAcc += dt
        if (m.trailAcc >= 0.12) {
          m.trailAcc = 0
          ctx.spawnParticles(e.x, 0.9, e.z, m.trailColor, 3)
          if (m.kind === 'phase_glide') {
            ctx.spawnParticles(m.targetX, 0.8, m.targetZ, m.trailColor, 3)
          }
        }
        if (eAnim && !eAnim.locked()) {
          // A leap clip of its own covers the crouch and the flight, landing when the motion ends
          const leap = m.windupLeft + m.duration
          const leaping =
            (m.kind === 'flank' || m.kind === 'pounce') &&
            eAnim.play('pounce', { force: true, loop: false, lock: leap + 0.15, speed: strikeRate(e.mesh.userData.rig, 'pounce', leap) })
          if (!leaping) eAnim.play('idle')
        }
        continue
      }

      m.elapsed += dt
      const rawT = Math.min(1, m.elapsed / Math.max(0.08, m.duration))
      const easeT = m.kind === 'burrow' || m.kind === 'pounce' ? rawT : 1 - Math.pow(1 - rawT, 2.0)
      const nextX = m.startX + (m.targetX - m.startX) * easeT
      const nextZ = m.startZ + (m.targetZ - m.startZ) * easeT
      ctx.enemyPosScratch.set(e.x, 0, e.z)
      moveWithCollisions(ctx.enemyPosScratch, nextX - e.x, nextZ - e.z, e.r, ctx.river, ctx.worldObstacles, collisionOpts)
      e.x = ctx.enemyPosScratch.x
      e.z = ctx.enemyPosScratch.z

      const arcY = m.jumpHeight > 0 ? 4 * m.jumpHeight * rawT * (1 - rawT) : 0
      const burrowY = m.burrowDepth !== 0 ? m.burrowDepth * Math.sin(rawT * Math.PI) : 0
      const groundY = getWalkableHeight(e.x, e.z)
      e.mesh.position.set(e.x, groundY + 0.05 + arcY + burrowY, e.z)

      if (eAnim && !eAnim.locked()) {
        eAnim.play('sprint', { speed: m.kind === 'phase_glide' ? 1.55 : 1.45 })
      }
      m.trailAcc += dt
      if (m.trailAcc >= 0.05) {
        m.trailAcc = 0
        ctx.spawnParticles(
          e.x,
          m.kind === 'burrow' ? 0.35 : 0.95 + arcY,
          e.z,
          m.trailColor,
          m.kind === 'burrow' ? 5 : 3,
        )
      }
      if (rawT >= 1) {
        e.motion = null
        e.mesh.position.set(e.x, getWalkableHeight(e.x, e.z) + 0.05, e.z)
        ctx.spawnParticles(e.x, 0.9, e.z, m.trailColor, 7)
      }
      continue
    }

    const moveToward = (
      goalX: number,
      goalZ: number,
      spdMul: number,
      run: boolean,
      faceTarget = true,
    ) => {
      const prevX = e.x
      const prevZ = e.z
      // Grid A* fallback: when local steering got stuck, follow waypoints around water/cliffs
      const nowMs = performance.now()
      let tx = goalX
      let tz = goalZ
      if (!e.flying) {
        const wp = currentWaypoint(e, nowMs, prevX, prevZ, goalX, goalZ)
        if (wp) {
          tx = wp.x
          tz = wp.z
        }
      }
      const mx = tx - prevX
      const mz = tz - prevZ
      const md = Math.hypot(mx, mz)
      if (md < 0.02) return

      const effectiveSpeed = e.speed * spdMul * statusSpdMul
      const step = effectiveSpeed * dt
      if (step <= 0.0001) return
      const moveDist = Math.min(step, md)
      const baseDirX = mx / md
      const baseDirZ = mz / md

      const trySteer = (angleRad: number): { x: number; z: number; moved: number } => {
        const cs = Math.cos(angleRad)
        const sn = Math.sin(angleRad)
        const sx = baseDirX * cs - baseDirZ * sn
        const sz = baseDirX * sn + baseDirZ * cs
        ctx.enemyPosScratch.set(prevX, 0, prevZ)
        moveWithCollisions(ctx.enemyPosScratch, sx * moveDist, sz * moveDist, e.r, ctx.river, ctx.worldObstacles, collisionOpts)
        const x = ctx.enemyPosScratch.x
        const z = ctx.enemyPosScratch.z
        return { x, z, moved: Math.hypot(x - prevX, z - prevZ) }
      }

      let avoidTimer = e.avoidTimer ?? 0
      const prefSide: 1 | -1 = e.avoidSide ?? (e.id.charCodeAt(0) % 2 === 0 ? 1 : -1)

      let chosen =
        !e.flying && avoidTimer > 0 ? trySteer(prefSide * 1.08) : trySteer(0)

      if (avoidTimer > 0) {
        avoidTimer = Math.max(0, avoidTimer - dt)
        e.avoidTimer = avoidTimer
      }

      if (!e.flying && moveDist > 0.01 && chosen.moved < moveDist * 0.48) {
        const probeAngles = [
          prefSide * 1.15,
          -prefSide * 1.15,
          prefSide * 1.85,
          -prefSide * 1.85,
        ]
        let best = chosen
        let bestSide: 1 | -1 = prefSide
        for (let pi = 0; pi < probeAngles.length; pi++) {
          const cand = trySteer(probeAngles[pi])
          if (cand.moved > best.moved + 0.004) {
            best = cand
            bestSide = probeAngles[pi] >= 0 ? 1 : -1
          }
        }
        if (best.moved > chosen.moved + 0.002) {
          chosen = best
          e.avoidSide = bestSide
          e.avoidTimer = 0.65
        }
      }

      e.x = chosen.x
      e.z = chosen.z
      e.mesh.position.set(e.x, getWalkableHeight(e.x, e.z) + 0.05, e.z)

      if (!e.flying && moveDist > 0.01 && chosen.moved < moveDist * 0.25) {
        e.stuckTimer = (e.stuckTimer ?? 0) + dt
        if (e.stuckTimer > 0.35) requestPath(e, nowMs, prevX, prevZ, goalX, goalZ)
        if (e.aiState === 'patrol' && e.stuckTimer > 0.4) {
          e.think = 0
          e.stuckTimer = 0
          e.avoidSide = prefSide === 1 ? -1 : 1
        } else if (e.aiState === 'chase' && e.stuckTimer > 0.65) {
          e.avoidSide = prefSide === 1 ? -1 : 1
          e.avoidTimer = 0.9
          e.stuckTimer = 0
        } else if (e.aiState === 'return' && e.stuckTimer > 2.0) {
          ctx.enemyPosScratch.set(e.homeX, 0, e.homeZ)
          settleOnGround(ctx.enemyPosScratch, e.r, ctx.river, ctx.worldObstacles, collisionOpts)
          e.x = ctx.enemyPosScratch.x
          e.z = ctx.enemyPosScratch.z
          e.mesh.position.set(e.x, getWalkableHeight(e.x, e.z) + 0.05, e.z)
          e.stuckTimer = 0
          e.avoidTimer = 0
        }
      } else {
        e.stuckTimer = 0
      }

      const actualDx = e.x - prevX
      const actualDz = e.z - prevZ
      if (faceTarget) {
        if (chosen.moved > 0.01) {
          e.mesh.rotation.y = Math.atan2(actualDx, actualDz)
        } else if (md > 0.05) {
          e.mesh.rotation.y = Math.atan2(mx, mz)
        }
      }
      if (eAnim && !eAnim.locked()) {
        if (chosen.moved > 0.004) {
          const rig = e.mesh.userData.rig as MonsterRig | undefined
          // These rigs know their real stride, so a slow patrol walks even on a fast monster
          const gait = (rig ? effectiveSpeed > 2.2 : run || effectiveSpeed > 4.4) ? 'sprint' : 'walk'
          eAnim.play(gait, {
            speed: strideRate(rig, e.mesh.userData.rigScale, gait, effectiveSpeed, (run ? 1.15 : 0.92) * statusSpdMul),
          })
        } else {
          eAnim.play('idle')
        }
      }
    }

    // Safe zone immediately cancels combat & sends enemy home
    if (inSafe || ctx.playerDying) {
      if (e.aiState === 'windup') ctx.clearEnemyPendingAttack(e)
      if (e.aiState !== 'patrol' && homeDist > 1.4) e.aiState = 'return'
      else if (homeDist <= 1.4) e.aiState = 'patrol'
    }

    // 1) WINDUP: committed to attack — stands ground so player can dodge
    if (e.aiState === 'windup' && e.pendingAtk) {
      const pa = e.pendingAtk
      // every attack is announced on its first tick
      if (pa.timer === pa.maxTimer) voice(ctx, e, 'attack')
      pa.timer -= dt
      if (pa.kind === 'ranged' && pa.timer > pa.maxTimer * 0.45 && dist > 0.1) {
        pa.dirX = dx / dist
        pa.dirZ = dz / dist
        e.mesh.rotation.y = Math.atan2(dx, dz)
      }
      if (pa.telegraph) {
        const mat = (pa.telegraph as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined
        if (mat) {
          const pct = 1 - Math.max(0, pa.timer) / Math.max(0.01, pa.maxTimer)
          mat.opacity = 0.22 + pct * 0.48
        }
      }

      if (pa.timer <= 0) {
        if (pa.kind === 'melee') {
          voice(ctx, e, 'strike')
          const curDx = pPos.x - e.x
          const curDz = pPos.z - e.z
          const curDist = Math.hypot(curDx, curDz)
          const inReach = curDist <= pa.range + ctx.playerRadius
          const dot = curDist > 0.01 ? (curDx * pa.dirX + curDz * pa.dirZ) / curDist : 1
          const inArc = curDist <= e.r + 0.85 || dot >= 0.15

          if (e.type === 'wyvern') {
            const mouth = getWyvernMouthWorld(e)
            ctx.spawnFireStream(mouth.x, mouth.y, mouth.z, pa.dirX, pa.dirZ, 10, 11)
          }

          if (inReach && inArc && !inSafe) {
            if (decoy) {
              ctx.damageAlly(decoy, pa.dmg)
            } else if (ctx.playerInvuln > 0) {
              ctx.triggerPerfectDodge('หลบได้!')
            } else {
              ctx.damagePlayer(pa.dmg)
              // Elite Vampiric affix: heal 25% of damage dealt
              if (e.isElite && e.eliteAffixes?.includes('vampiric')) {
                const siphon = Math.max(8, Math.round(pa.dmg * 0.25))
                e.hp = Math.min(e.maxHp, e.hp + siphon)
                const bar = enemyHpFill(e.mesh)
                if (bar) bar.scale.x = Math.max(0.01, e.hp / e.maxHp)
                ctx.spawnParticles(e.x, 1.6, e.z, 0xef4444, 8)
              }
            }
          }
        } else if (pa.kind === 'ranged') {
          ctx.spawnEnemyProjectile(e, pa.dirX, pa.dirZ, 14.5, pa.dmg, 0x22d3ee, 0.42)
        }
        ctx.clearEnemyPendingAttack(e)
        e.aiState = 'recover'
        e.recoverTimer = e.type === 'wyvern' ? 0.35 * cdMul : e.role === 'bruiser' ? 0.34 : 0.2
      }
      continue
    }

    // 2) RECOVER: brief post-attack punish window
    if (e.aiState === 'recover') {
      e.recoverTimer -= dt
      if (eAnim && !eAnim.locked()) eAnim.play('idle')
      if (e.recoverTimer <= 0) {
        e.aiState = dist <= e.range ? 'attack' : 'chase'
        // Hit-and-run: skirmishers step back and circle after a strike instead of standing in the player's face
        if (e.role === 'skirmisher' && Math.random() < 0.55) {
          const cf = combatFeel(e)
          cf.backoff = 0.6 + Math.random() * 0.5
          cf.side = Math.random() < 0.5 ? 1 : -1
        }
      }
      continue
    }

    // 3) State Transitions
    if (!inSafe && !ctx.playerDying) {
      if (e.aiState === 'chase' || e.aiState === 'attack') {
        if (dist > e.vision * 1.55 || homeDist > e.leash) {
          e.aiState = 'return'
        } else if (dist <= e.range) {
          e.aiState = 'attack'
        } else {
          e.aiState = 'chase'
        }
      } else if (e.aiState === 'return') {
        if (homeDist < (e.spawn?.route ? WILD_HOME_R : 1.35)) {
          e.aiState = 'patrol'
          e.think = 0.25
        } else if (dist < e.vision * 0.7 && homeDist < e.leash * 0.75) {
          e.aiState = 'chase'
        }
      } else if (dist < e.vision * (e.spawn?.route ? WILD_CALM_SIGHT : 1)) {
        e.aiState = dist <= e.range ? 'attack' : 'chase'
        ctx.alertNearbyAllies(e, 8.5)
      }
    }

    // 3.5) Combat feel: notice beat, flee at low HP, pack attack tokens, hit-and-run back-off
    {
      const cf = combatFeel(e)
      const aggro = e.aiState === 'chase' || e.aiState === 'attack'
      const wasCalm = cf.prev === 'patrol' || cf.prev === 'return'
      cf.prev = e.aiState
      if (aggro && wasCalm && !inSafe && !ctx.playerDying) voice(ctx, e, 'aggro')
      if (aggro && !inSafe && !ctx.playerDying && e.role !== 'boss' && dist > 0.1) {
        const faceAway = () => {
          e.mesh.rotation.y = Math.atan2(dx, dz)
        }
        // First sight: freeze for a beat with a "!" flash so the player can read the aggro
        if (wasCalm && cf.notice <= 0 && dist > e.range) {
          cf.notice = e.role === 'bruiser' ? 0.55 : 0.35
          ctx.spawnParticles(e.x, 2.3, e.z, 0xfacc15, 6)
        }
        if (cf.notice > 0) {
          cf.notice -= dt
          faceAway()
          if (eAnim && !eAnim.locked()) eAnim.play('idle')
          continue
        }
        // Low HP: weaker non-elite mobs may panic and run for a moment, then come back
        if (!cf.fled && !e.isElite && e.role !== 'bruiser' && e.hp / e.maxHp < 0.25) {
          cf.fled = true
          if (Math.random() < 0.6) {
            cf.flee = 2.2 + Math.random() * 1.2
            ctx.spawnParticles(e.x, 2.0, e.z, 0x38bdf8, 6)
          }
        }
        if (cf.flee > 0) {
          cf.flee -= dt
          moveToward(e.x - (dx / dist) * 8, e.z - (dz / dist) * 8, 1.05, true, false)
          continue
        }
        const arch = getEnemyDef(e.type).archetype
        const meleeType = e.role !== 'caster' && arch !== 'ranged_kiter' && arch !== 'caster' && arch !== 'flying_caster'
        // Attack tokens: at most 2 pack members wind up at once; the rest circle at the ring
        if (meleeType && e.aiState === 'attack' && e.atkCd <= 0 && cf.backoff <= 0) {
          let striking = 0
          for (const o of enemies) {
            if (o !== e && !o.dead && o.aiState === 'windup' && Math.abs(o.x - pPos.x) < 9 && Math.abs(o.z - pPos.z) < 9) striking++
          }
          if (striking >= 2) {
            cf.backoff = 0.5 + Math.random() * 0.3
            cf.side = Math.random() < 0.5 ? 1 : -1
          }
        }
        if (meleeType && cf.backoff > 0 && dist < e.range + 4) {
          cf.backoff -= dt
          const nx = dx / dist
          const nz = dz / dist
          moveToward(e.x - nx * 1.6 - nz * cf.side * 2.2, e.z - nz * 1.6 + nx * cf.side * 2.2, 0.62, false, false)
          faceAway()
          continue
        }
      } else if (!aggro) {
        cf.backoff = 0
        cf.flee = 0
      }
    }

    // 4) Special Abilities (Boss, Bruisers, Casters, Elite Affixes & 16 AI Archetypes)
    if ((e.aiState === 'chase' || e.aiState === 'attack') && !inSafe) {
      // Elite Affix execution (fire_ring, teleporter, frost_aura)
      if (e.isElite && e.eliteAffixes && e.eliteAffixes.length > 0 && (e.eliteAffixCd ?? 0) <= 0 && dist < e.vision) {
        const affix = e.eliteAffixes[Math.floor(Math.random() * e.eliteAffixes.length)]
        if (affix === 'fire_ring') {
          e.eliteAffixCd = 6.0
          ctx.spawnGroundRingAoe({
            x: e.x,
            z: e.z,
            r: 4.5,
            timer: 0.95,
            dmg: Math.round(e.dmg * 1.15),
            color: 0xf97316,
            fxColor: 0xef4444,
            hitLabel: 'วงไฟ Elite!',
            sourceId: e.id,
          })
        } else if (affix === 'teleporter' && dist >= 4.5 && dist <= 9.0) {
          // Natural spectral phase-glide with 0.48s telegraph & fair standoff distance
          e.eliteAffixCd = 9.5
          const dirX = dx / (dist || 1)
          const dirZ = dz / (dist || 1)
          const stepDist = Math.min(5.5, Math.max(2.0, dist - 2.8))
          ctx.spawnParticles(e.x, 1.2, e.z, 0xa855f7, 8)
          e.motion = {
            kind: 'phase_glide',
            startX: e.x,
            startZ: e.z,
            targetX: e.x + dirX * stepDist,
            targetZ: e.z + dirZ * stepDist,
            windupLeft: 0.48,
            elapsed: 0,
            duration: 0.42,
            jumpHeight: 0.45,
            burrowDepth: 0,
            trailColor: 0xc084fc,
            trailAcc: 0,
          }
          continue
        } else if (affix === 'frost_aura' && dist <= 7.0) {
          e.eliteAffixCd = 6.5
          ctx.spawnGroundRingAoe({
            x: e.x,
            z: e.z,
            r: 4.2,
            timer: 0.85,
            dmg: Math.round(e.dmg * 0.85),
            color: 0x38bdf8,
            fxColor: 0x7dd3fc,
            hitLabel: 'ไอเย็น Elite!',
            sourceId: e.id,
          })
        }
      }

      // 16 AI Archetype Signature Behaviors
      const arch = getEnemyDef(e.type).archetype
      if ((e.archetypeCd ?? 0) <= 0 && e.role !== 'boss') {
        if (arch === 'charger' && dist >= 3.8 && dist <= 8.5) {
          // Forest Wolf / Frostfang Wolf: crouch windup (0.38s) -> bounded forward lunge
          e.archetypeCd = 6.2
          const dirX = dx / (dist || 1)
          const dirZ = dz / (dist || 1)
          e.mesh.rotation.y = Math.atan2(dirX, dirZ)
          const chargeDist = Math.min(4.8, Math.max(2.2, dist - 1.4))
          const targetX = e.x + dirX * chargeDist
          const targetZ = e.z + dirZ * chargeDist
          ctx.spawnGroundRingAoe({
            x: targetX,
            z: targetZ,
            r: 2.3,
            timer: 0.8,
            dmg: Math.round(e.dmg * 1.3),
            color: 0xef4444,
            fxColor: 0xf97316,
            knockback: 9,
            hitLabel: 'พุ่งชน!',
            sourceId: e.id,
          })
          e.motion = {
            kind: 'charge',
            startX: e.x,
            startZ: e.z,
            targetX,
            targetZ,
            windupLeft: 0.38,
            elapsed: 0,
            duration: 0.42,
            jumpHeight: 0.65,
            burrowDepth: 0,
            trailColor: 0xf97316,
            trailAcc: 0,
          }
          continue
        } else if (arch === 'ambusher' && dist >= 3.5 && dist <= 7.5) {
          // Jungle Stalker Spider: natural arched spider pounce (never warps behind player!)
          e.archetypeCd = 6.8
          const dirX = dx / (dist || 1)
          const dirZ = dz / (dist || 1)
          const pounceDist = Math.min(5.0, Math.max(2.0, dist - 1.6))
          ctx.spawnParticles(e.x, 0.8, e.z, 0x4ade80, 6)
          e.motion = {
            kind: 'pounce',
            startX: e.x,
            startZ: e.z,
            targetX: e.x + dirX * pounceDist,
            targetZ: e.z + dirZ * pounceDist,
            windupLeft: 0.36,
            elapsed: 0,
            duration: 0.45,
            jumpHeight: 1.85,
            burrowDepth: 0,
            trailColor: 0x4ade80,
            trailAcc: 0,
          }
          continue
        } else if (arch === 'assassin' && dist >= 3.5 && dist <= 7.5) {
          // Crystal Stalker: telegraphed flank lunge stopping at melee range
          e.archetypeCd = 7.0
          const dirX = dx / (dist || 1)
          const dirZ = dz / (dist || 1)
          const side = Math.random() < 0.5 ? 1 : -1
          const flankDist = Math.min(5.0, Math.max(2.0, dist - 1.7))
          const targetX = e.x + dirX * flankDist - dirZ * side * 1.4
          const targetZ = e.z + dirZ * flankDist + dirX * side * 1.4
          ctx.spawnParticles(e.x, 1.0, e.z, 0x38bdf8, 8)
          e.motion = {
            kind: 'flank',
            startX: e.x,
            startZ: e.z,
            targetX,
            targetZ,
            windupLeft: 0.35,
            elapsed: 0,
            duration: 0.38,
            jumpHeight: 0.45,
            burrowDepth: 0,
            trailColor: 0x38bdf8,
            trailAcc: 0,
          }
          continue
        } else if (arch === 'teleporter' && dist >= 4.5 && dist <= 9.0) {
          // Void Wraith: 0.5s purple telegraph -> smooth spectral glide to fair standoff distance
          e.archetypeCd = 9.0
          const dirX = dx / (dist || 1)
          const dirZ = dz / (dist || 1)
          const glideDist = Math.min(6.0, Math.max(2.2, dist - 2.8))
          ctx.spawnParticles(e.x, 1.1, e.z, 0xa855f7, 8)
          e.motion = {
            kind: 'phase_glide',
            startX: e.x,
            startZ: e.z,
            targetX: e.x + dirX * glideDist,
            targetZ: e.z + dirZ * glideDist,
            windupLeft: 0.5,
            elapsed: 0,
            duration: 0.45,
            jumpHeight: 0.5,
            burrowDepth: 0,
            trailColor: 0xc084fc,
            trailAcc: 0,
          }
          continue
        } else if (arch === 'burrower' && dist >= 4.0 && dist <= 8.5) {
          // Dune Scorpion: sinks underground & tunnels at realistic speed toward target ring
          e.archetypeCd = 7.8
          const dirX = dx / (dist || 1)
          const dirZ = dz / (dist || 1)
          const tunnelDist = Math.min(5.8, Math.max(2.2, dist - 1.5))
          const targetX = e.x + dirX * tunnelDist
          const targetZ = e.z + dirZ * tunnelDist
          ctx.spawnParticles(e.x, 0.5, e.z, 0xa16207, 10)
          ctx.spawnGroundRingAoe({
            x: targetX,
            z: targetZ,
            r: 3.0,
            timer: 1.05,
            dmg: Math.round(e.dmg * 1.25),
            color: 0xd97706,
            fxColor: 0xa16207,
            hitLabel: 'โผล่จากใต้ดิน!',
            sourceId: e.id,
          })
          e.motion = {
            kind: 'burrow',
            startX: e.x,
            startZ: e.z,
            targetX,
            targetZ,
            windupLeft: 0.3,
            elapsed: 0,
            duration: 0.75,
            jumpHeight: 0,
            burrowDepth: -2.2,
            trailColor: 0xa16207,
            trailAcc: 0,
          }
          continue
        }
      }

      if (e.specialCd <= 0) {
        // Specials aim at ctx.playerPos, so point that at whoever taunted this enemy
        if (decoy) ctx.playerPos = tauntPos.set(decoy.x, playerPos.y, decoy.z)
        const used = tryBossOrSpecialAbility(e, dx, dz, dist, cdMul, eAnim, ctx)
        ctx.playerPos = playerPos
        if (used) continue
      }
    }

    // 5) Movement & Basic Attack Execution
    const archMove = getEnemyDef(e.type).archetype
    const isRangedArchetype =
      e.role === 'caster' || archMove === 'ranged_kiter' || archMove === 'caster' || archMove === 'flying_caster'
    if (e.aiState === 'chase') {
      moveToward(pPos.x, pPos.z, e.type === 'wyvern' && e.phase >= 2 ? 1.15 : 1.0, true)
    } else if (e.aiState === 'attack') {
      e.mesh.rotation.y = Math.atan2(dx, dz)

      if (isRangedArchetype) {
        if (dist < e.preferredRange - 2.6 && dist > 2.8) {
          const awayX = e.x - (dx / (dist || 1)) * 3
          const awayZ = e.z - (dz / (dist || 1)) * 3
          moveToward(awayX, awayZ, 0.65, false, false)
          e.mesh.rotation.y = Math.atan2(dx, dz)
        }
        if (e.atkCd <= 0) {
          const dirX = dx / (dist || 1)
          const dirZ = dz / (dist || 1)
          if (dist <= 2.75) {
            e.atkCd = 1.25
            if (eAnim) eAnim.play('melee', { force: true, loop: false, lock: 0.45, speed: strikeRate(e.mesh.userData.rig, 'melee', 0.36) })
            e.aiState = 'windup'
            e.pendingAtk = {
              kind: 'melee',
              timer: 0.36,
              maxTimer: 0.36,
              dirX,
              dirZ,
              range: 2.6,
              dmg: Math.round(e.dmg * 0.85),
            }
          } else {
            e.atkCd = e.atkInterval
            if (eAnim) eAnim.play('shoot_magic', { force: true, loop: false, lock: e.windup + 0.15, speed: strikeRate(e.mesh.userData.rig, 'shoot_magic', e.windup) })
            ctx.spawnParticles(e.x + dirX * 1.0, 1.6, e.z + dirZ * 1.0, 0x22d3ee, 5)
            e.aiState = 'windup'
            e.pendingAtk = {
              kind: 'ranged',
              timer: e.windup,
              maxTimer: e.windup,
              dirX,
              dirZ,
              range: e.range,
              dmg: e.dmg,
            }
          }
        } else if (eAnim && !eAnim.locked() && dist >= e.preferredRange - 2.6) {
          eAnim.play('idle')
        }
      } else {
        const strikeReach = e.range
        if (dist > strikeReach * 0.92) {
          moveToward(pPos.x, pPos.z, 0.85, false)
        } else if (e.atkCd <= 0) {
          const dirX = dx / (dist || 1)
          const dirZ = dz / (dist || 1)
          const wind = e.windup * cdMul
          e.atkCd = e.atkInterval * cdMul
          if (eAnim) {
            const animName =
              e.type === 'chieftain' || e.type === 'stone_golem' ? 'melee_axe' : 'melee'
            eAnim.play(animName, { force: true, loop: false, lock: wind + 0.2, speed: strikeRate(e.mesh.userData.rig, animName, wind) })
          }
          const showTelegraph = e.type !== 'goblin'
          const telegraph = showTelegraph
            ? ctx.spawnEnemyMeleeTelegraph(
                e,
                strikeReach + 0.35,
                e.type === 'wyvern' ? Math.PI * 0.72 : Math.PI * 0.65,
                e.type === 'wyvern' ? 0xf97316 : 0xef4444,
              )
            : null
          e.aiState = 'windup'
          e.pendingAtk = {
            kind: 'melee',
            timer: wind,
            maxTimer: wind,
            dirX,
            dirZ,
            range: strikeReach + 0.35,
            dmg: e.dmg,
            telegraph,
          }
        } else if (eAnim && !eAnim.locked()) {
          eAnim.play('idle')
        }
      }
    } else if (e.aiState === 'return') {
      moveToward(e.homeX, e.homeZ, 0.82, false)
      if (e.hp < e.maxHp) {
        e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.14 * dt)
        const bar = enemyHpFill(e.mesh)
        if (bar) bar.scale.x = Math.max(0.01, e.hp / e.maxHp)
        if (e.role === 'boss') {
          ctx.onBossRegen(e)
        }
      }
    } else {
      // Pack patrol: nearby same-type mates walk together (lowest id leads, the rest trail at an offset)
      const pcf = combatFeel(e)
      pcf.packT -= dt
      if (pcf.packT <= 0) {
        pcf.packT = 2 + Math.random() * 2
        const ld = pcf.leader
        if (ld && (ld.dead || ld.aiState !== 'patrol' || Math.hypot(ld.x - e.x, ld.z - e.z) > 16)) pcf.leader = null
        if (!pcf.leader && e.role !== 'boss') {
          for (const o of enemies) {
            // A wild pack is one group whatever its members are; elsewhere same-type mates pair up
            const mate = e.spawn?.route ? o.spawn?.packId === e.spawn.packId : o.type === e.type && !o.spawn?.route
            if (o === e || o.dead || o.role === 'boss' || !mate || o.aiState !== 'patrol' || o.id >= e.id) continue
            if (Math.hypot(o.x - e.x, o.z - e.z) > (e.spawn?.route ? 15 : 7) || feel.get(o)?.leader === e) continue
            pcf.leader = o
            const a = Math.random() * Math.PI * 2
            const r = 1.8 + Math.random() * (e.spawn?.route ? wildHabit(e.type).spread - 1.8 : 1.6)
            pcf.offX = Math.cos(a) * r
            pcf.offZ = Math.sin(a) * r
            break
          }
        }
      }
      if (pcf.leader) {
        const lx = pcf.leader.x + pcf.offX
        const lz = pcf.leader.z + pcf.offZ
        const ld = Math.hypot(lx - e.x, lz - e.z)
        // Mates set off one after another and stop where they are, not in formation
        if (!pcf.trailing && ld > 2.4) {
          pcf.lag -= dt
          if (pcf.lag <= 0 || ld > 6) pcf.trailing = true
        } else if (pcf.trailing && ld < 0.8) {
          pcf.trailing = false
          pcf.lag = Math.random() * 1.8
        }
        if (pcf.trailing) {
          moveToward(lx, lz, ld > 6 ? 0.75 : 0.45, false)
        } else if (eAnim && !eAnim.locked()) {
          eAnim.play('idle')
        }
        continue
      }
      e.think -= dt
      if ((e.restT ?? 0) > 0) {
        e.restT = (e.restT ?? 0) - dt
        if (eAnim && !eAnim.locked()) eAnim.play('idle')
        continue
      }
      // Wild packs stroll their route: walk to the next waypoint, look around, move on
      const route = e.spawn?.route
      if (route && route.length > 0) {
        if (e.routeI === undefined) e.routeI = Math.floor(Math.random() * route.length)
        const [rx, rz] = route[e.routeI]
        const habit = wildHabit(e.type)
        if (Math.hypot(rx - e.x, rz - e.z) > 0.8 && e.think > 0) {
          moveToward(rx, rz, habit.pace, false)
        } else {
          // Arrived, or gave up on a blocked leg: `think` is the time allowed for the next one
          e.routeI = (e.routeI + 1 + Math.floor(Math.random() * 2)) % route.length
          e.restT = habit.rest[0] + Math.random() * (habit.rest[1] - habit.rest[0])
          e.think = 14
        }
        continue
      }
      if (e.think <= 0) {
        const ang = Math.random() * Math.PI * 2
        const rad = e.patrolR * (0.35 + Math.random() * 0.65)
        ctx.enemyPosScratch.set(e.homeX + Math.cos(ang) * rad, 0, e.homeZ + Math.sin(ang) * rad)
        settleOnGround(ctx.enemyPosScratch, e.r + 0.25, ctx.river, ctx.worldObstacles, collisionOpts)
        e.patrolTx = ctx.enemyPosScratch.x
        e.patrolTz = ctx.enemyPosScratch.z
        e.think = 1.6 + Math.random() * 2.8
      }
      const pd = Math.hypot(e.patrolTx - e.x, e.patrolTz - e.z)
      if (pd > 0.45) {
        moveToward(e.patrolTx, e.patrolTz, 0.42, false)
      } else if (eAnim && !eAnim.locked()) {
        eAnim.play('idle')
      }
    }
  }
}
