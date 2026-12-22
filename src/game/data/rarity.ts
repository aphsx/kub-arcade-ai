import type { ClassId, EquipmentSlotId, Rarity } from '@/game/types'

export interface RarityStyleSpec {
  label: string
  hex: string
  border: string
  text: string
  bg: string
  studBg: string
  studBadgeBg: string
  isRainbow?: boolean
}

export const RARITY_ORDER: Record<Rarity, number> = {
  mythic: 5,
  epic: 4,
  rare: 3,
  uncommon: 2,
  common: 1,
}

export const RARITY_STYLE: Record<Rarity, RarityStyleSpec> = {
  common: {
    label: 'Common',
    hex: '#1e90ff',
    border: 'border-[#161820]',
    text: 'text-white',
    bg: 'bg-[#0b6be0]',
    studBg: 'linear-gradient(180deg, #2ca4ff 0%, #006be6 100%)',
    studBadgeBg: '#0056bd',
  },
  uncommon: {
    label: 'Masterwork',
    hex: '#2be33e',
    border: 'border-[#161820]',
    text: 'text-[#b8ffbf]',
    bg: 'bg-[#12ad22]',
    studBg: 'linear-gradient(180deg, #3df24c 0%, #12ab22 100%)',
    studBadgeBg: '#0c8218',
  },
  rare: {
    label: 'Rare',
    hex: '#ff9519',
    border: 'border-[#161820]',
    text: 'text-[#ffe0a3]',
    bg: 'bg-[#e66800]',
    studBg: 'linear-gradient(180deg, #ffa629 0%, #e06200 100%)',
    studBadgeBg: '#b84b00',
  },
  epic: {
    label: 'Epic',
    hex: '#9d40ff',
    border: 'border-[#161820]',
    text: 'text-[#ead4ff]',
    bg: 'bg-[#6b19cc]',
    studBg: 'linear-gradient(180deg, #a64dff 0%, #6818cc 100%)',
    studBadgeBg: '#4c0f99',
  },
  mythic: {
    label: 'Mythic',
    hex: '#ffd000',
    border: 'border-[#161820]',
    text: 'text-[#fff099]',
    bg: 'bg-[#d97706]',
    studBg:
      'linear-gradient(115deg, #ff2952 0%, #ff8f00 18%, #ffe600 36%, #2be33e 55%, #1e90ff 76%, #9b3dff 94%)',
    studBadgeBg: '#ff1f57',
    isRainbow: true,
  },
}

export const SLOT_META: Record<
  EquipmentSlotId,
  { id: EquipmentSlotId; label: string; glyph: string; iconUrl?: string }
> = {
  head: { id: 'head', label: 'Head', glyph: '👑' },
  cloak: {
    id: 'cloak',
    label: 'Cloak',
    glyph: '🧣',
    iconUrl: '/stud-ui/icons_ink/cloak_crimson_ink.webp',
  },
  weapon: { id: 'weapon', label: 'Weapon', glyph: '⚔️' },
  body: {
    id: 'body',
    label: 'Body',
    glyph: '🛡️',
    iconUrl: '/stud-ui/icons_ink/armor_royal_ink.webp',
  },
  offhand: { id: 'offhand', label: 'Off-hand', glyph: '🔮' },
  accessory: { id: 'accessory', label: 'Accessory', glyph: '💍' },
}

export const LEFT_EQUIP_SLOTS: EquipmentSlotId[] = ['head', 'weapon', 'body']
export const RIGHT_EQUIP_SLOTS: EquipmentSlotId[] = ['cloak', 'offhand', 'accessory']

export const CLASS_ORDER: ClassId[] = ['knight', 'barbarian', 'mage', 'ranger', 'rogue', 'summoner']

export const CLASS_LABELS: Record<string, { name: string; color: string }> = {
  ranger: { name: 'Ranger', color: '#4ade80' },
  knight: { name: 'Knight', color: '#60a5fa' },
  barbarian: { name: 'Berserker', color: '#f97316' },
  warrior: { name: 'Warrior', color: '#f87171' },
  paladin: { name: 'Paladin', color: '#fbbf24' },
  mage: { name: 'Mage', color: '#c084fc' },
  rogue: { name: 'Assassin', color: '#ec4899' },
  summoner: { name: 'Summoner', color: '#12a5a0' },
}

export function hexToRgba(hex: string, alpha: number): string {
  if (!hex || typeof hex !== 'string') return `rgba(184,152,98,${alpha})`
  let clean = hex.replace('#', '')
  if (clean.length === 3) {
    clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
  }
  const num = parseInt(clean, 16)
  if (Number.isNaN(num)) return `rgba(184,152,98,${alpha})`
  const r = (num >> 16) & 255
  const g = (num >> 8) & 255
  const b = num & 255
  return `rgba(${r},${g},${b},${alpha})`
}
