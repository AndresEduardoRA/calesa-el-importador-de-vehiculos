import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  approvedDocumentCounts,
  approvedDocumentTypeIds,
  computeDocumentProgress,
  documentsByType,
  isDocumentRequirementCovered,
  isMultiFileRequirement,
} from './document-progress'

const STATE_SORT_ORDER = new Map([
  ['s1', 10],
  ['s2', 20],
])

describe('computeDocumentProgress', () => {
  it('la forma de siempre (min_files ausente = 1): Set de presencia, igual que antes de A5b', () => {
    const progress = computeDocumentProgress({
      requirements: [
        { state_id: 's1', document_type_id: 'dui' },
        { state_id: 's1', document_type_id: 'mic' },
      ],
      approvedTypeIds: new Set(['dui']),
      stateSortOrder: STATE_SORT_ORDER,
      currentSortOrder: 10,
    })
    expect(progress).toEqual({ approved: 1, expected: 2 })
  })

  it('cantidad (A5b): min_files > 1 pesa más de 1 en "esperado", y "aprobado" se clampa a min_files', () => {
    const progress = computeDocumentProgress({
      requirements: [
        { state_id: 's1', document_type_id: 'fotos', min_files: 4 },
      ],
      approvedTypeIds: new Map([['fotos', 6]]),
      stateSortOrder: STATE_SORT_ORDER,
      currentSortOrder: 10,
    })
    // Esperado = min_files (4), no 1. Aprobado se clampa a min_files: 6
    // aprobadas no cuentan como "sobre-cumplido", el tope es otra regla
    // (change_vehicle_state la evalúa aparte).
    expect(progress).toEqual({ approved: 4, expected: 4 })
  })

  it('cantidad: menos aprobadas que min_files cuenta sólo lo que hay', () => {
    const progress = computeDocumentProgress({
      requirements: [
        { state_id: 's1', document_type_id: 'fotos', min_files: 4 },
      ],
      approvedTypeIds: new Map([['fotos', 1]]),
      stateSortOrder: STATE_SORT_ORDER,
      currentSortOrder: 10,
    })
    expect(progress).toEqual({ approved: 1, expected: 4 })
  })

  it('sin estado actual en el tablero, da 0/0', () => {
    const progress = computeDocumentProgress({
      requirements: [{ state_id: 's1', document_type_id: 'dui' }],
      approvedTypeIds: new Set(),
      stateSortOrder: STATE_SORT_ORDER,
      currentSortOrder: null,
    })
    expect(progress).toEqual({ approved: 0, expected: 0 })
  })
})

describe('approvedDocumentCounts (A6)', () => {
  it('cuenta aprobados por tipo, no sólo presencia', () => {
    const counts = approvedDocumentCounts([
      { document_type_id: 'fotos', status: 'approved', expires_on: null },
      { document_type_id: 'fotos', status: 'approved', expires_on: null },
      { document_type_id: 'fotos', status: 'rejected', expires_on: null },
      { document_type_id: 'dui', status: 'uploaded', expires_on: null },
    ])
    expect(counts).toEqual(new Map([['fotos', 2]]))
  })

  it('sin aprobados, da un mapa vacío', () => {
    expect(
      approvedDocumentCounts([
        { document_type_id: 'dui', status: 'uploaded', expires_on: null },
      ]),
    ).toEqual(new Map())
  })
})

describe('un documento vencido no cuenta (paso 4: el espejo de la línea de la base)', () => {
  const TODAY = '2026-10-08'
  const approved = (expires_on: string | null) => ({
    document_type_id: 'seguro',
    status: 'approved',
    expires_on,
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('sin fecha cuenta como siempre; vence hoy vale (todo el día); vence mañana vale; venció ayer no cuenta', () => {
    expect(approvedDocumentCounts([approved(null)], TODAY)).toEqual(
      new Map([['seguro', 1]]),
    )
    expect(approvedDocumentCounts([approved('2026-10-08')], TODAY)).toEqual(
      new Map([['seguro', 1]]),
    )
    expect(approvedDocumentCounts([approved('2026-10-09')], TODAY)).toEqual(
      new Map([['seguro', 1]]),
    )
    expect(approvedDocumentCounts([approved('2026-10-07')], TODAY)).toEqual(
      new Map(),
    )
    expect(approvedDocumentTypeIds([approved('2026-10-07')], TODAY)).toEqual(
      new Set(),
    )
    expect(approvedDocumentTypeIds([approved('2026-10-08')], TODAY)).toEqual(
      new Set(['seguro']),
    )
  })

  it('dos aprobados, el viejo vencido y el nuevo vigente: cuenta uno (un requisito de un archivo pasa)', () => {
    const counts = approvedDocumentCounts(
      [approved('2026-10-01'), approved('2027-10-01')],
      TODAY,
    )
    expect(counts).toEqual(new Map([['seguro', 1]]))
    expect(
      isDocumentRequirementCovered(
        { minFiles: 1, maxFiles: 1 },
        counts.get('seguro') ?? 0,
      ),
    ).toBe(true)
  })

  it('por revisar o rechazado con fecha: no cuentan, igual que hoy', () => {
    expect(
      approvedDocumentCounts(
        [
          {
            document_type_id: 'seguro',
            status: 'uploaded',
            expires_on: '2027-01-01',
          },
          {
            document_type_id: 'seguro',
            status: 'rejected',
            expires_on: '2027-01-01',
          },
        ],
        TODAY,
      ),
    ).toEqual(new Map())
  })

  it('el borde: de 20:00 a 24:00 de La Paz UTC ya es mañana, y el que vence hoy sigue contando (hoy es el de La Paz)', () => {
    vi.useFakeTimers()
    // 2026-10-08 23:30 en La Paz = 2026-10-09 03:30 UTC.
    vi.setSystemTime(new Date('2026-10-09T03:30:00Z'))
    expect(approvedDocumentCounts([approved('2026-10-08')])).toEqual(
      new Map([['seguro', 1]]),
    )
    // 2026-10-09 00:00 en La Paz: ya venció.
    vi.setSystemTime(new Date('2026-10-09T04:00:00Z'))
    expect(approvedDocumentCounts([approved('2026-10-08')])).toEqual(new Map())
  })
})

describe('documentsByType (A6)', () => {
  it('agrupa todos los vivos por tipo, preservando el orden de entrada', () => {
    const a = { document_type_id: 'fotos', id: 'a' }
    const b = { document_type_id: 'fotos', id: 'b' }
    const c = { document_type_id: 'dui', id: 'c' }
    const byType = documentsByType([a, b, c])
    expect(byType.get('fotos')).toEqual([a, b])
    expect(byType.get('dui')).toEqual([c])
  })

  it('un tipo sin documentos no aparece en el mapa', () => {
    expect(documentsByType([]).get('fotos')).toBeUndefined()
  })
})

describe('isMultiFileRequirement', () => {
  it('«un archivo» es mínimo 1 y máximo 1, y nada más', () => {
    expect(isMultiFileRequirement({ minFiles: 1, maxFiles: 1 })).toBe(false)
  })

  it('sin tope (max NULL) es de varios, aunque el mínimo sea 1', () => {
    expect(isMultiFileRequirement({ minFiles: 1, maxFiles: null })).toBe(true)
  })

  it('cualquier otro mínimo o máximo es de varios', () => {
    expect(isMultiFileRequirement({ minFiles: 1, maxFiles: 3 })).toBe(true)
    expect(isMultiFileRequirement({ minFiles: 2, maxFiles: 2 })).toBe(true)
    expect(isMultiFileRequirement({ minFiles: 2, maxFiles: null })).toBe(true)
  })
})

describe('isDocumentRequirementCovered', () => {
  it('sin tope, alcanza con llegar al mínimo y 3 aprobados no frenan', () => {
    const req = { minFiles: 1, maxFiles: null }
    expect(isDocumentRequirementCovered(req, 0)).toBe(false)
    expect(isDocumentRequirementCovered(req, 1)).toBe(true)
    expect(isDocumentRequirementCovered(req, 3)).toBe(true)
  })

  it('frena por debajo del mínimo', () => {
    expect(isDocumentRequirementCovered({ minFiles: 2, maxFiles: 4 }, 1)).toBe(
      false,
    )
    expect(isDocumentRequirementCovered({ minFiles: 2, maxFiles: 4 }, 2)).toBe(
      true,
    )
  })

  it('frena también por encima del tope, igual que la base', () => {
    expect(isDocumentRequirementCovered({ minFiles: 1, maxFiles: 2 }, 3)).toBe(
      false,
    )
    expect(isDocumentRequirementCovered({ minFiles: 1, maxFiles: 2 }, 2)).toBe(
      true,
    )
  })
})
