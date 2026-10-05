import { describe, expect, it } from 'vitest'
import {
  itemContainerWindow,
  normalizeContainer,
  travelsWithVehicleLockReason,
} from './item-container-window'

/**
 * H9 (docs/auditoria-coherencia.md): lo que la pantalla anticipa de la regla de la base
 * (`trg_part_items_window_container`, migración 20261005120000). La base compara el contenedor
 * EFECTIVO del repuesto de antes con el de después; estos casos son los de esa regla.
 */

const STATES = [
  { id: 's-compra', name: 'Comprando', allowsContainerAssignment: true },
  { id: 's-puerto', name: 'En puerto', allowsContainerAssignment: false },
]

const CLOSED = { phaseName: 'En puerto', allowed: false }
const OPEN = { phaseName: 'Comprando', allowed: true }

describe('itemContainerWindow', () => {
  it('lee la marca de la fase actual del repuesto, con su nombre', () => {
    expect(
      itemContainerWindow({ stateId: 's-puerto', surplusAt: null }, STATES),
    ).toEqual(CLOSED)
    expect(
      itemContainerWindow({ stateId: 's-compra', surplusAt: null }, STATES),
    ).toEqual(OPEN)
  })

  it('un repuesto en stock está fuera del flujo: no hay ventana que mirar', () => {
    expect(
      itemContainerWindow(
        { stateId: 's-puerto', surplusAt: '2026-10-01T00:00:00Z' },
        STATES,
      ),
    ).toBeNull()
  })

  it('una fase que no se encuentra no tiene marca que leer', () => {
    expect(
      itemContainerWindow({ stateId: 'otra', surplusAt: null }, STATES),
    ).toBeNull()
  })
})

describe('normalizeContainer', () => {
  it('recorta los espacios y no distingue «vacío» de «ninguno»', () => {
    expect(normalizeContainer('  MSKU1  ')).toBe('MSKU1')
    expect(normalizeContainer('')).toBeNull()
    expect(normalizeContainer('   ')).toBeNull()
    expect(normalizeContainer(null)).toBeNull()
    expect(normalizeContainer(undefined)).toBeNull()
  })

  it('mayúsculas y minúsculas sí cuentan, como en la base', () => {
    expect(normalizeContainer('msku1')).not.toBe(normalizeContainer('MSKU1'))
  })
})

describe('travelsWithVehicleLockReason (regla (c) de H9)', () => {
  function reason(over: {
    own?: unknown
    vehicle?: string | null
    window?: typeof CLOSED | typeof OPEN | null
    follows?: 'own' | 'vehicle'
  }) {
    return travelsWithVehicleLockReason({
      follows: over.follows ?? 'own',
      ownContainer: 'own' in over ? over.own : null,
      vehicleContainer: 'vehicle' in over ? (over.vehicle ?? null) : null,
      window: 'window' in over ? (over.window ?? null) : CLOSED,
    })
  }

  it('propio igual al del vehículo: el efectivo no cambia, se puede', () => {
    expect(reason({ own: 'MSKU1', vehicle: 'MSKU1' })).toBeUndefined()
  })

  it('igual salvo espacios: la base compara recortado, se puede', () => {
    expect(reason({ own: ' MSKU1', vehicle: 'MSKU1 ' })).toBeUndefined()
  })

  it('propio distinto del vehículo: se rechazaría; nombra la fase y los dos contenedores', () => {
    const text = reason({ own: 'AAA1', vehicle: 'BBB2' })
    expect(text).toContain('En «En puerto» no se asigna contenedor')
    expect(text).toContain('cambiaría su contenedor «AAA1» por el «BBB2»')
  })

  it('propio con contenedor y vehículo sin ninguno: lo perdería', () => {
    const text = reason({ own: 'AAA1', vehicle: null })
    expect(text).toContain('En «En puerto»')
    expect(text).toContain('perdería su contenedor «AAA1»')
    expect(text).toContain('el vehículo no tiene ninguno')
  })

  it('propio vacío y vehículo con contenedor: pasaría a tener el del vehículo', () => {
    const text = reason({ own: '', vehicle: 'BBB2' })
    expect(text).toContain('En «En puerto»')
    expect(text).toContain('pasaría a tener el contenedor «BBB2» del vehículo')
  })

  it('los dos vacíos («ninguno» y «ninguno», con o sin espacios): no cambia nada, se puede', () => {
    expect(reason({ own: null, vehicle: null })).toBeUndefined()
    expect(reason({ own: '', vehicle: null })).toBeUndefined()
    expect(reason({ own: '  ', vehicle: '' })).toBeUndefined()
  })

  it('separarlo («own») nunca se bloquea: copia el contenedor del vehículo, el efectivo no cambia', () => {
    expect(
      reason({ follows: 'vehicle', own: 'AAA1', vehicle: 'BBB2' }),
    ).toBeUndefined()
    expect(
      reason({ follows: 'vehicle', own: null, vehicle: 'BBB2' }),
    ).toBeUndefined()
  })

  it('con la marca de la fase encendida no hay nada que anticipar', () => {
    expect(reason({ own: 'AAA1', vehicle: 'BBB2', window: OPEN })).toBe(
      undefined,
    )
  })

  it('un repuesto en stock (sin ventana) no se bloquea', () => {
    expect(reason({ own: 'AAA1', vehicle: 'BBB2', window: null })).toBe(
      undefined,
    )
  })
})
