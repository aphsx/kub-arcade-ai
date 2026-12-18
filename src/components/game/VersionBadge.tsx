'use client'

import { useState } from 'react'
import { GAME_VERSION, GAME_VERSION_FULL, GAME_VERSION_SHORT, VERSION_CODENAME } from '@/game/config/version'

interface VersionBadgeProps {
  /** Compact mode for Touch HUD so it stays clear of bottom-right combat buttons */
  compact?: boolean
  className?: string
}

export function VersionBadge({ compact = false, className = '' }: VersionBadgeProps) {
  const [copied, setCopied] = useState(false)

  const handleCopy = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(GAME_VERSION_FULL).catch(() => {})
      setCopied(true)
      setTimeout(() => setCopied(false), 1400)
    }
  }

  if (compact) {
    return (
      <div
        title={`${GAME_VERSION_FULL} (${VERSION_CODENAME})`}
        className={`pointer-events-none select-none font-mono-code text-[9px] font-bold tracking-tight text-white/60 stud-text-stroke-sm ${className}`}
      >
        {GAME_VERSION_SHORT}
      </div>
    )
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={`${GAME_VERSION_FULL} · ${VERSION_CODENAME} (คลิกเพื่อคัดลอก)`}
      className={`pointer-events-auto select-none inline-flex items-center gap-1.5 rounded-[7px] border-2 border-[#161820] bg-[#1b1f2a]/90 px-2 py-0.5 shadow-[0_2px_0_#161820] hover:bg-[#242938] active:translate-y-[1px] transition cursor-pointer ${className}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-[#3be826] border border-[#161820] shrink-0" />
      <span className="font-mono-code text-[10.5px] font-extrabold tracking-tight text-[#e2e8f0] stud-text-stroke-sm leading-none">
        {copied ? 'COPIED' : GAME_VERSION}
      </span>
    </button>
  )
}
