import { describe, expect, it } from 'vitest'
import {
  containerWindowHint,
  containerWindowHintFor,
  isContainerLocked,
} from './container-window'

describe('containerWindowHintFor', () => {
  it('avisa con el nombre de la fase cuando no se puede asignar contenedor', () => {
    expect(
      containerWindowHintFor({ phaseName: 'En subasta', allowed: false }),
    ).toBe(containerWindowHint('En subasta'))
    expect(containerWindowHint('En subasta')).toBe(
      'En «En subasta» no se asigna contenedor: no se puede poner, cambiar ni vaciar mientras siga en esa fase. Lo que ya tiene se conserva.',
    )
  })

  it('en USA el aviso nombra también la referencia (booking / BL)', () => {
    expect(containerWindowHint('En subasta', true)).toContain(
      'ni referencia (booking / BL)',
    )
  })

  it('no avisa si la fase deja asignar, ni si no hay fase que mirar', () => {
    expect(
      containerWindowHintFor({ phaseName: 'Embarcado', allowed: true }),
    ).toBeUndefined()
    expect(containerWindowHintFor(null)).toBeUndefined()
    expect(containerWindowHintFor(undefined)).toBeUndefined()
  })
})

describe('isContainerLocked', () => {
  it('sólo está bloqueado con la marca apagada', () => {
    expect(isContainerLocked({ phaseName: 'X', allowed: false })).toBe(true)
    expect(isContainerLocked({ phaseName: 'X', allowed: true })).toBe(false)
    expect(isContainerLocked(null)).toBe(false)
    expect(isContainerLocked(undefined)).toBe(false)
  })
})
