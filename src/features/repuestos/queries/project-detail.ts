import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import { getUnitForProject } from '@/features/china/queries/unit-for-project'
import {
  NO_TRANSPORT_OPTIONS,
  type OfferOption,
} from '@/features/configuracion/lib/flow-transport'
import { getFlowTransportOptions } from '@/features/configuracion/queries/flow-transport'
import {
  ITEM_FIELDS,
  type ItemFieldKey,
  type ItemFieldValue,
  type ItemOptionsSource,
} from '../lib/item-fields'
import {
  withEffectiveTransport,
  type EffectiveTransportRow,
} from '../lib/item-transport'
import { portSelectOptions } from '../lib/port-options'
import { projectKindOf, resolveVehicleDisplay } from '../lib/vehicle-display'
import {
  getDocumentRequirements,
  getDocumentTypes,
  getProjectDocuments,
  getProjectWaits,
} from './item-documents'
import { getBlockingFieldKeysByState } from './phase-field-locks'
import { getProjectVehicleContainer } from './project-container'
import { getItemsOutOfRule } from './item-out-of-rule'
import { getPartStates } from './part-states'
import { getVehicleArrivals } from './vehicle-arrival'
import type {
  ItemOptions,
  PartTransition,
  ProjectDetail,
  ProjectItem,
  SelectOption,
} from '../types'

/** Techo de filas que devuelve la API en una sola respuesta (`max_rows`). */
const API_MAX_ROWS = 1000

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Supabase = Awaited<ReturnType<typeof createClient>>

/**
 * Qué propósito de categoría de contactos alimenta cada selector de empresa. La
 * naviera no está: sale de la **oferta de transporte del flujo** (T1, §5.2), junto
 * con los puertos, no de la categoría a secas.
 */
const COMPANY_PURPOSE = {
  supplier: 'proveedor_repuestos',
  usWarehouse: 'bodega_eeuu',
  courier: 'courier',
  workshop: 'taller',
} as const

type PurposeCompanySource = keyof typeof COMPANY_PURPOSE
type CompanySource = PurposeCompanySource | 'carrier'
const COMPANY_SOURCES: readonly CompanySource[] = [
  'supplier',
  'usWarehouse',
  'courier',
  'carrier',
  'workshop',
]

const CATALOG_TABLE = {
  types: 'part_types',
  conditions: 'part_conditions',
  modes: 'part_transport_modes',
  countries: 'part_origin_countries',
} as const

type CatalogSource = keyof typeof CATALOG_TABLE

const ITEM_COLUMNS = [
  'id',
  'current_state_id',
  'surplus_at',
  'surplus_note',
  'created_at',
  'created_by',
  'transport_follows',
  ...ITEM_FIELDS.map((f) => f.column),
].join(', ')

/** Las columnas de `part_item_transport` que el detalle lee, acotado al proyecto. */
const TRANSPORT_COLUMNS =
  'item_id, carrier_company_id, origin_port_id, destination_port_id, container_number, departed_at, eta, source'

interface ItemRow {
  id: string
  current_state_id: string
  surplus_at: string | null
  surplus_note: string | null
  created_at: string
  created_by: string | null
  [column: string]: string | number | null
}

/**
 * Todo lo que el detalle de un proyecto necesita en una sola lectura: el
 * proyecto, su vehículo (vivo mientras se pueda leer), el cliente, **todos sus
 * repuestos** (con el valor crudo de cada campo, que es lo que se edita), las
 * fases con sus transiciones y las opciones de cada selector.
 *
 * Todo por la RLS de quien mira. Devuelve `null` si el proyecto no existe o no
 * lo ve (la página hace `notFound()`).
 *
 *  · **Vehículo**: se lee `vehicles` por la RLS y sin los de la papelera; uno que
 *    no vuelve se muestra con la foto del proyecto («Vehículo no disponible»).
 *  · **Lead**: se lee `leads_safe` por su RLS; quien no lo ve ve sólo los datos
 *    propios del cliente (§6.1). `hasLinkedLead` distingue «no hay» de «hay y no
 *    lo ves».
 *  · **Opciones**: los catálogos propios (activos, más el inactivo que un
 *    repuesto todavía usa: una celda no puede mostrar un id) y las empresas por
 *    propósito de `parts_contact_options` — sólo id y nombre (§3.4). Una empresa
 *    que un repuesto usa y ya no está en la categoría se nombra con
 *    `parts_contact_names`, acotada a esos ids.
 *  · **Transporte** (T1): los puertos de origen y de destino y la naviera salen de
 *    la oferta del flujo de Repuestos (`flow_transport_options('parts')`: su lista,
 *    o la de USA si la comparte; sin los puertos no disponibles). La RPC pide
 *    `parts.project.write`: quien sólo lee no tiene selectores que alimentar, y lo
 *    guardado se nombra igual (los puertos por `ports`, la naviera por
 *    `parts_contact_names`). Lo guardado que salió de la oferta se **re-agrega**:
 *    la oferta filtra lo que se ofrece, no lo que se guardó.
 */
export async function getProjectDetail(
  id: string,
): Promise<ProjectDetail | null> {
  if (!UUID_RE.test(id)) {
    return null
  }
  const supabase = await createClient()

  const { data: project, error } = await supabase
    .from('part_projects')
    .select(
      'id, kind, vehicle_id, china_unit_id, vehicle_label, vin, lead_id, client_name, client_phone, notes, closed_at',
    )
    .eq('id', id)
    .maybeSingle()
  if (error) {
    throw new Error(`No se pudo leer el proyecto: ${error.message}`)
  }
  if (!project) {
    return null
  }

  const kind = projectKindOf(project.kind)

  const [
    rawItems,
    transports,
    states,
    transitions,
    vehicle,
    lead,
    arrivals,
    documents,
    documentRequirements,
    documentTypes,
    waits,
    unit,
    blockingFieldKeysByState,
    vehicleContainer,
  ] = await Promise.all([
    readItems(supabase, id),
    readEffectiveTransport(supabase, id),
    getPartStates(),
    readTransitions(supabase),
    project.vehicle_id
      ? supabase
          .from('vehicles')
          .select('id, name, lot, vin')
          .eq('id', project.vehicle_id)
          .is('deleted_at', null)
          .maybeSingle()
      : null,
    project.lead_id
      ? supabase
          .from('leads_safe')
          .select('id, full_name')
          .eq('id', project.lead_id)
          .maybeSingle()
      : null,
    // Una venta suelta no tiene vehículo: no hay llegada que consultar (B8).
    kind === 'vehicle'
      ? getVehicleArrivals(supabase, [id])
      : Promise.resolve(new Map()),
    getProjectDocuments(supabase, id),
    getDocumentRequirements(supabase),
    getDocumentTypes(supabase),
    // E2: lo que espera cada fase de este proyecto a su vehículo. Una venta suelta no tiene
    // vehículo: nada que esperar (y la base tampoco devolvería filas).
    kind === 'vehicle' ? getProjectWaits(supabase, id) : Promise.resolve([]),
    // C6: la unidad China vinculada, con sus datos de hoy (el VIN se carga después de crear el
    // proyecto). Por la RLS de quien mira: la aditiva le deja leer la unidad que su proyecto vincula.
    project.china_unit_id
      ? getUnitForProject(supabase, project.china_unit_id)
      : Promise.resolve(null),
    // H2: los datos que cada fase pide como bloqueantes, para avisar junto al campo del drawer.
    getBlockingFieldKeysByState(supabase),
    // H9: el contenedor del vehículo o de la unidad, para el aviso del interruptor «Viaja con el vehículo».
    getProjectVehicleContainer(supabase, {
      vehicleId: project.vehicle_id,
      chinaUnitId: project.china_unit_id,
    }),
  ])

  // T2 (§5.4): lo que viaja con su vehículo trae el transporte del vehículo en vez del
  // suyo (vacío), antes de armar las opciones: sus ids también se nombran.
  const resolved = rawItems.map((row) =>
    withEffectiveTransport(row, transports.get(row.id)),
  )
  const items = resolved.map((r) => r.row)

  const can = await getEffectivePermissions()
  const canEditTransport = can.has('parts.project.write')
  // H3: cuáles de estos repuestos están fuera de regla (acotado a los ids del proyecto), en paralelo con las opciones.
  const [options, outOfRuleByItem] = await Promise.all([
    readOptions(supabase, items, canEditTransport),
    getItemsOutOfRule(
      supabase,
      items.map((i) => i.id),
    ),
  ])

  const leadRow = lead?.data
  return {
    id: project.id,
    kind,
    vehicle: resolveVehicleDisplay(
      {
        kind,
        vehicleId: project.vehicle_id,
        chinaUnitId: project.china_unit_id,
        vehicleLabel: project.vehicle_label,
        vin: project.vin,
      },
      vehicle?.data
        ? {
            name: vehicle.data.name,
            lot: vehicle.data.lot,
            vin: vehicle.data.vin,
          }
        : null,
      unit ? { vin: unit.vin } : null,
    ),
    vehicleId: project.vehicle_id,
    chinaUnitId: project.china_unit_id,
    canOpenChinaUnit: can.has('china.unit.read'),
    snapshot: { label: project.vehicle_label, vin: project.vin },
    clientName: project.client_name,
    clientPhone: project.client_phone,
    notes: project.notes,
    closedAt: project.closed_at,
    lead:
      leadRow?.id != null && leadRow.full_name != null
        ? { id: leadRow.id, name: leadRow.full_name }
        : null,
    hasLinkedLead: project.lead_id != null,
    arrival: arrivals.get(id) ?? null,
    items: resolved.map((r) => toProjectItem(r.row, r.transport)),
    states,
    transitions,
    options,
    documents,
    documentRequirements,
    blockingFieldKeysByState,
    vehicleContainer,
    outOfRuleByItem,
    waits,
    documentTypes,
    itemsTruncated: items.length >= API_MAX_ROWS,
  }
}

async function readItems(
  supabase: Supabase,
  projectId: string,
): Promise<ItemRow[]> {
  const { data, error } = await supabase
    .from('part_items')
    .select(ITEM_COLUMNS)
    .eq('project_id', projectId)
    .order('created_at')
    .order('id')
    .limit(API_MAX_ROWS)
    .returns<ItemRow[]>()
  if (error) {
    throw new Error(`No se pudieron leer los repuestos: ${error.message}`)
  }
  return data ?? []
}

/**
 * El transporte efectivo de los repuestos del proyecto (`part_item_transport`, §5.4),
 * acotado al proyecto. La RLS de quien mira manda: sin permiso para leer el
 * transporte del vehículo, un repuesto que viaja con él vuelve sin fila y se ve vacío.
 */
async function readEffectiveTransport(
  supabase: Supabase,
  projectId: string,
): Promise<Map<string, EffectiveTransportRow>> {
  const { data, error } = await supabase
    .from('part_item_transport')
    .select(TRANSPORT_COLUMNS)
    .eq('project_id', projectId)
    .limit(API_MAX_ROWS)
  if (error) {
    throw new Error(
      `No se pudo leer el transporte de los repuestos: ${error.message}`,
    )
  }
  const out = new Map<string, EffectiveTransportRow>()
  for (const r of data ?? []) {
    if (r.item_id != null) {
      out.set(r.item_id, {
        item_id: r.item_id,
        carrier_company_id: r.carrier_company_id,
        origin_port_id: r.origin_port_id,
        destination_port_id: r.destination_port_id,
        container_number: r.container_number,
        departed_at: r.departed_at,
        eta: r.eta,
        source: r.source ?? 'missing',
      })
    }
  }
  return out
}

async function readTransitions(supabase: Supabase): Promise<PartTransition[]> {
  const { data, error } = await supabase
    .from('part_state_transitions')
    .select('from_state_id, to_state_id')
  if (error) {
    throw new Error(`No se pudo leer el flujo de repuestos: ${error.message}`)
  }
  return (data ?? []).map((t) => ({
    fromStateId: t.from_state_id,
    toStateId: t.to_state_id,
  }))
}

function toProjectItem(
  row: ItemRow,
  transport: ProjectItem['transport'],
): ProjectItem {
  const values = {} as Record<ItemFieldKey, ItemFieldValue>
  for (const field of ITEM_FIELDS) {
    const raw = row[field.column] ?? null
    // `numeric` llega como número o como texto según el driver: se normaliza.
    values[field.key] =
      field.kind === 'money' && raw != null ? Number(raw) : raw
  }
  return {
    id: row.id,
    stateId: row.current_state_id,
    surplusAt: row.surplus_at,
    surplusNote: row.surplus_note,
    values,
    transport,
    createdAt: row.created_at,
    createdBy: row.created_by,
  }
}

interface NameRow {
  id: string
  name: string
}

function usedIds(items: ItemRow[], source: ItemOptionsSource): Set<string> {
  const ids = new Set<string>()
  for (const field of ITEM_FIELDS) {
    if (field.source !== source) {
      continue
    }
    for (const item of items) {
      const value = item[field.column]
      if (typeof value === 'string') {
        ids.add(value)
      }
    }
  }
  return ids
}

async function readOptions(
  supabase: Supabase,
  items: ItemRow[],
  canEditTransport: boolean,
): Promise<ItemOptions> {
  const catalogSources = Object.keys(CATALOG_TABLE) as CatalogSource[]
  const purposeSources = Object.keys(COMPANY_PURPOSE) as PurposeCompanySource[]

  const [catalogs, ports, companies, offer] = await Promise.all([
    Promise.all(
      catalogSources.map((source) =>
        supabase
          .from(CATALOG_TABLE[source])
          .select('id, name, is_active')
          .order('sort_order')
          .order('name'),
      ),
    ),
    // TODOS los puertos, sólo para nombrar lo guardado; lo que se ofrece es `offer`.
    supabase.from('ports').select('id, name').order('name'),
    Promise.all(
      purposeSources.map((source) =>
        supabase.rpc('parts_contact_options', {
          p_purpose: COMPANY_PURPOSE[source],
        }),
      ),
    ),
    canEditTransport
      ? getFlowTransportOptions('parts')
      : Promise.resolve(NO_TRANSPORT_OPTIONS),
  ])

  const options = {} as ItemOptions

  catalogSources.forEach((source, i) => {
    const used = usedIds(items, source)
    const rows = catalogs[i]?.data ?? []
    options[source] = rows
      .filter((r) => r.is_active || used.has(r.id))
      .map((r) => ({
        value: r.id,
        label: r.is_active ? r.name : `${r.name} (inactivo)`,
      }))
  })

  // Puertos: la oferta del flujo, más el puerto que un repuesto ya tiene si salió
  // de ella (se sacó de la lista, se deshabilitó) — nombrado con `ports`.
  const portNames = new Map(
    (ports.data ?? []).map((p: NameRow) => [p.id, p.name] as const),
  )
  options.originPorts = portSelectOptions(
    offer.originPorts,
    usedIds(items, 'originPorts'),
    portNames,
  )
  options.destinationPorts = portSelectOptions(
    offer.destinationPorts,
    usedIds(items, 'destinationPorts'),
    portNames,
  )

  const missing = new Set<string>()
  const companyOptions = new Map<CompanySource, SelectOption[]>()
  const companyLists = new Map<CompanySource, readonly OfferOption[]>()
  purposeSources.forEach((source, i) => {
    companyLists.set(
      source,
      (
        companies[i]?.data as {
          options?: { id: string; name: string }[]
        } | null
      )?.options ?? [],
    )
  })
  companyLists.set('carrier', offer.carriers)
  COMPANY_SOURCES.forEach((source) => {
    const list = companyLists.get(source) ?? []
    const mapped = list.map((o) => ({ value: o.id, label: o.name }))
    companyOptions.set(source, mapped)
    const listed = new Set(mapped.map((o) => o.value))
    for (const id of usedIds(items, source)) {
      if (!listed.has(id)) {
        missing.add(id)
      }
    }
  })

  // Empresas que un repuesto usa y que ya no están en la categoría del selector
  // (o pasaron a privadas): se nombran, acotado a esos ids, para que la celda
  // no muestre un uuid.
  const extraNames = new Map<string, string>()
  if (missing.size > 0) {
    const { data } = await supabase.rpc('parts_contact_names', {
      p_ids: [...missing],
    })
    for (const row of (data ?? []) as NameRow[]) {
      extraNames.set(row.id, row.name)
    }
  }

  for (const source of COMPANY_SOURCES) {
    const base = companyOptions.get(source) ?? []
    const listed = new Set(base.map((o) => o.value))
    const extra: SelectOption[] = []
    for (const id of usedIds(items, source)) {
      if (!listed.has(id) && extraNames.has(id)) {
        extra.push({ value: id, label: extraNames.get(id) ?? id })
      }
    }
    options[source] = [...base, ...extra]
  }

  return options
}
