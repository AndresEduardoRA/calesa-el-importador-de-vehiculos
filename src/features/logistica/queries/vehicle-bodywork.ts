import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { Database } from '@/types/database'
import {
  isBodyworkCurrency,
  type BodyworkShop,
  type VehicleBodyworkStatus,
} from '../lib/bodywork'

type StatusRow =
  Database['public']['Functions']['vehicle_bodywork_status']['Returns'][number]

/** La fila cruda de `vehicle_bodywork_status` → lo que pinta la tarjeta. Exportada para los tests. */
export function toBodyworkStatus(row: StatusRow): VehicleBodyworkStatus {
  // Los tipos generados no saben qué columnas son anulables: acá se dice qué puede venir NULL.
  const r = row as {
    [K in keyof StatusRow]: StatusRow[K] | null
  }
  return {
    vehicleId: row.vehicle_id,
    hasRow: r.has_row === true,
    budgetAmount: r.budget_amount,
    budgetCurrency: isBodyworkCurrency(r.budget_currency)
      ? r.budget_currency
      : null,
    shop:
      r.shop_company_id && r.shop_name
        ? { id: r.shop_company_id, name: r.shop_name, phone: r.shop_phone }
        : null,
    notes: r.notes,
    updatedAt: r.updated_at,
    workshopArrivedAt: r.workshop_arrived_at,
    amounts:
      r.can_read_amounts === true && r.paid_amount != null
        ? {
            paid: r.paid_amount,
            paidPct: r.paid_pct,
            bobPerUsd: r.bob_per_usd,
            convertedCount: r.converted_count ?? 0,
            convertedSource: r.converted_source_amount ?? 0,
            unconvertedCount: r.unconverted_count ?? 0,
            unconvertedSource: r.unconverted_source_amount ?? 0,
          }
        : null,
    meetsThreshold: r.meets_threshold,
  }
}

/**
 * La chapería de UN vehículo (`vehicle_bodywork_status`, DEFINER con el gate de la logística del
 * vehículo). `null` si quien mira no lo ve o el vehículo está en la papelera: la RPC no devuelve
 * la fila. Los montos vienen sólo a quien hoy lee esos pagos.
 */
export async function getVehicleBodyworkStatus(
  vehicleId: string,
): Promise<VehicleBodyworkStatus | null> {
  const supabase = await createClient()
  const { data } = await supabase.rpc('vehicle_bodywork_status', {
    p_vehicle_ids: [vehicleId],
  })
  const row = data?.[0]
  return row ? toBodyworkStatus(row) : null
}

/**
 * Los talleres para el selector de chapista (`vehicle_bodywork_shop_options`). Sólo se piden con
 * `logistics.bodywork.write`: sin la clave la RPC da 42501 y la tarjeta no ofrece editar.
 */
export async function getBodyworkShopOptions(): Promise<BodyworkShop[]> {
  const supabase = await createClient()
  const { data } = await supabase.rpc('vehicle_bodywork_shop_options')
  return (data ?? []).map((s) => ({
    id: s.id,
    name: s.name,
    phone: (s.phone as string | null) ?? null,
  }))
}

export interface VehicleBodyworkCardData {
  status: VehicleBodyworkStatus | null
  /** `null` sin permiso de editar: la página no pide la RPC si no hace falta. */
  shopOptions: BodyworkShop[] | null
}

/** Lo que necesita la tarjeta «Chapería» de `/logistica/vehiculo/[id]`. */
export async function getVehicleBodyworkCard(
  vehicleId: string,
  canWrite: boolean,
): Promise<VehicleBodyworkCardData> {
  const [status, shopOptions] = await Promise.all([
    getVehicleBodyworkStatus(vehicleId),
    canWrite ? getBodyworkShopOptions() : Promise.resolve(null),
  ])
  return { status, shopOptions }
}
