import * as THREE from 'three'
import type { BridgeSpec, EnemyType, RoadRect, ZoneDefinition } from '@/game/types'
import {
  getDominantBiome,
  getOceanCoastFactor,
  maxPlayableRadius,
  SUNHAVEN_CENTER,
  sunhavenPolyDistance,
  valueNoise2D,
} from '@/game/world/BiomeField'
import {
  getLandmarkInteractWorldPos,
  getSunhavenLandmark,
  SUNHAVEN_CITADEL,
} from '@/game/world/town/sunhavenLandmarks'

/** Authored enemy posts — sit in biome clearings, not random scrub. */
export interface FrontierEnemySpawn {
  type: EnemyType
  x: number
  z: number
  homeX: number
  homeZ: number
}

export interface WaystoneSpec {
  id: string
  zoneId: number
  name: string
  th: string
  x: number
  z: number
  costGold: number
}

export const WORLD_HALF = 280
export const BRIDGE_L = 16
export const BRIDGE_W = 5.2

/** Organic 7-sided hilltop Sunhaven Citadel centered at (0, 82). */
export const TOWN_CENTER = SUNHAVEN_CENTER
export const TOWN_OFFSET_Z = 42 // Shift relative to legacy cz=40

/** Inside north-facing plaza — clear of fountain (0,82) and quest board. */
export const HUB_SPAWN = { x: 0, z: 70 } as const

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
    desc: 'เมืองหลวงป้อมหิน 7 เหลี่ยมบนเนินเขา มีโรงตีเหล็ก [C], ตลาด KUB [B], คลังบ้าน [V], Training Dummy และ Abyssal Rift Portal',
  },
  {
    id: 1,
    name: 'Emerald Deepwood',
    th: 'ป่ามรกตลึก',
    hint: 'LV 1–10 • ป่าทึบ 3 ค่ายก็อบลิน + ป้อม Goblin Warlord + โรงสีริมน้ำ',
    color: '#34d399',
    mapColor: '#409444',
    spawn: { x: 68, z: 76 },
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
    spawn: { x: -6, z: 176 },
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
    spawn: { x: -121, z: 58 },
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
    spawn: { x: 162, z: 110 },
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
    spawn: { x: 102, z: -78 },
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
    spawn: { x: 174, z: -158 },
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
    spawn: { x: -8, z: -86 },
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
    spawn: { x: -124, z: -64 },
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
  { id: 1, name: 'Deepwood Outpost Waystone', th: 'เสาวาร์ปป่ามรกต', x: 74, z: 74, costGold: 25 } as never,
  { id: 'ws_coast', zoneId: 2, name: "Smuggler's Cove Waystone", th: 'เสาวาร์ปชายฝั่งตะวัน', x: -8, z: 168, costGold: 35 },
  { id: 'ws_ruins', zoneId: 3, name: 'Sunken Temple Waystone', th: 'เสาวาร์ปโบราณสถาน', x: -102, z: 58, costGold: 45 },
  { id: 'ws_badlands', zoneId: 4, name: 'Sunscarred Mesa Waystone', th: 'เสาวาร์ปทะเลทรายผาแดง', x: 158, z: 108, costGold: 55 },
  { id: 'ws_ironcrag', zoneId: 5, name: 'Ironcrag Quarry Waystone', th: 'เสาวาร์ปเหมืองมิธริล', x: 102, z: -76, costGold: 65 },
  { id: 'ws_frostpeak', zoneId: 6, name: 'Frostpeak Watch Waystone', th: 'เสาวาร์ปยอดเขาหิมะ', x: 168, z: -152, costGold: 85 },
  { id: 'ws_caldera', zoneId: 7, name: 'Dragon Gate Waystone', th: 'เสาวาร์ปปล่องภูเขาไฟ', x: -8, z: -74, costGold: 95 },
  { id: 'ws_obsidian', zoneId: 8, name: 'Obsidian Bastion Waystone', th: 'เสาวาร์ปชายแดนออบซิเดียน', x: -120, z: -56, costGold: 110 },
].map((w, idx) =>
  idx === 1
    ? {
        id: 'ws_deepwood',
        zoneId: 1,
        name: 'Deepwood Outpost Waystone',
        th: 'เสาวาร์ปป่ามรกต',
        x: 74,
        z: 74,
        costGold: 25,
      }
    : (w as WaystoneSpec),
)

export const SHRINES_OF_POWER: Array<{
  id: string
  x: number
  z: number
  kind: 'frenzy' | 'fortune' | 'aegis'
  label: string
}> = [
  { id: 'shrine_frenzy', x: 112, z: 84, kind: 'frenzy', label: 'Shrine of Frenzy (+22% ATK, +20% ASPD)' },
  { id: 'shrine_fortune', x: -82, z: 32, kind: 'fortune', label: 'Shrine of Fortune (+35% Magic Find)' },
  { id: 'shrine_aegis', x: 126, z: -108, kind: 'aegis', label: 'Shrine of Aegis (+30% DEF)' },
]

export const EXTRACTION_SHRINES: Array<{ id: string; x: number; z: number; label: string }> = [
  { id: 'extract_bastion', x: -128, z: -78, label: 'Bastion Extraction Shrine' },
  { id: 'extract_keep', x: -168, z: -124, label: 'Hollow Keep Extraction Shrine' },
  { id: 'extract_ridge', x: -146, z: -178, label: 'Abyssal Ridge Extraction Shrine' },
]

export const BRIDGES: BridgeSpec[] = [
  { x: -118, z: -16, rot: 0.14, style: 'stone' }, // West Cursed Bridge -> Zone 8 Obsidian
  { x: -8, z: -14, rot: 0.08, style: 'stone' },   // Central Stone Arch Bridge -> Zone 7 Caldera
  { x: 102, z: -18, rot: -0.07, style: 'wood' },  // East Timber/Ice Bridge -> Zones 5-6
]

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
const RAW_ROAD_PATHS: Array<Array<[number, number]>> = [
  // North Spine: Sunhaven North Gate -> Crossroads -> Central Bridge -> Dragon Gate -> Wyvern Caldera
  [
    [GATE_N_WORLD[0], GATE_N_WORLD[1] - 3],
    [4, 34],
    [-4, 8],
    [-8, -14],
    [-12, -44],
    [-8, -74],
    [-8, -104],
  ],
  // South Trail: Sunhaven South Gate -> Timberlands -> Sunlit Coast & Smuggler's Cove
  [
    [GATE_S_WORLD[0], GATE_S_WORLD[1] + 3],
    [-6, 128],
    [4, 152],
    [-8, 168],
    [-16, 186],
  ],
  // East Trail: Sunhaven East Gate -> Deepwood Waystone -> Warlord Fort -> Sunscarred Badlands
  [
    [GATE_E_WORLD[0] + 3, GATE_E_WORLD[1]],
    [46, 84],
    [74, 74],
    [108, 90],
    [136, 98],
    [158, 108],
    [186, 124],
  ],
  // West Trail: Curves from South Gate around SW wall -> Aqueduct -> Whispering Ruins -> West Cursed Bridge
  [
    [GATE_S_WORLD[0] - 4, GATE_S_WORLD[1] + 6],
    [-28, 106],
    [-42, 86],
    [-58, 72],
    [-82, 64],
    [-104, 60],
    [-120, 58], // West stone bridge landing over the temple moat
    [-116, 26],
    [-120, 4],
    [-118, -16],
  ],
  // Riverbank Trail: Crossroads -> Watermill -> East Bridge -> Ironcrag Waystone -> Frostpeak Waystone
  [
    [-4, 8],
    [32, 14],
    [68, 4],
    [102, -18],
    [106, -48],
    [102, -76],
    [132, -106],
    [154, -128],
    [168, -152],
  ],
  // Obsidian Frontier Trail: West Bridge -> Obsidian Waystone -> Hollow Keep -> Abyssal Ridge
  [
    [-118, -16],
    [-122, -38],
    [-120, -56],
    [-136, -86],
    [-156, -112],
    [-168, -134],
    [-148, -172],
  ],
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
  [GATE_N_WORLD[0], GATE_N_WORLD[1] - 4.5, 7.5],
  [GATE_E_WORLD[0] + 4.5, GATE_E_WORLD[1], 7.0],
  [GATE_S_WORLD[0], GATE_S_WORLD[1] + 4.5, 7.5],
  // Zone 1: Emerald Deepwood camps & watermill
  [74, 74, 12],
  [108, 46, 12],
  [124, 96, 14],
  [46, 2, 9],
  // Zone 2: Sunlit Coast cove
  [-8, 168, 14],
  [-36, 184, 12],
  // Zone 3: Whispering Jungle Ruins — bridge landings, camp & gate approaches
  // (temple center itself is the raised sanctum island, not a clearing)
  [-122, 58, 7],
  [-116, 45, 6],
  [-88, 71, 6],
  [-119, 77, 9],
  [-84, 66, 7],
  [-62, 70, 8],
  // Zone 4: Sunscarred Badlands
  [158, 108, 15],
  [192, 134, 14],
  // Zone 5: Ironcrag Highlands & Mines
  [102, -76, 12],
  [136, -112, 14],
  [148, -64, 11],
  // Zone 6: Frostpeak Tundra
  [168, -152, 14],
  [198, -186, 14],
  // Zone 7: Ashen Caldera arena & Dragon Gate
  [-8, -126, 26],
  [-8, -74, 10],
  // Zone 8: Obsidian Frontier landmarks
  [-120, -56, 11],
  [-156, -112, 15],
  [-148, -172, 12],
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

const AUTHORED_BOSS_AND_CAMP_SPAWNS: FrontierEnemySpawn[] = [
  // Zone 1: Emerald Deepwood — Goblin Warlord Fort + key camps
  { type: 'warlord', x: 124, z: 96, homeX: 124, homeZ: 96 },
  { type: 'chieftain', x: 118, z: 94, homeX: 124, homeZ: 96 },
  { type: 'goblin_archer', x: 128, z: 92, homeX: 124, homeZ: 96 },
  { type: 'chieftain', x: 108, z: 48, homeX: 108, homeZ: 46 },
  // Zone 2: Sunlit Coast — Captain Dreadtide Cove
  { type: 'captain_dreadtide', x: -36, z: 182, homeX: -36, homeZ: 184 },
  { type: 'smuggler_marauder', x: -30, z: 178, homeX: -36, homeZ: 184 },
  { type: 'tideclaw_crab', x: -42, z: 180, homeX: -36, homeZ: 184 },
  // Zone 3: Whispering Jungle Ruins — anchored on micro-ruin clearings
  // (outside the carved moat ring; temple center is the sanctum dais)
  { type: 'moss_golem', x: -88, z: 46, homeX: -88, homeZ: 46 },
  { type: 'jungle_spider', x: -110, z: 42, homeX: -110, homeZ: 42 },
  // Zone 4: Sunscarred Badlands — Pharaoh's Colossus
  { type: 'pharaoh_colossus', x: 192, z: 134, homeX: 192, homeZ: 134 },
  { type: 'sunscarred_mummy', x: 186, z: 130, homeX: 192, homeZ: 134 },
  { type: 'dune_scorpion', x: 196, z: 128, homeX: 192, homeZ: 134 },
  // Zone 5: Ironcrag Highlands — Obsidian Colossus
  { type: 'colossus', x: 148, z: -64, homeX: 148, homeZ: -64 },
  { type: 'stone_golem', x: 142, z: -68, homeX: 148, homeZ: -64 },
  { type: 'crystal_stalker', x: 152, z: -60, homeX: 148, homeZ: -64 },
  // Zone 6: Frostpeak Tundra — Frostpeak Sovereign (Ice Lich)
  { type: 'frostpeak_sovereign', x: 196, z: -184, homeX: 198, homeZ: -186 },
  { type: 'glacial_yeti', x: 190, z: -178, homeX: 198, homeZ: -186 },
  { type: 'frostfang_wolf', x: 202, z: -178, homeX: 198, homeZ: -186 },
  // Zone 7: Ashen Caldera — Approach Guards (Elder Wyvern is summoned at Altar)
  { type: 'ash_templar', x: -16, z: -84, homeX: -16, homeZ: -84 },
  { type: 'flame_drake', x: 4, z: -88, homeX: 4, homeZ: -88 },
  // Zone 8: The Obsidian Frontier — Roaming Apex Abyssal Stalker
  { type: 'abyssal_stalker', x: -156, z: -112, homeX: -156, homeZ: -112 },
  { type: 'blighted_knight', x: -150, z: -108, homeX: -156, homeZ: -112 },
  { type: 'void_wraith', x: -162, z: -116, homeX: -156, homeZ: -112 },
]

const BIOME_ROSTER: Record<number, EnemyType[]> = {
  1: ['goblin', 'goblin_archer', 'forest_wolf', 'goblin', 'chieftain'],
  2: ['tideclaw_crab', 'smuggler_marauder', 'tideclaw_crab', 'smuggler_marauder'],
  3: ['moss_golem', 'jungle_spider', 'moss_golem', 'jungle_spider'],
  4: ['dune_scorpion', 'sunscarred_mummy', 'dune_scorpion', 'sunscarred_mummy'],
  5: ['stone_golem', 'crystal_stalker', 'stone_golem', 'crystal_stalker'],
  6: ['frostfang_wolf', 'glacial_yeti', 'frostfang_wolf', 'glacial_yeti'],
  7: ['flame_drake', 'ash_templar', 'flame_drake', 'ash_templar'],
  8: ['void_wraith', 'blighted_knight', 'void_wraith', 'blighted_knight'],
}

function buildOrganicWorldSpawns(): FrontierEnemySpawn[] {
  const spawns: FrontierEnemySpawn[] = [...AUTHORED_BOSS_AND_CAMP_SPAWNS]
  let seed = 133791
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }

  // Generate ~60 organic camps (2-3 monsters per camp = 185+ total world spawns)
  const targetCount = 188
  let attempts = 0
  while (spawns.length < targetCount && attempts < 1400) {
    attempts += 1
    const ang = rand() * Math.PI * 2
    const maxR = maxPlayableRadius(ang) - 24
    const rad = 34 + Math.sqrt(rand()) * Math.max(40, maxR - 34)
    const cx = Math.cos(ang) * rad
    const cz = Math.sin(ang) * rad

    if (sunhavenPolyDistance(cx, cz) < 16) continue
    if (getOceanCoastFactor(cx, cz) > 0.32) continue
    if (Math.abs(cz + 16) < 16) continue // Avoid river channel
    if (Math.hypot(cx + 8, cz + 126) < 30) continue // Keep Wyvern arena clear
    if (getRoadDistance(cx, cz) < 4.5) continue

    const biomeId = getDominantBiome(cx, cz)
    const roster = BIOME_ROSTER[biomeId]
    if (!roster || roster.length === 0) continue

    // Keep camps organically spaced
    if (spawns.some((s) => Math.hypot(s.homeX - cx, s.homeZ - cz) < 18)) continue

    const packSize = 2 + (rand() < 0.55 ? 1 : 0)
    for (let i = 0; i < packSize && spawns.length < targetCount; i++) {
      const a = (Math.PI * 2 * i) / packSize + rand() * 0.7
      const d = 1.8 + rand() * 2.8
      const type = roster[Math.floor(rand() * roster.length)]
      spawns.push({
        type,
        x: Math.round((cx + Math.cos(a) * d) * 10) / 10,
        z: Math.round((cz + Math.sin(a) * d) * 10) / 10,
        homeX: Math.round(cx * 10) / 10,
        homeZ: Math.round(cz * 10) / 10,
      })
    }
  }

  return spawns
}

export const FRONTIER_ENEMY_SPAWNS: FrontierEnemySpawn[] = buildOrganicWorldSpawns()

export function getZoneAt(x: number, z: number): ZoneDefinition {
  const id = getDominantBiome(x, z)
  return ZONES[id] ?? ZONES[1]
}
