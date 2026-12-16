import { readSharedMarket } from '@/config/economy'
import {
  CLASSES,
  createInitialBuyOrders,
  createInitialMarketListings,
  createItemInstance,
  ITEM_TEMPLATES,
} from '@/game/data/catalog'
import { getPlayerMaxHp } from '@/game/systems/stats'
import { addItemToGrid } from '@/game/systems/tetris'
import type { ClassId, EquipmentSlotId, EquipmentState, GameState, ItemInstance } from '@/game/types'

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
  baseAtk: 10,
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
      const inst = createItemInstance(tplId, { tradable: false, origin: 'starter' })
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
): void {
  const cls = CLASSES[classId] || CLASSES.ranger
  state.classId = cls.id
  state.stats = {
    str: cls.baseStats.str,
    agi: cls.baseStats.agi,
    luk: cls.baseStats.luk,
  }
  state.baseMaxHp = cls.baseStats.maxHp
  state.baseDef = cls.baseStats.baseDef || 3
  state.equipment = buildEquipmentForClass(cls.id)
  syncEquippedWeaponRef(state)

  if (resetPack) {
    state.gridItems = []
    for (const tplId of cls.starterPack) {
      const inst = createItemInstance(tplId, { tradable: false, origin: 'starter' })
      if (inst) addItemToGrid(state.gridItems, inst)
    }
  }

  state.maxHp = getPlayerMaxHp(state)
  state.hp = state.maxHp
}

export function createInitialGameState(): GameState {
  const shared = readSharedMarket()
  const state: GameState = {
    started: false,
    paused: false,
    classId: 'ranger',
    playerName: CLASSES.ranger.defaultName,
    level: 1,
    xp: 0,
    xpNext: 100,
    statPts: 0,
    stats: { str: 12, agi: 15, luk: 12 },
    baseMaxHp: 120,
    baseDef: 8,
    hp: 120,
    maxHp: 120,
    gold: 160,
    walletAddress: null,
    autoFire: false,
    soundEnabled: true,
    mats: { wood: 2, iron: 2, rune: 0, mythril: 0, seal: 0, core: 0 },
    equipment: createEmptyEquipment(),
    equipped: UNARMED_WEAPON,
    gridItems: [],
    storageItems: [],
    storageLevel: 1,
    vaultGold: 0,
    restBuffTime: 0,
    homeRecallCd: 0,
    homeRecallMaxCd: 25,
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
    fireCd: 0,
    invuln: 0,
    eventTimer: 32,
    activeEvent: null,
    bossActive: null,
    dying: false,
  }

  applyClassSelection(state, 'ranger', true)
  return state
}
