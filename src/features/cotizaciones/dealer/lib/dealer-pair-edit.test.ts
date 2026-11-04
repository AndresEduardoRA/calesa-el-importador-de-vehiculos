import { describe, expect, it } from 'vitest'

import {
  buildDealerPairForEdit,
  latestTimestamp,
  type DealerPairEditRow,
} from './dealer-pair-edit'

function row(
  container: number | null,
  over: Partial<DealerPairEditRow> = {},
): DealerPairEditRow {
  return {
    id: `id-${container}`,
    dealer_container: container,
    transport: container === 20 ? 9000 : 5300,
    hybrid_export_cost: 0,
    dealer_destination: 'Miami',
    updated_at: '2026-11-04T16:46:03.605304+00:00',
    ...over,
  }
}

describe('latestTimestamp', () => {
  it('conserva los microsegundos: devuelve el string, no un Date', () => {
    const a = '2026-11-04T16:46:03.605304+00:00'
    expect(latestTimestamp(a, a)).toBe(a)
    // Un Date los perdería: ...605Z
    expect(new Date(a).toISOString()).not.toBe(a)
  })

  it.each([
    ['2026-11-04T16:46:03.12+00:00', '2026-11-04T16:46:03.123+00:00'],
    ['2026-11-04T16:46:03+00:00', '2026-11-04T16:46:03.5+00:00'],
    ['2026-11-04T16:46:03.1+00:00', '2026-11-04T16:46:03.100001+00:00'],
    ['2026-11-04T16:46:03.999+00:00', '2026-11-04T16:46:04+00:00'],
  ])('%s es anterior a %s, en cualquier orden', (older, newer) => {
    expect(latestTimestamp(older, newer)).toBe(newer)
    expect(latestTimestamp(newer, older)).toBe(newer)
  })
})

describe('buildDealerPairForEdit', () => {
  it('indexa por contenedor y toma el token de las dos filas', () => {
    const pair = buildDealerPairForEdit('p1', [
      row(40, { updated_at: '2026-11-04T16:46:03.7+00:00' }),
      row(20),
    ])
    expect(pair?.pairId).toBe('p1')
    expect(pair?.rows[20].id).toBe('id-20')
    expect(pair?.rows[40].id).toBe('id-40')
    expect(pair?.updatedAt).toBe('2026-11-04T16:46:03.7+00:00')
  })

  it('con las dos iguales (el caso normal) el token es el de cualquiera', () => {
    expect(buildDealerPairForEdit('p1', [row(20), row(40)])?.updatedAt).toBe(
      '2026-11-04T16:46:03.605304+00:00',
    )
  })

  it.each([
    ['ninguna fila', []],
    ['una sola', [row(20)]],
    ['dos de 20', [row(20), row(20, { id: 'otro' })]],
    ['una suelta mezclada', [row(20), row(null)]],
    ['tres', [row(20), row(40), row(40, { id: 'x' })]],
  ])('%s: no es una pareja', (_name, rows) => {
    expect(buildDealerPairForEdit('p1', rows)).toBeNull()
  })
})
