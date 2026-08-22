'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

export type DrawerSide = 'left' | 'right' | 'top' | 'bottom'
type DrawerSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl'

const SIDE_WIDTHS: Record<DrawerSize, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-xl',
  '2xl': 'max-w-2xl',
}

export function Drawer({
  open,
  onClose,
  title,
  headerExtra,
  children,
  footer,
  side = 'right',
  size = 'md',
}: {
  open: boolean
  onClose: () => void
  title: string
  /** Acciones a la derecha del título, antes del botón de cerrar. */
  headerExtra?: React.ReactNode | undefined
  children: React.ReactNode
  footer?: React.ReactNode
  side?: DrawerSide
  size?: DrawerSize
}) {
  const [mounted, setMounted] = useState(false)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (open) {
      // Monta el panel antes del truco del doble rAF de abajo, que dispara
      // la transición de entrada sobre el nodo ya presente en el DOM.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMounted(true)
      let canceled = false
      requestAnimationFrame(() => {
        if (!canceled) {
          requestAnimationFrame(() => {
            if (!canceled) {
              setVisible(true)
            }
          })
        }
      })
      return () => {
        canceled = true
      }
    } else {
      setVisible(false)
      const t = setTimeout(() => setMounted(false), 300)
      return () => clearTimeout(t)
    }
  }, [open])

  useEffect(() => {
    if (!open) {
      return
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      }
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [open, onClose])

  if (!mounted) {
    return null
  }

  const w = SIDE_WIDTHS[size]
  const base =
    'absolute flex flex-col bg-(--color-paper) shadow-2xl transition-transform duration-300 ease-out'

  const configs: Record<DrawerSide, { panel: string; closed: string }> = {
    right: {
      panel: `${base} inset-y-0 right-0 h-full w-full ${w} border-l border-(--color-line)`,
      closed: 'translate-x-full',
    },
    left: {
      panel: `${base} inset-y-0 left-0 h-full w-full ${w} border-r border-(--color-line)`,
      closed: '-translate-x-full',
    },
    bottom: {
      panel: `${base} inset-x-0 bottom-0 w-full max-h-[85dvh] rounded-t-xl border-t border-(--color-line)`,
      closed: 'translate-y-full',
    },
    top: {
      panel: `${base} inset-x-0 top-0 w-full max-h-[85dvh] rounded-b-xl border-b border-(--color-line)`,
      closed: '-translate-y-full',
    },
  }

  const cfg = configs[side]

  return createPortal(
    <div
      className="fixed inset-0 z-[9999]"
      style={{ pointerEvents: visible ? 'auto' : 'none' }}
    >
      <div
        className={`absolute inset-0 bg-black/50 transition-opacity duration-300 ${
          visible ? 'opacity-100' : 'opacity-0'
        }`}
        onClick={onClose}
      />
      <div
        className={`${cfg.panel} ${visible ? '' : cfg.closed}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-(--color-line) p-4">
          <h2 className="truncate font-semibold">{title}</h2>
          <div className="flex shrink-0 items-center gap-1">
            {headerExtra}
            <button
              type="button"
              onClick={onClose}
              className="btn btn-ghost btn-sm"
              aria-label="Cerrar"
            >
              <X size={14} />
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
        {footer && (
          <div className="shrink-0 border-t border-(--color-line) p-4">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
