import 'server-only'

import type { createClient } from '@/lib/supabase/server'
import { readWithRetry } from '@/lib/supabase/read-retry'
import {
  toVehicleArrival,
  type VehicleArrival,
  type VehicleArrivalRow,
} from '../lib/vehicle-arrival'

type Supabase = Awaited<ReturnType<typeof createClient>>

/**
 * La llegada del vehículo de **los proyectos que se le pasan** (`project_id` →
 * llegada), por `part_projects_vehicle_status`: una consulta, acotada a los ids
 * de la página (.claude/rules/datos.md, «Acotar una query de seguimiento…»). La regla (fecha
 * del historial, fecha manual, «pasó, sin fecha») es de la base: acá no se
 * recalcula. Un proyecto que quien mira no ve no vuelve en el mapa.
 */
export async function getVehicleArrivals(
  supabase: Supabase,
  projectIds: string[],
): Promise<Map<string, VehicleArrival>> {
  if (projectIds.length === 0) {
    return new Map()
  }
  // Un fallo no es «sin llegada»: se registra, se reintenta una vez y, si sigue, lanza.
  const data = await readWithRetry('part_projects_vehicle_status', () =>
    supabase
      .rpc('part_projects_vehicle_status', { p_project_ids: projectIds })
      .returns<VehicleArrivalRow[]>(),
  )
  return new Map((data ?? []).map((r) => [r.project_id, toVehicleArrival(r)]))
}
