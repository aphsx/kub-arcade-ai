import { WORLD_HALF } from '@/game/data/zones'

/**
 * Smooth deterministic terrain elevation for Verdant Realms: Frontier.
 * Keeps Sunhaven Citadel, river valley, and central clearings flat (y = 0)
 * while adding gentle rolling hills in Emerald Meadow, Ironcrag slopes, and outer rim.
 */
export function getTerrainHeight(x: number, z: number): number {
  // Sunhaven Citadel safe hub is flat
  if (x >= -24 && x <= 24 && z >= 18 && z <= 62) return 0
  // River corridor is flat
  if (z > -28 && z < 4) return 0
  // Wyvern Sanctum altar arena is flat
  if (Math.hypot(x + 14, z + 45) < 22) return 0

  const radial = Math.hypot(x, z)
  const edgeRise = Math.max(0, (radial - (WORLD_HALF - 18)) * 0.12)
  const hills =
    Math.sin(x * 0.055) * Math.cos(z * 0.055) * 0.85 +
    Math.sin(x * 0.12 + z * 0.09) * 0.25

  // Smooth fade-in away from hub
  const hubDist = Math.max(0, Math.min(1, (Math.hypot(x, z - 40) - 24) / 14))
  return Math.max(0, (hills * 0.5 + 0.35 + edgeRise) * hubDist)
}
