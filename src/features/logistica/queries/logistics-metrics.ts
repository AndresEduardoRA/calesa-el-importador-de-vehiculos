import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'

/**
 * Duración por etapa logística — métrica #3 del panel (§2.2.2 del rediseño).
 *
 * Lee `logistics_state_durations` (migración `20260822140000`), que ya viene
 * agregada por estado: una fila por fase, cardinalidad fija. El historial de
 * `vehicle_state_history` **nunca cruza a TypeScript** — emparejar cada
 * tránsito con el siguiente (`LEAD` particionado por vehículo) obligaría a
 * traerlo entero, que es el error que corrigió la vista `logistics_vehicles`.
 */

export interface PhaseDurationRow {
  stateId: string
  stateName: string
  sortOrder: number
  color: string
  /** Umbral propio del estado. `null` = usar `logistics_stale_days_default`. */
  staleAfterDays: number | null
  /** Estadías terminadas — el denominador de los estadísticos de abajo. */
  closedSpans: number
  /** Vehículos actualmente en la etapa. No entran en los promedios. */
  openSpans: number
  /** Días. `null` cuando todavía no hay ninguna estadía cerrada. */
  avgDays: number | null
  medianDays: number | null
  p90Days: number | null
  maxDays: number | null
}

/**
 * Promedio (y mediana/p90/máximo) de días por fase logística, en el orden de
 * la cadena.
 *
 * **Solo estadías cerradas.** Incluir las abiertas sesgaría el número hacia
 * abajo: un vehículo que lleva 2 días en una etapa cuyo promedio real es 20 no
 * dice que la etapa dure 2 días, dice que la observación está censurada. Las
 * abiertas se devuelven aparte en `openSpans`, y "cuántos están trabados" ya lo
 * resuelve `logistics_vehicles.state_entered_at` sin BD nueva.
 *
 * **Gate owner/admin**, espejo de `src/app/(logistica)/layout.tsx`: mismo
 * `getPerspective()` (rol simulado, no el real) para que un owner mirando como
 * asesor vea lo mismo que vería el asesor — que es nada, porque el route group
 * entero le da 404. Sin recorte por asesor: el panel es agregado del módulo
 * completo o no es. `getPerspective` está bajo `React.cache()`, así que esta
 * segunda llamada por request no cuesta nada.
 */
export async function getAvgDaysByPhase(): Promise<PhaseDurationRow[]> {
  const supabase = await createClient()
  await requireProfile()
  const { role } = await getPerspective()
  if (role !== 'admin' && role !== 'owner') {
    return []
  }

  const { data } = await supabase
    .from('logistics_state_durations')
    .select(
      'state_id, state_name, sort_order, color, stale_after_days, closed_spans, open_spans, avg_days, median_days, p90_days, max_days',
    )
    .eq('is_logistics_phase', true)
    .eq('is_active', true)
    .order('sort_order', { ascending: true })

  // La vista tipa todo como `| null` (es una vista, el generador no infiere los
  // NOT NULL de `vehicle_states`). Mismo estrechamiento que hace la lista con
  // `id`/`current_state_id` en `logistics-vehicles-list.ts`.
  return (data ?? []).flatMap((r) =>
    r.state_id != null && r.state_name != null && r.sort_order != null
      ? [
          {
            stateId: r.state_id,
            stateName: r.state_name,
            sortOrder: r.sort_order,
            color: r.color ?? '#6b7280',
            staleAfterDays: r.stale_after_days,
            closedSpans: r.closed_spans ?? 0,
            openSpans: r.open_spans ?? 0,
            avgDays: r.avg_days,
            medianDays: r.median_days,
            p90Days: r.p90_days,
            maxDays: r.max_days,
          },
        ]
      : [],
  )
}
