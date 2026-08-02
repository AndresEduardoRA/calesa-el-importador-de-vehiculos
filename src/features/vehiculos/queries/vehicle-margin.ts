import 'server-only'

import { createClient } from '@/lib/supabase/server'

export interface VehicleMargin {
  quoteId: string | null
  quotedTotalUsd: number | null
  saleId: string | null
  salePriceUsd: number | null
  realCostUsd: number
  realExternalUsd: number
  realInternalUsd: number
  /** Cotizado - real: desviación presupuestaria ("¿nos pasamos?"). `null`
   *  si el vehículo no tiene cotización activa. */
  costVarianceUsd: number | null
  /** Venta - real: margen real ("¿ganamos?"). `null` si no hay venta
   *  registrada — NO confundir con $0 (0 significa "no ganamos nada"). */
  marginUsd: number | null
}

interface VehicleMarginRpcResult {
  vehicle_id: string
  quote_id: string | null
  quoted_total_usd: number | null
  sale_id: string | null
  sale_price_usd: number | null
  real_cost_usd: number
  real_external_usd: number
  real_internal_usd: number
  cost_variance_usd: number | null
  margin_usd: number | null
}

/**
 * Costo real vs. cotizado vs. precio de venta de un vehículo
 * (`get_vehicle_margin()`, migración `20260731090006`). La función es
 * `SECURITY DEFINER` con el chequeo de permiso ADENTRO
 * (`has_permission('logistics.margin.read')`) y levanta `'Sin permisos'` si
 * no corresponde — acá se atrapa ese error sin romper la página, mismo
 * criterio que cualquier RPC que puede rechazar por rol.
 * `canReadMargin` (ya resuelto por `getLogisticsPermissions()`, que
 * intersecta el rol real con la perspectiva simulada) evita la llamada de
 * entrada cuando ya se sabe que no corresponde — evita depender solo del
 * `catch` para el caso esperado (un asesor mirando la ficha).
 */
export async function getVehicleMargin(
  vehicleId: string,
  canReadMargin: boolean,
): Promise<VehicleMargin | null> {
  if (!canReadMargin) {
    return null
  }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('get_vehicle_margin', {
    p_vehicle_id: vehicleId,
  })
  if (error || !data) {
    return null
  }
  const raw = data as unknown as VehicleMarginRpcResult
  return {
    quoteId: raw.quote_id,
    quotedTotalUsd: raw.quoted_total_usd,
    saleId: raw.sale_id,
    salePriceUsd: raw.sale_price_usd,
    realCostUsd: raw.real_cost_usd,
    realExternalUsd: raw.real_external_usd,
    realInternalUsd: raw.real_internal_usd,
    costVarianceUsd: raw.cost_variance_usd,
    marginUsd: raw.margin_usd,
  }
}
