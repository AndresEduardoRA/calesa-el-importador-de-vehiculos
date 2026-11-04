import { describe, expect, it } from 'vitest'
import { applyQuoteListOrder } from '@/features/cotizaciones/queries/quote-list-order'

type Call = [string, { ascending?: boolean; nullsFirst?: boolean } | undefined]

function fakeBuilder() {
  const calls: Call[] = []
  const builder = {
    order(column: string, options?: Call[1]) {
      calls.push([column, options])
      return builder
    },
  }
  return { builder, calls }
}

describe('applyQuoteListOrder', () => {
  it('created_at desc, dealer_pair_id desc nulls last, dealer_container asc, id desc — el sentido de quotes_list_order_idx', () => {
    const { builder, calls } = fakeBuilder()
    expect(applyQuoteListOrder(builder)).toBe(builder)
    expect(calls).toEqual([
      ['created_at', { ascending: false }],
      ['dealer_pair_id', { ascending: false, nullsFirst: false }],
      ['dealer_container', { ascending: true }],
      ['id', { ascending: false }],
    ])
  })
})
