import * as THREE from 'three'
import { isOwnedGpuResource, makeAnimController, markOwnedGpuResource, type AssetLibrary } from '@/game/assets/assetLoader'
import { SKILL_TUNING } from '@/game/combat/skillTuning'
import { WEAPON_STANCES } from '@/game/combat/weaponStances'
import { CLASSES } from '@/game/data/catalog'
import { clearPath } from '@/game/ai/pathfinding'
import { SummonBrain, newMind, turnToward, type SummonMind } from '@/game/ai/SummonBrain'
import { moveWithCollisions, settleOnGround } from '@/game/engine/collision'
import { disposeEnemyMesh } from '@/game/engine/entities'
import { makeSummonAnim, type SummonBody } from '@/game/engine/SummonRig'
import { updateStylizedMixer } from '@/game/rendering/style/chibiRig'
import type { VfxManager } from '@/game/rendering/vfx/VfxManager'
import type { SpatialHashGrid } from '@/game/world/SpatialHashGrid'
import { getWalkableHeight } from '@/game/world/Heightmap'
import type { AnimController, ClassId, EnemyEntity, RiverPoint, WorldObstacle } from '@/game/types'

/** Summons fight for the Summoner; decoys (Mage's ice mirror, Assassin's shadow) only draw attacks. */
export type AllyKind = 'nimbi' | 'mossback' | 'astraeon' | 'mirror' | 'shadow'

export interface Ally {
  kind: AllyKind
  x: number
  z: number
  r: number
  hp: number
  maxHp: number
  life: number
  /** Seconds to the next attack */
  atkCd: number
  tauntCd: number
  /** First Nimbi bite is the big pounce */
  pounced: boolean
  /** Height above the ground (Mossback's drop, Astraeon's flight) */
  lift: number
  mesh: THREE.Group
  gone: boolean
  /** Seconds since it appeared */
  age: number
  /** Local obstacle-avoidance & stuck tracking (matches AiController) */
  avoidTimer?: number
  avoidSide?: 1 | -1
  stuckTimer?: number
  /** What Nimbi and Mossback are up to; the others are moved by their skill */
  mind?: SummonMind
  /** Astraeon turns to face this */
  yaw: number
  /** Runs once when time or HP is up, not when dismissed */
  onEnd?: (a: Ally) => void
}

export interface AllyHost {
  scene: THREE.Scene
  assets: AssetLibrary
  playerPos: THREE.Vector3
  camera: THREE.Camera
  vfxManager: VfxManager
  classId: ClassId
  enemies: EnemyEntity[]
  river: RiverPoint[]
  worldObstacles: WorldObstacle[]
  obstacleGrid: SpatialHashGrid<WorldObstacle>
  spawnFloatingText: (x: number, y: number, z: number, text: string, colorClass?: string) => void
}

/** Bosses shake a taunt off sooner, like every other crowd control. */
const BOSS_TAUNT = 0.4

/** Size in the world and footprint of each summon (models after docs/concepts/characters). */
const SUMMON_BODY: Record<SummonBody, { scale: number; r: number }> = {
  nimbi: { scale: 1, r: 0.5 },
  mossback: { scale: 1, r: 1.1 },
  astraeon: { scale: 1.1, r: 2 },
}

/** The Assassin's shadow fights with his own twin-dagger clips. */
const SHADOW_CLIPS = Object.fromEntries(Object.entries(WEAPON_STANCES.dagger.clips).map(([name, clip]) => [name, [clip]]))

export class AllyController {
  readonly list: Ally[] = []
  /** The enemy the player last hit: summons go for it first */
  focus: EnemyEntity | null = null
  private readonly taunts = new Map<EnemyEntity, { ally: Ally; left: number }>()
  private readonly bodies = new Map<AllyKind, THREE.Group[]>()
  private readonly built: THREE.Group[] = []
  private readonly decoyMats = new Map<AllyKind, THREE.MeshStandardMaterial>()
  private readonly barMat = new THREE.MeshBasicMaterial({ color: 0x5eead4, side: THREE.DoubleSide, depthTest: false, transparent: true })
  private readonly barBackMat = new THREE.MeshBasicMaterial({ color: 0x161820, side: THREE.DoubleSide, depthTest: false, transparent: true })
  /** Anchored on its left edge, so scaling X drains the bar toward the left */
  private readonly barGeo = new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0)
  private readonly scratch = new THREE.Vector3()
  private readonly brain: SummonBrain

  constructor(
    private readonly host: AllyHost,
    /** Damage from a summon, in multiples of the player's ATK */
    strike: (e: EnemyEntity, mul: number, poise: number) => void,
    slam: (a: Ally) => void,
  ) {
    this.brain = new SummonBrain(host, this.list, {
      strike,
      slam,
      taunt: (a, radius, sec, calmToo) => this.taunt(a, radius, sec, calmToo),
      tauntedBy: (e) => this.tauntTarget(e),
    })
  }

  spawn(kind: AllyKind, x: number, z: number, opts: { life: number; hp: number; yaw?: number; target?: EnemyEntity | null; onEnd?: (a: Ally) => void }): Ally {
    const mesh = this.takeBody(kind)
    const r = kind in SUMMON_BODY ? SUMMON_BODY[kind as keyof typeof SUMMON_BODY].r : 0.6
    this.scratch.set(x, 0, z)
    if (kind !== 'astraeon') settleOnGround(this.scratch, r, this.host.river, this.host.worldObstacles, { obstacleGrid: this.host.obstacleGrid })
    const a: Ally = {
      kind,
      x: this.scratch.x,
      z: this.scratch.z,
      r,
      hp: opts.hp,
      maxHp: opts.hp,
      life: opts.life,
      atkCd: 0,
      tauntCd: 0,
      pounced: false,
      lift: 0,
      mesh,
      gone: false,
      age: 0,
      yaw: opts.yaw ?? 0,
      mind: kind === 'nimbi' || kind === 'mossback' ? newMind(this.brain.freeSlot(kind), opts.target ?? null) : undefined,
      onEnd: opts.onEnd,
    }
    mesh.rotation.y = opts.yaw ?? 0
    mesh.position.set(a.x, getWalkableHeight(a.x, a.z), a.z)
    this.host.scene.add(mesh)
    this.updateBar(a)
    this.list.push(a)
    return a
  }

  find(kind: AllyKind): Ally | undefined {
    return this.list.find((a) => a.kind === kind && !a.gone)
  }

  count(kind: AllyKind): number {
    return this.list.reduce((n, a) => n + (a.kind === kind && !a.gone ? 1 : 0), 0)
  }

  taunt(ally: Ally, radius: number, sec: number, calmToo = true): void {
    for (const e of this.host.enemies) {
      if (!calmToo && (e.aiState === 'patrol' || e.aiState === 'return')) continue
      if (e.dead || Math.hypot(e.x - ally.x, e.z - ally.z) > radius + e.r) continue
      this.taunts.set(e, { ally, left: e.role === 'boss' ? sec * BOSS_TAUNT : sec })
      if (e.aiState === 'patrol' || e.aiState === 'return') e.aiState = 'chase'
    }
  }

  /** Who this enemy should fight instead of the player, if anyone. */
  tauntTarget(e: EnemyEntity): Ally | null {
    if (this.taunts.size === 0) return null
    const t = this.taunts.get(e)
    return t && !t.ally.gone ? t.ally : null
  }

  damage(a: Ally, amount: number): void {
    if (a.gone || amount <= 0) return
    a.hp = Math.max(0, a.hp - amount)
    this.updateBar(a)
    this.host.spawnFloatingText(a.x, 2.2, a.z, `-${Math.round(amount)}`, 'text-teal-200 text-xs')
    if (a.hp <= 0) this.end(a)
  }

  /** An enemy projectile or ground blast at this spot. Returns true when it struck an ally. */
  damageAt(x: number, z: number, radius: number, amount: number): boolean {
    let struck = false
    for (let i = this.list.length - 1; i >= 0; i--) {
      const a = this.list[i]
      // Nimbi are too quick to hit and Astraeon is beyond harm
      if (!a || a.gone || a.kind === 'nimbi' || a.kind === 'astraeon') continue
      if (Math.hypot(a.x - x, a.z - z) > radius + a.r) continue
      this.damage(a, amount)
      struck = true
    }
    return struck
  }

  /** Soul Bond: the healthiest summon takes part of a hit. Returns what is left for the player. */
  shareDamage(amount: number): number {
    const { share, guardShare } = SKILL_TUNING.summoner.bond
    let best: Ally | null = null
    for (const a of this.list) {
      if (a.gone || (a.kind !== 'nimbi' && a.kind !== 'mossback')) continue
      if (!best || a.kind === 'mossback' || (best.kind !== 'mossback' && a.hp > best.hp)) best = a
    }
    if (!best) return amount
    const taken = Math.min(best.hp, Math.round(amount * (best.kind === 'mossback' ? guardShare : share)))
    this.damage(best, taken)
    return amount - taken
  }

  /** Time or HP is up: runs the ally's ending, then removes it. */
  end(a: Ally): void {
    if (a.gone) return
    this.dismiss(a)
    a.onEnd?.(a)
  }

  /** Pushes a decoy along, stopping at cliffs and walls. */
  shove(a: Ally, dx: number, dz: number): void {
    this.scratch.set(a.x, 0, a.z)
    moveWithCollisions(this.scratch, dx, dz, a.r, this.host.river, this.host.worldObstacles, { obstacleGrid: this.host.obstacleGrid })
    a.x = this.scratch.x
    a.z = this.scratch.z
  }

  /** A shadow body to flash through a skill; hand it back with `returnGhost`. */
  takeGhost(): THREE.Group {
    const body = this.takeBody('shadow')
    this.host.scene.add(body)
    return body
  }

  returnGhost(body: THREE.Group): void {
    this.host.scene.remove(body)
    body.scale.setScalar(1)
    const pool = this.bodies.get('shadow') ?? []
    pool.push(body)
    this.bodies.set('shadow', pool)
  }

  /** Removes an ally without its ending. */
  dismiss(a: Ally): void {
    if (a.gone) return
    a.gone = true
    clearPath(a)
    a.avoidTimer = 0
    a.stuckTimer = 0
    this.host.scene.remove(a.mesh)
    const pool = this.bodies.get(a.kind) ?? []
    pool.push(a.mesh)
    this.bodies.set(a.kind, pool)
    for (const [e, t] of this.taunts) if (t.ally === a) this.taunts.delete(e)
  }

  clear(): void {
    for (const a of this.list) this.dismiss(a)
    this.list.length = 0
    this.taunts.clear()
    this.focus = null
  }

  step(dt: number): void {
    if (this.focus?.dead) this.focus = null
    for (const [e, t] of this.taunts) {
      t.left -= dt
      if (t.left <= 0 || e.dead) this.taunts.delete(e)
    }
    const haste = this.find('astraeon') ? SKILL_TUNING.summoner.dragon.haste : 1
    this.brain.observePlayer(dt)
    // Endings may spawn or remove allies, so walk a snapshot of the length
    for (let i = 0, n = this.list.length; i < n; i++) {
      const a = this.list[i]
      if (a.gone) continue
      a.life -= dt
      a.age += dt
      // the shadow grows out of the ground
      if (a.kind === 'shadow') a.mesh.scale.y = Math.min(1, 0.05 + a.age * 6)
      if (a.life <= 0) {
        this.end(a)
        continue
      }
      a.atkCd = Math.max(0, a.atkCd - dt * haste)
      a.tauntCd = Math.max(0, a.tauntCd - dt)
      const anim = a.mesh.userData.anim as AnimController | undefined
      if (a.mind) {
        this.brain.step(a, this.focus, dt, haste)
        // foxes pop out of the staff; everyone shrinks away at the end
        const grow = a.kind === 'nimbi' ? Math.min(1, 0.2 + a.age * 4) : 1
        a.mesh.scale.setScalar(SUMMON_BODY[a.kind as SummonBody].scale * Math.min(grow, 0.05 + a.life * 4))
      } else if (a.kind === 'astraeon') {
        turnToward(a, a.yaw, 9, dt)
        anim?.play(a.lift > 0.3 ? 'fly' : anim.current() === 'breath' ? 'breath' : 'idle')
      }
      if (a.gone) continue
      a.mesh.position.set(a.x, getWalkableHeight(a.x, a.z) + 0.05 + a.lift, a.z)
      const bar = a.mesh.userData.hpBarGroup as THREE.Object3D | undefined
      if (bar?.visible) bar.quaternion.copy(a.mesh.quaternion).invert().multiply(this.host.camera.quaternion)
      anim?.tick(dt)
      const mixer = a.mesh.userData.mixer as THREE.AnimationMixer | undefined
      if (mixer) updateStylizedMixer(mixer, dt)
    }
    for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i].gone) this.list.splice(i, 1)
  }

  /** Nearest living enemy to a point, preferring the player's current target. */
  nearestEnemy(x: number, z: number, range: number): EnemyEntity | null {
    const f = this.focus
    if (f && !f.dead && Math.hypot(f.x - x, f.z - z) <= range) return f
    let best: EnemyEntity | null = null
    let bestD = range
    for (const e of this.host.enemies) {
      if (e.dead || !e.mesh.visible) continue
      const d = Math.hypot(e.x - x, e.z - z) - e.r
      if (d < bestD) {
        bestD = d
        best = e
      }
    }
    return best
  }

  /** The direction from a point whose cone catches the most foes; null when none is in range. */
  bestCone(x: number, z: number, range: number, cos: number): number | null {
    let best: number | null = null
    let bestScore = 0
    const near = this.host.enemies.filter((e) => !e.dead && e.mesh.visible && Math.hypot(e.x - x, e.z - z) <= range + e.r)
    for (const lead of near) {
      const yaw = Math.atan2(lead.x - x, lead.z - z)
      let score = lead === this.focus ? 0.5 : 0
      for (const e of near) if (Math.cos(Math.atan2(e.x - x, e.z - z) - yaw) >= cos) score += e.role === 'boss' ? 2 : 1
      if (score > bestScore) {
        bestScore = score
        best = yaw
      }
    }
    return best
  }

  dispose(): void {
    this.clear()
    for (const b of this.built) disposeEnemyMesh(b)
    this.built.length = 0
    this.bodies.clear()
    for (const m of this.decoyMats.values()) m.dispose()
    this.decoyMats.clear()
    this.barMat.dispose()
    this.barBackMat.dispose()
    this.barGeo.dispose()
  }

  private updateBar(a: Ally): void {
    const fill = a.mesh.userData.barFill as THREE.Object3D | undefined
    if (fill) fill.scale.x = Math.max(0.01, a.hp / a.maxHp)
  }

  /** Bodies are pooled per kind for the whole session: summoning must not allocate GPU resources each time. */
  private takeBody(kind: AllyKind): THREE.Group {
    const parked = this.bodies.get(kind)?.pop()
    const body = parked ?? (kind === 'mirror' || kind === 'shadow' ? this.buildDecoy(kind) : this.buildSummon(kind))
    if (!parked) this.built.push(body)
    body.rotation.set(0, 0, 0)
    ;(body.userData.anim as AnimController | undefined)?.play('idle', { force: true })
    return body
  }

  private buildSummon(kind: SummonBody): THREE.Group {
    const def = SUMMON_BODY[kind]
    const body = new THREE.Group()
    const packed = this.host.assets.cloneChar(`summon_${kind}`)
    if (packed) {
      body.add(packed.root)
      body.userData.anim = makeSummonAnim(kind, packed.root)
    }
    // only Mossback stands long enough to need a health bar
    if (kind === 'mossback') {
      const bar = new THREE.Group()
      bar.position.y = 2.75
      const back = new THREE.Mesh(this.barGeo, this.barBackMat)
      const fill = new THREE.Mesh(this.barGeo, this.barMat)
      back.position.x = -0.64
      back.scale.set(1.28, 0.17, 1)
      fill.scale.set(1.2, 0.1, 1)
      back.renderOrder = 20
      fill.renderOrder = 21
      const drain = new THREE.Group()
      drain.position.set(-0.6, 0, 0.001)
      drain.add(fill)
      bar.add(back, drain)
      body.add(bar)
      body.userData.hpBarGroup = bar
      body.userData.barFill = drain
    }
    body.scale.setScalar(def.scale)
    return body
  }

  /** A see-through copy of the player's own class body. */
  private buildDecoy(kind: 'mirror' | 'shadow'): THREE.Group {
    const g = new THREE.Group()
    const { assets } = this.host
    const packed = assets.cloneChar(CLASSES[this.host.classId].modelKey)
    if (!packed) return g
    let mat = this.decoyMats.get(kind)
    if (!mat) {
      const ice = kind === 'mirror'
      mat = new THREE.MeshStandardMaterial({
        color: ice ? 0xa5e8ff : 0x150b26,
        emissive: ice ? 0x2a9bd6 : 0x4a1070,
        emissiveIntensity: ice ? 0.55 : 0.38,
        roughness: 0.25,
        transparent: true,
        opacity: ice ? 0.72 : 0.88,
      })
      this.decoyMats.set(kind, mat)
    }
    const shared = mat
    packed.root.scale.setScalar(1.05)
    packed.root.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh) m.material = shared
    })
    if (kind === 'shadow') {
      for (const hand of ['handslotr', 'handslotl']) {
        const dagger = assets.cloneWeaponModel('wpn_dagger_a')
        const bone = packed.root.getObjectByName(hand)
        if (!dagger || !bone) continue
        dagger.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = shared
        })
        dagger.rotation.set(0, hand === 'handslotl' ? Math.PI : 0, hand === 'handslotl' ? 0 : 0.25)
        bone.add(dagger)
      }
    }
    g.add(packed.root)
    const mixer = new THREE.AnimationMixer(packed.root)
    const actions =
      packed.animations === assets.sharedRigAnimations
        ? assets.bindSharedAnims(mixer, packed.root)
        : assets.bindClipAnims(mixer, packed.animations, kind === 'shadow' ? SHADOW_CLIPS : { idle: ['Idle'] })
    g.userData.mixer = mixer
    g.userData.anim = makeAnimController(mixer, actions)
    return g
  }
}
