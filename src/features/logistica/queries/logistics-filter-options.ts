import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getBoardPhaseStates } from './board-states'
import type { VehicleState } from '@/types/database'

export interface LogisticsFilterOptions {
  phases: VehicleState[]
  shipments: { id: string; reference: string | null }[]
}

/**
 * Catálogos para el panel de filtros de `/logistica`
 * (`buildLogisticsFilterGroups`). `phases` reusa `getBoardPhaseStates()` — el
 * mismo catálogo que define las columnas del tablero, para que el filtro
 * "Fase" nunca ofrezca una fase que el tablero no pueda mostrar. `shipments`
 * es un listado liviano: la RLS de `shipments` ya resuelve el alcance por
 * asesor (ver `queries/shipments.ts`), así que no repite ningún filtro acá.
 */
export async function getLogisticsFilterOptions(): Promise<LogisticsFilterOptions> {
  const supabase = await createClient()
  const [phases, { data: shipments }] = await Promise.all([
    getBoardPhaseStates(),
    supabase
      .from('shipments')
      .select('id, reference')
      .order('reference', { ascending: true, nullsFirst: false }),
  ])
  return { phases, shipments: shipments ?? [] }
}
