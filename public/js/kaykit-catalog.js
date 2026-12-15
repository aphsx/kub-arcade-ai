(function () {
  'use strict';

  var uidCounter = 1;

  function makeUid(prefix) {
    uidCounter += 1;
    return (prefix || 'itm') + '_' + Date.now().toString(36) + '_' + uidCounter.toString(36);
  }

  function defItem(spec) {
    return {
      templateId: spec.templateId,
      name: spec.name,
      slot: spec.slot !== undefined ? spec.slot : null,
      category: spec.category || 'goods',
      rarity: spec.rarity || 'common',
      w: spec.w || 1,
      h: spec.h || 1,
      icon: spec.icon || '📦',
      desc: spec.desc || '',
      tradable: spec.tradable !== undefined ? spec.tradable : true,
      suggestPrice: spec.suggestPrice || 10,
      visualColor: spec.visualColor !== undefined ? spec.visualColor : 0x94a3b8,
      emissiveColor: spec.emissiveColor !== undefined ? spec.emissiveColor : 0x000000,
      baseAtk: spec.baseAtk || 0,
      baseDef: spec.baseDef || 0,
      baseHp: spec.baseHp || 0,
      baseCrit: spec.baseCrit || 0,
      baseSpd: spec.baseSpd || 0,
      multishot: spec.multishot || 0,
      weaponModel: spec.weaponModel || null,
      weaponScale: spec.weaponScale || 1.0,
      offhandModel: spec.offhandModel || null,
      stackable: !!spec.stackable,
      maxStack: spec.stackable ? (spec.maxStack || 20) : 1,
      healAmount: spec.healAmount || 0,
      matKey: spec.matKey || null
    };
  }

  // =========================================================================
  // 1. EQUIPMENT SLOTS
  // =========================================================================
  var EQUIPMENT_SLOTS = [
    { id: 'head', label: 'Head', th: 'หมวก/เกราะหัว', icon: '👑' },
    { id: 'cloak', label: 'Cloak', th: 'ผ้าคลุม', icon: '🧣' },
    { id: 'weapon', label: 'Main Hand', th: 'อาวุธหลัก', icon: '⚔️' },
    { id: 'body', label: 'Armor', th: 'ชุดเกราะ', icon: '🛡️' },
    { id: 'offhand', label: 'Off Hand', th: 'มือรอง', icon: '🔰' },
    { id: 'accessory', label: 'Relic', th: 'เครื่องประดับ', icon: '💍' }
  ];

  // =========================================================================
  // 2. ITEM TEMPLATES (~51 curated items across all slots & categories)
  // =========================================================================
  var ITEM_LIST = [
    // --- WEAPONS: BOWS (w: 2, h: 3) ---
    defItem({
      templateId: 'wpn_rusty_bow',
      name: 'Rusty Shortbow',
      slot: 'weapon',
      category: 'weapon',
      rarity: 'common',
      w: 2,
      h: 3,
      icon: '🏹',
      desc: 'คันธนูไม้เก่าสำหรับนักผจญภัยมือใหม่ ยิงไวและเชื่อถือได้',
      suggestPrice: 25,
      visualColor: 0x9c7a54,
      baseAtk: 14,
      baseCrit: 5,
      baseSpd: 4,
      weaponModel: 'bow'
    }),
    defItem({
      templateId: 'wpn_elven_bow',
      name: 'Elven Recurve Bow',
      slot: 'weapon',
      category: 'weapon',
      rarity: 'uncommon',
      w: 2,
      h: 3,
      icon: '🏹',
      desc: 'ธนูไม้เอลฟ์น้ำหนักเบา เพิ่มความแม่นยำและอัตราคริติคอล',
      suggestPrice: 85,
      visualColor: 0x34d399,
      emissiveColor: 0x065f46,
      baseAtk: 26,
      baseCrit: 12,
      baseSpd: 8,
      weaponModel: 'bow'
    }),
    defItem({
      templateId: 'wpn_mythril_bow',
      name: 'Mythril Longbow',
      slot: 'weapon',
      category: 'weapon',
      rarity: 'epic',
      w: 2,
      h: 3,
      icon: '🏹',
      desc: 'คันธนูมิธริลสะท้อนแสงจันทร์ เจาะเกราะศัตรูจากระยะไกล',
      suggestPrice: 320,
      visualColor: 0x38bdf8,
      emissiveColor: 0x0284c7,
      baseAtk: 48,
      baseCrit: 20,
      baseSpd: 12,
      weaponModel: 'bow'
    }),
    defItem({
      templateId: 'wpn_dragon_bow',
      name: 'Dragonbone Sovereign Bow',
      slot: 'weapon',
      category: 'weapon',
      rarity: 'mythic',
      w: 2,
      h: 3,
      icon: '🐉',
      desc: 'มหาธนูกระดูกมังกร ยิงลูกธนูเพลิงพร้อมกันหลายดอก (Multishot +2)',
      suggestPrice: 950,
      visualColor: 0xf97316,
      emissiveColor: 0xea580c,
      baseAtk: 78,
      baseCrit: 28,
      baseSpd: 16,
      multishot: 2,
      weaponModel: 'bow'
    }),

    // --- WEAPONS: BLADES (w: 1, h: 3) ---
    defItem({
      templateId: 'wpn_iron_blade',
      name: 'Iron Broadsword',
      slot: 'weapon',
      category: 'weapon',
      rarity: 'common',
      w: 1,
      h: 3,
      icon: '⚔️',
      desc: 'ดาบเหล็กกล้ามาตรฐานของกองอัศวิน สมดุลทั้งรุกและรับ',
      suggestPrice: 30,
      visualColor: 0x94a3b8,
      baseAtk: 16,
      baseDef: 3,
      weaponModel: 'blade'
    }),
    defItem({
      templateId: 'wpn_knight_sword',
      name: 'Royal Knight Sword',
      slot: 'weapon',
      category: 'weapon',
      rarity: 'uncommon',
      w: 1,
      h: 3,
      icon: '⚔️',
      desc: 'ดาบอัศวินราชองครักษ์ คมกริบและเสริมเกราะป้องกันเล็กน้อย',
      suggestPrice: 95,
      visualColor: 0x60a5fa,
      emissiveColor: 0x1d4ed8,
      baseAtk: 28,
      baseDef: 6,
      baseCrit: 6,
      weaponModel: 'blade'
    }),
    defItem({
      templateId: 'wpn_runeblade',
      name: 'Verdant Runeblade',
      slot: 'weapon',
      category: 'weapon',
      rarity: 'rare',
      w: 1,
      h: 3,
      icon: '🗡️',
      desc: 'ดาบสลักอักษรรูนเรืองแสง ปลดปล่อยคลื่นพลังทุกครั้งที่ฟัน',
      suggestPrice: 210,
      visualColor: 0x22d3ee,
      emissiveColor: 0x0891b2,
      baseAtk: 42,
      baseDef: 8,
      baseCrit: 14,
      baseSpd: 6,
      weaponModel: 'blade'
    }),
    defItem({
      templateId: 'wpn_sunforged_blade',
      name: 'Sunforged Excalibur',
      slot: 'weapon',
      category: 'weapon',
      rarity: 'mythic',
      w: 1,
      h: 3,
      icon: '☀️',
      desc: 'ดาบสุริยันในตำนาน ปลดปล่อยคลื่นดาบแสงอาทิตย์ซ้อนกัน (Multishot +2)',
      suggestPrice: 980,
      visualColor: 0xfacc15,
      emissiveColor: 0xd97706,
      baseAtk: 82,
      baseDef: 14,
      baseCrit: 24,
      baseSpd: 10,
      multishot: 2,
      weaponModel: 'blade'
    }),

    // --- WEAPONS: AXES (w: 2, h: 3) ---
    defItem({
      templateId: 'wpn_raider_axe',
      name: 'Raider Battleaxe',
      slot: 'weapon',
      category: 'weapon',
      rarity: 'common',
      w: 2,
      h: 3,
      icon: '🪓',
      desc: 'ขวานศึกเหล็กหยาบ น้ำหนักมากแต่สร้างความเสียหายหนักหน่วง',
      suggestPrice: 32,
      visualColor: 0x78716c,
      baseAtk: 20,
      baseHp: 15,
      weaponModel: 'axe'
    }),
    defItem({
      templateId: 'wpn_berserker_axe',
      name: 'Berserker Bloodaxe',
      slot: 'weapon',
      category: 'weapon',
      rarity: 'rare',
      w: 2,
      h: 3,
      icon: '🪓',
      desc: 'ขวานคลั่งสีเพลิงของนักรบแดนเหนือ โจมตีรุนแรงและติดคริบ่อย',
      suggestPrice: 225,
      visualColor: 0xef4444,
      emissiveColor: 0x991b1b,
      baseAtk: 48,
      baseHp: 35,
      baseCrit: 16,
      weaponModel: 'axe'
    }),
    defItem({
      templateId: 'wpn_titan_cleaver',
      name: 'Titan Earthcleaver',
      slot: 'weapon',
      category: 'weapon',
      rarity: 'epic',
      w: 2,
      h: 3,
      icon: '⚒️',
      desc: 'ขวานยักษ์ไททันที่ผ่าปฐพีได้ในครั้งเดียว เสริมพลังชีวิตมหาศาล',
      suggestPrice: 440,
      visualColor: 0xf97316,
      emissiveColor: 0xc2410c,
      baseAtk: 68,
      baseHp: 70,
      baseCrit: 20,
      weaponModel: 'axe'
    }),

    // --- WEAPONS: STAVES (w: 1, h: 3) ---
    defItem({
      templateId: 'wpn_apprentice_staff',
      name: 'Apprentice Oak Staff',
      slot: 'weapon',
      category: 'weapon',
      rarity: 'common',
      w: 1,
      h: 3,
      icon: '🪄',
      desc: 'ไม้เท้าเวทมนตร์ฝึกหัด รวบรวมมานาและยิงลูกแก้วเวทได้มั่นคง',
      suggestPrice: 28,
      visualColor: 0x8b5cf6,
      emissiveColor: 0x4c1d95,
      baseAtk: 17,
      baseCrit: 8,
      weaponModel: 'staff'
    }),
    defItem({
      templateId: 'wpn_arcane_staff',
      name: 'Arcane Crystal Staff',
      slot: 'weapon',
      category: 'weapon',
      rarity: 'rare',
      w: 1,
      h: 3,
      icon: '🔮',
      desc: 'คทาคริสตัลอาร์เคน ขยายพลังเวทมนตร์และความเร็วร่ายอย่างมาก',
      suggestPrice: 215,
      visualColor: 0xa855f7,
      emissiveColor: 0x7e22ce,
      baseAtk: 44,
      baseCrit: 18,
      baseSpd: 10,
      weaponModel: 'staff'
    }),
    defItem({
      templateId: 'wpn_astral_staff',
      name: 'Astral Starweaver Staff',
      slot: 'weapon',
      category: 'weapon',
      rarity: 'epic',
      w: 1,
      h: 3,
      icon: '✨',
      desc: 'คทาดาราจักร ร่ายลูกแก้วดาวตกพร้อมกันหลายดวง (Multishot +2)',
      suggestPrice: 520,
      visualColor: 0xc084fc,
      emissiveColor: 0x9333ea,
      baseAtk: 62,
      baseCrit: 24,
      baseSpd: 14,
      multishot: 2,
      weaponModel: 'staff'
    }),

    // --- WEAPONS: DAGGERS (w: 1, h: 2, weaponScale: 0.65) ---
    defItem({
      templateId: 'wpn_rogue_dagger',
      name: 'Rogue Iron Dagger',
      slot: 'weapon',
      category: 'weapon',
      rarity: 'common',
      w: 1,
      h: 2,
      icon: '🗡️',
      desc: 'มีดสั้นโจรสลัด กะทัดรัด พกพาง่าย โจมตีไวมาก',
      suggestPrice: 24,
      visualColor: 0x64748b,
      baseAtk: 14,
      baseCrit: 12,
      baseSpd: 12,
      weaponModel: 'blade',
      weaponScale: 0.65
    }),
    defItem({
      templateId: 'wpn_shadow_fang',
      name: 'Shadow Fang Kris',
      slot: 'weapon',
      category: 'weapon',
      rarity: 'rare',
      w: 1,
      h: 2,
      icon: '🩸',
      desc: 'เขี้ยวเงาสีม่วงดำ ปลิดชีพเป้าหมายด้วยคริติคอลอันเฉียบคม',
      suggestPrice: 205,
      visualColor: 0xec4899,
      emissiveColor: 0x9d174d,
      baseAtk: 38,
      baseCrit: 26,
      baseSpd: 18,
      weaponModel: 'blade',
      weaponScale: 0.65
    }),

    // --- OFF-HAND: SHIELDS (w: 2, h: 2) ---
    defItem({
      templateId: 'off_oak_shield',
      name: 'Oak Buckler',
      slot: 'offhand',
      category: 'offhand',
      rarity: 'common',
      w: 2,
      h: 2,
      icon: '🛡️',
      desc: 'โล่ไม้โอ๊คเสริมขอบเหล็ก กันการโจมตีพื้นฐานได้ดี',
      suggestPrice: 25,
      visualColor: 0x92400e,
      baseDef: 10,
      baseHp: 25,
      offhandModel: 'shield'
    }),
    defItem({
      templateId: 'off_iron_kite',
      name: 'Iron Kite Shield',
      slot: 'offhand',
      category: 'offhand',
      rarity: 'uncommon',
      w: 2,
      h: 2,
      icon: '🛡️',
      desc: 'โล่ทรงว่าวของอัศวิน แข็งแกร่งและทนแรงปะทะสูง',
      suggestPrice: 90,
      visualColor: 0x60a5fa,
      emissiveColor: 0x1e3a8a,
      baseDef: 20,
      baseHp: 55,
      offhandModel: 'shield'
    }),
    defItem({
      templateId: 'off_aegis_shield',
      name: 'Aegis of the Bastion',
      slot: 'offhand',
      category: 'offhand',
      rarity: 'epic',
      w: 2,
      h: 2,
      icon: '🔰',
      desc: 'โล่ศักดิ์สิทธิ์สีทองอมฟ้า สะท้อนพลังปกป้องผู้สวมใส่',
      suggestPrice: 380,
      visualColor: 0x38bdf8,
      emissiveColor: 0x0284c7,
      baseDef: 42,
      baseHp: 120,
      offhandModel: 'shield'
    }),

    // --- OFF-HAND: QUIVERS (w: 1, h: 2) ---
    defItem({
      templateId: 'off_hunter_quiver',
      name: 'Hunter Leather Quiver',
      slot: 'offhand',
      category: 'offhand',
      rarity: 'common',
      w: 1,
      h: 2,
      icon: '🎯',
      desc: 'ซองธนูหนังฟอก ช่วยดึงลูกธนูได้เร็วขึ้นและเพิ่มความแม่นยำ',
      suggestPrice: 24,
      visualColor: 0x854d0e,
      baseAtk: 5,
      baseCrit: 6,
      baseSpd: 6,
      offhandModel: 'quiver'
    }),
    defItem({
      templateId: 'off_wind_quiver',
      name: 'Galewind Quiver',
      slot: 'offhand',
      category: 'offhand',
      rarity: 'rare',
      w: 1,
      h: 2,
      icon: '🍃',
      desc: 'ซองธนูสายลม เสริมความเร็วการยิงและอัตราคริติคอลอย่างชัดเจน',
      suggestPrice: 195,
      visualColor: 0x22c55e,
      emissiveColor: 0x15803d,
      baseAtk: 16,
      baseCrit: 14,
      baseSpd: 14,
      offhandModel: 'quiver'
    }),

    // --- OFF-HAND: TOMES (w: 2, h: 2) ---
    defItem({
      templateId: 'off_spell_tome',
      name: 'Novice Spell Tome',
      slot: 'offhand',
      category: 'offhand',
      rarity: 'common',
      w: 2,
      h: 2,
      icon: '📘',
      desc: 'ตำราเวทพื้นฐาน เสริมพลังโจมตีเวทและอัตราคริติคอล',
      suggestPrice: 28,
      visualColor: 0x6366f1,
      emissiveColor: 0x312e81,
      baseAtk: 8,
      baseCrit: 6,
      baseHp: 15,
      offhandModel: 'tome'
    }),
    defItem({
      templateId: 'off_star_grimoire',
      name: 'Starlight Grimoire',
      slot: 'offhand',
      category: 'offhand',
      rarity: 'epic',
      w: 2,
      h: 2,
      icon: '📖',
      desc: 'คัมภีร์ดาราต้องห้าม ลอยเคียงข้างผู้ร่ายพร้อมออร่าเวทอันทรงพลัง',
      suggestPrice: 390,
      visualColor: 0xc084fc,
      emissiveColor: 0x7e22ce,
      baseAtk: 32,
      baseCrit: 18,
      baseSpd: 10,
      baseHp: 45,
      offhandModel: 'tome'
    }),

    // --- HEADGEAR (w: 2, h: 2) ---
    defItem({
      templateId: 'head_iron_helm',
      name: 'Iron Knight Helm',
      slot: 'head',
      category: 'armor',
      rarity: 'common',
      w: 2,
      h: 2,
      icon: '🪖',
      desc: 'หมวกเกราะเหล็กอัศวิน ป้องกันศีรษะได้อย่างมั่นคง',
      suggestPrice: 25,
      visualColor: 0x94a3b8,
      baseDef: 8,
      baseHp: 25
    }),
    defItem({
      templateId: 'head_bear_pelt',
      name: 'Northern Bear Pelt',
      slot: 'head',
      category: 'armor',
      rarity: 'common',
      w: 2,
      h: 2,
      icon: '🐻',
      desc: 'หมวกหนังหมีแดนเหนือ เพิ่มความอึดและขวัญกำลังใจในการต่อสู้',
      suggestPrice: 26,
      visualColor: 0x78350f,
      baseDef: 6,
      baseHp: 40,
      baseAtk: 4
    }),
    defItem({
      templateId: 'head_mage_hat',
      name: 'Pointed Mage Hat',
      slot: 'head',
      category: 'armor',
      rarity: 'common',
      w: 2,
      h: 2,
      icon: '🎩',
      desc: 'หมวกทรงแหลมของจอมเวท ช่วยรวบรวมพลังเวทและเพิ่มคริติคอล',
      suggestPrice: 26,
      visualColor: 0x7c3aed,
      emissiveColor: 0x4c1d95,
      baseDef: 4,
      baseAtk: 6,
      baseCrit: 6
    }),
    defItem({
      templateId: 'head_ranger_hood',
      name: 'Forest Stalker Hood',
      slot: 'head',
      category: 'armor',
      rarity: 'common',
      w: 2,
      h: 2,
      icon: '🧢',
      desc: 'ฮู้ดพรานป่าสีเข้ม อำพรางตัวและเสริมความคล่องแคล่ว',
      suggestPrice: 24,
      visualColor: 0x15803d,
      baseDef: 5,
      baseCrit: 6,
      baseSpd: 6
    }),
    defItem({
      templateId: 'head_mythril_crown',
      name: 'Mythril Sovereign Crown',
      slot: 'head',
      category: 'armor',
      rarity: 'epic',
      w: 2,
      h: 2,
      icon: '👑',
      desc: 'มงกุฎมิธริลเปล่งประกาย เสริมพลังรอบด้านให้ผู้นำทัพ',
      suggestPrice: 410,
      visualColor: 0x38bdf8,
      emissiveColor: 0x0284c7,
      baseDef: 24,
      baseHp: 90,
      baseAtk: 14,
      baseCrit: 12
    }),
    defItem({
      templateId: 'head_wyvern_crest',
      name: 'Wyvern Lord Crest',
      slot: 'head',
      category: 'armor',
      rarity: 'mythic',
      w: 2,
      h: 2,
      icon: '🐲',
      desc: 'ศิราภรณ์เขามังกรเพลิง มอบพลังโจมตีและเกราะระดับตำนาน',
      suggestPrice: 880,
      visualColor: 0xf97316,
      emissiveColor: 0xdc2626,
      baseDef: 36,
      baseHp: 150,
      baseAtk: 26,
      baseCrit: 18
    }),

    // --- BODY ARMOR (w: 2, h: 3) ---
    defItem({
      templateId: 'body_steel_plate',
      name: 'Steel Plate Armor',
      slot: 'body',
      category: 'armor',
      rarity: 'common',
      w: 2,
      h: 3,
      icon: '🛡️',
      desc: 'ชุดเกราะเหล็กแผ่นแข็งแรง ลดความเสียหายจากการปะทะได้ดีเยี่ยม',
      suggestPrice: 35,
      visualColor: 0x64748b,
      baseDef: 14,
      baseHp: 50
    }),
    defItem({
      templateId: 'body_fur_harness',
      name: 'Berserker Fur Harness',
      slot: 'body',
      category: 'armor',
      rarity: 'common',
      w: 2,
      h: 3,
      icon: '🦺',
      desc: 'ชุดหนังและขนสัตว์ของนักรบเถื่อน คล่องตัวและทนทาน',
      suggestPrice: 32,
      visualColor: 0x9a3412,
      baseDef: 10,
      baseHp: 65,
      baseAtk: 5
    }),
    defItem({
      templateId: 'body_arcane_robe',
      name: 'Arcane Weaver Robe',
      slot: 'body',
      category: 'armor',
      rarity: 'common',
      w: 2,
      h: 3,
      icon: '👘',
      desc: 'เสื้อคลุมจอมเวททอด้วยเส้นใยมานา เพิ่มพลังเวทและป้องกันเล็กน้อย',
      suggestPrice: 34,
      visualColor: 0x6d28d9,
      emissiveColor: 0x3b0764,
      baseDef: 8,
      baseHp: 35,
      baseAtk: 8,
      baseCrit: 5
    }),
    defItem({
      templateId: 'body_leather_jerkin',
      name: 'Ranger Leather Jerkin',
      slot: 'body',
      category: 'armor',
      rarity: 'common',
      w: 2,
      h: 3,
      icon: '🧥',
      desc: 'เสื้อเกราะหนังฟอกของพรานป่า เบาสบายและเคลื่อนไหวคล่องตัว',
      suggestPrice: 32,
      visualColor: 0x166534,
      baseDef: 10,
      baseHp: 40,
      baseSpd: 6
    }),
    defItem({
      templateId: 'body_shadow_garb',
      name: 'Shadowstep Garb',
      slot: 'body',
      category: 'armor',
      rarity: 'common',
      w: 2,
      h: 3,
      icon: '🥷',
      desc: 'ชุดนักฆ่าสีรัตติกาล เพิ่มความเร็วเคลื่อนที่และโอกาสคริติคอล',
      suggestPrice: 34,
      visualColor: 0x312e81,
      baseDef: 8,
      baseHp: 35,
      baseCrit: 8,
      baseSpd: 10
    }),
    defItem({
      templateId: 'body_emerald_mail',
      name: 'Emerald Scale Mail',
      slot: 'body',
      category: 'armor',
      rarity: 'rare',
      w: 2,
      h: 3,
      icon: '💚',
      desc: 'เกราะเกล็ดมรกตแห่งพงไพร ผสานความทนทานและความคล่องตัว',
      suggestPrice: 240,
      visualColor: 0x10b981,
      emissiveColor: 0x047857,
      baseDef: 28,
      baseHp: 110,
      baseSpd: 8,
      baseCrit: 8
    }),
    defItem({
      templateId: 'body_mythril_plate',
      name: 'Mythril Radiant Plate',
      slot: 'body',
      category: 'armor',
      rarity: 'epic',
      w: 2,
      h: 3,
      icon: '💎',
      desc: 'เกราะมิธริลบริสุทธิ์ เบาแต่แกร่งดุจเพชร เปล่งแสงสีฟ้าอ่อน',
      suggestPrice: 480,
      visualColor: 0x38bdf8,
      emissiveColor: 0x0369a1,
      baseDef: 44,
      baseHp: 170,
      baseAtk: 12
    }),
    defItem({
      templateId: 'body_dragonscale',
      name: 'Dragonscale Sovereign Mail',
      slot: 'body',
      category: 'armor',
      rarity: 'mythic',
      w: 2,
      h: 3,
      icon: '🔥',
      desc: 'ชุดเกราะเกล็ดมังกรโบราณ ต้านทานทุกศาสตราและเสริมพลังมหาศาล',
      suggestPrice: 1050,
      visualColor: 0xdc2626,
      emissiveColor: 0xea580c,
      baseDef: 64,
      baseHp: 260,
      baseAtk: 24,
      baseCrit: 14
    }),

    // --- CLOAKS (w: 2, h: 2) ---
    defItem({
      templateId: 'cloak_traveler',
      name: 'Traveler Wool Cloak',
      slot: 'cloak',
      category: 'offhand',
      rarity: 'common',
      w: 2,
      h: 2,
      icon: '🧣',
      desc: 'ผ้าคลุมนักเดินทางกันลมฝน เพิ่มความคล่องตัวและเกราะเล็กน้อย',
      suggestPrice: 22,
      visualColor: 0x475569,
      baseDef: 5,
      baseHp: 20,
      baseSpd: 5
    }),
    defItem({
      templateId: 'cloak_crimson_royal',
      name: 'Crimson Royal Cape',
      slot: 'cloak',
      category: 'offhand',
      rarity: 'rare',
      w: 2,
      h: 2,
      icon: '🩸',
      desc: 'ผ้าคลุมกำมะหยี่สีแดงชาดแห่งราชสำนัก เพิ่มพลังโจมตีและพลังชีวิต',
      suggestPrice: 185,
      visualColor: 0xdc2626,
      emissiveColor: 0x7f1d1d,
      baseDef: 14,
      baseHp: 65,
      baseAtk: 10,
      baseSpd: 8
    }),
    defItem({
      templateId: 'cloak_astral_mantle',
      name: 'Astral Nebula Mantle',
      slot: 'cloak',
      category: 'offhand',
      rarity: 'epic',
      w: 2,
      h: 2,
      icon: '🌌',
      desc: 'ผ้าคลุมทอจากแสงดาว เปล่งประกายสีม่วงและเพิ่มความเร็วอย่างมาก',
      suggestPrice: 370,
      visualColor: 0x9333ea,
      emissiveColor: 0x6b21a8,
      baseDef: 22,
      baseHp: 90,
      baseCrit: 14,
      baseSpd: 14
    }),
    defItem({
      templateId: 'cloak_wyvern_wings',
      name: 'Wyvern Flame Wings',
      slot: 'cloak',
      category: 'offhand',
      rarity: 'mythic',
      w: 2,
      h: 2,
      icon: '🪽',
      desc: 'ปีกมังกรเพลิงสวมหลัง เพิ่มความเร็ว พลังโจมตี และออร่าผู้พิชิต',
      suggestPrice: 920,
      visualColor: 0xf97316,
      emissiveColor: 0xdc2626,
      baseDef: 32,
      baseHp: 140,
      baseAtk: 28,
      baseCrit: 16,
      baseSpd: 20
    }),

    // --- ACCESSORIES (w: 1, h: 1) ---
    defItem({
      templateId: 'acc_lucky_charm',
      name: 'Clover Lucky Charm',
      slot: 'accessory',
      category: 'accessory',
      rarity: 'uncommon',
      w: 1,
      h: 1,
      icon: '🍀',
      desc: 'เครื่องรางใบโคลเวอร์นำโชค เพิ่มอัตราคริติคอลและความเร็ว',
      suggestPrice: 75,
      visualColor: 0x22c55e,
      emissiveColor: 0x15803d,
      baseCrit: 10,
      baseSpd: 6,
      baseHp: 20
    }),
    defItem({
      templateId: 'acc_ruby_ring',
      name: 'Blood Ruby Ring',
      slot: 'accessory',
      category: 'accessory',
      rarity: 'rare',
      w: 1,
      h: 1,
      icon: '💍',
      desc: 'แหวนทับทิมสีเลือด เสริมพลังโจมตีและพลังชีวิตอย่างสมดุล',
      suggestPrice: 190,
      visualColor: 0xef4444,
      emissiveColor: 0xb91c1c,
      baseAtk: 18,
      baseHp: 55,
      baseCrit: 10
    }),
    defItem({
      templateId: 'acc_kub_signet',
      name: 'KUB Chain Signet',
      slot: 'accessory',
      category: 'accessory',
      rarity: 'epic',
      w: 1,
      h: 1,
      icon: '💠',
      desc: 'ตราประทับมรกตแห่ง KUB Chain มอบออร่าสีเขียวมรกตและค่าสถานะสูง',
      suggestPrice: 450,
      visualColor: 0x10b981,
      emissiveColor: 0x059669,
      baseAtk: 26,
      baseDef: 18,
      baseHp: 95,
      baseCrit: 16,
      baseSpd: 10
    }),
    defItem({
      templateId: 'acc_dragon_amulet',
      name: 'Dragonheart Amulet',
      slot: 'accessory',
      category: 'accessory',
      rarity: 'mythic',
      w: 1,
      h: 1,
      icon: '🧿',
      desc: 'เครื่องรางหัวใจมังกรนิรันดร์ เปล่งรัศมีทองคำและเพิ่มพลังสูงสุด',
      suggestPrice: 960,
      visualColor: 0xfacc15,
      emissiveColor: 0xea580c,
      baseAtk: 40,
      baseDef: 26,
      baseHp: 160,
      baseCrit: 22,
      baseSpd: 14
    }),

    // --- CONSUMABLES (slot: null, stackable: true) ---
    defItem({
      templateId: 'cons_hp_potion',
      name: 'Crimson HP Potion',
      slot: null,
      category: 'consumable',
      rarity: 'common',
      w: 1,
      h: 1,
      icon: '🧪',
      desc: 'น้ำยาฟื้นฟูพลังชีวิตทันที 60 HP พกติดกระเป๋าไว้ยามฉุกเฉิน',
      suggestPrice: 18,
      visualColor: 0xef4444,
      emissiveColor: 0x7f1d1d,
      stackable: true,
      maxStack: 20,
      healAmount: 60
    }),
    defItem({
      templateId: 'cons_elixir',
      name: 'Golden Sovereign Elixir',
      slot: null,
      category: 'consumable',
      rarity: 'epic',
      w: 1,
      h: 2,
      icon: '⚗️',
      desc: 'ยาวิเศษสีทอง ฟื้นฟู HP เต็มหลอดพร้อมเกราะคุ้มกันชั่วคราว',
      suggestPrice: 120,
      visualColor: 0xfacc15,
      emissiveColor: 0xd97706,
      stackable: true,
      maxStack: 10,
      healAmount: 9999
    }),

    // --- MATERIALS & TRADE GOODS (slot: null, stackable: true) ---
    defItem({
      templateId: 'mat_wood',
      name: 'Verdant Timber',
      slot: null,
      category: 'goods',
      rarity: 'common',
      w: 1,
      h: 2,
      icon: '🪵',
      desc: 'ท่อนไม้เนื้อแข็งจากป่าเขียว ใช้คราฟต์ธนู โล่ และตีบวกอุปกรณ์',
      suggestPrice: 12,
      visualColor: 0x92400e,
      stackable: true,
      maxStack: 50,
      matKey: 'wood'
    }),
    defItem({
      templateId: 'mat_iron',
      name: 'Refined Iron Ingot',
      slot: null,
      category: 'goods',
      rarity: 'common',
      w: 1,
      h: 1,
      icon: '⛓️',
      desc: 'แท่งเหล็กหลอมบริสุทธิ์ วัตถุดิบหลักสำหรับตีดาบและเกราะ',
      suggestPrice: 16,
      visualColor: 0x94a3b8,
      stackable: true,
      maxStack: 50,
      matKey: 'iron'
    }),
    defItem({
      templateId: 'mat_rune',
      name: 'Arcane Rune Shard',
      slot: null,
      category: 'goods',
      rarity: 'uncommon',
      w: 1,
      h: 1,
      icon: '🔷',
      desc: 'เศษศิลารูนเรืองแสง ใช้เสริมพลังเวทและตีบวกอุปกรณ์ระดับสูง',
      suggestPrice: 42,
      visualColor: 0x38bdf8,
      emissiveColor: 0x0284c7,
      stackable: true,
      maxStack: 50,
      matKey: 'rune'
    }),
    defItem({
      templateId: 'mat_mythril',
      name: 'Mythril Ore',
      slot: null,
      category: 'goods',
      rarity: 'epic',
      w: 1,
      h: 1,
      icon: '💎',
      desc: 'แร่มิธริลหายากจากหุบเขาคริสตัล เป็นที่ต้องการสูงในตลาดกลาง',
      suggestPrice: 145,
      visualColor: 0x67e8f9,
      emissiveColor: 0x0891b2,
      stackable: true,
      maxStack: 30,
      matKey: 'mythril'
    }),
    defItem({
      templateId: 'mat_core',
      name: 'Dragonheart Core',
      slot: null,
      category: 'goods',
      rarity: 'mythic',
      w: 2,
      h: 2,
      icon: '🌋',
      desc: 'แก่นพลังหัวใจมังกร วัตถุดิบระดับตำนานสำหรับสร้างศาสตรา Mythic',
      suggestPrice: 420,
      visualColor: 0xf97316,
      emissiveColor: 0xdc2626,
      stackable: true,
      maxStack: 10,
      matKey: 'core'
    }),
    defItem({
      templateId: 'good_spice',
      name: 'Saffron Crate',
      slot: null,
      category: 'goods',
      rarity: 'uncommon',
      w: 2,
      h: 1,
      icon: '🌶️',
      desc: 'ลังเครื่องเทศหญ้าฝรั่นหอมกรุ่น สินค้าการค้าทำกำไรในตลาดเมือง',
      suggestPrice: 65,
      visualColor: 0xf59e0b,
      stackable: true,
      maxStack: 20
    }),
    defItem({
      templateId: 'good_silk',
      name: 'Elven Silk Bolt',
      slot: null,
      category: 'goods',
      rarity: 'rare',
      w: 2,
      h: 2,
      icon: '🧵',
      desc: 'ม้วนผ้าไหมเอลฟ์เนื้อละเอียด เป็นที่นิยมของพ่อค้าและขุนนาง',
      suggestPrice: 135,
      visualColor: 0xc084fc,
      emissiveColor: 0x7e22ce,
      stackable: true,
      maxStack: 15
    }),
    defItem({
      templateId: 'good_gem',
      name: 'Starlight Ruby',
      slot: null,
      category: 'goods',
      rarity: 'epic',
      w: 1,
      h: 1,
      icon: '♦️',
      desc: 'ทับทิมแสงดาวน้ำงาม ขายได้ราคาสูงและกินพื้นที่กระเป๋าเพียง 1 ช่อง',
      suggestPrice: 240,
      visualColor: 0xf43f5e,
      emissiveColor: 0xbe123c,
      stackable: true,
      maxStack: 20
    })
  ];

  var ITEM_TEMPLATES = {};
  for (var i = 0; i < ITEM_LIST.length; i++) {
    ITEM_TEMPLATES[ITEM_LIST[i].templateId] = ITEM_LIST[i];
  }

  // =========================================================================
  // 3. CLASSES (5 KayKit Adventurers)
  // =========================================================================
  var CLASSES = {
    knight: {
      id: 'knight',
      name: 'Knight',
      thTitle: 'อัศวินเกราะเหล็ก',
      role: 'Vanguard / Tank',
      color: '#60a5fa',
      accentHex: 0x60a5fa,
      modelKey: 'knight',
      defaultName: 'Aldric_Knight',
      desc: 'อัศวินแนวหน้าผู้แข็งแกร่ง ฟันคลื่นดาบระยะกลางพร้อมโล่ป้องกันอันเหนียวแน่น (Balanced frontline defender).',
      baseStats: { str: 14, agi: 9, luk: 8, maxHp: 150, baseDef: 14 },
      projectileStyle: { color: 0x60a5fa, speed: 24, size: 0.55, shape: 'slash' },
      starterEquipment: {
        head: 'head_iron_helm',
        weapon: 'wpn_iron_blade',
        offhand: 'off_oak_shield',
        body: 'body_steel_plate',
        cloak: null,
        accessory: null
      },
      starterPack: ['cons_hp_potion', 'cloak_traveler', 'good_spice', 'mat_iron']
    },
    barbarian: {
      id: 'barbarian',
      name: 'Barbarian',
      thTitle: 'นักรบคลั่งขวานยักษ์',
      role: 'Bruiser / Cleave',
      color: '#f97316',
      accentHex: 0xf97316,
      modelKey: 'barbarian',
      defaultName: 'Bram_Berserker',
      desc: 'นักรบแดนเหนือพลังมหาศาล ขว้างขวานศึกหนักหน่วงและมีพลังชีวิตสูงสุด (High-HP heavy hitter).',
      baseStats: { str: 17, agi: 8, luk: 7, maxHp: 170, baseDef: 10 },
      projectileStyle: { color: 0xf97316, speed: 22, size: 0.58, shape: 'axe' },
      starterEquipment: {
        head: 'head_bear_pelt',
        weapon: 'wpn_raider_axe',
        offhand: null,
        body: 'body_fur_harness',
        cloak: 'cloak_traveler',
        accessory: null
      },
      starterPack: ['cons_hp_potion', 'off_oak_shield', 'good_spice', 'mat_wood']
    },
    mage: {
      id: 'mage',
      name: 'Mage',
      thTitle: 'จอมเวทแห่งดวงดาว',
      role: 'Arcane / Burst',
      color: '#a855f7',
      accentHex: 0xa855f7,
      modelKey: 'mage',
      defaultName: 'Lyra_Mage',
      desc: 'จอมเวทอาร์เคนร่ายลูกแก้วพลังดารา โจมตีรุนแรงจากระยะไกลพร้อมคัมภีร์คู่กาย (High-burst spellcaster).',
      baseStats: { str: 15, agi: 11, luk: 12, maxHp: 110, baseDef: 6 },
      projectileStyle: { color: 0xc084fc, speed: 27, size: 0.44, shape: 'orb' },
      starterEquipment: {
        head: 'head_mage_hat',
        weapon: 'wpn_apprentice_staff',
        offhand: 'off_spell_tome',
        body: 'body_arcane_robe',
        cloak: null,
        accessory: null
      },
      starterPack: ['cons_hp_potion', 'acc_lucky_charm', 'good_silk', 'mat_rune']
    },
    ranger: {
      id: 'ranger',
      name: 'Ranger',
      thTitle: 'พรานธนูสายลม',
      role: 'Marksman / Crit',
      color: '#22c55e',
      accentHex: 0x22c55e,
      modelKey: 'ranger',
      defaultName: 'Toto_Ranger',
      desc: 'พรานธนูผู้แม่นยำ ยิงศรเร็วและแม่นยำสูง เหมาะกับการล่าบอสและฟาร์มไอเทม (Fast ranged marksman).',
      baseStats: { str: 12, agi: 15, luk: 12, maxHp: 120, baseDef: 8 },
      projectileStyle: { color: 0x4ade80, speed: 34, size: 0.36, shape: 'arrow' },
      starterEquipment: {
        head: 'head_ranger_hood',
        weapon: 'wpn_rusty_bow',
        offhand: 'off_hunter_quiver',
        body: 'body_leather_jerkin',
        cloak: null,
        accessory: null
      },
      starterPack: ['cons_hp_potion', 'cloak_traveler', 'good_spice', 'mat_wood']
    },
    rogue: {
      id: 'rogue',
      name: 'Rogue',
      thTitle: 'นักฆ่าเงามืด',
      role: 'Assassin / Speed',
      color: '#ec4899',
      accentHex: 0xec4899,
      modelKey: 'rogue',
      defaultName: 'Vex_Rogue',
      desc: 'นักฆ่าความเร็วสูง ขว้างมีดสั้นติดคริติคอลถี่และเคลื่อนไหวพริ้วไหวที่สุด (Ultra-fast crit assassin).',
      baseStats: { str: 12, agi: 17, luk: 15, maxHp: 115, baseDef: 7 },
      projectileStyle: { color: 0xf472b6, speed: 36, size: 0.34, shape: 'dagger' },
      starterEquipment: {
        head: 'head_ranger_hood',
        weapon: 'wpn_rogue_dagger',
        offhand: null,
        body: 'body_shadow_garb',
        cloak: 'cloak_traveler',
        accessory: null
      },
      starterPack: ['cons_hp_potion', 'acc_lucky_charm', 'good_gem', 'mat_iron']
    }
  };

  // =========================================================================
  // 4. ITEM INSTANCE FACTORY
  // =========================================================================
  function createItemInstance(templateId, overrides) {
    var tpl = ITEM_TEMPLATES[templateId];
    if (!tpl) {
      if (typeof console !== 'undefined' && console.warn) {
        console.warn('[VERDANT_CATALOG] Unknown templateId:', templateId);
      }
      return null;
    }
    var inst = {};
    var keys = Object.keys(tpl);
    for (var k = 0; k < keys.length; k++) {
      inst[keys[k]] = tpl[keys[k]];
    }
    inst.uid = makeUid(tpl.category ? tpl.category.slice(0, 3) : 'itm');
    inst.qty = 1;
    inst.plus = 0;
    inst.gx = 0;
    inst.gy = 0;
    inst.rotated = false;

    if (overrides && typeof overrides === 'object') {
      var oKeys = Object.keys(overrides);
      for (var j = 0; j < oKeys.length; j++) {
        inst[oKeys[j]] = overrides[oKeys[j]];
      }
    }
    return inst;
  }

  // =========================================================================
  // 5. INITIAL MARKETPLACE LISTINGS (12 diverse listings)
  // =========================================================================
  function createInitialMarketListings() {
    var now = Date.now();
    var specs = [
      { seller: 'Kaito_Blade', sellerClass: 'knight', tpl: 'wpn_runeblade', price: 220, overrides: { plus: 1 } },
      { seller: 'Freya_Archer', sellerClass: 'ranger', tpl: 'wpn_elven_bow', price: 90, overrides: { plus: 1 } },
      { seller: 'Thorgar_Axe', sellerClass: 'barbarian', tpl: 'wpn_berserker_axe', price: 240, overrides: { plus: 2 } },
      { seller: 'Zephyr_Mage', sellerClass: 'mage', tpl: 'wpn_astral_staff', price: 540, overrides: { plus: 1 } },
      { seller: 'Sora_Emerald', sellerClass: 'ranger', tpl: 'body_emerald_mail', price: 235, overrides: { plus: 0 } },
      { seller: 'Paladin_Nok', sellerClass: 'knight', tpl: 'head_mythril_crown', price: 425, overrides: { plus: 1 } },
      { seller: 'Bastion_Ken', sellerClass: 'knight', tpl: 'off_aegis_shield', price: 390, overrides: { plus: 0 } },
      { seller: 'Velvet_Vex', sellerClass: 'rogue', tpl: 'cloak_crimson_royal', price: 185, overrides: { plus: 0 } },
      { seller: 'KubWhale_96', sellerClass: 'mage', tpl: 'acc_kub_signet', price: 460, overrides: { plus: 0 } },
      { seller: 'Alchemist_May', sellerClass: 'mage', tpl: 'cons_elixir', price: 115, overrides: { qty: 2 } },
      { seller: 'Miner_Dwarf', sellerClass: 'barbarian', tpl: 'mat_mythril', price: 140, overrides: { qty: 3 } },
      { seller: 'Caravan_Boss', sellerClass: 'rogue', tpl: 'mat_core', price: 430, overrides: { qty: 1 } }
    ];

    var listings = [];
    for (var idx = 0; idx < specs.length; idx++) {
      var s = specs[idx];
      var item = createItemInstance(s.tpl, s.overrides);
      if (!item) continue;
      listings.push({
        id: makeUid('mkt'),
        seller: s.seller,
        sellerClass: s.sellerClass,
        price: s.price,
        listedAt: now - (idx + 1) * 180000,
        item: item
      });
    }
    return listings;
  }

  // =========================================================================
  // 6. 3D VISUAL EQUIPMENT APPLICATION (KayKit Adventurers + Three.js r128)
  // =========================================================================
  function getRarityEmissiveIntensity(rarity) {
    switch (rarity) {
      case 'uncommon': return 0.08;
      case 'rare': return 0.18;
      case 'epic': return 0.34;
      case 'mythic': return 0.52;
      default: return 0;
    }
  }

  function findBone(root, targetName) {
    if (!root) return null;
    var exact = root.getObjectByName(targetName);
    if (exact) return exact;
    var lower = targetName.toLowerCase();
    var sanitized = lower.replace(/\./g, '');
    var found = null;
    root.traverse(function (obj) {
      if (!found && obj.name) {
        var n = obj.name.toLowerCase();
        if (n === lower || n.replace(/\./g, '') === sanitized) {
          found = obj;
        }
      }
    });
    return found;
  }

  function disposeObjectResources(obj) {
    obj.traverse(function (node) {
      if (node.geometry && typeof node.geometry.dispose === 'function') {
        node.geometry.dispose();
      }
      if (node.material) {
        if (Array.isArray(node.material)) {
          for (var m = 0; m < node.material.length; m++) {
            if (node.material[m] && typeof node.material[m].dispose === 'function') {
              node.material[m].dispose();
            }
          }
        } else if (typeof node.material.dispose === 'function') {
          node.material.dispose();
        }
      }
    });
  }

  function cloneAndTintMaterial(THREE, baseMat, visualColor, emissiveColor, rarity, blendFactor, extraEmissive) {
    if (!baseMat || typeof baseMat.clone !== 'function') return baseMat;
    var mat = baseMat.clone();
    if (mat.color && visualColor !== undefined && visualColor !== null) {
      var targetCol = new THREE.Color(visualColor);
      mat.color.lerp(targetCol, blendFactor);
    }
    var emIntensity = getRarityEmissiveIntensity(rarity) + (extraEmissive || 0);
    if (mat.emissive && emIntensity > 0) {
      var emCol = emissiveColor ? new THREE.Color(emissiveColor) : new THREE.Color(visualColor || 0xffffff);
      mat.emissive.copy(emCol);
      mat.emissiveIntensity = Math.min(0.85, emIntensity);
    }
    return mat;
  }

  function applyTintToMesh(THREE, mesh, visualColor, emissiveColor, rarity, blendFactor, extraEmissive) {
    if (!mesh || !mesh.material) return;
    if (!mesh.userData.origMat) {
      mesh.userData.origMat = mesh.material;
    }
    var orig = mesh.userData.origMat;
    if (Array.isArray(orig)) {
      var nextArr = [];
      for (var m = 0; m < orig.length; m++) {
        nextArr.push(cloneAndTintMaterial(THREE, orig[m], visualColor, emissiveColor, rarity, blendFactor, extraEmissive));
      }
      mesh.material = nextArr;
    } else {
      mesh.material = cloneAndTintMaterial(THREE, orig, visualColor, emissiveColor, rarity, blendFactor, extraEmissive);
    }
  }

  function restoreMeshMaterial(mesh) {
    if (mesh && mesh.userData && mesh.userData.origMat) {
      mesh.material = mesh.userData.origMat;
    }
  }

  function tintAttachmentHierarchy(THREE, obj, visualColor, emissiveColor, rarity, blendFactor, extraEmissive) {
    obj.traverse(function (node) {
      if (node.isMesh && node.material) {
        if (Array.isArray(node.material)) {
          var arr = [];
          for (var m = 0; m < node.material.length; m++) {
            arr.push(cloneAndTintMaterial(THREE, node.material[m], visualColor, emissiveColor, rarity, blendFactor, extraEmissive));
          }
          node.material = arr;
        } else {
          node.material = cloneAndTintMaterial(THREE, node.material, visualColor, emissiveColor, rarity, blendFactor, extraEmissive);
        }
      }
    });
  }

  function makeStandardMat(THREE, colorHex, emissiveHex, emissiveIntensity, metalness, roughness) {
    return new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: emissiveHex || 0x000000,
      emissiveIntensity: emissiveIntensity || 0,
      metalness: metalness !== undefined ? metalness : 0.3,
      roughness: roughness !== undefined ? roughness : 0.5,
      flatShading: true
    });
  }

  function buildProceduralHeadgear(THREE, headItem) {
    var group = new THREE.Group();
    group.userData.isEquipAttachment = true;
    group.userData.isProceduralEquip = true;

    var col = headItem.visualColor || 0xfacc15;
    var em = headItem.emissiveColor || 0x000000;
    var emInt = getRarityEmissiveIntensity(headItem.rarity);
    var id = headItem.templateId || '';

    if (id.indexOf('crest') !== -1 || headItem.rarity === 'mythic') {
      // Horned Wyvern Crest
      var bandMat = makeStandardMat(THREE, col, em, Math.max(0.25, emInt), 0.65, 0.3);
      var band = new THREE.Mesh(new THREE.TorusGeometry(0.30, 0.055, 6, 12), bandMat);
      band.rotation.x = Math.PI / 2;
      band.position.y = 0.36;
      group.add(band);

      var hornGeo = new THREE.ConeGeometry(0.07, 0.38, 5);
      var hornL = new THREE.Mesh(hornGeo, bandMat);
      hornL.position.set(-0.26, 0.52, 0.04);
      hornL.rotation.z = 0.55;
      hornL.rotation.x = -0.2;
      group.add(hornL);

      var hornR = new THREE.Mesh(hornGeo, bandMat);
      hornR.position.set(0.26, 0.52, 0.04);
      hornR.rotation.z = -0.55;
      hornR.rotation.x = -0.2;
      group.add(hornR);

      var gemMat = makeStandardMat(THREE, 0xfef08a, 0xf97316, 0.75, 0.2, 0.2);
      var gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), gemMat);
      gem.position.set(0, 0.42, 0.29);
      group.add(gem);
    } else if (id.indexOf('crown') !== -1 || headItem.rarity === 'epic' || headItem.rarity === 'rare') {
      // Low-poly Sovereign Crown
      var crownMat = makeStandardMat(THREE, col, em, Math.max(0.2, emInt), 0.75, 0.25);
      var ring = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.29, 0.14, 8, 1, true), crownMat);
      ring.position.y = 0.40;
      group.add(ring);

      var spikeGeo = new THREE.ConeGeometry(0.055, 0.18, 4);
      for (var s = 0; s < 6; s++) {
        var ang = (s / 6) * Math.PI * 2;
        var spike = new THREE.Mesh(spikeGeo, crownMat);
        spike.position.set(Math.cos(ang) * 0.28, 0.52, Math.sin(ang) * 0.28);
        group.add(spike);
      }
    } else {
      // Low-poly Ranger Hood / Helm Cap
      var hoodMat = makeStandardMat(THREE, col, em, emInt, 0.15, 0.75);
      var dome = new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.62), hoodMat);
      dome.position.set(0, 0.24, -0.02);
      group.add(dome);

      var brim = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.37, 0.06, 8), hoodMat);
      brim.position.set(0, 0.24, 0.02);
      group.add(brim);
    }

    return group;
  }

  function buildProceduralCloak(THREE, cloakItem) {
    var group = new THREE.Group();
    group.userData.isEquipAttachment = true;
    group.userData.isProceduralEquip = true;

    var col = cloakItem.visualColor || 0xdc2626;
    var em = cloakItem.emissiveColor || 0x000000;
    var emInt = getRarityEmissiveIntensity(cloakItem.rarity);
    var mat = makeStandardMat(THREE, col, em, emInt, 0.2, 0.7);
    mat.side = THREE.DoubleSide;

    if (cloakItem.templateId === 'cloak_wyvern_wings') {
      // Dramatic low-poly wyvern wings
      var wingGeo = new THREE.BoxGeometry(0.62, 0.92, 0.06);
      var wingL = new THREE.Mesh(wingGeo, mat);
      wingL.position.set(-0.42, 0.26, -0.32);
      wingL.rotation.set(0.22, -0.45, 0.28);
      group.add(wingL);

      var wingR = new THREE.Mesh(wingGeo, mat);
      wingR.position.set(0.42, 0.26, -0.32);
      wingR.rotation.set(0.22, 0.45, -0.28);
      group.add(wingR);
    } else {
      // Tapered low-poly cape
      var capeGeo = new THREE.BoxGeometry(0.68, 1.05, 0.06);
      var cape = new THREE.Mesh(capeGeo, mat);
      cape.position.set(0, -0.22, -0.28);
      cape.rotation.x = 0.22;
      group.add(cape);
    }

    return group;
  }

  function buildFallbackWeapon(THREE, weaponModel, weaponItem) {
    var group = new THREE.Group();
    group.userData.isEquipAttachment = true;
    group.userData.isProceduralEquip = true;

    var col = weaponItem.visualColor || 0x94a3b8;
    var em = weaponItem.emissiveColor || 0x000000;
    var emInt = getRarityEmissiveIntensity(weaponItem.rarity);
    var mat = makeStandardMat(THREE, col, em, emInt, 0.55, 0.35);
    var handleMat = makeStandardMat(THREE, 0x5c3a21, 0x000000, 0, 0.1, 0.8);

    if (weaponModel === 'bow') {
      var arc = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.04, 6, 12, Math.PI), mat);
      arc.rotation.z = -Math.PI / 2;
      group.add(arc);
      var str = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.94, 4), handleMat);
      group.add(str);
    } else if (weaponModel === 'axe') {
      var shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.05, 6), handleMat);
      shaft.position.y = 0.35;
      group.add(shaft);
      var head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.08), mat);
      head.position.set(0.12, 0.72, 0);
      group.add(head);
    } else if (weaponModel === 'staff') {
      var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 1.35, 6), handleMat);
      pole.position.y = 0.45;
      group.add(pole);
      var orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), mat);
      orb.position.y = 1.18;
      group.add(orb);
    } else {
      // Blade / Dagger
      var hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.24, 6), handleMat);
      group.add(hilt);
      var guard = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 0.08), handleMat);
      guard.position.y = 0.14;
      group.add(guard);
      var blade = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.85, 0.04), mat);
      blade.position.y = 0.58;
      group.add(blade);
    }

    return group;
  }

  function buildFallbackShield(THREE, offhandItem) {
    var group = new THREE.Group();
    group.userData.isEquipAttachment = true;
    group.userData.isProceduralEquip = true;

    var col = offhandItem.visualColor || 0x92400e;
    var em = offhandItem.emissiveColor || 0x000000;
    var emInt = getRarityEmissiveIntensity(offhandItem.rarity);
    var mat = makeStandardMat(THREE, col, em, emInt, 0.45, 0.45);
    var shield = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.66, 0.08), mat);
    group.add(shield);
    return group;
  }

  function buildProceduralQuiver(THREE, offhandItem) {
    var group = new THREE.Group();
    group.userData.isEquipAttachment = true;
    group.userData.isProceduralEquip = true;

    var col = offhandItem.visualColor || 0x854d0e;
    var em = offhandItem.emissiveColor || 0x000000;
    var emInt = getRarityEmissiveIntensity(offhandItem.rarity);
    var bodyMat = makeStandardMat(THREE, col, em, emInt, 0.2, 0.7);
    var tube = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.58, 7), bodyMat);
    group.add(tube);

    var shaftMat = makeStandardMat(THREE, 0xe2e8f0, 0x000000, 0, 0.2, 0.6);
    var fletchMat = makeStandardMat(THREE, 0x22c55e, em, Math.max(0.15, emInt), 0.1, 0.5);
    for (var a = -1; a <= 1; a++) {
      var shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.24, 4), shaftMat);
      shaft.position.set(a * 0.045, 0.36, (a === 0 ? 0.03 : -0.02));
      group.add(shaft);
      var fletch = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.08, 4), fletchMat);
      fletch.position.set(a * 0.045, 0.48, (a === 0 ? 0.03 : -0.02));
      group.add(fletch);
    }

    group.position.set(0.16, 0.18, -0.26);
    group.rotation.z = -0.35;
    return group;
  }

  function buildProceduralTome(THREE, offhandItem) {
    var group = new THREE.Group();
    group.userData.isEquipAttachment = true;
    group.userData.isProceduralEquip = true;

    var col = offhandItem.visualColor || 0x6366f1;
    var em = offhandItem.emissiveColor || 0x4f46e5;
    var emInt = Math.max(0.28, getRarityEmissiveIntensity(offhandItem.rarity));
    var coverMat = makeStandardMat(THREE, col, em, emInt, 0.35, 0.4);
    var pageMat = makeStandardMat(THREE, 0xfef9c3, 0xfde047, 0.25, 0.1, 0.6);

    var cover = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.38, 0.09), coverMat);
    group.add(cover);

    var pages = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, 0.105), pageMat);
    pages.position.x = 0.015;
    group.add(pages);

    var runeCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.075, 0),
      makeStandardMat(THREE, 0xe0f2fe, em, 0.8, 0.2, 0.2)
    );
    runeCore.position.set(0, 0, 0.08);
    group.add(runeCore);

    group.position.set(0.06, 0.18, 0.16);
    group.rotation.set(-0.35, 0.4, 0.15);
    return group;
  }

  function buildAccessoryAura(THREE, accItem) {
    var group = new THREE.Group();
    group.userData.isEquipAttachment = true;
    group.userData.isProceduralEquip = true;

    var col = accItem.visualColor || 0x10b981;
    var em = accItem.emissiveColor || col;
    var emInt = Math.max(0.45, getRarityEmissiveIntensity(accItem.rarity));

    // Subtle glowing ground ring
    var ringMat = new THREE.MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide
    });
    var ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.74, 24), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    group.add(ring);

    // Floating crystal gem near shoulder
    var gemMat = makeStandardMat(THREE, col, em, emInt, 0.3, 0.2);
    var gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), gemMat);
    gem.position.set(0.58, 1.48, 0.12);
    group.add(gem);

    return group;
  }

  function buildProceduralBodyArmor(THREE, bodyItem) {
    var group = new THREE.Group();
    group.userData.isProceduralEquip = true;
    var col = bodyItem.visualColor || 0x64748b;
    var em = bodyItem.emissiveColor || 0x000000;
    var emInt = getRarityEmissiveIntensity(bodyItem.rarity);
    var mat = makeStandardMat(THREE, col, em, emInt, 0.55, 0.4);
    var chest = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.85, 0.32), mat);
    chest.position.y = 0.15;
    group.add(chest);
    var pauldronL = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 5), mat);
    pauldronL.position.set(-0.42, 0.42, 0);
    group.add(pauldronL);
    var pauldronR = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 5), mat);
    pauldronR.position.set(0.42, 0.42, 0);
    group.add(pauldronR);
    return group;
  }

  function buildProceduralAccessoryIcon(THREE, accItem) {
    var group = new THREE.Group();
    group.userData.isProceduralEquip = true;
    var col = accItem.visualColor || 0x10b981;
    var em = accItem.emissiveColor || col;
    var emInt = Math.max(0.35, getRarityEmissiveIntensity(accItem.rarity));
    var gemMat = makeStandardMat(THREE, col, em, emInt, 0.35, 0.2);
    var gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), gemMat);
    group.add(gem);
    var ringMat = makeStandardMat(THREE, 0xd4a574, em, emInt * 0.4, 0.8, 0.25);
    var ring = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.05, 6, 16), ringMat);
    ring.rotation.x = Math.PI / 2;
    group.add(ring);
    return group;
  }

  function buildProceduralConsumable(THREE, item) {
    var group = new THREE.Group();
    group.userData.isProceduralEquip = true;
    var col = item.visualColor || 0xef4444;
    var em = item.emissiveColor || col;
    var emInt = Math.max(0.2, getRarityEmissiveIntensity(item.rarity));
    var glass = makeStandardMat(THREE, col, em, emInt, 0.15, 0.25);
    glass.transparent = true;
    glass.opacity = 0.88;
    var bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.55, 8), glass);
    bottle.position.y = -0.05;
    group.add(bottle);
    var neck = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.16, 6), glass);
    neck.position.y = 0.28;
    group.add(neck);
    var cork = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.09, 0.08, 6),
      makeStandardMat(THREE, 0x92400e, 0x000000, 0, 0.1, 0.85)
    );
    cork.position.y = 0.38;
    group.add(cork);
    return group;
  }

  function buildProceduralGoods(THREE, item) {
    var group = new THREE.Group();
    group.userData.isProceduralEquip = true;
    var col = item.visualColor || 0x94a3b8;
    var em = item.emissiveColor || 0x000000;
    var emInt = getRarityEmissiveIntensity(item.rarity);
    var mat = makeStandardMat(THREE, col, em, Math.max(0.15, emInt), 0.45, 0.4);
    var id = item.templateId || item.matKey || '';
    if (/wood|log/i.test(id)) {
      var log = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.7, 7), mat);
      log.rotation.z = Math.PI / 2;
      group.add(log);
    } else if (/iron|mythril|ore|chain/i.test(id)) {
      group.add(new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.28, 0.35), mat));
      var bar = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, 0.28), mat);
      bar.position.y = 0.22;
      group.add(bar);
    } else if (/gem|rune|core|crystal/i.test(id)) {
      group.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), mat));
    } else if (/spice|silk|cloth/i.test(id)) {
      var sack = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), mat);
      sack.scale.y = 0.85;
      group.add(sack);
    } else {
      group.add(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), mat));
    }
    return group;
  }

  /**
   * Build a standalone Object3D for inventory icon baking.
   * Prefers live KayKit weapon/shield GLTFs via cloneModelFn; otherwise procedural meshes.
   */
  function buildItemIconMesh(THREE, item, cloneModelFn) {
    if (!THREE || !item) return null;
    var root = new THREE.Group();
    root.userData.isItemIconRoot = true;

    function addOrientedWeapon(modelKey) {
      var wObj = null;
      if (typeof cloneModelFn === 'function') {
        try { wObj = cloneModelFn(modelKey); } catch (e) { wObj = null; }
      }
      if (wObj) {
        tintAttachmentHierarchy(
          THREE, wObj,
          item.visualColor, item.emissiveColor, item.rarity,
          0.55, item.plus ? Math.min(0.25, item.plus * 0.05) : 0
        );
        if (modelKey === 'bow') {
          wObj.rotation.set(0, Math.PI / 2, 0);
        } else if (modelKey === 'shield') {
          wObj.rotation.set(0, Math.PI / 2, 0);
        } else {
          // blade / axe / staff — stand upright in icon frame
          wObj.rotation.set(0, Math.PI * 0.15, 0);
        }
        var sc = item.weaponScale || 1;
        wObj.scale.multiplyScalar(sc);
        root.add(wObj);
        return true;
      }
      return false;
    }

    if (item.weaponModel) {
      if (!addOrientedWeapon(item.weaponModel)) {
        root.add(buildFallbackWeapon(THREE, item.weaponModel, item));
      }
    } else if (item.offhandModel === 'shield') {
      if (!addOrientedWeapon('shield')) {
        root.add(buildFallbackShield(THREE, item));
      }
    } else if (item.offhandModel === 'quiver') {
      var quiver = buildProceduralQuiver(THREE, item);
      quiver.position.set(0, 0, 0);
      quiver.rotation.set(0, 0, 0);
      root.add(quiver);
    } else if (item.offhandModel === 'tome') {
      var tome = buildProceduralTome(THREE, item);
      tome.position.set(0, 0, 0);
      tome.rotation.set(-0.2, 0.55, 0.1);
      root.add(tome);
    } else if (item.slot === 'head') {
      root.add(buildProceduralHeadgear(THREE, item));
    } else if (item.slot === 'cloak') {
      var cloak = buildProceduralCloak(THREE, item);
      cloak.position.set(0, -0.2, 0);
      root.add(cloak);
    } else if (item.slot === 'body') {
      root.add(buildProceduralBodyArmor(THREE, item));
    } else if (item.slot === 'accessory') {
      root.add(buildProceduralAccessoryIcon(THREE, item));
    } else if (item.category === 'consumable' || item.healAmount) {
      root.add(buildProceduralConsumable(THREE, item));
    } else {
      root.add(buildProceduralGoods(THREE, item));
    }

    return root;
  }

  function applyEquipmentToCharacter(modelRoot, classId, equipment, cloneModelFn) {
    if (!modelRoot || typeof window.THREE === 'undefined') return;
    var THREE = window.THREE;
    var eq = equipment || {};

    // 1. Remove any previously attached custom equipment nodes
    var toRemove = [];
    modelRoot.traverse(function (node) {
      if (node !== modelRoot && node.userData && node.userData.isEquipAttachment) {
        toRemove.push(node);
      }
    });
    for (var r = 0; r < toRemove.length; r++) {
      if (toRemove[r].parent) {
        toRemove[r].parent.remove(toRemove[r]);
      }
      if (toRemove[r].userData && toRemove[r].userData.isProceduralEquip) {
        disposeObjectResources(toRemove[r]);
      }
    }

    // 2. Locate key bones
    var handR = findBone(modelRoot, 'handslot.r');
    var handL = findBone(modelRoot, 'handslot.l');
    var headBone = findBone(modelRoot, 'head');
    var chestBone = findBone(modelRoot, 'chest');

    // 3. Classify built-in meshes
    var headMeshes = [];
    var capeMeshes = [];
    var quiverMeshes = [];
    var bodyMeshes = [];

    modelRoot.traverse(function (node) {
      if (!node.isMesh || !node.name) return;
      var n = node.name;
      if (/Helmet|Hat|BearHat|Visor/i.test(n)) {
        headMeshes.push(node);
      } else if (/Cape/i.test(n)) {
        capeMeshes.push(node);
      } else if (/Quiver/i.test(n)) {
        quiverMeshes.push(node);
      } else if (/Body|Arm|Leg/i.test(n)) {
        bodyMeshes.push(node);
      }
    });

    // 4. HEADGEAR
    if (eq.head) {
      var isCrownOrCrest = (eq.head.templateId && (
        eq.head.templateId.indexOf('crown') !== -1 ||
        eq.head.templateId.indexOf('crest') !== -1
      )) || eq.head.rarity === 'epic' || eq.head.rarity === 'mythic';

      if (headMeshes.length > 0 && !isCrownOrCrest) {
        for (var h = 0; h < headMeshes.length; h++) {
          headMeshes[h].visible = true;
          applyTintToMesh(THREE, headMeshes[h], eq.head.visualColor, eq.head.emissiveColor, eq.head.rarity, 0.45, 0);
        }
      } else {
        for (var hh = 0; hh < headMeshes.length; hh++) {
          headMeshes[hh].visible = false;
          restoreMeshMaterial(headMeshes[hh]);
        }
        if (headBone) {
          var procHead = buildProceduralHeadgear(THREE, eq.head);
          headBone.add(procHead);
        }
      }
    } else {
      for (var h0 = 0; h0 < headMeshes.length; h0++) {
        headMeshes[h0].visible = false;
        restoreMeshMaterial(headMeshes[h0]);
      }
    }

    // 5. CLOAK
    if (eq.cloak) {
      var isWings = eq.cloak.templateId === 'cloak_wyvern_wings';
      if (capeMeshes.length > 0 && !isWings) {
        for (var c = 0; c < capeMeshes.length; c++) {
          capeMeshes[c].visible = true;
          applyTintToMesh(THREE, capeMeshes[c], eq.cloak.visualColor, eq.cloak.emissiveColor, eq.cloak.rarity, 0.65, 0);
        }
      } else {
        for (var cc = 0; cc < capeMeshes.length; cc++) {
          capeMeshes[cc].visible = false;
          restoreMeshMaterial(capeMeshes[cc]);
        }
        if (chestBone) {
          var procCloak = buildProceduralCloak(THREE, eq.cloak);
          chestBone.add(procCloak);
        }
      }
    } else {
      for (var c0 = 0; c0 < capeMeshes.length; c0++) {
        capeMeshes[c0].visible = false;
        restoreMeshMaterial(capeMeshes[c0]);
      }
    }

    // 6. BODY ARMOR
    for (var b = 0; b < bodyMeshes.length; b++) {
      var bm = bodyMeshes[b];
      if (!bm.userData.origMat) {
        bm.userData.origMat = bm.material;
      }
      if (eq.body) {
        var extraEm = eq.body.rarity === 'mythic' ? 0.12 : (eq.body.rarity === 'epic' ? 0.06 : 0);
        applyTintToMesh(THREE, bm, eq.body.visualColor, eq.body.emissiveColor, eq.body.rarity, 0.42, extraEm);
      } else {
        restoreMeshMaterial(bm);
      }
    }

    // 7. MAIN HAND WEAPON
    var bowEquippedInLeft = false;
    if (eq.weapon) {
      var wModel = eq.weapon.weaponModel || 'blade';
      var weaponBone = wModel === 'bow' ? (handL || handR) : (handR || handL);
      if (wModel === 'bow' && weaponBone === handL) {
        bowEquippedInLeft = true;
      }

      if (weaponBone) {
        var wObj = null;
        if (typeof cloneModelFn === 'function') {
          try {
            wObj = cloneModelFn(wModel);
          } catch (e) {
            wObj = null;
          }
        }
        var isFallback = !wObj;
        if (!wObj) {
          wObj = buildFallbackWeapon(THREE, wModel, eq.weapon);
        } else {
          var plusGlow = eq.weapon.plus ? Math.min(0.3, eq.weapon.plus * 0.05) : 0;
          tintAttachmentHierarchy(THREE, wObj, eq.weapon.visualColor, eq.weapon.emissiveColor, eq.weapon.rarity, 0.55, plusGlow);
        }

        wObj.userData.isEquipAttachment = true;
        var wScale = eq.weapon.weaponScale || 1.0;
        wObj.scale.multiplyScalar(wScale);

        if (!isFallback) {
          if (wModel === 'bow') {
            wObj.rotation.set(0, Math.PI / 2, 0);
          } else if (wModel === 'staff') {
            wObj.rotation.set(Math.PI / 2, 0, 0);
          } else {
            // blade, axe
            wObj.rotation.set(Math.PI / 2, 0, 0);
          }
        } else {
          if (wModel !== 'bow') {
            wObj.rotation.set(Math.PI / 2, 0, 0);
          }
        }

        weaponBone.add(wObj);
      }
    }

    // 8. OFF HAND (shield, quiver, tome)
    var wantQuiver = eq.offhand && eq.offhand.offhandModel === 'quiver';
    if (wantQuiver) {
      if (quiverMeshes.length > 0) {
        for (var q = 0; q < quiverMeshes.length; q++) {
          quiverMeshes[q].visible = true;
          applyTintToMesh(THREE, quiverMeshes[q], eq.offhand.visualColor, eq.offhand.emissiveColor, eq.offhand.rarity, 0.5, 0);
        }
      } else if (chestBone) {
        var procQuiver = buildProceduralQuiver(THREE, eq.offhand);
        chestBone.add(procQuiver);
      }
    } else {
      for (var q0 = 0; q0 < quiverMeshes.length; q0++) {
        quiverMeshes[q0].visible = false;
        restoreMeshMaterial(quiverMeshes[q0]);
      }
    }

    if (eq.offhand && !wantQuiver) {
      var offBone = bowEquippedInLeft ? (handR || handL) : (handL || handR);
      if (offBone) {
        if (eq.offhand.offhandModel === 'shield') {
          var sObj = null;
          if (typeof cloneModelFn === 'function') {
            try {
              sObj = cloneModelFn('shield');
            } catch (e2) {
              sObj = null;
            }
          }
          if (!sObj) {
            sObj = buildFallbackShield(THREE, eq.offhand);
          } else {
            tintAttachmentHierarchy(THREE, sObj, eq.offhand.visualColor, eq.offhand.emissiveColor, eq.offhand.rarity, 0.55, 0);
            sObj.rotation.set(0, Math.PI / 2, 0);
          }
          sObj.userData.isEquipAttachment = true;
          offBone.add(sObj);
        } else if (eq.offhand.offhandModel === 'tome') {
          var tomeObj = buildProceduralTome(THREE, eq.offhand);
          offBone.add(tomeObj);
        }
      }
    }

    // 9. ACCESSORY (subtle glowing ground ring + floating crystal gem)
    if (eq.accessory) {
      var accAura = buildAccessoryAura(THREE, eq.accessory);
      modelRoot.add(accAura);
    }
  }

  // =========================================================================
  // EXPORT TO window.VERDANT_CATALOG
  // =========================================================================
  window.VERDANT_CATALOG = {
    CLASSES: CLASSES,
    EQUIPMENT_SLOTS: EQUIPMENT_SLOTS,
    ITEM_TEMPLATES: ITEM_TEMPLATES,
    createItemInstance: createItemInstance,
    createInitialMarketListings: createInitialMarketListings,
    applyEquipmentToCharacter: applyEquipmentToCharacter,
    buildItemIconMesh: buildItemIconMesh
  };
})();
