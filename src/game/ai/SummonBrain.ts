import * as THREE from 'three'
import { clearPath, currentWaypoint, requestPath } from '@/game/ai/pathfinding'
import { SKILL_TUNING, SUMMON_BEHAVIOUR as B } from '@/game/combat/skillTuning'
import { moveWithCollisions, settleOnGround } from '@/game/engine/collision'
import type { Ally, AllyHost } from '@/game/engine/AllyController'
import { getWalkableHeight } from '@/game/world/Heightmap'
import type { AnimController, EnemyEntity } from '@/game/types'

/**
 * How Nimbi and Mossback think. Every choice has two thresholds (start / stop) or a minimum time, so
 * nobody flips between two decisions on the edge of a range.
 *
 * - Follow: each summon owns a place in a formation that trails the player's direction of travel. It
 *   stays put until the player is well away, then trots back at a pace matched to the player's.
 * - Target: the foe the player last hit, then the current one, then whoever is after the player.
 *   Calm monsters are left alone.
 * - Nimbi (skirmisher): takes its own side of the foe, crouches, leaps, bites from where it landed and
 *   hops round to a new side. It only backs off from a blow that sweeps the
 *   ground around the foe, and not twice in a row.
 * - Mossback (guard): never strays from the player, lets taunted foes come, plants its feet and slams.
 */
type State = 'arrive' | 'follow' | 'chase' | 'crouch' | 'leap' | 'fight' | 'hop' | 'back' | 'land'

export interface SummonMind {
  state: State
  /** Seconds in this state */
  t: number
  target: EnemyEntity | null
  think: number
  /** Place in the formation; stays with the summon for life */
  slot: number
  /** Which side of the foe it holds, as a world angle */
  angle: number
  moving: boolean
  speed: number
  rest: number
  bites: number
  leapCd: number
  dodgeCd: number
  /** Seconds until the swing in progress connects; -1 when none is */
  contact: number
  fromX: number
  fromZ: number
  fromAngle: number
  airborne: boolean
}

export const newMind = (slot: number, target: EnemyEntity | null): SummonMind => ({
  state: 'arrive', t: 0, target, think: 0, slot, angle: 0, moving: false, speed: 0, rest: 0, bites: 0,
  leapCd: 0, dodgeCd: 0, contact: -1, fromX: 0, fromZ: 0, fromAngle: 0, airborne: false,
})

const TAU = Math.PI * 2
const wrap = (a: number) => a - TAU * Math.round(a / TAU)
/** A blow that hits everything around the foe, not one it aims at somebody */
const sweeping = (e: EnemyEntity) => e.aiState === 'windup' && !!e.pendingAtk && e.pendingAtk.kind !== 'melee' && e.pendingAtk.kind !== 'ranged'
const isCalm = (e: EnemyEntity) => e.aiState === 'patrol' || e.aiState === 'return'
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z)

export function turnToward(a: Ally, yaw: number, rate: number, dt: number): void {
  a.mesh.rotation.y += wrap(yaw - a.mesh.rotation.y) * (1 - Math.exp(-rate * dt))
}

export interface BrainHooks {
  strike: (e: EnemyEntity, mul: number, poise: number) => void
  slam: (a: Ally) => void
  /** `calmToo`: also wakes monsters that are minding their own business */
  taunt: (a: Ally, radius: number, sec: number, calmToo: boolean) => void
  tauntedBy: (e: EnemyEntity) => Ally | null
}

export class SummonBrain {
  private readonly scratch = new THREE.Vector3()
  private readonly lastPlayer = new THREE.Vector3(NaN, 0, 0)
  /** The way the player has been travelling, and how fast */
  private heading = 0
  private playerSpeed = 0

  constructor(
    private readonly host: AllyHost,
    private readonly list: readonly Ally[],
    private readonly hooks: BrainHooks,
  ) {}

  /** The lowest formation place nobody of this kind holds. */
  freeSlot(kind: Ally['kind']): number {
    let slot = 0
    while (this.list.some((a) => !a.gone && a.kind === kind && a.mind?.slot === slot)) slot++
    return slot
  }

  /** Once per frame, before the summons. */
  observePlayer(dt: number): void {
    const p = this.host.playerPos
    const dx = p.x - this.lastPlayer.x
    const dz = p.z - this.lastPlayer.z
    this.lastPlayer.copy(p)
    const moved = Math.hypot(dx, dz)
    // first frame, a pause, or a teleport
    if (!(moved < 3) || dt <= 0) return
    this.playerSpeed += (moved / dt - this.playerSpeed) * (1 - Math.exp(-10 * dt))
    if (moved / dt > 1.5) this.heading += wrap(Math.atan2(dx, dz) - this.heading) * (1 - Math.exp(-5 * dt))
  }

  step(a: Ally, focus: EnemyEntity | null, dt: number, haste: number): void {
    const m = a.mind
    if (!m) return
    const anim = a.mesh.userData.anim as AnimController | undefined
    m.t += dt
    m.leapCd = Math.max(0, m.leapCd - dt)
    m.dodgeCd = Math.max(0, m.dodgeCd - dt)
    if (a.lift > 0 && a.kind === 'mossback') {
      m.airborne = true
      anim?.play('fall')
      return
    }
    this.recallIfLost(a, m)
    if (m.state !== 'arrive' && m.state !== 'land') this.think(a, m, focus, dt)
    if (a.kind === 'nimbi') this.nimbi(a, m, dt, haste, anim)
    else this.mossback(a, m, dt, haste, anim)
    this.makeRoom(a, m, dt)
  }

  private go(m: SummonMind, state: State): void {
    m.state = state
    m.t = 0
    m.moving = false
  }

  // --- Whom to fight --------------------------------------------------------------------------------

  private think(a: Ally, m: SummonMind, focus: EnemyEntity | null, dt: number): void {
    const p = this.host.playerPos
    const zone = a.kind === 'nimbi' ? B.nimbi : B.moss
    const usable = (e: EnemyEntity | null, range: number): e is EnemyEntity => !!e && !e.dead && e.mesh.visible && dist(e, p) <= range + e.r
    if (m.target && !usable(m.target, zone.drop)) {
      m.target = null
      m.think = 0
    }
    m.think -= dt
    // a leap or hop in progress is finished first
    if (m.think > 0 || m.state === 'leap' || m.state === 'hop') return
    m.think = 0.25
    let next: EnemyEntity | null = null
    if (a.kind === 'nimbi') {
      next = usable(focus, zone.notice) ? focus : m.target
    } else if (m.target && dist(m.target, a) < B.moss.near + m.target.r) {
      // the guard stays with whoever is already on him
      next = m.target
    }
    if (!next) {
      let best = Infinity
      for (const e of this.host.enemies) {
        if (isCalm(e) || !usable(e, zone.notice)) continue
        // whoever is closest to the player is the threat; the guard's own prisoners can wait
        const d = dist(e, p) + dist(e, a) * 0.25 + (e === m.target ? -1.5 : 0)
        if (d < best) {
          best = d
          next = e
        }
      }
    }
    if (!next && a.kind === 'mossback' && usable(focus, zone.notice)) next = focus
    if (next === m.target) return
    m.target = next
    m.bites = 0
    m.contact = -1
    if (next) m.angle = this.pickSide(a, next, Math.atan2(a.x - next.x, a.z - next.z))
  }

  /** The free side of a foe closest to `from`: pack mates spread around it instead of stacking up. */
  private pickSide(a: Ally, foe: EnemyEntity, from: number): number {
    let best = from
    let bestScore = -Infinity
    for (let i = 0; i < 9; i++) {
      const angle = from + Math.ceil(i / 2) * 0.7 * (i % 2 ? 1 : -1)
      let gap = Math.PI
      for (const o of this.list) {
        if (o === a || o.gone || !o.mind || o.mind.target !== foe) continue
        const theirs = o.kind === 'mossback' ? Math.atan2(o.x - foe.x, o.z - foe.z) : o.mind.angle
        gap = Math.min(gap, Math.abs(wrap(theirs - angle)))
      }
      const score = Math.min(gap, 1.7) * 2 - Math.abs(angle - from) * 0.6
      if (score > bestScore) {
        bestScore = score
        best = angle
      }
    }
    return wrap(best)
  }

  // --- Nimbi ----------------------------------------------------------------------------------------

  private nimbi(a: Ally, m: SummonMind, dt: number, haste: number, anim?: AnimController): void {
    const T = SKILL_TUNING.summoner.nimbi
    const N = B.nimbi
    const foe = m.target
    if (m.state === 'arrive') {
      const k = Math.min(1, m.t / N.arrive)
      anim?.play('leap')
      a.lift = Math.sin(k * Math.PI) * 0.8
      this.shove(a, Math.sin(a.mesh.rotation.y) * 4 * dt, Math.cos(a.mesh.rotation.y) * 4 * dt)
      if (k < 1) return
      a.lift = 0
      if (foe) m.angle = this.pickSide(a, foe, Math.atan2(a.x - foe.x, a.z - foe.z))
      this.go(m, foe ? 'chase' : 'follow')
      return
    }
    if (!foe) {
      a.lift = 0
      if (m.state !== 'follow') this.go(m, 'follow')
      this.follow(a, m, dt, anim)
      return
    }
    if (m.state === 'follow') this.go(m, 'chase')

    const touch = foe.r + N.touch
    const d = dist(a, foe)
    const toFoe = Math.atan2(foe.x - a.x, foe.z - a.z)

    // The bite in progress lands on its contact frame
    if (m.contact >= 0) {
      m.contact -= dt
      if (m.contact < 0 && d < touch + 1.6) this.bite(foe, T.biteMul, 6, 6)
    }

    if (m.state === 'chase') {
      const near = d <= foe.r + N.leapMax
      if (near && d > foe.r + N.leapMin && m.leapCd <= 0) {
        this.go(m, 'crouch')
        return
      }
      if (d <= touch + 0.25) {
        this.go(m, 'fight')
        return
      }
      const gx = foe.x + Math.sin(m.angle) * touch
      const gz = foe.z + Math.cos(m.angle) * touch
      // run at the foe first, then peel off to its own side
      const aside = Math.min(1, Math.max(0, 1 - (d - touch) / 5))
      this.run(a, m, foe.x + (gx - foe.x) * aside, foe.z + (gz - foe.z) * aside, a.pounced ? N.run : N.rush, dt, anim)
      return
    }
    if (m.state === 'crouch') {
      anim?.play('crouch')
      turnToward(a, toFoe, 20, dt)
      if (m.t * haste < N.crouch) return
      this.go(m, 'leap')
      m.fromX = a.x
      m.fromZ = a.z
      m.angle = this.pickSide(a, foe, Math.atan2(a.x - foe.x, a.z - foe.z))
      return
    }
    if (m.state === 'leap') {
      const k = Math.min(1, m.t / N.leap)
      anim?.play('leap')
      turnToward(a, toFoe, 20, dt)
      a.lift = Math.sin(k * Math.PI) * N.leapHeight
      const gx = foe.x + Math.sin(m.angle) * touch
      const gz = foe.z + Math.cos(m.angle) * touch
      this.shove(a, m.fromX + (gx - m.fromX) * k - a.x, m.fromZ + (gz - m.fromZ) * k - a.z)
      if (k < 1) return
      a.lift = 0
      m.leapCd = N.leapEvery
      if (dist(a, foe) < touch + 1.2) {
        this.bite(foe, a.pounced ? T.biteMul : T.pounceMul, a.pounced ? 6 : 24, a.pounced ? 6 : 12)
        a.pounced = true
        a.atkCd = T.every
      }
      this.go(m, 'fight')
      return
    }
    if (m.state === 'back') {
      // Clear of a heavy blow: wait it out, facing the foe, then leap back in
      const k = Math.min(1, m.t / N.hop)
      a.lift = Math.sin(k * Math.PI) * 0.45
      anim?.play(k < 1 ? 'leap' : 'crouch')
      turnToward(a, toFoe, 16, dt)
      if (k < 1) this.shove(a, (-Math.sin(toFoe) * N.backOff * dt) / N.hop, (-Math.cos(toFoe) * N.backOff * dt) / N.hop)
      else if (foe.aiState !== 'windup' || m.t > 1.6) {
        m.leapCd = 0
        this.go(m, d > foe.r + N.leapMin ? 'crouch' : 'chase')
      }
      return
    }
    if (m.state === 'hop') {
      // Round the foe at arm's length, never away from it
      const k = Math.min(1, m.t / N.hop)
      a.lift = Math.sin(k * Math.PI) * 0.4
      anim?.play('leap')
      turnToward(a, toFoe, 16, dt)
      const at = m.fromAngle + wrap(m.angle - m.fromAngle) * k
      this.shove(a, foe.x + Math.sin(at) * touch - a.x, foe.z + Math.cos(at) * touch - a.z, 14 * dt)
      if (k >= 1) {
        a.lift = 0
        this.go(m, 'fight')
      }
      return
    }

    // fight: planted beside the foe, biting on the beat
    a.lift = 0
    if (m.dodgeCd <= 0 && m.contact < 0 && sweeping(foe)) {
      m.dodgeCd = N.dodgeEvery
      this.go(m, 'back')
      return
    }
    if (d > touch + N.slack + 2) {
      this.go(m, 'chase')
      return
    }
    if (d > touch + N.slack) m.moving = true
    else if (d <= touch + 0.12) m.moving = false
    if (m.moving) this.run(a, m, foe.x, foe.z, Math.min(N.run, 3 + (d - touch) * 6), dt, m.contact < 0 ? anim : undefined)
    else {
      m.speed = 0
      if (m.contact < 0 && anim?.current() !== 'melee') anim?.play('ready')
    }
    turnToward(a, toFoe, 16, dt)
    if (a.atkCd > 0 || m.contact >= 0) return
    if (m.bites >= N.bitesPerSide) {
      m.bites = 0
      m.fromAngle = Math.atan2(a.x - foe.x, a.z - foe.z)
      m.angle = this.pickSide(a, foe, m.fromAngle + (Math.random() < 0.5 ? 1.2 : -1.2))
      this.go(m, 'hop')
      return
    }
    m.bites++
    a.atkCd = T.every
    m.contact = N.biteContact
    anim?.play('melee', { force: true })
  }

  private bite(foe: EnemyEntity, mul: number, poise: number, sparks: number): void {
    this.hooks.strike(foe, mul, poise)
    this.host.vfxManager.spawnSummonSparks(foe.x, getWalkableHeight(foe.x, foe.z) + 0.9, foe.z, sparks)
  }

  // --- Mossback -------------------------------------------------------------------------------------

  private mossback(a: Ally, m: SummonMind, dt: number, haste: number, anim?: AnimController): void {
    const T = SKILL_TUNING.summoner.moss
    const M = B.moss
    if (m.airborne || m.state === 'arrive') {
      m.airborne = false
      this.go(m, 'land')
      anim?.play('land', { force: true })
    }
    if (m.state === 'land') {
      // Gets up from the landing, beats its chest: everyone near turns on it
      if (m.t < M.land) return
      if (a.tauntCd <= 0) {
        a.tauntCd = M.tauntEvery
        this.hooks.taunt(a, T.taunt, M.tauntSec, true)
        anim?.play('roar', { force: true })
      }
      if (m.t < M.land + M.roar) return
      this.go(m, 'follow')
    }
    if (a.tauntCd <= 0) {
      a.tauntCd = M.tauntEvery
      this.hooks.taunt(a, T.taunt, M.tauntSec, false)
    }

    if (m.contact >= 0) {
      if (m.target) turnToward(a, Math.atan2(m.target.x - a.x, m.target.z - a.z), 5, dt)
      m.contact -= dt
      if (m.contact < 0) this.hooks.slam(a)
      return
    }
    if (anim?.current() === 'melee_axe') return // fists still on the ground

    const foe = m.target
    if (!foe) {
      if (m.state !== 'follow') this.go(m, 'follow')
      this.follow(a, m, dt, anim)
      return
    }
    if (m.state !== 'fight') this.go(m, 'fight')
    const reach = T.slamRadius - 0.7 + foe.r
    const d = dist(a, foe)
    turnToward(a, Math.atan2(foe.x - a.x, foe.z - a.z), 6, dt)
    // A taunted foe walks to him: hold the line rather than run past the player to meet it
    const coming = this.hooks.tauntedBy(foe) === a && d < reach + M.wait && foe.preferredRange <= 0
    if (d > reach + 1 && !(coming && m.rest < M.patience)) m.moving = true
    else if (d <= reach - 0.2) m.moving = false
    m.rest = m.moving || d <= reach ? 0 : m.rest + dt
    if (m.moving) this.run(a, m, foe.x, foe.z, M.walk, dt, anim)
    else {
      m.speed = 0
      anim?.play('ready')
    }
    if (d <= reach + 0.3 && a.atkCd <= 0) {
      a.atkCd = T.every
      m.contact = M.slamContact / Math.min(haste, 1.2)
      m.moving = false
      anim?.play('melee_axe', { force: true })
    }
  }

  // --- Moving ---------------------------------------------------------------------------------------

  private follow(a: Ally, m: SummonMind, dt: number, anim?: AnimController): void {
    const F = a.kind === 'nimbi' ? B.nimbi : B.moss
    const p = this.host.playerPos
    const [side, back] = F.places[m.slot % F.places.length]
    const s = Math.sin(this.heading)
    const c = Math.cos(this.heading)
    const gx = p.x + c * side - s * back
    const gz = p.z - s * side - c * back
    const off = Math.hypot(gx - a.x, gz - a.z)
    if (off > F.stray) m.moving = true
    else if (off < 0.35 && this.playerSpeed < 1) m.moving = false
    if (m.moving) {
      m.rest = 0
      // keeps the player's pace, faster the further it lags, and eases into its place
      this.run(a, m, gx, gz, Math.min(F.followMax, this.playerSpeed * 0.95 + off * 2.6 + 0.5), dt, anim)
      return
    }
    m.speed = 0
    m.rest += dt
    turnToward(a, this.heading, 4, dt)
    anim?.play(a.kind === 'nimbi' && m.rest > B.nimbi.sitAfter ? 'sit' : 'idle')
  }

  /** One frame of running toward a point, with acceleration, a turning body and a matching gait. */
  private run(a: Ally, m: SummonMind, gx: number, gz: number, speed: number, dt: number, anim?: AnimController): void {
    m.speed += Math.max(-40 * dt, Math.min(28 * dt, speed - m.speed))
    const left = Math.hypot(gx - a.x, gz - a.z)
    if (left < 0.05) return
    const px = a.x
    const pz = a.z
    this.steer(a, gx, gz, left, Math.min(m.speed * dt, left))
    const mx = a.x - px
    const mz = a.z - pz
    const moved = Math.hypot(mx, mz)
    if (moved > 0.002) turnToward(a, Math.atan2(mx, mz), a.kind === 'nimbi' ? 12 : 7, dt)
    const real = moved / Math.max(dt, 1e-4)
    const gait = a.kind === 'nimbi' ? 9 : 6
    anim?.play(real < 0.4 ? (m.target ? 'ready' : 'idle') : real < gait * 0.5 ? 'walk' : 'sprint', { speed: Math.min(1.5, Math.max(0.5, real / gait)) })
  }

  /** Nudges it off the player and off its pack mates while it stands or strolls. */
  private makeRoom(a: Ally, m: SummonMind, dt: number): void {
    if (m.state === 'leap' || m.state === 'arrive' || a.lift > 0) return
    let px = 0
    let pz = 0
    const push = (x: number, z: number, room: number) => {
      const dx = a.x - x
      const dz = a.z - z
      const d = Math.hypot(dx, dz)
      if (d >= room) return
      const k = (room - d) / Math.max(d, 0.01)
      px += d < 0.01 ? room : dx * k
      pz += dz * k
    }
    const p = this.host.playerPos
    push(p.x, p.z, a.r + 0.45)
    // a foe on its way to the player shoulders past rather than walking through
    if (m.target) push(m.target.x, m.target.z, m.target.r + a.r * (a.kind === 'nimbi' ? 0.9 : 0.6))
    for (const o of this.list) if (o !== a && !o.gone && o.mind) push(o.x, o.z, (a.r + o.r) * 0.85)
    if (px || pz) this.shove(a, px, pz, (a.kind === 'nimbi' ? 5 : 2) * dt)
  }

  /** Moves by an offset, at most `max` far, stopping at walls and cliffs. */
  private shove(a: Ally, dx: number, dz: number, max = Infinity): void {
    const d = Math.hypot(dx, dz)
    const k = d > max ? max / d : 1
    this.scratch.set(a.x, 0, a.z)
    moveWithCollisions(this.scratch, dx * k, dz * k, a.r * 0.6, this.host.river, this.host.worldObstacles, { obstacleGrid: this.host.obstacleGrid })
    a.x = this.scratch.x
    a.z = this.scratch.z
  }

  private recallIfLost(a: Ally, m: SummonMind): void {
    const p = this.host.playerPos
    if (dist(a, p) <= B.recall) return
    const fx = this.host.vfxManager
    fx.spawnSummonSparks(a.x, getWalkableHeight(a.x, a.z) + 0.6, a.z, 8)
    const [side, back] = (a.kind === 'nimbi' ? B.nimbi : B.moss).places[m.slot % 3] ?? [1.5, 1.5]
    this.scratch.set(p.x + Math.cos(this.heading) * side - Math.sin(this.heading) * back, 0, p.z - Math.sin(this.heading) * side - Math.cos(this.heading) * back)
    settleOnGround(this.scratch, a.r, this.host.river, this.host.worldObstacles, { obstacleGrid: this.host.obstacleGrid })
    a.x = this.scratch.x
    a.z = this.scratch.z
    if (a.kind === 'nimbi') a.lift = 0
    clearPath(a)
    a.avoidTimer = 0
    a.stuckTimer = 0
    m.target = null
    m.contact = -1
    this.go(m, 'follow')
    fx.spawnSummonSparks(a.x, getWalkableHeight(a.x, a.z) + 0.6, a.z, 10)
  }

  /** Local obstacle steering with a grid A* fallback, as AiController does for monsters. */
  private steer(a: Ally, goalX: number, goalZ: number, left: number, reach: number): void {
    const prevX = a.x
    const prevZ = a.z
    const nowMs = performance.now()
    const wp = currentWaypoint(a, nowMs, prevX, prevZ, goalX, goalZ)
    const dx = (wp ? wp.x : goalX) - prevX
    const dz = (wp ? wp.z : goalZ) - prevZ
    const d = wp ? Math.hypot(dx, dz) : left
    const step = Math.min(reach, d)
    if (d < 0.02 || step <= 0.0001) return
    const dirX = dx / d
    const dirZ = dz / d
    const trySteer = (angle: number): { x: number; z: number; moved: number } => {
      const cs = Math.cos(angle)
      const sn = Math.sin(angle)
      this.scratch.set(prevX, 0, prevZ)
      moveWithCollisions(this.scratch, (dirX * cs - dirZ * sn) * step, (dirX * sn + dirZ * cs) * step, a.r * 0.6, this.host.river, this.host.worldObstacles, { obstacleGrid: this.host.obstacleGrid })
      return { x: this.scratch.x, z: this.scratch.z, moved: Math.hypot(this.scratch.x - prevX, this.scratch.z - prevZ) }
    }
    const side: 1 | -1 = a.avoidSide ?? (a.kind === 'nimbi' ? 1 : -1)
    const avoiding = (a.avoidTimer ?? 0) > 0
    let chosen = trySteer(avoiding ? side * 1.08 : 0)
    const sec = step / Math.max(a.mind?.speed ?? 1, 0.1)
    if (avoiding) a.avoidTimer = Math.max(0, (a.avoidTimer ?? 0) - sec)

    if (step > 0.01 && chosen.moved < step * 0.48) {
      let best = chosen
      let bestSide = side
      for (const angle of [side * 1.15, -side * 1.15, side * 1.85, -side * 1.85]) {
        const cand = trySteer(angle)
        if (cand.moved > best.moved + 0.004) {
          best = cand
          bestSide = angle >= 0 ? 1 : -1
        }
      }
      if (best !== chosen) {
        chosen = best
        a.avoidSide = bestSide
        a.avoidTimer = 0.65
      }
    }
    // Stalled for a while: ask for a route around the cliff or water
    if (step > 0.01 && chosen.moved < step * 0.25) {
      a.stuckTimer = (a.stuckTimer ?? 0) + sec
      if (a.stuckTimer >= 0.28) {
        a.stuckTimer = 0
        const routed = requestPath(a, nowMs, prevX, prevZ, goalX, goalZ)
        a.avoidTimer = routed ? 0 : 0.65
        if (!routed) a.avoidSide = side === 1 ? -1 : 1
      }
    } else a.stuckTimer = 0
    a.x = chosen.x
    a.z = chosen.z
  }
}
