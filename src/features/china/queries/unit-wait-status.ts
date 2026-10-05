import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { readWithRetry } from '@/lib/supabase/read-retry'
import { buildWaitEntries, type WaitEntry } from '@/lib/entity-waits'

/**
 * Las esperas de la unidad a sus repuestos para el panel de la ficha (H10, docs/auditoria-coherencia.md):
 * gemela de `getVehicleWaitEntries()`. Por cada fase activa que espera a Repuestos y la unidad todavía no
 * pisó, si frena, si se cumple, si sólo avisa o si NO APLICA y por qué (proyecto cerrado, repuestos a
 * stock…); y las esperas bloqueantes de una fase que ya pisó o pasó y hoy tienen repuestos pendientes. Lo
 * calcula la base (`china_unit_wait_status`, con los mismos hechos que `change_china_unit_state`); acá sólo
 * se redacta con `buildWaitEntries()`. `china_unit_waits()` —lo que lee «Falta …»— no se toca.
 *
 * Acotada al id de la página. La base la devuelve sólo con `china.unit.read` y no devuelve unidades en una
 * fase final: sin filas, sin panel.
 *
 * **Un error lanza**, no cae a `[]`: «sin esperas» porque la lectura falló se leería como «nada que
 * decir».
 */
export async function getUnitWaitEntries(unitId: string): Promise<WaitEntry[]> {
  const supabase = await createClient()
  const rows = await readWithRetry('china_unit_wait_status', () =>
    supabase.rpc('china_unit_wait_status', { p_unit_ids: [unitId] }),
  )
  return buildWaitEntries(rows ?? [])
}
