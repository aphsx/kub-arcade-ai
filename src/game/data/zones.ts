import type { BridgeSpec, EnemyType, RoadRect, ZoneDefinition } from '@/game/types'

/** Authored enemy posts — sit in biome clearings, not random scrub. */
export interface FrontierEnemySpawn {
  type: EnemyType
  x: number
  z: number
  homeX: number
  homeZ: number
}

export const WORLD_HALF = 160
export const BRIDGE_L = 14
export const BRIDGE_W = 5.0

/** Sunhaven Citadel centered at (0, 86) so lush Timberlands & Farmland Glades exist to the south. */
export const TOWN_CENTER = { x: 0, z: 86 } as const
export const TOWN_OFFSET_Z = 46 // Shift relative to legacy cz=40

/** Inside north-facing plaza — clear of fountain (0,86) and quest board (0,79.2). */
export const HUB_SPAWN = { x: 0, z: 74 } as const

/** Player Home & Storage Vault in SW Sunhaven Citadel. */
export const HOME_POS = { x: -12.0, z: 76.8 } as const
export const HOME_SPAWN = { x: -8.4, z: 76.8 } as const
export const HOME_INTERACT_RADIUS = 14

export const ZONES: ZoneDefinition[] = [
  {
    id: 0,
    name: 'Sunhaven Citadel',
    th: 'ป้อมเมือง Sunhaven',
    hint: 'Safe Zone • ฮีลเลือดอัตโนมัติ • โรงตีเหล็ก, ตลาด KUB & Rift Portal',
    color: '#fbbf24',
    mapColor: '#c29b58',
    spawn: { x: HUB_SPAWN.x, z: HUB_SPAWN.z },
    tier: 'Tier 0 (Hub)',
    desc: 'เมืองหลวงป้อมหินใจกลางพงไพร มีโรงตีเหล็ก [C], ตลาด KUB [B], คลังบ้าน [V], Training Dummy และ Abyssal Rift Portal',
  },
  {
    id: 1,
    name: 'Emerald Meadow & Deepwood',
    th: 'ป่ามรกต & พงไพรตะวันออก',
    hint: 'LV 1–10 • ป่าทึบ 3 ค่ายก็อบลิน + ป้อม Warlord + โรงสีริมน้ำ',
    color: '#34d399',
    mapColor: '#3f7d38',
    spawn: { x: 66, z: 92 },
    tier: 'Tier 1 (LV 1-10)',
    desc: 'ป่าใหญ่ตะวันออกและป่าตอนใต้ เต็มไปด้วยค่ายก็อบลิน ป้อม Goblin Warlord บ่อน้ำกลางป่า และการ์ดวิญญาณหายาก',
  },
  {
    id: 2,
    name: 'Whispering Ruins',
    th: 'โบราณสถานกลางป่าดึกดำบรรพ์',
    hint: 'LV 10–20 • วิหารจมน้ำ + ป่าทึบปกคลุม + บึงหมอกทางเหนือ',
    color: '#22d3ee',
    mapColor: '#2d6866',
    spawn: { x: -72, z: 62 },
    tier: 'Tier 2 (LV 10-20)',
    desc: 'ซากวิหารเอลฟ์ที่ถูกป่าดึกดำบรรพ์กลืนกิน มีคูน้ำสะท้อนแสง เสาศิลาโบราณ แร่รูน และบึงหมอกนำไปสู่สะพานต้องสาป',
  },
  {
    id: 3,
    name: 'Ironcrag Highlands',
    th: 'ที่ราบสูงเหมืองมิธริล',
    hint: 'LV 20–32 • หน้าผาหินสูงชัน + เหมืองมิธริล (⛓️ TRADABLE) + Obsidian Colossus',
    color: '#38bdf8',
    mapColor: '#546475',
    spawn: { x: 76, z: -56 },
    tier: 'Tier 3 (LV 20-32)',
    desc: 'หุบเขาเหมืองแร่สูงชันทางตะวันออกเฉียงเหนือ ขุด Iron & Mythril Ore และท้าทายบอสย่อย Obsidian Colossus',
  },
  {
    id: 4,
    name: 'Ashen Caldera',
    th: 'ปล่องภูเขาไฟบอสมังกร',
    hint: 'LV 32–42 • ผาหินบะซอลต์ + บ่อลาวา + แท่นอัญเชิญ 3-Phase Elder Wyvern',
    color: '#fb7185',
    mapColor: '#4f2c29',
    spawn: { x: -6, z: -64 },
    tier: 'Tier 4 (World Boss)',
    desc: 'ข้ามสะพานหินผ่านประตูมังกรที่พังทลาย สู่ปล่องภูเขาไฟลาวา อัญเชิญ Elder Wyvern (3 เฟส) ชิง Dragonheart Core',
  },
  {
    id: 5,
    name: 'The Obsidian Frontier',
    th: 'ชายแดนออบซิเดียน (Extraction)',
    hint: 'LV 42+ • Extraction Zone! ป้อมปราการพัง + ป่าสนดำ + Astral Ore & 3 แท่น Extract',
    color: '#c084fc',
    mapColor: '#28183e',
    spawn: { x: -88, z: -48 },
    tier: 'Tier 5 (Extraction)',
    desc: 'เขตอันตรายสูงสุดฝั่งตะวันตกเฉียงเหนือ ขุด Astral Ore ในป้อมออบซิเดียน แล้ว Extract ที่แท่นแสงเพื่อเก็บเข้าคลังอย่างปลอดภัย',
  },
]

export const SHRINES_OF_POWER: Array<{
  id: string
  x: number
  z: number
  kind: 'frenzy' | 'fortune' | 'aegis'
  label: string
}> = [
  { id: 'shrine_frenzy', x: 96, z: 76, kind: 'frenzy', label: 'Shrine of Frenzy (+22% ATK, +20% ASPD)' },
  { id: 'shrine_fortune', x: -66, z: 32, kind: 'fortune', label: 'Shrine of Fortune (+35% Magic Find)' },
  { id: 'shrine_aegis', x: 94, z: -86, kind: 'aegis', label: 'Shrine of Aegis (+30% DEF)' },
]

export const EXTRACTION_SHRINES: Array<{ id: string; x: number; z: number; label: string }> = [
  { id: 'extract_bastion', x: -92, z: -64, label: 'Bastion Extraction Shrine' },
  { id: 'extract_keep', x: -132, z: -96, label: 'Hollow Keep Extraction Shrine' },
  { id: 'extract_ridge', x: -110, z: -134, label: 'Abyssal Ridge Extraction Shrine' },
]

export const ROADS: RoadRect[] = [
  // Sunhaven East Gate -> Timberland Outpost -> Pondside Camp -> Warlord Fort
  { x: 46, z: 88, w: 48, h: 5.0, rot: -0.06 },
  { x: 86, z: 70, w: 5.0, h: 48, rot: 0.55 },
  { x: 112, z: 72, w: 5.0, h: 54, rot: -0.35 },
  // Sunhaven South Gate -> Southern Timberlands
  { x: 0, z: 128, w: 5.2, h: 38, rot: 0 },
  // Sunhaven West Gate -> Aqueduct Gate -> Sunken Temple -> Northern Marsh -> West Cursed Bridge
  { x: -42, z: 79, w: 42, h: 5.0, rot: 0.25 },
  { x: -78, z: 64, w: 44, h: 5.0, rot: 0.3 },
  { x: -92, z: 22, w: 5.0, h: 70, rot: -0.1 },
  // Sunhaven North Gate -> Central Crossroads -> Central Stone Arch Bridge -> Dragon Gate -> Wyvern Altar
  { x: -2, z: 26, w: 5.6, h: 74, rot: 0.06 },
  { x: -6, z: -58, w: 5.6, h: 90, rot: 0 },
  // Central Crossroads -> Riverside Watermill -> East Wooden Bridge -> Quarry Camp -> Mine Shaft
  { x: 36, z: 8, w: 72, h: 5.0, rot: 0.22 },
  { x: 74, z: -42, w: 5.2, h: 54, rot: -0.06 },
  { x: 96, z: -90, w: 5.0, h: 58, rot: -0.58 },
  // West Cursed Bridge -> Outer Bastion -> Hollow Keep -> Abyssal Ridge
  { x: -88, z: -36, w: 5.0, h: 44, rot: 0 },
  { x: -104, z: -74, w: 5.0, h: 56, rot: 0.52 },
  { x: -128, z: -116, w: 5.0, h: 44, rot: 0.45 },
]

export const BRIDGES: BridgeSpec[] = [
  { x: -88, z: -14, rot: 0.12, style: 'stone' }, // West Cursed Iron-Stone Bridge -> Zone 5
  { x: -6, z: -12, rot: 0.08, style: 'stone' },  // Central Stone Arch Bridge -> Zone 4
  { x: 72, z: -16, rot: -0.05, style: 'wood' },  // East Wooden Bridge -> Zone 3
]

/** Tight inner clearings (r = 8..16) so lush forests press organically close to landmarks. */
export const CLEARINGS: Array<[number, number, number]> = [
  // Sunhaven gates
  [0, 62, 5.5],
  [0, 110, 5.5],
  [24, 86, 5.0],
  [-24, 86, 5.0],
  // Emerald Meadow camps & watermill
  [66, 92, 11],
  [104, 46, 12],
  [124, 98, 14],
  [44, -2, 9],
  // Whispering Ruins (tight inner temple, forest encroaches outside r=12)
  [-98, 56, 13],
  [-56, 72, 7],
  // Ironcrag Highlands & Mines
  [76, -68, 10],
  [116, -112, 13],
  [132, -62, 10],
  // Ashen Caldera arena & Dragon Gate
  [-6, -108, 24],
  [-6, -48, 9],
  // Obsidian Frontier landmarks
  [-88, -42, 10],
  [-118, -98, 14],
  [-140, -132, 10],
]

export const FRONTIER_ENEMY_SPAWNS: FrontierEnemySpawn[] = [
  // Zone 1: Timberland Outpost (66, 92)
  { type: 'goblin', x: 63, z: 90, homeX: 66, homeZ: 92 },
  { type: 'goblin', x: 69, z: 94, homeX: 66, homeZ: 92 },
  { type: 'goblin', x: 66, z: 87, homeX: 66, homeZ: 92 },
  // Zone 1: Pondside Ambush Camp (104, 46)
  { type: 'chieftain', x: 104, z: 48, homeX: 104, homeZ: 46 },
  { type: 'goblin', x: 100, z: 44, homeX: 104, homeZ: 46 },
  { type: 'goblin', x: 108, z: 44, homeX: 104, homeZ: 46 },
  // Zone 1: Deepwood Goblin Warlord Fort (124, 98)
  { type: 'warlord', x: 124, z: 98, homeX: 124, homeZ: 98 },
  { type: 'chieftain', x: 118, z: 96, homeX: 124, homeZ: 98 },
  { type: 'goblin', x: 128, z: 94, homeX: 124, homeZ: 98 },
  // Southern Timberlands (0, 136)
  { type: 'goblin', x: -12, z: 134, homeX: -12, homeZ: 134 },
  { type: 'goblin', x: 14, z: 136, homeX: 14, homeZ: 136 },
  // Zone 2: Whispering Ruins & Sunken Temple (-98, 56)
  { type: 'moss_golem', x: -84, z: 58, homeX: -86, homeZ: 56 },
  { type: 'moss_golem', x: -98, z: 68, homeX: -98, homeZ: 56 },
  { type: 'moss_golem', x: -108, z: 50, homeX: -98, homeZ: 56 },
  { type: 'moss_golem', x: -88, z: 22, homeX: -88, homeZ: 22 },
  // Zone 3: Ironcrag Highlands & Mines
  { type: 'stone_golem', x: 76, z: -64, homeX: 76, homeZ: -68 },
  { type: 'stone_golem', x: 110, z: -108, homeX: 116, homeZ: -112 },
  { type: 'stone_golem', x: 122, z: -104, homeX: 116, homeZ: -112 },
  { type: 'colossus', x: 132, z: -62, homeX: 132, homeZ: -62 },
  // Zone 4: Ashen Caldera Approach
  { type: 'stone_golem', x: -14, z: -68, homeX: -14, homeZ: -68 },
  { type: 'stone_golem', x: 4, z: -72, homeX: 4, homeZ: -72 },
  // Zone 5: The Obsidian Frontier (Extraction Zone)
  { type: 'void_wraith', x: -88, z: -46, homeX: -88, homeZ: -42 },
  { type: 'void_wraith', x: -116, z: -96, homeX: -118, homeZ: -98 },
  { type: 'void_wraith', x: -124, z: -104, homeX: -118, homeZ: -98 },
  { type: 'void_wraith', x: -138, z: -130, homeX: -140, homeZ: -132 },
]

export function getZoneAt(x: number, z: number): ZoneDefinition {
  if (x >= -24 && x <= 24 && z >= 62 && z <= 110) return ZONES[0]
  if (z <= -14 && x < -46) return ZONES[5]
  if (z <= -12 && x >= -46 && x <= 36) return ZONES[4]
  if (z <= -16 && x > 36) return ZONES[3]
  if (x < -24 && z > -14) return ZONES[2]
  return ZONES[1]
}
