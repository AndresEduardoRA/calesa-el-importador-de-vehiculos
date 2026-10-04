import { describe, expect, it } from 'vitest'
import { declaredUnits, describeOrdinal, unitOrdinals } from './unit-ordinal'

/**
 * «Unidad 2 de 3» (docs/flujos-por-origen.md §2.2): un cálculo por `(created_at, id)` y no una
 * columna. Las unidades de una misma llamada comparten `created_at`, así que desempata el id.
 */

describe('declaredUnits', () => {
  it('sin cantidad anotada vale 1', () => {
    expect(declaredUnits(undefined)).toBe(1)
    expect(declaredUnits(null)).toBe(1)
    expect(declaredUnits(0)).toBe(1)
  })
  it('lo anotado, si es >= 1', () => {
    expect(declaredUnits(3)).toBe(3)
  })
})

describe('unitOrdinals', () => {
  const T = '2026-10-04T10:00:00.123456+00:00'

  it('ordena por created_at y desempata por id', () => {
    const out = unitOrdinals(
      [
        { id: 'c', quoteId: 'q', createdAt: T },
        { id: 'a', quoteId: 'q', createdAt: T },
        { id: 'b', quoteId: 'q', createdAt: '2026-10-04T09:00:00+00:00' },
      ],
      new Map([['q', 3]]),
    )
    expect(out.get('b')).toEqual({ position: 1, total: 3 })
    expect(out.get('a')).toEqual({ position: 2, total: 3 })
    expect(out.get('c')).toEqual({ position: 3, total: 3 })
  })

  it('el total es lo que cubre la venta, no cuántas hay creadas', () => {
    const out = unitOrdinals(
      [{ id: 'a', quoteId: 'q', createdAt: T }],
      new Map([['q', 3]]),
    )
    expect(out.get('a')).toEqual({ position: 1, total: 3 })
  })

  it('sin cantidad anotada la venta cubre 1', () => {
    const out = unitOrdinals(
      [{ id: 'a', quoteId: 'q', createdAt: T }],
      new Map(),
    )
    expect(out.get('a')).toEqual({ position: 1, total: 1 })
  })

  it('nunca queda el total por debajo del lugar (hay más creadas que lo anotado)', () => {
    const out = unitOrdinals(
      [
        { id: 'a', quoteId: 'q', createdAt: T },
        { id: 'b', quoteId: 'q', createdAt: '2026-10-04T11:00:00+00:00' },
      ],
      new Map([['q', 1]]),
    )
    expect(out.get('b')).toEqual({ position: 2, total: 2 })
  })

  it('cada venta tiene su cuenta; una unidad sin cotización no tiene lugar', () => {
    const out = unitOrdinals(
      [
        { id: 'a', quoteId: 'q1', createdAt: T },
        { id: 'b', quoteId: 'q2', createdAt: T },
        { id: 'x', quoteId: null, createdAt: T },
      ],
      new Map([
        ['q1', 2],
        ['q2', 5],
      ]),
    )
    expect(out.get('a')).toEqual({ position: 1, total: 2 })
    expect(out.get('b')).toEqual({ position: 1, total: 5 })
    expect(out.has('x')).toBe(false)
  })

  it('al borrar una, las siguientes suben un lugar', () => {
    const all = [
      { id: 'a', quoteId: 'q', createdAt: '2026-10-04T08:00:00+00:00' },
      { id: 'b', quoteId: 'q', createdAt: '2026-10-04T09:00:00+00:00' },
      { id: 'c', quoteId: 'q', createdAt: '2026-10-04T10:00:00+00:00' },
    ]
    const declared = new Map([['q', 3]])
    expect(unitOrdinals(all, declared).get('c')?.position).toBe(3)
    expect(
      unitOrdinals(
        all.filter((u) => u.id !== 'b'),
        declared,
      ).get('c')?.position,
    ).toBe(2)
  })

  it('los microsegundos de distinto largo se ordenan bien (el "+" va antes que cualquier dígito)', () => {
    const out = unitOrdinals(
      [
        { id: 'a', quoteId: 'q', createdAt: '2026-10-04T10:00:00.5+00:00' },
        { id: 'b', quoteId: 'q', createdAt: '2026-10-04T10:00:00.50001+00:00' },
        { id: 'c', quoteId: 'q', createdAt: '2026-10-04T10:00:00.09+00:00' },
      ],
      new Map([['q', 3]]),
    )
    expect(out.get('c')?.position).toBe(1)
    expect(out.get('a')?.position).toBe(2)
    expect(out.get('b')?.position).toBe(3)
  })
})

describe('describeOrdinal', () => {
  it('«Unidad 2 de 3»', () => {
    expect(describeOrdinal({ position: 2, total: 3 })).toBe('Unidad 2 de 3')
  })
  it('una venta de una sola unidad, o sin cotización, dice «Unidad» a secas', () => {
    expect(describeOrdinal({ position: 1, total: 1 })).toBe('Unidad')
    expect(describeOrdinal(null)).toBe('Unidad')
  })
})
