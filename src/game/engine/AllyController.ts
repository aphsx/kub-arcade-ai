import * as THREE from 'three'
import { isOwnedGpuResource, makeAnimController, markOwnedGpuResource, type AssetLibrary } from '@/game/assets/assetLoader'
import { SKILL_TUNING } from '@/game/combat/skillTuning'
import { WEAPON_STANCES } from '@/game/combat/weaponStances'
import { CLASSES } from '@/game/data/catalog'
import { clearPath, currentWaypoint, requestPath } from '@/game/ai/pathfinding'
import { moveWithCollisions, settleOnGround } from '@/game/engine/collision'
import { createEnemyMesh, disposeEnemyMesh } from '@/game/engine/entities'
import { updateStylizedMixer } from '@/game/rendering/style/chibiRig'
import type { SpatialHashGrid } from '@/game/world/SpatialHashGrid'
import { getWalkableHeight } from '@/game/world/Heightmap'
import type { AnimController, ClassId, EnemyEntity, EnemyType, RiverPoint, WorldObstacle } from '@/game/types'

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
  /** Runs once when time or HP is up, not when dismissed */
  onEnd?: (a: Ally) => void
}

export interface AllyHost {
  scene: THREE.Scene
  assets: AssetLibrary
  playerPos: THREE.Vector3
  camera: THREE.Camera
  classId: ClassId
  enemies: EnemyEntity[]
  river: RiverPoint[]
  worldObstacles: WorldObstacle[]
  obstacleGrid: SpatialHashGrid<WorldObstacle>
  spawnFloatingText: (x: number, y: number, z: number, text: string, colorClass?: string) => void
}

const NIMBI_LEASH = 14
const NIMBI_REACH = 1.5
/** Further than this and a summon is brought back beside the player. */
const TELEPORT_DIST = 26
/** Bosses shake a taunt off sooner, like every other crowd control. */
const BOSS_TAUNT = 0.4

/**
 * Placeholder bodies until the real summon models arrive (docs/concepts/characters/MODEL_BRIEF.md):
 * swap a row here for the finished asset.
 */
const SUMMON_BODY: Record<'nimbi' | 'mossback' | 'astraeon', { type: EnemyType; scale: number; tint: number; r: number }> = {
  nimbi: { type: 'flame_drake', scale: 0.42, tint: 0x9ff3ea, r: 0.5 },
  mossback: { type: 'moss_golem', scale: 1.15, tint: 0x5fae5a, r: 1.1 },
  astraeon: { type: 'flame_drake', scale: 2.3, tint: 0x6d78f0, r: 2 },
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
  private readonly scratch = new THREE.Vector3()

  constructor(
    private readonly host: AllyHost,
    /** Damage from a summon, in multiples of the player's ATK */
    private readonly strike: (e: EnemyEntity, mul: number, poise: number) => void,
    private readonly slam: (a: Ally) => void,
  ) {}

  spawn(kind: AllyKind, x: number, z: number, opts: { life: number; hp: number; yaw?: number; onEnd?: (a: Ally) => void }): Ally {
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

  taunt(ally: Ally, radius: number, sec: number): void {
    for (const e of this.host.enemies) {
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
      if (a.kind === 'nimbi') this.stepNimbi(a, i, dt, anim)
      else if (a.kind === 'mossback') this.stepMossback(a, dt, anim)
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

  dispose(): void {
    this.clear()
    for (const b of this.built) disposeEnemyMesh(b)
    this.built.length = 0
    this.bodies.clear()
    for (const m of this.decoyMats.values()) m.dispose()
    this.decoyMats.clear()
    this.barMat.dispose()
  }

  private stepNimbi(a: Ally, index: number, dt: number, anim?: AnimController): void {
    const T = SKILL_TUNING.summoner.nimbi
    const p = this.host.playerPos
    this.recallIfLost(a)
    const foe = this.nearestEnemy(p.x, p.z, NIMBI_LEASH)
    if (foe) {
      const d = this.walk(a, foe.x, foe.z, foe.r + NIMBI_REACH, a.pounced ? 11 : 19, dt, anim)
      if (d <= foe.r + NIMBI_REACH + 0.2 && a.atkCd <= 0) {
        a.atkCd = T.every
        anim?.play('melee', { force: true, loop: false, lock: 0.4, speed: 1.4 })
        this.strike(foe, a.pounced ? T.biteMul : T.pounceMul, a.pounced ? 6 : 24)
        a.pounced = true
      }
      return
    }
    // Trot along in a loose fan behind the player
    const ang = index * 2.2
    this.walk(a, p.x + Math.cos(ang) * 2.4, p.z + Math.sin(ang) * 2.4, 0.5, 10, dt, anim)
  }

  private stepMossback(a: Ally, dt: number, anim?: AnimController): void {
    const T = SKILL_TUNING.summoner.moss
    if (a.lift > 0) return
    this.recallIfLost(a)
    if (a.tauntCd <= 0) {
      a.tauntCd = 3
      this.taunt(a, T.taunt, 3)
    }
    const p = this.host.playerPos
    const foe = this.nearestEnemy(p.x, p.z, 10)
    if (!foe) {
      this.walk(a, p.x, p.z, 3.4, 7, dt, anim)
      return
    }
    const reach = T.slamRadius - 0.6 + foe.r
    if (this.walk(a, foe.x, foe.z, reach, 6, dt, anim) <= reach + 0.2 && a.atkCd <= 0) {
      a.atkCd = T.every
      anim?.play('melee_axe', { force: true, loop: false, lock: 0.7 })
      this.slam(a)
    }
  }

  private recallIfLost(a: Ally): void {
    const p = this.host.playerPos
    if (Math.hypot(a.x - p.x, a.z - p.z) <= TELEPORT_DIST) return
    this.scratch.set(p.x + 1.5, 0, p.z + 1.5)
    settleOnGround(this.scratch, a.r, this.host.river, this.host.worldObstacles, { obstacleGrid: this.host.obstacleGrid })
    a.x = this.scratch.x
    a.z = this.scratch.z
    clearPath(a)
    a.avoidTimer = 0
    a.stuckTimer = 0
  }

  /** Walks toward a point using local obstacle steering + Grid A* fallback. Returns distance to goal. */
  private walk(a: Ally, goalX: number, goalZ: number, stop: number, speed: number, dt: number, anim?: AnimController): number {
    const prevX = a.x
    const prevZ = a.z
    const distGoal = Math.hypot(goalX - prevX, goalZ - prevZ)
    if (distGoal <= stop || anim?.locked()) {
      if (distGoal > 0.05) a.mesh.rotation.y = Math.atan2(goalX - prevX, goalZ - prevZ)
      a.stuckTimer = 0
      if (anim && !anim.locked()) anim.play('idle')
      return distGoal
    }

    const nowMs = performance.now()
    let tx = goalX
    let tz = goalZ
    const wp = currentWaypoint(a, nowMs, prevX, prevZ, goalX, goalZ)
    if (wp) {
      tx = wp.x
      tz = wp.z
    }
    const dx = tx - prevX
    const dz = tz - prevZ
    const d = Math.hypot(dx, dz)
    if (d < 0.02) {
      if (anim && !anim.locked()) anim.play('idle')
      return distGoal
    }

    const step = Math.min(speed * dt, wp ? d : distGoal - stop)
    if (step <= 0.0001) return distGoal
    const baseDirX = dx / d
    const baseDirZ = dz / d
    const colOpts = { obstacleGrid: this.host.obstacleGrid }
    const colR = a.r * 0.6

    const trySteer = (angleRad: number): { x: number; z: number; moved: number } => {
      const cs = Math.cos(angleRad)
      const sn = Math.sin(angleRad)
      const sx = baseDirX * cs - baseDirZ * sn
      const sz = baseDirX * sn + baseDirZ * cs
      this.scratch.set(prevX, 0, prevZ)
      moveWithCollisions(this.scratch, sx * step, sz * step, colR, this.host.river, this.host.worldObstacles, colOpts)
      return { x: this.scratch.x, z: this.scratch.z, moved: Math.hypot(this.scratch.x - prevX, this.scratch.z - prevZ) }
    }

    let avoidTimer = a.avoidTimer ?? 0
    const prefSide: 1 | -1 = a.avoidSide ?? (a.kind === 'nimbi' ? 1 : -1)
    let chosen = avoidTimer > 0 ? trySteer(prefSide * 1.08) : trySteer(0)
    if (avoidTimer > 0) {
      avoidTimer = Math.max(0, avoidTimer - dt)
      a.avoidTimer = avoidTimer
    }

    if (step > 0.01 && chosen.moved < step * 0.48) {
      const probeAngles = [prefSide * 1.15, -prefSide * 1.15, prefSide * 1.85, -prefSide * 1.85]
      let best = chosen
      let bestSide: 1 | -1 = prefSide
      for (let i = 0; i < probeAngles.length; i++) {
        const cand = trySteer(probeAngles[i])
        if (cand.moved > best.moved + 0.004) {
          best = cand
          bestSide = probeAngles[i] >= 0 ? 1 : -1
        }
      }
      if (best.moved > chosen.moved + 0.002) {
        chosen = best
        a.avoidSide = bestSide
        a.avoidTimer = 0.65
      }
    }

    // Track prolonged stalling and request a rate-limited Grid A* route around cliffs/water
    if (step > 0.01 && chosen.moved < step * 0.25) {
      a.stuckTimer = (a.stuckTimer ?? 0) + dt
      if (a.stuckTimer >= 0.28) {
        a.stuckTimer = 0
        if (requestPath(a, nowMs, prevX, prevZ, goalX, goalZ)) {
          a.avoidTimer = 0
        } else {
          a.avoidSide = prefSide === 1 ? -1 : 1
          a.avoidTimer = 0.65
        }
      }
    } else {
      a.stuckTimer = 0
    }

    a.x = chosen.x
    a.z = chosen.z
    const mdx = chosen.x - prevX
    const mdz = chosen.z - prevZ
    if (mdx * mdx + mdz * mdz > 0.0001) {
      a.mesh.rotation.y = Math.atan2(mdx, mdz)
    } else if (d > 0.05) {
      a.mesh.rotation.y = Math.atan2(dx, dz)
    }
    anim?.play('sprint')
    return Math.hypot(goalX - a.x, goalZ - a.z)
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

  private buildSummon(kind: 'nimbi' | 'mossback' | 'astraeon'): THREE.Group {
    const def = SUMMON_BODY[kind]
    const body = createEnemyMesh(def.type, this.host.assets)
    const bar = body.userData.hpBarGroup as THREE.Object3D | undefined
    body.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh || !m.material) return
      for (let p: THREE.Object3D | null = m; p; p = p.parent) if (p === bar) return
      const own = (mat: THREE.Material) => {
        const c = (isOwnedGpuResource(mat) ? mat : markOwnedGpuResource(mat.clone())) as THREE.MeshStandardMaterial
        c.color?.setHex(def.tint)
        if (c.emissive) {
          c.emissive.setHex(def.tint)
          c.emissiveIntensity = 0.22
        }
        return c
      }
      m.material = Array.isArray(m.material) ? m.material.map(own) : own(m.material)
    })
    if (bar) {
      bar.visible = kind === 'mossback'
      const fill = bar.getObjectByName('hpFill') as THREE.Mesh | undefined
      if (fill) {
        fill.material = this.barMat
        body.userData.barFill = fill
      }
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
