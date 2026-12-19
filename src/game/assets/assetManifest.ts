export const ASSET_URLS = {
  tree_oak: '/models/trees/tree_oak.glb',
  tree_oak_fall: '/models/trees/tree_oak_fall.glb',
  tree_detailed: '/models/trees/tree_detailed.glb',
  tree_detailed_fall: '/models/trees/tree_detailed_fall.glb',
  tree_tall: '/models/trees/tree_tall.glb',
  tree_pine: '/models/trees/tree_pineTallA_detailed.glb',
  tree_pine_round: '/models/trees/tree_pineRoundC.glb',
  tree_fat: '/models/trees/tree_fat.glb',
  tree_simple: '/models/trees/tree_simple.glb',
  tree_small: '/models/trees/tree_small.glb',
  tree_plateau: '/models/trees/tree_plateau.glb',
  bush: '/models/props/plant_bushLarge.glb',
  bush_sm: '/models/props/plant_bush.glb',
  flower_purple: '/models/props/flower_purpleA.glb',
  flower_yellow: '/models/props/flower_yellowA.glb',
  log_stack: '/models/props/log_stack.glb',
  rock_a: '/models/props/rock_largeA.glb',
  rock_b: '/models/props/rock_largeC.glb',
  rock_c: '/models/props/rock_largeB.glb',
  rock_tall: '/models/props/rock_tallC.glb',
  rock_tall2: '/models/props/rock_tallE.glb',
  rock_tall3: '/models/props/rock_tallA.glb',
  grass_large: '/models/props/grass_large.glb',
  bridge_wood: '/models/props/bridge_wood.glb',
  campfire: '/models/props/campfire_stones.glb',
  tent: '/models/props/tent_detailedOpen.glb',
  tent_sm: '/models/props/tent_smallOpen.glb',
  cart: '/models/town/cart.glb',
  fountain: '/models/town/fountain-round-detail.glb',
  stall_g: '/models/town/stall-green.glb',
  stall_r: '/models/town/stall-red.glb',
  stall: '/models/town/stall.glb',
  banner: '/models/town/banner-red.glb',
  lantern: '/models/town/lantern.glb',
  chimney: '/models/town/chimney.glb',
  wall: '/models/town/wall.glb',
  wall_door: '/models/town/wall-door.glb',
  wall_win: '/models/town/wall-window-glass.glb',
  wall_shut: '/models/town/wall-window-shutters.glb',
  wall_wood: '/models/town/wall-wood.glb',
  wall_wood_door: '/models/town/wall-wood-door.glb',
  wall_wood_win: '/models/town/wall-wood-window-glass.glb',
  wall_corner: '/models/town/wall-corner.glb',
  wall_block: '/models/town/wall-block.glb',
  roof: '/models/town/roof-high-gable.glb',
  roof_point: '/models/town/roof-point.glb',
  roof_hi_point: '/models/town/roof-high-point.glb',
  windmill: '/models/town/windmill.glb',
  watermill: '/models/town/watermill.glb',
  hedge: '/models/town/hedge-large.glb',
  pillar: '/models/town/pillar-stone.glb',
  // Kenney Castle Kit (curtain walls / towers / gate)
  cwall: '/models/castle/wall.glb',
  cwall_half: '/models/castle/wall-half.glb',
  cwall_corner: '/models/castle/wall-corner.glb',
  cwall_door: '/models/castle/wall-doorway.glb',
  cwall_narrow: '/models/castle/wall-narrow.glb',
  cwall_ngate: '/models/castle/wall-narrow-gate.glb',
  cwall_pillar: '/models/castle/wall-pillar.glb',
  cgate: '/models/castle/gate.glb',
  cmetal_gate: '/models/castle/metal-gate.glb',
  ctower_base: '/models/castle/tower-square-base.glb',
  ctower_mid: '/models/castle/tower-square-mid.glb',
  ctower_mid_win: '/models/castle/tower-square-mid-windows.glb',
  ctower_roof: '/models/castle/tower-square-top-roof-high.glb',
  ctower: '/models/castle/tower-square.glb',
  cflag: '/models/castle/flag.glb',
  cflag_banner: '/models/castle/flag-banner-short.glb',
  cstairs: '/models/castle/stairs-stone.glb',
} as const

export type PropAssetKey = keyof typeof ASSET_URLS

export type TownV2Pack =
  | 'kenney_castle'
  | 'kaykit_dungeon'
  | 'kenney_survival'
  | 'kenney_nature'
  | 'kaykit_resources'
  | 'crystals'
  | 'poly_resources'

export interface TownV2AssetEntry {
  url: string
  pack: TownV2Pack
  fallbackKey?: PropAssetKey
}

/**
 * 3 CC0 Asset Packs for Sunhaven Citadel v2 (`public/models/town_v2/`).
 * Every key falls back cleanly via `loadModelWithFallback` if the user has not
 * yet dropped or fetched the `.glb` files.
 */
export const TOWN_V2_ASSETS = {
  // 1. Kenney Castle Kit (https://kenney.nl/assets/castle-kit)
  kc_wall: {
    url: '/models/town_v2/kenney_castle/wall.glb',
    pack: 'kenney_castle',
    fallbackKey: 'cwall',
  },
  kc_wall_half: {
    url: '/models/town_v2/kenney_castle/wall-half.glb',
    pack: 'kenney_castle',
    fallbackKey: 'cwall_half',
  },
  kc_tower_build_a: {
    url: '/models/town_v2/kenney_castle/tower-square-build-a.glb',
    pack: 'kenney_castle',
    fallbackKey: 'ctower_base',
  },
  kc_tower_mid: {
    url: '/models/town_v2/kenney_castle/tower-square-mid.glb',
    pack: 'kenney_castle',
    fallbackKey: 'ctower_mid',
  },
  kc_gate: {
    url: '/models/town_v2/kenney_castle/gate.glb',
    pack: 'kenney_castle',
    fallbackKey: 'cgate',
  },
  kc_stairs_stone: {
    url: '/models/town_v2/kenney_castle/stairs-stone.glb',
    pack: 'kenney_castle',
    fallbackKey: 'cstairs',
  },
  kc_flag_banner_long: {
    url: '/models/town_v2/kenney_castle/flag-banner-long.glb',
    pack: 'kenney_castle',
    fallbackKey: 'cflag_banner',
  },
  kc_rocks_small: {
    url: '/models/town_v2/kenney_castle/rocks-small.glb',
    pack: 'kenney_castle',
    fallbackKey: 'rock_c',
  },
  kc_rocks_large: {
    url: '/models/town_v2/kenney_castle/rocks-large.glb',
    pack: 'kenney_castle',
    fallbackKey: 'rock_a',
  },
  kc_bridge_straight: {
    url: '/models/town_v2/kenney_castle/bridge-straight.glb',
    pack: 'kenney_castle',
    // No fallbackKey: when the Castle pack is absent the builder uses its
    // procedural mossy stone deck so bridges always read as stone, not wood.
  },

  // 2. KayKit Dungeon Pack (https://kaylousberg.itch.io/kaykit-dungeon-pack)
  kk_floor_tile_large: {
    url: '/models/town_v2/kaykit_dungeon/floor_tile_large.glb',
    pack: 'kaykit_dungeon',
    fallbackKey: 'wall_block',
  },
  kk_floor_foundation_allsides: {
    url: '/models/town_v2/kaykit_dungeon/floor_foundation_allsides.glb',
    pack: 'kaykit_dungeon',
    fallbackKey: 'wall_block',
  },
  kk_wall_arched: {
    url: '/models/town_v2/kaykit_dungeon/wall_arched.glb',
    pack: 'kaykit_dungeon',
    fallbackKey: 'cgate',
  },
  kk_pillar_decorated: {
    url: '/models/town_v2/kaykit_dungeon/pillar_decorated.glb',
    pack: 'kaykit_dungeon',
    fallbackKey: 'pillar',
  },
  kk_pillar: {
    url: '/models/town_v2/kaykit_dungeon/pillar.glb',
    pack: 'kaykit_dungeon',
    fallbackKey: 'pillar',
  },
  kk_rubble_half: {
    url: '/models/town_v2/kaykit_dungeon/rubble_half.glb',
    pack: 'kaykit_dungeon',
    fallbackKey: 'rock_c',
  },
  kk_torch_lit: {
    url: '/models/town_v2/kaykit_dungeon/torch_lit.glb',
    pack: 'kaykit_dungeon',
    fallbackKey: 'lantern',
  },
  kk_torch_mounted: {
    url: '/models/town_v2/kaykit_dungeon/torch_mounted.glb',
    pack: 'kaykit_dungeon',
    fallbackKey: 'lantern',
  },
  kk_chest_gold: {
    url: '/models/town_v2/kaykit_dungeon/chest_gold.glb',
    pack: 'kaykit_dungeon',
  },
  kk_chest: {
    url: '/models/town_v2/kaykit_dungeon/chest.glb',
    pack: 'kaykit_dungeon',
  },
  kk_keg: {
    url: '/models/town_v2/kaykit_dungeon/keg.glb',
    pack: 'kaykit_dungeon',
  },
  kk_keg_decorated: {
    url: '/models/town_v2/kaykit_dungeon/keg_decorated.glb',
    pack: 'kaykit_dungeon',
  },
  kk_barrel_large: {
    url: '/models/town_v2/kaykit_dungeon/barrel_large.glb',
    pack: 'kaykit_dungeon',
  },
  kk_barrel_large_decorated: {
    url: '/models/town_v2/kaykit_dungeon/barrel_large_decorated.glb',
    pack: 'kaykit_dungeon',
  },
  kk_barrel_small_stack: {
    url: '/models/town_v2/kaykit_dungeon/barrel_small_stack.glb',
    pack: 'kaykit_dungeon',
  },
  kk_box_large: {
    url: '/models/town_v2/kaykit_dungeon/box_large.glb',
    pack: 'kaykit_dungeon',
  },
  kk_box_small: {
    url: '/models/town_v2/kaykit_dungeon/box_small.glb',
    pack: 'kaykit_dungeon',
  },
  kk_box_stacked: {
    url: '/models/town_v2/kaykit_dungeon/box_stacked.glb',
    pack: 'kaykit_dungeon',
  },
  kk_coin_stack: {
    url: '/models/town_v2/kaykit_dungeon/coin_stack.glb',
    pack: 'kaykit_dungeon',
  },
  kk_rack_weapons: {
    url: '/models/town_v2/kaykit_dungeon/rack_weapons.glb',
    pack: 'kaykit_dungeon',
  },
  kk_sword_shield: {
    url: '/models/town_v2/kaykit_dungeon/sword_shield.glb',
    pack: 'kaykit_dungeon',
  },
  kk_crates_stacked: {
    url: '/models/town_v2/kaykit_dungeon/crates_stacked.glb',
    pack: 'kaykit_dungeon',
  },
  kk_table_medium: {
    url: '/models/town_v2/kaykit_dungeon/table_medium.glb',
    pack: 'kaykit_dungeon',
  },
  kk_table_medium_decorated: {
    url: '/models/town_v2/kaykit_dungeon/table_medium_decorated.glb',
    pack: 'kaykit_dungeon',
  },
  kk_table_small_decorated: {
    url: '/models/town_v2/kaykit_dungeon/table_small_decorated.glb',
    pack: 'kaykit_dungeon',
  },
  kk_stool: {
    url: '/models/town_v2/kaykit_dungeon/stool.glb',
    pack: 'kaykit_dungeon',
  },
  kk_bench: {
    url: '/models/town_v2/kaykit_dungeon/bench.glb',
    pack: 'kaykit_dungeon',
  },
  kk_banner_red: {
    url: '/models/town_v2/kaykit_dungeon/banner_red.glb',
    pack: 'kaykit_dungeon',
    fallbackKey: 'banner',
  },
  kk_banner_blue: {
    url: '/models/town_v2/kaykit_dungeon/banner_blue.glb',
    pack: 'kaykit_dungeon',
    fallbackKey: 'banner',
  },
  kk_banner_yellow: {
    url: '/models/town_v2/kaykit_dungeon/banner_yellow.glb',
    pack: 'kaykit_dungeon',
    fallbackKey: 'banner',
  },
  kk_banner_shield_red: {
    url: '/models/town_v2/kaykit_dungeon/banner_shield_red.glb',
    pack: 'kaykit_dungeon',
    fallbackKey: 'banner',
  },
  kk_banner_shield_blue: {
    url: '/models/town_v2/kaykit_dungeon/banner_shield_blue.glb',
    pack: 'kaykit_dungeon',
    fallbackKey: 'banner',
  },
  kk_bottle_a_brown: {
    url: '/models/town_v2/kaykit_dungeon/bottle_A_brown.glb',
    pack: 'kaykit_dungeon',
  },
  kk_bottle_a_green: {
    url: '/models/town_v2/kaykit_dungeon/bottle_A_green.glb',
    pack: 'kaykit_dungeon',
  },
  kk_candle_triple: {
    url: '/models/town_v2/kaykit_dungeon/candle_triple.glb',
    pack: 'kaykit_dungeon',
  },
  kk_wall_broken: {
    url: '/models/town_v2/kaykit_dungeon/wall_broken.glb',
    pack: 'kaykit_dungeon',
    fallbackKey: 'cwall_half',
  },
  kk_stairs_wide: {
    url: '/models/town_v2/kaykit_dungeon/stairs_wide.glb',
    pack: 'kaykit_dungeon',
    fallbackKey: 'cstairs',
  },

  // 3. Kenney Survival Kit (https://kenney.nl/assets/survival-kit)
  ks_structure_wood: {
    url: '/models/town_v2/kenney_survival/structure.glb',
    pack: 'kenney_survival',
    fallbackKey: 'wall_wood',
  },
  ks_structure_roof: {
    url: '/models/town_v2/kenney_survival/structure-roof.glb',
    pack: 'kenney_survival',
    fallbackKey: 'roof',
  },
  ks_workbench_anvil: {
    url: '/models/town_v2/kenney_survival/workbench-anvil.glb',
    pack: 'kenney_survival',
  },
  ks_workbench_grind: {
    url: '/models/town_v2/kenney_survival/workbench-grind.glb',
    pack: 'kenney_survival',
  },
  ks_tent_canvas: {
    url: '/models/town_v2/kenney_survival/tent-canvas.glb',
    pack: 'kenney_survival',
    fallbackKey: 'stall_g',
  },
  ks_campfire_pit: {
    url: '/models/town_v2/kenney_survival/campfire-pit.glb',
    pack: 'kenney_survival',
    fallbackKey: 'campfire',
  },
  ks_resource_iron: {
    url: '/models/town_v2/kenney_survival/resource-stone.glb',
    pack: 'kenney_survival',
    fallbackKey: 'rock_c',
  },
  ks_chest: {
    url: '/models/town_v2/kenney_survival/chest.glb',
    pack: 'kenney_survival',
  },
  ks_resource_wood: {
    url: '/models/town_v2/kenney_survival/resource-wood.glb',
    pack: 'kenney_survival',
    fallbackKey: 'log_stack',
  },
  ks_barrel: {
    url: '/models/town_v2/kenney_survival/barrel.glb',
    pack: 'kenney_survival',
  },
  ks_box: {
    url: '/models/town_v2/kenney_survival/box.glb',
    pack: 'kenney_survival',
  },
  ks_box_large: {
    url: '/models/town_v2/kenney_survival/box-large.glb',
    pack: 'kenney_survival',
  },
  ks_fence: {
    url: '/models/town_v2/kenney_survival/fence.glb',
    pack: 'kenney_survival',
    fallbackKey: 'hedge',
  },
  ks_signpost: {
    url: '/models/town_v2/kenney_survival/signpost.glb',
    pack: 'kenney_survival',
  },
  ks_patch_dirt: {
    // Survival kit names it patch-grass(-large); reads as trampled jungle floor.
    url: '/models/town_v2/kenney_survival/patch-grass-large.glb',
    pack: 'kenney_survival',
  },

  // 4. Kenney Nature Kit (CC0) — Whispering Jungle foliage (`public/models/cc0/kenney_nature/`)
  //    Fetched by scripts/fetch-kenney-cc0.mjs; every key falls back to the built-in
  //    Kenney-nature props already shipped under /models/props|trees when absent.
  kn_tree_oak: {
    url: '/models/cc0/kenney_nature/tree_oak.glb',
    pack: 'kenney_nature',
    fallbackKey: 'tree_oak',
  },
  kn_tree_detailed: {
    url: '/models/cc0/kenney_nature/tree_detailed.glb',
    pack: 'kenney_nature',
    fallbackKey: 'tree_detailed',
  },
  kn_plant_bush_large: {
    url: '/models/cc0/kenney_nature/plant_bushLarge.glb',
    pack: 'kenney_nature',
    fallbackKey: 'bush',
  },
  kn_plant_bush_small: {
    url: '/models/cc0/kenney_nature/plant_bushSmall.glb',
    pack: 'kenney_nature',
    fallbackKey: 'bush_sm',
  },
  kn_fern: {
    // Kenney Nature Kit has no literal fern.glb — plant_flatTall is the
    // closest slender understory silhouette.
    url: '/models/cc0/kenney_nature/plant_flatTall.glb',
    pack: 'kenney_nature',
    fallbackKey: 'bush',
  },
  kn_lily_large: {
    url: '/models/cc0/kenney_nature/lily_large.glb',
    pack: 'kenney_nature',
    fallbackKey: 'flower_purple',
  },
  kn_mushroom_red: {
    url: '/models/cc0/kenney_nature/mushroom_redGroup.glb',
    pack: 'kenney_nature',
    fallbackKey: 'bush_sm',
  },
  kn_log_stack: {
    url: '/models/cc0/kenney_nature/log_stack.glb',
    pack: 'kenney_nature',
    fallbackKey: 'log_stack',
  },
  kn_stump_round: {
    url: '/models/cc0/kenney_nature/stump_round.glb',
    pack: 'kenney_nature',
    fallbackKey: 'log_stack',
  },
  kn_rock_large_a: {
    url: '/models/cc0/kenney_nature/rock_largeA.glb',
    pack: 'kenney_nature',
    fallbackKey: 'rock_a',
  },
  kn_grass_large: {
    url: '/models/cc0/kenney_nature/grass_large.glb',
    pack: 'kenney_nature',
    fallbackKey: 'grass_large',
  },
  // 5. KayKit: Resource Bits (CC0 — public/models/cc0/kaykit_resources/)
  res_stone_ore: {
    url: '/models/cc0/kaykit_resources/res_stone_ore.glb',
    pack: 'kaykit_resources',
  },
  res_gold_ore: {
    url: '/models/cc0/kaykit_resources/res_gold_ore.glb',
    pack: 'kaykit_resources',
  },
  res_logs: {
    url: '/models/cc0/kaykit_resources/res_logs.glb',
    pack: 'kaykit_resources',
  },
  res_ingot_iron: {
    url: '/models/cc0/kaykit_resources/res_ingot_iron.glb',
    pack: 'kaykit_resources',
  },
  res_ingot_gold: {
    url: '/models/cc0/kaykit_resources/res_ingot_gold.glb',
    pack: 'kaykit_resources',
  },
  res_ingot_silver: {
    url: '/models/cc0/kaykit_resources/res_ingot_silver.glb',
    pack: 'kaykit_resources',
  },
  res_crate: {
    url: '/models/cc0/kaykit_resources/res_crate.glb',
    pack: 'kaykit_resources',
  },
  // 6. Poly Pizza Crystal Pack by iPoly3D (CC0 — public/models/cc0/crystals/)
  crys_runestone: {
    url: '/models/cc0/crystals/crys_runestone.glb',
    pack: 'crystals',
  },
  crys_sunstone: {
    url: '/models/cc0/crystals/crys_sunstone.glb',
    pack: 'crystals',
  },
  crys_frost: {
    url: '/models/cc0/crystals/crys_frost.glb',
    pack: 'crystals',
  },
  crys_astral: {
    url: '/models/cc0/crystals/crys_astral.glb',
    pack: 'crystals',
  },
  crys_shard: {
    url: '/models/cc0/crystals/crys_shard.glb',
    pack: 'crystals',
  },
  // 7. Quaternius resources via Poly Pizza (CC0 — public/models/cc0/poly_resources/)
  //    Flower Group (`hfPzQAedOe`), Mineral (`STixpWYaTd`) & Logs (`fei4I7FfrJ`), resized 512px WebP + meshopt.
  poly_flower_group: {
    url: '/models/cc0/poly_resources/flower_group.glb',
    pack: 'poly_resources',
  },
  poly_mineral_cluster: {
    url: '/models/cc0/poly_resources/mineral.glb',
    pack: 'poly_resources',
  },
  poly_logs: {
    url: '/models/cc0/poly_resources/logs.glb',
    pack: 'poly_resources',
  },
} as const satisfies Record<string, TownV2AssetEntry>

export type TownV2AssetKey = keyof typeof TOWN_V2_ASSETS

export const CHAR_URLS = {
  knight: '/models/kaykit/Knight.glb',
  barbarian: '/models/kaykit/Barbarian.glb',
  mage: '/models/kaykit/Mage.glb',
  ranger: '/models/kaykit/Ranger.glb',
  rogue: '/models/kaykit/Rogue.glb',
  rig_general: '/models/kaykit/Rig_Medium_General.glb',
  rig_movement: '/models/kaykit/Rig_Medium_MovementBasic.glb',
  animMelee: '/models/kaykit/Rig_Medium_CombatMelee.glb',
  animRanged: '/models/kaykit/Rig_Medium_CombatRanged.glb',
  goblin: '/models/kaykit/Skeleton_Minion.glb',
  chieftain: '/models/kaykit/Skeleton_Warrior.glb',
  moss_golem: '/models/kaykit/Skeleton_Mage.glb',
  stone_golem: '/models/kaykit/Skeleton_Rogue.glb',
  wyvern: '/models/quaternius/Dragon_Evolved.glb',
  rootwoken_skeleton: '/models/rootwoken/basic_skeleton.glb',
  rootwoken_swordsman: '/models/rootwoken/skeleton_swordsman.glb',
  bow: '/models/kaykit/weapons/bow_A_withString.gltf',
  blade: '/models/kaykit/weapons/sword_B.gltf',
  axe: '/models/kaykit/weapons/axe_A.gltf',
  staff: '/models/kaykit/weapons/staff_A.gltf',
  shield: '/models/kaykit/weapons/shield_A.gltf',
  // KayKit Fantasy Weapons Bits (CC0) — 25 distinct weapon & shield meshes
  wpn_sword_a: '/models/kaykit/weapons/sword_A.gltf',
  wpn_sword_b: '/models/kaykit/weapons/sword_B.gltf',
  wpn_sword_c: '/models/kaykit/weapons/sword_C.gltf',
  wpn_sword_d: '/models/kaykit/weapons/sword_D.gltf',
  wpn_sword_e: '/models/kaykit/weapons/sword_E.gltf',
  wpn_axe_a: '/models/kaykit/weapons/axe_A.gltf',
  wpn_axe_b: '/models/kaykit/weapons/axe_B.gltf',
  wpn_axe_c: '/models/kaykit/weapons/axe_C.gltf',
  wpn_hammer_a: '/models/kaykit/weapons/hammer_A.gltf',
  wpn_hammer_b: '/models/kaykit/weapons/hammer_B.gltf',
  wpn_hammer_c: '/models/kaykit/weapons/hammer_C.gltf',
  wpn_bow_a: '/models/kaykit/weapons/bow_A_withString.gltf',
  wpn_bow_b: '/models/kaykit/weapons/bow_B_withString.gltf',
  wpn_staff_a: '/models/kaykit/weapons/staff_A.gltf',
  wpn_staff_b: '/models/kaykit/weapons/staff_B.gltf',
  wpn_wand_a: '/models/kaykit/weapons/wand_A.gltf',
  wpn_dagger_a: '/models/kaykit/weapons/dagger_A.gltf',
  wpn_dagger_b: '/models/kaykit/weapons/dagger_B.gltf',
  wpn_spear_a: '/models/kaykit/weapons/spear_A.gltf',
  wpn_halberd: '/models/kaykit/weapons/halberd.gltf',
  wpn_fist_a: '/models/kaykit/weapons/fistweapon_A.gltf',
  wpn_fist_b: '/models/kaykit/weapons/fistweapon_B.gltf',
  wpn_shield_a: '/models/kaykit/weapons/shield_A.gltf',
  wpn_shield_b: '/models/kaykit/weapons/shield_B.gltf',
  wpn_shield_c: '/models/kaykit/weapons/shield_C.gltf',
} as const

export type CharAssetKey = keyof typeof CHAR_URLS

export {
  EXPANSION_MONSTERS,
  EXPANSION_PROPS,
  type ExpansionAnimMap,
  type ExpansionMonsterEntry,
  type ExpansionPropEntry,
} from './expansionManifest.generated'
