import { describe, expect, it } from 'vitest'
import { deriveVersion, vehicleHeader } from './quote-vehicle'

describe('el encabezado de la planilla', () => {
  it('la versión es lo que sobra del nombre', () => {
    expect(
      deriveVersion({
        year: 2022,
        brand: 'TOYOTA',
        model: 'RAV4',
        name: '2022 TOYOTA RAV4 XLE',
      }),
    ).toBe('XLE')
  })

  it('sin mayúsculas ni tildes, y con varias palabras de versión', () => {
    expect(
      deriveVersion({
        year: 2021,
        brand: 'Jeep',
        model: 'Grand Cherokee',
        name: '2021 JEEP GRAND CHEROKEE LIMITED 4X4',
      }),
    ).toBe('LIMITED 4X4')
  })

  it('si no sobra nada, no hay versión', () => {
    expect(
      deriveVersion({
        year: 2022,
        brand: 'TOYOTA',
        model: 'RAV4',
        name: '2022 Toyota RAV4',
      }),
    ).toBeNull()
  })

  it('sin las columnas, todo el nombre queda como versión (no se inventa nada)', () => {
    expect(
      deriveVersion({ year: null, brand: null, model: null, name: 'RAV4 XLE' }),
    ).toBe('RAV4 XLE')
  })

  it('vehicleHeader arma las cuatro partes', () => {
    expect(
      vehicleHeader({
        year: 2022,
        brand: ' TOYOTA ',
        model: 'RAV4',
        name: '2022 TOYOTA RAV4 XLE',
      }),
    ).toEqual({ year: '2022', brand: 'TOYOTA', model: 'RAV4', version: 'XLE' })
  })
})
