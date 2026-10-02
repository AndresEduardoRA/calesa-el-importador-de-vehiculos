import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { FilterSearchParams } from '@/lib/filter-params'
import {
  PEDIDOS_PAGE_SIZE,
  buildItemConditions,
  buildItemSearchOr,
  containsPattern,
  hasItemFilters,
  parsePedidosFilters,
  type PedidosFilters,
} from '../lib/pedidos-filters'
import { resolveVehicleDisplay, type LiveVehicle } from '../lib/vehicle-display'
import { getPartStates } from './part-states'
import type { PedidoGroup, PedidoItemRow, PedidosData } from '../types'

/** Techo de filas que devuelve la API en una sola respuesta (`max_rows`). */
const API_MAX_ROWS = 1000

const PROJECT_COLUMNS =
  'id, vehicle_id, vehicle_label, vin, client_name, client_phone, created_at'

const ITEM_COLUMNS = [
  'id',
  'project_id',
  'description',
  'part_type_id',
  'condition_id',
  'quantity',
  'price',
  'current_state_id',
  'ordered_at',
  'supplier_company_id',
  'us_warehouse_company_id',
  'courier_company_id',
  'tracking_number',
  'transport_mode_id',
  'carrier_company_id',
  'origin_port_id',
  'destination_port_id',
  'container_number',
  'origin_country_id',
  'departed_at',
  'eta',
  'workshop_company_id',
  'workshop_arrived_at',
  'ap_expires_at',
  'origin_order',
  'notes',
  'created_at',
].join(', ')

type Supabase = Awaited<ReturnType<typeof createClient>>

/**
 * Los datos de la hoja de pedidos: **una página de vehículos con todos sus
 * repuestos**. Se pagina por vehículo y no por repuesto para que un bloque nunca
 * quede partido entre dos páginas.
 *
 * Dos consultas, y la segunda acotada a los ids de la primera (CLAUDE.md,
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
 * Después se resuelven nombres con consultas acotadas a la página: empresas
 * (`parts_contact_names`, sólo id y nombre), puertos, catálogos y los vehículos
 * vivos. **El vehículo se lee por la RLS de quien mira**: uno en la papelera —o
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
  const items = await readItems(supabase, filters, projectIds)

  const names = await resolveNames(supabase, items, projects)
  const stateById = new Map(states.map((s) => [s.id, s]))

  const itemsByProject = new Map<string, PedidoItemRow[]>()
  for (const raw of items) {
    const state = stateById.get(raw.current_state_id)
    const row: PedidoItemRow = {
      id: raw.id,
      description: raw.description,
      typeName: lookup(names.types, raw.part_type_id),
      conditionName: lookup(names.conditions, raw.condition_id),
      quantity: raw.quantity,
      price: raw.price == null ? null : Number(raw.price),
      stateId: raw.current_state_id,
      stateName: state?.name ?? '—',
      stateColor: state?.color ?? '#6b7280',
      orderedAt: raw.ordered_at,
      supplier: lookup(names.companies, raw.supplier_company_id),
      usWarehouse: lookup(names.companies, raw.us_warehouse_company_id),
      courier: lookup(names.companies, raw.courier_company_id),
      tracking: raw.tracking_number,
      mode: lookup(names.modes, raw.transport_mode_id),
      carrier: lookup(names.companies, raw.carrier_company_id),
      originPort: lookup(names.ports, raw.origin_port_id),
      destinationPort: lookup(names.ports, raw.destination_port_id),
      container: raw.container_number,
      originCountry: lookup(names.countries, raw.origin_country_id),
      departedAt: raw.departed_at,
      eta: raw.eta,
      workshop: lookup(names.companies, raw.workshop_company_id),
      workshopArrivedAt: raw.workshop_arrived_at,
      apExpiresAt: raw.ap_expires_at,
      originOrder: raw.origin_order,
      notes: raw.notes,
    }
    const list = itemsByProject.get(raw.project_id) ?? []
    list.push(row)
    itemsByProject.set(raw.project_id, list)
  }

  const groups: PedidoGroup[] = projects.map((p) => ({
    projectId: p.id,
    vehicle: resolveVehicleDisplay(
      {
        vehicleId: p.vehicle_id,
        vehicleLabel: p.vehicle_label,
        vin: p.vin,
      },
      p.vehicle_id ? names.vehicles.get(p.vehicle_id) : null,
    ),
    clientName: p.client_name,
    clientPhone: p.client_phone,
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
  vehicle_id: string | null
  vehicle_label: string
  vin: string | null
  client_name: string
  client_phone: string | null
}

interface ItemRow {
  id: string
  project_id: string
  description: string
  part_type_id: string | null
  condition_id: string | null
  quantity: number
  price: number | string | null
  current_state_id: string
  ordered_at: string | null
  supplier_company_id: string | null
  us_warehouse_company_id: string | null
  courier_company_id: string | null
  tracking_number: string | null
  transport_mode_id: string | null
  carrier_company_id: string | null
  origin_port_id: string | null
  destination_port_id: string | null
  container_number: string | null
  origin_country_id: string | null
  departed_at: string | null
  eta: string | null
  workshop_company_id: string | null
  workshop_arrived_at: string | null
  ap_expires_at: string | null
  origin_order: string | null
  notes: string | null
}

async function readProjectsPage(
  supabase: Supabase,
  f: PedidosFilters,
  from: number,
  to: number,
): Promise<{ projects: ProjectRow[]; total: number }> {
  const inner = hasItemFilters(f)
  let query = supabase
    .from('part_projects')
    .select(
      inner ? `${PROJECT_COLUMNS}, part_items!inner(id)` : PROJECT_COLUMNS,
      {
        count: 'exact',
      },
    )
    .order('created_at', { ascending: false })
    .order('id')

  if (f.cliente) {
    query = query.ilike('client_name', containsPattern(f.cliente))
  }
  if (f.vin) {
    query = query.ilike('vin', containsPattern(f.vin))
  }
  // Las condiciones de ítem van sobre el join: un proyecto entra sólo si algún
  // repuesto las cumple todas a la vez.
  for (const c of buildItemConditions(f)) {
    query = query.filter(`part_items.${c.column}`, c.operator, c.value)
  }
  const searchOr = buildItemSearchOr(f)
  if (searchOr) {
    query = query.or(searchOr, { referencedTable: 'part_items' })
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
    .select('id', { count: 'exact', head: true })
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

  for (const c of buildItemConditions(f)) {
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

interface Names {
  companies: Map<string, string>
  ports: Map<string, string>
  types: Map<string, string>
  conditions: Map<string, string>
  modes: Map<string, string>
  countries: Map<string, string>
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
 * email ni notas; es la única forma en que quien trabaja repuestos las lee, §3.4).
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
      i.courier_company_id,
      i.carrier_company_id,
      i.workshop_company_id,
    ]),
  )
  const portIds = unique(
    items.flatMap((i) => [i.origin_port_id, i.destination_port_id]),
  )
  const typeIds = unique(items.map((i) => i.part_type_id))
  const conditionIds = unique(items.map((i) => i.condition_id))
  const modeIds = unique(items.map((i) => i.transport_mode_id))
  const countryIds = unique(items.map((i) => i.origin_country_id))
  const vehicleIds = unique(projects.map((p) => p.vehicle_id))

  const [companies, ports, types, conditions, modes, countries, vehicles] =
    await Promise.all([
      companyIds.length > 0
        ? supabase.rpc('parts_contact_names', { p_ids: companyIds })
        : null,
      portIds.length > 0
        ? supabase.from('ports').select('id, name').in('id', portIds)
        : null,
      typeIds.length > 0
        ? supabase.from('part_types').select('id, name').in('id', typeIds)
        : null,
      conditionIds.length > 0
        ? supabase
            .from('part_conditions')
            .select('id, name')
            .in('id', conditionIds)
        : null,
      modeIds.length > 0
        ? supabase
            .from('part_transport_modes')
            .select('id, name')
            .in('id', modeIds)
        : null,
      countryIds.length > 0
        ? supabase
            .from('part_origin_countries')
            .select('id, name')
            .in('id', countryIds)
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
    ports: toMap(ports?.data),
    types: toMap(types?.data),
    conditions: toMap(conditions?.data),
    modes: toMap(modes?.data),
    countries: toMap(countries?.data),
    vehicles: new Map(
      (vehicles?.data ?? []).map((v) => [
        v.id,
        { name: v.name, lot: v.lot, vin: v.vin },
      ]),
    ),
  }
}
