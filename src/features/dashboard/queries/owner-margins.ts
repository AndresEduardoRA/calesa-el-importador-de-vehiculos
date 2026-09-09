import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import { getVehicleMargin } from '@/features/vehiculos/queries/vehicle-margin'
import { boliviaMonthRange, currentBoliviaMonth } from '../lib/bolivia-month'

/**
 * Un vehículo cerrado (con venta registrada) en el mes, con sus números de
 * margen. Los campos monetarios son **los del RPC `get_vehicle_margin`**, no
 * una re-derivación: ver `getOwnerMargins`.
 */
export interface ClosedSaleMargin {
  saleId: string
  vehicleId: string
  vehicleName: string
  lot: string
  saleDate: string
  /** `quotes.computed_total_usd` de la última cotización activa. */
  quotedTotalUsd: number | null
  /** `sales.sale_price_usd` de la venta activa (la columna es nullable). */
  salePriceUsd: number | null
  /** Suma de `vehicle_expenses.amount_usd` vivos. 0, nunca null. */
  realCostUsd: number
  realExternalUsd: number
  realInternalUsd: number
  /** Cotizado − costo real. `null` si no hay `computed_total_usd`. */
  costVarianceUsd: number | null
  /** Venta − costo real. `null` si la venta no tiene precio. */
  marginUsd: number | null
}

export interface OwnerMarginsData {
  rows: ClosedSaleMargin[]
  /** `'YYYY-MM'` del mes consultado, en hora Bolivia. */
  month: string
  /** Suma de los `marginUsd` NO nulos. */
  totalMarginUsd: number
  /** Filas excluidas de `totalMarginUsd` por no tener precio de venta. */
  rowsWithoutPrice: number
  /** false: sin `logistics.margin.read` → el bloque no se renderiza. */
  hasMarginAccess: boolean
  /** true: había más ventas en el mes que `CLOSED_SALES_LIMIT`. */
  truncated: boolean
}

// Los cerrados de un mes son inherentemente pocos: este tope es red de
// seguridad, no un recorte esperado. El orden `sale_date DESC` hace que, si
// alguna vez se excede, sobrevivan las ventas más recientes.
const CLOSED_SALES_LIMIT = 40
// `get_vehicle_margin` es por vehículo, así que hay una llamada por fila. En
// tandas: 40 vehículos son 4 viajes, no 40 secuenciales ni 40 simultáneos
// (cada llamada es SECURITY DEFINER, Postgres no la inlinea).
const MARGIN_BATCH_SIZE = 10

interface SaleRow {
  id: string
  vehicle_id: string | null
  sale_date: string
  created_at: string
  vehicle: { id: string; name: string; lot: string } | null
}

/** Resuelve el embed de PostgREST, que según el caso llega como objeto o array. */
function firstOf<T>(value: T | T[] | null): T | null {
  if (Array.isArray(value)) {
    return value[0] ?? null
  }
  return value
}

async function inBatches<T, R>(
  items: T[],
  size: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = []
  for (let i = 0; i < items.length; i += size) {
    out.push(...(await Promise.all(items.slice(i, i + size).map(fn))))
  }
  return out
}

/**
 * Vehículos con venta registrada en un mes, con cotizado, costo real,
 * desviación presupuestaria y margen real.
 *
 * **Los números salen del RPC `get_vehicle_margin`, no de una fórmula propia.**
 * Se reusa `getVehicleMargin()` de `vehiculos/queries/vehicle-margin.ts` tal
 * cual. Derivar los mismos montos desde `quotes`/`sales`/`vehicle_expenses`
 * habría bastado con 3 queries en lote en vez de 1+N, pero tenía dos costos que
 * no valían la pena: la definición de margen pasaría a existir en dos lugares
 * (riesgo de deriva contra `margin-card.tsx`), y `logistics.margin.read`
 * dejaría de ser un límite real — **ninguna** de las RLS de esas tres tablas
 * exige ese permiso, vive únicamente dentro del RPC. Acá el N está acotado por
 * las ventas de un mes, que son pocas por naturaleza.
 *
 * El corte del mes es de calendario Bolivia, no UTC. `month` (`'YYYY-MM'`) es
 * el único parámetro y por defecto es el mes en curso: el panel de inicio lo
 * omite y `/finanzas` lo pasa para poder mirar meses cerrados y armar la serie
 * de ganancia. **La fórmula no cambia con el parámetro** — sigue siendo la del
 * RPC, solo se mueve la ventana de `sale_date`.
 */
export async function getOwnerMargins(
  month: string = currentBoliviaMonth().month,
): Promise<OwnerMarginsData> {
  const { monthStart, nextMonthStart } = boliviaMonthRange(month)

  const empty: OwnerMarginsData = {
    rows: [],
    month,
    totalMarginUsd: 0,
    rowsWithoutPrice: 0,
    hasMarginAccess: true,
    truncated: false,
  }

  const can = await getEffectivePermissions()
  if (!can.has('logistics.margin.read')) {
    return { ...empty, hasMarginAccess: false }
  }

  const supabase = await createClient()

  const { data } = await supabase
    .from('sales')
    .select(
      'id, vehicle_id, sale_date, created_at, vehicle:vehicles(id, name, lot)',
    )
    .is('deleted_at', null)
    // La FK es ON DELETE SET NULL: una venta sin vehículo no tiene margen.
    .not('vehicle_id', 'is', null)
    .gte('sale_date', monthStart)
    .lt('sale_date', nextMonthStart)
    .order('sale_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(CLOSED_SALES_LIMIT + 1)
    .returns<SaleRow[]>()

  const sales = data ?? []
  const truncated = sales.length > CLOSED_SALES_LIMIT

  // Una fila por vehículo, quedándose con la MISMA venta que elige el RPC
  // (`order by sale_date desc, created_at desc limit 1`). `sales` no tiene
  // unique en `vehicle_id`, así que un vehículo puede tener dos ventas en el
  // mes; sin este desempate el margen quedaría atribuido a la venta
  // equivocada. La query ya viene ordenada por esas dos claves, así que
  // quedarse con la primera aparición de cada vehículo reproduce su criterio.
  const byVehicle = new Map<string, SaleRow>()
  for (const sale of sales.slice(0, CLOSED_SALES_LIMIT)) {
    if (sale.vehicle_id != null && !byVehicle.has(sale.vehicle_id)) {
      byVehicle.set(sale.vehicle_id, sale)
    }
  }
  const unique = [...byVehicle.values()]
  if (unique.length === 0) {
    return { ...empty, truncated }
  }

  const margins = await inBatches(unique, MARGIN_BATCH_SIZE, async (sale) => ({
    sale,
    // El permiso ya se verificó arriba; se pasa `true` para no repetir la
    // consulta de permisos una vez por vehículo.
    margin: await getVehicleMargin(sale.vehicle_id as string, true),
  }))

  const rows = margins.flatMap<ClosedSaleMargin>(({ sale, margin }) => {
    const vehicle = firstOf(sale.vehicle)
    // `margin` es null solo si el RPC falló: el rechazo por permiso ya se
    // descartó arriba. Se omite la fila en vez de mostrar ceros, que se leerían
    // como "no ganamos nada".
    if (margin == null || vehicle == null || sale.vehicle_id == null) {
      return []
    }
    return [
      {
        saleId: sale.id,
        vehicleId: sale.vehicle_id,
        vehicleName: vehicle.name,
        lot: vehicle.lot,
        saleDate: sale.sale_date,
        quotedTotalUsd: margin.quotedTotalUsd,
        salePriceUsd: margin.salePriceUsd,
        realCostUsd: margin.realCostUsd,
        realExternalUsd: margin.realExternalUsd,
        realInternalUsd: margin.realInternalUsd,
        costVarianceUsd: margin.costVarianceUsd,
        marginUsd: margin.marginUsd,
      },
    ]
  })

  return {
    rows,
    month,
    totalMarginUsd: rows.reduce((sum, r) => sum + (r.marginUsd ?? 0), 0),
    rowsWithoutPrice: rows.filter((r) => r.marginUsd == null).length,
    hasMarginAccess: true,
    truncated,
  }
}
