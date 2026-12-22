import * as THREE from 'three'
import type { SoundId } from '@/game/audio/bank'
import { SKILL_TUNING } from '@/game/combat/skillTuning'
import { applyStatusToEnemy, hasEnemyStatus } from '@/game/combat/StatusSystem'
import { AllyController, type Ally, type AllyHost } from '@/game/engine/AllyController'
import { addRage, applyHitToEnemy, distanceToSegment, getSkillPower, type CombatHost } from '@/game/engine/CombatController'
import { getSharedBasicMaterial, getSharedCylinderGeometry, getSharedSphereGeometry } from '@/game/rendering/sharedGpuResources'
import { CHAIN_FLY_SEC, EMBER_WAVES } from '@/game/rendering/vfx/BerserkerSkillVfx'
import { updateStylizedMixer } from '@/game/rendering/style/chibiRig'
import { getWalkableHeight } from '@/game/world/Heightmap'
import type { AnimController, ClassId, EnemyEntity, ProjectileEntity, ProjectileStyle, StatusEffectKind } from '@/game/types'

/** What one key press resolved to: where from, where to, and how hard it hits. */
export interface SkillCast {
  slot: 0 | 1 | 2
  px: number
  pz: number
  /** Distance to the aim point */
  len: number
  dirX: number
  dirZ: number
  yaw: number
  /** Rank and Skill DMG multiplier */
  power: number
  poise: number
  forceCrit: boolean
  atk: number
}

interface StrikeOpts {
  poise?: number
  crit?: boolean
  /** Knocks the target away from the player */
  push?: boolean
  /** A repeating tick: no camera shake or hit stop */
  quiet?: boolean
  status?: Array<{ kind: StatusEffectKind; dur: number; dps?: number }>
}

interface Ghost {
  body: THREE.Group
  x: number
  z: number
  vx: number
  vz: number
  age: number
  sec: number
}

type Inside = (e: EnemyEntity) => boolean

interface Task {
  wait: number
  every: number
  runs: number
  fn: (i: number) => void
  i: number
}

const circle = (x: number, z: number, r: number): Inside => (e) => Math.hypot(e.x - x, e.z - z) <= r + e.r
const lane = (ax: number, az: number, bx: number, bz: number, half: number): Inside => (e) =>
  distanceToSegment(e.x, e.z, ax, az, bx, bz) <= half + e.r

const ground = (x: number, z: number, lift = 0) => new THREE.Vector3(x, getWalkableHeight(x, z) + lift, z)

/**
 * Plays out the Berserker, Mage, Ranger, Assassin and Summoner skills (the Knight's live in
 * CombatController with the Sunwall / Heavenfall state). Everything runs on game time, so pausing
 * or hit stop never desyncs a skill. Effects here reuse the stock VFX until each skill gets its own.
 */
export class ClassSkills {
  readonly allies: AllyController
  private tasks: Task[] = []
  /** Second buffer for `tasks`: swapped each step so no array is allocated per frame. */
  private spareTasks: Task[] = []
  /** Berserker: the lava line left by Worldsplitter */
  private fissure: { ax: number; az: number; bx: number; bz: number; left: number } | null = null
  /** Berserker: fire waves in flight during Blood Howl */
  private readonly waves = Array.from({ length: EMBER_WAVES }, () => ({
    x: 0, z: 0, y: 0, yaw: 0, roll: 0, size: 1, age: 0, fade: 1, left: 0, heals: 0, hit: new Set<EnemyEntity>(),
  }))
  /** Ranger: the hawk's mark */
  private mark: { e: EnemyEntity; left: number } | null = null
  /** Ranger: Hawk Vault has the next Talon Shot ready */
  private drawn = false
  /** Mage: comets in flight, watched for the mirror and the frost they leave */
  private lances: Array<{ p: ProjectileEntity; yaw: number; power: number; wake: number; flown: number; tail: number; split: boolean }> = []
  /** Mage: where Falling Sky is about to land is resolved against the living mirror */
  private mirror: Ally | null = null
  private shadow: { ally: Ally; swapped: boolean } | null = null
  /** Assassin: Thousand Cuts is playing and the hero is out of sight */
  vanished = false
  /** Assassin: shadow bodies flashing past, each for a fraction of a second */
  private ghosts: Ghost[] = []
  /** Assassin: seconds left of the shadow's own dash; it copies nothing meanwhile */
  private shadowPace = 0
  /** Assassin: a hit that comes from the shadow, so it is judged from where the shadow stands */
  private hitFrom: { x: number; z: number } | null = null
  /** A summon is dealing this hit, so it must not become the player's focus target */
  private allyHit = false

  constructor(
    private readonly host: CombatHost,
    allyHost: AllyHost,
  ) {
    const strike = (e: EnemyEntity, mul: number, poise: number) => {
      this.allyHit = true
      this.strike(this.summonCast(), e, mul, { poise, quiet: true })
      this.allyHit = false
    }
    const bite = (e: EnemyEntity, mul: number, poise: number) => {
      host.audio.play('summon_nimbi_bite', { x: e.x, z: e.z })
      strike(e, mul, poise)
    }
    this.allies = new AllyController(allyHost, bite, (a) => {
      const T = SKILL_TUNING.summoner.moss
      host.audio.play('summon_moss_slam', { x: a.x, z: a.z })
      host.vfxManager.spawnShockwave(ground(a.x, a.z), T.slamRadius, 0x4ade80, 0.4)
      host.vfxManager.spawnEarthshatter(ground(a.x, a.z), T.slamRadius * 0.6)
      host.vfxManager.spawnLeafBurst(a.x, getWalkableHeight(a.x, a.z) + 0.5, a.z, 8, 6)
      for (const e of host.enemies) if (!e.dead && circle(a.x, a.z, T.slamRadius)(e)) strike(e, T.slamMul, 20)
    })
  }

  // ---------------------------------------------------------------------------------------------
  // Hooks for the engine and the damage code
  // ---------------------------------------------------------------------------------------------

  step(dt: number): void {
    const { state } = this.host
    if (state.dying) {
      this.reset()
      return
    }
    if (state.classId === 'barbarian') {
      this.host.vfxManager.syncRageAura(this.host.playerGroup, state.warCryTime > 0, state.berserkTime > 0)
    }
    if (this.fissure && (this.fissure.left -= dt) <= 0) this.fissure = null
    this.stepWaves(dt)
    this.stepMark(dt)
    if (this.mirror?.gone) this.mirror = null
    if (state.classId === 'rogue') this.stepShadow(dt)
    if (state.classId === 'mage') this.stepStars(dt)
    if (state.classId === 'knight') this.host.vfxManager.syncValor(this.host.playerGroup, state.comboPoints, dt)

    // Tasks may queue more tasks: those start next frame
    const due = this.tasks
    this.tasks = this.spareTasks
    for (const t of due) {
      t.wait -= dt
      while (t.wait <= 0 && t.runs > 0) {
        t.runs -= 1
        t.wait += t.every
        t.fn(t.i++)
      }
      if (t.runs > 0) this.tasks.push(t)
    }
    due.length = 0
    this.spareTasks = due
    this.allies.step(dt)
    this.syncHud()
  }

  /** Death, class change or leaving the world: nothing carries over. */
  reset(): void {
    this.tasks.length = 0
    this.fissure = null
    this.host.vfxManager.clearBerserker()
    this.host.vfxManager.clearKnight()
    for (const w of this.waves) w.left = 0
    this.mark = null
    this.drawn = false
    this.host.vfxManager.clearRanger()
    this.mirror = null
    this.shadow = null
    this.shadowPace = 0
    this.hitFrom = null
    if (this.vanished) {
      this.vanished = false
      this.host.setPlayerHidden(false)
    }
    for (const g of this.ghosts) this.allies.returnGhost(g.body)
    this.ghosts.length = 0
    this.host.vfxManager.clearAssassin()
    this.lances.length = 0
    this.host.vfxManager.clearMage()
    this.host.vfxManager.clearSummon()
    this.allies.clear()
    this.syncHud()
  }

  /** Extra damage taken by this enemy from the player. */
  bonusAgainst(e: EnemyEntity): number {
    return this.mark?.e === e ? SKILL_TUNING.ranger.vault.markBonus : 0
  }

  noteHit(e: EnemyEntity): void {
    if (!this.allyHit) this.allies.focus = e
  }

  private syncHud(): void {
    const { state } = this.host
    const recast =
      state.classId === 'knight' && state.shieldTime > 0
        ? 'BURST'
        : state.classId === 'rogue' && this.shadow && !this.shadow.swapped
          ? 'SWAP'
          : state.classId === 'barbarian' && this.fissure && state.skillCds[1] <= 0
            ? 'ERUPT'
            : null
    const summons = this.allies.count('nimbi')
    if (state.skillRecast === recast && state.summonCount === summons) return
    state.skillRecast = recast
    state.summonCount = summons
    this.host.emit()
  }

  // ---------------------------------------------------------------------------------------------
  // Shared pieces
  // ---------------------------------------------------------------------------------------------

  /** Runs on game time; dropped if the player dies first. */
  after(sec: number, fn: () => void): void {
    this.tasks.push({ wait: sec, every: 0, runs: 1, fn, i: 0 })
  }

  private repeat(count: number, every: number, first: number, fn: (i: number) => void): void {
    this.tasks.push({ wait: first, every, runs: count, fn, i: 0 })
  }

  private strike(c: SkillCast, e: EnemyEntity, mul: number, o: StrikeOpts = {}): void {
    applyHitToEnemy(this.host, e, mul * c.power, o.push ?? false, o.crit ?? c.forceCrit, (o.poise ?? 28) * c.poise, o.quiet)
    if (e.dead || !o.status) return
    for (const s of o.status) {
      applyStatusToEnemy(e, s.kind, s.dur, { dps: s.dps })
      if (!o.quiet) this.host.vfxManager.spawnStatusTick(ground(e.x, e.z), s.kind)
    }
  }

  private strikeAll(c: SkillCast, inside: Inside, mul: number, o?: StrikeOpts): number {
    let n = 0
    for (const e of this.host.enemies) {
      if (e.dead || !inside(e)) continue
      this.strike(c, e, mul, o)
      n++
    }
    return n
  }

  /** Summons always hit with the player's current rank and gear. */
  private summonCast(): SkillCast {
    const p = this.host.playerGroup.position
    return { slot: 0, px: p.x, pz: p.z, len: 1, dirX: 0, dirZ: 1, yaw: 0, atk: 0, forceCrit: false, ...getSkillPower(this.host.state) }
  }

  private impact(shake: number, stop = 0, sound?: SoundId): void {
    this.host.triggerCamShake(shake)
    this.host.hitStopTimer = Math.max(this.host.hitStopTimer, stop)
    if (sound) this.host.audio.play(sound)
  }

  // ---------------------------------------------------------------------------------------------
  // Casting
  // ---------------------------------------------------------------------------------------------

  /** A second press of a skill that is still up. Returns true when it used the key press. */
  recast(slot: 0 | 1 | 2): boolean {
    if (this.host.state.classId !== 'rogue' || slot !== 1 || !this.shadow || this.shadow.swapped) return false
    this.swapWithShadow()
    return true
  }

  cast(classId: ClassId, c: SkillCast): void {
    const kits: Partial<Record<ClassId, Array<(c: SkillCast) => void>>> = {
      barbarian: [this.hellChain, this.bloodHowl, this.worldsplitter],
      mage: [this.cometLance, this.mirrorRift, this.fallingSky],
      ranger: [this.galeVolley, this.hawkVault, this.stormwing],
      rogue: [this.moonFang, this.shadowSwap, this.thousandCuts],
      summoner: [this.nimbiCall, this.mossGuard, this.astraeonDescends],
    }
    kits[classId]?.[c.slot].call(this, c)
  }

  // --- Knight: Valor and the light behind his sword (Q / E / R are in CombatController) ----------

  gainValor(): void {
    const { state } = this.host
    if (state.classId !== 'knight' || state.level < 5) return
    const n = Math.min(SKILL_TUNING.knight.valor.max, state.comboPoints + 1)
    if (n === state.comboPoints) return
    state.comboPoints = n
    this.host.emit()
  }

  takeValor(): number {
    const { state } = this.host
    const n = state.comboPoints
    state.comboPoints = 0
    return n
  }

  /** The blow has landed. The third one runs on through the ground and catches whoever the sword could not reach. */
  sunSwing(step: 0 | 1 | 2, reach: number, struck: EnemyEntity[]): void {
    if (step !== 2) return
    const T = SKILL_TUNING.knight.wave
    const { host } = this
    const { x, z } = host.playerGroup.position
    const yaw = host.playerGroup.rotation.y
    host.vfxManager.spawnBladeWave(ground(x, z), yaw, reach * 0.7, T.length)
    host.audio.play('knight_wave')
    const inLane = lane(x, z, x + Math.sin(yaw) * T.length, z + Math.cos(yaw) * T.length, T.halfWidth)
    let hits = struck.length
    for (const e of host.enemies) {
      if (e.dead || struck.includes(e) || !inLane(e)) continue
      applyHitToEnemy(host, e, T.mul, false, false, 14)
      hits++
    }
    if (hits) this.gainValor()
  }

  // --- Berserker: drag them in, bleed for power, break the ground ------------------------------

  private hellChain(c: SkillCast): void {
    const T = SKILL_TUNING.berserker.chain
    const { host } = this
    host.setPlayerAnim('melee_stab', { force: true, loop: false, lock: 0.36 })
    host.startSkillMotion({ dirX: c.dirX, dirZ: c.dirZ, distance: 0, duration: 0.5, trailColor: 0xf97316, faceYaw: c.yaw })
    host.vfxManager.spawnHellChain(host.playerGroup, c.yaw, T.reach)
    this.after(CHAIN_FLY_SEC, () => this.dragIn(c))
    const slamAt = CHAIN_FLY_SEC + 0.4
    this.after(slamAt - 0.26, () => {
      host.setPlayerAnim('melee_axe', { force: true, loop: false, lock: 0.5 })
      host.vfxManager.swingEmberAxe(host.playerGroup, c.yaw, 0.95, 0.26, -0.85)
    })
    this.after(slamAt, () => {
      const p = host.playerGroup.position
      const x = p.x + c.dirX * 1.6
      const z = p.z + c.dirZ * 1.6
      host.vfxManager.spawnEmberSlam(ground(x, z), T.slamRadius)
      this.impact(0.45, 0.07, 'berserk_slam')
      this.strikeAll(c, circle(x, z, T.slamRadius), T.slamMul, {
        push: true,
        poise: 40,
        status: [{ kind: 'burn', dur: T.burnSec, dps: c.atk * T.burnDps }],
      })
    })
  }

  /** The hook has reached full length: hit the lane, drag the light ones, fly to the heavy ones. */
  private dragIn(c: SkillCast): void {
    const T = SKILL_TUNING.berserker.chain
    const { host } = this
    const { x: px, z: pz } = host.playerGroup.position
    let anchor: EnemyEntity | null = null
    let dragged: EnemyEntity | null = null
    let far = 0
    const inLane = lane(px, pz, px + c.dirX * T.reach, pz + c.dirZ * T.reach, T.halfWidth)
    for (const e of host.enemies) {
      if (e.dead || !inLane(e)) continue
      this.strike(c, e, T.mul, { poise: 24 })
      if (e.dead) continue
      if (e.role === 'boss' || e.poise >= 0.95) {
        anchor ??= e
        continue
      }
      // Knockback velocity decays at 10/s, so 10x the gap lands them in front of the axe
      const dist = Math.hypot(e.x - px, e.z - pz)
      const gap = Math.max(0, dist - 2)
      const back = Math.atan2(px - e.x, pz - e.z)
      e.motion = null
      e.kbX = Math.sin(back) * gap * 10
      e.kbZ = Math.cos(back) * gap * 10
      applyStatusToEnemy(e, 'stun', T.stun)
      if (!dragged || dist > far) {
        dragged = e
        far = dist
      }
    }
    host.vfxManager.biteHellChain(dragged ?? anchor)
    if (dragged ?? anchor) host.audio.play('berserk_chain_bite')
    if (dragged || anchor) host.triggerCamShake(0.18)
    if (!anchor || dragged) return
    const d = Math.hypot(anchor.x - px, anchor.z - pz) || 1
    host.startSkillMotion({
      dirX: (anchor.x - px) / d,
      dirZ: (anchor.z - pz) / d,
      distance: Math.max(0, d - anchor.r - 1.8),
      duration: 0.28,
      jumpHeight: 0.6,
      trailColor: 0xf97316,
      faceYaw: c.yaw,
    })
  }

  /** Blood Howl: a basic swing sends this ahead. The third swing of the combo throws a bigger one. */
  throwEmberWave(step: 0 | 1 | 2): void {
    const T = SKILL_TUNING.berserker.howl
    const w = this.waves.find((o) => o.left <= 0) ?? this.waves.reduce((a, b) => (a.left < b.left ? a : b))
    const { position: p, rotation } = this.host.playerGroup
    w.yaw = rotation.y
    w.x = p.x + Math.sin(w.yaw) * 1.2
    w.z = p.z + Math.cos(w.yaw) * 1.2
    w.y = getWalkableHeight(w.x, w.z)
    w.roll = step === 2 ? 0 : step ? 0.45 : -0.45
    w.size = step === 2 ? T.finisherSize : 1
    w.age = 0
    w.left = T.waveRange
    w.heals = 0
    w.hit.clear()
    this.host.audio.play('berserk_wave', { rate: step === 2 ? 0.8 : 1 })
  }

  private stepWaves(dt: number): void {
    const T = SKILL_TUNING.berserker.howl
    const { host } = this
    this.waves.forEach((w, i) => {
      if (w.left <= 0) return
      const go = Math.min(w.left, T.waveSpeed * dt)
      const ax = w.x
      const az = w.z
      w.x += Math.sin(w.yaw) * go
      w.z += Math.cos(w.yaw) * go
      w.age += dt
      w.left -= go
      // A cliff face stops it
      if (Math.abs(getWalkableHeight(w.x, w.z) - w.y) > 2.5) w.left = 0
      if (w.left <= 0) {
        host.vfxManager.setEmberWave(i, null)
        return
      }
      w.fade = Math.min(1, w.left / 2.5)
      host.vfxManager.setEmberWave(i, w)
      const inside = lane(ax, az, w.x, w.z, T.waveHalf * w.size)
      for (const e of host.enemies) {
        if (e.dead || w.hit.has(e) || !inside(e)) continue
        w.hit.add(e)
        applyHitToEnemy(host, e, T.waveMul * w.size, false, false, 8, true)
        if (w.heals++ >= T.waveHealMax) continue
        host.state.hp = Math.min(host.state.maxHp, host.state.hp + Math.max(1, Math.round(host.state.maxHp * T.waveHeal)))
      }
    })
  }

  private bloodHowl(c: SkillCast): void {
    const { howl: T, split } = SKILL_TUNING.berserker
    const { host } = this
    host.setPlayerAnim('skill_sunburst', { force: true, loop: false, lock: 0.5 })
    host.state.hp = Math.max(1, Math.round(host.state.hp * (1 - T.hpCost)))
    host.state.warCryTime = T.sec
    addRage(host, T.rage)
    host.vfxManager.spawnBloodHowl(host.playerGroup, T.radius)
    host.spawnFloatingText(c.px, 2.9, c.pz, 'FIRE WAVES!', 'text-orange-300 font-bold')
    this.impact(0.55, 0.05)
    this.strikeAll(c, circle(c.px, c.pz, T.radius), T.mul, { poise: 26, push: true, status: [{ kind: 'slow', dur: T.slowSec }] })
    const f = this.fissure
    if (!f) return
    this.fissure = null
    host.vfxManager.eruptWorldsplit(f.ax, f.az, f.bx, f.bz)
    this.impact(0.6, 0.07, 'berserk_erupt')
    this.strikeAll(c, lane(f.ax, f.az, f.bx, f.bz, split.halfWidth + 0.6), split.eruptMul, {
      poise: 45,
      status: [{ kind: 'stun', dur: split.eruptStun }],
    })
  }

  private worldsplitter(c: SkillCast): void {
    const T = SKILL_TUNING.berserker.split
    const { host } = this
    T.slams.forEach((mul, i) => {
      this.after(0.01 + i * 0.45, () => {
        host.setPlayerAnim('melee_axe', { force: true, loop: false, lock: 0.44, speed: 1.3 })
        host.startSkillMotion({ dirX: c.dirX, dirZ: c.dirZ, distance: 0.7, duration: 0.44, trailColor: 0xf97316, faceYaw: c.yaw })
        host.vfxManager.swingEmberAxe(host.playerGroup, c.yaw, 1.05, 0.29, i ? 0.95 : -0.95)
      })
      this.after(0.3 + i * 0.45, () => {
        const p = host.playerGroup.position
        const x = p.x + c.dirX * 2
        const z = p.z + c.dirZ * 2
        host.vfxManager.spawnEmberSlam(ground(x, z), T.slamRadius, 1 + i * 0.2)
        this.impact(0.4, 0.05, 'berserk_slam')
        this.strikeAll(c, circle(x, z, T.slamRadius), mul, { poise: 40, push: i === 0 })
      })
    })
    // The last blow is a two-handed leap under a far bigger axe
    this.after(0.92, () => {
      host.audio.play('berserk_leap')
      host.audio.play('voice_barbarian_big')
      host.setPlayerAnim('skill_skyfall', { force: true, loop: false, lock: 0.75, speed: 1.4 })
      host.startSkillMotion({ dirX: c.dirX, dirZ: c.dirZ, distance: 0.7, duration: 0.44, jumpHeight: 2, trailColor: 0xf97316, faceYaw: c.yaw })
      host.vfxManager.swingEmberAxe(host.playerGroup, c.yaw, 1.4, 0.44, -0.6)
    })
    this.after(1.36, () => {
      const p = host.playerGroup.position
      const f = { ax: p.x, az: p.z, bx: p.x + c.dirX * T.length, bz: p.z + c.dirZ * T.length, left: T.lavaSec }
      const inLane = lane(f.ax, f.az, f.bx, f.bz, T.halfWidth)
      host.vfxManager.spawnEmberSlam(ground(p.x + c.dirX * 2, p.z + c.dirZ * 2), T.slamRadius, 1.7)
      host.vfxManager.spawnWorldsplit(ground(p.x + c.dirX * 0.6, p.z + c.dirZ * 0.6), c.yaw, T.length - 0.6, T.halfWidth, T.lavaSec)
      this.impact(0.85, 0.13, 'berserk_split')
      for (const e of host.enemies) {
        if (e.dead || !inLane(e)) continue
        this.strike(c, e, T.lineMul, {
          poise: e.role === 'boss' ? e.maxPoise * 0.5 : e.maxPoise,
          status: [{ kind: 'stun', dur: T.stun }],
        })
      }
      this.fissure = f
      this.repeat(T.lavaSec, 1, 1, () => {
        if (this.fissure !== f) return
        this.strikeAll(c, inLane, T.lavaMul, { quiet: true, crit: false, poise: 8 })
      })
    })
  }

  // --- Mage: gather stars, leave a mirror, shoot through it, drop the sky on it -------------------

  /** One basic shot. The third of a volley is a bigger star that bursts where it lands. */
  starShot(step: 0 | 1 | 2, speed: number): { style: ProjectileStyle; mul: number } {
    const T = SKILL_TUNING.mage.bolt
    const { host } = this
    const last = step === 2
    let gathered = false
    return {
      mul: last ? T.finisher : 1,
      style: {
        color: 0x5b8cff,
        sound: 'shot_star',
        speed,
        size: last ? 0.5 : 0.4,
        shape: 'orb',
        mesh: (yaw) => host.vfxManager.makeStarBolt(last ? 2.6 : 1.4, last ? 4 : 2.2, yaw),
        onHit: (e, x, z) => {
          // several bolts from one shot still gather one star
          if (!gathered) this.gatherStar()
          gathered = true
          if (!last) return
          host.audio.play('mage_burst', { x, z })
          host.vfxManager.spawnStarBurst(ground(x, z, 1.2), 1.1, false)
          host.vfxManager.spawnStarNova(ground(x, z), T.burstRadius)
          for (const o of host.enemies) {
            if (!o.dead && o !== e && circle(x, z, T.burstRadius)(o)) applyHitToEnemy(host, o, T.burstMul, false, false, 8, true)
          }
        },
      },
    }
  }

  private gatherStar(): void {
    const { state } = this.host
    if (state.level < 5) return
    state.comboPoints = Math.min(SKILL_TUNING.mage.surge.max, state.comboPoints + 1)
  }

  /** Arcane Surge: a full set of stars makes this cast a Critical and flies at the nearest foes. */
  spendStars(slot: 0 | 1 | 2): boolean {
    const T = SKILL_TUNING.mage.surge
    const { host } = this
    const { state } = host
    if (state.classId !== 'mage' || slot === 1 || state.comboPoints < T.max) return false
    state.comboPoints = 0
    const p = host.playerGroup.position
    const near = host.enemies
      .filter((e) => !e.dead && circle(p.x, p.z, T.reach)(e))
      .sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))
    const c = this.summonCast()
    for (let i = 0; i < T.max && near.length; i++) {
      const e = near[i % near.length]
      const sec = 0.38 + i * 0.09
      host.vfxManager.launchStar(i, ground(p.x, p.z, 1.5), e, sec)
      this.after(i * 0.09, () => host.audio.play('mage_star_orbit'))
      this.after(sec, () => {
        if (e.dead) return
        host.audio.play('mage_burst', { x: e.x, z: e.z })
        host.vfxManager.spawnStarBurst(ground(e.x, e.z, 1.1), 0.7, false)
        this.strike(c, e, T.starMul, { poise: 8, quiet: true, crit: false })
      })
    }
    return true
  }

  private stepStars(dt: number): void {
    const { host } = this
    host.vfxManager.syncOrbitStars(host.playerGroup.position, host.state.comboPoints, dt)
    if (!this.lances.length) return
    this.lances = this.lances.filter((l) => {
      if (host.projectiles.includes(l.p)) return true
      const { x, z } = l.p.mesh.position
      host.vfxManager.spawnStarNova(ground(x, z), 2.2)
      host.audio.play('mage_burst', { x, z })
      return false
    })
    for (const l of [...this.lances]) {
      const { x, z } = l.p.mesh.position
      const moved = Math.hypot(l.p.vx, l.p.vz) * dt
      // the tail streams out as it flies, never back through the caster
      l.flown += moved
      l.p.mesh.scale.z = Math.min(l.tail, l.flown)
      l.wake -= moved
      if (l.wake <= 0) {
        l.wake = 1.1
        host.vfxManager.spawnFrostWake(x, z, l.yaw)
      }
      const m = this.mirror
      if (!l.split && m && !m.gone && Math.hypot(m.x - x, m.z - z) < m.r + 0.9) this.refract(l)
    }
  }

  /** The comet passes through the mirror: three leave it. They share one hit list, so nobody is hit twice. */
  private refract(l: { p: ProjectileEntity; yaw: number; power: number; split: boolean }): void {
    const T = SKILL_TUNING.mage.comet
    const { host } = this
    const { x, z } = l.p.mesh.position
    l.split = true
    l.p.dmg *= 1 + T.mirrorBonus
    l.p.life = T.range / T.speed
    host.vfxManager.flashNightMirror()
    host.audio.play('mage_refract', { x, z })
    host.vfxManager.spawnStarBurst(ground(x, z, 1.4), 0.8)
    host.triggerCamShake(0.2)
    for (const side of [-1, 1]) {
      const yaw = l.yaw + side * T.splitAngle
      this.launchComet(x, z, yaw, l.power, T.splitMul, l.p, 2.6)
    }
  }

  private launchComet(x: number, z: number, yaw: number, power: number, mul: number, like: Partial<ProjectileEntity>, size: number): void {
    const T = SKILL_TUNING.mage.comet
    const { host } = this
    const ax = Math.sin(yaw)
    const az = Math.cos(yaw)
    const mesh = host.vfxManager.makeStarBolt(size, 0.1, yaw)
    mesh.position.copy(ground(x, z, 1.25))
    host.scene.add(mesh)
    const p: ProjectileEntity = {
      mesh,
      vx: ax * T.speed,
      vz: az * T.speed,
      life: T.range / T.speed,
      ax,
      az,
      owner: 'player',
      dmg: mul * power,
      radius: T.radius,
      color: 0x7dd3fc,
      pierceLeft: 99,
      hitEnemyIds: like.hitEnemyIds ?? new Set<string>(),
      forceCrit: like.forceCrit,
      dmgScale: (e) => (hasEnemyStatus(e, 'freeze') ? 1 + T.frozenBonus : 1),
      inflictStatus: 'slow',
      poiseDmg: like.poiseDmg,
      onHit: (e) => host.vfxManager.spawnStarBurst(ground(e.x, e.z, 1.2), 0.9, false),
    }
    host.projectiles.push(p)
    this.lances.push({ p, yaw, power, wake: 1, flown: 0.1, tail: size * 2.6, split: Boolean(like.hitEnemyIds) })
  }

  private cometLance(c: SkillCast): void {
    const { host } = this
    host.setPlayerAnim('skill_lance', { force: true, loop: false, lock: 0.36 })
    host.startSkillMotion({ dirX: c.dirX, dirZ: c.dirZ, distance: 0, duration: 0.3, trailColor: 0x7dd3fc, faceYaw: c.yaw })
    host.vfxManager.spawnStarGates(ground(c.px, c.pz), c.yaw)
    host.vfxManager.openAstralHalo(host.playerGroup, 1.5, 0.35)
    this.after(0.1, () => {
      const p = host.playerGroup.position
      this.launchComet(p.x + c.dirX, p.z + c.dirZ, c.yaw, c.power, SKILL_TUNING.mage.comet.mul, { forceCrit: c.forceCrit, poiseDmg: 32 * c.poise }, 3.6)
      host.triggerCamShake(0.3)
    })
  }

  private mirrorRift(c: SkillCast): void {
    const T = SKILL_TUNING.mage.mirror
    const { host } = this
    host.setPlayerAnim('skill_mirror', { force: true, loop: false, lock: 0.24 })
    host.state.invuln = Math.max(host.state.invuln, 0.25)
    if (this.mirror) this.allies.end(this.mirror)
    const mirror = this.allies.spawn('mirror', c.px, c.pz, {
      life: T.sec,
      hp: host.state.maxHp * T.hpPct,
      yaw: c.yaw,
      onEnd: (a) => {
        host.vfxManager.breakNightMirror(ground(a.x, a.z), T.radius, T.freeze)
        this.impact(0.3, 0.04, 'mage_mirror_break')
        this.strikeAll(c, circle(a.x, a.z, T.radius), T.mul, { poise: 30, status: [{ kind: 'freeze', dur: T.freeze }] })
      },
    })
    this.mirror = mirror
    this.allies.taunt(mirror, T.taunt, T.sec)
    host.vfxManager.openNightMirror(ground(mirror.x, mirror.z), c.yaw, T.sec)
    host.startSkillMotion({
      dirX: -c.dirX,
      dirZ: -c.dirZ,
      distance: T.blink,
      duration: 0.16,
      trailColor: 0x5b8cff,
      faceYaw: c.yaw,
      onArrive: (x, z) => host.vfxManager.spawnStarBurst(ground(x, z, 1), 0.8, false),
    })
  }

  private fallingSky(c: SkillCast): void {
    const T = SKILL_TUNING.mage.star
    const { host } = this
    const reach = Math.min(T.range, c.len)
    const x = c.px + c.dirX * reach
    const z = c.pz + c.dirZ * reach
    const inside = circle(x, z, T.radius)
    const m = this.mirror
    const storm = m && !m.gone && Math.hypot(m.x - x, m.z - z) <= T.radius ? T.stormTicks * T.stormEvery : 0
    // the staff comes down as the star lands
    host.setPlayerAnim('skill_star', { force: true, loop: false, lock: T.fall + 0.12 })
    host.startSkillMotion({ dirX: c.dirX, dirZ: c.dirZ, distance: 0, duration: 0.4, trailColor: 0x5b8cff, faceYaw: c.yaw })
    host.vfxManager.spawnFallingStar(ground(x, z), T.radius, T.fall, c.dirX, c.dirZ, T.fall + Math.max(T.bloomSec, storm) + 0.3)
    host.vfxManager.openAstralHalo(host.playerGroup, 2.4, T.fall + 0.1)
    // Everything light enough slides toward the middle until the star is down
    const every = 0.1
    this.repeat(Math.floor((T.fall - 0.2) / every), every, 0.15, () => {
      for (const e of host.enemies) {
        if (e.dead || e.role === 'boss' || e.poise >= 0.95 || !inside(e)) continue
        const d = Math.hypot(x - e.x, z - e.z)
        if (d < 0.6) continue
        const v = Math.min(T.pull, d * 10)
        e.kbX = ((x - e.x) / d) * v
        e.kbZ = ((z - e.z) / d) * v
      }
    })
    this.after(T.fall, () => {
      host.vfxManager.landFallingStar(ground(x, z), T.radius, T.bloomSec)
      this.impact(0.9, 0.1, 'mage_star_land')
      this.after(T.bloomSec, () => {
        host.vfxManager.breakStarBloom(ground(x, z), T.radius)
        this.impact(0.45, 0.05, 'mage_bloom')
        this.strikeAll(c, inside, T.bloomMul, { crit: false, poise: 24 })
      })
      for (const e of host.enemies) {
        if (e.dead || !inside(e)) continue
        const core = circle(x, z, T.coreRadius)(e)
        this.strike(c, e, core ? T.coreMul : T.mul, {
          poise: core ? 80 : 50,
          status: [{ kind: 'burn', dur: T.burnSec, dps: c.atk * T.burnDps }],
        })
      }
      const m = this.mirror
      if (!m || m.gone || Math.hypot(m.x - x, m.z - z) > T.radius) return
      this.allies.end(m)
      host.vfxManager.startStarHail(ground(x, z), T.radius, T.stormTicks * T.stormEvery + 0.2)
      this.repeat(T.stormTicks, T.stormEvery, T.stormEvery, (i) => {
        host.audio.play('mage_ice', { x, z })
        host.vfxManager.spawnIceBloom(ground(x + Math.sin(i * 2.4) * 2, z + Math.cos(i * 2.4) * 2), T.radius * 0.7, 0.45, 9)
        this.strikeAll(c, inside, T.stormMul, { quiet: true, crit: false, poise: 8, status: [{ kind: 'slow', dur: 1 }] })
      })
    })
  }

  // --- Ranger: keep the distance, name the prey, send the hawk ----------------------------------

  /** One basic shot. The third is the Talon Shot: it pierces, gives a Feather and calls the hawk on marked prey. */
  windShot(step: 0 | 1 | 2, speed: number): { style: ProjectileStyle; mul: number } {
    const T = SKILL_TUNING.ranger.talon
    const { host } = this
    const last = step === 2
    if (last) {
      // the shot punches hoops through the air along its way
      const p = host.playerGroup.position
      const yaw = Math.atan2(host.aimPoint.x - p.x, host.aimPoint.z - p.z)
      for (const [i, d] of [1.4, 4.5, 8].entries()) {
        const at = ground(p.x + Math.sin(yaw) * d, p.z + Math.cos(yaw) * d, 1.3)
        this.after(i * 0.07, () => host.vfxManager.spawnWindRing(at, 1.7 - i * 0.35, yaw))
      }
    }
    let landed = false
    let called = false
    return {
      mul: last ? T.mul : 1,
      style: {
        color: 0x4ade80,
        sound: 'shot_wind',
        speed: last ? speed * 1.15 : speed,
        size: 1,
        shape: 'arrow',
        mesh: (yaw) => host.vfxManager.makeWindArrow(last ? 2.5 : 1.25, last ? 6 : 2.6, yaw),
        pierce: last ? T.pierce : undefined,
        onHit: (e, x, z) => {
          if (!last) return
          host.vfxManager.spawnFeatherBurst(ground(x, z, 1.2), 1.3)
          host.vfxManager.spawnClawMark(ground(e.x, e.z, 1.3), 1.5, -0.6)
          // with multishot several arrows leave at once: still one Feather and one dive
          if (!landed) this.gainFeather()
          landed = true
          if (called || this.mark?.e !== e || e.dead) return
          called = true
          this.sendHawk(e, 0.16, T.preyMul)
        },
      },
    }
  }

  /** Hawk Vault leaves an arrow on the string: the next basic shot is a Talon Shot. */
  takeDrawnShot(): boolean {
    const drawn = this.drawn && this.host.state.classId === 'ranger'
    this.drawn = false
    return drawn
  }

  private gainFeather(): void {
    const { state } = this.host
    if (state.classId !== 'ranger' || state.level < 5) return
    state.comboPoints = Math.min(SKILL_TUNING.ranger.deadeye.maxFeathers, state.comboPoints + 1)
    this.host.emit()
  }

  /** The hawk drops on `e` and hits when it gets there. */
  private sendHawk(e: EnemyEntity, sec: number, mul: number, then?: () => void): void {
    const { host } = this
    const p = host.playerGroup.position
    host.vfxManager.diveHawk(ground(p.x, p.z, 7), e, sec)
    host.audio.play('ranger_hawk')
    const c = this.summonCast()
    this.after(sec, () => {
      if (e.dead) return
      host.audio.play('ranger_hawk_strike', { x: e.x, z: e.z })
      host.vfxManager.spawnFeatherBurst(ground(e.x, e.z, 1.3), 1.6)
      host.vfxManager.spawnClawMark(ground(e.x, e.z, 1.4), 2.3)
      host.vfxManager.spawnWindRing(ground(e.x, e.z, 0.5), 2.8, 0, true)
      host.triggerCamShake(0.22)
      this.strike(c, e, mul, { poise: 18 })
      then?.()
    })
  }

  /** The mark runs down; when its prey dies it jumps to the nearest foe with whatever time is left. */
  private stepMark(dt: number): void {
    const T = SKILL_TUNING.ranger.vault
    const { host } = this
    const m = this.mark
    if (m) {
      m.left -= dt
      if (m.left <= 0) this.mark = null
      else if (m.e.dead) {
        const next = this.allies.nearestEnemy(m.e.x, m.e.z, T.jump)
        this.mark = next ? { e: next, left: m.left } : null
        if (next) host.vfxManager.diveHawk(ground(m.e.x, m.e.z, 3), next, 0.25)
      }
    }
    if (host.state.classId === 'ranger') host.vfxManager.syncHawkMark(this.mark?.e ?? null, (this.mark?.left ?? 0) / T.markSec)
  }

  /** Any weapon can be in hand: the plain shot plays first, and the bow's own clip replaces it. */
  private bowAnim(name: string, plain: string, lock: number): void {
    this.host.setPlayerAnim(plain, { force: true, loop: false, lock })
    this.host.setPlayerAnim(name, { force: true, loop: false, lock })
  }

  private galeVolley(c: SkillCast): void {
    const T = SKILL_TUNING.ranger.gale
    const { host } = this
    this.bowAnim('skill_gale', 'shoot_bow', 0.34)
    host.startSkillMotion({ dirX: c.dirX, dirZ: c.dirZ, distance: 0, duration: 0.3, trailColor: 0x4ade80, faceYaw: c.yaw })
    const w = host.state.equipment.weapon || host.state.equipped
    const count = T.arrows + Math.max(0, (w.multishot || 1) - 1)
    host.vfxManager.spawnVolleyMuzzle(ground(c.px + c.dirX * 0.8, c.pz + c.dirZ * 0.8, 1.25), c.yaw)
    host.vfxManager.spawnFeatherBurst(ground(c.px + c.dirX, c.pz + c.dirZ, 1.3), 1.5)
    host.vfxManager.openWindWings(host.playerGroup, 0.95, 0.38)
    host.triggerCamShake(0.2)
    for (const i of [0, 1, 2]) {
      const d = 1.6 + i * 2.4
      this.after(i * 0.05, () => host.vfxManager.spawnWindRing(ground(c.px + c.dirX * d, c.pz + c.dirZ * d, 1.4), 2 + i * 0.7, c.yaw))
    }
    // the wind turns round at the far end and brings the arrows home
    this.after(T.outSec, () => {
      const d = T.speed * T.outSec
      host.audio.play('ranger_gale_return')
      host.vfxManager.spawnWindRing(ground(c.px + c.dirX * d, c.pz + c.dirZ * d, 1.6), 4.5, c.yaw, false, 0.5)
    })
    // Up close the whole fan lands on one target: only the first arrow of each pass hits in full
    const hits = [new Set<EnemyEntity>(), new Set<EnemyEntity>()]
    let caught = false
    for (let i = 0; i < count; i++) {
      const ang = c.yaw + (i - (count - 1) / 2) * T.spread
      const ax = Math.sin(ang)
      const az = Math.cos(ang)
      const mesh = host.vfxManager.makeWindArrow(1.9, 5, ang)
      mesh.position.copy(ground(c.px + ax, c.pz + az, 1.25))
      host.scene.add(mesh)
      const returning = { turnIn: T.outSec as number, turned: false }
      host.projectiles.push({
        mesh,
        vx: ax * T.speed,
        vz: az * T.speed,
        life: T.outSec * 4,
        ax,
        az,
        owner: 'player',
        dmg: T.mul * c.power,
        radius: 0.55,
        color: 0x4ade80,
        pierceLeft: 99,
        hitEnemyIds: new Set<string>(),
        returning,
        faceYaw: true,
        dmgScale: (e) => {
          const pass = hits[returning.turned ? 1 : 0]
          if (pass.has(e)) return T.extraArrowMul
          pass.add(e)
          host.vfxManager.spawnClawMark(ground(e.x, e.z, 1.2), 1.3, returning.turned ? -0.9 : 0.9)
          return 1
        },
        poiseDmg: 14 * c.poise,
        onHit: () => {
          if (!returning.turned || caught) return
          caught = true
          this.gainFeather()
        },
      })
    }
  }

  private hawkVault(c: SkillCast): void {
    const T = SKILL_TUNING.ranger.vault
    const { host } = this
    this.bowAnim('skill_vault', 'jump_leap', 0.4)
    this.drawn = true
    host.state.invuln = Math.max(host.state.invuln, 0.3)
    host.vfxManager.spawnShockwave(ground(c.px, c.pz), T.slowRadius, 0x34d399, 0.4)
    host.vfxManager.spawnFeatherBurst(ground(c.px, c.pz, 0.8), 2.2)
    host.vfxManager.spawnUpdraft(ground(c.px, c.pz), 1.8, 7, 0.6)
    host.vfxManager.spawnWindRing(ground(c.px, c.pz, 0.5), T.slowRadius, c.yaw, true, 0.5)
    // she lands with her wings spread
    this.after(0.26, () => host.vfxManager.openWindWings(host.playerGroup, 1, 0.45))
    for (const e of host.enemies) if (!e.dead && circle(c.px, c.pz, T.slowRadius)(e)) applyStatusToEnemy(e, 'slow', T.slowSec)
    host.startSkillMotion({
      dirX: -c.dirX,
      dirZ: -c.dirZ,
      distance: T.distance,
      duration: 0.32,
      // high enough that her head clears the ground when she is upside down
      jumpHeight: 3,
      backflip: true,
      trailColor: 0x4ade80,
      faceYaw: c.yaw,
    })
    // The hawk picks whoever is closest to the aim line
    let prey: EnemyEntity | null = null
    let best = Infinity
    for (const e of host.enemies) {
      if (e.dead) continue
      const dx = e.x - c.px
      const dz = e.z - c.pz
      const d = Math.hypot(dx, dz)
      if (d > T.markRange + e.r) continue
      const off = 1 - (dx * c.dirX + dz * c.dirZ) / Math.max(0.01, d)
      const score = off * 14 + d * 0.3
      if (score < best) {
        best = score
        prey = e
      }
    }
    if (!prey) return
    const target = prey
    this.sendHawk(target, 0.3, T.markMul, () => {
      // even a killing blow marks: the hawk moves on to the next foe
      this.mark = { e: target, left: T.markSec }
      host.spawnFloatingText(target.x, 2.9, target.z, 'MARKED', 'text-emerald-300 font-bold')
    })
  }

  private stormwing(c: SkillCast): void {
    const T = SKILL_TUNING.ranger.storm
    const { host } = this
    const { state } = host
    const feathers = state.comboPoints
    const scale = 1 + feathers * T.perFeather
    const ticks = T.ticks + feathers * T.ticksPerFeather
    state.comboPoints = 0
    this.bowAnim('skill_storm', 'shoot_bow', 0.6)
    host.startSkillMotion({ dirX: c.dirX, dirZ: c.dirZ, distance: 0, duration: 0.5, trailColor: 0x4ade80, faceYaw: c.yaw })
    host.vfxManager.openWindWings(host.playerGroup, 1.3, 0.7)
    host.vfxManager.spawnWindRing(ground(c.px, c.pz, 0.4), 3.4, c.yaw, true, 0.5)
    this.after(0.25, () => {
      host.vfxManager.spawnFeatherBurst(ground(c.px + c.dirX * 0.4, c.pz + c.dirZ * 0.4, 2.4), 1.8)
      host.vfxManager.spawnUpdraft(ground(c.px, c.pz), 1.3, 12, 0.7)
    })
    const prey = this.mark?.e
    if (prey && !prey.dead && Math.hypot(prey.x - c.px, prey.z - c.pz) <= T.markRange) {
      this.mark = null
      const at = { x: prey.x, z: prey.z }
      const follow = () => {
        if (prey.dead) return
        at.x = prey.x
        at.z = prey.z
      }
      const d = Math.hypot(prey.x - c.px, prey.z - c.pz)
      host.vfxManager.flyStormHawk(ground(c.px, c.pz), Math.atan2(prey.x - c.px, prey.z - c.pz), d, d, 50, 0.45)
      this.after(0.45, () => {
        follow()
        host.vfxManager.spawnStormStrike(ground(at.x, at.z), Math.atan2(at.x - c.px, at.z - c.pz), T.circleRadius)
        host.vfxManager.startGaleAround(at, T.circleRadius, ticks * T.every)
        this.impact(0.8, 0.1, 'ranger_hawk_strike')
        const inside = circle(at.x, at.z, T.circleRadius)
        for (const e of host.enemies) {
          if (e.dead || !inside(e)) continue
          this.strike(c, e, (e === prey ? T.mul + T.markMul : T.mul) * scale, { poise: 55, status: [{ kind: 'stun', dur: T.stun }] })
        }
        // the gale walks with its prey between the ticks too
        const beats = 5
        this.repeat(ticks * beats, T.every / beats, T.every / beats, (i) => {
          follow()
          if ((i + 1) % beats) return
          host.audio.play('ranger_rain', at)
          host.vfxManager.spawnArrowRainTick(ground(at.x, at.z), T.circleRadius)
          this.strikeAll(c, circle(at.x, at.z, T.circleRadius), T.tickMul * scale, { quiet: true, poise: 10 })
        })
        this.after(ticks * T.every + 0.15, () => {
          host.vfxManager.burstGale(ground(at.x, at.z), T.circleRadius)
          this.impact(0.6, 0.06, 'ranger_burst')
          this.strikeAll(c, circle(at.x, at.z, T.circleRadius), T.burstMul * scale, { push: true, poise: 40 })
        })
      })
      return
    }
    const steps = 6
    const seen = new Set<EnemyEntity>()
    // the hawk covers one step of the lane between two hits
    host.vfxManager.flyStormHawk(ground(c.px, c.pz), c.yaw, 4, T.length, T.length / steps / 0.06, 0.32)
    this.after(0.25, () => host.vfxManager.startGaleLane(ground(c.px, c.pz), c.yaw, T.length, T.halfWidth, 0.35 + ticks * T.every))
    this.repeat(steps, 0.06, 0.25, (i) => {
      const a = (i / steps) * T.length
      const b = ((i + 1) / steps) * T.length
      const mx = c.px + c.dirX * b
      const mz = c.pz + c.dirZ * b
      host.vfxManager.spawnFeatherBurst(ground(mx, mz, 1), 1.4)
      host.vfxManager.spawnWindRing(ground(mx, mz, 1.9), 3.2, c.yaw, false, 0.5)
      if (i === 0) this.impact(0.7, 0.08, 'ranger_hawk_strike')
      const inside = lane(c.px + c.dirX * a, c.pz + c.dirZ * a, mx, mz, T.halfWidth)
      for (const e of host.enemies) {
        if (e.dead || seen.has(e) || !inside(e)) continue
        seen.add(e)
        host.vfxManager.spawnClawMark(ground(e.x, e.z, 1.4), 2.4, 0.35)
        this.strike(c, e, T.mul * scale, { poise: 55, status: [{ kind: 'stun', dur: T.stun }] })
      }
    })
    const whole = lane(c.px, c.pz, c.px + c.dirX * T.length, c.pz + c.dirZ * T.length, T.halfWidth)
    this.repeat(ticks, T.every, 0.6 + T.every, (i) => {
      const d = ((i % 3) + 0.5) * (T.length / 3)
      host.audio.play('ranger_rain', { x: c.px + c.dirX * d, z: c.pz + c.dirZ * d })
      host.vfxManager.spawnArrowRainTick(ground(c.px + c.dirX * d, c.pz + c.dirZ * d), T.halfWidth * 1.6)
      this.strikeAll(c, whole, T.tickMul * scale, { quiet: true, poise: 10 })
    })
    this.after(0.6 + ticks * T.every + 0.15, () => {
      for (const d of [1, 3, 5]) host.vfxManager.burstGale(ground(c.px + (c.dirX * T.length * d) / 6, c.pz + (c.dirZ * T.length * d) / 6), T.halfWidth * 1.3)
      this.impact(0.6, 0.06, 'ranger_burst')
      this.strikeAll(c, whole, T.burstMul * scale, { push: true, poise: 40 })
    })
  }

  // --- Assassin: in through them, out through the shadow ----------------------------------------

  /** Passive: the hit lands on the side the foe has its back to. Bosses count too. */
  isBackstab(e: EnemyEntity): boolean {
    const { state, playerGroup } = this.host
    if (state.classId !== 'rogue' || state.level < 5) return false
    const from = this.hitFrom ?? playerGroup.position
    const dx = from.x - e.x
    const dz = from.z - e.z
    const yaw = e.mesh.rotation.y
    return (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / (Math.hypot(dx, dz) || 1) < -0.25
  }

  private gainPoints(n: number): void {
    const { state } = this.host
    state.comboPoints = Math.min(SKILL_TUNING.assassin.ambush.maxPoints, state.comboPoints + n)
    this.host.emit()
  }

  /** The crescents of one basic swing: right blade, left blade, then a spin that cuts twice. */
  drawSwing(p: { x: number; z: number }, yaw: number, step: 0 | 1 | 2, cut: number, reach: number, ink: boolean): void {
    const at = ground(p.x, p.z, 1.1)
    const flip = step === 1 || (step === 2 && cut === 1)
    this.host.vfxManager.spawnMoonCut(at, yaw, {
      radius: step === 2 ? reach * 1.1 : reach,
      roll: step === 2 ? (cut ? -0.62 : 0.62) : flip ? -0.28 : 0.28,
      flip,
      ink,
    })
  }

  /** A swing begins: the living shadow starts the same move toward the foe nearest to it. */
  shadowSwing(step: 0 | 1 | 2, speed: number): void {
    const ally = this.shadow?.ally
    if (!ally || ally.gone || this.shadowPace > 0) return
    const foe = this.allies.nearestEnemy(ally.x, ally.z, SKILL_TUNING.assassin.shadow.echoReach + 2)
    if (foe) ally.mesh.rotation.y = Math.atan2(foe.x - ally.x, foe.z - ally.z)
    ;(ally.mesh.userData.anim as AnimController | undefined)?.play(`melee_combo${step + 1}`, { force: true, loop: false, lock: 0.3 / speed, speed })
  }

  /** A swing landed: the third one builds a Combo Point, and the shadow's copy of it lands too. */
  noteSwing(step: 0 | 1 | 2, cut: number, hits: number, mul: number): void {
    const T = SKILL_TUNING.assassin.shadow
    if (step === 2 && cut === 1 && hits > 0) this.gainPoints(1)
    const ally = this.shadow?.ally
    if (!ally || ally.gone || this.shadowPace > 0) return
    const yaw = ally.mesh.rotation.y
    this.drawSwing(ally, yaw, step, cut, T.echoReach, true)
    this.fromShadow(ally, () => {
      this.strikeAll(this.summonCast(), circle(ally.x + Math.sin(yaw), ally.z + Math.cos(yaw), T.echoReach - 1), mul * T.echoMul, { quiet: true, poise: 5 })
    })
  }

  /** Hits dealt by the shadow neither spend the player's stealth nor use the player's position. */
  private fromShadow(at: { x: number; z: number }, fn: () => void): void {
    const { state } = this.host
    const { stealthTime } = state
    state.stealthTime = 0
    this.hitFrom = { x: at.x, z: at.z }
    fn()
    this.hitFrom = null
    state.stealthTime = stealthTime
  }

  private stepShadow(dt: number): void {
    const { host } = this
    if (this.shadow?.ally.gone) this.shadow = null
    this.shadowPace = Math.max(0, this.shadowPace - dt)
    const hidden = host.state.stealthTime > 0 && !this.vanished
    host.vfxManager.syncInkWisps(hidden ? host.playerGroup.position : null, this.shadow ? this.shadow.ally.mesh.position : null)
    for (let i = this.ghosts.length - 1; i >= 0; i--) {
      const g = this.ghosts[i]
      g.age += dt
      if (g.age >= g.sec) {
        this.allies.returnGhost(g.body)
        this.ghosts.splice(i, 1)
        continue
      }
      g.x += g.vx * dt
      g.z += g.vz * dt
      g.body.position.set(g.x, getWalkableHeight(g.x, g.z) + 0.05, g.z)
      // thins to a sliver instead of fading: every shadow shares one material
      g.body.scale.x = 1 - Math.max(0, g.age / g.sec - 0.5) * 1.9
      const mixer = g.body.userData.mixer as THREE.AnimationMixer | undefined
      if (mixer) updateStylizedMixer(mixer, dt)
    }
  }

  /** A shadow body running from A to B in `sec`; it stands still when both are the same spot. */
  private flashGhost(ax: number, az: number, bx: number, bz: number, sec: number, anim: string, yaw = Math.atan2(bx - ax, bz - az)): void {
    if (this.ghosts.length >= 5) return
    const body = this.allies.takeGhost()
    body.rotation.y = yaw
    body.position.set(ax, getWalkableHeight(ax, az) + 0.05, az)
    ;(body.userData.anim as AnimController | undefined)?.play(anim, { force: true, loop: false, speed: 1.5 })
    this.ghosts.push({ body, x: ax, z: az, vx: (bx - ax) / sec, vz: (bz - az) / sec, age: 0, sec: sec * 1.3 })
  }

  private moonFang(c: SkillCast): void {
    const T = SKILL_TUNING.assassin.fang
    const { host } = this
    const { state } = host
    host.setPlayerAnim('skill_fang', { force: true, loop: false, lock: 0.4 })
    state.invuln = Math.max(state.invuln, 0.25)
    host.vfxManager.spawnInkGout(ground(c.px, c.pz), 0.7)
    // after-images peel off along the way
    for (const [i, f] of [0.05, 0.4, 0.75].entries()) {
      this.after(0.02 + i * 0.045, () => {
        const x = c.px + c.dirX * T.distance * f
        const z = c.pz + c.dirZ * T.distance * f
        this.flashGhost(x, z, x, z, 0.24, 'skill_fang', c.yaw)
      })
    }
    host.startSkillMotion({
      dirX: c.dirX,
      dirZ: c.dirZ,
      distance: T.distance,
      duration: 0.18,
      trailColor: 0xec4899,
      faceYaw: c.yaw,
      onArrive: (x, z) => {
        if (host.disposed || state.dying) return
        this.fangCut(c, c.px, c.pz, x, z, 1, false)
      },
    })
    const ally = this.shadow?.ally
    if (!ally || ally.gone) return
    // The shadow makes the same dash from where it stands, toward the same point
    const dx = c.px + c.dirX * Math.max(c.len, 1) - ally.x
    const dz = c.pz + c.dirZ * Math.max(c.len, 1) - ally.z
    const d = Math.hypot(dx, dz) || 1
    const ax = ally.x
    const az = ally.z
    ally.mesh.rotation.y = Math.atan2(dx, dz)
    this.shadowPace = 0.45
    ;(ally.mesh.userData.anim as AnimController | undefined)?.play('skill_fang', { force: true, loop: false, lock: 0.4 })
    const steps = 11
    this.repeat(steps, 0.016, 0, (i) => {
      if (ally.gone) return
      this.allies.shove(ally, (dx / d) * (T.distance / steps), (dz / d) * (T.distance / steps))
      if (i < steps - 1) return
      host.vfxManager.moveLivingShadow(ground(ally.x, ally.z))
      this.fangCut(c, ax, az, ally.x, ally.z, SKILL_TUNING.assassin.shadow.fangEcho, true)
    })
  }

  /** The dash is over: everyone on the line is cut now, and the wounds left in the air burst a beat later. */
  private fangCut(c: SkillCast, ax: number, az: number, bx: number, bz: number, scale: number, shadow: boolean): void {
    const T = SKILL_TUNING.assassin.fang
    const { host } = this
    const sideX = c.dirZ
    const sideZ = -c.dirX
    host.vfxManager.spawnMoonCut(ground((ax + bx) / 2, (az + bz) / 2, 1), Math.atan2(bx - ax, bz - az), { radius: T.distance * 0.55, roll: 0.35, sec: 0.34, ink: shadow })
    for (const [off, up] of [[-0.55, 0.9], [0, 1.35], [0.55, 1.05]]) {
      host.vfxManager.spawnCutLine(
        ground(ax + sideX * off * 0.3, az + sideZ * off * 0.3, up - off * 0.5),
        ground(bx + sideX * off, bz + sideZ * off, up + off * 0.5),
        T.burstAfter,
        shadow ? 0.16 : 0.26,
      )
    }
    const cut: EnemyEntity[] = []
    let killed = false
    const pass = () => {
      const inside = lane(ax, az, bx, bz, T.halfWidth)
      for (const e of host.enemies) {
        if (e.dead || !inside(e)) continue
        cut.push(e)
        this.strike(c, e, T.mul * scale, { poise: 14, quiet: shadow })
        if (e.dead) killed = true
      }
    }
    // The dash ends behind them, which is where the blow counts from
    if (shadow) this.fromShadow({ x: bx, z: bz }, pass)
    else pass()
    if (!shadow) this.gainPoints(cut.length > 0 ? 2 : 1)
    if (killed) host.state.skillCds[0] = 0
    this.after(T.burstAfter, () => {
      const burst = () => {
        for (const e of cut) {
          if (e.dead) continue
          host.vfxManager.spawnWoundBurst(ground(e.x, e.z, 1.1), shadow ? 0.7 : 1.1)
          this.strike(c, e, T.burstMul * scale, { poise: 18, quiet: shadow, status: [{ kind: 'bleed', dur: T.bleedSec, dps: c.atk * T.bleedDps * scale }] })
          if (e.dead) killed = true
        }
      }
      if (cut.length > 0 && !shadow) this.impact(0.3, 0.05, 'rogue_wound')
      if (shadow) this.fromShadow({ x: bx, z: bz }, burst)
      else burst()
      if (!killed) return
      host.state.skillCds[0] = 0
      host.emit()
    })
  }

  private shadowSwap(c: SkillCast): void {
    const T = SKILL_TUNING.assassin.shadow
    const { host } = this
    host.setPlayerAnim('shadow_seal', { force: true, loop: false, lock: 0.24, speed: 1.3 })
    if (this.shadow) this.allies.dismiss(this.shadow.ally)
    // It steps out of the player toward the aim, into the middle of the fight
    const reach = Math.min(3, c.len)
    const ally = this.allies.spawn('shadow', c.px + c.dirX * reach, c.pz + c.dirZ * reach, {
      life: T.sec,
      hp: host.state.maxHp * T.hpPct,
      yaw: c.yaw,
      onEnd: (a) => host.vfxManager.endLivingShadow(ground(a.x, a.z)),
    })
    this.allies.taunt(ally, T.taunt, T.sec)
    this.shadow = { ally, swapped: false }
    host.vfxManager.spawnLivingShadow(ground(ally.x, ally.z), T.sec)
    host.vfxManager.spawnInkGout(ground(c.px, c.pz), 0.9)
    host.state.stealthTime = T.stealth
    host.perfectDodgeBuff = Math.max(host.perfectDodgeBuff, T.stealth)
  }

  private swapWithShadow(): void {
    const T = SKILL_TUNING.assassin.shadow
    const { host, shadow } = this
    if (!shadow || this.vanished) return
    shadow.swapped = true
    const { ally } = shadow
    const pos = host.playerGroup.position
    const from = ground(pos.x, pos.z)
    const to = ground(ally.x, ally.z)
    const yaw = Math.atan2(to.x - from.x, to.z - from.z)
    host.audio.play('rogue_swap')
    pos.set(to.x, to.y, to.z)
    ally.x = from.x
    ally.z = from.z
    host.vfxManager.moveLivingShadow(from)
    host.setPlayerAnim('melee_combo3', { force: true, loop: false, lock: 0.3, speed: 1.3 })
    host.state.invuln = Math.max(host.state.invuln, 0.35)
    // two streaks pass each other, and both ends open in a cross of cuts
    host.vfxManager.spawnCutLine(ground(from.x, from.z, 1.35), ground(to.x, to.z, 1.35), 0.05, 0.24)
    host.vfxManager.spawnCutLine(ground(to.x, to.z, 0.8), ground(from.x, from.z, 0.8), 0.05, 0.16)
    host.vfxManager.spawnInkGout(from, 0.7)
    host.vfxManager.spawnInkGout(to, 1)
    for (const flip of [false, true]) {
      host.vfxManager.spawnMoonCut(ground(to.x, to.z, 1.1), yaw + (flip ? Math.PI : 0), { radius: T.radius, roll: flip ? -0.4 : 0.4, flip, sec: 0.32 })
    }
    this.impact(0.3, 0.05)
    // The burst belongs to the shadow, so it does not give the player's stealth away
    this.fromShadow(to, () => this.strikeAll(this.summonCast(), circle(to.x, to.z, T.radius), T.mul, { poise: 30 }))
    host.emit()
  }

  private thousandCuts(c: SkillCast): void {
    const T = SKILL_TUNING.assassin.cuts
    const { host } = this
    const { state } = host
    const ally = this.shadow?.ally
    const count = T.count + (ally && !ally.gone ? T.shadowCuts : 0)
    const every = T.sec / count
    const scale = 1 + state.comboPoints * T.perPoint
    const wounds = new Map<EnemyEntity, number>()
    const endAt = T.windup + T.sec
    const total = endAt + T.silence + 0.3
    const inside = circle(c.px, c.pz, T.radius)
    state.comboPoints = 0
    state.invuln = Math.max(state.invuln, total)
    host.skillInvulnTimer = Math.max(host.skillInvulnTimer, total)
    // every blow of R comes out of the dark: none of them is "the" stealth hit
    state.stealthTime = 0
    host.setPlayerAnim('skill_vanish', { force: true, loop: false, lock: endAt })
    host.vfxManager.spawnNightDome(ground(c.px, c.pz), T.radius)
    // nobody finds their way in the dark
    for (const e of host.enemies) if (!e.dead && inside(e)) applyStatusToEnemy(e, 'slow', endAt + T.silence)
    this.after(T.windup, () => {
      this.vanished = true
      host.setPlayerHidden(true)
      host.vfxManager.spawnInkGout(ground(c.px, c.pz), 1)
    })
    this.repeat(count, every, T.windup, (i) => {
      const alive = host.enemies.filter((e) => !e.dead && inside(e))
      // each pass runs edge to edge through one of them, always from a new side
      const via = alive.length > 0 ? alive[i % alive.length] : { x: c.px, z: c.pz }
      const ang = i * 2.4 + c.yaw
      const dx = Math.sin(ang)
      const dz = Math.cos(ang)
      const half = T.radius * 0.72
      const ax = via.x - dx * half
      const az = via.z - dz * half
      const bx = via.x + dx * half
      const bz = via.z + dz * half
      this.flashGhost(ax, az, bx, bz, 0.13, `melee_combo${(i % 3) + 1}`)
      const tilt = (i % 3) * 0.55 - 0.55
      host.vfxManager.spawnCutLine(ground(ax, az, 1.25 - tilt), ground(bx, bz, 1.25 + tilt), 5, 0.2)
      host.vfxManager.spawnMoonCut(ground(via.x, via.z, 1.1), ang, { radius: 2.7, roll: tilt * 1.4, flip: i % 2 === 1, sec: 0.26 })
      host.audio.play('rogue_cut')
      host.triggerCamShake(0.1)
      for (const e of alive) {
        this.strike(c, e, T.mul * scale, { poise: 10, quiet: true })
        if (!e.dead) wounds.set(e, (wounds.get(e) ?? 0) + 1)
      }
    })
    // Back in the open on one knee. Silence... then everything opens at once
    this.after(endAt, () => {
      this.vanished = false
      host.setPlayerHidden(false)
      host.setPlayerAnim('skill_sheathe', { force: true, loop: false, lock: T.silence + 0.25 })
    })
    this.after(endAt + T.silence, () => {
      host.vfxManager.breakNightDome()
      this.impact(0.8, 0.12, 'rogue_finish')
      for (const [e, n] of wounds) {
        if (e.dead) continue
        const low = e.hp <= e.maxHp * T.lowHp ? 1 + T.lowHpBonus : 1
        host.vfxManager.spawnWoundBurst(ground(e.x, e.z, 1.1), 1.7)
        this.strike(c, e, n * T.woundMul * scale * low, { poise: 60 })
      }
    })
  }

  // --- Summoner: build the pack, hold the line, call the dragon ---------------------------------

  /** Basic volley of the staff: fox spirits, the third one larger and opening a lotus where it lands. */
  spiritShot(step: 0 | 1 | 2, speed: number): ProjectileStyle {
    const { host } = this
    const last = step === 2
    const p = host.playerGroup.position
    const yaw = Math.atan2(host.aimPoint.x - p.x, host.aimPoint.z - p.z)
    host.vfxManager.openSpiritGate(ground(p.x + Math.sin(yaw) * 1.3, p.z + Math.cos(yaw) * 1.3, 1.35), yaw, last ? 1.15 : 0.75)
    return {
      color: 0x2dd4bf,
      sound: 'shot_spirit',
      speed,
      size: last ? 0.5 : 0.4,
      shape: 'orb',
      mesh: (a) => host.vfxManager.makeSpiritFox(last ? 2.1 : 1.3, last ? 3.4 : 2.3, a),
      onHit: (_e, x, z) => host.vfxManager.landSpirit(x, getWalkableHeight(x, z) + 1.2, z, last),
    }
  }

  private nimbiCall(c: SkillCast): void {
    const T = SKILL_TUNING.summoner.nimbi
    const { host } = this
    host.setPlayerAnim('cast_shoot', { force: true, loop: false, lock: 0.34 })
    if (this.allies.count('nimbi') >= T.max) {
      const oldest = this.allies.find('nimbi')
      if (oldest) {
        this.allies.dismiss(oldest)
        host.vfxManager.spawnShockwave(ground(oldest.x, oldest.z), T.popRadius, 0x5eead4, 0.4)
        host.vfxManager.spawnSummonSparks(oldest.x, getWalkableHeight(oldest.x, oldest.z) + 0.6, oldest.z, 22, 11, 0.7)
        host.audio.play('summon_nimbi_pop', { x: oldest.x, z: oldest.z })
        this.strikeAll(c, circle(oldest.x, oldest.z, T.popRadius), T.popMul, { poise: 20 })
      }
    }
    const x = c.px + c.dirX * 1.4
    const z = c.pz + c.dirZ * 1.4
    const fox = this.allies.spawn('nimbi', x, z, {
      life: T.sec,
      hp: host.state.maxHp * T.hpPct,
      yaw: c.yaw,
      // whoever is under the aim, else the nearest foe
      target: this.allies.nearestEnemy(c.px + c.dirX * c.len, c.pz + c.dirZ * c.len, 5) ?? this.allies.nearestEnemy(c.px, c.pz, 13),
      onEnd: (n) => host.vfxManager.spawnSummonSparks(n.x, getWalkableHeight(n.x, n.z) + 0.5, n.z, 10, 5),
    })
    host.vfxManager.spawnShockwave(ground(fox.x, fox.z), 1.4, 0x5eead4, 0.35)
    host.vfxManager.spawnSummonSparks(fox.x, getWalkableHeight(fox.x, fox.z) + 0.6, fox.z, 14)
  }

  private mossGuard(c: SkillCast): void {
    const T = SKILL_TUNING.summoner.moss
    const { host } = this
    host.setPlayerAnim('cast_raise', { force: true, loop: false, lock: 0.5 })
    const meteor = Boolean(this.allies.find('astraeon'))
    const reach = Math.min(meteor ? 12 : 5, c.len)
    const old = this.allies.find('mossback')
    if (old) this.allies.dismiss(old)
    const a = this.allies.spawn('mossback', c.px + c.dirX * reach, c.pz + c.dirZ * reach, {
      life: T.sec,
      hp: host.state.maxHp * T.hpPct,
      yaw: c.yaw,
      onEnd: (m) => {
        host.vfxManager.spawnShockwave(ground(m.x, m.z), 2.4, 0x4ade80, 0.4)
        host.vfxManager.spawnLeafBurst(m.x, getWalkableHeight(m.x, m.z) + 1.4, m.z, 24)
      },
    })
    const steps = meteor ? 14 : 8
    const height = meteor ? 16 : 5
    a.lift = height
    this.repeat(steps, 0.05, 0.05, (i) => {
      if (a.gone) return
      const t = (i + 1) / steps
      a.lift = height * (1 - t * t)
      if (t < 1) return
      a.lift = 0
      const radius = meteor ? T.meteorRadius : T.landRadius
      if (meteor) host.vfxManager.spawnMeteorImpact(ground(a.x, a.z), radius)
      host.vfxManager.spawnShockwave(ground(a.x, a.z), radius, 0x4ade80, 0.5)
      host.vfxManager.spawnEarthshatter(ground(a.x, a.z), radius * 0.7)
      host.vfxManager.spawnLeafBurst(a.x, getWalkableHeight(a.x, a.z) + 0.8, a.z, meteor ? 32 : 20, 7)
      this.impact(meteor ? 0.7 : 0.35, meteor ? 0.08 : 0.04, meteor ? 'summon_meteor' : 'summon_moss_land')
      this.strikeAll(c, circle(a.x, a.z, radius), meteor ? T.meteorMul : T.landMul, {
        poise: meteor ? 90 : 40,
        status: meteor ? [{ kind: 'stun', dur: T.meteorStun }] : [{ kind: 'slow', dur: 2 }],
      })
    })
  }

  private astraeonDescends(c: SkillCast): void {
    const T = SKILL_TUNING.summoner.dragon
    const { host } = this
    host.setPlayerAnim('cast_raise', { force: true, loop: false, lock: 0.8 })
    const reach = Math.min(T.range, c.len)
    const x = c.px + c.dirX * reach
    const z = c.pz + c.dirZ * reach
    const stay = T.breathTicks * T.every + 0.4
    const leave = 0.9
    const old = this.allies.find('astraeon')
    if (old) this.allies.dismiss(old)
    const a = this.allies.spawn('astraeon', x, z, { life: T.land + stay + leave, hp: 1, yaw: c.yaw })
    const FLY = 18
    const fly = (sec: number, first: number, height: (t: number) => number) => {
      const steps = Math.round(sec / 0.03)
      this.repeat(steps, 0.03, first, (i) => (a.lift = FLY * height((i + 1) / steps)))
    }
    a.lift = FLY
    fly(T.land, 0, (t) => 1 - t * t)
    fly(leave, T.land + stay, (t) => t * t)
    host.vfxManager.spawnPortalSwirl(ground(x, z), 0x818cf8)
    this.after(T.land, () => {
      host.vfxManager.spawnShockwave(ground(x, z), T.landRadius, 0x818cf8, 0.6)
      host.vfxManager.spawnEarthshatter(ground(x, z), T.landRadius)
      host.vfxManager.spawnSummonSparks(x, getWalkableHeight(x, z) + 1, z, 36, 18, 0.8)
      this.impact(0.8, 0.09, 'summon_dragon_land')
      this.strikeAll(c, circle(x, z, T.landRadius), T.landMul, { poise: 70, status: [{ kind: 'stun', dur: T.stun }] })
    })
    let yaw = c.yaw
    const aimBreath = () => (a.yaw = yaw = this.allies.bestCone(x, z, T.breathRange, 0.7) ?? yaw)
    this.after(T.land + 0.05, aimBreath)
    this.repeat(T.breathTicks, T.every, T.land + 0.4, () => {
      if (a.gone) return
      aimBreath()
      const fx = Math.sin(yaw)
      const fz = Math.cos(yaw)
      // from the muzzle, three metres up and just ahead of the chest
      host.audio.play('summon_dragon_breath', { x, z })
      host.vfxManager.spawnStarfire(x + fx * 0.9, getWalkableHeight(x, z) + 2.5, z + fz * 0.9, yaw, T.breathRange, 1.3)
      a.mesh.userData.anim?.play('breath', { force: true })
      // A 90 degree cone; whoever stands under the dragon is caught as well
      this.strikeAll(
        c,
        (e) => {
          const dx = e.x - x
          const dz = e.z - z
          const d = Math.hypot(dx, dz)
          return d <= T.breathRange + e.r && (d <= 2.5 + e.r || (dx * fx + dz * fz) / d >= 0.7)
        },
        T.breathMul,
        { quiet: true, poise: 14 },
      )
    })
  }
}
