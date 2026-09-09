import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { boliviaToday } from '@/lib/dates'
import { shiftMonth } from '@/features/dashboard/lib/bolivia-month'
import {
  AGING_BUCKETS,
  agingBucketFor,
  daysBetween,
  type AgingBucket,
} from '../lib/aging'

export interface ReceivableRow {
  saleId: string
  vehicleId: string
  vehicleName: string
  lot: string
  leadId: string | null
  clientName: string
  saleDate: string
  /** Días desde `sale_date` hasta hoy (calendario Bolivia). */
  days: number
  salePriceUsd: number
  /** Suma de pagos **confirmados y sin devolución** de esa venta. */
  paidUsd: number
  /** Precio − pagado. Siempre > 0: las saldadas no se listan. */
  balanceUsd: number
  bucketKey: AgingBucket['key']
}

export interface AgingRow extends AgingBucket {
  totalUsd: number
  /** Ventas con saldo abierto en el tramo. */
  count: number
}

export interface ReceivablesData {
  buckets: AgingRow[]
  rows: ReceivableRow[]
  totalUsd: number
  /** Ventas con saldo abierto. */
  openCount: number
  /** Ventas de la ventana ya saldadas (no aportan al total). */
  settledCount: number
  /** Ventas sin `sale_price_usd`: no se puede calcular saldo. */
  withoutPrice: number
  /** Ventas cuya FK a `vehicles` quedó en NULL — ver la nota de la función. */
  withoutVehicle: number
  /** true: había más ventas en la ventana que `SALES_SCAN_LIMIT`. */
  truncated: boolean
}

// Una venta con saldo abierto de hace más de dos años no es cobranza, es un
// incobrable — y no cabe en ningún tramo útil. La ventana acota la lectura en
// SQL en vez de traer `sales` entera.
const WINDOW_MONTHS = 24
const SALES_SCAN_LIMIT = 500

interface SaleRow {
  id: string
  vehicle_id: string | null
  lead_id: string
  sale_date: string
  sale_price_usd: number | null
  vehicle: { name: string; lot: string } | null
  lead: { full_name: string } | null
}

/** El embed de PostgREST llega como objeto o array según el caso. */
function firstOf<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : value
}

/**
 * "Por cobrar", por antigüedad: cuánto falta cobrar de cada venta y hace
 * cuánto.
 *
 * **Saldo = `sales.sale_price_usd` − pagos confirmados.** Un pago solo
 * descuenta si cumple las dos condiciones: `is_confirmed` (lo validó admin o
 * dueño) **y** `refund_status = 'none'`. La segunda no es un detalle: una
 * devolución significa que esa plata volvió al cliente, así que seguir
 * restándola del saldo mostraría como cobrado algo que ya no está. Un
 * `forfeited` (anticipo retenido de una reserva perdida) tampoco descuenta:
 * queda a favor de la casa, pero no se imputó a esta venta.
 *
 * **La antigüedad se cuenta desde `sale_date`, no desde el último pago.** Lo
 * que envejece es la venta; un cliente que paga puntual igual cambia de tramo.
 * Los cortes de los tramos y por qué no son 30/60/90 están en `lib/aging.ts`.
 *
 * Dos lecturas, las dos acotadas: las ventas por ventana de fecha
 * (`WINDOW_MONTHS`) y los pagos **por los ids de esa página**
 * (`.in('vehicle_id', …)`), que es la regla de CLAUDE.md — nunca un `.in()` de
 * seguimiento armado con una lista que no se acotó antes.
 *
 * Se excluyen, y se cuentan aparte, las ventas **sin precio** (no hay saldo que
 * calcular) y las que perdieron su vehículo (`sales.vehicle_id` es
 * `ON DELETE SET NULL`): `vehicle_payments.vehicle_id` es `NOT NULL`, así que a
 * una venta sin vehículo no se le puede atribuir ningún pago y aparecería como
 * deuda entera, que sería falso.
 */
export async function getReceivables(): Promise<ReceivablesData> {
  const today = boliviaToday()
  const from = `${shiftMonth(today.slice(0, 7), -WINDOW_MONTHS)}-01`

  const supabase = await createClient()

  const { data } = await supabase
    .from('sales')
    .select(
      'id, vehicle_id, lead_id, sale_date, sale_price_usd, vehicle:vehicles(name, lot), lead:leads(full_name)',
    )
    .is('deleted_at', null)
    .gte('sale_date', from)
    .order('sale_date', { ascending: false })
    .limit(SALES_SCAN_LIMIT + 1)
    .returns<SaleRow[]>()

  const all = data ?? []
  const truncated = all.length > SALES_SCAN_LIMIT
  const sales = all.slice(0, SALES_SCAN_LIMIT)

  const withoutPrice = sales.filter((s) => s.sale_price_usd == null).length
  const withoutVehicle = sales.filter(
    (s) => s.vehicle_id == null && s.sale_price_usd != null,
  ).length

  const usable = sales.filter(
    (s): s is SaleRow & { vehicle_id: string; sale_price_usd: number } =>
      s.vehicle_id != null && s.sale_price_usd != null,
  )

  const empty: ReceivablesData = {
    buckets: AGING_BUCKETS.map((b) => ({ ...b, totalUsd: 0, count: 0 })),
    rows: [],
    totalUsd: 0,
    openCount: 0,
    settledCount: 0,
    withoutPrice,
    withoutVehicle,
    truncated,
  }
  if (usable.length === 0) {
    return empty
  }

  // Acotada a los vehículos de la página de ventas de arriba.
  const { data: paymentRows } = await supabase
    .from('vehicle_payments')
    .select('vehicle_id, lead_id, amount_usd')
    .is('deleted_at', null)
    .eq('is_confirmed', true)
    .eq('refund_status', 'none')
    .in(
      'vehicle_id',
      usable.map((s) => s.vehicle_id),
    )

  // La clave es el par (vehículo, cliente): `vehicle_payments` referencia los
  // dos, igual que `sales`, y un mismo vehículo puede haberse vendido a dos
  // clientes distintos a lo largo del tiempo.
  const paidByPair = new Map<string, number>()
  for (const p of paymentRows ?? []) {
    const key = `${p.vehicle_id}|${p.lead_id}`
    paidByPair.set(key, (paidByPair.get(key) ?? 0) + (p.amount_usd ?? 0))
  }

  let settledCount = 0
  const rows: ReceivableRow[] = []

  for (const sale of usable) {
    const paidUsd = paidByPair.get(`${sale.vehicle_id}|${sale.lead_id}`) ?? 0
    const balanceUsd = sale.sale_price_usd - paidUsd
    // Un saldo en cero o negativo (pagó de más) está cobrado: no es cobranza.
    if (balanceUsd <= 0) {
      settledCount += 1
      continue
    }
    const vehicle = firstOf(sale.vehicle)
    const lead = firstOf(sale.lead)
    const days = daysBetween(sale.sale_date, today)
    rows.push({
      saleId: sale.id,
      vehicleId: sale.vehicle_id,
      vehicleName: vehicle?.name ?? 'Vehículo sin nombre',
      lot: vehicle?.lot ?? '—',
      leadId: sale.lead_id,
      // El embed vuelve NULL si el lead está borrado (soft delete): la RLS de
      // `leads` filtra `deleted_at is null`, la venta sobrevive igual.
      clientName: lead?.full_name ?? 'Cliente dado de baja',
      saleDate: sale.sale_date,
      days,
      salePriceUsd: sale.sale_price_usd,
      paidUsd,
      balanceUsd,
      bucketKey: agingBucketFor(days).key,
    })
  }

  // Lo más viejo primero: es el orden en que se reclama.
  rows.sort((a, b) => b.days - a.days)

  const buckets = AGING_BUCKETS.map<AgingRow>((bucket) => {
    const mine = rows.filter((r) => r.bucketKey === bucket.key)
    return {
      ...bucket,
      totalUsd: mine.reduce((sum, r) => sum + r.balanceUsd, 0),
      count: mine.length,
    }
  })

  return {
    buckets,
    rows,
    totalUsd: rows.reduce((sum, r) => sum + r.balanceUsd, 0),
    openCount: rows.length,
    settledCount,
    withoutPrice,
    withoutVehicle,
    truncated,
  }
}
