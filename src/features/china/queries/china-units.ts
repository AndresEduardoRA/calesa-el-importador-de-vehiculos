import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { FilterSearchParams } from '@/lib/filter-params'
import { quoteFilterValue } from '@/lib/search-pattern'
import {
  CHINA_PAGE_SIZE,
  containsPattern,
  parseChinaFilters,
} from '../lib/china-filters'
import { buildTransport, oneRow, type TransportRow } from '../lib/unit-model'
import { declaredUnits, unitOrdinals } from '../lib/unit-ordinal'
import { getChinaStates } from './china-flow'
import type { ChinaState, ChinaUnitRow } from '../types'

type Supabase = Awaited<ReturnType<typeof createClient>>

export interface ChinaUnitsData {
  units: ChinaUnitRow[]
  total: number
  page: number
  pageSize: number
  states: ChinaState[]
  /** ¿Existe alguna unidad, sin filtros? Distingue «nada cargado» de «el filtro no dejó nada». */
  hasAnyUnit: boolean
}

const UNIT_COLUMNS = [
  'id',
  'quote_id',
  'model_label',
  'vin',
  'client_name',
  'current_state_id',
  'created_at',
].join(', ')

const TRANSPORT_COLUMNS =
  'carrier_company_id, origin_port_id, destination_port_id, container_number, booking_reference, departed_at, eta, notes'

interface UnitRow {
  id: string
  quote_id: string | null
  model_label: string
  vin: string | null
  client_name: string
  current_state_id: string
  created_at: string
  china_unit_transport: TransportRow | TransportRow[] | null
}

/**
 * Los datos de la hoja de unidades: **una página de unidades** con su transporte embebido.
 *
 * Dos lecturas de seguimiento, las dos acotadas a lo que la página usa (.claude/rules/datos.md, «Acotar una
 * query de seguimiento…»): las hermanas de las ventas de la página y cuántas unidades cubre cada
 * una (para el «Unidad 2 de 3»), y los nombres de las navieras y los puertos que muestra.
 *
 * El contenedor es un filtro sobre el transporte, así que con él el embebido pasa a `!inner`: la
 * unidad entra sólo si su transporte cumple. Sin él es un join izquierdo (una unidad sin
 * transporte cargado igual aparece).
 */
export async function getChinaUnitsData(
  searchParams: FilterSearchParams,
  page: number,
): Promise<ChinaUnitsData> {
  const filters = parseChinaFilters(searchParams)
  const supabase = await createClient()
  const states = await getChinaStates()

  const from = (page - 1) * CHINA_PAGE_SIZE
  const to = from + CHINA_PAGE_SIZE - 1

  const embed = filters.contenedor
    ? `china_unit_transport!inner(${TRANSPORT_COLUMNS})`
    : `china_unit_transport(${TRANSPORT_COLUMNS})`
  let query = supabase
    .from('china_units')
    .select(`${UNIT_COLUMNS}, ${embed}`, { count: 'exact' })
    .order('created_at', { ascending: false })
    .order('id')

  if (filters.cliente) {
    query = query.ilike('client_name', containsPattern(filters.cliente))
  }
  if (filters.modelo) {
    query = query.ilike('model_label', containsPattern(filters.modelo))
  }
  if (filters.vin) {
    query = query.ilike('vin', containsPattern(filters.vin))
  }
  if (filters.fases.length > 0) {
    query = query.in('current_state_id', filters.fases)
  }
  if (filters.contenedor) {
    query = query.ilike(
      'china_unit_transport.container_number',
      containsPattern(filters.contenedor),
    )
  }
  if (filters.q) {
    // El patrón va entre comillas para que una coma o un punto del término no se lean como
    // sintaxis del `.or()`.
    const pattern = quoteFilterValue(containsPattern(filters.q))
    query = query.or(
      [
        `model_label.ilike.${pattern}`,
        `client_name.ilike.${pattern}`,
        `vin.ilike.${pattern}`,
      ].join(','),
    )
  }

  const { data, count, error } = await query
    .range(from, to)
    .returns<UnitRow[]>()
  if (error && error.code !== 'PGRST103') {
    // Cualquier error que no sea «página más allá del final» NO se disfraza de «no hay nada»:
    // lo recoge el `error.tsx` de la sección.
    throw new Error(`No se pudo leer la hoja de unidades: ${error.message}`)
  }
  const rows = error ? [] : (data ?? [])
  const total = error ? 0 : (count ?? 0)

  const hasAnyUnit = await readHasAnyUnit(supabase, rows.length > 0)

  if (rows.length === 0) {
    return {
      units: [],
      total,
      page,
      pageSize: CHINA_PAGE_SIZE,
      states,
      hasAnyUnit,
    }
  }

  const [ordinals, names] = await Promise.all([
    readOrdinals(supabase, rows),
    readNames(supabase, rows),
  ])

  const units: ChinaUnitRow[] = rows.map((r) => ({
    id: r.id,
    quoteId: r.quote_id,
    modelLabel: r.model_label,
    vin: r.vin,
    clientName: r.client_name,
    stateId: r.current_state_id,
    transport: buildTransport(oneRow(r.china_unit_transport), names),
    ordinal: ordinals.get(r.id) ?? null,
  }))

  return { units, total, page, pageSize: CHINA_PAGE_SIZE, states, hasAnyUnit }
}

/**
 * ¿Existe alguna unidad, sin filtros? Sólo se pregunta cuando la página salió vacía: ahí hay que
 * distinguir «no hay nada cargado» (la guía de arranque) de «el filtro no dejó nada» y de una
 * página que quedó más allá del final (volver a la primera).
 */
async function readHasAnyUnit(
  supabase: Supabase,
  pageHasRows: boolean,
): Promise<boolean> {
  if (pageHasRows) {
    return true
  }
  const { count } = await supabase
    .from('china_units')
    .select('id', { count: 'exact' })
    .limit(0)
  return (count ?? 0) > 0
}

/**
 * El lugar de cada unidad de la página entre las de su venta. Las hermanas se leen **acotadas a
 * las ventas de la página** (`.in('quote_id', ids)`), y lo que cubre cada venta de
 * `china_quote_units` (sin fila, 1).
 */
export async function readOrdinals(
  supabase: Supabase,
  rows: readonly { quote_id: string | null }[],
) {
  const quoteIds = [
    ...new Set(rows.map((r) => r.quote_id).filter((q): q is string => !!q)),
  ]
  if (quoteIds.length === 0) {
    return new Map()
  }
  const [siblings, declared] = await Promise.all([
    supabase
      .from('china_units')
      .select('id, quote_id, created_at')
      .in('quote_id', quoteIds)
      .order('created_at')
      .order('id')
      .limit(1000),
    supabase
      .from('china_quote_units')
      .select('quote_id, units_count')
      .in('quote_id', quoteIds),
  ])
  if (siblings.error) {
    throw new Error(
      `No se pudieron leer las unidades de las ventas: ${siblings.error.message}`,
    )
  }
  if (declared.error) {
    throw new Error(
      `No se pudo leer cuántas unidades cubre cada venta: ${declared.error.message}`,
    )
  }
  return unitOrdinals(
    (siblings.data ?? []).map((s) => ({
      id: s.id,
      quoteId: s.quote_id,
      createdAt: s.created_at,
    })),
    new Map(
      (declared.data ?? []).map((d) => [
        d.quote_id,
        declaredUnits(d.units_count),
      ]),
    ),
  )
}

/**
 * Los nombres que la hoja muestra, cada uno acotado a lo que la página usa. Las navieras salen de
 * `china_contact_names` (sólo id y nombre, nunca teléfono, email ni notas: es la única forma en
 * que quien lee unidades las ve, porque los contactos son de dueño y admin por RLS).
 */
export async function readNames(
  supabase: Supabase,
  rows: readonly {
    china_unit_transport: TransportRow | TransportRow[] | null
  }[],
) {
  const transports = rows
    .map((r) => oneRow(r.china_unit_transport))
    .filter((t): t is TransportRow => t != null)
  const carrierIds = [
    ...new Set(
      transports
        .map((t) => t.carrier_company_id)
        .filter((id): id is string => id != null),
    ),
  ]
  const portIds = [
    ...new Set(
      transports
        .flatMap((t) => [t.origin_port_id, t.destination_port_id])
        .filter((id): id is string => id != null),
    ),
  ]
  const [carriers, ports] = await Promise.all([
    carrierIds.length > 0
      ? supabase.rpc('china_contact_names', { p_ids: carrierIds })
      : null,
    portIds.length > 0
      ? supabase.from('ports').select('id, name').in('id', portIds)
      : null,
  ])
  if (carriers?.error) {
    throw new Error(
      `No se pudieron leer las navieras: ${carriers.error.message}`,
    )
  }
  if (ports?.error) {
    throw new Error(`No se pudieron leer los puertos: ${ports.error.message}`)
  }
  return {
    carriers: new Map((carriers?.data ?? []).map((c) => [c.id, c.name])),
    ports: new Map((ports?.data ?? []).map((p) => [p.id, p.name])),
  }
}
