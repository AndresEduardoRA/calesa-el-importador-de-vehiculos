import { describe, expect, it } from 'vitest'
import { unitPhaseLock } from './unit-requirements'
import type { ChinaRequirement } from '../types'

function req(over: Partial<ChinaRequirement>): ChinaRequirement {
  return {
    id: 'r',
    stateId: 's1',
    kind: 'field',
    fieldKey: 'unit.carrier',
    waitPartStateId: null,
    documentTypeId: null,
    documentTypeName: null,
    minFiles: 1,
    maxFiles: null,
    allowedMimeTypes: null,
    isBlocking: true,
    ...over,
  }
}

const STATES = [
  { id: 's1', name: 'Embarcado' },
  { id: 's2', name: 'Entregado' },
]

describe('unitPhaseLock (H2)', () => {
  it('junta los datos BLOQUEANTES de la fase actual y la nombra', () => {
    const lock = unitPhaseLock('s1', STATES, [
      req({ id: 'a', fieldKey: 'unit.carrier' }),
      req({ id: 'b', fieldKey: 'unit.vin' }),
    ])
    expect(lock).toEqual({
      phaseName: 'Embarcado',
      fieldKeys: ['unit.carrier', 'unit.vin'],
    })
  })

  it('un requisito que sólo avisa no frena: no entra', () => {
    expect(unitPhaseLock('s1', STATES, [req({ isBlocking: false })])).toBeNull()
  })

  it('sólo cuentan los datos: ni las esperas ni los documentos', () => {
    expect(
      unitPhaseLock('s1', STATES, [
        req({ kind: 'wait', fieldKey: null, waitPartStateId: 'p1' }),
        req({ kind: 'document', fieldKey: null, documentTypeId: 'd1' }),
      ]),
    ).toBeNull()
  })

  it('sólo cuenta la fase ACTUAL, no las otras', () => {
    expect(unitPhaseLock('s2', STATES, [req({ stateId: 's1' })])).toBeNull()
  })

  it('una fase que no está en la lista no inventa un nombre', () => {
    expect(unitPhaseLock('s9', STATES, [req({ stateId: 's9' })])).toBeNull()
  })
})
