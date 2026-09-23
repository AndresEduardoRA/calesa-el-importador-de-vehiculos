import 'server-only'

import { getChainStates } from './board-states'
import {
  getLogisticsVehiclesList,
  type LogisticsVehicleRow,
} from './logistics-vehicles-list'
import type { VehicleState } from '@/types/database'

export interface WhereIsItAnswer {
  vehicle: LogisticsVehicleRow
  phase: VehicleState | null
}

export interface WhereIsItData {
  /** Los resultados de la búsqueda, ya acotados. */
  matches: LogisticsVehicleRow[]
  total: number
  /** Resuelto solo cuando la búsqueda dejó UN resultado. */
  answer: WhereIsItAnswer | null
  hasAnyAccessibleVehicle: boolean
}

/** Cuántos resultados se listan antes de pedir que afine la búsqueda. */
const MAX_MATCHES = 8

/**
 * «¿Dónde está?» (§B.3): buscar por lote, VIN o nombre y contestar dónde está
 * el vehículo.
 *
 * **No agrega ninguna query nueva**, que es lo que §B.3 anticipaba. La búsqueda
 * es `getLogisticsVehiclesList` en modo `chain` —ya busca por `name`/`lot`/`vin`
 * y ya trae fase, días y el motivo de bloqueo redactado por
 * `computeTransitionBlock`—, y el modo `chain` suma las fases jubiladas, que
 * acá importan: un vehículo varado en un estado viejo es justo el que alguien
 * viene a buscar.
 *
 * Sin término de búsqueda no consulta nada.
 */
export async function getWhereIsIt(
  q: string | undefined,
): Promise<WhereIsItData> {
  const empty: WhereIsItData = {
    matches: [],
    total: 0,
    answer: null,
    hasAnyAccessibleVehicle: true,
  }
  if (!q?.trim()) {
    return empty
  }

  const { items, total, hasAnyAccessibleVehicle } =
    await getLogisticsVehiclesList({ q }, 1, { mode: 'chain' })
  const matches = items.slice(0, MAX_MATCHES)

  if (matches.length !== 1) {
    return { matches, total, answer: null, hasAnyAccessibleVehicle }
  }

  const vehicle = matches[0]!
  const states = await getChainStates()

  return {
    matches,
    total,
    answer: {
      vehicle,
      phase: states.find((s) => s.id === vehicle.currentStateId) ?? null,
    },
    hasAnyAccessibleVehicle,
  }
}
