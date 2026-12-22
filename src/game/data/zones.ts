import * as THREE from 'three'
import type { BridgeSpec, EnemyType, RoadRect, ZoneDefinition } from '@/game/types'
import {
  getDominantBiome,
  SUNHAVEN_CENTER,
  sunhavenPolyDistance,
  valueNoise2D,
} from '@/game/world/BiomeField'
import {
  getLandmarkInteractWorldPos,
  getSunhavenLandmark,
  SUNHAVEN_CITADEL,
} from '@/game/world/town/sunhavenLandmarks'
import {
  BRIDGE_SITES,
  fromPx,
  LANDMARKS,
  WORLD_HALF as LAYOUT_WORLD_HALF,
} from '@/game/world/worldLayout'
import { WILD_PACKS } from '@/game/data/wildPacks.generated'

/** Authored enemy posts — sit in biome clearings, not random scrub. */
export interface FrontierEnemySpawn {
  type: EnemyType
  x: number
  z: number
  homeX: number
  homeZ: number
  /** Authored camp this post belongs to (see Z1_CAMPS). */
  campId?: string
  /** Depth band; scales stats (CAMP_BAND_MUL) so the same monster is tougher deeper in. */
  band?: CampBand
  /** Everyone sharing a packId walks, fights and respawns together (engine/PackRespawner.ts). */
  packId: string
  /** Waypoints a wild pack strolls between; camps and lairs have none and stay around home. */
  route?: Array<[number, number]>
}

export type CampBand = 'outer' | 'mid' | 'deep'
export const CAMP_BAND_MUL: Record<CampBand, number> = { outer: 0.85, mid: 1, deep: 1.2 }

/**
 * What a camp looks like on the ground (rendering/world/campStructures.ts builds one per kind).
 * The same entry places the monsters, the chest, the clearing and the tree keep-out, so the
 * camp and its props can never drift apart.
 */
export type CampKind =
  | 'none' // monsters only (a wolf pack on a riverbank)
  | 'goblin' // hide tents, stake palisade, skull totem
  | 'den' // ring of tall rocks + bones
  | 'nest' // low rocks, bones, egg sacs (spiders, scorpions)
  | 'smuggler' // canvas tents, barrels, black flag, rowboat
  | 'wreck' // beached shipwreck
  | 'shrine' // overgrown jungle ruin
  | 'tomb' // sandstone tomb entrance
  | 'caravan' // broken wagons + canopies
  | 'bridgehead' // barricade + watchtower guarding a bridge end
  | 'mine' // abandoned mine mouth with rails and carts
  | 'cave' // rock overhang + bones + snow
  | 'expedition' // frozen explorers' camp
  | 'templar' // ash cult post with braziers
  | 'rift' // obsidian shard ring around a void tear
  | 'fort' // walled timber fort (boss)
  | 'pirate_lair' // captain's beach stronghold (boss)
  | 'standing_stones' // menhir ring (boss arena)

export interface CampSpec {
  id: string
  name: string
  zoneId: number
  band: CampBand
  x: number
  z: number
  members: EnemyType[]
  kind: CampKind
  /** Yaw of the camp's back (tents / walls sit on this side, the front stays open). */
  rot: number
  /** Gold in the camp chest (respawns with the camp). */
  chest?: number
}

/** No camps within this distance of the Sunhaven walls (safe ring). */
export const SAFE_RING = 50
/** Distance from the walls where Zone 1 turns mid / deep (see data/harvestSites.ts bands). */
export const BAND_MID_DIST = 110
export const BAND_DEEP_DIST = 200

export interface WaystoneSpec {
  id: string
  zoneId: number
  name: string
  th: string
  x: number
  z: number
  costGold: number
}

export const WORLD_HALF = LAYOUT_WORLD_HALF
export const BRIDGE_L = 16
export const BRIDGE_W = 5.2

/** Organic 7-sided hilltop Sunhaven Citadel centered at (0, 140). */
export const TOWN_CENTER = SUNHAVEN_CENTER
export const TOWN_OFFSET_Z = SUNHAVEN_CENTER.z - 40 // Shift relative to legacy cz=40

/** Inside north-facing plaza — clear of fountain. */
export const HUB_SPAWN = { x: SUNHAVEN_CENTER.x, z: SUNHAVEN_CENTER.z - 12 } as const

/** Player Home & Storage Vault in NW Sunhaven Citadel — bound to the
 *  `storage_house` landmark so mesh, label, trigger and map icon move together. */
const STORAGE_LM = getSunhavenLandmark('storage_house')
const STORAGE_FRONT = getLandmarkInteractWorldPos(STORAGE_LM)
export const HOME_POS = { x: STORAGE_LM.x, z: STORAGE_LM.z }
export const HOME_SPAWN = { x: STORAGE_FRONT.x, z: STORAGE_FRONT.z } as const
export const HOME_INTERACT_RADIUS = 14

export const ZONES: ZoneDefinition[] = [
  {
    id: 0,
    name: 'Sunhaven Citadel',
    th: 'ป้อมเมือง Sunhaven',
    hint: 'Safe Zone • ฮีลเลือดอัตโนมัติ • โรงตีเหล็ก, ตลาด KUB & Rift Portal',
    color: '#fbbf24',
    mapColor: '#d4b678',
    spawn: { x: HUB_SPAWN.x, z: HUB_SPAWN.z },
    tier: 'Tier 0 (Hub)',
    desc: 'เมืองหลวงป้อมหิน 7 เหลี่ยมบนเนินเขา มีโรงตีเหล็ก [C], ตลาด KUB [B], คลังบ้าน [H] และ Abyssal Rift Portal',
  },
  {
    id: 1,
    name: 'Emerald Deepwood',
    th: 'ป่ามรกตลึก',
    hint: 'LV 1–10 • ป่าทึบ 3 ค่ายก็อบลิน + ป้อม Goblin Warlord + โรงสีริมน้ำ',
    color: '#34d399',
    mapColor: '#409444',
    spawn: { x: 118, z: 128 },
    tier: 'Tier 1 (LV 1-10)',
    desc: 'ป่าใหญ่ตะวันออกเต็มไปด้วยค่ายก็อบลิน ป้อม Goblin Warlord บ่อน้ำกลางป่า และการ์ดวิญญาณหายาก',
  },
  {
    id: 2,
    name: "Sunlit Coast & Smuggler's Cove",
    th: 'ชายฝั่งตะวัน & อ่าวโจรสลัด',
    hint: 'LV 6–15 • ชายหาดทรายขาว + อ่าวโจรสลัด + บอส Captain Dreadtide',
    color: '#38bdf8',
    mapColor: '#ccb87a',
    spawn: { x: -12, z: 300 },
    tier: 'Tier 2 (LV 6-15)',
    desc: 'ชายฝั่งทะเลตอนใต้ที่มีอ่าวโจรสลัด น้ำทะเลสีฟ้าใส โขดหินทะเล และสมบัติซ่อนอยู่ตามชายหาด',
  },
  {
    id: 3,
    name: 'Whispering Jungle Ruins',
    th: 'โบราณสถานกลางป่าดึกดำบรรพ์',
    hint: 'LV 12–22 • วิหารจมน้ำ + ป่าทึบปกคลุม + บึงหมอกทางเหนือ',
    color: '#2dd4bf',
    mapColor: '#2a8072',
    // Spawn on the West bridge approach (temple center is now the sunken dais)
    spawn: { x: -194, z: 100 },
    tier: 'Tier 3 (LV 12-22)',
    desc: 'ซากวิหารเอลฟ์ที่ถูกป่าดึกดำบรรพ์กลืนกิน มีคูน้ำสะท้อนแสง เสาศิลาโบราณ แร่รูน และบึงหมอกนำไปสู่สะพานต้องสาป',
  },
  {
    id: 4,
    name: 'Sunscarred Badlands',
    th: 'ทะเลทรายผาแดง',
    hint: 'LV 18–28 • เนินทรายร้อนระอุ + ซากพีระมิด + บอส Pharaoh Colossus',
    color: '#fb923c',
    mapColor: '#c27e4a',
    spawn: { x: 276, z: 188 },
    tier: 'Tier 4 (LV 18-28)',
    desc: 'ดินแดนหุบผาหินทรายและทะเลทรายฝั่งตะวันออกเฉียงใต้ เต็มไปด้วยแมงป่องยักษ์และโกเลมโบราณ',
  },
  {
    id: 5,
    name: 'Ironcrag Highlands',
    th: 'ที่ราบสูงเหมืองมิธริล',
    hint: 'LV 24–34 • หน้าผาหินสูงชัน + เหมืองมิธริล (⛓️ TRADABLE) + Obsidian Colossus',
    color: '#60a5fa',
    mapColor: '#607486',
    spawn: { x: 197, z: -170 },
    tier: 'Tier 5 (LV 24-34)',
    desc: 'หุบเขาเหมืองแร่สูงชันทางตะวันออกเฉียงเหนือ ขุด Iron & Mythril Ore และท้าทายบอสย่อย Obsidian Colossus',
  },
  {
    id: 6,
    name: 'Frostpeak Tundra',
    th: 'ยอดเขาหิมะเหมันต์',
    hint: 'LV 30–40 • ธารน้ำแข็ง + พายุหิมะ + บอส Frostpeak Sovereign',
    color: '#bae6fd',
    mapColor: '#d0e2ee',
    spawn: { x: 320, z: -320 },
    tier: 'Tier 6 (LV 30-40)',
    desc: 'เทือกเขาหิมะอันหนาวเหน็บทางตะวันออกเฉียงเหนือสุด ถิ่นของหมาป่าหิมะ เยติ และราชาลิชน้ำแข็ง',
  },
  {
    id: 7,
    name: 'Ashen Caldera',
    th: 'ปล่องภูเขาไฟบอสมังกร',
    hint: 'LV 36–45 • ผาหินบะซอลต์ + บ่อลาวา + แท่นอัญเชิญ 3-Phase Elder Wyvern',
    color: '#fb7185',
    mapColor: '#6c342e',
    spawn: { x: -25, z: -185 },
    tier: 'Tier 7 (World Boss)',
    desc: 'ข้ามสะพานหินผ่านประตูมังกรที่พังทลาย สู่ปล่องภูเขาไฟลาวา อัญเชิญ Elder Wyvern (3 เฟส) ชิง Dragonheart Core',
  },
  {
    id: 8,
    name: 'The Obsidian Frontier',
    th: 'ชายแดนออบซิเดียน (Extraction)',
    hint: 'LV 42+ • Extraction Zone! ป้อมปราการพัง + ป่าสนดำ + Astral Ore & 3 แท่น Extract',
    color: '#c084fc',
    mapColor: '#402666',
    spawn: { x: -246, z: -146 },
    tier: 'Tier 8 (Extraction)',
    desc: 'เขตอันตรายสูงสุดฝั่งตะวันตกเฉียงเหนือ ขุด Astral Ore ในป้อมออบซิเดียน แล้ว Extract ที่แท่นแสงเพื่อเก็บเข้าคลังอย่างปลอดภัย',
  },
]

const SUNHAVEN_WAYSTONE_LM = getSunhavenLandmark('waystone')
export const WAYSTONES: WaystoneSpec[] = [
  {
    id: 'ws_sunhaven',
    zoneId: 0,
    name: 'Sunhaven Plaza Waystone',
    th: 'เสาวาร์ป Sunhaven',
    x: SUNHAVEN_WAYSTONE_LM.x,
    z: SUNHAVEN_WAYSTONE_LM.z,
    costGold: 0,
  },
  {
    id: 'ws_deepwood',
    zoneId: 1,
    name: 'Deepwood Outpost Waystone',
    th: 'เสาวาร์ปป่ามรกต',
    x: 126,
    z: 126,
    costGold: 25,
  },
  { id: 'ws_coast', zoneId: 2, name: "Smuggler's Cove Waystone", th: 'เสาวาร์ปชายฝั่งตะวัน', x: -14, z: 288, costGold: 35 },
  { id: 'ws_ruins', zoneId: 3, name: 'Sunken Temple Waystone', th: 'เสาวาร์ปโบราณสถาน', x: -175, z: 100, costGold: 45 },
  { id: 'ws_badlands', zoneId: 4, name: 'Sunscarred Mesa Waystone', th: 'เสาวาร์ปทะเลทรายผาแดง', x: 270, z: 185, costGold: 55 },
  { id: 'ws_ironcrag', zoneId: 5, name: 'Ironcrag Quarry Waystone', th: 'เสาวาร์ปเหมืองมิธริล', x: 197, z: -175, costGold: 65 },
  { id: 'ws_frostpeak', zoneId: 6, name: 'Frostpeak Watch Waystone', th: 'เสาวาร์ปยอดเขาหิมะ', x: 330, z: -329, costGold: 85 },
  { id: 'ws_caldera', zoneId: 7, name: 'Dragon Gate Waystone', th: 'เสาวาร์ปปล่องภูเขาไฟ', x: -25, z: -175, costGold: 95 },
  { id: 'ws_obsidian', zoneId: 8, name: 'Obsidian Bastion Waystone', th: 'เสาวาร์ปชายแดนออบซิเดียน', x: -248, z: -137, costGold: 110 },
]

export const SHRINES_OF_POWER: Array<{
  id: string
  x: number
  z: number
  kind: 'frenzy' | 'fortune' | 'aegis'
  label: string
}> = [
  { id: 'shrine_frenzy', x: 184, z: 142, kind: 'frenzy', label: 'Shrine of Frenzy (+22% ATK, +20% ASPD)' },
  { id: 'shrine_fortune', x: -140, z: 56, kind: 'fortune', label: 'Shrine of Fortune (+35% Magic Find)' },
  { id: 'shrine_aegis', x: 216, z: -185, kind: 'aegis', label: 'Shrine of Aegis (+30% DEF)' },
]

export const EXTRACTION_SHRINES: Array<{ id: string; x: number; z: number; label: string }> = [
  { id: 'extract_bastion', x: -220, z: -134, label: 'Bastion Extraction Shrine' },
  { id: 'extract_keep', x: -288, z: -212, label: 'Hollow Keep Extraction Shrine' },
  { id: 'extract_ridge', x: -250, z: -305, label: 'Abyssal Ridge Extraction Shrine' },
]

/** Bridge positions are owned by `worldLayout.ts` (0 West Cursed, 1 Central Arch, 2 East Timber). */
export interface WorldBridge extends BridgeSpec {
  /** Deck length (world units). */
  len: number
  /** Collapsed span: drawn as ruins, never walkable. */
  broken: boolean
}
/** Every bridge site on the painted Great River channel (walkable or ruined). */
export const BRIDGES: WorldBridge[] = BRIDGE_SITES.map(({ x, z, rot, style, len, broken }) => ({
  x,
  z,
  rot,
  style,
  len,
  broken: broken === true,
}))
/** Bridges the player and enemies can actually cross. */
export const WALKABLE_BRIDGES: WorldBridge[] = BRIDGES.filter((b) => !b.broken)

const GATE_N_WORLD = [
  TOWN_CENTER.x + SUNHAVEN_CITADEL.gates[0].x,
  TOWN_CENTER.z + SUNHAVEN_CITADEL.gates[0].z,
] as [number, number]
const GATE_E_WORLD = [
  TOWN_CENTER.x + SUNHAVEN_CITADEL.gates[1].x,
  TOWN_CENTER.z + SUNHAVEN_CITADEL.gates[1].z,
] as [number, number]
const GATE_S_WORLD = [
  TOWN_CENTER.x + SUNHAVEN_CITADEL.gates[2].x,
  TOWN_CENTER.z + SUNHAVEN_CITADEL.gates[2].z,
] as [number, number]

/**
 * Curved CatmullRom spline trails linking Sunhaven's 3 Gates, all 3 Bridges, and all 9 Waystones.
 * Zero straight grid roads.
 */
/** Road control points read off the painting's yellow trails (painting px -> world). */
const trail = (pts: Array<[number, number]>): Array<[number, number]> =>
  pts.map(([px, py]) => {
    const p = fromPx(px, py)
    return [p.x, p.z]
  })

/**
 * Curved CatmullRom trails following the painting: Sunhaven's 3 gates, the West Cursed
 * Bridge, the Tribal Guard (east) Bridge and every waystone. The central bridge is
 * collapsed, so no trail crosses it; the Caldera is reached from the north.
 */
const RAW_ROAD_PATHS: Array<Array<[number, number]>> = [
  // North-East Trail: Sunhaven North Gate -> East (Tribal Guard) Bridge -> Mithril Waystone
  [
    [GATE_N_WORLD[0], GATE_N_WORLD[1] - 3],
    ...trail([[505, 610], [548, 565], [600, 526], [650, 492], [706, 471], [722, 432], [716, 380], [700, 335]]),
  ],
  // Mithril -> Frostpeak Waystone
  trail([[700, 335], [745, 296], [752, 246], [805, 202], [842, 175]]),
  // Frostpeak -> the volcano's north-east flank (the long way round to the Caldera)
  trail([[842, 175], [772, 186], [662, 190], [612, 205], [592, 238], [545, 262], [500, 250]]),
  // Caldera Waystone -> crater lip, and the collapsed bridge's northern landing
  trail([[470, 482], [446, 430], [444, 385], [463, 335], [463, 295]]),
  // South Trail: Sunhaven South Gate -> Sunlit Coast Waystone -> Smuggler's Cove
  [
    [GATE_S_WORLD[0], GATE_S_WORLD[1] + 3],
    ...trail([[482, 745], [476, 795], [463, 848], [520, 882], [572, 905]]),
  ],
  // East Trail: Sunhaven East Gate -> Deepwood Waystone -> Sunscarred Badlands
  [
    [GATE_E_WORLD[0] + 3, GATE_E_WORLD[1]],
    ...trail([[600, 660], [638, 655], [722, 692], [820, 725], [878, 762]]),
  ],
  // West Trail: Sunhaven -> Whispering Ruins Waystone -> West Cursed Bridge -> Obsidian Waystone
  [
    [GATE_S_WORLD[0] - 4, GATE_S_WORLD[1] + 6],
    ...trail([[430, 662], [380, 642], [330, 628], [263, 622], [250, 572], [243, 520], [238, 482], [228, 430], [225, 375]]),
  ],
  // Obsidian Frontier Trail: Obsidian Waystone -> Hollow Keep approach -> Abyssal Ridge
  trail([[225, 375], [255, 330], [325, 300], [345, 250], [305, 195], [250, 168], [180, 150]]),
]

export interface SampledRoadSpline {
  points: Array<{ x: number; z: number }>
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export const ROAD_SPLINES: SampledRoadSpline[] = RAW_ROAD_PATHS.map((ctrl) => {
  const curve = new THREE.CatmullRomCurve3(
    ctrl.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    false,
    'centripetal',
  )
  const samples = curve.getSpacedPoints(Math.max(24, ctrl.length * 10))
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  const points = samples.map((p) => {
    if (p.x < minX) minX = p.x
    if (p.x > maxX) maxX = p.x
    if (p.z < minZ) minZ = p.z
    if (p.z > maxZ) maxZ = p.z
    return { x: p.x, z: p.z }
  })
  return { points, minX, maxX, minZ, maxZ }
})

/** Legacy compatibility array (empty; all consumers use ROAD_SPLINES / getRoadDistance). */
export const ROADS: RoadRect[] = []

/**
 * Signed edge distance to nearest curved spline road with organic edge wobble (baseWidth 3.2 ± 0.8).
 * Returns <= 0 inside the road tread, > 0 outside.
 */
export function getRoadDistance(x: number, z: number): number {
  let bestD2 = Infinity
  for (let s = 0; s < ROAD_SPLINES.length; s++) {
    const sp = ROAD_SPLINES[s]
    if (x < sp.minX - 10 || x > sp.maxX + 10 || z < sp.minZ - 10 || z > sp.maxZ + 10) {
      continue
    }
    const pts = sp.points
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]
      const b = pts[i + 1]
      const abx = b.x - a.x
      const abz = b.z - a.z
      const len2 = abx * abx + abz * abz || 1
      let t = ((x - a.x) * abx + (z - a.z) * abz) / len2
      if (t < 0) t = 0
      else if (t > 1) t = 1
      const px = a.x + abx * t
      const pz = a.z + abz * t
      const dx = x - px
      const dz = z - pz
      const d2 = dx * dx + dz * dz
      if (d2 < bestD2) bestD2 = d2
    }
  }
  const wobble = (valueNoise2D(x * 0.14 + 5.1, z * 0.14 + 9.3) - 0.5) * 1.6
  const halfWidth = 3.2 + wobble * 0.5
  return Math.max(0, Math.sqrt(bestD2) - halfWidth)
}

/** Organic warped clearings: [cx, cz, baseRadius] */
export const CLEARINGS: Array<[number, number, number]> = [
  // Sunhaven 3 gates (North, East, South)
  [GATE_N_WORLD[0], GATE_N_WORLD[1] - 4.5, 8.0],
  [GATE_E_WORLD[0] + 4.5, GATE_E_WORLD[1], 7.5],
  [GATE_S_WORLD[0], GATE_S_WORLD[1] + 4.5, 8.0],
  // Zone 1: Emerald Deepwood camps, Warlord Fort (off road) & watermill
  [126, 126, 14],
  [78, 4, 10],
  // Zone 2: Sunlit Coast cove & Dreadtide Boss Lair (off road)
  [-14, 288, 16],
  // Zone 3: Whispering Jungle Ruins — bridge landings, camp & gate approaches
  [-195, 100, 8],
  [-189, 87, 7],
  [-161, 113, 7],
  [-192, 119, 10],
  [-157, 108, 8],
  [-135, 112, 9],
  // Zone 4: Sunscarred Badlands & Pharaoh Lair (off road)
  [270, 185, 16],
  [348, 246, 18],
  // Zone 5: Ironcrag Highlands, Mines & Colossus Lair (off road)
  [197, -175, 14],
  // Zone 6: Frostpeak Tundra & Sovereign Lair (off road)
  [330, -329, 16],
  [354, -330, 18],
  // Zone 7: Ashen Caldera arena & Dragon Gate
  [LANDMARKS.caldera.x, LANDMARKS.caldera.z, 28],
  [-25, -175, 12],
  // Zone 8: Obsidian Frontier landmarks & Hollow Keep Boss Lair
  [-248, -137, 12],
  [-268, -192, 18],
  [-254, -296, 14],
]

/**
 * Polar-warped kidney/peanut clearing distance.
 * Returns normalized ratio (< 1.0 = inside clearing).
 */
export function warpedClearingDist(
  x: number,
  z: number,
  cx: number,
  cz: number,
  r: number,
): number {
  const dx = x - cx
  const dz = z - cz
  const d = Math.hypot(dx, dz)
  if (d > r * 1.45) return d / r
  const ang = Math.atan2(dz, dx)
  const seed = (cx * 0.17 + cz * 0.31) % 6.28
  const warp = 1 + 0.18 * Math.sin(ang * 2 + seed) + 0.1 * Math.cos(ang * 3 - seed * 1.3)
  return d / (r * warp)
}

/**
 * Authored camps for every zone (docs/world/biome-placement.md). Each one is a place with props
 * (see CampKind), a depth band and, for the bigger ones, a chest. Zone 1 follows
 * docs/world/harvest-and-zone1-design.md 5.5.
 */
export const WORLD_CAMPS: CampSpec[] = [
  // `rot` turns each camp's open front towards the way players actually walk in from the zone
  // waystone (path search on the real terrain), so the tents and walls never face the arrival
  // Zone 1: Emerald Deepwood
  { id: 'z1_river_wolves', name: 'River Wolves', zoneId: 1, band: 'outer', x: 62, z: 22, members: ['forest_wolf', 'forest_wolf'], kind: 'none', rot: -2.75 },
  { id: 'z1_south_camp', name: 'South Wood Camp', zoneId: 1, band: 'outer', x: 114, z: 158, members: ['goblin', 'goblin', 'goblin_archer'], kind: 'goblin', rot: -0.36, chest: 55 },
  { id: 'z1_glade_camp', name: 'Glade Camp', zoneId: 1, band: 'mid', x: 185, z: 78, members: ['goblin', 'goblin', 'goblin', 'goblin_archer', 'chieftain'], kind: 'goblin', rot: 2.09, chest: 60 },
  { id: 'z1_wolf_den', name: 'Wolf Den', zoneId: 1, band: 'deep', x: 225, z: 15, members: ['forest_wolf', 'forest_wolf', 'forest_wolf'], kind: 'den', rot: 2.62 },
  { id: 'z1_pine_raiders', name: 'Pine Raiders', zoneId: 1, band: 'deep', x: 355, z: 60, members: ['goblin', 'goblin', 'goblin_archer', 'goblin_archer', 'chieftain'], kind: 'goblin', rot: 1.96, chest: 70 },
  // Zone 2: Sunlit Coast
  { id: 'z2_smuggler_camp', name: 'Smuggler Camp', zoneId: 2, band: 'mid', x: 23, z: 317, members: ['smuggler_marauder', 'smuggler_marauder', 'smuggler_marauder', 'tideclaw_crab'], kind: 'smuggler', rot: 0.98, chest: 70 },
  { id: 'z2_shipwreck', name: 'The Shipwreck', zoneId: 2, band: 'deep', x: -110, z: 330, members: ['tideclaw_crab', 'tideclaw_crab', 'smuggler_marauder'], kind: 'wreck', rot: -1.18, chest: 80 },
  // Zone 3: Whispering Jungle Ruins
  { id: 'z3_ruin_watch', name: 'Ruin Watch', zoneId: 3, band: 'outer', x: -106, z: 146, members: ['rootwoken_skeleton', 'rootwoken_skeleton'], kind: 'shrine', rot: 1.18 },
  { id: 'z3_spider_hollow', name: 'Spider Hollow', zoneId: 3, band: 'mid', x: -250, z: 125, members: ['jungle_spider', 'jungle_spider', 'jungle_spider'], kind: 'nest', rot: -1.18 },
  { id: 'z3_crypt_shrine', name: 'Crypt Shrine', zoneId: 3, band: 'deep', x: -175, z: 30, members: ['rootwoken_skeleton', 'rootwoken_skeleton', 'rootwoken_skeleton', 'rootwoken_skeleton'], kind: 'shrine', rot: 2.88, chest: 80 },
  // Zone 4: Sunscarred Badlands
  { id: 'z4_scorpion_nest', name: 'Scorpion Nest', zoneId: 4, band: 'mid', x: 252, z: 260, members: ['dune_scorpion', 'dune_scorpion', 'sunscarred_mummy'], kind: 'nest', rot: 1.18 },
  { id: 'z4_caravan_wreck', name: 'Lost Caravan', zoneId: 4, band: 'deep', x: 337, z: 187, members: ['dune_scorpion', 'dune_scorpion', 'dune_scorpion'], kind: 'caravan', rot: 1.18, chest: 90 },
  { id: 'z4_mesa_tomb', name: 'Mesa Tomb', zoneId: 4, band: 'deep', x: 410, z: 249, members: ['sunscarred_mummy', 'sunscarred_mummy', 'dune_scorpion'], kind: 'tomb', rot: 0.53 },
  // Zone 5: Ironcrag Highlands
  { id: 'z5_bridgehead', name: 'Tribal Guard Post', zoneId: 5, band: 'mid', x: 231, z: -91, members: ['stone_golem', 'crystal_stalker', 'crystal_stalker'], kind: 'bridgehead', rot: 0.39 },
  { id: 'z5_old_mine', name: 'Abandoned Mine', zoneId: 5, band: 'deep', x: 239, z: -183, members: ['stone_golem', 'stone_golem', 'crystal_stalker'], kind: 'mine', rot: 1.83, chest: 95 },
  // Zone 6: Frostpeak Tundra
  { id: 'z6_lost_expedition', name: 'Lost Expedition', zoneId: 6, band: 'mid', x: 273, z: -301, members: ['frostfang_wolf', 'frostfang_wolf', 'frostfang_wolf', 'frostfang_wolf'], kind: 'expedition', rot: -1.18 },
  { id: 'z6_yeti_cave', name: 'Yeti Cave', zoneId: 6, band: 'deep', x: 343, z: -247, members: ['glacial_yeti', 'glacial_yeti', 'frostfang_wolf', 'frostfang_wolf'], kind: 'cave', rot: 0.39, chest: 110 },
  // Zone 7: Ashen Caldera
  { id: 'z7_ash_cult', name: 'Ash Cult Post', zoneId: 7, band: 'mid', x: -58, z: -112, members: ['ash_templar', 'ash_templar', 'flame_drake'], kind: 'templar', rot: -0.39, chest: 100 },
  // Zone 8: The Obsidian Frontier
  { id: 'z8_bridgehead', name: 'Cursed Bridge Watch', zoneId: 8, band: 'mid', x: -260, z: -84, members: ['blighted_knight', 'void_wraith', 'void_wraith'], kind: 'bridgehead', rot: -0.36 },
  { id: 'z8_void_rift', name: 'Void Tear', zoneId: 8, band: 'deep', x: -316, z: -264, members: ['void_wraith', 'void_wraith', 'blighted_knight'], kind: 'rift', rot: -2.75 },
]

/** Zone 1 camps (kept for the harvest-site guards and older callers). */
export const Z1_CAMPS: CampSpec[] = WORLD_CAMPS.filter((c) => c.zoneId === 1)

/** Boss lairs: where each zone boss stands and what is built around it. */
export interface BossLair {
  id: string
  zoneId: number
  x: number
  z: number
  kind: CampKind
  rot: number
}
export const BOSS_LAIRS: BossLair[] = [
  // Moved from the 5u cliff ledge at (236,178) onto the flat mesa top above the forest
  { id: 'z1_warlord_fort', zoneId: 1, x: 202, z: 185, kind: 'fort', rot: 1.15 },
  { id: 'z2_dreadtide_cove', zoneId: 2, x: -78, z: 326, kind: 'pirate_lair', rot: -1.18 },
  { id: 'z5_colossus_ring', zoneId: 5, x: 266, z: -118, kind: 'standing_stones', rot: 1.05 },
]

const WARLORD_FORT = BOSS_LAIRS[0]


/** Clearing radius (ground worn to dirt, no trees) per camp kind. */
export const CAMP_CLEAR_R: Record<CampKind, number> = {
  none: 0,
  goblin: 13,
  den: 10,
  nest: 9,
  smuggler: 12,
  wreck: 13,
  shrine: 11,
  tomb: 10,
  caravan: 12,
  bridgehead: 10,
  mine: 12,
  cave: 10,
  expedition: 11,
  templar: 11,
  rift: 11,
  fort: 16,
  pirate_lair: 14,
  standing_stones: 13,
}

// Every camp and lair wears its ground down to dirt and keeps the trees back
for (const c of [...WORLD_CAMPS, ...BOSS_LAIRS]) {
  const r = CAMP_CLEAR_R[c.kind]
  if (r > 0) CLEARINGS.push([c.x, c.z, r])
}

export function getCamp(id: string): { x: number; z: number } | null {
  const c = WORLD_CAMPS.find((k) => k.id === id)
  if (c) return { x: c.x, z: c.z }
  const f = AUTHORED_BOSS_AND_CAMP_SPAWNS.find((s) => s.campId === id)
  return f ? { x: f.homeX, z: f.homeZ } : null
}

type AuthoredSpawn = Omit<FrontierEnemySpawn, 'packId'> & { packId?: string }

function campSpawns(camps: CampSpec[]): AuthoredSpawn[] {
  const out: AuthoredSpawn[] = []
  for (const c of camps) {
    c.members.forEach((type, i) => {
      const a = (Math.PI * 2 * i) / c.members.length + 0.4
      out.push({
        type,
        x: Math.round((c.x + Math.cos(a) * 3) * 10) / 10,
        z: Math.round((c.z + Math.sin(a) * 3) * 10) / 10,
        homeX: c.x,
        homeZ: c.z,
        campId: c.id,
        packId: c.id,
        band: c.band,
      })
    })
  }
  return out
}

const AUTHORED_SPAWNS: AuthoredSpawn[] = [
  // Zone 1: Emerald Deepwood — Goblin Warlord Fort on the mesa top above the forest
  { type: 'warlord', x: WARLORD_FORT.x, z: WARLORD_FORT.z, homeX: WARLORD_FORT.x, homeZ: WARLORD_FORT.z, campId: 'z1_warlord_fort', band: 'deep' },
  { type: 'chieftain', x: WARLORD_FORT.x - 6, z: WARLORD_FORT.z + 3, homeX: WARLORD_FORT.x, homeZ: WARLORD_FORT.z, campId: 'z1_warlord_fort', band: 'deep' },
  { type: 'goblin_archer', x: WARLORD_FORT.x + 5, z: WARLORD_FORT.z - 4, homeX: WARLORD_FORT.x, homeZ: WARLORD_FORT.z, campId: 'z1_warlord_fort', band: 'deep' },
  ...campSpawns(WORLD_CAMPS),
  // Zone 2: Sunlit Coast — Captain Dreadtide Cove (off main South Trail)
  { type: 'captain_dreadtide', x: -78, z: 326, homeX: -78, homeZ: 326 },
  { type: 'smuggler_marauder', x: -70, z: 322, homeX: -78, homeZ: 326 },
  { type: 'tideclaw_crab', x: -84, z: 324, homeX: -78, homeZ: 326 },
  // Zone 3: Whispering Jungle Ruins — Rootwoken Crypt Warden Boss + Cryptlings on dry outer clearing (24u north of moat)
  { type: 'rootwoken_warden', x: -175, z: 76, homeX: -175, homeZ: 76 },
  { type: 'rootwoken_skeleton', x: -169, z: 79, homeX: -175, homeZ: 76 },
  { type: 'rootwoken_skeleton', x: -181, z: 79, homeX: -175, homeZ: 76 },
  { type: 'moss_golem', x: -161, z: 88, homeX: -161, homeZ: 88 },
  { type: 'jungle_spider', x: -210, z: 72, homeX: -210, homeZ: 72 },
  // Zone 4: Sunscarred Badlands — Pharaoh's Colossus Lair (deep mesa off road)
  { type: 'pharaoh_colossus', x: 348, z: 246, homeX: 348, homeZ: 246 },
  { type: 'sunscarred_mummy', x: 340, z: 242, homeX: 348, homeZ: 246 },
  { type: 'dune_scorpion', x: 354, z: 240, homeX: 348, homeZ: 246 },
  // Zone 5: Ironcrag Highlands — Obsidian Colossus Lair (off Ironcrag road)
  { type: 'colossus', x: 266, z: -118, homeX: 266, homeZ: -118 },
  { type: 'stone_golem', x: 258, z: -122, homeX: 266, homeZ: -118 },
  { type: 'crystal_stalker', x: 272, z: -112, homeX: 266, homeZ: -118 },
  // Zone 6: Frostpeak Tundra — Frostpeak Sovereign Lair (deep glacier off road)
  { type: 'frostpeak_sovereign', x: 354, z: -330, homeX: 354, homeZ: -330 },
  { type: 'glacial_yeti', x: 346, z: -324, homeX: 354, homeZ: -330 },
  { type: 'frostfang_wolf', x: 360, z: -327, homeX: 354, homeZ: -330 },
  // Zone 7: Ashen Caldera — guards inside the Dragon Gate pass, 30u+ up from the waystone so a
  // warp-in is never an ambush (Elder Wyvern is summoned at the altar)
  { type: 'ash_templar', x: -22, z: -216, homeX: -22, homeZ: -216 },
  { type: 'flame_drake', x: -28, z: -238, homeX: -28, homeZ: -238 },
  // Zone 8: The Obsidian Frontier — Hollow Keep Apex Abyssal Stalker
  { type: 'abyssal_stalker', x: -268, z: -192, homeX: -268, homeZ: -192 },
  { type: 'blighted_knight', x: -260, z: -188, homeX: -268, homeZ: -192 },
  { type: 'void_wraith', x: -274, z: -196, homeX: -268, homeZ: -192 },
]

/** Guards share a pack with everyone else posted around the same home. */
export const AUTHORED_BOSS_AND_CAMP_SPAWNS: FrontierEnemySpawn[] = AUTHORED_SPAWNS.map((s) => ({
  ...s,
  packId: s.packId ?? s.campId ?? `post_${s.homeX}_${s.homeZ}`,
}))

/** Lookout points: first visit reveals fog around it and grants one-time XP (no loot). */
export interface VistaSpec { id: string; zoneId: number; x: number; z: number; th: string }
export const VISTAS: VistaSpec[] = [
  // Highest walkable spot near each zone's lookout (picked on the real terrain, see docs/world/biome-placement.md)
  { id: 'vista_z1', zoneId: 1, x: 182, z: 186, th: 'จุดชมวิวป่ามรกต' },
  { id: 'vista_z2', zoneId: 2, x: -133, z: 285, th: 'จุดชมวิวอ่าวโจรสลัด' },
  { id: 'vista_z3', zoneId: 3, x: -150, z: 68, th: 'จุดชมวิวป่าโบราณ' },
  { id: 'vista_z4', zoneId: 4, x: 330, z: 274, th: 'จุดชมวิวยอดเมซา' },
  { id: 'vista_z5', zoneId: 5, x: 200, z: -209, th: 'จุดชมวิวสันเขาเหมือง' },
  { id: 'vista_z6', zoneId: 6, x: 363, z: -293, th: 'จุดชมวิวยอดธารน้ำแข็ง' },
  { id: 'vista_z7', zoneId: 7, x: -2, z: -256, th: 'จุดชมวิวขอบปล่องภูเขาไฟ' },
  { id: 'vista_z8', zoneId: 8, x: -259, z: -267, th: 'จุดชมวิวสันเขา Abyssal' },
]
export const VISTA_REVEAL_R = 80
export const VISTA_XP_MULT = 8

/** Waymarker signs outside the Sunhaven gates / at junctions. */
export const SIGNPOSTS: Array<{ id: string; x: number; z: number; rot: number; lines: string[] }> = [
  { id: 'sign_east_gate', x: 100, z: 34, rot: 0.5, lines: ['ป่ามรกต Lv 1–10 →', 'ชายฝั่ง Lv 6–15 ↓', 'ซากโบราณ Lv 12–22 ←'] },
  { id: 'sign_waystone', x: 134, z: 118, rot: -0.4, lines: ['Waystone ป่ามรกต', 'ค่ายกลางป่า Lv 5–7 ↑', 'ป้อม Warlord Lv 10 →'] },
  { id: 'sign_bridge', x: 198, z: -12, rot: 0, lines: ['สะพาน Tribal Guard ↑', 'Ironcrag Lv 24+ อันตราย!'] },
]

export const BIOME_ROSTER: Record<number, EnemyType[]> = {
  1: ['goblin', 'goblin_archer', 'forest_wolf', 'goblin', 'chieftain'],
  2: ['tideclaw_crab', 'smuggler_marauder', 'tideclaw_crab', 'smuggler_marauder'],
  3: ['rootwoken_skeleton', 'moss_golem', 'jungle_spider', 'rootwoken_skeleton'],
  4: ['dune_scorpion', 'sunscarred_mummy', 'dune_scorpion', 'sunscarred_mummy'],
  5: ['stone_golem', 'crystal_stalker', 'stone_golem', 'crystal_stalker'],
  6: ['frostfang_wolf', 'glacial_yeti', 'frostfang_wolf', 'glacial_yeti'],
  7: ['flame_drake', 'ash_templar', 'flame_drake', 'ash_templar'],
  8: ['void_wraith', 'blighted_knight', 'void_wraith', 'blighted_knight'],
}

/**
 * Every monster on the map: bosses, authored camps (WORLD_CAMPS) and the wild packs that roam
 * between them. Packs are laid out offline on the real terrain by scripts/plan-wild-packs.mjs
 * (reachable, dry, off roads, away from waystones and camps, banded by depth), never at random
 * on page load.
 */
function buildWorldSpawns(): FrontierEnemySpawn[] {
  const spawns: FrontierEnemySpawn[] = [...AUTHORED_BOSS_AND_CAMP_SPAWNS]
  for (const p of WILD_PACKS) {
    for (const [type, x, z] of p.members) {
      spawns.push({ type, x, z, homeX: p.x, homeZ: p.z, band: p.band, packId: p.id, route: p.route })
    }
  }
  return spawns
}

export const FRONTIER_ENEMY_SPAWNS: FrontierEnemySpawn[] = buildWorldSpawns()

export function getZoneAt(x: number, z: number): ZoneDefinition {
  const id = getDominantBiome(x, z)
  return ZONES[id] ?? ZONES[1]
}

/**
 * `getZoneAt(x, z).id === 0` (inside Sunhaven Citadel), without the biome-weight noise:
 * `getDominantBiome` returns 0 exactly when the Sunhaven polygon test passes.
 */
export function isSafeZoneAt(x: number, z: number): boolean {
  return sunhavenPolyDistance(x, z) <= 0.5
}
