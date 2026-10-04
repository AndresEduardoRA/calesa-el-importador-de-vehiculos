/**
 * La hoja de contenedores (`/china/contenedores`, C4): los filtros de la URL, qué fases se miran,
 * la nota por defecto de «llegó» y cómo se arma el plan de un contenedor (qué unidades se mueven y
 * cuáles quedan). Puro, sin I/O ni React: lo usan la query (servidor), la pantalla (cliente), la
 * action y los tests. Misma forma que `repuestos/lib/containers` (B8), con una diferencia: una
 * unidad no tiene bitácora propia donde dejar una nota de «no venía», así que las que no llegaron
 * simplemente quedan donde están.
 *
 * **Qué se ve por defecto.** Los contenedores con alguna unidad en una fase que **no** es final: un
 * contenedor cuyas unidades ya terminaron sale de la hoja solo. No hay una marca «el contenedor
 * llegó» en la base: «llegó» es el hecho de haber movido sus unidades, y queda en el historial de
 * cada una. Con `?terminados=1` vuelven los que ya terminaron; con `?fase=` se mira una fase puntual.
 */

import { parseList, type FilterSearchParams } from '@/lib/filter-params'
import { escapeLikePattern } from '@/lib/search-pattern'
import { fmtDate } from '@/lib/dates'
import type {
  FilterGroupDef,
  FilterOptionItem,
} from '@/components/ui/filters/types'

/** Contenedores por página: un contenedor nunca queda partido entre dos páginas. */
export const CONTAINERS_PAGE_SIZE = 20

export const CONTAINER_FILTER_PARAMS = {
  search: 'q',
  fase: 'fase',
  /** `1` = mostrar también los contenedores cuyas unidades ya terminaron. */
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
 * Las fases cuyas unidades entran a la hoja: las que pidió el filtro (o todas), y sin las finales
 * salvo que se pidan los terminados. Con una fase puntual elegida en el filtro se respeta aunque
 * sea final: quien la pide quiere verla.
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

/** La clave con la que se agrupan las escrituras de un mismo contenedor. */
export function containerKey(raw: string): string {
  return raw.trim().toLowerCase()
}

/** «Llegó en contenedor MSKU1234567, 03/10/2026» — la nota que cada historial recibe. */
export function arrivalNote(container: string, isoDay: string): string {
  const [y, m, d] = isoDay.split('-')
  return `Llegó en contenedor ${container.trim()}, ${d}/${m}/${y}`
}

/** Una unidad de un contenedor, tal como la ve la pantalla al armar el plan. */
export interface ContainerPlanUnit {
  unitId: string
  /** La fase en la que la persona la vio (bloqueo optimista). */
  stateId: string
  /** ¿Llegó? Marcada = se mueve; desmarcada = queda donde está. */
  arrived: boolean
}

export interface ContainerPlan {
  /** Las que se mueven, en el orden de la pantalla. */
  move: { unitId: string; expectedStateId: string }[]
  /** Las que quedan donde están. */
  stayCount: number
}

export function buildContainerPlan(
  units: readonly ContainerPlanUnit[],
): ContainerPlan {
  const move: ContainerPlan['move'] = []
  let stayCount = 0
  for (const unit of units) {
    if (unit.arrived) {
      move.push({ unitId: unit.unitId, expectedStateId: unit.stateId })
    } else {
      stayCount += 1
    }
  }
  return { move, stayCount }
}

/** ¿Se puede confirmar? Hace falta una fase destino y al menos una unidad que llegó. */
export function canConfirmArrival(
  plan: ContainerPlan,
  toStateId: string,
): boolean {
  return toStateId !== '' && plan.move.length > 0
}

/** «Se va a mover 1 unidad; 2 quedan donde están.» */
export function describePlan(plan: ContainerPlan): string {
  const moving =
    plan.move.length === 1
      ? 'Se va a mover 1 unidad'
      : `Se van a mover ${plan.move.length} unidades`
  if (plan.stayCount === 0) {
    return `${moving}.`
  }
  return `${moving}; ${plan.stayCount === 1 ? '1 queda' : `${plan.stayCount} quedan`} donde ${plan.stayCount === 1 ? 'está' : 'están'}.`
}

/** Una fecha, o un rango si las unidades difieren; `null` si ninguna la tiene. */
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
    return fmtDate(a)
  }
  return `${fmtDate(a)} – ${fmtDate(b)}`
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
