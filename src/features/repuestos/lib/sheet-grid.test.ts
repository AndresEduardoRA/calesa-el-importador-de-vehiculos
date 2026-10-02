import { describe, expect, it } from 'vitest'
import { isGridKey, moveFrom } from './sheet-grid'

const ALL = () => true

describe('moveFrom', () => {
  it('Tab avanza a la celda de al lado y, al final de la fila, baja a la primera de la siguiente', () => {
    expect(moveFrom({ row: 0, col: 1 }, 'Tab', false, 3, 4, ALL)).toEqual({
      kind: 'cell',
      row: 0,
      col: 2,
    })
    expect(moveFrom({ row: 0, col: 3 }, 'Tab', false, 3, 4, ALL)).toEqual({
      kind: 'cell',
      row: 1,
      col: 0,
    })
  })

  it('Tab en la última celda de la última fila llega a la fila de agregar', () => {
    expect(moveFrom({ row: 2, col: 3 }, 'Tab', false, 3, 4, ALL)).toEqual({
      kind: 'add',
    })
  })

  it('Shift+Tab retrocede, también entre filas, y en la primera celda se queda', () => {
    expect(moveFrom({ row: 1, col: 0 }, 'Tab', true, 3, 4, ALL)).toEqual({
      kind: 'cell',
      row: 0,
      col: 3,
    })
    expect(moveFrom({ row: 0, col: 0 }, 'Tab', true, 3, 4, ALL)).toEqual({
      kind: 'stay',
    })
  })

  it('Enter baja por la misma columna; en la última fila va a agregar; Shift+Enter sube', () => {
    expect(moveFrom({ row: 0, col: 2 }, 'Enter', false, 3, 4, ALL)).toEqual({
      kind: 'cell',
      row: 1,
      col: 2,
    })
    expect(moveFrom({ row: 2, col: 2 }, 'Enter', false, 3, 4, ALL)).toEqual({
      kind: 'add',
    })
    expect(moveFrom({ row: 1, col: 2 }, 'Enter', true, 3, 4, ALL)).toEqual({
      kind: 'cell',
      row: 0,
      col: 2,
    })
    expect(moveFrom({ row: 0, col: 2 }, 'Enter', true, 3, 4, ALL)).toEqual({
      kind: 'stay',
    })
  })

  it('las flechas se mueven de a una celda; ← desde la primera columna va al botón de abrir', () => {
    expect(
      moveFrom({ row: 1, col: 1 }, 'ArrowRight', false, 3, 4, ALL),
    ).toEqual({ kind: 'cell', row: 1, col: 2 })
    expect(
      moveFrom({ row: 1, col: 3 }, 'ArrowRight', false, 3, 4, ALL),
    ).toEqual({ kind: 'stay' })
    expect(moveFrom({ row: 1, col: 1 }, 'ArrowLeft', false, 3, 4, ALL)).toEqual(
      {
        kind: 'cell',
        row: 1,
        col: 0,
      },
    )
    expect(moveFrom({ row: 1, col: 0 }, 'ArrowLeft', false, 3, 4, ALL)).toEqual(
      {
        kind: 'open',
        row: 1,
      },
    )
    expect(moveFrom({ row: 0, col: 1 }, 'ArrowUp', false, 3, 4, ALL)).toEqual({
      kind: 'stay',
    })
    expect(moveFrom({ row: 2, col: 1 }, 'ArrowDown', false, 3, 4, ALL)).toEqual(
      {
        kind: 'add',
      },
    )
  })

  it('se saltan las celdas que no se pueden enfocar (la fase de un repuesto que no se mueve)', () => {
    const noCol2OnRow1 = (row: number, col: number) => !(row === 1 && col === 2)
    // Tab: de (1,1) salta (1,2) y va a (1,3).
    expect(
      moveFrom({ row: 1, col: 1 }, 'Tab', false, 3, 4, noCol2OnRow1),
    ).toEqual({ kind: 'cell', row: 1, col: 3 })
    // Enter por la columna 2: de (0,2) salta la fila 1 y va a (2,2).
    expect(
      moveFrom({ row: 0, col: 2 }, 'Enter', false, 3, 4, noCol2OnRow1),
    ).toEqual({ kind: 'cell', row: 2, col: 2 })
    // →: de (1,1) salta (1,2).
    expect(
      moveFrom({ row: 1, col: 1 }, 'ArrowRight', false, 3, 4, noCol2OnRow1),
    ).toEqual({ kind: 'cell', row: 1, col: 3 })
  })
})

describe('isGridKey', () => {
  it('reconoce sólo las teclas de la grilla', () => {
    expect(isGridKey('Tab')).toBe(true)
    expect(isGridKey('ArrowLeft')).toBe(true)
    expect(isGridKey('Escape')).toBe(false)
    expect(isGridKey('a')).toBe(false)
  })
})
