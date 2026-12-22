import * as THREE from 'three'
import type { AnimController } from '@/game/types'

/**
 * Poses the three summon models (scripts/blender/build_summons.py) in code. Their bones all rest
 * unrotated: +Y up, +Z forward, +X the creature's left. So a negative X turn swings a limb forward,
 * and a positive Z turn raises whatever sticks out to the left.
 */
export type SummonBody = 'nimbi' | 'mossback' | 'astraeon'

const BONES = ['root', 'body', 'head', 'armL', 'armR', 'legL', 'legR', 'tail1', 'tail2', 'tail3', 'wingL', 'wingR'] as const
type BoneName = (typeof BONES)[number]

/** How long one-shot clips play */
const ONCE: Record<string, number> = { melee: 0.4, melee_axe: 0.7, breath: 0.45, land: 0.4, roar: 0.6 }

const wave = (t: number, speed: number, phase = 0) => Math.sin(t * speed + phase)
const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

export function makeSummonAnim(kind: SummonBody, root: THREE.Object3D): AnimController {
  const bones: Partial<Record<BoneName, THREE.Object3D>> = {}
  const rest: Partial<Record<BoneName, THREE.Vector3>> = {}
  for (const name of BONES) {
    const b = root.getObjectByName(name)
    if (!b) continue
    bones[name] = b
    rest[name] = b.position.clone()
  }
  const big = kind === 'mossback'
  let state = 'idle'
  let lock = 0
  let time = Math.random() * 10
  let age = 0
  let rate = 1
  let gait = 0
  /** Where each bone is heading: poses ease in, so changing one never snaps */
  const goalTurn = new Map<BoneName, THREE.Vector3>()
  const goalMove = new Map<BoneName, THREE.Vector3>()
  for (const name of Object.keys(bones) as BoneName[]) {
    goalTurn.set(name, new THREE.Vector3())
    goalMove.set(name, new THREE.Vector3())
  }

  const turn = (name: BoneName, x = 0, y = 0, z = 0) => goalTurn.get(name)?.set(x, y, z)
  const move = (name: BoneName, x = 0, y = 0, z = 0) => {
    goalMove.get(name)?.set(x, y, z)
  }

  const pose = () => {
    const once = ONCE[state]
    // 0 → 1 over a one-shot, and its strike: wind up, hit at 40%, settle
    const k = once ? clamp01(age / once) : 0
    const hit = once ? (k < 0.25 ? -k / 0.25 : k < 0.45 ? -1 + (k - 0.25) / 0.1 : 1 - (k - 0.45) / 0.55) : 0
    const run = state === 'sprint' || state === 'walk'
    const wide = state === 'walk' ? 0.6 : 1
    const fly = state === 'fly'
    const step = run ? Math.sin(gait) * wide : 0
    const bob = Math.abs(step)
    const breathe = wave(time, big ? 1.6 : 2.6)

    move('body', 0, breathe * (big ? 0.015 : 0.008) + bob * (big ? 0.07 : 0.06), 0)
    turn('body', (run ? (big ? 0.12 : 0.22) * wide : 0) + breathe * 0.012, 0, big && run ? step * 0.1 : 0)
    turn('head', wave(time, 1.1, 1) * 0.04 - (run ? 0.1 : 0), wave(time, 0.6) * (run ? 0.04 : 0.14), 0)
    turn('legL', step * (big ? 0.5 : 0.85), 0, 0)
    turn('legR', -step * (big ? 0.5 : 0.85), 0, 0)
    turn('armL', -step * (big ? 0.45 : 0.7), 0, breathe * 0.04)
    turn('armR', step * (big ? 0.45 : 0.7), 0, -breathe * 0.04)
    const sway = wave(time, run ? 9 : 2.2)
    turn('tail1', 0, sway * 0.25, 0)
    turn('tail2', run ? 0.12 : wave(time, 2.2, 1) * 0.08, wave(time, run ? 9 : 2.2, -0.9) * 0.28, 0)
    turn('tail3', 0, wave(time, run ? 9 : 2.2, -1.8) * 0.3, 0)
    const flap = fly ? wave(time, 9) * 0.7 : wave(time, 1.8) * 0.14
    turn('wingL', 0, fly ? 0.1 : 0.22, flap)
    turn('wingR', 0, fly ? -0.1 : -0.22, -flap)

    if (fly) {
      turn('body', 0.45, 0, 0)
      turn('legL', 0.7, 0, 0)
      turn('legR', 0.7, 0, 0)
      turn('armL', -0.5, 0, 0.35)
      turn('armR', -0.5, 0, -0.35)
    } else if (state === 'ready') {
      // On guard, facing the foe
      move('body', 0, big ? -0.05 : -0.03 + Math.abs(wave(time, 5)) * 0.03, 0)
      turn('body', big ? 0.1 : 0.2, 0, 0)
      turn('head', -0.12, 0, 0)
      turn('armL', big ? -0.55 : -0.5, 0, 0.12)
      turn('armR', big ? -0.55 : -0.5, 0, -0.12)
    } else if (state === 'crouch') {
      move('body', 0, -0.09, -0.06)
      turn('body', 0.42, 0, 0)
      turn('head', -0.4, 0, 0)
      turn('legL', -0.4, 0, 0)
      turn('legR', -0.4, 0, 0)
      turn('armL', 0.5, 0, 0)
      turn('armR', 0.5, 0, 0)
      turn('tail1', -0.35, wave(time, 14) * 0.25, 0)
    } else if (state === 'leap') {
      turn('body', 0.6, 0, 0)
      turn('head', -0.4, 0, 0)
      turn('legL', 0.9, 0, 0)
      turn('legR', 0.7, 0, 0)
      turn('armL', -1.9, 0, 0.1)
      turn('armR', -1.9, 0, -0.1)
      turn('tail1', 0.35, 0, 0)
    } else if (state === 'sit') {
      move('body', 0, -0.13 + breathe * 0.008, -0.04)
      turn('body', -0.12, 0, 0)
      turn('head', 0.1 + wave(time, 1.1) * 0.04, wave(time, 0.7) * 0.3, wave(time, 0.45) * 0.1)
      turn('legL', -1.35, 0, 0.15)
      turn('legR', -1.35, 0, -0.15)
      turn('armL', -0.25, 0, -0.1)
      turn('armR', -0.25, 0, 0.1)
      turn('tail1', 0, wave(time, 3.2) * 0.4, 0)
    } else if (state === 'fall') {
      turn('body', 0.15, 0, 0)
      turn('armL', 0, 0, 1.5)
      turn('armR', 0, 0, -1.5)
      turn('legL', -0.5, 0, 0)
      turn('legR', 0.3, 0, 0)
    } else if (state === 'land') {
      const low = 1 - k * k
      move('body', 0, -0.24 * low, 0.08 * low)
      turn('body', 0.4 * low, 0, 0)
      turn('armL', -0.7 * low, 0, 0.35 * low)
      turn('armR', -0.7 * low, 0, -0.35 * low)
    } else if (state === 'roar') {
      // Chest out, fists drumming on it
      const beat = Math.sin(k * Math.PI * 6)
      turn('body', -0.18, 0, 0)
      turn('head', -0.2, 0, 0)
      turn('armL', -1.25 + beat * 0.35, 0.7, 0.2)
      turn('armR', -1.25 - beat * 0.35, -0.7, -0.2)
    } else if (state === 'melee') {
      // Nimbi pounces
      move('body', 0, Math.sin(k * Math.PI) * 0.22, Math.max(0, hit) * 0.28)
      turn('body', Math.max(0, hit) * 0.5, 0, 0)
      turn('armL', -Math.max(0, hit) * 1.7, 0, 0.15)
      turn('armR', -Math.max(0, hit) * 1.7, 0, -0.15)
      turn('head', -Math.max(0, hit) * 0.25, 0, 0)
    } else if (state === 'melee_axe') {
      // Mossback raises both fists and drops them
      const up = hit < 0 ? -hit : 0
      const down = Math.max(0, hit)
      move('body', 0, up * 0.1 - down * 0.16, down * 0.12)
      turn('body', down * 0.42 - up * 0.16, 0, 0)
      turn('armL', -up * 2.5 - down * 1.15, 0, up * 0.3)
      turn('armR', -up * 2.5 - down * 1.15, 0, -up * 0.3)
    } else if (state === 'breath') {
      // Astraeon leans in and breathes, wings spread
      const lean = Math.sin(Math.min(1, k * 2) * Math.PI * 0.5)
      turn('body', lean * 0.2, 0, 0)
      turn('head', lean * 0.12 + wave(time, 30) * 0.025, 0, 0)
      turn('wingL', 0, 0, 0.2 + wave(time, 7) * 0.12)
      turn('wingR', 0, 0, -0.2 - wave(time, 7) * 0.12)
      turn('armL', -0.55, 0, 0.45)
      turn('armR', -0.55, 0, -0.45)
    }
  }

  const ease = (dt: number) => {
    const k = 1 - Math.exp(-(ONCE[state] ? 32 : 16) * dt)
    for (const [name, to] of goalTurn) {
      const b = bones[name]
      if (!b) continue
      const r = b.rotation
      r.set(r.x + (to.x - r.x) * k, r.y + (to.y - r.y) * k, r.z + (to.z - r.z) * k)
      const home = rest[name]
      const by = goalMove.get(name)
      if (!home || !by) continue
      b.position.x += (home.x + by.x - b.position.x) * k
      b.position.y += (home.y + by.y - b.position.y) * k
      b.position.z += (home.z + by.z - b.position.z) * k
    }
  }

  return {
    actions: {},
    mixer: new THREE.AnimationMixer(root),
    tick(dt: number) {
      time += dt
      age += dt
      gait += dt * (big ? 6.5 : 15) * rate
      lock = Math.max(0, lock - dt)
      if (ONCE[state] && age >= ONCE[state]) state = 'idle'
      pose()
      ease(dt)
    },
    locked: () => lock > 0,
    current: () => state,
    play(name, opts = {}) {
      if (!opts.force && lock > 0) return false
      rate = opts.speed ?? 1
      // a one-shot plays out before a stance or gait replaces it
      if (!opts.force && (state === name || ONCE[state])) return false
      state = name
      age = 0
      lock = opts.lock ?? 0
      return true
    },
  }
}
