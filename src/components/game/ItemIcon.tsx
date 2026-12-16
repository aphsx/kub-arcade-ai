'use client'

import { getStudIconUrl, resolveItemIconUrl } from '@/game/assets/itemIconBaker'
import type { ItemInstance } from '@/game/types'

interface ItemIconProps {
  item: Partial<ItemInstance> | null | undefined
  fallbackEmoji?: string
  imgClassName?: string
  emojiClassName?: string
  showBurst?: boolean
}

export function ItemIcon({
  item,
  fallbackEmoji = '📦',
  imgClassName = 'w-8 h-8 object-contain pointer-events-none',
  emojiClassName = 'text-xl leading-none drop-shadow pointer-events-none',
  showBurst = false,
}: ItemIconProps) {
  const url = resolveItemIconUrl(item)
  const isNativeStudInk = Boolean(getStudIconUrl(item))

  if (url) {
    return (
      <span className="relative inline-flex items-center justify-center pointer-events-none select-none">
        {showBurst && (
          <img
            src="/stud-ui/machines/burst.png"
            alt=""
            draggable={false}
            className="absolute inset-0 w-[145%] h-[145%] max-w-none -translate-x-[15%] -translate-y-[15%] object-contain opacity-65 pointer-events-none"
          />
        )}
        <img
          src={url}
          alt=""
          draggable={false}
          className={`relative z-10 ${imgClassName}`}
          style={
            isNativeStudInk
              ? { filter: 'drop-shadow(0 3px 0 rgba(22,24,32,0.55))' }
              : {
                  filter:
                    'drop-shadow(1.5px 0 0 #161820) drop-shadow(-1.5px 0 0 #161820) drop-shadow(0 1.5px 0 #161820) drop-shadow(0 -1.5px 0 #161820) drop-shadow(0 3px 0 rgba(22,24,32,0.55))',
                }
          }
        />
      </span>
    )
  }
  return <span className={`relative z-10 ${emojiClassName}`}>{item?.icon || fallbackEmoji}</span>
}
