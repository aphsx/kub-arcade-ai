'use client'

import { type ReactNode, type RefObject, useEffect, useId, useRef } from 'react'

interface ModalFrameProps {
  open: boolean
  onClose: () => void
  title: string
  subtitle: string
  icon: ReactNode
  /** Stud header bar gradient (defaults to vivid Stud blue). */
  headerGradient?: string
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
  headerGradient = 'linear-gradient(180deg, #2ca4ff 0%, #006be6 100%)',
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
        <div
          className="stud-header-bar flex shrink-0 items-center justify-between px-4 py-2.5 overflow-hidden"
          style={{ background: headerGradient }}
        >
          <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-30" />
          <div className="relative z-10 flex min-w-0 items-center gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] border-[3px] border-[#161820] bg-[#242834] shadow-[inset_0_2px_0_rgba(255,255,255,0.2)]">
              {icon}
            </div>
            <div className="min-w-0">
              <h1
                id={titleId}
                className="font-display truncate text-sm font-extrabold uppercase tracking-wider stud-text-stroke sm:text-base"
              >
                {title}
              </h1>
              {subtitle ? (
                <p className="truncate text-[11px] font-bold stud-text-stroke-sm opacity-95">
                  {subtitle}
                </p>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="stud-close-btn relative z-10 flex h-8 w-8 shrink-0 items-center justify-center font-display text-sm font-black stud-text-stroke-sm"
          >
            ✕
          </button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>
      </div>
    </dialog>
  )
}
