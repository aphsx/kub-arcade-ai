import type { ActiveStatusEffect, EnemyEntity, StatusEffectKind } from '@/game/types'

export function applyStatusToEnemy(
  enemy: EnemyEntity,
  kind: StatusEffectKind,
  duration: number,
  opts?: { dps?: number; magnitude?: number },
): void {
  if (!enemy.statuses) enemy.statuses = []
  // Bosses are immune to full freeze/stun lockouts for > 0.6s
  const effectiveDuration =
    enemy.role === 'boss' && (kind === 'stun' || kind === 'freeze')
      ? Math.min(0.6, duration * 0.4)
      : duration

  const existing = enemy.statuses.find((s) => s.kind === kind)
  if (existing) {
    existing.remaining = Math.max(existing.remaining, effectiveDuration)
    if (opts?.dps !== undefined) existing.dps = Math.max(existing.dps ?? 0, opts.dps)
    if (opts?.magnitude !== undefined) existing.magnitude = Math.max(existing.magnitude ?? 0, opts.magnitude)
    return
  }

  enemy.statuses.push({
    kind,
    remaining: effectiveDuration,
    dps: opts?.dps,
    magnitude: opts?.magnitude,
  })
}

export function hasEnemyStatus(enemy: EnemyEntity, kind: StatusEffectKind): boolean {
  return Boolean(enemy.statuses?.some((s) => s.kind === kind && s.remaining > 0))
}

export function getEnemySpeedMultiplier(enemy: EnemyEntity): number {
  if (!enemy.statuses || enemy.statuses.length === 0) return 1
  if (hasEnemyStatus(enemy, 'stun') || hasEnemyStatus(enemy, 'freeze')) return 0
  const slow = enemy.statuses.find((s) => s.kind === 'slow' && s.remaining > 0)
  if (slow) return Math.max(0.25, 1 - (slow.magnitude ?? 0.45))
  return 1
}

export function getEnemyEffectiveDef(enemy: EnemyEntity): number {
  const baseDef = enemy.def ?? 15
  if (hasEnemyStatus(enemy, 'armor_break')) {
    return Math.round(baseDef * 0.75)
  }
  return baseDef
}

export function tickEnemyStatuses(
  enemy: EnemyEntity,
  dt: number,
  isMoving: boolean,
): { dotDamage: number; burnDamage: number; bleedDamage: number; expired: ActiveStatusEffect[] } {
  if (!enemy.statuses || enemy.statuses.length === 0) {
    return { dotDamage: 0, burnDamage: 0, bleedDamage: 0, expired: [] }
  }

  let burnDamage = 0
  let bleedDamage = 0
  const expired: ActiveStatusEffect[] = []

  for (let i = enemy.statuses.length - 1; i >= 0; i--) {
    const s = enemy.statuses[i]
    s.remaining -= dt
    if (s.kind === 'burn' && s.dps) {
      burnDamage += s.dps * dt
    } else if (s.kind === 'bleed' && s.dps) {
      // Bleed ticks 50% faster on moving enemies
      bleedDamage += s.dps * dt * (isMoving ? 1.5 : 1.0)
    }
    if (s.remaining <= 0) {
      expired.push(s)
      enemy.statuses.splice(i, 1)
    }
  }

  return { dotDamage: burnDamage + bleedDamage, burnDamage, bleedDamage, expired }
}
