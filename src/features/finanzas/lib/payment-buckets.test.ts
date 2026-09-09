import { describe, expect, it } from 'vitest'
import {
  classifyPayment,
  splitPayments,
  type PaymentRow,
} from './payment-buckets'

function payment(overrides: Partial<PaymentRow> = {}): PaymentRow {
  return {
    amountUsd: 1000,
    isConfirmed: true,
    refundStatus: 'none',
    refundAmountUsd: null,
    ...overrides,
  }
}

const total = (rows: PaymentRow[]) =>
  splitPayments(rows).buckets.reduce((sum, b) => sum + b.totalUsd, 0)

describe('classifyPayment', () => {
  it('reparte los cinco refund_status del CHECK en los cuatro buckets', () => {
    expect(classifyPayment(payment()).key).toBe('confirmados')
    expect(classifyPayment(payment({ isConfirmed: false })).key).toBe(
      'por-confirmar',
    )
    expect(classifyPayment(payment({ refundStatus: 'pending' })).key).toBe(
      'devoluciones',
    )
    expect(classifyPayment(payment({ refundStatus: 'partial' })).key).toBe(
      'devoluciones',
    )
    expect(classifyPayment(payment({ refundStatus: 'refunded' })).key).toBe(
      'devoluciones',
    )
    expect(classifyPayment(payment({ refundStatus: 'forfeited' })).key).toBe(
      'retenidos',
    )
  })

  it('refund_status manda sobre is_confirmed', () => {
    // Un pago confirmado con devolución NO es "confirmado": si lo fuera,
    // contaría entero como cobrado y otra vez como devuelto.
    expect(
      classifyPayment(payment({ isConfirmed: true, refundStatus: 'partial' }))
        .key,
    ).toBe('devoluciones')
    expect(
      classifyPayment(payment({ isConfirmed: false, refundStatus: 'refunded' }))
        .key,
    ).toBe('devoluciones')
  })

  it('en una devolución parcial suma lo devuelto, no el pago entero', () => {
    expect(
      classifyPayment(
        payment({
          amountUsd: 4000,
          refundStatus: 'partial',
          refundAmountUsd: 1200,
        }),
      ).amountUsd,
    ).toBe(1200)
  })

  it('cae a amount_usd cuando la devolución no anotó monto', () => {
    expect(
      classifyPayment(
        payment({
          amountUsd: 4000,
          refundStatus: 'refunded',
          refundAmountUsd: null,
        }),
      ).amountUsd,
    ).toBe(4000)
  })
})

describe('splitPayments', () => {
  it('siempre devuelve los cuatro buckets, aunque estén vacíos', () => {
    const { buckets } = splitPayments([])
    expect(buckets.map((b) => b.key)).toEqual([
      'confirmados',
      'por-confirmar',
      'devoluciones',
      'retenidos',
    ])
    expect(buckets.every((b) => b.totalUsd === 0 && b.count === 0)).toBe(true)
  })

  it('es una partición: cada fila cuenta en exactamente un bucket', () => {
    const rows = [
      payment(),
      payment({ isConfirmed: false }),
      payment({ refundStatus: 'pending' }),
      payment({ refundStatus: 'partial', refundAmountUsd: 300 }),
      payment({ refundStatus: 'refunded' }),
      payment({ refundStatus: 'forfeited' }),
    ]
    const { buckets } = splitPayments(rows)
    expect(buckets.reduce((sum, b) => sum + b.count, 0)).toBe(rows.length)
  })

  it('un pago parcialmente devuelto no se cuenta dos veces', () => {
    const parcial = payment({
      amountUsd: 4000,
      isConfirmed: true,
      refundStatus: 'partial',
      refundAmountUsd: 1200,
    })
    const { buckets } = splitPayments([parcial])
    const byKey = new Map(buckets.map((b) => [b.key, b]))
    expect(byKey.get('confirmados')?.totalUsd).toBe(0)
    expect(byKey.get('confirmados')?.count).toBe(0)
    expect(byKey.get('devoluciones')?.totalUsd).toBe(1200)
    // 1200, no 5200 (= 4000 confirmado + 1200 devuelto).
    expect(total([parcial])).toBe(1200)
  })

  it('cuenta aparte las filas sin monto en USD en vez de sumarlas como cero', () => {
    const split = splitPayments([
      payment({ amountUsd: null }),
      payment({ amountUsd: 500 }),
    ])
    expect(split.rowsWithoutUsd).toBe(1)
    const confirmados = split.buckets.find((b) => b.key === 'confirmados')
    expect(confirmados?.count).toBe(2)
    expect(confirmados?.withoutUsd).toBe(1)
    expect(confirmados?.totalUsd).toBe(500)
  })

  it('un refund_status desconocido cae en devoluciones, no se pierde', () => {
    // El CHECK de la tabla lo impide hoy, pero la columna es `text`: si algún
    // día se agrega un valor, tiene que seguir contándose en algún lado.
    const { buckets, rowsWithoutUsd } = splitPayments([
      payment({ refundStatus: 'chargeback' }),
    ])
    expect(buckets.reduce((sum, b) => sum + b.count, 0)).toBe(1)
    expect(rowsWithoutUsd).toBe(0)
  })
})
