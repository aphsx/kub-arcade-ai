'use client'

import { Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ItemIcon } from '@/components/game/ItemIcon'
import { RARITY_STYLE } from '@/game/data/rarity'
import type { ItemInstance, Rarity } from '@/game/types'

export interface RewardPopupPill {
  label: string
  value: string
  colorClass?: string
  iconSrc?: string
}

export interface RewardPopupData {
  kind: 'craft' | 'enhance' | 'quest' | 'nft'
  badge: string
  title: string
  subtitle?: string
  rarity?: Rarity
  item?: Partial<ItemInstance> | null
  fallbackIconSrc?: string
  pills?: RewardPopupPill[]
  buttonLabel?: string
}

const REWARD_EVENT = 'vr:reward-popup'

export function emitRewardPopup(data: RewardPopupData): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent<RewardPopupData>(REWARD_EVENT, { detail: data }))
}

const KIND_HEADER_BG: Record<RewardPopupData['kind'], string> = {
  craft: 'linear-gradient(180deg, #ffa629 0%, #e06200 100%)',
  enhance: 'linear-gradient(180deg, #ffd624 0%, #eb9e00 100%)',
  quest: 'linear-gradient(180deg, #3df24c 0%, #12ab22 100%)',
  nft: 'linear-gradient(180deg, #a64dff 0%, #6818cc 100%)',
}

export function RewardOverlay() {
  const [reward, setReward] = useState<RewardPopupData | null>(null)
  const dialogRef = useRef<HTMLDialogElement | null>(null)

  useEffect(() => {
    const onReward = (ev: Event) => {
      const detail = (ev as CustomEvent<RewardPopupData>).detail
      if (detail) setReward(detail)
    }
    window.addEventListener(REWARD_EVENT, onReward)
    return () => window.removeEventListener(REWARD_EVENT, onReward)
  }, [])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (reward) {
      if (!dialog.open) dialog.showModal()
    } else if (dialog.open) {
      dialog.close()
    }
  }, [reward])

  if (!reward) return null

  const rStyle = RARITY_STYLE[reward.rarity || reward.item?.rarity || 'rare'] || RARITY_STYLE.rare
  const headerBg = KIND_HEADER_BG[reward.kind]

  const close = () => setReward(null)

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClose={() => setReward(null)}
      onClick={(e) => {
        if (e.target === dialogRef.current) close()
      }}
      className="rpg-dialog w-[calc(100vw-2rem)] max-w-sm"
    >
      <div className="rpg-window fade-up flex flex-col overflow-hidden">
        {/* Top Stud Header */}
        <div
          className="stud-header-bar px-4 py-2.5 flex items-center justify-center gap-2 overflow-hidden"
          style={{ background: headerBg }}
        >
          <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-30" />
          <Sparkles className="relative z-10 h-4 w-4 text-white drop-shadow-[0_1px_0_#161820]" />
          <span className="relative z-10 font-display text-sm font-black uppercase tracking-wider stud-text-stroke">
            {reward.badge}
          </span>
        </div>

        {/* Center Showcase */}
        <div className="relative p-5 bg-[#2a2f3d]/95 flex flex-col items-center text-center gap-3.5 overflow-hidden">
          {/* Spinning Light Rays */}
          <div className="relative w-36 h-36 flex items-center justify-center">
            <img
              src="/stud-ui/textures/rays_light.webp"
              alt=""
              draggable={false}
              className="spin-slow pointer-events-none absolute inset-0 w-full h-full object-contain opacity-65"
            />
            <img
              src="/stud-ui/textures/sparkle.webp"
              alt=""
              draggable={false}
              className="pointer-events-none absolute -top-1 -right-1 w-8 h-8 object-contain opacity-90"
            />

            <div
              className="stud-card relative z-10 w-24 h-24 flex items-center justify-center overflow-hidden"
              style={{ background: rStyle.studBg }}
            >
              <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
              {reward.item ? (
                <ItemIcon
                  item={reward.item}
                  showBurst
                  imgClassName="w-16 h-16 object-contain pointer-events-none"
                  emojiClassName="text-4xl leading-none pointer-events-none"
                />
              ) : (
                <img
                  src={reward.fallbackIconSrc || '/stud-ui/icons_ink/trophy_ink.webp'}
                  alt=""
                  draggable={false}
                  className="relative z-10 w-16 h-16 object-contain pointer-events-none drop-shadow-[0_3px_0_rgba(22,24,32,0.55)]"
                />
              )}
              {reward.item?.plus && reward.item.plus > 0 ? (
                <span className="absolute top-1 right-1 z-20 font-mono-code text-[10px] font-extrabold px-1.5 py-0.5 rounded-[5px] bg-[#ffd624] border-2 border-[#161820] text-white stud-text-stroke-sm leading-none">
                  +{reward.item.plus}
                </span>
              ) : null}
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-center gap-1.5 flex-wrap">
              <h3 className="font-display text-lg font-black stud-text-stroke-sm leading-tight">
                {reward.title}
              </h3>
              {(reward.rarity || reward.item?.rarity) && (
                <span
                  className="font-display text-[9.5px] font-extrabold uppercase px-2 py-0.5 rounded-[5px] border-2 border-[#161820] text-white stud-text-stroke-sm leading-none"
                  style={{ background: rStyle.studBadgeBg }}
                >
                  {rStyle.label}
                </span>
              )}
            </div>
            {reward.subtitle && (
              <p className="text-xs font-semibold text-[#cfd7e8] leading-snug">{reward.subtitle}</p>
            )}
          </div>

          {reward.pills && reward.pills.length > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {reward.pills.map((p) => (
                <span
                  key={`${p.label}-${p.value}`}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[7px] bg-[#1b1f29] border-2 border-[#161820] font-mono-code text-[11px] font-extrabold text-white shadow-[0_2px_0_#161820]"
                >
                  {p.iconSrc && (
                    <img
                      src={p.iconSrc}
                      alt=""
                      draggable={false}
                      className="w-3.5 h-3.5 object-contain shrink-0 pointer-events-none"
                    />
                  )}
                  {p.label && <span className="text-[#9aa5bd]">{p.label}</span>}
                  <span className={p.colorClass || 'text-[#ffd624]'}>{p.value}</span>
                </span>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={close}
            className="stud-btn stud-btn-green w-full py-2.5 font-display text-sm font-black tracking-wider uppercase stud-text-stroke-sm"
          >
            {reward.buttonLabel || 'เก็บเข้ากระเป๋า!'}
          </button>
        </div>
      </div>
    </dialog>
  )
}
