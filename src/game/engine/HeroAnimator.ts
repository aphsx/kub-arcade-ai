import * as THREE from 'three'
import type { AnimController } from '@/game/types'

/** World units per second the walk and run clips are made for (GAITS in build-riftborn-knight.mjs) */
export const WALK_CYCLE_SPD = 4.6
export const RUN_CYCLE_SPD = 9.4

/** What the player's body is doing this frame, set by GameEngine. */
export interface HeroMotion {
  /** Ground speed from move input or a dash; 0 while standing */
  speed: number
  /** Travel direction relative to where the chest faces: radians, + = to the character's left */
  dir: number
  run: boolean
  /** Turning speed on the spot, radians per second */
  turn: number
  /** A skill is moving the whole body, so the legs belong to its clip */
  carried: boolean
}

export const stillMotion = (): HeroMotion => ({ speed: 0, dir: 0, run: false, turn: 0, carried: false })

const DEG = Math.PI / 180
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const toward = (v: number, target: number, step: number) => (v < target ? Math.min(target, v + step) : Math.max(target, v - step))

/** Which directional clip to use and how far the hips must turn from it to face the real direction. */
type Way = 'F' | 'B' | 'L' | 'R'
const WAY_YAW: Record<Way, number> = { F: 0, B: Math.PI, L: Math.PI / 2, R: -Math.PI / 2 }
/** Diagonals use the F / B clip with the hips turned 45 degrees; only near-sideways travel sidesteps. */
function pickWay(dir: number, last: Way): Way {
  if (Math.abs(wrap(dir - WAY_YAW[last])) < (last === 'F' || last === 'B' ? 70 : 32) * DEG) return last
  const a = Math.abs(dir)
  if (a < 65 * DEG) return 'F'
  if (a > 115 * DEG) return 'B'
  return dir > 0 ? 'L' : 'R'
}

const _yaw = new THREE.Quaternion()
const _ref = new THREE.Quaternion()
const _inv = new THREE.Quaternion()
const _turn = new THREE.Quaternion()
const _part = new THREE.Quaternion()
const _parent = new THREE.Quaternion()
const _world = new THREE.Quaternion()
const IDENTITY = new THREE.Quaternion()

/**
 * Turns the hips and legs under a chest that keeps facing its target. Runs after the mixer, which
 * skips bones whose value did not change, so the untouched pose is remembered and restored.
 */
class HipTurn {
  private readonly bones: { bone: THREE.Object3D; raw: THREE.Quaternion; out: THREE.Quaternion }[] = []
  private readonly up = new THREE.Vector3(0, 1, 0)

  constructor(root: THREE.Object3D, names: readonly string[]) {
    for (const name of names) {
      const bone = root.getObjectByName(name)
      if (bone) this.bones.push({ bone, raw: new THREE.Quaternion(), out: new THREE.Quaternion(0, 0, 0, 0) })
    }
    const parent = this.bones[0]?.bone.parent
    if (!parent) return
    root.updateMatrixWorld(true)
    const inRoot = root.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(parent.getWorldQuaternion(new THREE.Quaternion()))
    this.up.applyQuaternion(inRoot.invert())
  }

  /** `chestHips`: the hip rotation the spine was posed for, when it is not the one being shown. */
  public apply(angle: number, chestHips?: THREE.Quaternion, weight = 0): void {
    if (this.bones.length < 3) return
    for (const b of this.bones) {
      if (b.bone.quaternion.equals(b.out)) b.bone.quaternion.copy(b.raw)
      else b.raw.copy(b.bone.quaternion)
    }
    const hips = this.bones[0]
    _ref.copy(hips.raw)
    if (chestHips && weight > 0) _ref.slerp(chestHips, weight)
    _yaw.setFromAxisAngle(this.up, angle)
    hips.bone.quaternion.premultiply(_yaw)
    // spread the difference over the spine so the waist does not shear in one joint
    _turn.copy(hips.bone.quaternion).multiply(_inv.copy(_ref).invert())
    _parent.copy(hips.bone.quaternion)
    _world.copy(_ref)
    const last = this.bones.length - 1
    for (let i = 1; i <= last; i++) {
      const b = this.bones[i]
      _world.multiply(b.raw)
      _part.copy(IDENTITY).slerp(_turn, 1 - i / last).multiply(_world)
      b.bone.quaternion.copy(_parent).invert().multiply(_part)
      _parent.copy(_part)
    }
    for (const b of this.bones) b.out.copy(b.bone.quaternion)
  }
}

const LEGS = /Hips|UpLeg|Leg|Foot|Toe/
const TORSO = /Spine|Neck|Head/
type Part = 'legs' | 'torso' | 'arms'
const partOf = (track: string): Part => (LEGS.test(track) ? 'legs' : TORSO.test(track) ? 'torso' : 'arms')

/** Every clip is played as separate legs, torso and arms, so a sword arm can work over walking legs. */
const splitCache = new WeakMap<THREE.AnimationClip, Record<Part, THREE.AnimationClip>>()
function split(clip: THREE.AnimationClip): Record<Part, THREE.AnimationClip> {
  let parts = splitCache.get(clip)
  if (!parts) {
    const cut = (part: Part) =>
      new THREE.AnimationClip(`${clip.name}:${part}`, clip.duration, clip.tracks.filter((t) => partOf(t.name) === part))
    parts = { legs: cut('legs'), torso: cut('torso'), arms: cut('arms') }
    splitCache.set(clip, parts)
  }
  return parts
}

interface Layer {
  actions: Partial<Record<Part, THREE.AnimationAction>>
  duration: number
  w: number
  target: number
  hips?: { evaluate: (t: number) => ArrayLike<number> }
}

/** Clips that need their own legs even while the player pushes a direction. */
const FULL_BODY = /^(skill_|death|spin|jump_leap|dodge_back|dash|block_bash)/
const isGait = (name: string) => name === 'walk' || name === 'sprint'
const ACTION_FADE = 0.08
const GAIT_FADE = 0.13

/**
 * Animation of a hero on the Riftborn rig. Actions (idle, attacks, skills) are full clips picked by
 * name; while moving, the hero's own directional gait (`<Hero>_Walk_F` ...) takes the legs, and the
 * torso and weapon arms too unless an attack is using them.
 */
export class HeroAnimator implements AnimController {
  /** Unused: this controller fades its layers itself */
  public readonly actions: Record<string, THREE.AnimationAction> = {}
  public readonly motion: HeroMotion = stillMotion()
  /** Feet that touched down since the last read, for footstep sounds */
  public footfalls = 0

  private readonly clips = new Map<string, THREE.AnimationClip>()
  private readonly acts = new Map<string, Layer>()
  private readonly gaits = new Map<string, Layer>()
  private readonly arms = new Map<string, Layer>()
  private aliases: Record<string, string> = {}
  private readonly hipTurn: HipTurn
  private readonly atkHips = new THREE.Quaternion()

  private name = ''
  private lock = 0
  private cur: Layer | null = null
  private way: Way = 'F'
  private dash = ''
  private phase = 0
  private pace = 0
  private legW = 0
  private bodyW = 0
  private angle = 0

  constructor(
    public readonly mixer: THREE.AnimationMixer,
    root: THREE.Object3D,
    clips: readonly THREE.AnimationClip[],
    private readonly hero: string,
    private armSet: string,
  ) {
    for (const c of clips) this.clips.set(c.name, c)
    this.hipTurn = new HipTurn(root, ['mixamorigHips', 'mixamorigSpine', 'mixamorigSpine1', 'mixamorigSpine2'])
  }

  public static supports(clips: readonly THREE.AnimationClip[], hero: string | undefined): hero is string {
    return Boolean(hero) && clips.some((c) => c.name === `${hero}_Walk_F`)
  }

  /** Engine animation names -> clip names, and the arms used while moving. Fades over if it changes. */
  public setStance(aliases: Record<string, string>, armSet: string): void {
    const before = this.aliases[this.name]
    this.aliases = aliases
    this.armSet = armSet
    if (this.name && !isGait(this.name) && this.name !== 'dash' && aliases[this.name] !== before) this.play(this.name, { force: true })
  }

  public tick(dt: number): void {
    if (this.lock > 0) this.lock = Math.max(0, this.lock - dt)
  }

  public locked(): boolean {
    return this.lock > 0
  }

  public current(): string {
    return this.name
  }

  public play(name: string, opts: { force?: boolean; loop?: boolean; lock?: number; speed?: number } = {}): boolean {
    const own = isGait(name) || name === 'dash'
    const clip = own ? undefined : this.clips.get(this.aliases[name] ?? '')
    if (!own && !clip) return false
    if (!opts.force && this.lock > 0) return false
    const loop = opts.loop !== false
    if (!opts.force && this.name === name && loop) {
      if (opts.speed != null && this.cur) for (const a of Object.values(this.cur.actions)) a.setEffectiveTimeScale(opts.speed || 1)
      return false
    }
    this.name = name
    this.dash = ''
    if (opts.lock) this.lock = opts.lock
    for (const a of this.acts.values()) a.target = 0
    this.cur = null
    if (clip) {
      const layer = this.layer(this.acts, clip.name)!
      layer.target = 1
      this.cur = layer
      for (const action of Object.values(layer.actions)) {
        action.reset()
        action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1)
        action.clampWhenFinished = !loop
        action.setEffectiveTimeScale(opts.speed || 1)
        action.setEffectiveWeight(layer.w)
        action.play()
      }
    }
    return true
  }

  private layer(from: Map<string, Layer>, clipName: string): Layer | null {
    const have = from.get(clipName)
    if (have) return have
    const clip = this.clips.get(clipName)
    if (!clip) return null
    const layer: Layer = { actions: {}, duration: clip.duration, w: 0, target: 0 }
    for (const [part, cut] of Object.entries(split(clip)) as [Part, THREE.AnimationClip][]) {
      if (cut.tracks.length) layer.actions[part] = this.mixer.clipAction(cut)
    }
    const hips = clip.tracks.find((t) => /Hips\.quaternion$/.test(t.name))
    // createInterpolant is assigned per track by its interpolation mode; the typings leave it out
    if (hips) layer.hips = (hips as unknown as { createInterpolant: () => NonNullable<Layer['hips']> }).createInterpolant()
    from.set(clipName, layer)
    return layer
  }

  /** Points `from` at one clip: it fades in while the others fade out. */
  private aim(from: Map<string, Layer>, clipName: string): Layer | null {
    const layer = this.layer(from, clipName)
    if (!layer) return null
    for (const l of from.values()) l.target = l === layer ? 1 : 0
    return layer
  }

  /** Replaces `mixer.update`: picks the gait, blends the layers and turns the hips. */
  public update(dt: number): void {
    const m = this.motion
    const dashing = this.name === 'dash'
    const moving = m.speed > 0 || isGait(this.name)
    const legsFree = !m.carried && !FULL_BODY.test(this.name)
    const turning = !moving && legsFree && Math.abs(m.turn) > 1.2

    // ---- legs: which clip, how fast
    let wantAngle = 0
    if (dashing) {
      if (!this.dash) {
        this.way = m.speed > 0 ? pickWay(m.dir, 'F') : 'F'
        this.dash = `Dash_${this.way}`
        const dash = this.layer(this.gaits, this.dash)
        for (const a of Object.values(dash?.actions ?? {})) {
          a.reset()
          a.setLoop(THREE.LoopOnce, 1)
          a.clampWhenFinished = true
          a.play()
        }
      }
      this.aim(this.gaits, this.dash)
      if (m.speed > 0) wantAngle = wrap(m.dir - WAY_YAW[this.way])
    } else if (moving) {
      if (m.speed > 0) this.way = pickWay(m.dir, this.way)
      // a swing slows the hero down: under a jog the run clip would float
      const run = m.run && (m.speed === 0 || m.speed > 6.2)
      const layer = this.aim(this.gaits, `${this.hero}_${run ? 'Run' : 'Walk'}_${this.way}`)
      if (m.speed > 0) {
        this.pace = m.speed / (run ? RUN_CYCLE_SPD : WALK_CYCLE_SPD) / (layer?.duration || 1)
        wantAngle = wrap(m.dir - WAY_YAW[this.way])
      } else wantAngle = this.angle
    } else if (turning) {
      const layer = this.aim(this.gaits, `${this.hero}_Step`)
      this.pace = THREE.MathUtils.clamp(Math.abs(m.turn) / 4, 0.7, 1.3) / (layer?.duration || 1)
    }
    if ((moving || turning) && !dashing) {
      // setting off from a stand: begin just before a footfall, so the first step is heard at once
      if (this.legW === 0 && m.speed > 0) this.phase = 0.3
      const before = this.phase
      this.phase += this.pace * dt
      if (m.speed > 0 && this.legW > 0.5) this.footfalls += Math.floor(this.phase * 2) - Math.floor(before * 2)
      this.phase %= 1
    }
    this.aim(this.arms, `Arms_${this.armSet}_${m.run || dashing ? 'Run' : 'Walk'}`)

    // ---- weights
    this.legW = toward(this.legW, dashing || ((moving || turning) && legsFree) ? 1 : 0, dt / GAIT_FADE)
    this.bodyW = toward(this.bodyW, dashing || isGait(this.name) ? 1 : 0, dt / (this.cur ? ACTION_FADE : GAIT_FADE))
    this.fade(this.gaits, dt / (dashing ? 0.05 : GAIT_FADE))
    this.fade(this.arms, dt / GAIT_FADE)
    this.fade(this.acts, dt / ACTION_FADE)
    // with every action faded out there is nothing to blend with, and the bind pose would show through
    const acting = this.total(this.acts) > 0
    const legs = acting ? this.legW : 1
    const body = acting ? this.bodyW : 1
    this.apply(this.acts, 1 - legs, 1 - body, 1 - body)
    this.apply(this.gaits, legs, body, 0)
    this.apply(this.arms, 0, 0, body)
    for (const [name, l] of this.gaits) if (!name.startsWith('Dash_')) this.seek(l)
    for (const l of this.arms.values()) this.seek(l)

    this.mixer.update(dt)

    this.angle = legs > 0.01 ? this.angle + wrap(wantAngle - this.angle) * (1 - Math.exp(-16 * dt)) : 0
    const hips = this.cur?.hips
    const time = this.cur?.actions.legs?.time ?? 0
    if (hips) this.atkHips.fromArray(hips.evaluate(time) as unknown as number[]).normalize()
    this.hipTurn.apply(this.angle * legs, hips ? this.atkHips : undefined, legs * (1 - body))
  }

  private fade(from: Map<string, Layer>, step: number): void {
    for (const l of from.values()) l.w = toward(l.w, l.target, step)
  }

  private total(from: Map<string, Layer>): number {
    let sum = 0
    for (const l of from.values()) sum += l.w
    return sum
  }

  private apply(from: Map<string, Layer>, legs: number, torso: number, arms: number): void {
    const sum = this.total(from) || 1
    for (const l of from.values()) {
      const share = l.w / sum
      this.weigh(l.actions.legs, share * legs, l)
      this.weigh(l.actions.torso, share * torso, l)
      this.weigh(l.actions.arms, share * arms, l)
    }
  }

  private weigh(action: THREE.AnimationAction | undefined, weight: number, layer: Layer): void {
    if (!action) return
    action.setEffectiveWeight(weight)
    // A finished layer leaves the mixer; the current action keeps its clock running under the gait
    if (weight > 0 || layer.target > 0) {
      if (!action.isScheduled()) action.play()
    } else if (layer.w === 0 && action.isScheduled()) action.stop()
  }

  /** Every gait and arm clip sits at the same point of the step, so they can be blended. */
  private seek(layer: Layer): void {
    if (layer.w <= 0) return
    for (const action of Object.values(layer.actions)) {
      action.timeScale = 0
      action.time = this.phase * layer.duration
    }
  }
}
