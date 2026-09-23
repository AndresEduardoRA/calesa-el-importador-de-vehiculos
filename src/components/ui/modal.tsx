'use client'

import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import {
  isTopmostOverlay,
  registerOpenOverlay,
  unregisterOpenOverlay,
} from './overlay-stack'

// Pila de modales abiertos (ids, el último es el de más arriba). Permite que,
// al anidar un Modal dentro de otro, Escape sólo cierre el que está encima en
// vez de disparar el onClose de todas las instancias montadas.
const openModalIds: string[] = []

/**
 * ¿Hay algún `Modal` (u overlay registrado como tal) abierto? Lo consultan
 * superficies que no participan de la pila compartida, como el widget de chat,
 * para no reaccionar al mismo Escape que debe consumir la capa de arriba.
 */
export function hasOpenModal(): boolean {
  return openModalIds.length > 0
}

/**
 * Registro genérico en la misma pila que lee `hasOpenModal()` y en el orden
 * global de overlays. Además de `Modal`, lo usa `PhotoSwipeViewer` (que cierra
 * por Escape a través de la librería `photoswipe`, no de un listener propio)
 * para que las capas inferiores no consuman el mismo Escape.
 */
export function registerOpenModal(id: string): void {
  openModalIds.push(id)
  registerOpenOverlay(id)
}

export function unregisterOpenModal(id: string): void {
  const idx = openModalIds.indexOf(id)
  if (idx !== -1) {
    openModalIds.splice(idx, 1)
  }
  unregisterOpenOverlay(id)
}

const SIZE_MAX_WIDTH: Record<
  'sm' | 'md' | 'lg' | 'xl' | '2xl' | 'full',
  string
> = {
  sm: 'max-w-md',
  md: 'max-w-xl',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
  '2xl': 'max-w-6xl',
  full: 'max-w-6xl',
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  size = 'md',
  maxWidth,
  noPadding = false,
  zIndex,
}: {
  open: boolean
  onClose: () => void
  title: string
  /** Línea secundaria bajo el título, en el header (no en el body). */
  subtitle?: string
  children: React.ReactNode
  /**
   * Preset de ancho. `full` además fuerza altura completa (ver `heightClass`);
   * el resto crece con el contenido y hace scroll interno si excede el viewport.
   */
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | 'full'
  /** Clase(s) Tailwind de ancho custom (ej. `max-w-[1040px]`) — sobreescribe el ancho de `size`. */
  maxWidth?: string
  noPadding?: boolean
  /** Sobrescribe el z-index por defecto (9999) — útil para anidar un modal sobre otro. */
  zIndex?: number
}) {
  const id = useId()
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!open) {
      return
    }

    registerOpenModal(id)

    function handleKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') {
        return
      }
      if (!isTopmostOverlay(id)) {
        return
      }
      onCloseRef.current()
    }

    document.addEventListener('keydown', handleKey)

    return () => {
      document.removeEventListener('keydown', handleKey)
      unregisterOpenModal(id)
    }
  }, [open, id])

  if (!open) {
    return null
  }

  const maxW = maxWidth || SIZE_MAX_WIDTH[size]

  const heightClass =
    size === 'full'
      ? 'h-[calc(100dvh-1rem)] sm:h-[calc(100dvh-2rem)]'
      : 'max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-2rem)]'

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 p-2 sm:p-4"
      style={zIndex != null ? { zIndex } : undefined}
      onClick={onClose}
    >
      <div
        className={`flex w-full flex-col ${maxW} ${heightClass} overflow-hidden rounded-xl border border-(--color-line) bg-(--color-paper) shadow-xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-(--color-line) p-4">
          <div className="min-w-0">
            <h2 className="truncate font-semibold">{title}</h2>
            {subtitle && (
              <p className="truncate text-xs text-(--color-ink-faint)">
                {subtitle}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="btn btn-ghost btn-sm"
            aria-label="Cerrar"
          >
            <X size={14} />
          </button>
        </div>

        <div
          className={`min-h-0 flex-1 ${
            noPadding ? 'flex flex-col overflow-hidden' : 'overflow-y-auto p-4'
          }`}
        >
          {children}
        </div>
      </div>
    </div>,
    document.body,
  )
}
