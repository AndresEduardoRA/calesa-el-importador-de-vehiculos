import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getCurrentProfile } from '@/features/auth/lib/auth'
import {
  diagnoseZeroRows,
  UPDATE_FAILURE_MESSAGES,
  type UpdateActor,
} from '@/features/vehiculos/lib/update-failure'
import type {
  UpdateVehicleResult,
  VehicleUpdateAccess,
} from '@/features/vehiculos/types'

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
 * Relee el vehículo con la sesión de quien consulta y aplica la regla de la
 * policy `"vehicles: editar"`: papelera (la fila no se ve), bloqueado, otro
 * dueño, o ningún motivo conocido.
 */
async function diagnoseVehicle(vehicleId: string) {
  const supabase = await createClient()
  const [actor, { data: row }] = await Promise.all([
    getUpdateActor(),
    supabase
      .from('vehicles')
      .select('created_by')
      .eq('id', vehicleId)
      .maybeSingle(),
  ])
  return diagnoseZeroRows(actor, row)
}

/**
 * Un UPDATE de `vehicles` que afectó 0 filas sin error: la RLS no avisa. Dice
 * por qué (papelera, otro dueño, bloqueado, o ningún motivo conocido). El
 * resultado ya trae el texto.
 */
export async function explainZeroRowUpdate(
  vehicleId: string,
): Promise<Required<UpdateVehicleResult>> {
  const reason = await diagnoseVehicle(vehicleId)
  return { reason, error: UPDATE_FAILURE_MESSAGES[reason] }
}

/**
 * ¿Puede quien consulta actualizar este vehículo? Es el mismo diagnóstico que
 * `explainZeroRowUpdate`, antes de intentarlo: `unknown` (ningún motivo
 * conocido) es «se puede». Lo usa el lápiz de editar del cotizador para no
 * mostrarse a quien la base va a rechazar.
 */
export async function readVehicleUpdateAccess(
  vehicleId: string,
): Promise<VehicleUpdateAccess> {
  const reason = await diagnoseVehicle(vehicleId)
  return reason === 'unknown' ? 'allowed' : reason
}
