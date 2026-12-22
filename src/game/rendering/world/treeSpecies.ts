import { PROP_FIT } from '../../assets/assetManifest'
import type { InstancedPropKey } from './PropInstancer'

/**
 * Single tree-species table. `key` is the legacy asset key (several are misnamed — e.g.
 * `tree_simple` is a Birch and `tree_oak_fall` a Cherry Blossom); `name` is the truth.
 * `h` is the target adult height in world units (character ≈ 1.9u), applied via the
 * model's PROP_FIT height, so size never depends on whichever model is loaded.
 */
export interface TreeSpecies {
  key: InstancedPropKey
  name: string
  h: number
}

export const SPECIES = {
  oak: { key: 'tree_oak', name: 'Common Oak', h: 7.6 },
  broadleaf: { key: 'tree_detailed', name: 'Broadleaf', h: 8.6 },
  elm: { key: 'tree_tall', name: 'Tall Elm', h: 10.4 },
  thickoak: { key: 'tree_fat', name: 'Thick Oak', h: 7.0 },
  birch: { key: 'tree_simple', name: 'Birch', h: 7.4 },
  cherry: { key: 'tree_oak_fall', name: 'Cherry Blossom', h: 6.4 },
  pine: { key: 'tree_pine', name: 'Spruce', h: 10.8 },
  pineRound: { key: 'tree_pine_round', name: 'Round Pine', h: 8.2 },
  twisted: { key: 'tree_plateau', name: 'Twisted Tree', h: 6.6 },
} as const satisfies Record<string, TreeSpecies>

export type SpeciesId = keyof typeof SPECIES

export interface ZoneTreeRecipe {
  /** [species, weight] */
  mix: Array<[SpeciesId, number]>
  tint: number[]
  /** Multiplier on the forest-density roll (0 = bare). */
  density: number
  /** Altitude above which trees stop; thin out + shrink over the last 40%. */
  treeline: number
  /** Steepest slope trees accept (rise/run). */
  maxSlope: number
  /** Height multiplier for the whole zone (stunted scrub in badlands …). */
  size: number
}

export const ZONE_RECIPES: Record<number, ZoneTreeRecipe> = {
  0: { mix: [['oak', 5], ['broadleaf', 4], ['cherry', 1.2]], tint: [0xeaf7dc, 0xd8f0c8, 0xf5e8c4], density: 0.35, treeline: 14, maxSlope: 0.42, size: 1 },
  1: { mix: [['oak', 4], ['broadleaf', 3.5], ['thickoak', 2.5], ['elm', 2], ['birch', 1.5]], tint: [0xe6f7d6, 0xd2edbf, 0xf7e3b5, 0xc7e6b2], density: 0.85, treeline: 16, maxSlope: 0.42, size: 1 },
  2: { mix: [['twisted', 5], ['birch', 2]], tint: [0xd9f2b6, 0xc4e89e, 0xe8f0b8], density: 0.3, treeline: 8, maxSlope: 0.38, size: 0.92 },
  3: { mix: [['elm', 4], ['thickoak', 3], ['broadleaf', 3], ['twisted', 1.5]], tint: [0x9ed9c4, 0x85c7b4, 0xb2e0ca], density: 0.95, treeline: 18, maxSlope: 0.45, size: 1.08 },
  4: { mix: [['twisted', 1]], tint: [0xd9b382, 0xc79d6b, 0xbfa078], density: 0.32, treeline: 14, maxSlope: 0.35, size: 0.78 },
  5: { mix: [['pine', 4], ['pineRound', 3], ['twisted', 1]], tint: [0xb4d6d9, 0x9fc4cc, 0xc9dfe0], density: 0.62, treeline: 26, maxSlope: 0.6, size: 1 },
  6: { mix: [['pine', 5], ['pineRound', 2]], tint: [0xd8effa, 0xc5e4f5, 0xe8f6ff], density: 0.5, treeline: 30, maxSlope: 0.6, size: 1 },
  7: { mix: [['twisted', 1]], tint: [0xb89382, 0xa68374, 0xc7a08e], density: 0.12, treeline: 10, maxSlope: 0.4, size: 0.8 },
  8: { mix: [['pine', 3], ['twisted', 3], ['pineRound', 1.5]], tint: [0x9c8ec4, 0x8b7eb5, 0xae9fd6], density: 0.6, treeline: 28, maxSlope: 0.6, size: 1 },
}

export function pickSpecies(zoneId: number, r: number): TreeSpecies {
  const rec = ZONE_RECIPES[zoneId] ?? ZONE_RECIPES[1]
  let total = 0
  for (const [, w] of rec.mix) total += w
  let t = r * total
  for (const [id, w] of rec.mix) {
    t -= w
    if (t <= 0) return SPECIES[id]
  }
  return SPECIES[rec.mix[0][0]]
}

/** World scale that makes `species` reach `heightUnits` tall. */
export function scaleForHeight(species: TreeSpecies, heightUnits: number): number {
  const fit = PROP_FIT[species.key as keyof typeof PROP_FIT]?.size ?? 1.3
  return heightUnits / fit
}
