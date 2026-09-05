import { describe, expect, it } from 'vitest'
import {
  describeRateBasis,
  type AppraisalTramo,
} from './quote-appraisal-amounts'

function tramo(overrides: Partial<AppraisalTramo> = {}): AppraisalTramo {
  return {
    key: 'x',
    label: 'Tramo',
    note: '',
    rateBasis: 'parallel',
    amountUsd: 100,
    amountBob: 1260,
    percent: 100,
    width: '100.00%',
    items: [],
    ...overrides,
  }
}

describe('describeRateBasis', () => {
  it('agrupa USA (compra/usa al paralelo, impuestos/poliza al oficial)', () => {
    const text = describeRateBasis([
      tramo({
        key: 'compra',
        label: 'Compra en subasta',
        rateBasis: 'parallel',
      }),
      tramo({
        key: 'usa',
        label: 'Cargos y traslado en USA',
        rateBasis: 'parallel',
      }),
      tramo({
        key: 'impuestos',
        label: 'Impuestos de importación',
        rateBasis: 'official',
      }),
      tramo({
        key: 'poliza',
        label: 'Póliza y despacho',
        rateBasis: 'official',
      }),
    ])
    expect(text).toContain(
      'Compra en subasta y Cargos y traslado en USA al tipo de cambio paralelo',
    )
    expect(text).toContain(
      'Impuestos de importación y Póliza y despacho al tipo de cambio oficial',
    )
  })

  it('agrupa China (compra/origen al paralelo, nacionalización al oficial)', () => {
    const text = describeRateBasis([
      tramo({ key: 'compra', label: 'Compra en China', rateBasis: 'parallel' }),
      tramo({
        key: 'origen',
        label: 'Gastos de origen y logística',
        rateBasis: 'parallel',
      }),
      tramo({ key: 'poliza', label: 'Nacionalización', rateBasis: 'official' }),
    ])
    expect(text).toContain(
      'Compra en China y Gastos de origen y logística al tipo de cambio paralelo',
    )
    expect(text).toContain('Nacionalización al tipo de cambio oficial')
  })

  it('Oficina (un solo tramo, un solo tipo de cambio) no habla de mezcla', () => {
    const text = describeRateBasis([
      tramo({ key: 'venta', label: 'Venta en oficina', rateBasis: 'parallel' }),
    ])
    expect(text).toBe(
      'Todos los montos están expresados al tipo de cambio paralelo.',
    )
  })

  it('un solo rateBasis con varios tramos tampoco habla de mezcla', () => {
    const text = describeRateBasis([
      tramo({ key: 'a', rateBasis: 'official' }),
      tramo({ key: 'b', rateBasis: 'official' }),
    ])
    expect(text).toBe(
      'Todos los montos están expresados al tipo de cambio oficial.',
    )
  })

  it('arreglo vacío no rompe (cae al paralelo por defecto)', () => {
    expect(describeRateBasis([])).toBe(
      'Todos los montos están expresados al tipo de cambio paralelo.',
    )
  })
})
