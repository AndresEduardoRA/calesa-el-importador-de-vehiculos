import { describe, expect, it } from 'vitest'
import { excludeQuote, isDeliveredQuoteEntry } from './vehicle-quote-status'

describe('excludeQuote', () => {
  it('deja la lista intacta sin id a excluir', () => {
    const items = [{ id: 'a' }, { id: 'b' }]
    expect(excludeQuote(items)).toEqual(items)
    expect(excludeQuote(items, null)).toEqual(items)
    expect(excludeQuote(items, undefined)).toEqual(items)
  })

  it('saca la cotización en edición para que no cuente contra sí misma', () => {
    const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
    expect(excludeQuote(items, 'b')).toEqual([{ id: 'a' }, { id: 'c' }])
  })

  it('no falla si el id a excluir no está en la lista', () => {
    const items = [{ id: 'a' }]
    expect(excludeQuote(items, 'zzz')).toEqual(items)
  })

  it('no muta la lista original', () => {
    const items = [{ id: 'a' }, { id: 'b' }]
    excludeQuote(items, 'a')
    expect(items).toEqual([{ id: 'a' }, { id: 'b' }])
  })
})

describe('isDeliveredQuoteEntry', () => {
  it('es entregada con kind final y status active', () => {
    expect(
      isDeliveredQuoteEntry({ id: '1', kind: 'final', status: 'active' }),
    ).toBe(true)
  })

  it('una preventa activa no es entregada', () => {
    expect(
      isDeliveredQuoteEntry({ id: '1', kind: 'preliminary', status: 'active' }),
    ).toBe(false)
  })

  it('una final invalidada no es entregada', () => {
    expect(
      isDeliveredQuoteEntry({ id: '1', kind: 'final', status: 'invalid' }),
    ).toBe(false)
  })

  it('una final reportada no es entregada (solo status: active cuenta)', () => {
    expect(
      isDeliveredQuoteEntry({ id: '1', kind: 'final', status: 'reported' }),
    ).toBe(false)
  })
})
