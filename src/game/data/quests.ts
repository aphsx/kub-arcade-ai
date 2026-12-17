import type { MaterialKey, QuestDefinition, SagaQuestDef } from '@/game/types'

/**
 * Legacy 6-step quest list kept for backward-compatibility with old save fields.
 * Live gameplay runs on the 3-Layer Frontier Saga, Mastery, Requisition & Hunt Contract system below.
 */
export const QUEST_CHAIN: QuestDefinition[] = [
  {
    id: 'q1',
    title: 'ล่า Goblin 3 ตัวในป่าตะวันออก',
    target: 3,
    key: 'goblinKills',
    rewardGold: 90,
    rewardXp: 80,
    rewardKub: 0,
    rewardSeal: 0,
    zoneId: 1,
    hint: 'เดินออกประตูตะวันออก แล้วยิง Goblin',
  },
]

/** Layer 1A: 8 Sequential Main Frontier Saga Acts (Zone 1 -> Zone 8) */
export const MAIN_SAGA_QUESTS: SagaQuestDef[] = [
  {
    id: 'main_act1_warlord',
    layer: 'main',
    actNumber: 1,
    title: 'Act I: ขับไล่ขุนพลก็อบลิน',
    summary: 'บุกป่า Emerald Deepwood เปิด Waystone และโค่น Goblin Warlord ที่ป้อมไม้ตะวันออก',
    zoneId: 1,
    recLevel: 1,
    objectives: [
      { id: 'ws1', label: 'ค้นพบ Waystone โซน 1', kind: 'discover_waystone', zoneId: 1, target: 1 },
      { id: 'kill1', label: 'กำจัดมอนสเตอร์ใน Emerald Deepwood', kind: 'kill_zone_mobs', zoneId: 1, target: 5 },
      { id: 'boss1', label: 'ปราบ Goblin Warlord', kind: 'kill_enemy', targetKey: 'warlord', zoneId: 1, target: 1 },
    ],
    rewards: { gold: 350, xp: 450, statPts: 2, mats: { stabilizer: 1 } },
  },
  {
    id: 'main_act2_dreadtide',
    layer: 'main',
    actNumber: 2,
    title: 'Act II: กวาดล้างอ่าวโจรสลัด',
    summary: 'มุ่งหน้าลงใต้สู่ Sunlit Coast ค้นหาท่าเรือ Smuggler Cove และปราบ Captain Dreadtide',
    zoneId: 2,
    recLevel: 8,
    prerequisiteId: 'main_act1_warlord',
    objectives: [
      { id: 'ws2', label: 'ค้นพบ Waystone โซน 2', kind: 'discover_waystone', zoneId: 2, target: 1 },
      { id: 'kill2', label: 'กำจัดศัตรูใน Sunlit Coast', kind: 'kill_zone_mobs', zoneId: 2, target: 8 },
      { id: 'boss2', label: 'ปราบ Captain Dreadtide', kind: 'kill_enemy', targetKey: 'captain_dreadtide', zoneId: 2, target: 1 },
    ],
    rewards: { gold: 550, xp: 1200, statPts: 2, rareGearRoll: true },
  },
  {
    id: 'main_act3_temple',
    layer: 'main',
    actNumber: 3,
    title: 'Act III: วิหารจมน้ำและรอยแยกมิติ',
    summary: 'สำรวจ Whispering Jungle Ruins ขุด Runestone และพิชิต Abyssal Rift Tier 1',
    zoneId: 3,
    recLevel: 12,
    prerequisiteId: 'main_act2_dreadtide',
    objectives: [
      { id: 'ws3', label: 'ค้นพบ Waystone โซน 3', kind: 'discover_waystone', zoneId: 3, target: 1 },
      { id: 'rune3', label: 'เก็บ Runestone', kind: 'harvest_mat', targetKey: 'rune', zoneId: 3, target: 4 },
      { id: 'rift1', label: 'เคลียร์ Abyssal Rift Tier 1+', kind: 'clear_rift', zoneId: 0, target: 1 },
    ],
    rewards: { gold: 800, xp: 2500, mats: { riftKey: 2, reforgeShards: 3 } },
  },
  {
    id: 'main_act4_badlands',
    layer: 'main',
    actNumber: 4,
    title: 'Act IV: คำสาปพีระมิดผาแดง',
    summary: 'ข้ามทะเลทราย Sunscarred Badlands และโค่น Pharaoh Colossus หน้าพีระมิดโบราณ',
    zoneId: 4,
    recLevel: 20,
    prerequisiteId: 'main_act3_temple',
    objectives: [
      { id: 'ws4', label: 'ค้นพบ Waystone โซน 4', kind: 'discover_waystone', zoneId: 4, target: 1 },
      { id: 'kill4', label: 'กำจัดศัตรูใน Sunscarred Badlands', kind: 'kill_zone_mobs', zoneId: 4, target: 8 },
      { id: 'boss4', label: "ปราบ Pharaoh's Colossus", kind: 'kill_enemy', targetKey: 'pharaoh_colossus', zoneId: 4, target: 1 },
    ],
    rewards: { gold: 1200, xp: 5500, statPts: 2, mats: { blessedStabilizer: 2 } },
  },
  {
    id: 'main_act5_ironcrag',
    layer: 'main',
    actNumber: 5,
    title: 'Act V: ยักษ์ศิลาแห่งเหมืองมิธริล',
    summary: 'ขึ้นที่ราบสูง Ironcrag Highlands ขุดแร่ Mythril และปราบ Obsidian Colossus',
    zoneId: 5,
    recLevel: 25,
    prerequisiteId: 'main_act4_badlands',
    objectives: [
      { id: 'ws5', label: 'ค้นพบ Waystone โซน 5', kind: 'discover_waystone', zoneId: 5, target: 1 },
      { id: 'myth5', label: 'ขุดแร่ Mythril', kind: 'harvest_mat', targetKey: 'mythril', zoneId: 5, target: 5 },
      { id: 'boss5', label: 'ปราบ Obsidian Colossus', kind: 'kill_enemy', targetKey: 'colossus', zoneId: 5, target: 1 },
    ],
    rewards: { gold: 1800, xp: 11000, statPts: 2, mats: { corruptionOrb: 1, arcaneDust: 10 } },
  },
  {
    id: 'main_act6_frostpeak',
    layer: 'main',
    actNumber: 6,
    title: 'Act VI: ราชันย์เหมันต์แห่งยอดเขาหิมะ',
    summary: 'ฝ่าพายุหิมะใน Frostpeak Tundra และโค่น Frostpeak Sovereign ที่ป้อมธารน้ำแข็ง',
    zoneId: 6,
    recLevel: 35,
    prerequisiteId: 'main_act5_ironcrag',
    objectives: [
      { id: 'ws6', label: 'ค้นพบ Waystone โซน 6', kind: 'discover_waystone', zoneId: 6, target: 1 },
      { id: 'kill6', label: 'กำจัดศัตรูใน Frostpeak Tundra', kind: 'kill_zone_mobs', zoneId: 6, target: 10 },
      { id: 'boss6', label: 'ปราบ Frostpeak Sovereign', kind: 'kill_enemy', targetKey: 'frostpeak_sovereign', zoneId: 6, target: 1 },
    ],
    rewards: { gold: 2800, xp: 24000, statPts: 2, mats: { dragonwardScroll: 1 } },
  },
  {
    id: 'main_act7_wyvern',
    layer: 'main',
    actNumber: 7,
    title: 'Act VII: พิฆาตมังกรเพลิงบรรพกาล',
    summary: 'เข้าสู่ปล่องภูเขาไฟ Ashen Caldera อัญเชิญและปราบ Elder Wyvern ทั้ง 3 เฟส',
    zoneId: 7,
    recLevel: 42,
    prerequisiteId: 'main_act6_frostpeak',
    objectives: [
      { id: 'ws7', label: 'ค้นพบ Waystone โซน 7', kind: 'discover_waystone', zoneId: 7, target: 1 },
      { id: 'boss7', label: 'ปราบ Elder Wyvern', kind: 'kill_enemy', targetKey: 'wyvern', zoneId: 7, target: 1 },
    ],
    rewards: { gold: 4500, xp: 55000, statPts: 3, mats: { dragonwardScroll: 2, corruptionOrb: 1 } },
  },
  {
    id: 'main_act8_obsidian',
    layer: 'main',
    actNumber: 8,
    title: 'Act VIII: จ้าวแห่งพรมแดนออบซิเดียน',
    summary: 'บุกเขตเสี่ยงภัย Zone 8 สกัด Astral Ore ผ่าน Extraction Shrine และโค่น Abyssal Stalker',
    zoneId: 8,
    recLevel: 50,
    prerequisiteId: 'main_act7_wyvern',
    objectives: [
      { id: 'ext8', label: 'Extract แร่ Astral Ore ที่ Shrine โซน 8', kind: 'extract_astral', zoneId: 8, target: 3 },
      { id: 'boss8', label: 'ปราบ Abyssal Stalker', kind: 'kill_enemy', targetKey: 'abyssal_stalker', zoneId: 8, target: 1 },
    ],
    rewards: { gold: 7500, xp: 100000, statPts: 3, mats: { riftKey: 3, corruptionOrb: 2 } },
  },
]

/** Layer 1B: 6 One-Time Mastery / Economy-Sink Quests (reward utility mats/keys, NOT inflationary Gold) */
export const MASTERY_QUESTS: SagaQuestDef[] = [
  {
    id: 'side_first_forge',
    layer: 'mastery',
    title: 'ช่างตีเหล็กฝึกหัด',
    summary: 'หลอมอุปกรณ์หรือยาที่โรงตีเหล็ก [C] และแยกส่วนไอเทมที่ไม่ใช้เพื่อรับ Arcane Dust',
    zoneId: 0,
    recLevel: 1,
    objectives: [
      { id: 'cr1', label: 'หลอมไอเทมที่โรงตีเหล็ก', kind: 'craft_item', target: 1 },
      { id: 'sv1', label: 'แยกส่วนอุปกรณ์ (Salvage)', kind: 'salvage_item', target: 1 },
    ],
    rewards: { xp: 250, mats: { arcaneDust: 10, reforgeShards: 2, frontierScrip: 15 } },
  },
  {
    id: 'side_enhance_5',
    layer: 'mastery',
    title: 'เปลวไฟแห่งการตีบวก (+5)',
    summary: 'เสริมพลังอาวุธหรือชุดเกราะให้ถึงระดับ +5 ที่โรงตีเหล็ก Sunhaven',
    zoneId: 0,
    recLevel: 8,
    objectives: [
      { id: 'enh5', label: 'ตีบวกอุปกรณ์ถึง +5', kind: 'enhance_plus', target: 5 },
    ],
    rewards: { xp: 750, mats: { stabilizer: 2, blessedStabilizer: 1, frontierScrip: 25 } },
  },
  {
    id: 'side_soul_weaver',
    layer: 'mastery',
    title: 'ผู้ร้อยวิญญาณ (Soul Weaver)',
    summary: 'ฝัง Monster Soul Card ลงในช่อง Socket ของอุปกรณ์ที่สวมใส่',
    zoneId: 0,
    recLevel: 10,
    objectives: [
      { id: 'sock1', label: 'ใส่ Monster Soul Card ลง Socket', kind: 'socket_card', target: 1 },
    ],
    rewards: { xp: 1200, mats: { cardExtractor: 1, riftKey: 1, frontierScrip: 30 } },
  },
  {
    id: 'side_reforger',
    layer: 'mastery',
    title: 'นักหลอมชะตา (Reforger)',
    summary: 'ใช้ Arcane Dust และ Reforge Shard รีโรล Affix ของอุปกรณ์',
    zoneId: 0,
    recLevel: 14,
    objectives: [
      { id: 'ref1', label: 'รีโรล Affix อุปกรณ์ 1 ครั้ง', kind: 'reforge_item', target: 1 },
    ],
    rewards: { xp: 1800, mats: { reforgeShards: 4, arcaneDust: 15, frontierScrip: 35 } },
  },
  {
    id: 'side_card_synth',
    layer: 'mastery',
    title: 'แปรธาตุการ์ดวิญญาณ (3→1)',
    summary: 'หลอมรวม Monster Soul Card 3 ใบที่โรงตีเหล็กเพื่อสุ่มการ์ดระดับสูงกว่า',
    zoneId: 0,
    recLevel: 20,
    objectives: [
      { id: 'syn1', label: 'สังเคราะห์ Soul Card 3→1', kind: 'synthesize_card', target: 1 },
    ],
    rewards: { xp: 3500, mats: { corruptionOrb: 1, huntContract: 2, frontierScrip: 50 } },
  },
  {
    id: 'side_corruptor',
    layer: 'mastery',
    title: 'เดิมพันแห่งห้วงออบซิเดียน',
    summary: 'ใช้ Abyssal Corruption Orb กลืนกินอุปกรณ์เพื่อปลุก Abyssal Implicit หรือ Overcharge',
    zoneId: 0,
    recLevel: 25,
    objectives: [
      { id: 'cor1', label: 'ใช้ Abyssal Corruption บนอุปกรณ์ 1 ชิ้น', kind: 'corrupt_item', target: 1 },
    ],
    rewards: { xp: 6000, mats: { corruptionOrb: 1, dragonwardShard: 2, frontierScrip: 65 } },
  },
]

export const ALL_SAGA_QUESTS: SagaQuestDef[] = [...MAIN_SAGA_QUESTS, ...MASTERY_QUESTS]

/** Frontier Scrip Exchange — strictly utility catalysts/keys/contracts (ZERO raw Gold conversion) */
export const SCRIP_EXCHANGE_ITEMS: Array<{
  id: string
  label: string
  matKey: MaterialKey
  qty: number
  scripCost: number
  desc: string
}> = [
  { id: 'ex_rift', label: 'Rift Key ×1', matKey: 'riftKey', qty: 1, scripCost: 25, desc: 'เปิด Abyssal Rift Tier 1–50' },
  { id: 'ex_hunt', label: 'Hunt Contract ×1', matKey: 'huntContract', qty: 1, scripCost: 20, desc: 'เริ่มสัญญาออกล่า Elite / Mini-Boss' },
  { id: 'ex_ext', label: 'Card Extractor ×1', matKey: 'cardExtractor', qty: 1, scripCost: 30, desc: 'ถอด Soul Card ออกจากอุปกรณ์' },
  { id: 'ex_orb', label: 'Corruption Orb ×1', matKey: 'corruptionOrb', qty: 1, scripCost: 45, desc: 'เดิมพัน Abyssal Corruption' },
  { id: 'ex_ward', label: 'Dragonward Scroll ×1', matKey: 'dragonwardScroll', qty: 1, scripCost: 65, desc: 'ป้องกันของแตกเมื่อตีบวก +11..+15' },
]
