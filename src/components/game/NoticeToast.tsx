'use client'

import { Ban, CircleAlert, Info } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { NOTICE_EVENT, type NoticeData, type NoticeTone } from '@/game/systems/notice'

const TONE: Record<NoticeTone, { bg: string; icon: typeof Ban }> = {
  error: { bg: 'linear-gradient(180deg, #e11d48 0%, #9f1239 100%)', icon: Ban },
  warn: { bg: 'linear-gradient(180deg, #d97706 0%, #92400e 100%)', icon: CircleAlert },
  info: { bg: 'linear-gradient(180deg, #334155 0%, #1e293b 100%)', icon: Info },
}

/** One message at a time. A manual popover joins the browser's top layer, so it shows above <dialog>. */
export function NoticeToast() {
  const ref = useRef<HTMLDivElement | null>(null)
  const [notice, setNotice] = useState<(NoticeData & { id: number }) | null>(null)

  useEffect(() => {
    let id = 0
    const onNotice = (ev: Event) => setNotice({ ...(ev as CustomEvent<NoticeData>).detail, id: ++id })
    // The result popup already says it, so it replaces the toast
    const onPopup = () => setNotice(null)
    window.addEventListener(NOTICE_EVENT, onNotice)
    window.addEventListener('vr:reward-popup', onPopup)
    return () => {
      window.removeEventListener(NOTICE_EVENT, onNotice)
      window.removeEventListener('vr:reward-popup', onPopup)
    }
  }, [])

  useEffect(() => {
    const el = ref.current
    if (!el || !notice) return
    // Showing again moves it above a dialog opened since the last message
    el.hidePopover?.()
    el.showPopover?.()
    const t = window.setTimeout(() => setNotice(null), notice.tone === 'info' ? 2200 : 3600)
    return () => window.clearTimeout(t)
  }, [notice])

  if (!notice) return null
  const { bg, icon: Icon } = TONE[notice.tone]

  return (
    <div
      ref={ref}
      popover="manual"
      role={notice.tone === 'error' ? 'alert' : 'status'}
      className="pointer-events-none fixed inset-x-0 top-4 bottom-auto z-[60] m-0 mx-auto w-fit max-w-[min(440px,calc(100vw-2rem))] overflow-visible border-0 bg-transparent p-0"
    >
      <div
        key={notice.id}
        className={`stud-card flex items-center gap-2.5 px-3.5 py-2.5 ${notice.tone === 'error' ? 'notice-shake' : 'fade-up'}`}
        style={{ background: bg }}
      >
        <Icon className="h-5 w-5 shrink-0 text-white drop-shadow-[0_2px_0_#161820]" />
        <span className="text-[12.5px] font-bold leading-snug text-white">{notice.msg}</span>
      </div>
    </div>
  )
}
