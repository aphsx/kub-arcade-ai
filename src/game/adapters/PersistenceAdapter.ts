import {
  readWalletSave,
  writeWalletSave,
  type WalletPlayerSave,
} from '@/config/economy'

export const SAVE_SCHEMA_VERSION = 2

export interface VersionedSavePayload extends WalletPlayerSave {
  schemaVersion?: number
}

/**
 * Future-proof persistence boundary.
 * Default implementation uses browser localStorage + JSON Export/Import (Zero-Infra Vercel).
 *
 * TODO(FUTURE-DB): Implement PostgresPersistenceAdapter backed by Next.js API + PostgreSQL/Supabase
 * once DATABASE_URL is configured on Vercel.
 */
export interface IPersistenceAdapter {
  readonly mode: 'local' | 'remote'
  loadProfile(walletAddress: string): Promise<VersionedSavePayload | null>
  saveProfile(walletAddress: string, state: VersionedSavePayload): Promise<void>
  exportBackupJson(state: VersionedSavePayload): string
  importBackupJson(raw: string): VersionedSavePayload
}

export class LocalStoragePersistenceAdapter implements IPersistenceAdapter {
  public readonly mode = 'local' as const

  public async loadProfile(walletAddress: string): Promise<VersionedSavePayload | null> {
    const raw = readWalletSave(walletAddress)
    if (!raw) return null
    return this.migrate(raw as VersionedSavePayload)
  }

  public async saveProfile(walletAddress: string, state: VersionedSavePayload): Promise<void> {
    const payload: VersionedSavePayload = {
      ...state,
      schemaVersion: SAVE_SCHEMA_VERSION,
      updatedAt: Date.now(),
    }
    writeWalletSave(walletAddress, payload)
  }

  public exportBackupJson(state: VersionedSavePayload): string {
    const payload: VersionedSavePayload = {
      ...state,
      schemaVersion: SAVE_SCHEMA_VERSION,
      updatedAt: Date.now(),
    }
    return JSON.stringify(payload, null, 2)
  }

  public importBackupJson(raw: string): VersionedSavePayload {
    const parsed = JSON.parse(raw) as Partial<VersionedSavePayload>
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.gold !== 'number' ||
      !Array.isArray(parsed.gridItems)
    ) {
      throw new Error('Invalid Verdant Realms backup JSON')
    }
    return this.migrate(parsed as VersionedSavePayload)
  }

  private migrate(save: VersionedSavePayload): VersionedSavePayload {
    const stats = save.stats
    const migratedStats = stats
      ? {
          str: stats.str ?? 10,
          agi: stats.agi ?? 10,
          int: (stats as { int?: number }).int ?? 10,
          vit: (stats as { vit?: number }).vit ?? 10,
          luk: stats.luk ?? 10,
        }
      : undefined
    const mats = save.mats
    const migratedMats = mats
      ? {
          wood: mats.wood ?? 0,
          iron: mats.iron ?? 0,
          rune: mats.rune ?? 0,
          mythril: mats.mythril ?? 0,
          seal: mats.seal ?? 0,
          core: mats.core ?? 0,
          arcaneDust: mats.arcaneDust ?? 0,
          reforgeShards: mats.reforgeShards ?? 0,
          stabilizer: mats.stabilizer ?? 0,
          blessedStabilizer: mats.blessedStabilizer ?? 0,
          dragonwardScroll: mats.dragonwardScroll ?? 0,
          riftKey: mats.riftKey ?? 0,
          astralOre: mats.astralOre ?? 0,
          herb: mats.herb ?? 0,
          coral: mats.coral ?? 0,
          sunstone: mats.sunstone ?? 0,
          frostcrystal: mats.frostcrystal ?? 0,
          cardExtractor: mats.cardExtractor ?? 0,
          corruptionOrb: mats.corruptionOrb ?? 0,
          huntContract: mats.huntContract ?? 0,
          dragonwardShard: mats.dragonwardShard ?? 0,
          pureOre: mats.pureOre ?? 0,
          pristineOre: mats.pristineOre ?? 0,
          alloyIron: mats.alloyIron ?? 0,
          alloyRunesteel: mats.alloyRunesteel ?? 0,
          alloySunMythril: mats.alloySunMythril ?? 0,
          alloyDragonfrost: mats.alloyDragonfrost ?? 0,
          alloyAstralVoid: mats.alloyAstralVoid ?? 0,
        }
      : save.mats

    return {
      ...save,
      stats: migratedStats,
      mats: migratedMats,
      forgeMastery: save.forgeMastery ? { ...save.forgeMastery } : undefined,
      schemaVersion: SAVE_SCHEMA_VERSION,
    }
  }
}
