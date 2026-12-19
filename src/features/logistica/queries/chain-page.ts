import 'server-only'

import { getLogisticsVehiclesList } from './logistics-vehicles-list'
import { getChainSummary } from './chain-summary'
import { getChainStates } from './board-states'
import { getStalePolicy } from '@/features/configuracion/queries/stale-policy'
import { getAvgDaysByPhase } from './logistics-metrics'
import { bottleneckStateId } from '../lib/phase-bottleneck'
import { isBoardPhaseState } from '../lib/board-phases'
import {
  buildChainGroups,
  buildChainRibbon,
  type ChainGroup,
  type ChainRibbonPhase,
} from '../lib/chain-groups'
import { resolveLogisticsFilters } from './shipment-groups'
import type { FilterSearchParams } from '@/lib/filter-params'

export interface ChainScreenData {
  groups: ChainGroup[]
  /** Las 12 fases, siempre, con su cero. */
  ribbon: ChainRibbonPhase[]
  /** Filas que dejó el filtro activo — el denominador de «Mostrando N de M». */
  total: number
  /** Vehículos en toda la cadena, sin acotar por fase: el pie de la cinta. */
  chainTotal: number
  chainBlocked: number
  hasAnyAccessibleVehicle: boolean
  /** `stateId` -> promedio real de días de esa fase. Denominador de la barra. */
  avgDaysByPhase: Record<string, number | null>
}

/**
 * Todo lo que La cadena necesita, en una sola pasada.
 *
 * Las cuatro lecturas van en paralelo y **ninguna manda una lista de ids por
 * la URL**: la página de filas está acotada por `.range()` (≤20, y sus joins
 * con ella), el agregado por fase viaja por POST como argumentos de
 * `logistics_chain_summary()`, y los promedios salen de
 * `logistics_state_durations`, que es una vista pre-agregada de una fila por
 * fase —la excepción a «acotar por ids» que `.claude/rules/datos.md` contempla, porque
 * acotarla obligaría a traerse el historial entero a la app—.
 */
export async function getChainScreenData(
  searchParams: FilterSearchParams,
  page: number,
): Promise<ChainScreenData> {
  const filters = await resolveLogisticsFilters(searchParams)
  const q = searchParams.q

  const [list, summary, states, durations, stalePolicy] = await Promise.all([
    getLogisticsVehiclesList(searchParams, page, { mode: 'chain' }),
    getChainSummary(filters, q),
    getChainStates(),
    getAvgDaysByPhase(),
    getStalePolicy(),
  ])

  const boardStates = states.filter(isBoardPhaseState)

  const avgDaysByPhase: Record<string, number | null> = {}
  for (const row of durations) {
    avgDaysByPhase[row.stateId] = row.avgDays
  }

  return {
    groups: buildChainGroups({
      rows: list.items,
      states,
      summary,
      // Mismo Δ contra el umbral que marca `PhaseDurationCard` en Medición, y
      // por eso sale de `lib/phase-bottleneck.ts` y no de un cálculo propio:
      // con dos copias las dos pantallas podían señalar fases distintas.
      bottleneckStateId: bottleneckStateId(durations, stalePolicy),
    }),
    ribbon: buildChainRibbon(boardStates, summary),
    total: list.total,
    chainTotal: summary.reduce((n, s) => n + s.vehicleCount, 0),
    chainBlocked: summary.reduce((n, s) => n + s.blockedCount, 0),
    hasAnyAccessibleVehicle: list.hasAnyAccessibleVehicle,
    avgDaysByPhase,
  }
}
