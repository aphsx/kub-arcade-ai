import type * as THREE from 'three'

export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'mythic'

export type EquipmentSlotId =
  | 'head'
  | 'cloak'
  | 'weapon'
  | 'body'
  | 'offhand'
  | 'accessory'

export type ItemCategory =
  | 'weapon'
  | 'armor'
  | 'offhand'
  | 'accessory'
  | 'consumable'
  | 'goods'

export type WeaponModelKey =
  | 'bow'
  | 'blade'
  | 'axe'
  | 'staff'
  | 'dagger'
  | 'hammer'
  | 'polearm'
  | 'wand'
  | 'fist'
export type OffhandModelKey = 'shield' | 'quiver' | 'tome'
/** `barbarian` and `rogue` are the saved ids of the Berserker and the Assassin. */
export type ClassId = 'knight' | 'barbarian' | 'mage' | 'ranger' | 'rogue' | 'summoner'
export type MaterialKey =
  | 'wood'
  | 'iron'
  | 'rune'
  | 'mythril'
  | 'seal'
  | 'core'
  | 'arcaneDust'
  | 'reforgeShards'
  | 'stabilizer'
  | 'blessedStabilizer'
  | 'dragonwardScroll'
  | 'riftKey'
  | 'astralOre'
  | 'herb'
  | 'coral'
  | 'sunstone'
  | 'frostcrystal'
  | 'cardExtractor'
  | 'corruptionOrb'
  | 'huntContract'
  | 'dragonwardShard'
  | 'pureOre'
  | 'pristineOre'
  | 'alloyIron'
  | 'alloyRunesteel'
  | 'alloySunMythril'
  | 'alloyDragonfrost'
  | 'alloyAstralVoid'

export type OreGrade = 'normal' | 'pure' | 'pristine'
export type ForgeArchetype = 'blade' | 'axe' | 'dagger' | 'bow' | 'staff'
export type AlloyKey =
  | 'alloyIron'
  | 'alloyRunesteel'
  | 'alloySunMythril'
  | 'alloyDragonfrost'
  | 'alloyAstralVoid'
export type CraftedCoreKey = 'coral' | 'sunstone' | 'frostcrystal' | 'core' | 'astralOre'

export interface CraftedImplicit {
  coreKey: CraftedCoreKey
  label: string
}

export interface ForgeMasteryEntry {
  level: number
  xp: number
}

export type ForgeMasteryState = Record<ForgeArchetype, ForgeMasteryEntry>
export type ResourceKind =
  | 'wood'
  | 'iron'
  | 'rune'
  | 'mythril'
  | 'astralOre'
  | 'herb'
  | 'coral'
  | 'sunstone'
  | 'frostcrystal'
  | 'cardExtractor'
export type EnemyType =
  | 'goblin'
  | 'goblin_archer'
  | 'forest_wolf'
  | 'chieftain'
  | 'warlord'
  | 'tideclaw_crab'
  | 'smuggler_marauder'
  | 'captain_dreadtide'
  | 'moss_golem'
  | 'jungle_spider'
  | 'rootwoken_skeleton'
  | 'rootwoken_warden'
  | 'dune_scorpion'
  | 'sunscarred_mummy'
  | 'pharaoh_colossus'
  | 'stone_golem'
  | 'crystal_stalker'
  | 'colossus'
  | 'frostfang_wolf'
  | 'glacial_yeti'
  | 'frostpeak_sovereign'
  | 'flame_drake'
  | 'ash_templar'
  | 'wyvern'
  | 'void_wraith'
  | 'blighted_knight'
  | 'abyssal_stalker'
export type StatKey = 'str' | 'agi' | 'int' | 'vit' | 'luk'
export type MasteryPerkKey = 'bossDmg' | 'critDmg' | 'poiseBreak' | 'goldFind'
export type ResourceType = 'mana' | 'rage' | 'energy'
export type ArmorSetId = 'ironcrag_sentinel' | 'whispering_arcanist' | 'shadowstalker' | 'dragonforged_sovereign'
export type StatusEffectKind = 'burn' | 'bleed' | 'freeze' | 'slow' | 'stun' | 'armor_break'
export type EliteAffixKind = 'vampiric' | 'fire_ring' | 'teleporter' | 'frost_aura'
export type MonsterCardId =
  | 'card_goblin_scout'
  | 'card_goblin_chieftain'
  | 'card_moss_golem'
  | 'card_ironcrag_golem'
  | 'card_obsidian_colossus'
  | 'card_elder_wyvern'
  | 'card_dreadtide'
  | 'card_pharaoh_colossus'
  | 'card_frostpeak_sovereign'
  | 'card_ash_templar'
  | 'card_abyssal_stalker'
  | 'card_goblin_miner'

export interface ItemAffix {
  id: string
  label: string
  tier: 1 | 2 | 3
  stat:
    | 'atkPct'
    | 'aspdPct'
    | 'critPct'
    | 'critDmgPct'
    | 'lifeLeechPct'
    | 'armorPenPct'
    | 'bossDmgPct'
    | 'moveSpdPct'
    | 'magicFindPct'
    | 'cdrPct'
    | 'vitFlat'
    | 'strFlat'
    | 'agiFlat'
    | 'intFlat'
  value: number
}

export interface ActiveStatusEffect {
  kind: StatusEffectKind
  remaining: number
  dps?: number
  magnitude?: number
}

export interface BountyEntry {
  id: string
  period: 'daily' | 'weekly'
  title: string
  target: number
  progress: number
  key: 'kills' | 'elites' | 'mines' | 'bosses' | 'rifts' | 'crafts'
  rewardGold: number
  rewardDust: number
  rewardRiftKey: number
  claimed: boolean
}

export interface ActiveRiftState {
  tier: number
  timeLeft: number
  maxTime: number
  mutators: string[]
  kills: number
  targetKills: number
  guardianSpawned: boolean
  completed: boolean
  juiced?: boolean
  pushedDeeper?: boolean
  waveTimer?: number
  meteorTimer?: number
  arenaX?: number
  arenaZ?: number
  arenaRadius?: number
  portalsSpawned?: boolean
  unbankedGold?: number
  unbankedDust?: number
  unbankedShards?: number
  unbankedItems?: ItemInstance[]
}
export interface AbyssalImplicit {
  id: 'all_dmg' | 'extra_socket' | 'life_leech' | 'cdr' | 'boss_dmg'
  label: string
  value: number
}

export interface QuestObjective {
  id: string
  label: string
  kind:
    | 'discover_waystone'
    | 'kill_zone_mobs'
    | 'kill_enemy'
    | 'harvest_mat'
    | 'clear_rift'
    | 'extract_astral'
    | 'craft_item'
    | 'salvage_item'
    | 'enhance_plus'
    | 'socket_card'
    | 'reforge_item'
    | 'synthesize_card'
    | 'corrupt_item'
    | 'seal_archive'
    | 'extract_essence'
    | 'awaken_gear'
    | 'discover_location'
  targetKey?: string
  zoneId?: number
  target: number
  progress: number
}

export interface SagaQuestReward {
  gold?: number
  xp?: number
  statPts?: number
  mats?: Partial<Record<MaterialKey, number>>
  rareGearRoll?: boolean
}

export interface SagaQuestDef {
  id: string
  layer: 'main' | 'mastery' | 'discovery'
  actNumber?: number
  title: string
  summary: string
  zoneId: number
  recLevel: number
  prerequisiteId?: string
  objectives: Omit<QuestObjective, 'progress'>[]
  rewards: SagaQuestReward
}

export interface ActiveQuestProgress {
  id: string
  objectives: QuestObjective[]
  completed: boolean
  claimed: boolean
}

export interface AffixEssence {
  id: string
  affix: ItemAffix
  sourceName: string
  createdAt: number
}

export interface HuntContractOffer {
  id: string
  title: string
  zoneId: number
  recLevel: number
  tier: number
  spawnTypes: EnemyType[]
  targetNames: string
  goldFee: number
  juiceMat: MaterialKey
  juiceQty: number
  juiceLabel: string
  rewardsPreview: string
}

export interface ActiveHuntContract {
  id: string
  title: string
  zoneId: number
  targetX: number
  targetZ: number
  targetNames: string
  totalTargets: number
  slainTargets: number
  enemyIds: string[]
  completed: boolean
  claimed: boolean
  tier: number
  juiced?: boolean
}

export interface QuestBannerEvent {
  id: string
  badge: string
  title: string
  subtitle?: string
  tone: 'gold' | 'cyan' | 'purple'
}

export interface QuestSystemState {
  quests: Record<string, ActiveQuestProgress>
  pinnedIds: string[]
  contractBoard: HuntContractOffer[]
  activeContract: ActiveHuntContract | null
  contractsCompleted: number
  discoveredLocations?: string[]
  compassEnabled: boolean
  lastBanner: QuestBannerEvent | null
}

export type ModalId =
  | 'forge'
  | 'alchemy'
  | 'inventory'
  | 'market'
  | 'atlas'
  | 'storage'
  | 'settings'
  | 'rift'
  | 'quests'
  | 'dev'
  | null

export type CameraMode = 'isometric' | 'third_person'

export interface DevCheatFlags {
  godMode: boolean
  noCooldown: boolean
  oneHitKill: boolean
  skillsInTown: boolean
  ghostMode: boolean
  revealMap: boolean
}
export type MarketTab = 'buy' | 'bids' | 'sell' | 'mine' | 'history'
export type MarketSort = 'price_asc' | 'price_desc' | 'rarity_desc'
export type MarketCurrency = 'KUB' | 'USDT'
export type ItemOrigin = 'starter' | 'farm' | 'craft' | 'market' | 'soulbound'

export interface EquipmentSlotMeta {
  id: EquipmentSlotId
  label: string
  th: string
  icon: string
}

export interface ItemTemplate {
  templateId: string
  name: string
  slot: EquipmentSlotId | null
  category: ItemCategory
  rarity: Rarity
  w: number
  h: number
  icon: string
  iconUrl?: string | null
  desc: string
  tradable: boolean
  suggestPrice: number
  visualColor: number
  emissiveColor: number
  baseAtk: number
  baseDef: number
  baseHp: number
  baseCrit: number
  baseSpd: number
  multishot: number
  weaponModel: WeaponModelKey | null
  weaponScale: number
  offhandModel: OffhandModelKey | null
  /** Optional specific KayKit 3D mesh key (e.g. 'wpn_sword_e', 'wpn_shield_c') overriding default archetype mesh */
  meshKey?: string | null
  stackable: boolean
  maxStack: number
  healAmount: number
  matKey: MaterialKey | null
  reqLevel?: number
}

export interface ItemInstance extends ItemTemplate {
  uid: string
  qty: number
  plus: number
  gx: number
  gy: number
  rotated: boolean
  bowColor?: number
  /** Provenance: starter/soulbound cannot be listed for KUB; farm/craft/market (when tradable) can. */
  origin?: ItemOrigin
  /** Itemization 2.0: Base Quality roll (85..115, default 100) */
  quality?: number
  /** Itemization 2.0: Procedural Prefixes/Suffixes */
  affixes?: ItemAffix[]
  /** Itemization 2.0: Socket count (0..2) */
  sockets?: number
  /** Itemization 2.0: Socketed Monster Soul Cards */
  socketedCards?: MonsterCardId[]
  /** Itemization 2.0: Durability (0..100, at 0 stats halve until repaired) */
  durability?: number
  maxDurability?: number
  /** Itemization 2.0: Armor Set ID */
  setId?: ArmorSetId
  /** Itemization 2.0: Mythic unique build-defining passive */
  mythicPassive?: string
  /** Itemization 2.0: Unextracted Zone 5 material flag */
  unextractedZone5?: boolean
  /** Itemization 2.0: Card ID when this item is a Monster Soul Card */
  cardId?: MonsterCardId
  /** Itemization 2.0: Prevents accidental Salvage-All, Essence Extraction, Archive Sealing, Awakening, or Corruption */
  locked?: boolean
  /** Itemization 2.0: Duplicate Awakening tier (0..3 -> +6% / +12% / +18% base ATK/DEF/HP) */
  awakeningStars?: number
  /** Itemization 2.0: Permanently corrupted via Abyssal Corruption Orb */
  corrupted?: boolean
  /** Itemization 2.0: Cracked/bricked from failed Abyssal Corruption */
  bricked?: boolean
  /** Itemization 2.0: Unique implicit gained from Abyssal Corruption jackpot */
  abyssalImplicit?: AbyssalImplicit
  /** Artisan Modular Forging 2.0: Zone/Boss Core implicit */
  craftedImplicit?: CraftedImplicit
  /** Artisan Modular Forging 2.0: Maker's Mark stamped on Quality >= 112% */
  forgerName?: string
  /** Artisan Modular Forging 2.0: Modular forged tier (1..5) for salvage return */
  forgedTier?: number
  /** Artisan Modular Forging 2.0: Modular weapon archetype */
  forgedArchetype?: ForgeArchetype
  /** 3-Grade Mining: Ore grade catalyst used or rolled */
  oreGrade?: OreGrade
}

export type EquipmentState = Record<EquipmentSlotId, ItemInstance | null>

export interface ProjectileStyle {
  color: number
  speed: number
  size: number
  shape: 'slash' | 'axe' | 'orb' | 'arrow' | 'dagger'
  /** Builds the projectile's own body, facing `yaw`, instead of the plain shape */
  mesh?: (yaw: number) => THREE.Mesh
  onHit?: ProjectileEntity['onHit']
  /** Foes it passes through before it stops */
  pierce?: number
  /** Its own shot sound; otherwise it follows the weapon */
  sound?: import('@/game/audio/bank').SoundId
}

export interface ClassDefinition {
  id: ClassId
  name: string
  thTitle: string
  role: string
  color: string
  accentHex: number
  modelKey: ClassId
  defaultName: string
  desc: string
  baseStats: {
    str: number
    agi: number
    int: number
    vit: number
    luk: number
    maxHp: number
    baseDef: number
  }
  resourceType?: ResourceType
  projectileStyle: ProjectileStyle
  starterEquipment: Record<EquipmentSlotId, string | null>
  starterPack: string[]
}

export interface ZoneDefinition {
  id: number
  name: string
  th: string
  hint: string
  color: string
  mapColor: string
  spawn: { x: number; z: number }
  tier: string
  desc: string
}

export interface RoadRect {
  x: number
  z: number
  w: number
  h: number
  rot: number
}

export interface BridgeSpec {
  x: number
  z: number
  rot: number
  style: 'stone' | 'wood'
}

export interface RiverPoint {
  x: number
  z: number
  nx: number
  nz: number
  hw: number
  hwL: number
  hwR: number
  len: number
}

export interface QuestDefinition {
  id: string
  title: string
  target: number
  key: keyof QuestCounts
  rewardGold: number
  rewardXp: number
  rewardKub: number
  rewardSeal: number
  zoneId: number
  hint: string
}

export interface QuestCounts {
  goblinKills: number
  enhances: number
  runesMined: number
  mythrilMined: number
  marketListed: number
  bossKills: number
}

export interface ForgeRecipe {
  id: string
  name: string
  desc: string
  rarity: Rarity
  tradable: boolean
  cost: Partial<Record<'gold' | MaterialKey, number>> & {
    gold: number
    wood: number
    iron: number
    rune: number
    mythril: number
    core: number
  }
  type: 'seal' | 'weapon' | 'armor' | 'consumable' | 'material'
  templateId?: string
  classId?: ClassId
  tier?: 1 | 2 | 3 | 4
  baseAtk?: number
  baseCrit?: number
  bowColor?: number
  multishot?: number
  matOutput?: { key: MaterialKey; qty: number }
}

export interface MarketListing {
  id: string
  seller: string
  sellerAddress?: string
  sellerClass?: string
  /** Price set freely by seller (supports micro-prices down to 0.0000001 KUB / 0.000001 USDT). */
  price: number
  currency?: MarketCurrency
  suggest: number
  isMine: boolean
  listedAt?: number
  createdAt?: number
  item: ItemInstance
  name?: string
}

/** P2P Buy Order (ตั้งรับซื้อ): buyer declares item + KUB/USDT price they're willing to pay. */
export interface BuyOrder {
  id: string
  buyer: string
  buyerAddress?: string
  templateId: string
  itemName: string
  rarity: Rarity
  qty: number
  /** Total price offered by buyer. */
  priceKub: number
  currency?: MarketCurrency
  isMine?: boolean
  createdAt: number
}

export interface MarketHistoryEntry {
  id: string
  type: 'BUY' | 'SELL' | 'BID'
  name: string
  counterparty: string
  amount: number
  currency?: MarketCurrency
  time: string
  txHash?: string
}

export interface MarketFilter {
  query: string
  category: 'all' | ItemCategory
  rarity: 'all' | Rarity
  sort: MarketSort
}

export interface PlayerMaterials {
  wood: number
  iron: number
  rune: number
  mythril: number
  seal: number
  core: number
  arcaneDust: number
  reforgeShards: number
  stabilizer: number
  blessedStabilizer: number
  dragonwardScroll: number
  riftKey: number
  astralOre: number
  herb?: number
  coral?: number
  sunstone?: number
  frostcrystal?: number
  cardExtractor?: number
  corruptionOrb?: number
  huntContract?: number
  dragonwardShard?: number
  pureOre?: number
  pristineOre?: number
  alloyIron?: number
  alloyRunesteel?: number
  alloySunMythril?: number
  alloyDragonfrost?: number
  alloyAstralVoid?: number
}

export interface PlayerStats {
  str: number
  agi: number
  int: number
  vit: number
  luk: number
}

export interface ComputedStats {
  atk: number
  def: number
  maxHp: number
  crit: number
  critDmg: number
  spd: number
  aps: number
  armorPen: number
  lifeLeech: number
  bossDmg: number
  magicFind: number
  cdr: number
  maxResource: number
  resourceRegen: number
  hasWeaponMastery: boolean
  activeSetBonuses: string[]
  normalMobDmg?: number
  hpRegenPct?: number
  kbResistPct?: number
  poiseBreakPct?: number
  skillDmgPct?: number
}

export interface ExtractedItemStats {
  atk: number
  def: number
  maxHp: number
  crit: number
  spd: number
  multishot: number
  heal: number
}

export interface WorldEventInfo {
  zoneId: number
  name: string
  x: number
  z: number
  timeLeft: number
}

export interface ActiveWorldEvent extends WorldEventInfo {
  beamMesh: THREE.Mesh
  nodes: ResourceNode[]
  chest: TreasureChest
}

export interface WorldObstacle {
  x: number
  z: number
  r: number
}

export interface AnimatedProp {
  mesh: THREE.Object3D
  kind: 'water' | 'sway' | 'flame' | 'float' | 'rune' | 'light' | 'embers' | 'spores'
  phase?: number
  baseY?: number
}

export interface ResourceNode {
  id: string
  kind: ResourceKind
  x: number
  z: number
  anchorX: number
  anchorZ: number
  hp: number
  maxHp: number
  grade: OreGrade
  hitsLeft: number
  hitsRequired: number
  hitCount: number
  weakSpotTimer: number
  midBurstDone: boolean
  isStarterNode?: boolean
  isSurgeNode?: boolean
  /** Harvest site this node belongs to (data/harvestSites.ts); respawns hop between its slots. */
  siteId?: string
  slotIndex?: number
  siteBand?: 'starter' | 'outer' | 'mid' | 'deep'
  wobbleTimer: number
  auraMesh?: THREE.Object3D | null
  mesh: THREE.Group
  alive: boolean
  respawn: number
  isEvent: boolean
}

export interface ZoneVeinSurgeState {
  zoneId: number
  zoneName: string
  timeLeft: number
}

export interface NearbyNodeTargetInfo {
  id: string
  kind: ResourceKind
  label: string
  grade: OreGrade
  hitsDone: number
  hitsRequired: number
  weakSpotActive: boolean
}

export interface TreasureChest {
  id: string
  x: number
  z: number
  mesh: THREE.Group
  lid: THREE.Object3D
  opened: boolean
  respawn: number
  gold: number
  isEvent: boolean
}

export interface AnimController {
  actions: Record<string, THREE.AnimationAction>
  mixer: THREE.AnimationMixer
  tick: (dt: number) => void
  locked: () => boolean
  current: () => string
  play: (
    name: string,
    opts?: { force?: boolean; loop?: boolean; lock?: number; speed?: number },
  ) => boolean
}

export type EnemyAiState = 'patrol' | 'chase' | 'attack' | 'windup' | 'recover' | 'return'

export type EnemyRole = 'skirmisher' | 'bruiser' | 'caster' | 'boss'

export interface PendingEnemyAttack {
  kind: 'melee' | 'ranged' | 'slam' | 'breath' | 'meteor' | 'gust'
  timer: number
  maxTimer: number
  dirX: number
  dirZ: number
  range: number
  dmg: number
  /** Optional ground telegraph mesh cleaned up when attack resolves or enemy dies */
  telegraph?: THREE.Object3D | null
}

export interface EnemyEntity {
  id: string
  type: EnemyType
  role: EnemyRole
  name: string
  x: number
  z: number
  homeX: number
  homeZ: number
  hp: number
  maxHp: number
  def: number
  dmg: number
  speed: number
  xp: number
  gold: number
  /** Physical body radius (matches model footprint) */
  r: number
  /** Attack engagement distance (center-to-center) */
  range: number
  /** Preferred stand-off range for ranged casters (0 for melee) */
  preferredRange: number
  /** Spot player distance */
  vision: number
  /** Max chase distance from home before returning */
  leash: number
  patrolR: number
  /** Seconds before melee/ranged hit actually connects (dodge window) */
  windup: number
  /** Cooldown between basic attacks */
  atkInterval: number
  /** Resistance to hit-flinch & knockback (0 = flinches easily, 1 = immune) */
  poise: number
  /** Breakable Poise gauge (regular 40-100, bruiser/elite 120-220, boss 240-600) */
  maxPoise: number
  poiseCurrent: number
  poiseBrokenTimer: number
  poiseRegenDelay: number
  /** Accumulated DoT display timers for readable floating status numbers */
  dotFloatAcc?: number
  dotBurnAcc?: number
  dotBleedAcc?: number
  /** Flying enemies ignore river and small ground obstacles */
  flying: boolean
  aiState: EnemyAiState
  patrolTx: number
  patrolTz: number
  think: number
  avoidSide?: 1 | -1
  avoidTimer?: number
  stuckTimer?: number
  atkCd: number
  specialCd: number
  recoverTimer: number
  pendingAtk: PendingEnemyAttack | null
  /** Knockback velocity applied by player melee hits */
  kbX: number
  kbZ: number
  /** Boss phase (1 = normal, 2 = flight/meteor, 3 = enraged <= 30% HP) */
  phase: 1 | 2 | 3
  /** Elite monster modifiers */
  isElite?: boolean
  eliteAffixes?: EliteAffixKind[]
  eliteAffixCd?: number
  archetypeCd?: number
  /** Smooth animated dash/charge/burrow motion (replaces instant teleports) */
  motion?: {
    kind: 'charge' | 'pounce' | 'flank' | 'burrow' | 'phase_glide'
    startX: number
    startZ: number
    targetX: number
    targetZ: number
    windupLeft: number
    elapsed: number
    duration: number
    jumpHeight: number
    burrowDepth: number
    trailColor: number
    trailAcc: number
  } | null
  /** Active status effects (Burn, Bleed, Freeze, Slow, Stun, Armor Break) */
  statuses?: ActiveStatusEffect[]
  /** Whether spawned by a temporary world event or rift */
  isEvent?: boolean
  isRift?: boolean
  /**
   * Where this enemy came from. 'director' = rolled by EncounterDirector while walking
   * unexplored ground; those never respawn (docs/world/exploration-design.md 5.2).
   * Undefined = authored/static camp (respawns with its pack).
   */
  source?: 'camp' | 'director'
  /** The authored/planned post this monster fills; dead ones return with their pack (PackRespawner). */
  spawn?: import('@/game/data/zones').FrontierEnemySpawn
  /** Current waypoint of `spawn.route` */
  routeI?: number
  /** Seconds left standing at a waypoint */
  restT?: number
  mesh: THREE.Group
  dead?: boolean
  despawnIn?: number
}

export interface ProjectileEntity {
  mesh: THREE.Mesh
  vx: number
  vz: number
  life: number
  ax: number
  az: number
  owner: 'player' | 'enemy'
  dmg: number
  radius: number
  color?: number
  /** Remaining enemy pierces (0 = stops on first hit) */
  pierceLeft?: number
  hitEnemyIds?: Set<string>
  /** Explosive AoE splash radius on impact */
  splashRadius?: number
  /** Status applied on hit/splash */
  inflictStatus?: StatusEffectKind
  forceCrit?: boolean
  /** Damage multiplier for this particular enemy, asked once per hit */
  dmgScale?: (e: EnemyEntity) => number
  /** Turns back to the player after `turnIn` seconds and hits again on the way */
  returning?: { turnIn: number; turned: boolean }
  /** The mesh points along its own +Z, so it is steered by rotation.y */
  faceYaw?: boolean
  /** Poise damage dealt on hit */
  poiseDmg?: number
  /** Runs after each enemy it hits, at the point of contact */
  onHit?: (e: EnemyEntity, x: number, z: number) => void
}

export interface AoeWarning {
  x: number
  z: number
  r: number
  timer: number
  maxTimer: number
  dmg: number
  mesh: THREE.Object3D
  /** Ground ring vs dragon fire-breath cone */
  kind?: 'ring' | 'breath'
  /** Optional inner fill mesh for telegraph progress */
  fillMesh?: THREE.Mesh
  /** Knockback impulse applied to player if hit */
  knockback?: number
  /** Floating label on hit */
  hitLabel?: string
  /** Color for explosion particles */
  fxColor?: number
  fromX?: number
  fromZ?: number
  fromY?: number
  dirX?: number
  dirZ?: number
  length?: number
  emitAcc?: number
  /** Source enemy id so telegraph can be cancelled if non-persistent caster dies */
  sourceId?: string
}

export interface ParticleEntity {
  mesh: THREE.Mesh
  vx: number
  vy: number
  vz: number
  life: number
}

export type WorldDropKind = 'gold' | 'hp_orb' | 'item'

export interface WorldDropEntity {
  id: string
  kind: WorldDropKind
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  /** Gold amount or HP heal amount */
  amount?: number
  /** Equipment/consumable/goods instance for 'item' drops */
  item?: ItemInstance
  mesh: THREE.Group
  age: number
  maxAge: number
  /** Throttle full-bag warning per drop */
  nextWarnAt?: number
}

export type WorldPoiKind = 'landmark' | 'interact'

/** Proximity world POI — not a permanent floating nameplate. */
export interface WorldLabelEntry {
  id: string
  kind: WorldPoiKind
  title: string
  /** Verb shown in the close-range prompt, e.g. "เปิดร้าน" */
  action: string
  /** Key shown on the prompt; E activates nearest interact */
  hotkey: string
  pos: THREE.Vector3
  /** XZ anchor used for proximity/activate distance (defaults to `pos`). */
  interactPos?: THREE.Vector3 | null
  /** Full prompt / activate range (XZ) */
  radius: number
  /** Soft marker / landmark fade-in range (XZ) */
  softRadius: number
  onInteract: (() => void) | null
  /** Optional 3D root group that can be clicked directly on the canvas to trigger onInteract. */
  hitRoot?: THREE.Object3D | null
  /** Max player distance allowed when clicking the 3D building directly. */
  clickRadius?: number
  el?: HTMLButtonElement
  /** Runtime: hysteresis so prompts don't flicker */
  showLevel?: 0 | 1 | 2
}

export interface FeedEntry {
  id: string
  msg: string
  colorClass: string
}

export interface MapLayerFlags {
  resources: boolean
  enemies: boolean
  waypoints: boolean
}

export interface MapViewTransform {
  zoom: number
  panX: number
  panY: number
}

export interface GameState {
  started: boolean
  paused: boolean
  classId: ClassId
  playerName: string
  level: number
  masteryLevel: number
  xp: number
  xpNext: number
  statPts: number
  stats: PlayerStats
  baseMaxHp: number
  baseDef: number
  hp: number
  maxHp: number
  resource: number
  maxResource: number
  resourceType: ResourceType
  comboPoints: number
  /** Second-press label of the E skill while it is up (Sunwall, Shadow Swap) */
  skillRecast: 'BURST' | 'SWAP' | 'ERUPT' | null
  /** Living Nimbi foxes, shown on the Summoner's Q */
  summonCount: number
  skillCds: [number, number, number]
  skillMaxCds: [number, number, number]
  shieldHp: number
  shieldTime: number
  stealthTime: number
  warCryTime: number
  /** Seconds of Berserk left (full rage meter) */
  berserkTime: number
  foodBuffTime: number
  foodBuffType: 'atk' | 'hp' | null
  oilBuffTime?: number
  oilBuffType?: 'flame' | 'bleed' | 'frost' | 'whetstone' | null
  potionCd?: number
  potionMaxCd?: number
  rmbHeavyCd?: number
  rmbHeavyMaxCd?: number
  comboStep?: 0 | 1 | 2
  masteryPerks?: Partial<Record<MasteryPerkKey, number>>
  masteryPerkPoints?: number
  shrineBuffTime: number
  shrineBuffType: 'frenzy' | 'fortune' | 'aegis' | null
  activeRift: ActiveRiftState | null
  riftBestTier: number
  defeatedBosses: string[]
  /** Boss lair respawn deadlines (epoch ms) keyed by bossRespawnKey(); saved with the profile. */
  bossRespawnAt?: Record<string, number>
  gold: number
  /** Connected wallet address = player identity on KUB Chain. */
  walletAddress: string | null
  autoFire: boolean
  soundEnabled: boolean
  mats: PlayerMaterials
  equipment: EquipmentState
  equipped: ItemInstance
  gridItems: ItemInstance[]
  storageItems: ItemInstance[]
  storageLevel: number
  vaultGold: number
  restBuffTime: number
  homeRecallCd: number
  homeRecallMaxCd: number
  recallChannelTime: number
  recallChannelMax: number
  marketTab: MarketTab
  marketFocusUid: string | null
  marketFilter: MarketFilter
  marketListings: MarketListing[]
  buyOrders: BuyOrder[]
  marketHistory: MarketHistoryEntry[]
  questIndex: number
  questCounts: QuestCounts
  questSystem?: QuestSystemState
  /** Itemization 2.0: Permanent account-wide Relic Archive sealed entry IDs (templateId / cardId) */
  relicArchive?: string[]
  /** Itemization 2.0: Extracted T3 Affix Essences ready to imbue onto gear */
  affixEssences?: AffixEssence[]
  /** Artisan Modular Forging 2.0: 5-archetype Forge Mastery (Lv.1..50) */
  forgeMastery?: ForgeMasteryState
  /** Prospector Ring haste buff after harvesting (seconds remaining) */
  prospectorBuffTime?: number
  /** Active Gathering 2.5: Gathering Momentum streak (1..5, 30s) */
  gatherStreak?: number
  gatherStreakTime?: number
  /** Active Gathering 2.5: Rotating Zone Vein Surge (Z1..Z7) */
  veinSurge?: ZoneVeinSurgeState | null
  veinSurgeCooldown?: number
  /** Active Gathering 2.5: Compact target pill for nearby/struck resource node */
  nearbyNodeTarget?: NearbyNodeTargetInfo | null
  atlasPingPos?: { x: number; z: number; label: string } | null
  dashCd: number
  dashMaxCd: number
  dashTime: number
  fireCd: number
  invuln: number
  eventTimer: number
  activeEvent: ActiveWorldEvent | null
  bossActive: EnemyEntity | null
  dying: boolean
}

export interface GameUISnapshot {
  started: boolean
  paused: boolean
  previewReady: boolean
  assetsReady: boolean
  assetStatusText: string
  activeModal: ModalId
  classId: ClassId
  playerName: string
  level: number
  masteryLevel: number
  xp: number
  xpNext: number
  statPts: number
  stats: PlayerStats
  computedStats: ComputedStats
  hp: number
  maxHp: number
  resource: number
  maxResource: number
  resourceType: ResourceType
  comboPoints: number
  /** Second-press label of the E skill while it is up (Sunwall, Shadow Swap) */
  skillRecast: 'BURST' | 'SWAP' | 'ERUPT' | null
  /** Living Nimbi foxes, shown on the Summoner's Q */
  /** Seconds of Blood Howl fire waves left */
  howlTime: number
  berserkTime: number
  summonCount: number
  skillCds: [number, number, number]
  skillMaxCds: [number, number, number]
  shieldHp: number
  foodBuffTime: number
  foodBuffType: 'atk' | 'hp' | null
  oilBuffTime: number
  oilBuffType: 'flame' | 'bleed' | 'frost' | 'whetstone' | null
  potionCd: number
  potionMaxCd: number
  rmbHeavyCd: number
  rmbHeavyMaxCd: number
  comboStep: 0 | 1 | 2
  perfectDodgeBuff: number
  masteryPerks: Partial<Record<MasteryPerkKey, number>>
  masteryPerkPoints: number
  shrineBuffTime: number
  shrineBuffType: 'frenzy' | 'fortune' | 'aegis' | null
  activeRift: ActiveRiftState | null
  riftBestTier: number
  defeatedBosses: string[]
  discoveredWaystones: string[]
  roadSprintActive: boolean
  gold: number
  walletAddress: string | null
  autoFire: boolean
  soundEnabled: boolean
  mats: PlayerMaterials
  equipment: EquipmentState
  equipped: ItemInstance
  gridItems: ItemInstance[]
  storageItems: ItemInstance[]
  storageLevel: number
  vaultGold: number
  nearHome: boolean
  restBuffTime: number
  homeRecallCd: number
  homeRecallMaxCd: number
  recallChannelTime: number
  recallChannelMax: number
  marketTab: MarketTab
  marketFocusUid: string | null
  marketFilter: MarketFilter
  marketListings: MarketListing[]
  buyOrders: BuyOrder[]
  marketHistory: MarketHistoryEntry[]
  questIndex: number
  questCounts: QuestCounts
  questSystem?: QuestSystemState
  /** Itemization 2.0: Permanent account-wide Relic Archive sealed entry IDs (templateId / cardId) */
  relicArchive?: string[]
  /** Itemization 2.0: Extracted T3 Affix Essences ready to imbue onto gear */
  affixEssences?: AffixEssence[]
  /** Artisan Modular Forging 2.0: 5-archetype Forge Mastery (Lv.1..50) */
  forgeMastery?: ForgeMasteryState
  /** Prospector Ring haste buff after harvesting (seconds remaining) */
  prospectorBuffTime?: number
  /** Active Gathering 2.5: Gathering Momentum streak (1..5, 30s) */
  gatherStreak?: number
  gatherStreakTime?: number
  /** Active Gathering 2.5: Rotating Zone Vein Surge (Z1..Z7) */
  veinSurge?: ZoneVeinSurgeState | null
  veinSurgeCooldown?: number
  /** Active Gathering 2.5: Compact target pill for nearby/struck resource node */
  nearbyNodeTarget?: NearbyNodeTargetInfo | null
  atlasPingPos?: { x: number; z: number; label: string } | null
  playerX?: number
  playerZ?: number
  currentZone: ZoneDefinition
  activeEvent: WorldEventInfo | null
  bossInfo: {
    name: string
    hp: number
    maxHp: number
    poise: number
    maxPoise: number
    poiseBroken: boolean
  } | null
  feed: FeedEntry[]
  devCheats: DevCheatFlags
  cameraMode?: CameraMode
  revision: number
}
