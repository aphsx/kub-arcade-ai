/**
 * Future-proof RNG boundary for enhancement rolls, affix generation, and Mythic unsealing.
 *
 * TODO(FUTURE-CHAIN): Implement DurianEntropyRngAdapter calling KUB Mainnet DURIAN_ENTROPY
 * (0xa32236611eC11980B1F15760eB3432f7e25EFdC8) when V2 contracts are deployed.
 */
export interface IRngProvider {
  readonly mode: 'local' | 'onchain_entropy'
  nextFloat(): number
  rollEnhancement(itemId: string, currentPlus: number): Promise<{ roll: number; proof?: string }>
  rollMythicUnseal(seedContext: string): Promise<{ seed: string; proof?: string }>
}

export class LocalCryptoRngAdapter implements IRngProvider {
  public readonly mode = 'local' as const

  public nextFloat(): number {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const buf = new Uint32Array(1)
      crypto.getRandomValues(buf)
      return buf[0] / 0xffffffff
    }
    return Math.random()
  }

  public async rollEnhancement(_itemId: string, _currentPlus: number): Promise<{ roll: number; proof?: string }> {
    return { roll: this.nextFloat() }
  }

  public async rollMythicUnseal(seedContext: string): Promise<{ seed: string; proof?: string }> {
    const n = Math.floor(this.nextFloat() * 0xffffffff)
    return { seed: `${seedContext}:${n.toString(16)}` }
  }
}
