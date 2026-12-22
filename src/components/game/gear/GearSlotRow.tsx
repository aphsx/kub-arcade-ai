'use client'

import { Shield } from 'lucide-react'
import { ItemIcon } from '@/components/game/ItemIcon'
import { RARITY_STYLE } from '@/game/data/rarity'
import type { EquipmentSlotId, GameUISnapshot } from '@/game/types'

const DEFAULT_SLOT_ORDER: EquipmentSlotId[] = ['weapon', 'head', 'body', 'offhand', 'cloak', 'accessory']

const DEFAULT_LABELS: Record<EquipmentSlotId, string> = {
  weapon: 'อาวุธ',
  head: 'หมวก',
  body: 'เกราะ',
  offhand: 'โล่/รอง',
  cloak: 'ผ้าคลุม',
  accessory: 'แหวน',
}

export interface GearSlotRowProps {
  equipment: GameUISnapshot['equipment']
  selectedSlot: EquipmentSlotId
  onSelect: (slot: EquipmentSlotId) => void
  /** Dim the whole row when selection has moved to a bag item instead of a slot. */
  dimmed?: boolean
  slotOrder?: EquipmentSlotId[]
  labels?: Record<EquipmentSlotId, string>
}

/**
 * The shared horizontal 6-slot equipment picker used across gear screens
 * (Forge / Storage / Market). One consistent slot UI everywhere.
 */
export function GearSlotRow({
  equipment,
  selectedSlot,
  onSelect,
  dimmed = false,
  slotOrder = DEFAULT_SLOT_ORDER,
  labels = DEFAULT_LABELS,
}: GearSlotRowProps) {
  return (
    <div className={`grid grid-cols-6 gap-1.5 ${dimmed ? 'opacity-70' : ''}`}>
      {slotOrder.map((s) => {
        const slotItem = equipment[s]
        const sStyle = RARITY_STYLE[slotItem?.rarity || 'common'] || RARITY_STYLE.common
        const active = !dimmed && selectedSlot === s
        return (
          <button
            key={s}
            type="button"
            onClick={() => onSelect(s)}
            className={`rounded-[8px] border-2 border-[#161820] shadow-[0_2px_0_#161820] p-1 flex flex-col items-center gap-0.5 cursor-pointer transition ${
              active ? 'bg-[#ffd624]/25 ring-2 ring-[#ffd624]' : 'bg-[#1f2430] hover:bg-[#272e3d]'
            }`}
          >
            <div
              className="stud-card relative w-10 h-10 flex items-center justify-center overflow-hidden"
              style={{ background: slotItem ? sStyle.studBg : '#171b24' }}
            >
              {slotItem ? (
                <ItemIcon item={slotItem} imgClassName="w-8 h-8 object-contain pointer-events-none" />
              ) : (
                <Shield className="h-4 w-4 text-[#475569]" />
              )}
              {slotItem && slotItem.plus > 0 && (
                <span className="absolute top-0 right-0 z-20 px-1 rounded-bl-[4px] bg-[#161820]/90 font-mono-code text-[8px] font-extrabold text-[#ffd624] leading-tight">
                  +{slotItem.plus}
                </span>
              )}
            </div>
            <span
              className={`font-display text-[8.5px] font-extrabold truncate max-w-full ${
                active ? 'text-[#ffd624]' : 'text-[#aeb8cc]'
              }`}
            >
              {labels[s]}
            </span>
          </button>
        )
      })}
    </div>
  )
}
