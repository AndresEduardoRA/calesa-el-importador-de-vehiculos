import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { FilterSearchParams } from '@/lib/filter-params'
import { quoteFilterValue } from '@/lib/search-pattern'
import {
  CONTAINERS_PAGE_SIZE,
  containerPattern,
  parseContainerFilters,
  visibleStateIds,
} from '../lib/containers'
import { LOOSE_SALE_LABEL, projectKindOf } from '../lib/vehicle-display'
import { getPartStates } from './part-states'
import { getPartTransitionsFrom } from './part-transitions'
import type { ContainerGroup, ContainerItemRow, ContainersData } from '../types'

/** Techo de filas que devuelve la API en una sola respuesta (`max_rows`). */
const API_MAX_ROWS = 1000

interface ItemRow {
  id: string
  description: string
  current_state_id: string
  surplus_at: string | null
  project_id: string
  /** El transporte EFECTIVO (T2): el propio, o el del vehículo si viaja con él. */
  part_item_transport: {
    container_number: string | null
    departed_at: string | null
    eta: string | null
  } | null
  part_projects: {
    kind: string
    vehicle_label: string
    client_name: string
  } | null
}

/** La clave con la que se agrupan las escrituras de un mismo contenedor. */
export function containerKey(raw: string): string {
  return raw.trim().toUpperCase()
}

/**
 * Los datos de la hoja de llegada marítima (`/repuestos/contenedores`, B8): una
 * página de **contenedores** con sus repuestos.
 *
 * Dos lecturas, y la segunda acotada a lo que trajo la primera (.claude/rules/datos.md,
 * «Acotar una query de seguimiento…»):
 *
 *  1. `part_container_groups` (RPC `INVOKER`, la RLS manda): una fila por
 *     contenedor, paginada **por contenedor** —uno nunca queda partido entre dos
 *     páginas—, con sólo los repuestos de las fases que se miran (por defecto, las
 *     que no son finales), su salida y su llegada estimada.
 *  2. Los repuestos de **esos** contenedores (`container_number in (…)`, las
 *     escrituras reales que devolvió la RPC) y de esas mismas fases, con su
 *     proyecto embebido (un join, no una lista de ids). El contenedor, la salida y
 *     la llegada son los **efectivos** (T2, `part_item_transport`): un repuesto que
 *     viaja con su vehículo figura en el contenedor del vehículo, con su llegada.
 *
 * El nombre del vehículo es el de la **foto** del proyecto (`vehicle_label`): esta
 * pantalla sólo tiene que dejar reconocer a qué vehículo va cada repuesto.
 *
 * Una tercera lectura, chica y también acotada, trae lo que el **grafo** del flujo deja hacer
 * desde las fases en las que están esos repuestos (`getPartTransitionsFrom`): «Marcar llegó» ofrece
 * sólo esos destinos.
 */
export async function getContainersData(
  searchParams: FilterSearchParams,
  page: number,
): Promise<ContainersData> {
  const filters = parseContainerFilters(searchParams)
  const states = await getPartStates()
  const stateIds = visibleStateIds(filters, states)
  const empty = (): ContainersData => ({
    groups: [],
    total: 0,
    page,
    pageSize: CONTAINERS_PAGE_SIZE,
    states,
    transitions: [],
    itemsTruncated: false,
  })
  if (stateIds.length === 0) {
    return empty()
  }

  const supabase = await createClient()
  const { data: groupRows, error: groupError } = await supabase.rpc(
    'part_container_groups',
    {
      p_state_ids: stateIds,
      // Sin búsqueda, `%` (todo): la RPC también acepta NULL, pero los tipos no.
      p_pattern: containerPattern(filters) ?? '%',
      p_limit: CONTAINERS_PAGE_SIZE,
      p_offset: (page - 1) * CONTAINERS_PAGE_SIZE,
    },
  )
  if (groupError) {
    throw new Error(
      `No se pudo leer la hoja de contenedores: ${groupError.message}`,
    )
  }
  const groups = groupRows ?? []
  if (groups.length === 0) {
    return empty()
  }

  const numbers = [...new Set(groups.flatMap((g) => g.numbers))]
  const inList = `(${numbers.map(quoteFilterValue).join(',')})`
  const { data: itemRows, error: itemError } = await supabase
    .from('part_items')
    .select(
      'id, description, current_state_id, surplus_at, project_id, part_projects(kind, vehicle_label, client_name), part_item_transport!inner(container_number, departed_at, eta)',
    )
    .filter('part_item_transport.container_number', 'in', inList)
    .in('current_state_id', stateIds)
    .order('created_at')
    .order('id')
    .limit(API_MAX_ROWS)
    .returns<ItemRow[]>()
  if (itemError) {
    throw new Error(
      `No se pudieron leer los repuestos de los contenedores: ${itemError.message}`,
    )
  }
  const items = itemRows ?? []

  // El grafo, acotado a las fases en las que están los repuestos de la página.
  const transitions = await getPartTransitionsFrom(
    items.map((i) => i.current_state_id),
  )

  const stateById = new Map(states.map((s) => [s.id, s]))
  const byKey = new Map<string, ContainerItemRow[]>()
  for (const raw of items) {
    const container = raw.part_item_transport?.container_number
    if (container == null) {
      continue
    }
    const state = stateById.get(raw.current_state_id)
    const kind = projectKindOf(raw.part_projects?.kind)
    const row: ContainerItemRow = {
      id: raw.id,
      description: raw.description,
      stateId: raw.current_state_id,
      stateName: state?.name ?? '—',
      stateColor: state?.color ?? '#6b7280',
      projectId: raw.project_id,
      projectKind: kind,
      projectLabel:
        kind === 'loose_sale'
          ? LOOSE_SALE_LABEL
          : (raw.part_projects?.vehicle_label ?? '—'),
      clientName: raw.part_projects?.client_name ?? '—',
      eta: raw.part_item_transport?.eta ?? null,
      departedAt: raw.part_item_transport?.departed_at ?? null,
      surplus: raw.surplus_at != null,
    }
    const key = containerKey(container)
    const list = byKey.get(key) ?? []
    list.push(row)
    byKey.set(key, list)
  }

  const result: ContainerGroup[] = groups.map((g) => ({
    container: g.container.trim(),
    firstDeparted: g.first_departed,
    lastDeparted: g.last_departed,
    firstEta: g.first_eta,
    lastEta: g.last_eta,
    items: byKey.get(containerKey(g.container)) ?? [],
  }))

  return {
    groups: result,
    total: Number(groups[0]?.total_count ?? 0),
    page,
    pageSize: CONTAINERS_PAGE_SIZE,
    states,
    transitions,
    itemsTruncated: items.length >= API_MAX_ROWS,
  }
}
