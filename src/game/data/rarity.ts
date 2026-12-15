import type { ClassId, EquipmentSlotId, Rarity } from '@/game/types'

export interface RarityStyleSpec {
  label: string
  hex: string
  border: string
  text: string
  bg: string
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
    hex: '#a8a29e',
    border: 'border-[#78716c]/55',
    text: 'text-[#d6d3d1]',
    bg: 'bg-[#1a1714]',
  },
  uncommon: {
    label: 'Masterwork',
    hex: '#4ade80',
    border: 'border-[#4ade80]/55',
    text: 'text-[#86efac]',
    bg: 'bg-[#121e17]',
  },
  rare: {
    label: 'Rare',
    hex: '#38bdf8',
    border: 'border-[#38bdf8]/55',
    text: 'text-[#7dd3fc]',
    bg: 'bg-[#111b24]',
  },
  epic: {
    label: 'Epic',
    hex: '#c084fc',
    border: 'border-[#c084fc]/60',
    text: 'text-[#d8b4fe]',
    bg: 'bg-[#1c1424]',
  },
  mythic: {
    label: 'Mythic',
    hex: '#f59e0b',
    border: 'border-[#f59e0b]/70',
    text: 'text-[#fcd34d]',
    bg: 'bg-[#241a0f]',
  },
}

export const SLOT_META: Record<
  EquipmentSlotId,
  { id: EquipmentSlotId; label: string; glyph: string }
> = {
  head: { id: 'head', label: 'Head', glyph: '👑' },
  cloak: { id: 'cloak', label: 'Cloak', glyph: '🧣' },
  weapon: { id: 'weapon', label: 'Weapon', glyph: '⚔️' },
  body: { id: 'body', label: 'Body', glyph: '🛡️' },
  offhand: { id: 'offhand', label: 'Off-hand', glyph: '🔮' },
  accessory: { id: 'accessory', label: 'Accessory', glyph: '💍' },
}

export const LEFT_EQUIP_SLOTS: EquipmentSlotId[] = ['head', 'weapon', 'body']
export const RIGHT_EQUIP_SLOTS: EquipmentSlotId[] = ['cloak', 'offhand', 'accessory']

export const CLASS_ORDER: ClassId[] = ['knight', 'barbarian', 'mage', 'ranger', 'rogue']

export const CLASS_LABELS: Record<string, { name: string; color: string }> = {
  ranger: { name: 'Ranger', color: '#4ade80' },
  knight: { name: 'Knight', color: '#60a5fa' },
  barbarian: { name: 'Barbarian', color: '#f97316' },
  warrior: { name: 'Warrior', color: '#f87171' },
  paladin: { name: 'Paladin', color: '#fbbf24' },
  mage: { name: 'Mage', color: '#c084fc' },
  rogue: { name: 'Rogue', color: '#ec4899' },
  assassin: { name: 'Assassin', color: '#f472b6' },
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
