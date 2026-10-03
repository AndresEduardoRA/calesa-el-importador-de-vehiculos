import 'server-only'

import { createClient } from '@/lib/supabase/server'
import {
  PAYMENT_FIELDS,
  PURCHASE_FIELDS,
  type PaymentFieldKey,
  type PurchaseFieldKey,
} from '../lib/cost-fields'
import type { ItemFieldValue } from '../lib/item-fields'
import { isPartCurrency, sortMarginRows, type MarginRow } from '../lib/money'
import type { PaymentRow, ProjectCosts, PurchaseRow } from '../types'
import { getPartsExchangeRate } from './exchange-rate'
import { canReadPartCosts } from './parts-permissions'
import { readSupplierList, withUsedSuppliers } from './supplier-options'

/** Techo de filas que devuelve la API en una sola respuesta (`max_rows`). */
const API_MAX_ROWS = 1000

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const PURCHASE_COLUMNS = [
  'id',
  'project_id',
  ...PURCHASE_FIELDS.map((f) => f.column),
].join(', ')

const PAYMENT_COLUMNS = [
  'id',
  'project_id',
  ...PAYMENT_FIELDS.map((f) => f.column),
].join(', ')

type RawRow = { id: string; project_id: string } & Record<
  string,
  string | number | null
>

/**
 * Un `numeric` llega como número o como texto según el driver; las columnas de
 * tipo monto se normalizan a número. El resto va tal cual.
 */
function readValues<K extends string>(
  row: RawRow,
  fields: readonly { key: K; column: string; kind: string }[],
): Record<K, ItemFieldValue> {
  const values = {} as Record<K, ItemFieldValue>
  for (const field of fields) {
    const raw = row[field.column] ?? null
    values[field.key] =
      field.kind === 'money' && raw != null ? Number(raw) : raw
  }
  return values
}

export function toPurchaseRow(row: RawRow): PurchaseRow {
  return {
    id: row.id,
    projectId: row.project_id,
    values: readValues<PurchaseFieldKey>(row, PURCHASE_FIELDS),
  }
}

export function toPaymentRow(row: RawRow): PaymentRow {
  return {
    id: row.id,
    projectId: row.project_id,
    values: readValues<PaymentFieldKey>(row, PAYMENT_FIELDS),
  }
}

export { PURCHASE_COLUMNS }

/**
 * La sección «Compras y pagos» de **un** proyecto: sus compras, sus pagos y su
 * margen por moneda.
 *
 * **Sin `parts.cost.read` devuelve `null` y no lee nada** (la página no dibuja la
 * sección). Aun así nada depende de eso: las dos tablas leen por RLS con esa clave
 * y `part_projects_margin` levanta `42501` sin ella, así que sin la clave la base
 * no devolvería un costo de ninguna forma.
 *
 * Todas las lecturas van **en paralelo** (y la página la pide en paralelo con el
 * detalle del proyecto): la sección no puede alargar la carga de la hoja. Un fallo de la RPC **no** se disfraza de
 * «no hay movimientos»: sube al `error.tsx` de la sección.
 *
 * El margen sale de la base (`part_projects_margin`), no se recalcula acá: es la
 * misma cuenta que fija el test de RLS y no puede haber dos.
 */
export async function getProjectCosts(
  projectId: string,
): Promise<ProjectCosts | null> {
  if (!UUID_RE.test(projectId) || !(await canReadPartCosts())) {
    return null
  }
  const supabase = await createClient()

  const [purchases, payments, margin, exchangeRate, supplierList] =
    await Promise.all([
      supabase
        .from('part_purchases')
        .select(PURCHASE_COLUMNS)
        .eq('project_id', projectId)
        .order('purchased_on')
        .order('created_at')
        .order('id')
        .limit(API_MAX_ROWS)
        .returns<RawRow[]>(),
      supabase
        .from('part_project_payments')
        .select(PAYMENT_COLUMNS)
        .eq('project_id', projectId)
        .order('paid_on')
        .order('created_at')
        .order('id')
        .limit(API_MAX_ROWS)
        .returns<RawRow[]>(),
      supabase.rpc('part_projects_margin', { p_project_ids: [projectId] }),
      getPartsExchangeRate(),
      readSupplierList(supabase),
    ])

  if (purchases.error) {
    throw new Error(
      `No se pudieron leer las compras: ${purchases.error.message}`,
    )
  }
  if (payments.error) {
    throw new Error(`No se pudieron leer los pagos: ${payments.error.message}`)
  }
  if (margin.error) {
    throw new Error(`No se pudo calcular el margen: ${margin.error.message}`)
  }

  const purchaseRows = (purchases.data ?? []).map(toPurchaseRow)
  const usedSuppliers = purchaseRows
    .map((p) => p.values.supplier)
    .filter((v): v is string => typeof v === 'string')

  const marginRows: MarginRow[] = (margin.data ?? [])
    .filter((r) => isPartCurrency(r.currency))
    .map((r) => ({
      currency: r.currency as MarginRow['currency'],
      sales: Number(r.sales),
      purchases: Number(r.purchases),
      payments: Number(r.payments),
      margin: Number(r.margin),
    }))

  return {
    purchases: purchaseRows,
    payments: (payments.data ?? []).map(toPaymentRow),
    margin: sortMarginRows(marginRows),
    supplierOptions: await withUsedSuppliers(
      supabase,
      supplierList,
      usedSuppliers,
    ),
    exchangeRate,
    truncated:
      (purchases.data?.length ?? 0) >= API_MAX_ROWS ||
      (payments.data?.length ?? 0) >= API_MAX_ROWS,
  }
}
