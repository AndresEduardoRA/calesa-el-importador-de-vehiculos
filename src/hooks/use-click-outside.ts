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
 * Llama a `onOutside` cuando ocurre un `mousedown` fuera de TODOS los
 * elementos de `ref` (y, con `escape: true`, al presionar Escape). Acepta un
 * único ref o un array — un array es para cuando el contenido "de adentro"
 * quedó partido en dos árboles del DOM (ej. un panel portado con
 * `createPortal` que ya no es descendiente del root). El/los `ref` los provee
 * el caller porque normalmente ya los usa también en el JSX.
 *
 * Reemplaza el patrón "cerrar al hacer click fuera" que estaba reimplementado
 * en varios componentes. Usa un ref al handler para mantener la misma cadencia
 * de suscripción que las implementaciones originales (una sola suscripción
 * salvo que cambie `enabled`/`escape`), sin re-suscribir en cada render.
 */
export function useClickOutside<T extends HTMLElement>(
  ref: RefObject<T | null> | RefObject<T | null>[],
  onOutside: () => void,
  { enabled = true, escape = false }: UseClickOutsideOptions = {},
): void {
  const handlerRef = useRef(onOutside)
  useEffect(() => {
    handlerRef.current = onOutside
  })

  const refs = Array.isArray(ref) ? ref : [ref]
  const refsRef = useRef(refs)
  useEffect(() => {
    refsRef.current = refs
  })

  useEffect(() => {
    if (!enabled) {
      return
    }
    function onDown(e: MouseEvent) {
      const target = e.target as Node
      if (!refsRef.current.some((r) => r.current?.contains(target))) {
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
  }, [enabled, escape])
}
