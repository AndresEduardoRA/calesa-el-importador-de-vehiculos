import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { readWithRetry } from '@/lib/supabase/read-retry'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import { deriveProjectStatus } from '../lib/project-status'
import { getPartStates } from './part-states'
import { getVehicleArrivals } from './vehicle-arrival'
import type { VehiclePartsCardData } from './vehicle-parts-card'

/** Techo de filas que devuelve la API en una sola respuesta (`max_rows`). */
const API_MAX_ROWS = 1000

/**
 * Lo que necesita la tarjeta «Repuestos» de la ficha de una **unidad China** (C6,
 * docs/flujos-por-origen.md §3.1, §12): el estado **derivado** del proyecto de la unidad (§6.8), su
 * llegada (con la fase de llegada de China, §3.5) y si está cerrado. Gemela de `getVehiclePartsCard`
 * —la misma forma de resultado, que es lo que dibuja `PartsProjectSummary`—, buscando el proyecto
 * por `china_unit_id`. **Ningún costo**, ni con `parts.cost.read`.
 *
 * Devuelve `null` **sin `parts.project.read`** (ya intersectada con la perspectiva): la página no
 * monta nada, ni marcador ni aviso. Un fallo de lectura nunca se vuelve «sin repuestos»: cada
 * lectura pasa por `readWithRetry` (registra, reintenta una vez, lanza). Sólo un `maybeSingle` que
 * de verdad no encuentra fila es «sin proyecto».
 */
export async function getUnitPartsCard(
  unitId: string,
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
  }>('part_projects (ficha de la unidad)', () =>
    supabase
      .from('part_projects')
      .select('id, closed_at')
      .eq('china_unit_id', unitId)
      .maybeSingle(),
  )
  if (!project) {
    return { canCreate, project: null }
  }

  const [items, phases, arrivals] = await Promise.all([
    // Acotada al proyecto (uno solo por unidad), no a una lista sin cota.
    readWithRetry<{ current_state_id: string; surplus_at: string | null }[]>(
      'part_items (ficha de la unidad)',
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
