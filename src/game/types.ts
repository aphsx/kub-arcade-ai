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

export type WeaponModelKey = 'bow' | 'blade' | 'axe' | 'staff'
export type OffhandModelKey = 'shield' | 'quiver' | 'tome'
export type ClassId = 'knight' | 'barbarian' | 'mage' | 'ranger' | 'rogue'
export type MaterialKey = 'wood' | 'iron' | 'rune' | 'mythril' | 'seal' | 'core'
export type ResourceKind = 'wood' | 'iron' | 'rune' | 'mythril'
export type EnemyType = 'goblin' | 'chieftain' | 'moss_golem' | 'stone_golem' | 'wyvern'
export type StatKey = 'str' | 'agi' | 'luk'
export type ModalId = 'forge' | 'inventory' | 'market' | 'atlas' | 'storage' | null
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
  stackable: boolean
  maxStack: number
  healAmount: number
  matKey: MaterialKey | null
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
}

export type EquipmentState = Record<EquipmentSlotId, ItemInstance | null>

export interface ProjectileStyle {
  color: number
  speed: number
  size: number
  shape: 'slash' | 'axe' | 'orb' | 'arrow' | 'dagger'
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
    luk: number
    maxHp: number
    baseDef: number
  }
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
  cost: Record<'gold' | 'wood' | 'iron' | 'rune' | 'mythril' | 'core', number>
  type: 'seal' | 'weapon'
  baseAtk?: number
  baseCrit?: number
  bowColor?: number
  multishot?: number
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
}

export interface PlayerStats {
  str: number
  agi: number
  luk: number
}

export interface ComputedStats {
  atk: number
  def: number
  maxHp: number
  crit: number
  spd: number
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
  kind: 'water' | 'sway' | 'flame' | 'float'
  phase?: number
  baseY?: number
}

export interface ResourceNode {
  id: string
  kind: ResourceKind
  x: number
  z: number
  hp: number
  maxHp: number
  mesh: THREE.Group
  alive: boolean
  respawn: number
  isEvent: boolean
}

export interface TreasureChest {
  id: string
  x: number
  z: number
  mesh: THREE.Group
  lid: THREE.Mesh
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
  /** Flying enemies ignore river and small ground obstacles */
  flying: boolean
  aiState: EnemyAiState
  patrolTx: number
  patrolTz: number
  think: number
  atkCd: number
  specialCd: number
  recoverTimer: number
  pendingAtk: PendingEnemyAttack | null
  /** Knockback velocity applied by player melee hits */
  kbX: number
  kbZ: number
  /** Boss phase (1 = normal, 2 = enraged <= 50% HP) */
  phase: 1 | 2
  /** Whether spawned by a temporary world event (should not respawn forever) */
  isEvent?: boolean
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

export interface GameState {
  started: boolean
  paused: boolean
  classId: ClassId
  playerName: string
  level: number
  xp: number
  xpNext: number
  statPts: number
  stats: PlayerStats
  baseMaxHp: number
  baseDef: number
  hp: number
  maxHp: number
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
  marketTab: MarketTab
  marketFocusUid: string | null
  marketFilter: MarketFilter
  marketListings: MarketListing[]
  buyOrders: BuyOrder[]
  marketHistory: MarketHistoryEntry[]
  questIndex: number
  questCounts: QuestCounts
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
  assetsReady: boolean
  assetStatusText: string
  activeModal: ModalId
  classId: ClassId
  playerName: string
  level: number
  xp: number
  xpNext: number
  statPts: number
  stats: PlayerStats
  computedStats: ComputedStats
  hp: number
  maxHp: number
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
  marketTab: MarketTab
  marketFocusUid: string | null
  marketFilter: MarketFilter
  marketListings: MarketListing[]
  buyOrders: BuyOrder[]
  marketHistory: MarketHistoryEntry[]
  questIndex: number
  questCounts: QuestCounts
  currentZone: ZoneDefinition
  activeEvent: WorldEventInfo | null
  bossInfo: { name: string; hp: number; maxHp: number } | null
  feed: FeedEntry[]
  revision: number
}
