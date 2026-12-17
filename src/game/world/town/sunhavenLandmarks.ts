import {
  SUNHAVEN_CENTER,
  SUNHAVEN_GATES,
  SUNHAVEN_POLYGON_VERTS,
  SUNHAVEN_SIDES,
  SUNHAVEN_TILT,
} from '@/game/world/BiomeField'

/**
 * SUNHAVEN_LANDMARKS — Single Source of Truth for every functional structure
 * inside the Sunhaven Citadel (Zone 0), matched 1:1 to the Sunhaven Citadel
 * 3D prototype layout & proportions.
 *
 * All coordinates are WORLD space (x, z) = SUNHAVEN_CENTER (0, 82) + prototype offset.
 * Moving `(x, z, rotY)` here automatically moves the 3D building, attached porch
 * props, SpatialHashGrid collider, floating Thai label, interaction trigger,
 * and minimap icon together as one unit.
 */

export type SunhavenLandmarkId =
  | 'fountain'
  | 'storage_house'
  | 'forge'
  | 'market'
  | 'rift_portal'
  | 'waystone'
  | 'guild_house'
  | 'bounty_board'
  | 'alchemy'
  | 'se_cottage'
  | 'training_dummy'

export type SunhavenLandmarkModal = 'forge' | 'market' | 'atlas' | 'storage'

export interface SunhavenLandmark {
  id: SunhavenLandmarkId
  /** Thai display name for floating labels / prompts (no raw emojis). */
  label: string
  /** 'landmark' = floating title, 'interact' = prompt marker. */
  kind: 'landmark' | 'interact'
  /** WORLD-space anchor (building center). */
  x: number
  z: number
  /** Building group yaw (radians, THREE.Object3D.rotation.y). */
  rotY: number
  /** Canonical target dimensions `[W, H, D]` matching prototype proportions. */
  size: readonly [number, number, number]
  /** Optional roof hex color from prototype palette. */
  roofColor?: number
  /**
   * Doorway/front offset in the building's LOCAL (pre-rotation) space.
   * Rotated by `rotY` via {@link getLandmarkInteractWorldPos}.
   */
  localInteractOffset: { readonly x: number; readonly z: number }
  /** XZ activate radius measured from the interact position. */
  interactRadius: number
  /** Soft marker / label fade-in range (XZ). */
  softRadius: number
  /** Max player distance for direct 3D mesh clicks. */
  clickRadius?: number
  /** Floating label height above terrain (terrain is flat y=0 inside town). */
  labelYOffset: number
  /** Collision radius registered into SpatialHashGrid. */
  colliderRadius: number
  /** Minimap marker hex color. */
  mapColor: string
  action?: string
  hotkey?: string
  modal?: SunhavenLandmarkModal
  /** Engine-side interact hook instead of a modal. */
  interact?: 'rift' | 'dummy'
  /** Decorative structure (no label / interaction). */
  decorative?: boolean
}

const CX = SUNHAVEN_CENTER.x
const CZ = SUNHAVEN_CENTER.z

export const SUNHAVEN_LANDMARKS: readonly SunhavenLandmark[] = [
  {
    id: 'fountain',
    label: 'น้ำพุรักษา',
    kind: 'landmark',
    x: CX + 0,
    z: CZ + 0,
    rotY: 0,
    size: [4.7, 2.5, 4.7],
    localInteractOffset: { x: 0, z: 0 },
    interactRadius: 0,
    softRadius: 28,
    labelYOffset: 3.6,
    colliderRadius: 2.35,
    mapColor: '#38bdf8',
    decorative: false,
  },
  {
    id: 'storage_house',
    label: 'บ้าน & คลังเก็บของ',
    kind: 'landmark',
    x: CX - 12.5,
    z: CZ - 9.5,
    rotY: 0.45,
    size: [5.0, 4.7, 4.1],
    roofColor: 0xa84638,
    localInteractOffset: { x: 0, z: 3.15 },
    interactRadius: 7.5,
    softRadius: 28,
    clickRadius: 14,
    labelYOffset: 5.4,
    colliderRadius: 2.6,
    mapColor: '#34d399',
    action: 'เปิดคลัง / พักผ่อน',
    hotkey: 'E',
    modal: 'storage',
  },
  {
    id: 'forge',
    label: 'โรงตีเหล็ก',
    kind: 'landmark',
    x: CX - 13.5,
    z: CZ + 1.5,
    rotY: 1.15,
    size: [5.6, 3.4, 4.3],
    roofColor: 0x464c54,
    localInteractOffset: { x: 0.35, z: 2.75 },
    interactRadius: 6.5,
    softRadius: 28,
    clickRadius: 13,
    labelYOffset: 4.8,
    colliderRadius: 2.8,
    mapColor: '#fb923c',
    action: 'ตีบวก & คราฟต์',
    hotkey: 'E',
    modal: 'forge',
  },
  {
    id: 'market',
    label: 'ตลาด KUB',
    kind: 'landmark',
    x: CX + 12.5,
    z: CZ + 3.5,
    rotY: -0.45,
    size: [6.2, 3.0, 5.2],
    roofColor: 0xd6983a,
    localInteractOffset: { x: -0.2, z: 0.9 },
    interactRadius: 7.0,
    softRadius: 28,
    clickRadius: 13,
    labelYOffset: 3.9,
    colliderRadius: 2.8,
    mapColor: '#facc15',
    action: 'ตลาดแลกเปลี่ยน KUB',
    hotkey: 'E',
    modal: 'market',
  },
  {
    id: 'rift_portal',
    label: 'Abyssal Rift',
    kind: 'interact',
    x: CX - 9.5,
    z: CZ - 17.5,
    rotY: 0.35,
    size: [6.8, 4.6, 6.8],
    localInteractOffset: { x: 0, z: 3.5 },
    interactRadius: 5.5,
    softRadius: 24,
    clickRadius: 9,
    labelYOffset: 5.2,
    colliderRadius: 2.6,
    mapColor: '#c084fc',
    action: 'เข้า Rift (1 Key)',
    hotkey: 'E',
    interact: 'rift',
  },
  {
    id: 'waystone',
    label: 'Waystone',
    kind: 'interact',
    x: CX + 1.5,
    z: CZ - 17.5,
    rotY: 0,
    size: [5.0, 4.6, 5.0],
    localInteractOffset: { x: 0, z: 2.4 },
    interactRadius: 6.0,
    softRadius: 24,
    labelYOffset: 5.0,
    colliderRadius: 1.45,
    mapColor: '#22d3ee',
    action: 'เปิดแผนที่ Waystone [Q]',
    hotkey: 'E',
    modal: 'atlas',
  },
  {
    id: 'guild_house',
    label: 'หอกิลด์ Sunhaven',
    kind: 'landmark',
    x: CX + 13.5,
    z: CZ - 11.5,
    rotY: -0.55,
    size: [5.9, 5.2, 4.6],
    roofColor: 0x3d556e,
    localInteractOffset: { x: 0, z: 3.3 },
    interactRadius: 6.0,
    softRadius: 28,
    clickRadius: 13,
    labelYOffset: 5.8,
    colliderRadius: 3.0,
    mapColor: '#60a5fa',
    action: 'เปิดแผนที่ & เควส',
    hotkey: 'E',
    modal: 'atlas',
  },
  {
    id: 'bounty_board',
    label: 'กระดานภารกิจ',
    kind: 'interact',
    x: CX + 9.6,
    z: CZ - 8.2,
    rotY: -0.3,
    size: [1.9, 2.2, 0.7],
    localInteractOffset: { x: 0, z: 1.4 },
    interactRadius: 5.5,
    softRadius: 24,
    clickRadius: 10,
    labelYOffset: 2.8,
    colliderRadius: 0.85,
    mapColor: '#93c5fd',
    action: 'ดูภารกิจ & รางวัล',
    hotkey: 'E',
    modal: 'atlas',
  },
  {
    id: 'alchemy',
    label: 'โต๊ะปรุงยา',
    kind: 'landmark',
    x: CX - 9.5,
    z: CZ + 14.5,
    rotY: 0.45,
    size: [4.4, 4.2, 3.7],
    roofColor: 0x4e6e4a,
    localInteractOffset: { x: 2.6, z: 1.4 },
    interactRadius: 5.5,
    softRadius: 28,
    clickRadius: 11,
    labelYOffset: 4.8,
    colliderRadius: 2.3,
    mapColor: '#4ade80',
    action: 'ปรุงยา & คราฟต์',
    hotkey: 'E',
    modal: 'forge',
  },
  {
    id: 'se_cottage',
    label: 'กระท่อมนักเดินทาง',
    kind: 'landmark',
    x: CX + 12.5,
    z: CZ + 13.5,
    rotY: -0.5,
    size: [4.4, 4.2, 3.7],
    roofColor: 0x7a5438,
    localInteractOffset: { x: 0, z: 0 },
    interactRadius: 0,
    softRadius: 28,
    labelYOffset: 4.8,
    colliderRadius: 2.3,
    mapColor: '#d97706',
    decorative: false,
  },
  {
    id: 'training_dummy',
    label: 'Training Dummy',
    kind: 'interact',
    x: CX - 5.5,
    z: CZ + 8.0,
    rotY: 0,
    size: [1.2, 2.2, 1.2],
    localInteractOffset: { x: 0, z: 1.4 },
    interactRadius: 5.0,
    softRadius: 14,
    clickRadius: 8,
    labelYOffset: 2.9,
    colliderRadius: 0.75,
    mapColor: '#94a3b8',
    action: 'ทดสอบสกิล / DPS',
    hotkey: 'E',
    interact: 'dummy',
  },
] as const

const BY_ID = new Map<SunhavenLandmarkId, SunhavenLandmark>(
  SUNHAVEN_LANDMARKS.map((l) => [l.id, l]),
)

export function getSunhavenLandmark(id: SunhavenLandmarkId): SunhavenLandmark {
  const lm = BY_ID.get(id)
  if (!lm) throw new Error(`Unknown Sunhaven landmark: ${id}`)
  return lm
}

/**
 * World-space XZ of the interaction trigger: `localInteractOffset` rotated by
 * `rotY` (same convention as THREE.Object3D.rotation.y) and added to (x, z).
 */
export function getLandmarkInteractWorldPos(lm: SunhavenLandmark): { x: number; z: number } {
  const c = Math.cos(lm.rotY)
  const s = Math.sin(lm.rotY)
  const ox = lm.localInteractOffset.x
  const oz = lm.localInteractOffset.z
  return { x: lm.x + ox * c + oz * s, z: lm.z - ox * s + oz * c }
}

/**
 * World-space floating-label anchor: strictly (x, terrainY + labelYOffset, z).
 * `terrainY` defaults to 0 — the citadel plateau is flat (Heightmap returns 0
 * inside the Sunhaven polygon).
 */
export function getLandmarkLabelWorldPos(
  lm: SunhavenLandmark,
  terrainY = 0,
): { x: number; y: number; z: number } {
  return { x: lm.x, y: terrainY + lm.labelYOffset, z: lm.z }
}

/** Prototype roof palette across Sunhaven Citadel. */
export const SUNHAVEN_ROOF_TONES = [
  0xa84638, // terracotta — Storage House
  0x464c54, // dark slate — Open-Air Forge
  0x3d556e, // muted blue — Guild House
  0x7a5438, // warm cedar — SE Cottage
  0x4e6e4a, // mossy green — SW Alchemy Cottage
] as const

/** Cozy campfire nook relative to SUNHAVEN_CENTER (+3.5, +13.5). */
export const SUNHAVEN_CAMPFIRE_POS = {
  x: CX + 3.5,
  z: CZ + 13.5,
} as const

/** Citadel geometry constants shared by floor/wall/map code. */
export const SUNHAVEN_CITADEL = {
  center: SUNHAVEN_CENTER,
  sides: SUNHAVEN_SIDES,
  tilt: SUNHAVEN_TILT,
  polygonVerts: SUNHAVEN_POLYGON_VERTS,
  gates: SUNHAVEN_GATES,
  plazaRadius: 5.8,
  walkwayWidth: 3.4,
  southEdgeIndices: new Set<number>([3, 4, 5]), // V3->V4->V5->V6
} as const
