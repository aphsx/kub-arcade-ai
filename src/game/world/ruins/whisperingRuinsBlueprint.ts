/**
 * Single Source of Truth for the Whispering Jungle Ruins (Zone 3) sunken temple.
 *
 * Every consumer — Heightmap sculpting, walkable deck/dais heights, moat water
 * collision, `buildWhisperingRuins` meshes, `mapRenderer.ts` overlays, wilds
 * foliage exclusion and `zones.ts` spawn/waystone data — MUST read these
 * constants so the temple island, moat ring, 3 bridges and Waystone obelisk
 * can never drift out of sync.
 *
 * Pure data + math only: NO three.js imports (safe to import anywhere).
 */

import { LANDMARKS } from '@/game/world/worldLayout'

/** Temple centre — position is owned by `worldLayout.ts`. */
export const WHISPERING_TEMPLE = LANDMARKS.temple

export const TEMPLE = {
  /** Raised inner sanctum island radius (walkable stone platform). */
  islandRadius: 7.5,
  /** Sunken moat ring: carved water channel between island and outer ruins. */
  moatInnerRadius: 7.5,
  moatOuterRadius: 13.5,
  /** Gently undulating mossy outer ruin ring extends to this radius. */
  ruinOuterRadius: 24,
  /** Terrain sculpt feather distance beyond ruinOuterRadius. */
  sculptRadius: 30,
  /** Island platform height above the surrounding jungle floor. */
  islandHeight: 0.8,
  /** Carved moat bed height (well below the water plane). */
  moatBedY: -1.2,
  /** Translucent emerald-teal moat water plane height. */
  waterY: -0.25,
  /** Walkable stone bridge width across the moat. */
  bridgeWidth: 3.6,
  bridgeHalfWidth: 1.8,
  /** Radial span of the bridge decks (inner landing -> outer bank). */
  bridgeInnerR: 6.8,
  bridgeOuterR: 16.4,
  /** Lateral corridor half-width that counts as "on the bridge" (deck + player radius). */
  bridgeDeckLat: 2.2,
  /** Mossy weathered stone tint applied to all Zone 3 ruins (#5C6B5B). */
  mossTint: 0x5c6b5b,
  /** Mystical cyan rune / Waystone glow (#38E8D6). */
  runeCyan: 0x38e8d6,
  /** Soft-violet bioluminescent mushroom accent (#9A6BFF). */
  sporeViolet: 0x9a6bff,
} as const

export type TempleBridgeName = 'northwest' | 'southeast' | 'west'

export interface TempleBridgeSpec {
  name: TempleBridgeName
  /** World-space angle (atan2 convention on x/z) the bridge axis points along. */
  angle: number
}

/**
 * 3 walkable stone bridges spanning the moat:
 * - northwest: toward the main West Trail / Broken Aqueduct approach
 * - southeast: toward Sunhaven / the Emerald border
 * - west: toward the Badlands / outer marsh
 */
export const TEMPLE_BRIDGES: readonly TempleBridgeSpec[] = [
  { name: 'northwest', angle: -2.36 },
  { name: 'southeast', angle: 0.79 },
  { name: 'west', angle: Math.PI },
] as const

export interface TempleBridgeFrame {
  bridge: TempleBridgeSpec
  /** Signed distance along the bridge axis from the temple center. */
  radial: number
  /** Signed lateral offset from the bridge axis. */
  lateral: number
}

/**
 * Returns the bridge corridor (if any) containing (x, z). Uses a generous
 * lateral window so foliage/prop exclusion clears the whole bridge mouth.
 */
export function templeBridgeFrame(x: number, z: number): TempleBridgeFrame | null {
  const dx = x - WHISPERING_TEMPLE.x
  const dz = z - WHISPERING_TEMPLE.z
  let best: TempleBridgeFrame | null = null
  for (const b of TEMPLE_BRIDGES) {
    const ux = Math.cos(b.angle)
    const uz = Math.sin(b.angle)
    const px = -uz
    const pz = ux
    const radial = dx * ux + dz * uz
    const lateral = dx * px + dz * pz
    if (radial < TEMPLE.bridgeInnerR - 1.4 || radial > TEMPLE.bridgeOuterR + 2.6) continue
    if (Math.abs(lateral) > TEMPLE.bridgeHalfWidth + 1.8) continue
    if (!best || Math.abs(lateral) < Math.abs(best.lateral)) {
      best = { bridge: b, radial, lateral }
    }
  }
  return best
}

/** Authored Zone 3 environmental storytelling vignettes (world XZ, relative to scaled temple). */
export const TEMPLE_LANDMARKS = {
  /** Broken Aqueduct Gate ~22u along the NE trail approach. */
  aqueductGate: { x: -154, z: 106.5 },
  /** Abandoned explorer camp ~26u SW of the temple. */
  explorerCamp: { x: -192, z: 119 },
  /** Off-center micro-ruins scattered through the jungle (spawn anchors). */
  microRuins: [
    { x: -161, z: 88 },
    { x: -189, z: 114 },
    { x: -170, z: 120 },
    { x: -183, z: 84 },
  ],
} as const
