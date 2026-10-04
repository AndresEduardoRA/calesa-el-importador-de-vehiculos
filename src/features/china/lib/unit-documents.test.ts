import { describe, expect, it } from 'vitest'
import {
  CHINA_PREFIX,
  buildChinaDocumentPath,
  documentRequirementsOf,
  requirementsForNextPhases,
} from './unit-documents'
import type { ChinaRequirement, ChinaState, ChinaTransition } from '../types'

function state(id: string, name: string, over: Partial<ChinaState> = {}) {
  return {
    id,
    name,
    color: '#888888',
    isInitial: false,
    isFinal: false,
    isActive: true,
    sortOrder: 0,
    ...over,
  } satisfies ChinaState
}

function doc(
  id: string,
  stateId: string,
  typeName: string | null,
  over: Partial<ChinaRequirement> = {},
): ChinaRequirement {
  return {
    id,
    stateId,
    kind: 'document',
    fieldKey: null,
    waitPartStateId: null,
    documentTypeId: `tipo-${id}`,
    documentTypeName: typeName,
    minFiles: 1,
    maxFiles: null,
    allowedMimeTypes: null,
    isBlocking: true,
    ...over,
  }
}

const FIELD: ChinaRequirement = {
  id: 'f',
  stateId: 's-emb',
  kind: 'field',
  fieldKey: 'unit.vin',
  waitPartStateId: null,
  documentTypeId: null,
  documentTypeName: null,
  minFiles: 1,
  maxFiles: null,
  allowedMimeTypes: null,
  isBlocking: true,
}

describe('documentRequirementsOf', () => {
  it('se queda sólo con los requisitos de documento, con la forma que entiende el evaluador', () => {
    const wait: ChinaRequirement = { ...FIELD, id: 'w', kind: 'wait' }
    expect(
      documentRequirementsOf([
        FIELD,
        wait,
        doc('bl', 's-emb', 'BL', {
          minFiles: 2,
          maxFiles: 4,
          allowedMimeTypes: ['application/pdf'],
          isBlocking: false,
        }),
      ]),
    ).toEqual([
      {
        stateId: 's-emb',
        documentTypeId: 'tipo-bl',
        documentTypeName: 'BL',
        minFiles: 2,
        maxFiles: 4,
        allowedMimeTypes: ['application/pdf'],
        isBlocking: false,
      },
    ])
  })

  it('un documento cuyo tipo no se pudo leer se muestra con «—», nunca con un nombre inventado', () => {
    expect(
      documentRequirementsOf([doc('x', 's1', null)])[0]?.documentTypeName,
    ).toBe('—')
  })

  it('un documento sin tipo (no debería existir: el CHECK lo impide) no se lista', () => {
    expect(
      documentRequirementsOf([doc('x', 's1', 'BL', { documentTypeId: null })]),
    ).toEqual([])
  })
})

describe('requirementsForNextPhases (lo que pide la próxima fase)', () => {
  const states = [
    state('s-pag', 'Pagado', { isInitial: true }),
    state('s-emb', 'Embarcado'),
    state('s-ent', 'Entregado', { isFinal: true }),
    state('s-vieja', 'Vieja', { isActive: false }),
  ]
  const transitions: ChinaTransition[] = [
    { fromStateId: 's-pag', toStateId: 's-emb' },
    { fromStateId: 's-pag', toStateId: 's-ent' },
    { fromStateId: 's-pag', toStateId: 's-vieja' },
    { fromStateId: 's-emb', toStateId: 's-ent' },
  ]
  const requirements = documentRequirementsOf([
    doc('dui', 's-emb', 'DUI'),
    doc('bl', 's-emb', 'BL'),
    doc('fin', 's-ent', 'Acta de entrega'),
    doc('vieja', 's-vieja', 'De una fase jubilada'),
  ])

  it('agrupa por destino alcanzable, ordena por nombre y no ofrece una fase jubilada', () => {
    const groups = requirementsForNextPhases(
      's-pag',
      states,
      transitions,
      requirements,
    )
    expect(groups.map((g) => g.state.name)).toEqual(['Embarcado', 'Entregado'])
    expect(groups[0]?.requirements.map((r) => r.documentTypeName)).toEqual([
      'BL',
      'DUI',
    ])
  })

  it('sólo mira las salidas de la fase actual', () => {
    const groups = requirementsForNextPhases(
      's-emb',
      states,
      transitions,
      requirements,
    )
    expect(groups.map((g) => g.state.name)).toEqual(['Entregado'])
  })

  it('un destino que no pide ningún archivo no aparece, y sin salidas no hay nada', () => {
    expect(requirementsForNextPhases('s-pag', states, transitions, [])).toEqual(
      [],
    )
    expect(
      requirementsForNextPhases('s-ent', states, transitions, requirements),
    ).toEqual([])
  })
})

describe('buildChinaDocumentPath', () => {
  it('es china/{unidad}/{uuid}-{archivo}: el segundo segmento es la unidad, como exige el CHECK de la tabla', () => {
    const path = buildChinaDocumentPath('u-1', 'BL Final (v2).pdf', 'abc-123')
    expect(path).toBe('china/u-1/abc-123-BL_Final_v2.pdf')
    expect(path.startsWith(CHINA_PREFIX)).toBe(true)
    expect(path.split('/')[1]).toBe('u-1')
  })

  it('un nombre con barras no se cuela como una ruta ni escapa de la carpeta de la unidad', () => {
    const path = buildChinaDocumentPath('u-1', '../../parts/x/y.pdf', 'z')
    expect(path.split('/')).toHaveLength(3)
    expect(path.startsWith('china/u-1/')).toBe(true)
  })

  it('dos subidas del mismo archivo no comparten objeto (el uuid los separa)', () => {
    expect(buildChinaDocumentPath('u', 'a.pdf', '1')).not.toBe(
      buildChinaDocumentPath('u', 'a.pdf', '2'),
    )
  })
})
