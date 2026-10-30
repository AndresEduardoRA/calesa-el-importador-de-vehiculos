import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getCurrentProfile } from '@/features/auth/lib/auth'
import {
  diagnoseZeroRows,
  UPDATE_FAILURE_MESSAGES,
  type UpdateActor,
} from '@/features/vehiculos/lib/update-failure'
import type { UpdateVehicleResult } from '@/features/vehiculos/types'

/**
 * Quién es la sesión para decidir si la base le deja actualizar un vehículo.
 * `null` = sin sesión o sin perfil. `getCurrentProfile` está cacheada por
 * request: pedirlo desde cada lookup no suma viajes.
 */
export async function getUpdateActor(): Promise<UpdateActor | null> {
  const profile = await getCurrentProfile()
  if (!profile) {
    return null
  }
  return {
    id: profile.id,
    role: profile.role,
    isBlocked: profile.is_blocked,
  }
}

/**
 * Un UPDATE de `vehicles` que afectó 0 filas sin error: la RLS no avisa. Relee
 * el vehículo con la sesión de quien guarda y dice por qué (papelera, otro
 * dueño, bloqueado, o ningún motivo conocido). El resultado ya trae el texto.
 */
export async function explainZeroRowUpdate(
  vehicleId: string,
): Promise<Required<UpdateVehicleResult>> {
  const supabase = await createClient()
  const [actor, { data: row }] = await Promise.all([
    getUpdateActor(),
    supabase
      .from('vehicles')
      .select('created_by')
      .eq('id', vehicleId)
      .maybeSingle(),
  ])
  const reason = diagnoseZeroRows(actor, row)
  return { reason, error: UPDATE_FAILURE_MESSAGES[reason] }
}
