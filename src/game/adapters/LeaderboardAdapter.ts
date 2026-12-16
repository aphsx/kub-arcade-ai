export interface RiftRecord {
  walletAddress: string
  playerName: string
  classId: string
  highestTier: number
  bestClearSec: number
  updatedAt: number
}

const LOCAL_RIFT_KEY = 'vr:rift-records:v1'

/**
 * Future-proof seasonal leaderboard boundary.
 *
 * TODO(FUTURE-DB): Implement RemoteLeaderboardAdapter backed by PostgreSQL API
 * for global seasonal KUB/USDT prize pool rankings.
 */
export interface ILeaderboardAdapter {
  readonly mode: 'local' | 'remote'
  getPersonalBest(walletAddress: string): Promise<RiftRecord | null>
  submitRiftClear(record: RiftRecord): Promise<RiftRecord>
}

export class LocalLeaderboardAdapter implements ILeaderboardAdapter {
  public readonly mode = 'local' as const

  public async getPersonalBest(walletAddress: string): Promise<RiftRecord | null> {
    if (typeof window === 'undefined') return null
    try {
      const raw = window.localStorage.getItem(`${LOCAL_RIFT_KEY}:${walletAddress.toLowerCase()}`)
      if (!raw) return null
      return JSON.parse(raw) as RiftRecord
    } catch {
      return null
    }
  }

  public async submitRiftClear(record: RiftRecord): Promise<RiftRecord> {
    const prev = await this.getPersonalBest(record.walletAddress)
    const better =
      !prev ||
      record.highestTier > prev.highestTier ||
      (record.highestTier === prev.highestTier && record.bestClearSec < prev.bestClearSec)

    const best = better ? record : prev
    if (typeof window !== 'undefined' && best) {
      try {
        window.localStorage.setItem(
          `${LOCAL_RIFT_KEY}:${record.walletAddress.toLowerCase()}`,
          JSON.stringify(best),
        )
      } catch {
        // ignore storage quota errors
      }
    }
    return best
  }
}
