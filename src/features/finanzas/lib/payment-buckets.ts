/** Los cuatro estados en que puede estar un pago del mes. */
export type PaymentBucketKey =
  'confirmados' | 'por-confirmar' | 'devoluciones' | 'retenidos'

export interface PaymentRow {
  /** `vehicle_payments.amount_usd` — **nullable**, ver `splitPayments`. */
  amountUsd: number | null
  isConfirmed: boolean
  /** `none | pending | partial | refunded | forfeited` (CHECK de la tabla). */
  refundStatus: string
  refundAmountUsd: number | null
}

export interface PaymentBucket {
  key: PaymentBucketKey
  label: string
  totalUsd: number
  count: number
  /** Filas del bucket cuyo monto en USD no existe (ver `rowsWithoutUsd`). */
  withoutUsd: number
  tone: 'pine' | 'amber' | 'rust' | 'neutral'
}

export interface PaymentSplit {
  buckets: PaymentBucket[]
  /**
   * Filas que no aportaron al total porque su monto vive **solo** en
   * `amount_bob` y la tabla **no guarda el TC de la fila**: el CHECK
   * `payment_needs_amount` exige `amount_usd` o `amount_bob`, pero a diferencia
   * de `vehicle_expenses.amount_usd` (columna generada con el TC del momento)
   * acá no hay nada con qué convertir a posteriori. Cualquier total en USD de
   * pagos es incompleto por diseño del schema, así que se cuenta y se dice.
   */
  rowsWithoutUsd: number
}

const ORDER: {
  key: PaymentBucketKey
  label: string
  tone: PaymentBucket['tone']
}[] = [
  { key: 'confirmados', label: 'Confirmados', tone: 'pine' },
  { key: 'por-confirmar', label: 'Por confirmar', tone: 'amber' },
  { key: 'devoluciones', label: 'Devoluciones', tone: 'rust' },
  { key: 'retenidos', label: 'Anticipos retenidos', tone: 'neutral' },
]

/**
 * A qué bucket cae un pago. **`refund_status` decide primero e
 * `is_confirmed` solo desempata dentro de `none`**, y eso es lo que hace la
 * partición mutuamente excluyente: sin ese orden, un pago confirmado con
 * devolución parcial contaría entero como cobrado *y* otra vez como devuelto.
 */
function bucketOf(row: PaymentRow): PaymentBucketKey {
  if (row.refundStatus === 'forfeited') {
    return 'retenidos'
  }
  if (row.refundStatus !== 'none') {
    // pending (solicitada) | partial | refunded
    return 'devoluciones'
  }
  return row.isConfirmed ? 'confirmados' : 'por-confirmar'
}

/**
 * En qué bucket cae un pago y cuánto aporta.
 *
 * El monto es `amount_usd`, salvo en una devolución: ahí manda
 * `refund_amount_usd` —una `partial` devolvió solo una parte, y sumar el pago
 * entero exageraría lo devuelto—, con caída a `amount_usd` cuando la fila no
 * anotó el monto devuelto. `null` = la fila no tiene monto en USD.
 *
 * Se exporta para que el detalle fila por fila use **la misma** clasificación
 * que los totales: un pago no puede aparecer en un bucket en la tarjeta y en
 * otro en el drawer.
 */
export function classifyPayment(row: PaymentRow): {
  key: PaymentBucketKey
  amountUsd: number | null
} {
  const key = bucketOf(row)
  return {
    key,
    amountUsd:
      key === 'devoluciones'
        ? (row.refundAmountUsd ?? row.amountUsd)
        : row.amountUsd,
  }
}

/**
 * Reparte los pagos de un mes en los cuatro estados en que puede estar un pago,
 * en una partición **mutuamente excluyente**: cada fila viva de
 * `vehicle_payments` cae en exactamente un bucket, así que los cuatro montos se
 * pueden leer juntos sin que ninguna plata esté contada dos veces.
 *
 * Los buckets vacíos se devuelven igual (en cero): son cuatro estados fijos del
 * schema, no una lista de lo que hubo — que "Devoluciones" no aparezca sería
 * indistinguible de que no se consultó.
 */
export function splitPayments(rows: PaymentRow[]): PaymentSplit {
  const buckets = ORDER.map<PaymentBucket>((b) => ({
    ...b,
    totalUsd: 0,
    count: 0,
    withoutUsd: 0,
  }))
  const byKey = new Map(buckets.map((b) => [b.key, b]))

  let rowsWithoutUsd = 0
  for (const row of rows) {
    const { key, amountUsd: amount } = classifyPayment(row)
    const bucket = byKey.get(key)
    if (!bucket) {
      continue
    }
    bucket.count += 1
    if (amount == null) {
      bucket.withoutUsd += 1
      rowsWithoutUsd += 1
      continue
    }
    bucket.totalUsd += amount
  }

  return { buckets, rowsWithoutUsd }
}
