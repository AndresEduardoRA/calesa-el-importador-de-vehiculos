import 'server-only'

import { getChainStates } from './board-states'
import { getVehicleShipmentGroup } from './vehicle-belongs-to'
import {
  getLogisticsVehiclesList,
  type LogisticsVehicleRow,
} from './logistics-vehicles-list'
import type { VehicleState } from '@/types/database'

export interface WhereIsItAnswer {
  vehicle: LogisticsVehicleRow
  phase: VehicleState | null
  /** Llegada estimada de su embarque (`vehicle_transport.eta`), si la tiene. */
  eta: string | null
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
 * y ya trae fase, días, «pertenece a» (la referencia del embarque y el número
 * de DUI) y el motivo de bloqueo redactado por `computeTransitionBlock`—, y el
 * modo `chain` suma las fases jubiladas, que acá importan: un vehículo varado
 * en un estado viejo es justo el que alguien viene a buscar.
 *
 * Lo único que se pide aparte es la **ETA**, y va acotada a ESE vehículo (su
 * fila de `vehicle_transport`), solo cuando hay un único resultado y ese
 * resultado tiene referencia de embarque. Sin término de búsqueda no consulta
 * nada.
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
  const [states, shipment] = await Promise.all([
    getChainStates(),
    vehicle.shipmentReference
      ? getVehicleShipmentGroup(vehicle.id)
      : Promise.resolve(null),
  ])

  return {
    matches,
    total,
    answer: {
      vehicle,
      phase: states.find((s) => s.id === vehicle.currentStateId) ?? null,
      eta: shipment?.eta ?? null,
    },
    hasAnyAccessibleVehicle,
  }
}
