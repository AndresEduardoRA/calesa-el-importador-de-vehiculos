import { describe, expect, it } from 'vitest'
import { PAGE_JUMP, isSheetNavKey, nextRowIndex } from './sheet-keys'

describe('nextRowIndex', () => {
  it('↓ y ↑ se mueven de a una y no dan la vuelta', () => {
    expect(nextRowIndex('ArrowDown', 0, 5)).toBe(1)
    expect(nextRowIndex('ArrowDown', 4, 5)).toBe(4)
    expect(nextRowIndex('ArrowUp', 3, 5)).toBe(2)
    expect(nextRowIndex('ArrowUp', 0, 5)).toBe(0)
  })

  it('Inicio y Fin van a los extremos', () => {
    expect(nextRowIndex('Home', 3, 5)).toBe(0)
    expect(nextRowIndex('End', 1, 5)).toBe(4)
  })

  it('Re Pág y Av Pág saltan PAGE_JUMP filas, acotadas', () => {
    expect(nextRowIndex('PageDown', 0, 50)).toBe(PAGE_JUMP)
    expect(nextRowIndex('PageDown', 45, 50)).toBe(49)
    expect(nextRowIndex('PageUp', 25, 50)).toBe(25 - PAGE_JUMP)
    expect(nextRowIndex('PageUp', 3, 50)).toBe(0)
  })

  it('sin foco todavía, ↓ y ↑ entran por la primera fila', () => {
    expect(nextRowIndex('ArrowDown', -1, 5)).toBe(0)
    expect(nextRowIndex('ArrowUp', -1, 5)).toBe(0)
  })

  it('sin filas no hay a dónde ir', () => {
    expect(nextRowIndex('ArrowDown', 0, 0)).toBe(-1)
  })
})

describe('isSheetNavKey', () => {
  it('reconoce sólo las teclas de navegación', () => {
    expect(isSheetNavKey('ArrowDown')).toBe(true)
    expect(isSheetNavKey('Home')).toBe(true)
    expect(isSheetNavKey(' ')).toBe(false)
    expect(isSheetNavKey('a')).toBe(false)
  })
})
