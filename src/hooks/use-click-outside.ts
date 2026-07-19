import { useEffect, useRef, type RefObject } from 'react'

interface UseClickOutsideOptions {
  /**
   * Si es `false`, no se registran listeners (útil para "solo mientras está
   * abierto", equivalente al `if (!open) return` del efecto). Default: `true`.
   */
  enabled?: boolean
  /** Si es `true`, también dispara `onOutside` al presionar Escape. Default: `false`. */
  escape?: boolean
}

/**
 * Llama a `onOutside` cuando ocurre un `mousedown` fuera del elemento de `ref`
 * (y, con `escape: true`, al presionar Escape). El `ref` lo provee el caller
 * porque normalmente ya lo usa también en el JSX.
 *
 * Reemplaza el patrón "cerrar al hacer click fuera" que estaba reimplementado
 * en varios componentes. Usa un ref al handler para mantener la misma cadencia
 * de suscripción que las implementaciones originales (una sola suscripción
 * salvo que cambie `enabled`/`escape`), sin re-suscribir en cada render.
 */
export function useClickOutside<T extends HTMLElement>(
  ref: RefObject<T | null>,
  onOutside: () => void,
  { enabled = true, escape = false }: UseClickOutsideOptions = {},
): void {
  const handlerRef = useRef(onOutside)
  useEffect(() => {
    handlerRef.current = onOutside
  })

  useEffect(() => {
    if (!enabled) {
      return
    }
    function onDown(e: MouseEvent) {
      if (!ref.current?.contains(e.target as Node)) {
        handlerRef.current()
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        handlerRef.current()
      }
    }
    document.addEventListener('mousedown', onDown)
    if (escape) {
      document.addEventListener('keydown', onKey)
    }
    return () => {
      document.removeEventListener('mousedown', onDown)
      if (escape) {
        document.removeEventListener('keydown', onKey)
      }
    }
  }, [ref, enabled, escape])
}
