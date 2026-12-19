import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { FilterSearchParams } from '@/lib/filter-params'
import { quoteFilterValue } from '@/lib/search-pattern'
import {
  CONTAINERS_PAGE_SIZE,
  containerKey,
  containerPattern,
  parseContainerFilters,
  visibleStateIds,
} from '../lib/containers'
import { buildTransport, oneRow, type TransportRow } from '../lib/unit-model'
import {
  lockedContainerUnits,
  type ContainerUnitFacts,
} from '../lib/container-lock'
import { getChinaStates, getChinaTransitions } from './china-flow'
import { readNames, readOrdinals } from './china-units'
import type {
  ChinaState,
  ContainerGroup,
  ContainersData,
  ContainerUnitRow,
  UnitTransport,
} from '../types'

/** Techo de filas que devuelve la API en una sola respuesta (`max_rows`). */
const API_MAX_ROWS = 1000

const TRANSPORT_COLUMNS =
  'carrier_company_id, origin_port_id, destination_port_id, container_number, booking_reference, departed_at, eta, notes'

interface UnitRow {
  id: string
  quote_id: string | null
  model_label: string
  vin: string | null
  client_name: string
  current_state_id: string
  china_unit_transport: TransportRow | TransportRow[] | null
}

/**
 * Los datos de la hoja de contenedores (`/china/contenedores`, C4): una página de **contenedores**
 * con sus unidades.
 *
 * Dos lecturas, y la segunda acotada a lo que trajo la primera (.claude/rules/datos.md, «Acotar una query de
 * seguimiento…»):
 *
 *  1. `china_container_groups` (RPC `INVOKER`, la RLS manda): una fila por contenedor, paginada
 *     **por contenedor** —uno nunca queda partido entre dos páginas—, con sólo las unidades de las
 *     fases que se miran, su salida y su llegada estimada, cuántas unidades en curso tiene (las que
 *     una edición escribe) y la clave del `PT409` de esa edición.
 *  2. Las unidades de **esos** contenedores (`container_number in (…)`, las escrituras reales que
 *     devolvió la RPC), con su transporte embebido (un join, no una lista de ids). **De todas las
 *     fases**: la hoja muestra las de las fases pedidas, pero el modal de edición necesita el
 *     transporte de todas las que se van a escribir, se vean o no.
 *
 * Los nombres de las navieras salen de `china_contact_names` y los de los puertos de `ports`, cada
 * uno acotado a lo que las unidades de la página usan.
 *
 * **H9 (la marca «Se puede asignar contenedor» de la fase).** Ninguna lectura de más: el nombre y la
 * marca de cada fase salen de `getChinaStates()` (que ya se pedía) y la fase de cada unidad, de la
 * lectura 2. Con eso se arma, por contenedor, qué unidades en curso están en una fase sin
 * asignación (`lockedUnits`): son las que hacen que `set_china_container_transport` rechace editar el
 * contenedor entero. El grafo de transiciones (`getChinaTransitions()`, configuración chica y con
 * cache por request) sale para que «Marcar llegó» ofrezca sólo los destinos que el flujo deja.
 */
export async function getChinaContainersData(
  searchParams: FilterSearchParams,
  page: number,
): Promise<ContainersData> {
  const filters = parseContainerFilters(searchParams)
  const states = await getChinaStates()
  const stateIds = visibleStateIds(filters, states)
  const empty = (): ContainersData => ({
    groups: [],
    total: 0,
    page,
    pageSize: CONTAINERS_PAGE_SIZE,
    states,
    transitions: [],
    unitsTruncated: false,
  })
  if (stateIds.length === 0) {
    return empty()
  }

  const supabase = await createClient()
  const { data: groupRows, error: groupError } = await supabase.rpc(
    'china_container_groups',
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
  const { data: unitRows, error: unitError } = await supabase
    .from('china_units')
    .select(
      `id, quote_id, model_label, vin, client_name, current_state_id, china_unit_transport!inner(${TRANSPORT_COLUMNS})`,
    )
    .filter('china_unit_transport.container_number', 'in', inList)
    .order('created_at')
    .order('id')
    .limit(API_MAX_ROWS)
    .returns<UnitRow[]>()
  if (unitError) {
    throw new Error(
      `No se pudieron leer las unidades de los contenedores: ${unitError.message}`,
    )
  }
  const units = unitRows ?? []

  const [names, ordinals, transitions] = await Promise.all([
    readNames(supabase, units),
    readOrdinals(supabase, units),
    getChinaTransitions(),
  ])

  const stateById = new Map(states.map((s) => [s.id, s]))
  const shownStates = new Set(stateIds)
  const byKey = new Map<
    string,
    {
      shown: ContainerUnitRow[]
      editable: UnitTransport[]
      /** Las unidades del contenedor, de todas las fases, con lo que hace falta para H9. */
      facts: ContainerUnitFacts[]
    }
  >()
  for (const raw of units) {
    const row = oneRow(raw.china_unit_transport)
    const container = row?.container_number
    if (container == null) {
      continue
    }
    const transport = buildTransport(row, names)
    const key = containerKey(container)
    const bucket = byKey.get(key) ?? { shown: [], editable: [], facts: [] }
    bucket.facts.push({
      id: raw.id,
      modelLabel: raw.model_label,
      vin: raw.vin,
      stateId: raw.current_state_id,
    })
    if (shownStates.has(raw.current_state_id)) {
      bucket.shown.push({
        id: raw.id,
        modelLabel: raw.model_label,
        vin: raw.vin,
        clientName: raw.client_name,
        stateId: raw.current_state_id,
        ordinal: ordinals.get(raw.id) ?? null,
        transport,
      })
    }
    if (isEditableState(stateById.get(raw.current_state_id))) {
      bucket.editable.push(transport)
    }
    byKey.set(key, bucket)
  }

  const result: ContainerGroup[] = groups.map((g) => {
    const bucket = byKey.get(containerKey(g.container))
    return {
      container: g.container.trim(),
      firstDeparted: g.first_departed,
      lastDeparted: g.last_departed,
      firstEta: g.first_eta,
      lastEta: g.last_eta,
      editableCount: g.editable_count,
      lastUpdatedAt: g.last_updated_at,
      // NULL (no `0`) cuando quien mira no lee repuestos: la base lo distingue a propósito.
      partCount: g.part_count as number | null,
      lockedUnits: lockedContainerUnits(bucket?.facts ?? [], stateById),
      units: bucket?.shown ?? [],
      editableTransports: bucket?.editable ?? [],
    }
  })

  return {
    groups: result,
    total: Number(groups[0]?.total_count ?? 0),
    page,
    pageSize: CONTAINERS_PAGE_SIZE,
    states,
    transitions,
    unitsTruncated: units.length >= API_MAX_ROWS,
  }
}

/** Una unidad «en curso» es la que no está en una fase final: la misma regla que la base. */
function isEditableState(state: ChinaState | undefined): boolean {
  return state != null && !state.isFinal
}
