import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { readWithRetry } from '@/lib/supabase/read-retry'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import { deriveProjectStatus, type ProjectStatus } from '../lib/project-status'
import type { VehicleArrival } from '../lib/vehicle-arrival'
import { getPartStates } from './part-states'
import { getVehicleArrivals } from './vehicle-arrival'

/** Techo de filas que devuelve la API en una sola respuesta (`max_rows`). */
const API_MAX_ROWS = 1000

export interface VehiclePartsProject {
  id: string
  status: ProjectStatus
  /** Repuestos en stock (B8): no cuentan en el estado. */
  stockCount: number
  /** `null` si la llegada no se pudo resolver (el vehículo ya no es legible). */
  arrival: VehicleArrival | null
  /** Hay más repuestos que el techo de la API: los conteos son parciales. */
  truncated: boolean
}

export interface VehiclePartsCardData {
  /** `parts.project.write`: ofrece «Crear proyecto de repuestos». */
  canCreate: boolean
  /** `null` = el vehículo no tiene proyecto de repuestos. */
  project: VehiclePartsProject | null
}

/**
 * Lo que necesita la tarjeta «Repuestos» de la ficha de un vehículo (B12,
 * docs/repuestos-y-flujos.md §12): el estado **derivado** del proyecto del
 * vehículo (§6.8), su llegada (B5) y si está cerrado. **Ningún costo**, ni con
 * `parts.cost.read`: los costos viven en el proyecto.
 *
 * Devuelve `null` **sin `parts.project.read`** (ya intersectada con la
 * perspectiva simulada): la página no monta nada, ni marcador ni aviso.
 *
 * Un fallo de lectura nunca se vuelve «sin repuestos»: cada lectura pasa por
 * `readWithRetry` (registra, reintenta una vez, lanza), y lo atrapa el error
 * boundary con su botón de reintentar. Sólo un `maybeSingle` que de verdad no
 * encuentra fila es «sin proyecto».
 */
export async function getVehiclePartsCard(
  vehicleId: string,
): Promise<VehiclePartsCardData | null> {
  const can = await getEffectivePermissions()
  if (!can.has('parts.project.read')) {
    return null
  }
  const canCreate = can.has('parts.project.write')

  const supabase = await createClient()
  const project = await readWithRetry<{
    id: string
    closed_at: string | null
  }>('part_projects (ficha del vehículo)', () =>
    supabase
      .from('part_projects')
      .select('id, closed_at')
      .eq('vehicle_id', vehicleId)
      .maybeSingle(),
  )
  if (!project) {
    return { canCreate, project: null }
  }

  const [items, phases, arrivals] = await Promise.all([
    // Acotada al proyecto (uno solo por vehículo), no a una lista sin cota.
    readWithRetry<{ current_state_id: string; surplus_at: string | null }[]>(
      'part_items (ficha del vehículo)',
      () =>
        supabase
          .from('part_items')
          .select('current_state_id, surplus_at')
          .eq('project_id', project.id)
          .limit(API_MAX_ROWS + 1),
    ),
    getPartStates(),
    getVehicleArrivals(supabase, [project.id]),
  ])

  const rows = items ?? []
  const truncated = rows.length > API_MAX_ROWS
  const visible = truncated ? rows.slice(0, API_MAX_ROWS) : rows
  // Mismo criterio que la página del proyecto: un repuesto en stock no cuenta.
  const work = visible.filter((i) => i.surplus_at == null)

  return {
    canCreate,
    project: {
      id: project.id,
      status: deriveProjectStatus({
        items: work.map((i) => ({ stateId: i.current_state_id })),
        phases,
        closedAt: project.closed_at,
      }),
      stockCount: visible.length - work.length,
      arrival: arrivals.get(project.id) ?? null,
      truncated,
    },
  }
}
