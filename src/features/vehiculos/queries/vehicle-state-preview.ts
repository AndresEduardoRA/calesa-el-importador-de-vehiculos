import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { readWithRetry } from '@/lib/supabase/read-retry'

interface PreviewRow {
  to_state_id: string
  message: string | null
}

/**
 * Lo que la base DIRÍA si se intentara mover el vehículo a cada fase de `toStateIds`, sin
 * moverlo (E2, docs/flujos-por-origen.md §3.6, §12): `stateId → mensaje del rechazo`, sólo de
 * los destinos que la base rechazaría. Un destino que pasa no está en el mapa.
 *
 * **Es el mismo cálculo que `change_vehicle_state`, no un espejo**: la función
 * `preview_vehicle_state_changes` ejecuta la real con la transacción en sólo lectura y devuelve
 * el mensaje que levantaría (mismo gate de rol, mismos documentos, datos y esperas, mismas
 * palabras). Es lo que cubre al selector de fase de la ficha USA cuando las lecturas de
 * `getVehicleLogisticsReference` no alcanzan: quien mueve el vehículo pero no puede LEER lo que
 * frena (un asesor con el rol adicional que no lo registró ni tiene un lead suyo) recibía
 * «sin acceso» y el destino aparecía habilitado; y tampoco mira la cantidad ni el formato de un
 * documento. Una sola llamada por POST, acotada a los destinos de la página.
 *
 * Un fallo no es «nada frena»: se registra, se reintenta una vez (es una lectura: no escribe) y,
 * si sigue, lanza.
 */
export async function getVehicleStateChangePreview(
  vehicleId: string,
  toStateIds: string[],
): Promise<Map<string, string>> {
  if (toStateIds.length === 0) {
    return new Map()
  }
  const supabase = await createClient()
  const rows = await readWithRetry('preview_vehicle_state_changes', () =>
    supabase
      .rpc('preview_vehicle_state_changes', {
        p_vehicle_id: vehicleId,
        p_to_state_ids: toStateIds,
      })
      .returns<PreviewRow[]>(),
  )
  const out = new Map<string, string>()
  for (const row of rows ?? []) {
    if (row.message != null) {
      out.set(row.to_state_id, row.message)
    }
  }
  return out
}
