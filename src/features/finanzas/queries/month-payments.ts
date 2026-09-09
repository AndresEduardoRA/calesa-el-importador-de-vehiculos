import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { boliviaMonthRange } from '@/features/dashboard/lib/bolivia-month'
import {
  classifyPayment,
  splitPayments,
  type PaymentBucket,
  type PaymentBucketKey,
  type PaymentRow,
} from '../lib/payment-buckets'

export interface MonthPaymentRow {
  id: string
  concept: string
  paymentDate: string
  vehicleName: string
  lot: string
  clientName: string
  /** El monto que aporta a su bucket (en devoluciones, lo devuelto). */
  amountUsd: number | null
  bucketKey: PaymentBucketKey
  refundStatus: string
}

export interface MonthPaymentsData {
  buckets: PaymentBucket[]
  rows: MonthPaymentRow[]
  month: string
  /** Total movido en el mes: la suma de los cuatro buckets. */
  totalUsd: number
  /** Filas sin monto en USD — ver `PaymentSplit.rowsWithoutUsd`. */
  rowsWithoutUsd: number
  /** true: había más pagos en el mes que `PAYMENT_SCAN_LIMIT`. */
  truncated: boolean
}

// Un mes de pagos son decenas de filas. Tope explícito, como el resto.
const PAYMENT_SCAN_LIMIT = 2000

interface PaymentQueryRow {
  id: string
  concept: string
  payment_date: string
  amount_usd: number | null
  is_confirmed: boolean
  refund_status: string
  refund_amount_usd: number | null
  vehicle: { name: string; lot: string } | null
  lead: { full_name: string } | null
}

function firstOf<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : value
}

/**
 * Los pagos con fecha en el mes, repartidos en los cuatro estados en que puede
 * estar un pago. La partición y su regla de "nada contado dos veces" viven en
 * `lib/payment-buckets.ts`, que es puro y tiene test.
 *
 * La lectura viene acotada al mes en SQL (`payment_date` entre el 1 y el 1 del
 * siguiente, calendario Bolivia) y pide solo las columnas que se muestran.
 *
 * ⚠ **El total en USD puede quedar incompleto y la UI lo dice.** El CHECK
 * `payment_needs_amount` exige `amount_usd` **o** `amount_bob`, y la fila **no
 * guarda el TC** con el que se hizo el pago (a diferencia de
 * `vehicle_expenses.amount_usd`, que es generada con el TC del momento). Un
 * pago cargado solo en bolivianos no se puede convertir a posteriori sin
 * inventar un tipo de cambio, así que no se suma: se cuenta en
 * `rowsWithoutUsd` y se avisa.
 *
 * No lleva gate de permiso propio: la RLS de `vehicle_payments` ya limita la
 * lectura a admin/owner o al asesor del lead, y esta pantalla es exclusiva del
 * dueño (ver el guard de `/finanzas`).
 */
export async function getMonthPayments(
  month: string,
): Promise<MonthPaymentsData> {
  const { monthStart, nextMonthStart } = boliviaMonthRange(month)
  const supabase = await createClient()

  const { data } = await supabase
    .from('vehicle_payments')
    .select(
      'id, concept, payment_date, amount_usd, is_confirmed, refund_status, refund_amount_usd, vehicle:vehicles(name, lot), lead:leads(full_name)',
    )
    .is('deleted_at', null)
    .gte('payment_date', monthStart)
    .lt('payment_date', nextMonthStart)
    .order('payment_date', { ascending: false })
    .limit(PAYMENT_SCAN_LIMIT + 1)
    .returns<PaymentQueryRow[]>()

  const all = data ?? []
  const truncated = all.length > PAYMENT_SCAN_LIMIT
  const payments = all.slice(0, PAYMENT_SCAN_LIMIT)

  const toPaymentRow = (p: PaymentQueryRow): PaymentRow => ({
    amountUsd: p.amount_usd,
    isConfirmed: p.is_confirmed,
    refundStatus: p.refund_status,
    refundAmountUsd: p.refund_amount_usd,
  })

  const { buckets, rowsWithoutUsd } = splitPayments(payments.map(toPaymentRow))

  // El bucket y el monto de cada fila salen de `classifyPayment`, la MISMA
  // función que alimenta los totales: un pago no puede caer en un bucket en la
  // tarjeta y en otro en el detalle.
  const rows = payments.map<MonthPaymentRow>((p) => {
    const { key, amountUsd } = classifyPayment(toPaymentRow(p))
    const vehicle = firstOf(p.vehicle)
    const lead = firstOf(p.lead)
    return {
      id: p.id,
      concept: p.concept,
      paymentDate: p.payment_date,
      vehicleName: vehicle?.name ?? 'Vehículo sin nombre',
      lot: vehicle?.lot ?? '—',
      clientName: lead?.full_name ?? 'Cliente dado de baja',
      amountUsd,
      bucketKey: key,
      refundStatus: p.refund_status,
    }
  })

  return {
    buckets,
    rows,
    month,
    totalUsd: buckets.reduce((sum, b) => sum + b.totalUsd, 0),
    rowsWithoutUsd,
    truncated,
  }
}
