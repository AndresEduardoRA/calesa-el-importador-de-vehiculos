import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { VehicleState } from '@/types/database'
import { isBoardPhaseState } from '../lib/board-phases'

/**
 * Los estados de la cadena logística (ver `isBoardPhaseState`), ordenados
 * por `sort_order`. Compartido por el tablero de operaciones y el selector
 * de fase destino del cambio de estado en lote de embarques.
 */
export async function getBoardPhaseStates(): Promise<VehicleState[]> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('vehicle_states')
    .select('*')
    .order('sort_order')
    .returns<VehicleState[]>()
  return (data ?? []).filter(isBoardPhaseState)
}
