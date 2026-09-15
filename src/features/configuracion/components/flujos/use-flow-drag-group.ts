'use client'

import { useRef, useState } from 'react'
import { usePointerGesture } from '@/hooks/use-pointer-gesture'

export interface FlowDragHandleProps {
  'data-index': number
  onPointerDown: ((e: React.PointerEvent) => void) | undefined
  onKeyDown: (e: React.KeyboardEvent) => void
  'aria-label': string | undefined
  'aria-disabled': boolean
  disabled: boolean
}

interface DragState {
  startIndex: number
  currentIndex: number
  orderedIds: string[]
}

/**
 * Arrastre de UN grupo de la lista de fases (cadena, salidas o jubilados),
 * con mouse, touch y teclado.
 *
 * **Mouse/touch** se apoyan en `usePointerGesture` (`@/hooks`), el mismo
 * hook que ya arrastra el overlay de cámara en vivo: listeners en `window`
 * (no `setPointerCapture`, con la misma razón documentada ahí — acá no
 * aplica porque el handle no se reflowea, pero no hace falta un mecanismo
 * distinto para lo mismo) y `body.style.userSelect = 'none'` mientras dura
 * el gesto. El handle es la ÚNICA parte de la fila con `touch-action: none`
 * (`DragHandle`, en `flow-list.tsx`), así que tocar el resto de la fila sigue
 * haciendo scroll de la página normal.
 *
 * **Teclado**: flecha arriba/abajo mueve un lugar, Home/End al extremo. Cada
 * tecla es a la vez preview y commit — no hay un paso separado de "soltar"
 * como con el mouse, así que cada apretón ya dispara `onCommit` una vez
 * (`handleKeyDown` gatea con `disabled`, que el padre pone en `true` mientras
 * hay una escritura en curso: es lo que evita que una segunda tecla dispare
 * un segundo pedido antes de que vuelva el primero).
 */
export function useFlowDragGroup<T extends { id: string; name: string }>({
  items,
  disabled,
  onPreview,
  onCommit,
}: {
  items: readonly T[]
  disabled: boolean
  /** Repinta mientras se arrastra, sin pegarle al servidor. */
  onPreview: (ids: string[]) => void
  /** Un solo llamado por gesto (soltar el mouse/touch, o una tecla). */
  onCommit: (ids: string[]) => void
}) {
  const rowRefs = useRef<(HTMLElement | null)[]>([])
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [announcement, setAnnouncement] = useState('')

  function announceMove(id: string, index: number, total: number) {
    const item = items.find((i) => i.id === id)
    if (item) {
      setAnnouncement(
        `«${item.name}» ahora en la posición ${index + 1} de ${total}.`,
      )
    }
  }

  function getRowRef(index: number) {
    return (el: HTMLElement | null) => {
      rowRefs.current[index] = el
    }
  }

  function hitTestRow(clientY: number, fallback: number): number {
    for (let i = 0; i < rowRefs.current.length; i++) {
      const el = rowRefs.current[i]
      if (!el) {
        continue
      }
      const rect = el.getBoundingClientRect()
      if (clientY >= rect.top && clientY <= rect.bottom) {
        return i
      }
    }
    return fallback
  }

  const onHandlePointerDown = usePointerGesture<DragState>({
    onStart: (e) => {
      const index = Number((e.currentTarget as HTMLElement).dataset.index)
      setDragIndex(index)
      return {
        startIndex: index,
        currentIndex: index,
        orderedIds: items.map((i) => i.id),
      }
    },
    onMove: (e, state) => {
      const target = hitTestRow(e.clientY, state.currentIndex)
      if (target === state.currentIndex) {
        return state
      }
      const ids = [...state.orderedIds]
      const [moved] = ids.splice(state.currentIndex, 1)
      if (moved === undefined) {
        return state
      }
      ids.splice(target, 0, moved)
      setDragIndex(target)
      onPreview(ids)
      return { ...state, currentIndex: target, orderedIds: ids }
    },
    onEnd: (state) => {
      setDragIndex(null)
      if (state.currentIndex !== state.startIndex) {
        const movedId = state.orderedIds[state.currentIndex]
        onCommit(state.orderedIds)
        if (movedId !== undefined) {
          announceMove(movedId, state.currentIndex, state.orderedIds.length)
        }
      }
    },
  })

  function handleKeyDown(index: number, e: React.KeyboardEvent) {
    if (disabled || items.length < 2) {
      return
    }
    let target: number | null = null
    if (e.key === 'ArrowUp') {
      target = Math.max(0, index - 1)
    } else if (e.key === 'ArrowDown') {
      target = Math.min(items.length - 1, index + 1)
    } else if (e.key === 'Home') {
      target = 0
    } else if (e.key === 'End') {
      target = items.length - 1
    } else {
      return
    }
    e.preventDefault()
    if (target === index) {
      return
    }
    const ids = items.map((i) => i.id)
    const [moved] = ids.splice(index, 1)
    if (moved === undefined) {
      return
    }
    ids.splice(target, 0, moved)
    onPreview(ids)
    onCommit(ids)
    announceMove(moved, target, ids.length)
  }

  function getHandleProps(index: number): FlowDragHandleProps {
    const item = items[index]
    const disabledHandle = disabled || items.length < 2
    return {
      'data-index': index,
      onPointerDown: disabledHandle ? undefined : onHandlePointerDown,
      onKeyDown: (e: React.KeyboardEvent) => handleKeyDown(index, e),
      'aria-label': item
        ? `Arrastrar «${item.name}» — posición ${index + 1} de ${items.length}`
        : undefined,
      'aria-disabled': disabledHandle,
      disabled: disabledHandle,
    }
  }

  return {
    isDragging: (index: number) => dragIndex === index,
    getRowRef,
    getHandleProps,
    announcement,
  }
}
