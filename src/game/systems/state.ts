import { readSharedMarket } from '@/config/economy'
import { calcXpNext } from '@/game/combat/DamageFormula'
import { RESTING_RAGE } from '@/game/combat/rage'
import { CLASS_KITS } from '@/game/combat/SkillSystem'
import {
  CLASSES,
  createInitialBuyOrders,
  createInitialMarketListings,
  createItemInstance,
  ITEM_TEMPLATES,
} from '@/game/data/catalog'
import { computePlayerStats, getPlayerMaxHp } from '@/game/systems/stats'
import { addItemToGrid } from '@/game/systems/tetris'
import type {
  ClassId,
  EquipmentSlotId,
  EquipmentState,
  ForgeMasteryState,
  GameState,
  ItemInstance,
  PlayerMaterials,
} from '@/game/types'

export const UNARMED_WEAPON: ItemInstance = {
  uid: 'unarmed',
  templateId: 'unarmed',
  name: 'Bare Fists',
  slot: 'weapon',
  category: 'weapon',
  rarity: 'common',
  w: 1,
  h: 1,
  icon: '✊',
  desc: 'ต่อสู้ด้วยมือเปล่า',
  tradable: false,
  origin: 'starter',
  suggestPrice: 0,
  visualColor: 0x92400e,
  emissiveColor: 0x000000,
  baseAtk: 8,
  baseDef: 0,
  baseHp: 0,
  baseCrit: 0.05,
  baseSpd: 0,
  multishot: 1,
  weaponModel: null,
  weaponScale: 1,
  offhandModel: null,
  stackable: false,
  maxStack: 1,
  healAmount: 0,
  matKey: null,
  qty: 1,
  plus: 0,
  gx: 0,
  gy: 0,
  rotated: false,
  bowColor: 0x92400e,
  quality: 100,
  durability: 100,
  maxDurability: 100,
}

export function createEmptyMaterials(): PlayerMaterials {
  return {
    wood: 2,
    iron: 2,
    rune: 0,
    mythril: 0,
    seal: 0,
    core: 0,
    arcaneDust: 0,
    reforgeShards: 0,
    stabilizer: 0,
    blessedStabilizer: 0,
    dragonwardScroll: 0,
    riftKey: 1,
    astralOre: 0,
    herb: 0,
    coral: 0,
    sunstone: 0,
    frostcrystal: 0,
    cardExtractor: 0,
    corruptionOrb: 0,
    huntContract: 1,
    dragonwardShard: 0,
    pureOre: 0,
    pristineOre: 0,
    alloyIron: 0,
    alloyRunesteel: 0,
    alloySunMythril: 0,
    alloyDragonfrost: 0,
    alloyAstralVoid: 0,
  }
}

export function createDefaultForgeMastery(): ForgeMasteryState {
  return {
    blade: { level: 1, xp: 0 },
    axe: { level: 1, xp: 0 },
    dagger: { level: 1, xp: 0 },
    bow: { level: 1, xp: 0 },
    staff: { level: 1, xp: 0 },
  }
}

export function createEmptyEquipment(): EquipmentState {
  return {
    head: null,
    cloak: null,
    weapon: null,
    body: null,
    offhand: null,
    accessory: null,
  }
}

export function buildEquipmentForClass(classId: ClassId): EquipmentState {
  const cls = CLASSES[classId] || CLASSES.ranger
  const eq = createEmptyEquipment()
  for (const slotId of Object.keys(eq) as EquipmentSlotId[]) {
    const tplId = cls.starterEquipment[slotId]
    if (tplId && ITEM_TEMPLATES[tplId]) {
      const inst = createItemInstance(tplId, {
        tradable: false,
        origin: 'starter',
        quality: 100,
        durability: 100,
        maxDurability: 100,
      })
      if (inst) {
        inst.bowColor = inst.visualColor || 0x92400e
        eq[slotId] = inst
      }
    }
  }
  return eq
}

export function syncEquippedWeaponRef(state: GameState): void {
  state.equipped = state.equipment.weapon || UNARMED_WEAPON
}

export function applyClassSelection(
  state: GameState,
  classId: ClassId,
  resetPack = true,
  resetEquipment = resetPack,
): void {
  const cls = CLASSES[classId] || CLASSES.ranger
  const kit = CLASS_KITS[cls.id]
  state.classId = cls.id
  state.stats = {
    str: cls.baseStats.str,
    agi: cls.baseStats.agi,
    int: cls.baseStats.int,
    vit: cls.baseStats.vit,
    luk: cls.baseStats.luk,
  }
  state.baseMaxHp = cls.baseStats.maxHp
  state.baseDef = cls.baseStats.baseDef || 5
  state.resourceType = kit.resourceType
  state.skillMaxCds = [kit.skills[0].cooldown, kit.skills[1].cooldown, kit.skills[2].cooldown]
  state.skillCds = [0, 0, 0]
  state.comboPoints = 0
  state.mageCastCount = 0
  if (resetEquipment) {
    state.equipment = buildEquipmentForClass(cls.id)
    syncEquippedWeaponRef(state)
  }

  if (resetPack) {
    state.gridItems = []
    for (const tplId of cls.starterPack) {
      const inst = createItemInstance(tplId, { tradable: false, origin: 'starter' })
      if (inst) addItemToGrid(state.gridItems, inst)
    }
  }

  const computed = computePlayerStats(state)
  state.maxHp = getPlayerMaxHp(state)
  state.hp = state.maxHp
  state.maxResource = computed.maxResource
  state.resource = kit.resourceType === 'rage' ? RESTING_RAGE : computed.maxResource
  state.berserkTime = 0
}

const LAST_CLASS_KEY = 'vr_last_class'

/** Remembers the class picked on the start screen so the next visit opens on it. */
export function rememberClass(classId: ClassId): void {
  try {
    window.localStorage.setItem(LAST_CLASS_KEY, classId)
  } catch {
    // Storage blocked or full: the start screen falls back to the default class
  }
}

function readLastClass(): ClassId {
  try {
    const saved = window.localStorage.getItem(LAST_CLASS_KEY)
    if (saved && Object.hasOwn(CLASSES, saved)) return saved as ClassId
  } catch {
    // No window (SSR) or storage blocked
  }
  return 'ranger'
}

export function createInitialGameState(): GameState {
  const shared = readSharedMarket()
  const state: GameState = {
    started: false,
    paused: false,
    classId: 'ranger',
    playerName: CLASSES.ranger.defaultName,
    level: 1,
    masteryLevel: 0,
    xp: 0,
    xpNext: calcXpNext(1),
    statPts: 0,
    stats: { str: 8, agi: 14, int: 8, vit: 10, luk: 12 },
    baseMaxHp: 120,
    baseDef: 8,
    hp: 120,
    maxHp: 120,
    resource: 100,
    maxResource: 100,
    resourceType: 'energy',
    comboPoints: 0,
    skillRecast: null,
    summonCount: 0,
    skillCds: [0, 0, 0],
    skillMaxCds: [5, 9, 16],
    shieldHp: 0,
    shieldTime: 0,
    stealthTime: 0,
    warCryTime: 0,
    berserkTime: 0,
    mageCastCount: 0,
    foodBuffTime: 0,
    foodBuffType: null,
    oilBuffTime: 0,
    oilBuffType: null,
    potionCd: 0,
    potionMaxCd: 3,
    rmbHeavyCd: 0,
    rmbHeavyMaxCd: 2.2,
    comboStep: 0,
    masteryPerks: {},
    masteryPerkPoints: 0,
    shrineBuffTime: 0,
    shrineBuffType: null,
    activeRift: null,
    riftBestTier: 0,
    defeatedBosses: [],
    gold: 160,
    walletAddress: null,
    autoFire: false,
    soundEnabled: true,
    mats: createEmptyMaterials(),
    equipment: createEmptyEquipment(),
    equipped: UNARMED_WEAPON,
    gridItems: [],
    storageItems: [],
    storageLevel: 1,
    vaultGold: 0,
    restBuffTime: 0,
    homeRecallCd: 0,
    homeRecallMaxCd: 25,
    recallChannelTime: 0,
    recallChannelMax: 2.5,
    marketTab: 'buy',
    marketFocusUid: null,
    marketFilter: {
      query: '',
      category: 'all',
      rarity: 'all',
      sort: 'price_asc',
    },
    marketListings: shared?.listings ?? createInitialMarketListings(),
    buyOrders: shared?.buyOrders ?? createInitialBuyOrders(),
    marketHistory: [],
    questIndex: 0,
    questCounts: {
      goblinKills: 0,
      enhances: 0,
      runesMined: 0,
      mythrilMined: 0,
      marketListed: 0,
      bossKills: 0,
    },
    dashCd: 0,
    dashMaxCd: 1.7,
    dashTime: 0,
    forgeMastery: createDefaultForgeMastery(),
    prospectorBuffTime: 0,
    fireCd: 0,
    invuln: 0,
    eventTimer: 32,
    activeEvent: null,
    bossActive: null,
    dying: false,
  }

  const classId = readLastClass()
  applyClassSelection(state, classId, true)
  state.playerName = CLASSES[classId].defaultName
  return state
}
