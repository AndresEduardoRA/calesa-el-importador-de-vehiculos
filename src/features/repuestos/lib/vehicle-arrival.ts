/**
 * La llegada del vehículo de un proyecto de repuestos (B5 de
 * `docs/DECISIONES.md` › «Repuestos»). **La regla vive en la base**
 * (`part_projects_vehicle_status`); esto sólo traduce su fila y decide cómo se
 * dice. Puro y sin React.
 *
 * `status`:
 *  · `arrived` — hay fecha (`arrivedOn`).
 *  · `passed` — el vehículo está en la fase marcada, o más adelante en una fase
 *    que no es final, sin haberla pisado: llegó, pero no hay fecha registrada.
 *  · `ended` — terminó en una fase **final** (Subasta perdida, Cancelado) sin
 *    haber pisado nunca la de llegada: **no llegó** (`endedIn` dice dónde). No
 *    cumple el requisito `project.vehicle_arrived`.
 *  · `pending` — todavía no llegó (o, con `basis: 'manual'`, no se cargó fecha).
 *  · `unconfigured` — vehículo legible pero ninguna fase está marcada como
 *    llegada en `/configuracion/flujos`.
 *
 * `basis` dice **de dónde sale la fecha**: `history` (la primera entrada del
 * historial de logística a la fase marcada) o `manual` (vehículo externo, purgado
 * o ilegible: la fecha que carga quien trabaja el proyecto).
 */

import { formatDateInput } from './date-input'

export type ArrivalStatus =
  'arrived' | 'passed' | 'ended' | 'pending' | 'unconfigured'
export type ArrivalBasis = 'history' | 'manual'
/**
 * De qué flujo es el vínculo del proyecto (C6): `usa` (un vehículo legible), `china` (una unidad) o
 * ninguno (externo, purgado, ilegible o una venta suelta: la fecha es la manual).
 */
export type ArrivalFlow = 'usa' | 'china'

export interface VehicleArrival {
  status: ArrivalStatus
  basis: ArrivalBasis
  /** `YYYY-MM-DD` (el día de Bolivia), o `null`. */
  arrivedOn: string | null
  /** Llegada estimada de `vehicle_transport` (sólo de un vehículo legible). */
  eta: string | null
  /** El nombre de la fase marcada, si hay una. */
  phaseName: string | null
  /** La fase final donde terminó, sólo con `status: 'ended'`. */
  endedIn: string | null
  /** El flujo del vínculo (C6). Ausente cuando la fila no lo trae o el proyecto no tiene vínculo. */
  flow?: ArrivalFlow
}

/** Una fila de `part_projects_vehicle_status`, tal como la devuelve la API. */
export interface VehicleArrivalRow {
  project_id: string
  status: string
  basis: string
  arrived_on: string | null
  eta: string | null
  phase_name: string | null
  ended_in: string | null
  /** C6: `usa`, `china` o `null`. Una fila vieja (sin la columna) es lo mismo que `null`. */
  flow?: string | null
}

const STATUSES: readonly ArrivalStatus[] = [
  'arrived',
  'passed',
  'ended',
  'pending',
  'unconfigured',
]

/** La fila de la base → el modelo. Un `status` desconocido es `pending`, no un error. */
export function toVehicleArrival(row: VehicleArrivalRow): VehicleArrival {
  const status = STATUSES.find((s) => s === row.status) ?? 'pending'
  return {
    status,
    basis: row.basis === 'manual' ? 'manual' : 'history',
    arrivedOn: row.arrived_on,
    eta: row.eta,
    phaseName: row.phase_name,
    endedIn: row.status === 'ended' ? row.ended_in : null,
    ...(row.flow === 'usa' || row.flow === 'china' ? { flow: row.flow } : {}),
  }
}

export type ArrivalTone = 'done' | 'ended' | 'waiting' | 'muted'

export interface ArrivalDescription {
  /** Lo corto, para la fila separadora: «Llegó 12/09/2026», «Aún no llegó». */
  label: string
  /** La llegada estimada, mientras no llegó. */
  etaLabel: string | null
  tone: ArrivalTone
  /** `true` cuando el vehículo ya llegó (con o sin fecha); `ended` no llegó. */
  arrived: boolean
}

export function describeArrival(a: VehicleArrival): ArrivalDescription {
  const eta = a.eta ? `Estimada ${formatDateInput(a.eta)}` : null
  switch (a.status) {
    case 'arrived':
      return {
        label: `Llegó ${formatDateInput(a.arrivedOn)}`,
        etaLabel: null,
        tone: 'done',
        arrived: true,
      }
    case 'passed':
      return {
        label: 'Pasó, sin fecha registrada',
        etaLabel: null,
        tone: 'done',
        arrived: true,
      }
    case 'ended':
      return {
        label: a.endedIn
          ? `No llegó (terminó en ${a.endedIn})`
          : 'No llegó (terminó sin pasar por la fase de llegada)',
        etaLabel: null,
        tone: 'ended',
        arrived: false,
      }
    case 'pending':
      return {
        label: a.basis === 'manual' ? 'Sin fecha de llegada' : 'Aún no llegó',
        etaLabel: eta,
        tone: 'waiting',
        arrived: false,
      }
    case 'unconfigured':
      return {
        label: 'Sin fase de llegada marcada',
        etaLabel: eta,
        tone: 'muted',
        arrived: false,
      }
  }
}
