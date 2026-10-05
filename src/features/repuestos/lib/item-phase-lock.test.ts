import { describe, expect, it } from 'vitest'
import { PART_FLOW_FIELDS } from '@/features/configuracion/lib/flow-fields'
import {
  ITEM_FIELDS,
  ITEM_REQUIREMENT_KEYS,
  itemPhaseLock,
} from './item-fields'

const STATES = [
  { id: 's1', name: 'En tránsito marítimo' },
  { id: 's2', name: 'Instalado' },
]

describe('ITEM_REQUIREMENT_KEYS (H2)', () => {
  it('son exactamente las claves item.* del catálogo del flujo: una clave nueva obliga a decidir su campo', () => {
    const fromCatalog = PART_FLOW_FIELDS.map((f) => f.fieldKey)
      .filter((k) => k.startsWith('item.'))
      .sort()
    expect(Object.values(ITEM_REQUIREMENT_KEYS).sort()).toEqual(fromCatalog)
  })

  it('cada campo mapeado existe entre los campos del repuesto', () => {
    const known = new Set(ITEM_FIELDS.map((f) => f.key))
    for (const key of Object.keys(ITEM_REQUIREMENT_KEYS)) {
      expect(known.has(key as never)).toBe(true)
    }
  })

  it('los project.* no figuran: no son datos del repuesto', () => {
    expect(
      Object.values(ITEM_REQUIREMENT_KEYS).some((k) =>
        k?.startsWith('project.'),
      ),
    ).toBe(false)
  })
})

describe('itemPhaseLock (H2)', () => {
  const blocking = { s1: ['item.carrier', 'item.container_number'] }

  it('nombra la fase actual con los datos que pide', () => {
    expect(
      itemPhaseLock({ stateId: 's1', surplusAt: null }, STATES, blocking),
    ).toEqual({
      phaseName: 'En tránsito marítimo',
      fieldKeys: ['item.carrier', 'item.container_number'],
    })
  })

  it('una fase que no pide datos no avisa', () => {
    expect(
      itemPhaseLock({ stateId: 's2', surplusAt: null }, STATES, blocking),
    ).toBeNull()
  })

  it('un repuesto en stock está fuera del flujo: no avisa', () => {
    expect(
      itemPhaseLock(
        { stateId: 's1', surplusAt: '2026-10-01T00:00:00Z' },
        STATES,
        blocking,
      ),
    ).toBeNull()
  })
})
