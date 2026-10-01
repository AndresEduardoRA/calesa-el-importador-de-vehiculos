import { describe, expect, it } from 'vitest'

import {
  computeTransitionBlock,
  nameTransitionBlock,
  type DocumentRequirementCheck,
  type ApprovedDocumentFacts,
} from './state-transition'

const TRANSITIONS = new Map([['a', new Set(['b'])]])

function doc(
  overrides: Partial<DocumentRequirementCheck> & {
    document_type_id: string
    name: string
  },
): DocumentRequirementCheck {
  return {
    min_files: 1,
    max_files: null,
    allowed_mime_types: null,
    ...overrides,
  }
}

describe('computeTransitionBlock', () => {
  it('sin transición configurada', () => {
    const reason = computeTransitionBlock({
      fromStateId: 'a',
      toStateId: 'z',
      transitionsFrom: TRANSITIONS,
      requirementsByState: new Map(),
      approvedDocs: [],
    })
    expect(reason).toBe('Sin transición configurada entre esos estados.')
  })

  it('la forma de siempre: sin aprobar, bloquea con el nombre solo (sin detalle)', () => {
    const reason = computeTransitionBlock({
      fromStateId: 'a',
      toStateId: 'b',
      transitionsFrom: TRANSITIONS,
      requirementsByState: new Map([
        ['b', [doc({ document_type_id: 'dui', name: 'DUI' })]],
      ]),
      approvedDocs: [],
    })
    expect(reason).toBe('Falta: DUI')
  })

  it('la forma de siempre: aprobado, no bloquea', () => {
    const reason = computeTransitionBlock({
      fromStateId: 'a',
      toStateId: 'b',
      transitionsFrom: TRANSITIONS,
      requirementsByState: new Map([
        ['b', [doc({ document_type_id: 'dui', name: 'DUI' })]],
      ]),
      approvedDocs: [{ document_type_id: 'dui', mime_type: 'application/pdf' }],
    })
    expect(reason).toBeNull()
  })

  it('cantidad: menos de min_files aprobados agrega "(N de min_files)"', () => {
    const approved: ApprovedDocumentFacts[] = [
      { document_type_id: 'fotos', mime_type: 'image/jpeg' },
    ]
    const reason = computeTransitionBlock({
      fromStateId: 'a',
      toStateId: 'b',
      transitionsFrom: TRANSITIONS,
      requirementsByState: new Map([
        [
          'b',
          [
            doc({
              document_type_id: 'fotos',
              name: 'Fotos de carga',
              min_files: 4,
            }),
          ],
        ],
      ]),
      approvedDocs: approved,
    })
    expect(reason).toBe('Falta: Fotos de carga (1 de 4)')
  })

  it('cantidad: alcanzado min_files, no bloquea', () => {
    const approved: ApprovedDocumentFacts[] = [
      { document_type_id: 'fotos', mime_type: null },
      { document_type_id: 'fotos', mime_type: null },
    ]
    const reason = computeTransitionBlock({
      fromStateId: 'a',
      toStateId: 'b',
      transitionsFrom: TRANSITIONS,
      requirementsByState: new Map([
        [
          'b',
          [doc({ document_type_id: 'fotos', name: 'Fotos', min_files: 2 })],
        ],
      ]),
      approvedDocs: approved,
    })
    expect(reason).toBeNull()
  })

  it('tope: más de max_files aprobados agrega "(hay N, máx. M)" aunque min_files ya esté cubierto', () => {
    const approved: ApprovedDocumentFacts[] = Array.from({ length: 6 }, () => ({
      document_type_id: 'fotos',
      mime_type: 'image/jpeg',
    }))
    const reason = computeTransitionBlock({
      fromStateId: 'a',
      toStateId: 'b',
      transitionsFrom: TRANSITIONS,
      requirementsByState: new Map([
        [
          'b',
          [doc({ document_type_id: 'fotos', name: 'Fotos', max_files: 4 })],
        ],
      ]),
      approvedDocs: approved,
    })
    expect(reason).toBe('Falta: Fotos (hay 6, máx. 4)')
  })

  it('formato: un documento aprobado con mime_type que no matchea agrega "(sólo X)"', () => {
    const reason = computeTransitionBlock({
      fromStateId: 'a',
      toStateId: 'b',
      transitionsFrom: TRANSITIONS,
      requirementsByState: new Map([
        [
          'b',
          [
            doc({
              document_type_id: 'dui',
              name: 'DUI',
              allowed_mime_types: ['application/pdf'],
            }),
          ],
        ],
      ]),
      approvedDocs: [{ document_type_id: 'dui', mime_type: 'image/jpeg' }],
    })
    expect(reason).toBe('Falta: DUI (sólo application/pdf)')
  })

  it('formato: mime_type NULL (documento viejo) cuenta para cualquier allowed_mime_types', () => {
    const reason = computeTransitionBlock({
      fromStateId: 'a',
      toStateId: 'b',
      transitionsFrom: TRANSITIONS,
      requirementsByState: new Map([
        [
          'b',
          [
            doc({
              document_type_id: 'dui',
              name: 'DUI',
              allowed_mime_types: ['application/pdf'],
            }),
          ],
        ],
      ]),
      approvedDocs: [{ document_type_id: 'dui', mime_type: null }],
    })
    expect(reason).toBeNull()
  })

  it('dato: un requisito de campo bloqueante no satisfecho bloquea con su etiqueta', () => {
    const reason = computeTransitionBlock({
      fromStateId: 'a',
      toStateId: 'b',
      transitionsFrom: TRANSITIONS,
      requirementsByState: new Map(),
      approvedDocs: [],
      fieldRequirementsByState: new Map([
        ['b', [{ field_key: 'transport.carrier', label: 'Naviera' }]],
      ]),
      isFieldSet: () => false,
    })
    expect(reason).toBe('Falta: Naviera')
  })

  it('dato: satisfecho, no bloquea', () => {
    const reason = computeTransitionBlock({
      fromStateId: 'a',
      toStateId: 'b',
      transitionsFrom: TRANSITIONS,
      requirementsByState: new Map(),
      approvedDocs: [],
      fieldRequirementsByState: new Map([
        ['b', [{ field_key: 'transport.carrier', label: 'Naviera' }]],
      ]),
      isFieldSet: (key) => key === 'transport.carrier',
    })
    expect(reason).toBeNull()
  })

  it('sin fieldRequirementsByState/isFieldSet (llamante viejo): sigue viendo sólo el bloqueo documental', () => {
    const reason = computeTransitionBlock({
      fromStateId: 'a',
      toStateId: 'b',
      transitionsFrom: TRANSITIONS,
      requirementsByState: new Map([
        ['b', [doc({ document_type_id: 'dui', name: 'DUI' })]],
      ]),
      approvedDocs: [{ document_type_id: 'dui', mime_type: null }],
    })
    expect(reason).toBeNull()
  })

  it('documento y dato faltando a la vez: los dos aparecen en la misma lista', () => {
    const reason = computeTransitionBlock({
      fromStateId: 'a',
      toStateId: 'b',
      transitionsFrom: TRANSITIONS,
      requirementsByState: new Map([
        ['b', [doc({ document_type_id: 'dui', name: 'DUI' })]],
      ]),
      approvedDocs: [],
      fieldRequirementsByState: new Map([
        ['b', [{ field_key: 'transport.carrier', label: 'Naviera' }]],
      ]),
      isFieldSet: () => false,
    })
    expect(reason).toBe('Falta: DUI, Naviera')
  })
})

describe('nameTransitionBlock', () => {
  it('reviste con el nombre del destino', () => {
    expect(nameTransitionBlock('Falta: DUI, Naviera', 'En patio')).toBe(
      'Falta DUI y Naviera para entrar a En patio',
    )
  })

  it('pasa cualquier otro mensaje tal cual', () => {
    expect(
      nameTransitionBlock(
        'Sin transición configurada entre esos estados.',
        'En patio',
      ),
    ).toBe('Sin transición configurada entre esos estados.')
  })
})
