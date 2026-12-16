import { LocalLeaderboardAdapter, type ILeaderboardAdapter } from './LeaderboardAdapter'
import { LegacyV1MintAdapter, type IMintService } from './MintAdapter'
import { SoloOfflineNetworkAdapter, type INetworkPresenceAdapter } from './NetworkAdapter'
import { LocalStoragePersistenceAdapter, type IPersistenceAdapter } from './PersistenceAdapter'
import { LocalCryptoRngAdapter, type IRngProvider } from './RngAdapter'

export type {
  ILeaderboardAdapter,
  IMintService,
  INetworkPresenceAdapter,
  IPersistenceAdapter,
  IRngProvider,
}

export interface GameAdapters {
  persistence: IPersistenceAdapter
  rng: IRngProvider
  mint: IMintService
  network: INetworkPresenceAdapter
  leaderboard: ILeaderboardAdapter
}

/**
 * Central adapter factory — Zero-Infra Vercel defaults.
 * Swap individual adapters here when Track B infrastructure (DB / V2 Contracts / WS) is provisioned.
 */
export function createDefaultAdapters(): GameAdapters {
  return {
    persistence: new LocalStoragePersistenceAdapter(),
    rng: new LocalCryptoRngAdapter(),
    mint: new LegacyV1MintAdapter(),
    network: new SoloOfflineNetworkAdapter(),
    leaderboard: new LocalLeaderboardAdapter(),
  }
}
