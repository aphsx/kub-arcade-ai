'use client'

import { type ReactNode, type RefObject, useEffect, useId, useRef } from 'react'

interface ModalFrameProps {
  open: boolean
  onClose: () => void
  title: string
  subtitle: string
  icon: ReactNode
  /** Fixed width cap (dialog is still `w-[calc(100vw-1.5rem)]`). */
  maxWidthClass?: string
  /** Fixed panel height — content scrolls inside; does not grow with items. */
  heightClass?: string
  children: ReactNode
  dialogRef?: RefObject<HTMLDialogElement | null>
  /** Return true to prevent native Escape dismissal (e.g. during an active drag). */
  shouldPreventCancel?: () => boolean
}

export function ModalFrame({
  open,
  onClose,
  title,
  subtitle,
  icon,
  maxWidthClass = 'max-w-3xl',
  heightClass = 'h-[min(82vh,calc(100dvh-1.5rem))]',
  children,
  dialogRef: externalRef,
  shouldPreventCancel,
}: ModalFrameProps) {
  const internalRef = useRef<HTMLDialogElement | null>(null)
  const ref = externalRef ?? internalRef
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open) {
      if (!dialog.open) {
        dialog.showModal()
      }
    } else if (dialog.open) {
      dialog.close()
    }
  }, [open, ref])

  // Fallback for browsers without native <dialog closedby="any"> (e.g., Safari)
  useEffect(() => {
    const dialog = ref.current
    if (!dialog || !open) return
    if ('closedBy' in HTMLDialogElement.prototype) return

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect()
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
    }

    let pressedOutside = false
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e)
    }
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close()
      }
      pressedOutside = false
    }

    dialog.addEventListener('pointerdown', onPointerDown)
    dialog.addEventListener('pointerup', onPointerUp)
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown)
      dialog.removeEventListener('pointerup', onPointerUp)
    }
  }, [open, ref])

  if (!open) return null

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
      className={`rpg-dialog w-[calc(100vw-1.5rem)] ${maxWidthClass}`}
      onCancel={(e) => {
        if (shouldPreventCancel?.()) {
          e.preventDefault()
          return
        }
        e.preventDefault()
        onClose()
      }}
      onClose={() => {
        if (ref.current) ref.current.returnValue = ''
        onClose()
      }}
    >
      <div
        className={`rpg-window fade-up flex w-full ${heightClass} flex-col overflow-hidden`}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[#b89862]/30 bg-[#14110e] px-3.5 py-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border border-[#b89862]/45 bg-[#221c15]">
              {icon}
            </div>
            <div className="min-w-0">
              <h1
                id={titleId}
                className="font-display truncate text-xs font-bold uppercase tracking-[0.12em] text-[#f2dfb8] sm:text-sm"
              >
                {title}
              </h1>
              {subtitle ? (
                <p className="truncate text-[10px] text-[#9e9384]">{subtitle}</p>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="rpg-btn-iron shrink-0 px-2 py-0.5 font-mono-code text-[10px]"
          >
            ESC
          </button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>
      </div>
    </dialog>
  )
}
