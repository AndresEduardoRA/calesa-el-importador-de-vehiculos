'use client'

import { useRef, type KeyboardEvent, type RefObject } from 'react'
import { isGridKey, moveFrom } from '../../lib/sheet-grid'

/** Un selector de DOM para la celda (fila, columna) de la grilla. */
export function cellSelector(row: number, col: number): string {
  return `[data-cell][data-row="${row}"][data-col="${col}"]`
}

export interface SheetGrid {
  containerRef: RefObject<HTMLDivElement | null>
  /** Mueve el foco a una celda que se busca dentro del contenedor. */
  focusCell: (find: (root: HTMLElement) => HTMLElement | null) => void
  /** El `onKeyDown` del contenedor: Tab, Enter y las flechas se mueven como en el Excel. */
  handleKeyDown: (e: KeyboardEvent<HTMLDivElement>) => void
}

/**
 * El teclado de una hoja editable (`lib/sheet-grid` decide adónde; esto mueve el
 * DOM): lo comparten la hoja de repuestos de un proyecto y las de compras y
 * pagos de B7, así que se mueven igual.
 *
 * El contrato con la hoja: cada celda lleva `data-cell`, `data-row` y `data-col`
 * (`ItemFieldCell` lo pone con `nav`) y un `<button>` que se puede enfocar; la fila
 * de «agregar» lleva `data-add-input`; el botón de abrir un repuesto, `data-open-row`.
 * Una hoja sin alguno de esos extremos simplemente no tiene adónde ir ahí.
 *
 *  · Editando un campo, sólo Tab y Enter navegan: las flechas son del campo
 *    (cursor, opciones). En un botón, Enter lo abre (comportamiento nativo).
 *  · Desde la fila de «agregar», ↑ sube a la primera celda de la última fila.
 */
export function useSheetGrid({
  rowCount,
  colCount,
}: {
  rowCount: number
  colCount: number
}): SheetGrid {
  const containerRef = useRef<HTMLDivElement>(null)

  /**
   * Mueve el foco **ahora** si el destino ya existe (otra celda, que está en
   * vista: no hace falta esperar a que ésta se cierre, y un Tab o una flecha
   * repetidos tienen que encontrar el foco donde lo dejó el anterior) y, si no
   * existe todavía (la propia celda, que sigue abierta hasta que se confirme),
   * después de que React la cierre.
   */
  function focusCell(find: (root: HTMLElement) => HTMLElement | null) {
    const root = containerRef.current
    if (!root) {
      return
    }
    const now = find(root)
    if (now) {
      now.focus()
      return
    }
    setTimeout(() => {
      const later = containerRef.current ? find(containerRef.current) : null
      later?.focus()
    }, 0)
  }

  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const root = containerRef.current
    const target = e.target as HTMLElement
    if (!root || e.ctrlKey || e.metaKey || e.altKey) {
      return
    }

    // Desde la fila de «agregar», ↑ sube a la primera celda de la última fila.
    if (target.matches('[data-add-input]')) {
      if (e.key === 'ArrowUp' && rowCount > 0) {
        e.preventDefault()
        const last = rowCount - 1
        focusCell((r) => r.querySelector(`${cellSelector(last, 0)} button`))
      }
      return
    }

    const cell = target.closest<HTMLElement>('[data-cell][data-row]')
    if (!cell || !isGridKey(e.key)) {
      return
    }
    const editing = target.matches('input, select, textarea')
    const onButton = target.matches('button')
    if (!editing && !onButton) {
      return
    }
    // Editando, sólo Tab y Enter navegan: las flechas son del campo (cursor,
    // opciones). En un botón, Enter lo abre (comportamiento nativo).
    if (editing && e.key !== 'Tab' && e.key !== 'Enter') {
      return
    }
    if (onButton && e.key === 'Enter') {
      return
    }

    e.preventDefault()
    const pos = {
      row: Number(cell.dataset['row']),
      col: Number(cell.dataset['col']),
    }
    const move = moveFrom(
      pos,
      e.key,
      e.shiftKey,
      rowCount,
      colCount,
      (row, col) =>
        root.querySelector(`${cellSelector(row, col)} button`) != null,
    )

    if (move.kind === 'cell') {
      focusCell((r) =>
        r.querySelector(`${cellSelector(move.row, move.col)} button`),
      )
    } else if (move.kind === 'add') {
      focusCell((r) => r.querySelector('[data-add-input]'))
    } else if (move.kind === 'open') {
      focusCell((r) => r.querySelector(`[data-open-row="${move.row}"]`))
    } else if (editing) {
      // Sin adónde ir (la primera celda con Shift+Tab): la celda se confirma y el
      // foco vuelve a su botón.
      focusCell((r) =>
        r.querySelector(`${cellSelector(pos.row, pos.col)} button`),
      )
    }
  }

  return { containerRef, focusCell, handleKeyDown }
}
