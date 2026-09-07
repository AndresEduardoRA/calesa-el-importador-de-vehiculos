import { describe, expect, it } from 'vitest'
import { resolveViewedRow } from './formula-view-selection'
import type { FormulaVersionHistoryRow } from '@/features/cotizaciones/queries/formula-versions'

function row(
  overrides: Partial<FormulaVersionHistoryRow> & { id: string },
): FormulaVersionHistoryRow {
  return {
    source: 'usa',
    version: null,
    status: 'archived',
    params: {},
    label: null,
    note: null,
    sourceVersionId: null,
    sourceVersion: null,
    createdBy: null,
    createdAt: '2026-01-01T00:00:00Z',
    publishedBy: null,
    publishedAt: null,
    supersededAt: null,
    isAutoNote: false,
    ...overrides,
  }
}

describe('resolveViewedRow', () => {
  it('en modo draft, con borrador y publicada, elige el borrador', () => {
    const draft = row({ id: 'd', status: 'draft' })
    const published = row({ id: 'p', status: 'published', version: 3 })
    const archived = row({ id: 'a', status: 'archived', version: 2 })
    expect(resolveViewedRow([draft, published, archived], 'draft')).toBe(draft)
  })

  it('en modo draft, sin borrador, cae a la publicada', () => {
    const published = row({ id: 'p', status: 'published', version: 1 })
    const archived = row({ id: 'a', status: 'archived', version: 0 })
    expect(resolveViewedRow([published, archived], 'draft')).toBe(published)
  })

  it('en modo draft, sin publicada, se queda con el borrador', () => {
    const draft = row({ id: 'd', status: 'draft' })
    expect(resolveViewedRow([draft], 'draft')).toBe(draft)
  })

  it('con una sola versión en total, la resuelve sea cual sea su estado', () => {
    const onlyRow = row({ id: 'p', status: 'published', version: 1 })
    expect(resolveViewedRow([onlyRow], 'draft')).toBe(onlyRow)
    expect(resolveViewedRow([onlyRow], 'p')).toBe(onlyRow)
  })

  it('sin ninguna fila, devuelve null', () => {
    expect(resolveViewedRow([], 'draft')).toBeNull()
    expect(resolveViewedRow([], 'algun-id')).toBeNull()
  })

  it('con un id concreto, elige esa fila sin importar el estado', () => {
    const draft = row({ id: 'd', status: 'draft' })
    const published = row({ id: 'p', status: 'published', version: 3 })
    const archived = row({ id: 'a', status: 'archived', version: 2 })
    expect(resolveViewedRow([draft, published, archived], 'a')).toBe(archived)
    expect(resolveViewedRow([draft, published, archived], 'p')).toBe(published)
  })
})
