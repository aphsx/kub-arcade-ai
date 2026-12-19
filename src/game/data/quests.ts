import type { QuestDefinition, SagaQuestDef } from '@/game/types'

/**
 * Legacy 6-step quest list kept for backward-compatibility with old save fields.
 * Live gameplay runs on the Frontier Saga, Mastery, Relic Archive & Endless Hunt Contract system below.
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
    rewards: { gold: 350, xp: 520, statPts: 2, mats: { stabilizer: 1, alloyIron: 2 } },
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
    rewards: { gold: 800, xp: 3400, mats: { riftKey: 2, reforgeShards: 3, alloyRunesteel: 1 } },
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
    rewards: { gold: 1200, xp: 8500, statPts: 2, mats: { blessedStabilizer: 2 } },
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
    rewards: { gold: 1800, xp: 18000, statPts: 2, mats: { corruptionOrb: 1, arcaneDust: 10 } },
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
    rewards: { gold: 2800, xp: 36000, statPts: 2, mats: { dragonwardScroll: 1 } },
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
    rewards: { gold: 4500, xp: 68000, statPts: 3, mats: { dragonwardScroll: 2, corruptionOrb: 1 } },
  },
  {
    id: 'main_act8_obsidian',
    layer: 'main',
    actNumber: 8,
    title: 'Act VIII: จ้าวแห่งพรมแดนออบซิเดียน',
    summary: 'บุกเขตเสี่ยงภัย Zone 8 สกัด Astral Ore ผ่าน Extraction Shrine และโค่น Abyssal Stalker',
    zoneId: 8,
    recLevel: 42,
    prerequisiteId: 'main_act7_wyvern',
    objectives: [
      { id: 'ext8', label: 'Extract แร่ Astral Ore ที่ Shrine โซน 8', kind: 'extract_astral', zoneId: 8, target: 3 },
      { id: 'boss8', label: 'ปราบ Abyssal Stalker', kind: 'kill_enemy', targetKey: 'abyssal_stalker', zoneId: 8, target: 1 },
    ],
    rewards: { gold: 7500, xp: 100000, statPts: 3, mats: { riftKey: 3, corruptionOrb: 2 } },
  },
]

/** Layer 1B: 6 One-Time Mastery Quests teaching core natural item systems (NO artificial item-burn chores) */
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
    rewards: { xp: 280, mats: { arcaneDust: 10, reforgeShards: 2, stabilizer: 1 } },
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
    rewards: { xp: 850, mats: { stabilizer: 2, blessedStabilizer: 1, riftKey: 1 } },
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
    rewards: { xp: 1300, mats: { cardExtractor: 1, riftKey: 1, arcaneDust: 12 } },
  },
  {
    id: 'side_relic_archive',
    layer: 'mastery',
    title: 'ผู้พิทักษ์คลังโบราณ (Relic Archive)',
    summary: 'ผนึกอาวุธ เกราะ หรือการ์ดวิญญาณที่ปลดล็อกแล้วเข้าคลังสะสม [J] เพื่อปลดโบนัสถาวรทั้งไอดี',
    zoneId: 0,
    recLevel: 12,
    objectives: [
      { id: 'arc1', label: 'ผนึกไอเทมเข้า Relic Archive', kind: 'seal_archive', target: 1 },
    ],
    rewards: { xp: 1800, mats: { reforgeShards: 4, arcaneDust: 15, stabilizer: 1 } },
  },
  {
    id: 'side_affix_essence',
    layer: 'mastery',
    title: 'สกัดแก่นพลังออฟทอง (Affix Essence)',
    summary: 'สกัด T3 Gold Affix ออกจากอุปกรณ์ที่ไม่ใช้ แล้วนำไปถ่ายทอดใส่ของชิ้นหลักที่โรงตีเหล็ก',
    zoneId: 0,
    recLevel: 18,
    objectives: [
      { id: 'ess1', label: 'สกัดหรือถ่ายทอด Affix Essence 1 ครั้ง', kind: 'extract_essence', target: 1 },
    ],
    rewards: { xp: 3200, mats: { reforgeShards: 5, arcaneDust: 20, corruptionOrb: 1 } },
  },
  {
    id: 'side_awaken_synth',
    layer: 'mastery',
    title: 'ปลุกพลังซ้ำและสังเคราะห์การ์ด',
    summary: 'ปลุกพลังอุปกรณ์ด้วยของซ้ำ (Awaken ★1–★3) ที่โรงตีเหล็ก Sunhaven',
    zoneId: 0,
    recLevel: 24,
    objectives: [
      { id: 'awk1', label: 'Awaken อุปกรณ์ 1 ครั้ง', kind: 'awaken_gear', target: 1 },
    ],
    rewards: { xp: 5500, mats: { corruptionOrb: 1, dragonwardShard: 2, blessedStabilizer: 2 } },
  },
]

export interface DiscoverySpotDef {
  questId: string
  locationKey: string
  zoneId: number
  x: number
  z: number
  radius: number
  title: string
}

export const DISCOVERY_SPOTS: DiscoverySpotDef[] = [
  {
    questId: 'disc_z2_shipwreck',
    locationKey: 'z2_shipwreck',
    zoneId: 2,
    x: -10,
    z: 348,
    radius: 20,
    title: "ท่าเรือลับ Smuggler's Cove",
  },
  {
    questId: 'disc_z3_ruins',
    locationKey: 'z3_ruins',
    zoneId: 3,
    x: -175,
    z: 100,
    radius: 22,
    title: 'วิหารจมน้ำ Whispering Ruins',
  },
  {
    questId: 'disc_z4_pyramid',
    locationKey: 'z4_pyramid',
    zoneId: 4,
    x: 320,
    z: 178,
    radius: 22,
    title: 'มหาพีระมิดผาแดง',
  },
  {
    questId: 'disc_z6_watchtower',
    locationKey: 'z6_watchtower',
    zoneId: 6,
    x: 316,
    z: -302,
    radius: 22,
    title: 'ป้อมปราการน้ำแข็ง Frostpeak',
  },
]

/** Layer 1C: 4 Hidden Discovery Hunts (auto-unlocked when exploring landmark spots) */
export const DISCOVERY_QUESTS: SagaQuestDef[] = [
  {
    id: 'disc_z2_shipwreck',
    layer: 'discovery',
    title: 'ลับแลอ่าวโจรสลัด (Z2 Discovery)',
    summary: 'ค้นพบท่าเรือลับ Smuggler Cove และกำจัดโจรสลัดรอบชายฝั่ง',
    zoneId: 2,
    recLevel: 8,
    objectives: [
      { id: 'loc2', label: 'ค้นพบท่าเรือลับ Smuggler Cove', kind: 'discover_location', targetKey: 'z2_shipwreck', zoneId: 2, target: 1 },
      { id: 'k2', label: 'กำจัดศัตรูใน Sunlit Coast', kind: 'kill_zone_mobs', zoneId: 2, target: 6 },
    ],
    rewards: { xp: 950, gold: 320, mats: { coral: 3, stabilizer: 1 } },
  },
  {
    id: 'disc_z3_ruins',
    layer: 'discovery',
    title: 'ปริศนาวิหารจมน้ำ (Z3 Discovery)',
    summary: 'สำรวจเกาะวิหารจมน้ำ Whispering Ruins และเก็บเกี่ยวมณีรูน',
    zoneId: 3,
    recLevel: 12,
    objectives: [
      { id: 'loc3', label: 'สำรวจวิหารจมน้ำ Whispering Ruins', kind: 'discover_location', targetKey: 'z3_ruins', zoneId: 3, target: 1 },
      { id: 'k3', label: 'กำจัดศัตรูใน Whispering Jungle', kind: 'kill_zone_mobs', zoneId: 3, target: 8 },
    ],
    rewards: { xp: 1850, gold: 480, mats: { rune: 4, riftKey: 1 } },
  },
  {
    id: 'disc_z4_pyramid',
    layer: 'discovery',
    title: 'สมบัติมหาพีระมิดผาแดง (Z4 Discovery)',
    summary: 'ก้าวสู่ฐานพีระมิดแห่งทะเลทราย Sunscarred Badlands และปราบผู้เฝ้าสุสาน',
    zoneId: 4,
    recLevel: 20,
    objectives: [
      { id: 'loc4', label: 'ค้นพบมหาพีระมิดผาแดง', kind: 'discover_location', targetKey: 'z4_pyramid', zoneId: 4, target: 1 },
      { id: 'k4', label: 'กำจัดศัตรูใน Sunscarred Badlands', kind: 'kill_zone_mobs', zoneId: 4, target: 10 },
    ],
    rewards: { xp: 4200, gold: 850, mats: { sunstone: 4, reforgeShards: 3 } },
  },
  {
    id: 'disc_z6_watchtower',
    layer: 'discovery',
    title: 'หอสังเกตการณ์ยอดเขาหิมะ (Z6 Discovery)',
    summary: 'ฝ่าพายุหิมะเข้าสู่ป้อมปราการน้ำแข็ง Frostpeak และสยบฝูงอสูรเหมันต์',
    zoneId: 6,
    recLevel: 35,
    objectives: [
      { id: 'loc6', label: 'ค้นพบป้อมปราการน้ำแข็ง Frostpeak', kind: 'discover_location', targetKey: 'z6_watchtower', zoneId: 6, target: 1 },
      { id: 'k6', label: 'กำจัดศัตรูใน Frostpeak Tundra', kind: 'kill_zone_mobs', zoneId: 6, target: 10 },
    ],
    rewards: { xp: 12000, gold: 1600, mats: { frostcrystal: 4, dragonwardShard: 2 } },
  },
]

export const ALL_SAGA_QUESTS: SagaQuestDef[] = [
  ...MAIN_SAGA_QUESTS,
  ...MASTERY_QUESTS,
  ...DISCOVERY_QUESTS,
]
