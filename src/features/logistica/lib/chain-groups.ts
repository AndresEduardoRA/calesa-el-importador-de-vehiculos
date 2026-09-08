import type { VehicleState } from '@/types/database'
import { isBoardPhaseState } from './board-phases'
import type { LogisticsVehicleRow } from '../queries/logistics-vehicles-list'
import type { ChainPhaseSummary } from '../queries/chain-summary'

/** Clave del grupo «Fuera de la cadena» (fases jubiladas, §E.1). */
export const OUT_OF_CHAIN = 'fuera-de-la-cadena'

export interface ChainGroupNote {
  /** `critical` pinta rust; `warn`, ámbar. Nunca es la única señal: el texto
   *  lo dice igual. */
  tone: 'critical' | 'warn'
  label: string
}

export interface ChainGroup {
  /** `null` = «Fuera de la cadena». */
  stateId: string | null
  key: string
  name: string
  /** Color del catálogo de estados. Va como PUNTO de identidad junto a la
   *  etiqueta, nunca como relleno de una barra: los hues de `vehicle_states`
   *  no pasan el validador como paleta de gráfico (README de logística). */
  color: string | null
  /** Vehículos en la fase bajo el filtro activo — NO los de esta página. */
  total: number
  /** Cuántos de esos no pueden avanzar por un documento bloqueante. */
  blocked: number
  rows: LogisticsVehicleRow[]
  notes: ChainGroupNote[]
}

export interface ChainRibbonPhase {
  stateId: string
  name: string
  color: string
  count: number
  blocked: number
}

/**
 * La cinta de la cabecera: **las 12 fases, siempre, con su cero**.
 *
 * §E.2 lo pide explícitamente y el motivo es que acá el cero SÍ es información
 * —el flujo no está pasando por esa fase—, al revés que en un encabezado de
 * grupo vacío, que solo agrega ruido. Son dos decisiones opuestas sobre el
 * mismo dato porque contestan preguntas distintas.
 */
export function buildChainRibbon(
  boardStates: VehicleState[],
  summary: ChainPhaseSummary[],
): ChainRibbonPhase[] {
  const byState = new Map(summary.map((s) => [s.stateId, s]))
  return boardStates.filter(isBoardPhaseState).map((state) => ({
    stateId: state.id,
    name: state.name,
    color: state.color,
    count: byState.get(state.id)?.vehicleCount ?? 0,
    blocked: byState.get(state.id)?.blockedCount ?? 0,
  }))
}

/**
 * Agrupa la página de filas por fase, en el orden en que ya vienen.
 *
 * **Un grupo sin filas no se renderiza.** Con 12 fases posibles, un encabezado
 * `0 veh.` con nada debajo es ruido; el cero ya lo dice la cinta, donde
 * informa (§E.2). Como el orden de las filas ya es total y por fase
 * (`state_sort_order, state_entered_at, created_at, id`), agrupar es recorrer
 * una vez: no hay que reordenar nada, y un grupo nunca aparece dos veces.
 *
 * El conteo del encabezado es el TOTAL de la fase, no el de la página — por
 * eso sale del agregado y no de `rows.length`. Mostrar el de la página con el
 * total escondido es exactamente el conteo truncado en silencio que el tablero
 * ya evita.
 */
export function buildChainGroups({
  rows,
  states,
  summary,
  bottleneckStateId,
}: {
  rows: LogisticsVehicleRow[]
  /** Universo de La cadena: fases de tablero + jubiladas. */
  states: VehicleState[]
  summary: ChainPhaseSummary[]
  /** Fase con peor Δ contra su umbral, o `null` si no hay datos. */
  bottleneckStateId: string | null
}): ChainGroup[] {
  const stateById = new Map(states.map((s) => [s.id, s]))
  const summaryByState = new Map(summary.map((s) => [s.stateId, s]))

  const groups: ChainGroup[] = []
  const indexByKey = new Map<string, number>()

  for (const row of rows) {
    const state = stateById.get(row.currentStateId)
    // Una fase jubilada (`is_active = false`) cae al grupo «Fuera de la
    // cadena»: sigue siendo estado actual válido de vehículos históricos, y
    // esconderlos dejaría el total del encabezado sin cerrar (§E.1).
    const inChain = state != null && isBoardPhaseState(state)
    const key = inChain ? row.currentStateId : OUT_OF_CHAIN

    let index = indexByKey.get(key)
    if (index == null) {
      const agg = summaryByState.get(inChain ? row.currentStateId : null)
      index = groups.length
      indexByKey.set(key, index)
      groups.push({
        stateId: inChain ? row.currentStateId : null,
        key,
        name: inChain ? (state?.name ?? 'Sin fase') : 'Fuera de la cadena',
        color: inChain ? (state?.color ?? null) : null,
        total: agg?.vehicleCount ?? 0,
        blocked: agg?.blockedCount ?? 0,
        rows: [],
        notes: [],
      })
    }
    groups[index]!.rows.push(row)
  }

  for (const group of groups) {
    // El total del agregado y las filas traídas pueden discrepar si el
    // agregado devolvió 0 (fase sin fila propia); nunca al revés. Se cae a lo
    // que se ve antes que mostrar «0 veh.» encima de tres filas.
    if (group.total < group.rows.length) {
      group.total = group.rows.length
    }
    if (group.blocked > 0) {
      group.notes.push({
        tone: 'critical',
        label:
          group.blocked === 1
            ? '1 no puede avanzar'
            : `${group.blocked} no pueden avanzar`,
      })
    }
    if (group.stateId != null && group.stateId === bottleneckStateId) {
      group.notes.push({ tone: 'warn', label: 'cuello de botella' })
    }
  }

  return groups
}

/**
 * Cuánto de la barra de días llenar: los días en la fase contra el **promedio
 * real de esa fase**, no contra un umbral por fase.
 * `vehicle_states.stale_after_days` está en NULL en las 12, así que un umbral
 * compararía todo contra el mismo número y diría poco.
 *
 * `null` = la fase no tiene ninguna estadía cerrada todavía, y entonces **no
 * se dibuja barra**: cero afirmaría que la etapa es instantánea, y lo que pasa
 * es que no se sabe (README de logística, «Cero no es lo mismo que "no sé"»).
 */
export function daysBarRatio(
  daysInState: number,
  avgDaysForPhase: number | null | undefined,
): number | null {
  if (avgDaysForPhase == null || avgDaysForPhase <= 0) {
    return null
  }
  return Math.min(daysInState / avgDaysForPhase, 1)
}

/**
 * El tono de la barra de días. Los cortes son los del prototipo (>60 % rojo,
 * >40 % ámbar) pero leídos contra el promedio de la fase, que es contra lo que
 * corresponde normalizar al no haber un umbral por fase configurado.
 */
export function daysTone(
  ratio: number | null,
): 'neutral' | 'warn' | 'critical' {
  if (ratio == null) {
    return 'neutral'
  }
  if (ratio > 0.6) {
    return 'critical'
  }
  if (ratio > 0.4) {
    return 'warn'
  }
  return 'neutral'
}

/**
 * Pega la página siguiente sobre lo que ya se mostró.
 *
 * Dos cosas que no son obvias:
 *
 * · **Deduplica por `id`.** La paginación por offset puede repetir una fila si
 *   entre dos pedidos alguien inserta o mueve un vehículo. Es la misma lección
 *   que ya aplica el listado de leads; sin esto, «Cargar 20 más» muestra el
 *   mismo auto dos veces y el «Mostrando N» deja de cerrar.
 * · **Un grupo que continúa NO se duplica**: las filas se anexan al grupo que
 *   ya existe. Como el orden es total y por fase, la fase que cierra una
 *   página es la que abre la siguiente, así que este caso es la regla, no la
 *   excepción.
 */
export function mergeChainGroups(
  existing: ChainGroup[],
  incoming: ChainGroup[],
): ChainGroup[] {
  const seen = new Set(existing.flatMap((g) => g.rows.map((r) => r.id)))
  const merged = existing.map((g) => ({ ...g, rows: [...g.rows] }))
  const indexByKey = new Map(merged.map((g, i) => [g.key, i]))

  for (const group of incoming) {
    const rows = group.rows.filter((r) => !seen.has(r.id))
    for (const row of rows) {
      seen.add(row.id)
    }
    if (rows.length === 0) {
      continue
    }
    const index = indexByKey.get(group.key)
    if (index == null) {
      indexByKey.set(group.key, merged.length)
      merged.push({ ...group, rows })
    } else {
      merged[index]!.rows.push(...rows)
    }
  }
  return merged
}

/** Cuántas filas se están mostrando en total. */
export function countChainRows(groups: ChainGroup[]): number {
  return groups.reduce((n, g) => n + g.rows.length, 0)
}
