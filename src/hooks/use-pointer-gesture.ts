import { useEffect, useRef } from 'react'

interface PointerGestureHandlers<TState> {
  /** Calcula el estado inicial ("en vivo") del gesto a partir del pointerdown. */
  onStart: (e: React.PointerEvent) => TState
  /**
   * Se llama en cada `pointermove` mientras el gesto está activo. Escribe
   * cualquier efecto en el DOM (style.left/top/width, etc.) y devuelve el
   * nuevo estado — el hook nunca toca el DOM ni un store por su cuenta.
   */
  onMove: (e: PointerEvent, state: TState) => TState
  /** Se llama una sola vez al terminar el gesto, con el último estado — acá se comprometen los cambios (ej. al store). */
  onEnd: (state: TState) => void
}

/**
 * Maneja un gesto de arrastre/redimensión completo vía listeners en `window`
 * (no `setPointerCapture`: un elemento que se reflowea bajo el puntero
 * durante su propio gesto — ej. una manija de resize cuyo box se mueve al
 * cambiar el ancho — pierde la captura nativa a mitad de drag,
 * confirmado empíricamente). El caller escribe los valores en vivo directo
 * al DOM en `onMove` y compromete al store una sola vez en `onEnd`: escribir
 * al store en cada `pointermove` fue exactamente el bug ("captura silenciosa")
 * que este hook existe para no repetir.
 *
 * También es el único lugar que garantiza que la selección de texto nunca
 * queda pegada deshabilitada y que el gesto siempre termina, incluso si el
 * puntero sale de la ventana del navegador (red de seguridad `blur`) o se
 * cancela (`pointercancel`, ej. un touch que se convierte en scroll).
 *
 * Un click simple (pointerdown+pointerup sin mover) no necesita caso
 * especial: sin `pointermove`, el estado que llega a `onEnd` es el mismo que
 * devolvió `onStart`, así que el commit es un no-op inofensivo.
 */
export function usePointerGesture<TState>(
  handlers: PointerGestureHandlers<TState>,
): (e: React.PointerEvent) => void {
  const handlersRef = useRef(handlers)
  useEffect(() => {
    handlersRef.current = handlers
  })

  return function onPointerDown(e: React.PointerEvent) {
    // Defensivo: `touch-none` (touch-action: none) ya bloquea el scroll de
    // la página en el elemento, pero preveniendo el default del propio
    // pointerdown se cubre el fallback de gesto-a-scroll en más navegadores.
    e.preventDefault()

    let state = handlersRef.current.onStart(e)
    const prevUserSelect = document.body.style.userSelect
    document.body.style.userSelect = 'none'

    function onMove(ev: PointerEvent) {
      state = handlersRef.current.onMove(ev, state)
    }
    function onGestureEnd() {
      document.body.style.userSelect = prevUserSelect
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onGestureEnd)
      window.removeEventListener('pointercancel', onGestureEnd)
      window.removeEventListener('blur', onGestureEnd)
      handlersRef.current.onEnd(state)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onGestureEnd)
    window.addEventListener('pointercancel', onGestureEnd)
    window.addEventListener('blur', onGestureEnd)
  }
}

interface DragPositionState {
  startX: number
  startY: number
  origX: number
  origY: number
  x: number
  y: number
}

interface UseDragPositionOptions {
  position: { x: number; y: number }
  setPosition: (p: { x: number; y: number }) => void
  /** Elemento medido para clampear su tamaño en vivo contra el viewport. */
  boxRef: React.RefObject<HTMLElement | null>
  /**
   * Factor de `transform: scale()` aplicado al propio `boxRef` (default 1).
   * `offsetWidth`/`offsetHeight` reportan el tamaño de layout, que un
   * `transform` no altera — una superficie que se agranda con `scale` (en vez
   * de cambiar su ancho real, ej. la tarjeta de ruta) necesita este factor
   * para que el clamp use el tamaño visual real, no el de layout.
   */
  scale?: number
}

/**
 * Gesto de solo arrastre: sigue `{x, y}` desde el pointerdown, clampea al
 * viewport con el tamaño en vivo de `boxRef`, y compromete `setPosition` una
 * sola vez al soltar. Construido sobre `usePointerGesture` para no repetir
 * su manejo de listeners/`userSelect`/limpieza en cada superficie
 * arrastrable nueva.
 */
export function useDragPosition({
  position,
  setPosition,
  boxRef,
  scale = 1,
}: UseDragPositionOptions): (e: React.PointerEvent) => void {
  return usePointerGesture<DragPositionState>({
    onStart: (e) => ({
      startX: e.clientX,
      startY: e.clientY,
      origX: position.x,
      origY: position.y,
      x: position.x,
      y: position.y,
    }),
    onMove: (e, s) => {
      const el = boxRef.current
      const w = (el?.offsetWidth ?? 0) * scale
      const h = (el?.offsetHeight ?? 0) * scale
      const maxX = Math.max(0, window.innerWidth - w)
      const maxY = Math.max(0, window.innerHeight - h)
      const x = Math.min(Math.max(0, s.origX + (e.clientX - s.startX)), maxX)
      const y = Math.min(Math.max(0, s.origY + (e.clientY - s.startY)), maxY)
      if (el) {
        el.style.left = `${x}px`
        el.style.top = `${y}px`
      }
      return { ...s, x, y }
    },
    onEnd: (s) => setPosition({ x: s.x, y: s.y }),
  })
}
