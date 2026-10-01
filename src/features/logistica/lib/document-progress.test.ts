import { describe, expect, it } from 'vitest'

import { computeDocumentProgress } from './document-progress'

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
