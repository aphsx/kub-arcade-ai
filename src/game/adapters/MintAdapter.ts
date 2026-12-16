import type { ItemInstance } from '@/game/types'

/**
 * Future-proof NFT minting boundary.
 * Default uses the live VerdantRelicNFT.forgeMint on KUB Mainnet (chainId 96).
 *
 * TODO(FUTURE-CHAIN): Implement PermitV2MintAdapter requesting an EIP-712 / server-signed
 * permit and calling VerdantRelicNFT V2 mintWithPermit(RelicData, nonce, deadline, serverSig).
 */
export interface IMintService {
  readonly mode: 'legacy_v1' | 'permit_v2'
  describeMode(): string
  canMintItem(item: ItemInstance): boolean
}

export class LegacyV1MintAdapter implements IMintService {
  public readonly mode = 'legacy_v1' as const

  public describeMode(): string {
    return 'KUB Mainnet V1 Direct Forge Mint (VerdantRelicNFT)'
  }

  public canMintItem(item: ItemInstance): boolean {
    return Boolean(item.tradable && item.slot)
  }
}
