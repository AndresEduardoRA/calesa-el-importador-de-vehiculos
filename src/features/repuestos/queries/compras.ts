import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { projectKindOf, resolveVehicleDisplay } from '../lib/vehicle-display'
import type {
  CompraGroup,
  ComprasData,
  PurchaseRow,
  SelectOption,
} from '../types'
import { getPartsExchangeRate } from './exchange-rate'
import { PURCHASE_COLUMNS, toPurchaseRow } from './project-costs'
import { readSupplierList, withUsedSuppliers } from './supplier-options'

/** Techo de filas que devuelve la API en una sola respuesta (`max_rows`). */
const API_MAX_ROWS = 1000

/** Vehículos por página de `/repuestos/compras`. */
export const COMPRAS_PAGE_SIZE = 20

const PROJECT_COLUMNS =
  'id, kind, vehicle_id, china_unit_id, vehicle_label, vin, client_name, closed_at, created_at'

interface ProjectRow {
  id: string
  kind: string
  vehicle_id: string | null
  /** C6: la unidad China vinculada. La hoja usa la foto del proyecto (con su «Unidad 2 de 3»). */
  china_unit_id: string | null
  vehicle_label: string
  vin: string | null
  client_name: string
  closed_at: string | null
}

type RawPurchase = Parameters<typeof toPurchaseRow>[0]

/**
 * `/repuestos/compras`: **una página de vehículos** con todas sus compras, como
 * en el Excel. Sólo entran los vehículos que tienen al menos una compra.
 *
 * **Sólo se llama con `parts.cost.read`** (la página hace `notFound()` si no); sin
 * la clave la RLS de `part_purchases` no devolvería nada y la unión interna dejaría
 * la lista vacía.
 *
 * Las lecturas de seguimiento (las compras, los repuestos para ligarlas, los
 * nombres de proveedor, los vehículos vivos) se acotan a **los ids de la página**,
 * nunca a una lista sin cota (.claude/rules/datos.md, «Acotar una query de seguimiento…»).
 */
export async function getComprasData(page: number): Promise<ComprasData> {
  const supabase = await createClient()
  const from = (page - 1) * COMPRAS_PAGE_SIZE
  const to = from + COMPRAS_PAGE_SIZE - 1

  const { data, count, error } = await supabase
    .from('part_projects')
    .select(`${PROJECT_COLUMNS}, part_purchases!inner(id)`, { count: 'exact' })
    .order('created_at', { ascending: false })
    .order('id')
    .range(from, to)
    .returns<ProjectRow[]>()

  const exchangeRate = await getPartsExchangeRate()

  if (error) {
    // Un rango más allá del final (PGRST103) es una página vacía; cualquier otro
    // error no se disfraza de «no hay nada».
    if (error.code !== 'PGRST103') {
      throw new Error(`No se pudo leer la hoja de compras: ${error.message}`)
    }
    return empty(page, exchangeRate)
  }

  const projects = data ?? []
  if (projects.length === 0) {
    return { ...empty(page, exchangeRate), total: count ?? 0 }
  }
  const projectIds = projects.map((p) => p.id)
  const vehicleIds = projects
    .map((p) => p.vehicle_id)
    .filter((v): v is string => v != null)

  const [purchases, items, vehicles, supplierList] = await Promise.all([
    supabase
      .from('part_purchases')
      .select(PURCHASE_COLUMNS)
      .in('project_id', projectIds)
      .order('purchased_on')
      .order('created_at')
      .order('id')
      .limit(API_MAX_ROWS)
      .returns<RawPurchase[]>(),
    supabase
      .from('part_items')
      .select('id, project_id, description')
      .in('project_id', projectIds)
      .order('created_at')
      .order('id')
      .limit(API_MAX_ROWS),
    // Por la RLS de quien mira y sin los de la papelera: uno que no vuelve se
    // muestra con la foto del proyecto.
    vehicleIds.length > 0
      ? supabase
          .from('vehicles')
          .select('id, name, lot, vin')
          .in('id', vehicleIds)
          .is('deleted_at', null)
      : null,
    readSupplierList(supabase),
  ])

  if (purchases.error) {
    throw new Error(
      `No se pudieron leer las compras: ${purchases.error.message}`,
    )
  }

  const purchaseRows = (purchases.data ?? []).map(toPurchaseRow)
  const usedSuppliers = purchaseRows
    .map((p) => p.values.supplier)
    .filter((v): v is string => typeof v === 'string')
  const supplierOptions = await withUsedSuppliers(
    supabase,
    supplierList,
    usedSuppliers,
  )

  const purchasesByProject = new Map<string, PurchaseRow[]>()
  for (const row of purchaseRows) {
    const list = purchasesByProject.get(row.projectId) ?? []
    list.push(row)
    purchasesByProject.set(row.projectId, list)
  }

  const itemsByProject = new Map<string, SelectOption[]>()
  for (const item of items.data ?? []) {
    const list = itemsByProject.get(item.project_id) ?? []
    list.push({ value: item.id, label: item.description })
    itemsByProject.set(item.project_id, list)
  }

  const liveVehicles = new Map(
    (vehicles?.data ?? []).map((v) => [
      v.id,
      { name: v.name, lot: v.lot, vin: v.vin },
    ]),
  )

  const groups: CompraGroup[] = projects.map((p) => ({
    projectId: p.id,
    closed: p.closed_at != null,
    vehicle: resolveVehicleDisplay(
      {
        kind: projectKindOf(p.kind),
        vehicleId: p.vehicle_id,
        chinaUnitId: p.china_unit_id,
        vehicleLabel: p.vehicle_label,
        vin: p.vin,
      },
      p.vehicle_id ? (liveVehicles.get(p.vehicle_id) ?? null) : null,
    ),
    clientName: p.client_name,
    purchases: purchasesByProject.get(p.id) ?? [],
    itemOptions: itemsByProject.get(p.id) ?? [],
  }))

  return {
    groups,
    total: count ?? 0,
    page,
    pageSize: COMPRAS_PAGE_SIZE,
    supplierOptions,
    exchangeRate,
    truncated: (purchases.data?.length ?? 0) >= API_MAX_ROWS,
  }
}

function empty(
  page: number,
  exchangeRate: ComprasData['exchangeRate'],
): ComprasData {
  return {
    groups: [],
    total: 0,
    page,
    pageSize: COMPRAS_PAGE_SIZE,
    supplierOptions: [],
    exchangeRate,
    truncated: false,
  }
}
