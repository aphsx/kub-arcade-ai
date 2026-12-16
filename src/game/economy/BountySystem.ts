import type { BountyEntry } from '@/game/types'

function hashString(str: string): number {
  let h = 2166136261 >>> 0
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function getUtcDayKey(now = new Date()): string {
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')}`
}

function getUtcWeekKey(now = new Date()): string {
  const start = new Date(Date.UTC(now.getUTCFullYear(), 0, 1))
  const diffDays = Math.floor((now.getTime() - start.getTime()) / 86_400_000)
  const week = Math.ceil((diffDays + start.getUTCDay() + 1) / 7)
  return `${now.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

const DAILY_TEMPLATES: Array<Omit<BountyEntry, 'id' | 'period' | 'progress' | 'claimed'>> = [
  {
    title: 'Slay 15 Frontier Monsters',
    target: 15,
    key: 'kills',
    rewardGold: 180,
    rewardDust: 8,
    rewardRiftKey: 1,
  },
  {
    title: 'Hunt 2 Glowing Elite Monsters',
    target: 2,
    key: 'elites',
    rewardGold: 260,
    rewardDust: 14,
    rewardRiftKey: 1,
  },
  {
    title: 'Harvest 8 Resource Nodes',
    target: 8,
    key: 'mines',
    rewardGold: 160,
    rewardDust: 10,
    rewardRiftKey: 0,
  },
  {
    title: 'Forge or Enhance 2 Items',
    target: 2,
    key: 'crafts',
    rewardGold: 200,
    rewardDust: 12,
    rewardRiftKey: 1,
  },
]

const WEEKLY_TEMPLATES: Array<Omit<BountyEntry, 'id' | 'period' | 'progress' | 'claimed'>> = [
  {
    title: 'Weekly: Defeat 3 Regional or World Bosses',
    target: 3,
    key: 'bosses',
    rewardGold: 900,
    rewardDust: 40,
    rewardRiftKey: 2,
  },
  {
    title: 'Weekly: Clear 3 Abyssal Rifts',
    target: 3,
    key: 'rifts',
    rewardGold: 1100,
    rewardDust: 55,
    rewardRiftKey: 3,
  },
]

/**
 * Deterministic UTC-seeded Daily & Weekly Bounties (Zero-DB required).
 * Preserves progress for matching day/week IDs when reloading.
 */
export function generateUtcBounties(existing?: BountyEntry[], now = new Date()): BountyEntry[] {
  const dayKey = getUtcDayKey(now)
  const weekKey = getUtcWeekKey(now)
  const existingMap = new Map<string, BountyEntry>()
  if (existing) {
    for (const b of existing) existingMap.set(b.id, b)
  }

  const out: BountyEntry[] = []
  const seed = hashString(dayKey)
  const pickedDailyIdx = [seed % DAILY_TEMPLATES.length, (seed + 1) % DAILY_TEMPLATES.length, (seed + 2) % DAILY_TEMPLATES.length]

  for (let i = 0; i < pickedDailyIdx.length; i++) {
    const tpl = DAILY_TEMPLATES[pickedDailyIdx[i]]
    const id = `daily_${dayKey}_${tpl.key}`
    const prev = existingMap.get(id)
    out.push(
      prev ?? {
        id,
        period: 'daily',
        progress: 0,
        claimed: false,
        ...tpl,
      },
    )
  }

  const wSeed = hashString(weekKey)
  const wTpl = WEEKLY_TEMPLATES[wSeed % WEEKLY_TEMPLATES.length]
  const wId = `weekly_${weekKey}_${wTpl.key}`
  out.push(
    existingMap.get(wId) ?? {
      id: wId,
      period: 'weekly',
      progress: 0,
      claimed: false,
      ...wTpl,
    },
  )

  return out
}
