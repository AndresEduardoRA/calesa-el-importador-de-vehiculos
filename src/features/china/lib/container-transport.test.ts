import { describe, expect, it } from 'vitest'
import {
  buildContainerPatch,
  commonTransport,
  describeWritten,
  initialDraft,
  isEmptyPatch,
  patchDateError,
  type ContainerTransportDraftKey,
} from './container-transport'
import { EMPTY_TRANSPORT, type UnitTransport } from '../types'

function transport(over: Partial<UnitTransport> = {}): UnitTransport {
  return { ...EMPTY_TRANSPORT, ...over }
}

const NONE = new Set<ContainerTransportDraftKey>()

describe('commonTransport', () => {
  it('un campo igual en todas es «same»; uno que difiere, «mixed»', () => {
    const common = commonTransport([
      transport({ carrierId: 'c1', eta: '2026-11-10', booking: 'BK' }),
      transport({ carrierId: 'c1', eta: '2026-11-12', booking: 'BK' }),
    ])
    expect(common.carrierId).toEqual({ kind: 'same', value: 'c1' })
    expect(common.booking).toEqual({ kind: 'same', value: 'BK' })
    expect(common.eta).toEqual({ kind: 'mixed' })
  })

  it('vacío en todas es «same» y vacío; vacío en una y lleno en otra es «mixed»', () => {
    expect(commonTransport([transport(), transport()]).carrierId).toEqual({
      kind: 'same',
      value: '',
    })
    expect(
      commonTransport([transport({ carrierId: 'c1' }), transport()]).carrierId,
    ).toEqual({ kind: 'mixed' })
  })

  it('sin unidades no hay nada que contradecir', () => {
    expect(commonTransport([]).eta).toEqual({ kind: 'same', value: '' })
  })
})

describe('initialDraft', () => {
  it('muestra el valor común y deja vacío donde varía', () => {
    const draft = initialDraft(
      commonTransport([
        transport({ carrierId: 'c1', eta: '2026-11-10' }),
        transport({ carrierId: 'c1', eta: '2026-11-12' }),
      ]),
    )
    expect(draft.carrierId).toBe('c1')
    expect(draft.eta).toBe('')
  })
})

describe('buildContainerPatch', () => {
  const draft = initialDraft(
    commonTransport([transport({ carrierId: 'c1', booking: 'BK' })]),
  )

  it('sin campos tocados el cambio está vacío: no se pisa lo que varía', () => {
    expect(isEmptyPatch(buildContainerPatch(draft, NONE))).toBe(true)
  })

  it('lleva sólo lo tocado, con el texto recortado', () => {
    const patch = buildContainerPatch(
      { ...draft, booking: '  BK-2  ', eta: '2026-11-20' },
      new Set<ContainerTransportDraftKey>(['booking', 'eta']),
    )
    expect(patch).toEqual({ booking_reference: 'BK-2', eta: '2026-11-20' })
  })

  it('un campo tocado y vacío LIMPIA (null); uno sin tocar y vacío no viaja', () => {
    const patch = buildContainerPatch(
      { ...draft, carrierId: '' },
      new Set<ContainerTransportDraftKey>(['carrierId']),
    )
    expect(patch).toEqual({ carrier_company_id: null })
    expect(patch).not.toHaveProperty('booking_reference')
  })
})

describe('patchDateError', () => {
  it('sólo valida cuando el cambio fija las dos fechas', () => {
    expect(
      patchDateError({ departed_at: '2026-11-10', eta: '2026-11-01' }),
    ).toBe('La llegada estimada no puede ser anterior a la salida.')
    expect(
      patchDateError({ departed_at: '2026-11-10', eta: '2026-11-10' }),
    ).toBeNull()
    expect(patchDateError({ eta: '2026-01-01' })).toBeNull()
    expect(patchDateError({ departed_at: null, eta: '2026-01-01' })).toBeNull()
  })
})

describe('describeWritten', () => {
  it('cuenta unidades, y dice cuando no hubo nada que cambiar', () => {
    expect(describeWritten(0)).toMatch(/no hubo nada que cambiar/)
    expect(describeWritten(1)).toBe('Se actualizó el transporte de 1 unidad.')
    expect(describeWritten(3)).toBe('Se actualizó el transporte de 3 unidades.')
  })
})
