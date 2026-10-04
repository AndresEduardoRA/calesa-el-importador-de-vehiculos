import { describe, expect, it } from 'vitest'
import { INHERITED_TRANSPORT_FIELDS, itemField } from './item-fields'
import {
  INHERITED_TRANSPORT_COLUMNS,
  transportFollowsOf,
  transportSourceOf,
  withEffectiveTransport,
  type EffectiveTransportRow,
} from './item-transport'

const OWN_ROW = {
  id: 'i1',
  transport_follows: 'own',
  carrier_company_id: 'c-own',
  origin_port_id: null,
  destination_port_id: null,
  container_number: 'OWN-1',
  departed_at: null,
  eta: '2030-02-01',
  supplier_company_id: 's1',
}

const FOLLOWER_ROW = {
  ...OWN_ROW,
  transport_follows: 'vehicle',
  carrier_company_id: null,
  container_number: null,
  eta: null,
}

const EFFECTIVE: EffectiveTransportRow = {
  item_id: 'i1',
  carrier_company_id: 'c-veh',
  origin_port_id: 'p-hou',
  destination_port_id: 'p-sav',
  container_number: 'VEH-1',
  departed_at: '2030-01-05',
  eta: '2030-01-20',
  source: 'usa',
}

describe('INHERITED_TRANSPORT_COLUMNS', () => {
  it('cubre exactamente los seis campos heredables, cada uno con la columna que el campo escribe', () => {
    expect(Object.keys(INHERITED_TRANSPORT_COLUMNS).sort()).toEqual(
      [...INHERITED_TRANSPORT_FIELDS].sort(),
    )
    for (const key of INHERITED_TRANSPORT_FIELDS) {
      expect(itemField(key)?.column, key).toBe(INHERITED_TRANSPORT_COLUMNS[key])
    }
  })

  it('la vía, el transportista, el tracking y la bodega siguen siendo del repuesto', () => {
    for (const key of ['mode', 'courier', 'tracking', 'usWarehouse'] as const) {
      expect(INHERITED_TRANSPORT_FIELDS as readonly string[]).not.toContain(key)
    }
  })
})

describe('withEffectiveTransport', () => {
  it('un repuesto propio queda igual, aunque la vista traiga otra cosa', () => {
    const r = withEffectiveTransport(OWN_ROW, EFFECTIVE)
    expect(r.row).toBe(OWN_ROW)
    expect(r.transport).toEqual({ follows: 'own', source: 'own' })
  })

  it('uno que viaja con su vehículo trae las seis columnas del vehículo, y nada más cambia', () => {
    const r = withEffectiveTransport(FOLLOWER_ROW, EFFECTIVE)
    expect(r.row).toMatchObject({
      carrier_company_id: 'c-veh',
      origin_port_id: 'p-hou',
      destination_port_id: 'p-sav',
      container_number: 'VEH-1',
      departed_at: '2030-01-05',
      eta: '2030-01-20',
      supplier_company_id: 's1',
      id: 'i1',
    })
    expect(r.transport).toEqual({ follows: 'vehicle', source: 'usa' })
  })

  it('no muta la fila de entrada', () => {
    withEffectiveTransport(FOLLOWER_ROW, EFFECTIVE)
    expect(FOLLOWER_ROW.container_number).toBeNull()
  })

  it('sin fila de la vista (la RLS de quien mira no la devolvió): transporte vacío y missing, nunca el propio', () => {
    const r = withEffectiveTransport(
      { ...FOLLOWER_ROW, container_number: 'RESIDUO' },
      undefined,
    )
    expect(r.row.container_number).toBeNull()
    expect(r.row.eta).toBeNull()
    expect(r.transport).toEqual({ follows: 'vehicle', source: 'missing' })
  })

  it('con source missing de la vista: vacío y missing', () => {
    const r = withEffectiveTransport(FOLLOWER_ROW, {
      ...EFFECTIVE,
      carrier_company_id: null,
      container_number: null,
      eta: null,
      source: 'missing',
    })
    expect(r.row.container_number).toBeNull()
    expect(r.transport.source).toBe('missing')
  })
})

describe('transportFollowsOf / transportSourceOf', () => {
  it('un valor desconocido es own / missing, nunca una invención', () => {
    expect(transportFollowsOf('vehicle')).toBe('vehicle')
    expect(transportFollowsOf('china')).toBe('own')
    expect(transportFollowsOf(null)).toBe('own')
    expect(transportSourceOf('usa')).toBe('usa')
    expect(transportSourceOf('own')).toBe('own')
    expect(transportSourceOf('moto')).toBe('missing')
    expect(transportSourceOf(undefined)).toBe('missing')
  })
})
