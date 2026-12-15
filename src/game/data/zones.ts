import type { BridgeSpec, RoadRect, ZoneDefinition } from '@/game/types'

export const WORLD_HALF = 70
export const BRIDGE_L = 11
export const BRIDGE_W = 4.4

export const ZONES: ZoneDefinition[] = [
  {
    id: 0,
    name: 'Sunhaven Citadel',
    th: 'ป้อมเมือง Sunhaven',
    hint: 'Safe Zone • ฮีลเลือดอัตโนมัติ • โรงตีเหล็ก & ตลาด KUB',
    color: '#fbbf24',
    mapColor: '#c29b58',
    spawn: { x: 0, z: 42 },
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
    spawn: { x: 34, z: 34 },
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
    spawn: { x: -38, z: 20 },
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
    spawn: { x: 38, z: -24 },
    tier: 'Tier 3 (LV 4-7)',
    desc: 'เหมืองแร่เหนือ-ตะวันออก ขุด Iron ตีบวก และแย่งขุดแร่หายาก Mythril Ore ที่เอาไปขายแลก KUB ได้ทันที!',
  },
  {
    id: 4,
    name: 'Wyvern Sanctum',
    th: 'ปากปล่องภูเขาไฟบอส',
    hint: 'LV 6+ • ใช้ 🔑 Boss Seal เรียก Elder Wyvern ชิง Dragonheart Core (⛓️ TRADABLE)',
    color: '#fb7185',
    mapColor: '#4a3235',
    spawn: { x: -12, z: -40 },
    tier: 'Tier 4 (World Boss)',
    desc: 'ข้ามสะพานหินสู่แท่นบูชามังกร ใช้ Boss Seal อัญเชิญ Elder Wyvern ชิงวัตถุดิบ Mythic มูลค่าสูง',
  },
]

export const ROADS: RoadRect[] = [
  { x: 28, z: 40, w: 26, h: 4.6, rot: 0 }, // East Gate -> Meadow
  { x: -28, z: 40, w: 26, h: 4.6, rot: 0 }, // West Gate -> Ruins path
  { x: -42, z: 30, w: 4.6, h: 22, rot: 0 }, // Up into Ruins
  { x: 0, z: 10, w: 5.0, h: 28, rot: 0 }, // North Gate -> Central Crossroads
  { x: 15, z: -5, w: 30, h: 4.6, rot: 0.07 }, // Crossroads -> Mines bridge
  { x: 28, z: -15, w: 4.6, h: 22, rot: 0 }, // Mines bridge -> Quarry
  { x: -8, z: -16, w: 4.8, h: 24, rot: 0.25 }, // Crossroads -> Boss Bridge
]

export const BRIDGES: BridgeSpec[] = [
  { x: -8, z: -16, rot: 0.25, style: 'stone' }, // Crossroads -> Boss road
  { x: 28, z: -16, rot: 0, style: 'wood' }, // Mines road
]

export const CLEARINGS: Array<[number, number, number]> = [
  [46, 40, 10],
  [46, 18, 9],
  [40, 32, 4],
]

export function getZoneAt(x: number, z: number): ZoneDefinition {
  if (x >= -19 && x <= 19 && z >= 22 && z <= 58) return ZONES[0]
  if (z <= -22 && x <= 14) return ZONES[4]
  if (x > 14 && z < 4) return ZONES[3]
  if (x < -16 && z > -22) return ZONES[2]
  return ZONES[1]
}
