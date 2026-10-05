import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { readWithRetry } from '@/lib/supabase/read-retry'
import { buildWaitEntries, type WaitEntry } from '@/lib/entity-waits'

/**
 * Las esperas del vehículo a sus repuestos para el panel de la ficha (H10, docs/auditoria-coherencia.md):
 * por cada fase activa que espera a Repuestos y el vehículo todavía no pisó, si frena, si se cumple, si
 * sólo avisa o si NO APLICA y por qué (proyecto cerrado, repuestos a stock…); y las esperas bloqueantes
 * de una fase que ya pisó o pasó y hoy tienen repuestos pendientes (D7). Lo calcula la base
 * (`vehicle_wait_status`, con los mismos hechos que `change_vehicle_state`); acá sólo se redacta con
 * `buildWaitEntries()`. `vehicle_waits()` —lo que lee «Falta …» y la cadena— no se toca.
 *
 * Acotada al id de la página (la RPC recibe una lista de ids). La base ya aplica el gate de quien mira
 * (`can_access_vehicle_logistics`) y no devuelve vehículos en la papelera ni en una fase final: sin filas,
 * sin panel.
 *
 * **Un error lanza**, no cae a `[]`: «sin esperas» porque la lectura falló se leería como «nada que
 * decir».
 */
export async function getVehicleWaitEntries(
  vehicleId: string,
): Promise<WaitEntry[]> {
  const supabase = await createClient()
  const rows = await readWithRetry('vehicle_wait_status', () =>
    supabase.rpc('vehicle_wait_status', { p_vehicle_ids: [vehicleId] }),
  )
  return buildWaitEntries(rows ?? [])
}
