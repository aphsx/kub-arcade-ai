'use client'

import { type ReactNode, type RefObject, useEffect, useId, useRef } from 'react'

interface ModalFrameProps {
  open: boolean
  onClose: () => void
  title: string
  subtitle: string
  icon: ReactNode
  maxWidthClass?: string
  maxHeightClass?: string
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
  maxWidthClass = 'max-w-5xl',
  maxHeightClass = 'max-h-[90vh]',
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
      className={`rpg-dialog w-full ${maxWidthClass}`}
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
      <div className={`rpg-window fade-up w-full ${maxHeightClass} flex flex-col overflow-hidden`}>
        <div className="flex items-center justify-between px-5 py-3 border-b border-[#b89862]/30 bg-[#14110e]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-sm border border-[#b89862]/45 bg-[#221c15] flex items-center justify-center shrink-0">
              {icon}
            </div>
            <div className="min-w-0">
              <h1
                id={titleId}
                className="font-display text-sm sm:text-base font-bold tracking-[0.14em] text-[#f2dfb8] uppercase truncate"
              >
                {title}
              </h1>
              <p className="text-[11px] text-[#9e9384] truncate">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="rpg-btn-iron px-2.5 py-1 text-[11px] font-mono-code shrink-0"
          >
            ESC
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
