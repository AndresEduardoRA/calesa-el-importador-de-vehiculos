import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { FilterSearchParams } from '@/lib/filter-params'
import {
  PEDIDOS_PAGE_SIZE,
  buildItemConditions,
  buildItemSearchOr,
  buildStockCondition,
  containsPattern,
  hasItemFilters,
  needsEffectiveTransport,
  parsePedidosFilters,
  type PedidosFilters,
} from '../lib/pedidos-filters'
import { DEFAULT_CURRENCY, isPartCurrency } from '../lib/money'
import {
  projectKindOf,
  resolveVehicleDisplay,
  type LiveVehicle,
} from '../lib/vehicle-display'
import { getPartStates } from './part-states'
import { getVehicleArrivals } from './vehicle-arrival'
import type { PedidoGroup, PedidoItemRow, PedidosData } from '../types'

/** Techo de filas que devuelve la API en una sola respuesta (`max_rows`). */
const API_MAX_ROWS = 1000

const PROJECT_COLUMNS =
  'id, kind, vehicle_id, china_unit_id, vehicle_label, vin, client_name, client_phone, closed_at, created_at'

const ITEM_COLUMNS = [
  'id',
  'project_id',
  'description',
  'price',
  'price_currency',
  'current_state_id',
  'ordered_at',
  'supplier_company_id',
  'us_warehouse_company_id',
  'tracking_number',
  'transport_mode_id',
  'workshop_company_id',
  'workshop_arrived_at',
  'ap_expires_at',
  'origin_order',
  'notes',
  'surplus_at',
  'created_at',
  // El transporte EFECTIVO (T2): el contenedor, la salida y la llegada estimada de
  // un repuesto que viaja con su vehículo son los del vehículo. `!inner`: todo
  // repuesto tiene su fila, y es lo que deja filtrar por esas tres a la vez que por el
  // resto (la relación computada `part_items → part_item_transport`).
  'part_item_transport!inner(container_number, departed_at, eta)',
].join(', ')

type Supabase = Awaited<ReturnType<typeof createClient>>

/**
 * Los datos de la hoja de pedidos: **una página de vehículos con todos sus
 * repuestos**. Se pagina por vehículo y no por repuesto para que un bloque nunca
 * quede partido entre dos páginas.
 *
 * Dos consultas, y la segunda acotada a los ids de la primera (.claude/rules/datos.md,
 * «Acotar una query de seguimiento…»):
 *
 *  1. Los proyectos de la página (`.range()`), con los filtros del proyecto
 *     (cliente, VIN) y, si hay filtros de ítem, un `part_items!inner` con esas
 *     mismas condiciones: un vehículo entra a la página sólo si tiene algún
 *     repuesto que las cumple. Sin filtros de ítem el join es izquierdo y un
 *     proyecto recién creado, sin repuestos todavía, también aparece.
 *  2. Los repuestos de **esos** proyectos (`.in('project_id', ids)`) con las
 *     mismas condiciones, para que cada bloque muestre sólo lo que filtró.
 *
 * **El stock (B8)** —los repuestos con `surplus_at`— sale de la hoja por defecto
 * (`?stock=1` lo incluye). Esconderlo NO es un filtro que decida qué proyectos
 * entran: un proyecto cuyos repuestos están todos en stock sigue apareciendo, con
 * la cuenta de lo que se esconde (`stockCount`, una tercera lectura acotada a los
 * mismos ids y sólo cuando el stock está oculto).
 *
 * Después se resuelven nombres con consultas acotadas a la página: empresas
 * (`parts_contact_names`, sólo id y nombre), la vía de transporte y los
 * vehículos vivos (sólo lo que las columnas de la hoja muestran). **El vehículo se lee por la RLS de quien mira**: uno en la papelera —o
 * que quien mira no puede ver— no vuelve, y el proyecto se muestra con su foto
 * («Vehículo no disponible»), no se esconde.
 */
export async function getPedidosData(
  searchParams: FilterSearchParams,
  page: number,
): Promise<PedidosData> {
  const filters = parsePedidosFilters(searchParams)
  const supabase = await createClient()
  const states = await getPartStates()

  const from = (page - 1) * PEDIDOS_PAGE_SIZE
  const to = from + PEDIDOS_PAGE_SIZE - 1

  const { projects, total } = await readProjectsPage(
    supabase,
    filters,
    from,
    to,
  )

  const hasAnyProject = await readHasAnyProject(supabase, projects.length > 0)

  if (projects.length === 0) {
    return {
      groups: [],
      total,
      page,
      pageSize: PEDIDOS_PAGE_SIZE,
      states,
      hasAnyProject,
      itemsTruncated: false,
    }
  }

  const projectIds = projects.map((p) => p.id)
  // Una venta suelta no tiene vehículo: no hay llegada que consultar (B8).
  const arrivalIds = projects
    .filter((p) => projectKindOf(p.kind) === 'vehicle')
    .map((p) => p.id)
  const [items, stockCounts] = await Promise.all([
    readItems(supabase, filters, projectIds),
    filters.incluirStock
      ? Promise.resolve(new Map<string, number>())
      : readStockCounts(supabase, projectIds),
  ])

  const [names, arrivals] = await Promise.all([
    resolveNames(supabase, items, projects),
    getVehicleArrivals(supabase, arrivalIds),
  ])
  const stateById = new Map(states.map((s) => [s.id, s]))

  const itemsByProject = new Map<string, PedidoItemRow[]>()
  for (const raw of items) {
    const state = stateById.get(raw.current_state_id)
    const row: PedidoItemRow = {
      id: raw.id,
      description: raw.description,
      price: raw.price == null ? null : Number(raw.price),
      priceCurrency: isPartCurrency(raw.price_currency)
        ? raw.price_currency
        : DEFAULT_CURRENCY,
      tracking: raw.tracking_number,
      stateId: raw.current_state_id,
      stateName: state?.name ?? '—',
      stateColor: state?.color ?? '#6b7280',
      orderedAt: raw.ordered_at,
      workshop: lookup(names.companies, raw.workshop_company_id),
      usWarehouse: lookup(names.companies, raw.us_warehouse_company_id),
      supplier: lookup(names.companies, raw.supplier_company_id),
      mode: lookup(names.modes, raw.transport_mode_id),
      container: raw.part_item_transport?.container_number ?? null,
      departedAt: raw.part_item_transport?.departed_at ?? null,
      eta: raw.part_item_transport?.eta ?? null,
      workshopArrivedAt: raw.workshop_arrived_at,
      apExpiresAt: raw.ap_expires_at,
      originOrder: raw.origin_order,
      notes: raw.notes,
      surplus: raw.surplus_at != null,
    }
    const list = itemsByProject.get(raw.project_id) ?? []
    list.push(row)
    itemsByProject.set(raw.project_id, list)
  }

  const groups: PedidoGroup[] = projects.map((p) => ({
    projectId: p.id,
    kind: projectKindOf(p.kind),
    stockCount: stockCounts.get(p.id) ?? 0,
    closed: p.closed_at != null,
    vehicle: resolveVehicleDisplay(
      {
        kind: projectKindOf(p.kind),
        vehicleId: p.vehicle_id,
        chinaUnitId: p.china_unit_id,
        vehicleLabel: p.vehicle_label,
        vin: p.vin,
      },
      p.vehicle_id ? names.vehicles.get(p.vehicle_id) : null,
    ),
    clientName: p.client_name,
    clientPhone: p.client_phone,
    arrival: arrivals.get(p.id) ?? null,
    items: itemsByProject.get(p.id) ?? [],
  }))

  return {
    groups,
    total,
    page,
    pageSize: PEDIDOS_PAGE_SIZE,
    states,
    hasAnyProject,
    itemsTruncated: items.length >= API_MAX_ROWS,
  }
}

interface ProjectRow {
  id: string
  kind: string
  vehicle_id: string | null
  /** C6: la unidad China vinculada. La hoja usa la foto del proyecto (con su «Unidad 2 de 3»). */
  china_unit_id: string | null
  vehicle_label: string
  vin: string | null
  client_name: string
  client_phone: string | null
  closed_at: string | null
}

interface ItemRow {
  id: string
  project_id: string
  description: string
  price: number | string | null
  price_currency: string
  current_state_id: string
  ordered_at: string | null
  supplier_company_id: string | null
  us_warehouse_company_id: string | null
  tracking_number: string | null
  transport_mode_id: string | null
  part_item_transport: {
    container_number: string | null
    departed_at: string | null
    eta: string | null
  } | null
  workshop_company_id: string | null
  workshop_arrived_at: string | null
  ap_expires_at: string | null
  origin_order: string | null
  notes: string | null
  surplus_at: string | null
}

async function readProjectsPage(
  supabase: Supabase,
  f: PedidosFilters,
  from: number,
  to: number,
): Promise<{ projects: ProjectRow[]; total: number }> {
  const inner = hasItemFilters(f)
  const itemConditions = buildItemConditions(f)
  // Con un filtro de contenedor, salida o llegada, el repuesto se embebe con su transporte
  // efectivo (T2): la condición es sobre el MISMO repuesto que las demás.
  const itemEmbed = needsEffectiveTransport(itemConditions)
    ? 'part_items!inner(id, part_item_transport!inner(item_id))'
    : 'part_items!inner(id)'
  let query = supabase
    .from('part_projects')
    .select(inner ? `${PROJECT_COLUMNS}, ${itemEmbed}` : PROJECT_COLUMNS, {
      count: 'exact',
    })
    .order('created_at', { ascending: false })
    .order('id')

  if (f.cliente) {
    query = query.ilike('client_name', containsPattern(f.cliente))
  }
  if (f.vin) {
    query = query.ilike('vin', containsPattern(f.vin))
  }
  // Los cerrados se ocultan salvo que se pidan (`?cerrados=1`).
  if (!f.incluirCerrados) {
    query = query.is('closed_at', null)
  }
  // Las condiciones de ítem van sobre el join: un proyecto entra sólo si algún
  // repuesto las cumple todas a la vez.
  for (const c of itemConditions) {
    query = query.filter(`part_items.${c.column}`, c.operator, c.value)
  }
  const searchOr = buildItemSearchOr(f)
  if (searchOr) {
    query = query.or(searchOr, { referencedTable: 'part_items' })
  }
  // Con filtros de ítem el join es interno: el stock oculto tampoco cuenta para
  // que un proyecto entre (un filtro que sólo encuentra sobrantes no muestra nada).
  if (inner) {
    for (const c of buildStockCondition(f)) {
      query = query.filter(`part_items.${c.column}`, c.operator, c.value)
    }
  }

  const { data, count, error } = await query
    .range(from, to)
    .returns<ProjectRow[]>()
  if (error) {
    // Un rango más allá del final (PGRST103: «?page=99») es una página vacía.
    // Cualquier otro error NO se disfraza de «no hay nada»: lo recoge el
    // `error.tsx` de la sección.
    if (error.code === 'PGRST103') {
      return { projects: [], total: 0 }
    }
    throw new Error(`No se pudo leer la hoja de pedidos: ${error.message}`)
  }
  return { projects: data ?? [], total: count ?? 0 }
}

/**
 * ¿Existe algún proyecto, sin filtros? Sólo se pregunta cuando la página salió
 * vacía: ahí hay que distinguir «no hay nada cargado» (la guía de arranque) de
 * «el filtro no dejó nada» (quitar filtros) y de una página que quedó más allá
 * del final (volver a la primera).
 */
async function readHasAnyProject(
  supabase: Supabase,
  pageHasRows: boolean,
): Promise<boolean> {
  if (pageHasRows) {
    return true
  }
  const { count } = await supabase
    .from('part_projects')
    .select('id', { count: 'exact' })
    .limit(0)
  return (count ?? 0) > 0
}

async function readItems(
  supabase: Supabase,
  f: PedidosFilters,
  projectIds: string[],
): Promise<ItemRow[]> {
  let query = supabase
    .from('part_items')
    .select(ITEM_COLUMNS)
    .in('project_id', projectIds)
    .order('created_at')
    .order('id')

  for (const c of [...buildItemConditions(f), ...buildStockCondition(f)]) {
    query = query.filter(c.column, c.operator, c.value)
  }
  const searchOr = buildItemSearchOr(f)
  if (searchOr) {
    query = query.or(searchOr)
  }

  const { data, error } = await query.limit(API_MAX_ROWS).returns<ItemRow[]>()
  if (error) {
    throw new Error(`No se pudieron leer los repuestos: ${error.message}`)
  }
  return data ?? []
}

/**
 * Cuántos repuestos en stock tiene cada proyecto de la página (los que la hoja
 * esconde). Acotada a los ids de la página (`.in('project_id', ids)`); sólo ids.
 */
async function readStockCounts(
  supabase: Supabase,
  projectIds: string[],
): Promise<Map<string, number>> {
  const { data, error } = await supabase
    .from('part_items')
    .select('project_id')
    .in('project_id', projectIds)
    .not('surplus_at', 'is', null)
    .limit(API_MAX_ROWS)
  if (error) {
    throw new Error(`No se pudo contar el stock: ${error.message}`)
  }
  const counts = new Map<string, number>()
  for (const row of data ?? []) {
    counts.set(row.project_id, (counts.get(row.project_id) ?? 0) + 1)
  }
  return counts
}

interface Names {
  companies: Map<string, string>
  modes: Map<string, string>
  vehicles: Map<string, LiveVehicle>
}

function lookup(map: Map<string, string>, id: string | null): string | null {
  return id ? (map.get(id) ?? null) : null
}

function unique(values: (string | null)[]): string[] {
  return [...new Set(values.filter((v): v is string => v != null))]
}

/**
 * Los nombres que la hoja muestra, cada uno acotado a lo que la página usa.
 * Las empresas salen de `parts_contact_names` (sólo id y nombre, nunca teléfono,
 * email ni notas; es la única forma en que quien trabaja repuestos las lee).
 */
async function resolveNames(
  supabase: Supabase,
  items: ItemRow[],
  projects: ProjectRow[],
): Promise<Names> {
  const companyIds = unique(
    items.flatMap((i) => [
      i.supplier_company_id,
      i.us_warehouse_company_id,
      i.workshop_company_id,
    ]),
  )
  const modeIds = unique(items.map((i) => i.transport_mode_id))
  const vehicleIds = unique(projects.map((p) => p.vehicle_id))

  const [companies, modes, vehicles] = await Promise.all([
    companyIds.length > 0
      ? supabase.rpc('parts_contact_names', { p_ids: companyIds })
      : null,
    modeIds.length > 0
      ? supabase
          .from('part_transport_modes')
          .select('id, name')
          .in('id', modeIds)
      : null,
    // Por la RLS de quien mira, y sin los de la papelera (`deleted_at`): un
    // vehículo que no vuelve se muestra con la foto del proyecto.
    vehicleIds.length > 0
      ? supabase
          .from('vehicles')
          .select('id, name, lot, vin')
          .in('id', vehicleIds)
          .is('deleted_at', null)
      : null,
  ])

  const toMap = (rows: { id: string; name: string }[] | null | undefined) =>
    new Map((rows ?? []).map((r) => [r.id, r.name]))

  return {
    companies: toMap(companies?.data),
    modes: toMap(modes?.data),
    vehicles: new Map(
      (vehicles?.data ?? []).map((v) => [
        v.id,
        { name: v.name, lot: v.lot, vin: v.vin },
      ]),
    ),
  }
}
