import { describe, expect, it } from 'vitest'
import { EMPTY_TRANSPORT } from '../types'
import {
  buildTransport,
  hasTransportData,
  oneRow,
  type TransportRow,
} from './unit-model'

const ROW: TransportRow = {
  carrier_company_id: 'c1',
  origin_port_id: 'p1',
  destination_port_id: 'p2',
  container_number: 'MSKU1',
  booking_reference: 'BK',
  departed_at: '2026-10-01',
  eta: '2026-11-01',
  notes: 'n',
}

const NAMES = {
  carriers: new Map([['c1', 'Naviera Uno']]),
  ports: new Map([
    ['p1', 'Shanghai'],
    ['p2', 'Arica'],
  ]),
}

describe('buildTransport', () => {
  it('sin fila (nace en la primera edición) no hay nada cargado', () => {
    expect(buildTransport(null, NAMES)).toEqual(EMPTY_TRANSPORT)
    expect(hasTransportData(buildTransport(undefined, NAMES))).toBe(false)
  })

  it('resuelve los nombres de la naviera y de los puertos', () => {
    const t = buildTransport(ROW, NAMES)
    expect(t.carrierName).toBe('Naviera Uno')
    expect(t.originPortName).toBe('Shanghai')
    expect(t.destinationPortName).toBe('Arica')
    expect(t.container).toBe('MSKU1')
    expect(hasTransportData(t)).toBe(true)
  })

  it('un id sin nombre (la query no lo pudo nombrar) queda sin nombre: el uuid nunca llega a la pantalla', () => {
    const t = buildTransport(ROW, { carriers: new Map(), ports: new Map() })
    expect(t.carrierId).toBe('c1')
    expect(t.carrierName).toBeNull()
    expect(t.originPortName).toBeNull()
  })

  it('una FK en NULL (empresa o puerto borrados) deja el dato sin cargar', () => {
    const t = buildTransport({ ...ROW, carrier_company_id: null }, NAMES)
    expect(t.carrierId).toBeNull()
    expect(t.carrierName).toBeNull()
  })
})

describe('oneRow', () => {
  it('acepta el objeto o la lista de uno que PostgREST puede devolver', () => {
    expect(oneRow(ROW)).toBe(ROW)
    expect(oneRow([ROW])).toBe(ROW)
    expect(oneRow([])).toBeNull()
    expect(oneRow(null)).toBeNull()
  })
})
