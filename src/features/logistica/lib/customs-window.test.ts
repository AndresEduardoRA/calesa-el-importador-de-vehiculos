import { describe, expect, it } from 'vitest'
import {
  customsEditNotice,
  customsWindowHint,
  customsWindowHintFor,
  isCustomsLocked,
} from './customs-window'

describe('la ventana de la declaración (H8) en la ficha', () => {
  it('con la marca apagada avisa y nombra la fase', () => {
    const hint = customsWindowHintFor({
      phaseName: 'En subasta',
      allowed: false,
    })
    expect(hint).toBe(customsWindowHint('En subasta'))
    expect(hint).toContain('«En subasta»')
    expect(hint).toContain('Lo que ya tiene se conserva')
  })

  it('con la marca encendida, sin fase o sin dato no avisa nada', () => {
    expect(
      customsWindowHintFor({ phaseName: 'En patio', allowed: true }),
    ).toBeUndefined()
    expect(customsWindowHintFor(null)).toBeUndefined()
    expect(customsWindowHintFor(undefined)).toBeUndefined()
  })

  it('isCustomsLocked sólo es verdadero con la marca apagada', () => {
    expect(isCustomsLocked({ phaseName: 'x', allowed: false })).toBe(true)
    expect(isCustomsLocked({ phaseName: 'x', allowed: true })).toBe(false)
    expect(isCustomsLocked(null)).toBe(false)
  })

  it('el aviso de edición dice a cuántos vehículos alcanza', () => {
    expect(customsEditNotice(4)).toContain('ampara a 4 vehículos')
    expect(customsEditNotice(1)).toContain('sólo a este vehículo')
  })
})
