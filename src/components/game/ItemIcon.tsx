'use client'

import { resolveItemIconUrl } from '@/game/assets/itemIconBaker'
import type { ItemInstance } from '@/game/types'

interface ItemIconProps {
  item: Partial<ItemInstance> | null | undefined
  fallbackEmoji?: string
  imgClassName?: string
  emojiClassName?: string
}

export function ItemIcon({
  item,
  fallbackEmoji = '📦',
  imgClassName = 'w-8 h-8 object-contain drop-shadow pointer-events-none',
  emojiClassName = 'text-xl leading-none drop-shadow pointer-events-none',
}: ItemIconProps) {
  const url = resolveItemIconUrl(item)
  if (url) {
    return <img src={url} alt="" draggable={false} className={imgClassName} />
  }
  return <span className={emojiClassName}>{item?.icon || fallbackEmoji}</span>
}
