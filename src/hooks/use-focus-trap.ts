import { useEffect, type RefObject } from 'react'

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Atrapa `Tab`/`Shift+Tab` dentro de `containerRef` mientras `enabled` es
 * `true`: al llegar al último elemento enfocable, `Tab` vuelve al primero
 * (y viceversa con `Shift+Tab`), en vez de escapar hacia el resto de la
 * página. Al habilitarse mueve el foco al contenedor; al deshabilitarse o
 * desmontar, lo devuelve a lo que tenía el foco antes de abrir.
 *
 * Primer trap de verdad en este repo — ni `Modal` (solo Escape) ni `Drawer`
 * (foco inicial + restauración, sin envolver Tab) lo hacen. Genérico a
 * propósito (mismo nivel que `use-click-outside.ts`): el widget de chat es
 * el primer consumidor, no el único candidato.
 */
export function useFocusTrap(
  containerRef: RefObject<HTMLElement | null>,
  { enabled }: { enabled: boolean },
): void {
  useEffect(() => {
    if (!enabled) {
      return
    }
    const container = containerRef.current
    if (!container) {
      return
    }

    const previouslyFocused = document.activeElement as HTMLElement | null
    container.focus()

    function getFocusable(): HTMLElement[] {
      return Array.from(
        container!.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      )
    }

    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Tab') {
        return
      }
      const focusable = getFocusable()
      if (focusable.length === 0) {
        e.preventDefault()
        return
      }
      const first = focusable[0]!
      const last = focusable[focusable.length - 1]!
      const active = document.activeElement

      if (e.shiftKey) {
        if (active === first || !container!.contains(active)) {
          e.preventDefault()
          last.focus()
        }
      } else if (active === last || !container!.contains(active)) {
        e.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      previouslyFocused?.focus()
    }
  }, [containerRef, enabled])
}
