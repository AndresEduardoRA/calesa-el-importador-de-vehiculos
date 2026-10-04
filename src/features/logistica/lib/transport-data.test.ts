import { describe, expect, it } from 'vitest'
import { hasTransportData } from './transport-data'

const EMPTY = {
  carrier_company_id: null,
  origin_port_id: null,
  destination_port_id: null,
  container_number: null,
  booking_reference: null,
  departed_at: null,
  eta: null,
  notes: null,
}

describe('hasTransportData', () => {
  it('sin fila no hay datos', () => {
    expect(hasTransportData(null)).toBe(false)
    expect(hasTransportData(undefined)).toBe(false)
  })

  it('una fila con todo vacío es lo mismo que no tener fila', () => {
    expect(hasTransportData(EMPTY)).toBe(false)
    expect(hasTransportData({ ...EMPTY, container_number: '  ' })).toBe(false)
  })

  it.each([
    'carrier_company_id',
    'origin_port_id',
    'destination_port_id',
    'container_number',
    'booking_reference',
    'departed_at',
    'eta',
    'notes',
  ] as const)('un solo dato (%s) alcanza', (field) => {
    expect(hasTransportData({ ...EMPTY, [field]: 'x' })).toBe(true)
  })
})
