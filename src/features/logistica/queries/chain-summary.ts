import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { requireProfile } from '@/features/auth/lib/auth'
import { logisticsRelationFor } from '../lib/vehicle-scope'
import type { LogisticsFilters } from '../lib/logistics-filters'

export interface ChainPhaseSummary {
  /** `null` = el grupo «Fuera de la cadena» (fases jubiladas, §E.1). */
  stateId: string | null
  vehicleCount: number
  /** No pueden avanzar al destino siguiente por un documento bloqueante. */
  blockedCount: number
  expectedDocs: number
  approvedDocs: number
}

/**
 * Conteo por fase de La cadena: cuántos vehículos, cuántos trabados por un
 * documento, y el aprobados/esperados de documentación — todo agregado en SQL.
 *
 * **Por qué un RPC y no un `.in()` de ids.** El antecesor de este cálculo
 * (`getDocumentCoverage`) listaba hasta 500 vehículos y preguntaba sus
 * documentos con `.in('vehicle_id', <500 uuids>)`: ~18,5 KB de URL contra un
 * techo medido de **208 uuids** —209 devuelven `414 Request-URI Too Large`,
 * porque el límite es el buffer de ~8 KiB de la línea de request de nginx
 * dentro de Kong, no nada de PostgREST—. Un `.rpc()` viaja por **POST con los
 * argumentos en el body**, así que la request es de tamaño constante y el
 * techo deja de estar en el camino. De paso el conteo pasa a ser exacto a
 * cualquier N: no queda ninguna cota que avisar.
 *
 * **El alcance del asesor no se filtra acá.** `logistics_chain_summary()` es
 * `SECURITY INVOKER` sobre `logistics_vehicles` / `logistics_vehicles_scoped`,
 * así que el recorte lo aplica la MISMA definición que recorta las filas de la
 * lista. Lo único que decide TypeScript es cuál de las dos, y lo decide contra
 * el rol REAL —nunca la perspectiva simulada—, igual que
 * `getAdvisorVehicleScope`.
 *
 * **No recibe `filters.fases` a propósito.** La cinta de la cabecera muestra
 * siempre las 12 fases con su cero (§E.2: ahí el cero es información), y filtrar
 * por fase no cambia cuántos vehículos hay en cada fase — solo cuáles se
 * listan abajo.
 *
 * Una fase sin vehículos **no vuelve en el resultado**: el llamante completa
 * los ceros con el catálogo de fases, que ya tiene.
 */
export async function getChainSummary(
  filters: LogisticsFilters,
  q?: string,
): Promise<ChainPhaseSummary[]> {
  const supabase = await createClient()
  const profile = await requireProfile()

  const scoped =
    logisticsRelationFor(profile.role) === 'logistics_vehicles_scoped'

  // `exactOptionalPropertyTypes`: los args opcionales del RPC no aceptan
  // `undefined` explícito, van por spread condicional.
  const { data, error } = await supabase.rpc('logistics_chain_summary', {
    p_scoped: scoped,
    ...(q ? { p_q: q } : {}),
    ...(filters.minDays != null ? { p_min_days: filters.minDays } : {}),
    // `p_shipment_id` conserva su nombre pero ahora recibe la REFERENCIA del
    // embarque (o 'none'), no un id: la RPC la compara sin distinguir
    // mayúsculas ni espacios.
    ...(filters.shipmentRef ? { p_shipment_id: filters.shipmentRef } : {}),
    ...(filters.declarationId
      ? { p_declaration_id: filters.declarationId }
      : {}),
    ...(filters.aforo.length > 0 ? { p_aforo: filters.aforo } : {}),
    ...(filters.pendingDocsOnly != null
      ? { p_pending_docs_only: filters.pendingDocsOnly }
      : {}),
  })

  if (error) {
    return []
  }

  return (data ?? []).map((row) => ({
    // El tipo generado dice `string` porque PostgreSQL no marca nullable las
    // columnas de un `RETURNS TABLE`; la fila «Fuera de la cadena» sí llega
    // con `state_id` en null.
    stateId: (row.state_id as string | null) ?? null,
    vehicleCount: row.vehicle_count ?? 0,
    blockedCount: row.blocked_count ?? 0,
    expectedDocs: row.expected_docs ?? 0,
    approvedDocs: row.approved_docs ?? 0,
  }))
}
