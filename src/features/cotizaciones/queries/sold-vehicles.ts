import 'server-only'

import { createClient } from '@/lib/supabase/server'

/** La cotización final que cerró la venta de un vehículo. */
export interface SoldVehicleInfo {
  quoteId: string
  soldAt: string
}

/**
 * Para un conjunto de vehículos, cuál de sus cotizaciones cerró la venta.
 *
 * «Vendido» = existe una cotización `kind='final'` y `status='active'` que
 * apunta a ese vehículo — la misma definición que usa
 * `getDeliveredQuoteForVehicle` para el aviso del cotizador.
 *
 * POR QUÉ `vehicles` Y `office_vehicles`, PERO NO `catalog_vehicles`
 *
 * El aviso sólo tiene sentido sobre una UNIDAD FÍSICA: un lote de Copart o un
 * auto que está en la oficina se venden una vez, así que las demás preventas
 * sobre él quedaron sin objeto. Una fila de `catalog_vehicles` es un MODELO del
 * catálogo China, del que se pueden vender muchos: avisar «ya se vendió» ahí
 * sería sencillamente falso.
 *
 * Una sola consulta con `.in()` para toda la página, no una por card.
 */
export async function getSoldVehicleInfo({
  vehicleIds,
  officeVehicleIds,
}: {
  vehicleIds: string[]
  officeVehicleIds: string[]
}): Promise<{
  byVehicle: Map<string, SoldVehicleInfo>
  byOfficeVehicle: Map<string, SoldVehicleInfo>
}> {
  const byVehicle = new Map<string, SoldVehicleInfo>()
  const byOfficeVehicle = new Map<string, SoldVehicleInfo>()

  if (vehicleIds.length === 0 && officeVehicleIds.length === 0) {
    return { byVehicle, byOfficeVehicle }
  }

  const supabase = await createClient()

  // `or()` con dos `in()` para resolverlo en un solo viaje. El filtro se arma
  // con ids que ya vienen de la BD, así que no hay término libre que sanear.
  const clauses: string[] = []
  if (vehicleIds.length > 0) {
    clauses.push(`vehicle_id.in.(${vehicleIds.join(',')})`)
  }
  if (officeVehicleIds.length > 0) {
    clauses.push(`office_vehicle_id.in.(${officeVehicleIds.join(',')})`)
  }

  const { data } = await supabase
    .from('quotes')
    .select('id, vehicle_id, office_vehicle_id, created_at')
    .eq('kind', 'final')
    .eq('status', 'active')
    .or(clauses.join(','))
    .order('created_at', { ascending: false })

  // Orden descendente + primera escritura gana = la venta más reciente.
  for (const row of data ?? []) {
    const info: SoldVehicleInfo = { quoteId: row.id, soldAt: row.created_at }
    if (row.vehicle_id && !byVehicle.has(row.vehicle_id)) {
      byVehicle.set(row.vehicle_id, info)
    }
    if (row.office_vehicle_id && !byOfficeVehicle.has(row.office_vehicle_id)) {
      byOfficeVehicle.set(row.office_vehicle_id, info)
    }
  }

  return { byVehicle, byOfficeVehicle }
}

/** Una cotización, reducida a lo que el gate de borrado de Oficina necesita. */
export interface OfficeVehicleQuoteFlag {
  kind: string
  status: string
}

/**
 * Para un conjunto de vehículos de Oficina, todas sus cotizaciones (`kind` +
 * `status`, sin filtrar por ninguno de los dos). Es la misma tabla que
 * `getSoldVehicleInfo` pero una pregunta distinta a propósito: acá no importa
 * si la cotización está `active` — la llama `officeVehicleDeleteGate`
 * (`features/catalogo/lib/office-delete-gate.ts`), que bloquea el borrado con
 * cualquier `kind='final'` sin importar su `status`, porque
 * `quotes.office_vehicle_id` sigue siendo `NOT NULL` en esa fila aunque la
 * final esté invalidada (`ON DELETE SET NULL` + el CHECK
 * `quotes_final_requires_vehicle`).
 *
 * Una sola consulta con `.in()`, acotada a los ids que pida el llamador (una
 * página del listado, o un solo id de una ficha).
 */
export async function getOfficeVehicleQuoteFlags(
  officeVehicleIds: string[],
): Promise<Map<string, OfficeVehicleQuoteFlag[]>> {
  const byOfficeVehicle = new Map<string, OfficeVehicleQuoteFlag[]>()
  if (officeVehicleIds.length === 0) {
    return byOfficeVehicle
  }

  const supabase = await createClient()
  const { data } = await supabase
    .from('quotes')
    .select('office_vehicle_id, kind, status')
    .in('office_vehicle_id', officeVehicleIds)

  for (const row of data ?? []) {
    if (!row.office_vehicle_id) {
      continue
    }
    const list = byOfficeVehicle.get(row.office_vehicle_id) ?? []
    list.push({ kind: row.kind, status: row.status })
    byOfficeVehicle.set(row.office_vehicle_id, list)
  }

  return byOfficeVehicle
}

/** Una cotización, reducida a lo que el gate de borrado del catálogo China necesita. */
export interface CatalogVehicleQuoteFlag {
  kind: string
  office_vehicle_id: string | null
}

/**
 * Para un conjunto de vehículos de catálogo China (`catalog_vehicles`), todas
 * sus cotizaciones (`kind` + `office_vehicle_id`, sin filtrar por `status`).
 * Hermana de `getOfficeVehicleQuoteFlags`: la consume
 * `chinaCatalogVehicleDeleteGate`
 * (`features/cotizaciones/lib/china-catalog-delete-gate.ts`), que —a
 * diferencia del gate de Oficina— sí necesita `office_vehicle_id` además de
 * `kind`, porque para `import_source='china'` el CHECK
 * `quotes_final_requires_vehicle` se satisface con `catalog_vehicle_id` NOT
 * NULL **o** `office_vehicle_id` NOT NULL.
 *
 * Una sola consulta con `.in()`, acotada a los ids que pida el llamador (la
 * ficha completa pide uno). El drawer de China pide la lista del browser, así
 * que usa la variante `.client.ts` hermana de esta función en vez de esta
 * (`server-only`) — `china/queries/catalog-vehicle-quote-flags.client.ts`.
 */
export async function getCatalogVehicleQuoteFlags(
  catalogVehicleIds: string[],
): Promise<Map<string, CatalogVehicleQuoteFlag[]>> {
  const byCatalogVehicle = new Map<string, CatalogVehicleQuoteFlag[]>()
  if (catalogVehicleIds.length === 0) {
    return byCatalogVehicle
  }

  const supabase = await createClient()
  const { data } = await supabase
    .from('quotes')
    .select('catalog_vehicle_id, kind, office_vehicle_id')
    .in('catalog_vehicle_id', catalogVehicleIds)

  for (const row of data ?? []) {
    if (!row.catalog_vehicle_id) {
      continue
    }
    const list = byCatalogVehicle.get(row.catalog_vehicle_id) ?? []
    list.push({ kind: row.kind, office_vehicle_id: row.office_vehicle_id })
    byCatalogVehicle.set(row.catalog_vehicle_id, list)
  }

  return byCatalogVehicle
}
