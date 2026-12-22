import { SKILL_TUNING } from '@/game/combat/skillTuning'
import type { GameState } from '@/game/types'

const T = SKILL_TUNING.berserker.rage

/** Rage a Berserker starts a run with, and drifts back to between fights: enough for one Hell Chain. */
export const RESTING_RAGE = T.resting

export const isBerserk = (state: Pick<GameState, 'classId' | 'berserkTime'>): boolean =>
  state.classId === 'barbarian' && state.berserkTime > 0

/** Adds rage. Returns true when this filled the meter and set off Berserk. Does nothing for other classes. */
export function gainRage(state: GameState, amount: number): boolean {
  if (state.classId !== 'barbarian' || state.berserkTime > 0 || state.dying) return false
  state.resource = Math.min(state.maxResource, state.resource + amount)
  if (state.resource < state.maxResource) return false
  state.berserkTime = T.berserkSec
  return true
}

/** Rage for one swing: the first foe counts most, so wide swings help without filling the meter at once. */
export function swingRage(targets: number, finisher: boolean): number {
  if (targets <= 0) return 0
  return T.swing + Math.min(T.extraFoes, targets - 1) * T.perExtraFoe + (finisher ? T.finisher : 0)
}

/** Rage for a hit taken grows with how much of the health bar it cost. */
export function hurtRage(state: GameState, damage: number): number {
  return Math.min(T.hurtMax, T.hurt + (damage / Math.max(1, state.maxHp)) * T.hurtPerHp)
}

/** Berserk burns the meter down to zero; otherwise rage drifts to its resting level out of combat. */
export function stepRage(state: GameState, dt: number, idleSec: number): void {
  if (state.classId !== 'barbarian' || state.dying) {
    state.berserkTime = 0
    return
  }
  if (state.berserkTime > 0) {
    state.berserkTime = Math.max(0, state.berserkTime - dt)
    state.resource = state.maxResource * (state.berserkTime / T.berserkSec)
    return
  }
  if (idleSec < T.calmAfter || state.resource === T.resting) return
  const step = T.calmPerSec * dt
  state.resource =
    state.resource > T.resting ? Math.max(T.resting, state.resource - step) : Math.min(T.resting, state.resource + step)
}
