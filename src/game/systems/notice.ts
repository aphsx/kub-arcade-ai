/** Short messages shown above any open window (the HUD feed sits behind windows and cannot be seen). */
export type NoticeTone = 'error' | 'warn' | 'info'

export interface NoticeData {
  tone: NoticeTone
  msg: string
}

export const NOTICE_EVENT = 'vr:notice'

export function emitNotice(tone: NoticeTone, msg: string): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent<NoticeData>(NOTICE_EVENT, { detail: { tone, msg } }))
}

/** Feed lines carry their meaning in a text colour: red = refused/lost, amber = warning. */
export function emitFeedNotice(msg: string, colorClass: string): void {
  const tone: NoticeTone = /rose|red|e5989b/.test(colorClass) ? 'error' : /amber/.test(colorClass) ? 'warn' : 'info'
  emitNotice(tone, msg.replace(/^(?:\p{Extended_Pictographic}\uFE0F?\s*)+/u, ''))
}
