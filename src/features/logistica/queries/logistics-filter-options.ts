import 'server-only'

import { getBoardPhaseStates } from './board-states'
import type { VehicleState } from '@/types/database'

export interface LogisticsFilterOptions {
  phases: VehicleState[]
}

/**
 * Catálogos para el panel de filtros de `/logistica`
 * (`buildLogisticsFilterGroups`). `phases` reusa `getBoardPhaseStates()` — el
 * mismo catálogo que define las columnas del tablero, para que el filtro
 * "Fase" nunca ofrezca una fase que el tablero no pueda mostrar. Las
 * agrupaciones no se ofrecen como filtros porque están ocultas de la UI.
 */
export async function getLogisticsFilterOptions(): Promise<LogisticsFilterOptions> {
  return { phases: await getBoardPhaseStates() }
}
