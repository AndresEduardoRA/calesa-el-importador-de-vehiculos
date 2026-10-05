import { describe, expect, it } from 'vitest'
import {
  buildGroupPatch,
  commonGroupTransport,
  describeGroupWritten,
  groupPatchDateError,
  initialGroupDraft,
  isEmptyGroupPatch,
} from './shipment-group-transport'
import type { ShipmentGroupTransport } from '../types'

function t(over: Partial<ShipmentGroupTransport> = {}): ShipmentGroupTransport {
  return {
    carrierId: 'c1',
    carrierName: 'MSC',
    originPortId: 'p1',
    originPortName: 'Houston',
    destinationPortId: 'p2',
    destinationPortName: 'Arica',
    departedAt: '2026-10-01',
    eta: '2026-10-20',
    ...over,
  }
}

describe('el transporte común del embarque', () => {
  it('un campo igual en todos es «same»; distinto, «mixed»; y el formulario abre vacío donde varía', () => {
    const common = commonGroupTransport([t(), t({ eta: '2026-10-22' })])
    expect(common.carrierId).toEqual({ kind: 'same', value: 'c1' })
    expect(common.eta).toEqual({ kind: 'mixed' })
    const draft = initialGroupDraft(common)
    expect(draft.carrierId).toBe('c1')
    expect(draft.eta).toBe('')
  })

  it('sin vehículos no hay nada que contradecir', () => {
    expect(commonGroupTransport([]).carrierId).toEqual({
      kind: 'same',
      value: '',
    })
  })
})

describe('el cambio que viaja a la base', () => {
  const draft = initialGroupDraft(commonGroupTransport([t()]))

  it('sólo lo tocado; vacío limpia (null); nunca la referencia ni el contenedor', () => {
    const patch = buildGroupPatch(
      { ...draft, carrierId: '', eta: '2026-10-25' },
      new Set(['carrierId', 'eta']),
    )
    expect(patch).toEqual({ carrier_company_id: null, eta: '2026-10-25' })
    expect(Object.keys(patch)).not.toContain('booking_reference')
    expect(isEmptyGroupPatch(buildGroupPatch(draft, new Set()))).toBe(true)
  })

  it('las dos fechas al revés se rechazan antes de llegar a la base', () => {
    expect(
      groupPatchDateError({ departed_at: '2026-10-10', eta: '2026-10-01' }),
    ).toBe('La llegada estimada no puede ser anterior a la salida.')
    expect(groupPatchDateError({ eta: '2026-10-01' })).toBeNull()
  })

  it('dice cuántos vehículos escribió', () => {
    expect(describeGroupWritten(0)).toContain('no hubo nada que cambiar')
    expect(describeGroupWritten(1)).toBe(
      'Se actualizó el transporte de 1 vehículo.',
    )
    expect(describeGroupWritten(3)).toBe(
      'Se actualizó el transporte de 3 vehículos.',
    )
  })
})
