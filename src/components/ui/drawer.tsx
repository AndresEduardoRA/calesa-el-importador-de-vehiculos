'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import {
  isTopmostOverlay,
  registerOpenOverlay,
  unregisterOpenOverlay,
} from './overlay-stack'

export type DrawerSide = 'left' | 'right' | 'top' | 'bottom'
type DrawerSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl'

const SIDE_WIDTHS: Record<DrawerSize, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-xl',
  '2xl': 'max-w-2xl',
}

// Scroll del body: contador compartido en vez de un guardado por instancia.
// El cotizador monta cuatro `Drawer` hermanos y son excluyentes por convención,
// no por construcción: si dos coinciden abiertos, el segundo guardaría
// `'hidden'` como valor previo y al cerrar dejaría la página bloqueada.
let scrollLockCount = 0
let previousBodyOverflow = ''
let previousBodyPaddingRight = ''

/**
 * ¿Hay al menos un `Drawer` abierto? Lo consulta el widget flotante de chat
 * (`ChatWidgetPanel`), que también escucha Escape sobre `document` para
 * minimizarse: sin esta señal, abrir una ficha desde el widget y apretar
 * Escape cerraba el drawer Y minimizaba el widget en el mismo tick. No lo
 * usa el propio `Drawer`: su Escape se coordina con la pila compartida de
 * overlays. `scrollLockCount` cuenta también a quien pregunta, así que
 * reusarlo ahí adentro se autobloquearía.
 */
export function hasOpenDrawer(): boolean {
  return scrollLockCount > 0
}

function lockBodyScroll(): () => void {
  if (scrollLockCount === 0) {
    previousBodyOverflow = document.body.style.overflow
    previousBodyPaddingRight = document.body.style.paddingRight
    // Compensa el ancho de la barra de scroll que desaparece al bloquear, para
    // que el contenido de abajo no salte hacia la derecha al abrir el drawer.
    const gap = window.innerWidth - document.documentElement.clientWidth
    document.body.style.overflow = 'hidden'
    if (gap > 0) {
      document.body.style.paddingRight = `${gap}px`
    }
  }
  scrollLockCount += 1

  return () => {
    scrollLockCount -= 1
    if (scrollLockCount === 0) {
      document.body.style.overflow = previousBodyOverflow
      document.body.style.paddingRight = previousBodyPaddingRight
    }
  }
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
  handle = false,
}: {
  open: boolean
  onClose: () => void
  /** Casi siempre un string; acepta nodo para poder tachar el título (evento cancelado, etc.) sin otro slot. */
  title: React.ReactNode
  /** Acciones a la derecha del título, antes del botón de cerrar. */
  headerExtra?: React.ReactNode | undefined
  children: React.ReactNode
  footer?: React.ReactNode
  side?: DrawerSide
  size?: DrawerSize
  /** Agarradera de hoja inferior: la barrita gris de arrastre que un pulgar
   *  espera arriba de un bottom-sheet. Solo tiene sentido con
   *  `side="bottom"`, y es **opt-in** porque el otro bottom-sheet de la app
   *  (`FilterShell`) se diseñó sin ella y cambiársela de arriba sería tocar
   *  su aspecto en todas las listas desde una pantalla que no es la suya.
   *  Es un adorno: no arrastra —el cierre sigue siendo el fondo, la `×` y
   *  Escape—, así que no lleva rol ni foco. */
  handle?: boolean
}) {
  const [mounted, setMounted] = useState(false)
  const [visible, setVisible] = useState(false)
  const overlayId = useId()
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)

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

  /**
   * Foco y scroll. El `Drawer` es el único que sabe qué elemento tenía el foco
   * cuando se abrió, así que también es el único que puede devolvérselo al
   * cerrar — mismo patrón que `components/layout/info-button.tsx`.
   *
   * Depende de `mounted`, no de `open`: en el commit donde `open` pasa a `true`
   * el panel todavía no existe en el DOM (lo monta el efecto de arriba), así
   * que `panelRef` sería `null`. Al cerrar, la restauración cae con el
   * desmontaje — después de la animación de salida, que es cuando corresponde.
   */
  useEffect(() => {
    if (!mounted) {
      return
    }
    const trigger = document.activeElement as HTMLElement | null
    const unlockScroll = lockBodyScroll()
    // Sin esto el foco se queda en el disparador, detrás del backdrop: Tab
    // recorrería la página de abajo en vez del contenido del drawer.
    panelRef.current?.focus()

    return () => {
      unlockScroll()
      trigger?.focus()
    }
  }, [mounted])

  useEffect(() => {
    if (!mounted) {
      return
    }
    registerOpenOverlay(overlayId)
    return () => unregisterOpenOverlay(overlayId)
  }, [mounted, overlayId])

  useEffect(() => {
    if (!open) {
      return
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') {
        return
      }
      // Sólo el overlay de arriba responde. Cubre las dos direcciones: un
      // modal encima de un drawer y un drawer selector encima de un modal.
      if (!isTopmostOverlay(overlayId)) {
        return
      }
      onClose()
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [open, onClose, overlayId])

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
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`${cfg.panel} ${visible ? '' : cfg.closed} outline-none`}
        onClick={(e) => e.stopPropagation()}
      >
        {handle && side === 'bottom' && (
          <div className="flex shrink-0 justify-center pt-2" aria-hidden>
            <span className="h-1 w-9 rounded-full bg-(--color-line-strong)" />
          </div>
        )}
        <div className="flex shrink-0 items-center justify-between border-b border-(--color-line) p-4">
          <h2 id={titleId} className="truncate font-semibold">
            {title}
          </h2>
          <div className="flex shrink-0 items-center gap-1">
            {headerExtra}
            <button
              type="button"
              onClick={onClose}
              className="btn btn-ghost btn-sm relative after:absolute after:-inset-2 after:content-['']"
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
