import type { BridgeSpec, EnemyType, RoadRect, ZoneDefinition } from '@/game/types'

/** Authored enemy posts — sit in biome clearings, not random scrub. */
export interface FrontierEnemySpawn {
  type: EnemyType
  x: number
  z: number
  homeX: number
  homeZ: number
}

export const WORLD_HALF = 70
export const BRIDGE_L = 11
export const BRIDGE_W = 4.4

/** Just inside the south gate — clear of fountain (0,40) and quest board (0,33.2). */
export const HUB_SPAWN = { x: 0, z: 28 } as const

/** Player Home & Storage Vault in SW Sunhaven Citadel. */
export const HOME_POS = { x: -12.0, z: 30.8 } as const
export const HOME_SPAWN = { x: -8.4, z: 30.8 } as const
export const HOME_INTERACT_RADIUS = 14

export const ZONES: ZoneDefinition[] = [
  {
    id: 0,
    name: 'Sunhaven Citadel',
    th: 'ป้อมเมือง Sunhaven',
    hint: 'Safe Zone • ฮีลเลือดอัตโนมัติ • โรงตีเหล็ก & ตลาด KUB',
    color: '#fbbf24',
    mapColor: '#c29b58',
    spawn: { x: HUB_SPAWN.x, z: HUB_SPAWN.z },
    tier: 'Tier 0 (Hub)',
    desc: 'เมืองหลวงป้อมหินปลอดภัย มีโรงตีเหล็ก [C], ตลาดแลกเปลี่ยน KUB [B], กระดานเควส [Q] และน้ำพุฮีลเลือด',
  },
  {
    id: 1,
    name: 'Emerald Meadow',
    th: 'ป่ามรกต & ค่ายก็อบลิน',
    hint: 'LV 1–3 • ค่าย Goblin + หีบสมบัติ + ต้นไม้ Timber (Soulbound)',
    color: '#34d399',
    mapColor: '#4c8c42',
    spawn: { x: 34, z: 40 },
    tier: 'Tier 1 (LV 1-3)',
    desc: 'ป่าชายแดนตะวันออก มีค่ายก็อบลิน 2 แห่งและบอสย่อย Chieftain ฟาร์ม XP, Gold และไม้ Timber ไปตีบวก',
  },
  {
    id: 2,
    name: 'Whispering Ruins',
    th: 'โบราณสถานแห่งรูน',
    hint: 'LV 2–5 • เสาศิลาโบราณ + แร่รูน Runestone (Soulbound) + โกเล็มมอส',
    color: '#22d3ee',
    mapColor: '#3a7a78',
    spawn: { x: -30, z: 18 },
    tier: 'Tier 2 (LV 2-5)',
    desc: 'ซากวิหารเอลฟ์ตะวันตก เก็บหินรูน Runestone สำหรับคราฟต์อาวุธระดับ Masterwork และกุญแจเรียกบอส',
  },
  {
    id: 3,
    name: 'Ironcrag Mines',
    th: 'หุบเขาเหมืองมิธริล',
    hint: 'LV 4–7 • แร่เหล็ก Iron + 💎 Mythril Ore (⛓️ TRADABLE!)',
    color: '#38bdf8',
    mapColor: '#5c6b7a',
    spawn: { x: 38, z: -28 },
    tier: 'Tier 3 (LV 4-7)',
    desc: 'เหมืองแร่เหนือ-ตะวันออก ขุด Iron ตีบวก และแย่งขุดแร่หายาก Mythril Ore ที่เอาไปขายแลก KUB ได้ทันที!',
  },
  {
    id: 4,
    name: 'Ashen Caldera',
    th: 'ปล่องภูเขาไฟบอสมังกร',
    hint: 'LV 32–42 • ใช้ 🔑 Boss Seal เรียก 3-Phase Elder Wyvern ชิง Dragonheart Core',
    color: '#fb7185',
    mapColor: '#4a3235',
    spawn: { x: -12, z: -40 },
    tier: 'Tier 4 (World Boss)',
    desc: 'ข้ามสะพานหินสู่แท่นบูชามังกร อัญเชิญ Elder Wyvern (3 เฟส) ชิง Dragonheart Core และการ์ดวิญญาณ Mythic',
  },
  {
    id: 5,
    name: 'The Obsidian Frontier',
    th: 'ชายแดนออบซิเดียน (Extraction)',
    hint: 'LV 42+ • Extraction Zone! แร่ Astral Ore & Void Wraith (ตายแล้วดรอปแร่ที่ยังไม่ Extract)',
    color: '#c084fc',
    mapColor: '#2e1a47',
    spawn: { x: -50, z: -46 },
    tier: 'Tier 5 (Extraction)',
    desc: 'เขตอันตรายสูงสุดทางตะวันตกเฉียงเหนือ ขุด Astral Ore และล่า Void Wraith แล้วกด Extract ที่แท่นเพื่อเก็บเข้าคลังอย่างปลอดภัย (ของสวมใส่/NFT ไม่หาย)',
  },
]

export const SHRINES_OF_POWER: Array<{
  id: string
  x: number
  z: number
  kind: 'frenzy' | 'fortune' | 'aegis'
  label: string
}> = [
  { id: 'shrine_frenzy', x: 26, z: 24, kind: 'frenzy', label: 'Shrine of Frenzy (+22% ATK, +20% ASPD)' },
  { id: 'shrine_fortune', x: -24, z: 6, kind: 'fortune', label: 'Shrine of Fortune (+35% Magic Find)' },
  { id: 'shrine_aegis', x: 24, z: -28, kind: 'aegis', label: 'Shrine of Aegis (+30% DEF)' },
]

export const EXTRACTION_SHRINES: Array<{ id: string; x: number; z: number; label: string }> = [
  { id: 'extract_nw', x: -48, z: -34, label: 'Obsidian Extraction Shrine' },
  { id: 'extract_w', x: -58, z: -52, label: 'Abyssal Extraction Shrine' },
]

export const ROADS: RoadRect[] = [
  // East Gate → North goblin camp
  { x: 31, z: 40, w: 30, h: 4.4, rot: 0 },
  // Camp spine: North camp → South camp
  { x: 46, z: 29, w: 4.2, h: 24, rot: 0 },
  // West Gate → ruins turn
  { x: -28, z: 40, w: 26, h: 4.4, rot: 0 },
  // Descend into ruins plaza (north approach)
  { x: -42, z: 29, w: 4.4, h: 20, rot: 0 },
  // East processional into ruins circle
  { x: -31, z: 18, w: 16, h: 4.2, rot: 0 },
  // Town south gate → central crossroads
  { x: 0, z: 10, w: 5.0, h: 28, rot: 0 },
  // Crossroads → mines bridge
  { x: 15, z: -5, w: 30, h: 4.4, rot: 0.05 },
  // Bridge → quarry approach
  { x: 28, z: -20, w: 4.4, h: 28, rot: 0 },
  // Into shaft yard
  { x: 38, z: -36, w: 18, h: 4.2, rot: 0 },
  // Crossroads → boss bridge
  { x: -8, z: -16, w: 4.8, h: 24, rot: 0.25 },
]

export const BRIDGES: BridgeSpec[] = [
  { x: -8, z: -16, rot: 0.25, style: 'stone' },
  { x: 28, z: -16, rot: 0, style: 'wood' },
]

/** Soft dirt clearings for ground paint + forest exclusion (cx, cz, radius). */
export const CLEARINGS: Array<[number, number, number]> = [
  // Sunhaven — soft dirt verge around cobble (roads themselves are cobble patches)
  [0, 40, 3.2],
  [0, 26, 2.8],
  // Emerald Meadow
  [46, 40, 11],
  [46, 18, 10],
  [40, 30, 5],
  [34, 40, 4],
  // Whispering Ruins — organic dirt plaza (no stone slab)
  [-42, 18, 16],
  [-42, 29, 5],
  [-31, 18, 5.5],
  [-36, 18, 4],
  // Ironcrag Mines — yard + approach (no quarry rectangle)
  [48, -36, 12],
  [42, -28, 8],
  [34, -34, 6],
  [28, -20, 4.5],
  // Wyvern Sanctum — ash dirt, not a hard disc
  [-14, -45, 17],
  [-10, -32, 5],
  [-8, -22, 4],
]

export const FRONTIER_ENEMY_SPAWNS: FrontierEnemySpawn[] = [
  // Emerald Meadow — North camp ring + Regional Mini-Boss
  { type: 'chieftain', x: 46.2, z: 42.4, homeX: 46, homeZ: 40 },
  { type: 'warlord', x: 52.0, z: 26.0, homeX: 52, homeZ: 26 },
  { type: 'goblin', x: 43.2, z: 41.6, homeX: 46, homeZ: 40 },
  { type: 'goblin', x: 48.8, z: 41.2, homeX: 46, homeZ: 40 },
  { type: 'goblin', x: 45.0, z: 37.4, homeX: 46, homeZ: 40 },
  // Emerald Meadow — South camp ring
  { type: 'goblin', x: 43.4, z: 19.6, homeX: 46, homeZ: 18 },
  { type: 'goblin', x: 48.6, z: 19.2, homeX: 46, homeZ: 18 },
  { type: 'goblin', x: 46.0, z: 15.2, homeX: 46, homeZ: 18 },
  // Whispering Ruins — gate guards + circle sentries
  { type: 'moss_golem', x: -34.5, z: 20.5, homeX: -36, homeZ: 18 },
  { type: 'moss_golem', x: -34.5, z: 15.5, homeX: -36, homeZ: 18 },
  { type: 'moss_golem', x: -48.5, z: 27.0, homeX: -42, homeZ: 18 },
  { type: 'moss_golem', x: -52.0, z: 12.5, homeX: -42, homeZ: 18 },
  // Ironcrag Mines — shaft yard + Obsidian Colossus Mini-Boss
  { type: 'stone_golem', x: 45.5, z: -42.0, homeX: 48, homeZ: -40 },
  { type: 'stone_golem', x: 52.0, z: -38.5, homeX: 48, homeZ: -40 },
  { type: 'stone_golem', x: 42.0, z: -30.0, homeX: 40, homeZ: -28 },
  { type: 'colossus', x: 54.0, z: -48.0, homeX: 54, homeZ: -48 },
  // Zone 5: The Obsidian Frontier (Extraction Zone)
  { type: 'void_wraith', x: -48.0, z: -46.0, homeX: -48, homeZ: -46 },
  { type: 'void_wraith', x: -56.0, z: -38.0, homeX: -56, homeZ: -38 },
  { type: 'void_wraith', x: -42.0, z: -56.0, homeX: -42, homeZ: -56 },
]

export function getZoneAt(x: number, z: number): ZoneDefinition {
  if (x >= -19 && x <= 19 && z >= 22 && z <= 58) return ZONES[0]
  if (z <= -22 && x <= -34) return ZONES[5]
  if (z <= -22 && x <= 14) return ZONES[4]
  if (x > 14 && z < 4) return ZONES[3]
  if (x < -16 && z > -22) return ZONES[2]
  return ZONES[1]
}
