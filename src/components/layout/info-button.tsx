'use client'

import React, { useEffect, useRef, useId } from 'react'
import { Info, X } from 'lucide-react'
import { createPortal } from 'react-dom'

interface InfoButtonProps {
  label: string
  info: string
}

export function InfoButton({ label, info }: InfoButtonProps) {
  const [open, setOpen] = React.useState(false)

  const buttonRef = useRef<HTMLButtonElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)

  const titleId = useId()

  useEffect(() => {
    if (!open) {
      return
    }

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const triggerButton = buttonRef.current

    closeRef.current?.focus()

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false)
      }
    }

    document.addEventListener('keydown', onKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', onKeyDown)
      triggerButton?.focus()
    }
  }, [open])

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Más información sobre ${label}`}
        className="inline-flex items-center text-black transition-colors hover:text-brand-600"
      >
        <Info size={14} />
      </button>

      {open &&
        createPortal(
          <div
            className="fixed inset-0 z-100 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
          >
            {/* backdrop */}
            <div
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
              onClick={() => setOpen(false)}
            />

            {/* modal */}
            <div className="relative w-full max-w-md animate-in fade-in zoom-in-95 rounded-2xl border border-white/10 bg-white p-5 shadow-2xl dark:bg-neutral-900">
              <div className="mb-4 flex items-start justify-between gap-3">
                <h3
                  id={titleId}
                  className="text-sm font-semibold text-(--color-ink)"
                >
                  {label}
                </h3>

                <button
                  ref={closeRef}
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Cerrar modal"
                  className="rounded-md p-1 text-(--color-ink-faint) transition hover:bg-black/5 hover:text-(--color-ink)"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="max-h-[60vh] overflow-y-auto">
                <p className="text-sm leading-6 text-(--color-ink-soft)">
                  {info}
                </p>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
