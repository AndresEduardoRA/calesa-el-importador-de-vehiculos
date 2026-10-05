/**
 * La hoja de llegada marítima (`/repuestos/contenedores`, B8): los filtros de la
 * URL, qué fases se miran, la nota por defecto de «llegó» y cómo se arma el plan
 * de un contenedor (qué repuestos se mueven y a cuáles se les deja una nota
 * porque no llegaron). Puro, sin I/O ni React: lo usan la query (servidor), la
 * pantalla (cliente), la action y los tests.
 *
 * **Qué se ve por defecto.** Los contenedores con algún repuesto en una fase que
 * **no** es final: un contenedor cuyos repuestos ya terminaron sale de la hoja
 * solo. No hay una marca «el contenedor llegó» en la base: «llegó» es el hecho de
 * haber movido sus repuestos, y queda en el historial de cada uno. Con
 * `?terminados=1` vuelven los que ya terminaron; con `?fase=` se mira una fase
 * puntual (por ejemplo, la de «en tránsito marítimo»).
 */

import { parseList, type FilterSearchParams } from '@/lib/filter-params'
import { offeredTargetStates } from '@/lib/phase-targets'
import { escapeLikePattern } from '@/lib/search-pattern'
import type {
  FilterGroupDef,
  FilterOptionItem,
} from '@/components/ui/filters/types'
import { formatDateInput } from './date-input'

/** Contenedores por página: un contenedor nunca queda partido entre dos páginas. */
export const CONTAINERS_PAGE_SIZE = 20

export const CONTAINER_FILTER_PARAMS = {
  search: 'q',
  fase: 'fase',
  /** `1` = mostrar también los contenedores cuyos repuestos ya terminaron. */
  terminados: 'terminados',
} as const

/** Todos los params que gobierna la pantalla (para «quitar filtros»). */
export const CONTAINER_MANAGED_PARAMS: readonly string[] = [
  ...Object.values(CONTAINER_FILTER_PARAMS),
  'page',
]

export interface ContainerFilters {
  /** Texto del buscador: el número de contenedor. */
  q: string | null
  fases: string[]
  incluirTerminados: boolean
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_TEXT = 100

export function parseContainerFilters(
  sp: FilterSearchParams,
): ContainerFilters {
  const P = CONTAINER_FILTER_PARAMS
  const q = (sp[P.search] ?? '').trim().slice(0, MAX_TEXT)
  return {
    q: q || null,
    fases: parseList(sp[P.fase]).filter((v) => UUID_RE.test(v)),
    incluirTerminados: sp[P.terminados] === '1',
  }
}

/** `%texto%` con los comodines del usuario escapados (patrón de `ILIKE`), o `null`. */
export function containerPattern(filters: ContainerFilters): string | null {
  return filters.q ? `%${escapeLikePattern(filters.q)}%` : null
}

interface StateFacts {
  id: string
  isFinal: boolean
}

/**
 * Las fases cuyos repuestos entran a la hoja: las que pidió el filtro (o todas), y
 * sin las finales salvo que se pidan los terminados. Con una fase puntual elegida
 * en el filtro se respeta aunque sea final: quien la pide quiere verla.
 */
export function visibleStateIds(
  filters: ContainerFilters,
  states: readonly StateFacts[],
): string[] {
  if (filters.fases.length > 0) {
    const wanted = new Set(filters.fases)
    return states.filter((s) => wanted.has(s.id)).map((s) => s.id)
  }
  return states
    .filter((s) => filters.incluirTerminados || !s.isFinal)
    .map((s) => s.id)
}

/** «Llegó en contenedor MSKU1234567, 03/10/2026» — la nota que cada historial recibe. */
export function arrivalNote(container: string, isoDay: string): string {
  return `Llegó en contenedor ${container.trim()}, ${formatDateInput(isoDay)}`
}

/** El sufijo de la nota de un repuesto que no llegó: se propone, y se edita. */
export const NOT_ARRIVED_NOTE = 'No venía en el contenedor'

/** Un repuesto de un contenedor, tal como lo ve la pantalla al armar el plan. */
export interface ContainerPlanItem {
  itemId: string
  /** La fase en la que la persona lo vio (bloqueo optimista). */
  stateId: string
  /** ¿Llegó? Marcado = se mueve; desmarcado = queda donde está. */
  arrived: boolean
  /** Nota propia de un repuesto desmarcado («no venía»), opcional. */
  absentNote: string
}

export interface ContainerPlan {
  /** Los que se mueven, en el orden de la pantalla. */
  move: { itemId: string; expectedStateId: string }[]
  /** Los que quedan donde están y llevan una nota propia. */
  notes: { itemId: string; body: string }[]
  /** Los que quedan donde están, con o sin nota. */
  stayCount: number
}

export function buildContainerPlan(
  items: readonly ContainerPlanItem[],
): ContainerPlan {
  const move: ContainerPlan['move'] = []
  const notes: ContainerPlan['notes'] = []
  let stayCount = 0
  for (const item of items) {
    if (item.arrived) {
      move.push({ itemId: item.itemId, expectedStateId: item.stateId })
      continue
    }
    stayCount += 1
    const body = item.absentNote.trim()
    if (body) {
      notes.push({ itemId: item.itemId, body })
    }
  }
  return { move, notes, stayCount }
}

/**
 * Las fases a las que «Marcar llegó» deja pasar a los repuestos que se están marcando: **la unión**
 * de lo que el grafo del flujo (`part_state_transitions`) permite desde las fases en las que están
 * (`arrivingStateIds`), y sólo fases **activas**, en el orden recibido. Un contenedor con repuestos
 * en dos fases ofrece lo que cualquiera de las dos puede alcanzar; `change_part_items_state` sigue
 * validando repuesto por repuesto (roles, requisitos) y rechaza, con su motivo, al que no pueda.
 * Vacío si no hay repuestos marcados o ninguna fase es alcanzable.
 */
export function arrivalDestinations<
  S extends { id: string; isActive: boolean },
>(
  states: readonly S[],
  arrivingStateIds: readonly string[],
  transitions: readonly { fromStateId: string; toStateId: string }[],
): S[] {
  return offeredTargetStates(
    states.filter((s) => s.isActive),
    arrivingStateIds,
    transitions.map((t) => ({
      from_state_id: t.fromStateId,
      to_state_id: t.toStateId,
    })),
  )
}

/** Lo que dice el selector «Pasan a la fase» cuando el grafo no deja ir a ningún lado. */
export const NO_ARRIVAL_DESTINATIONS =
  'Desde las fases de estos repuestos el flujo no deja ir a ninguna fase.'

/** ¿Se puede confirmar? Hace falta una fase destino y al menos un repuesto que llegó. */
export function canConfirmArrival(
  plan: ContainerPlan,
  toStateId: string,
): boolean {
  return toStateId !== '' && plan.move.length > 0
}

/** «Se van a mover 3 repuestos; 1 queda donde está.» */
export function describePlan(plan: ContainerPlan): string {
  const moving =
    plan.move.length === 1
      ? 'Se va a mover 1 repuesto'
      : `Se van a mover ${plan.move.length} repuestos`
  if (plan.stayCount === 0) {
    return `${moving}.`
  }
  return `${moving}; ${plan.stayCount === 1 ? '1 queda' : `${plan.stayCount} quedan`} donde ${plan.stayCount === 1 ? 'está' : 'están'}.`
}

/** La llegada estimada de un contenedor: una fecha, o un rango si sus repuestos difieren. */
export function describeRange(
  first: string | null,
  last: string | null,
): string | null {
  if (!first && !last) {
    return null
  }
  const a = first ?? last
  const b = last ?? first
  if (a === b) {
    return formatDateInput(a)
  }
  return `${formatDateInput(a)} – ${formatDateInput(b)}`
}

/** ¿Hay algún filtro puesto? Distingue «no hay contenedores» de «el filtro no dejó ninguno». */
export function hasContainerFilters(f: ContainerFilters): boolean {
  return f.q != null || f.fases.length > 0 || f.incluirTerminados
}

/** El esquema del panel: lo que `FilterShell` dibuja (el buscador es el del número). */
export function buildContainerFilterGroups(
  states: FilterOptionItem[],
): FilterGroupDef[] {
  const P = CONTAINER_FILTER_PARAMS
  return [
    {
      id: 'fase',
      label: 'Fase',
      defaultOpen: true,
      fields: [
        { kind: 'multi', label: 'Fase', param: P.fase, options: states },
      ],
    },
    {
      id: 'terminados',
      label: 'Contenedores terminados',
      fields: [
        {
          kind: 'single',
          label: 'Contenedores terminados',
          param: P.terminados,
          options: [{ value: '1', label: 'Incluir terminados' }],
        },
      ],
    },
  ]
}
