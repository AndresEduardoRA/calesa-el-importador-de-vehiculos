import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { QuoteDetail } from '@/features/cotizaciones/types'
import type { CatalogVehicle, CatalogVehicleImage } from '@/types/database'

/** Vehículo del catálogo China con sus fotos sin ordenar (se ordenan en JS). */
export type QuoteForShareCatalog = CatalogVehicle & {
  images: Pick<CatalogVehicleImage, 'url' | 'sort_order'>[]
}

/**
 * Una cotización con todo lo que necesita el editor de compartir (`/compartir/[id]`).
 *
 * Es el `SELECT` de `QuoteDetail` (para que `buildAccordionExportData` funcione
 * sin tocarlo) más el vehículo del catálogo China: `import_source` decide de
 * dónde salen las fotos — `vehicle.image_url…image_url_5` en USA,
 * `catalog.images[]` en China.
 */
export type QuoteForShare = QuoteDetail & {
  catalog: QuoteForShareCatalog | null
}

const SELECT = [
  'id, created_at, created_by',
  'auction, fob_or_msrp, crane, transport, commission, documentation',
  'blue_dollar, official_dollar, unified_dollar, fees_percent, transfer_percent',
  'computed_fees, computed_transfer_usa, computed_cif',
  'computed_tax_ga, computed_tax_iva, computed_tax_ice, computed_tax_total',
  'computed_policy, computed_total_usd, computed_total_bob, computed_total_usd_blue, computed_total_unified',
  'participation_guarantee, participation_guarantee_percent, show_participation_guarantee',
  'favorites_count, reports_count, reported_by, reported_at, report_reason',
  'hybrid_export_cost, special_usa_account_enabled, special_usa_account, constants_snapshot',
  'import_source, china_snapshot, catalog_vehicle_id',
  'status, kind, reference_url, title',
  'invoice_number, invoice_url, invoice_amount_usd, invoice_date',
  'exchange_mode, show_bob',
  'vehicle:vehicles(id, name, lot, year, vin, image_url, image_url_2, image_url_3, image_url_4, image_url_5, source_url, auction_date, auction_end_at, yard_time_zone, color, mileage, transmission, engine_type, cylinders, drivetrain, fuel_type, primary_damage, secondary_damage, has_key, run_and_drive, title_code)',
  'catalog:catalog_vehicles(*, images:catalog_vehicle_images(url, sort_order))',
  'lead:leads_safe(id, full_name)',
  'creator:profiles!quotes_created_by_fkey(handle, full_name)',
  'reporter:profiles!quotes_reported_by_fkey(full_name)',
].join(', ')

/**
 * Trae una cotización por id para el editor de compartir. Devuelve `null` si no
 * existe o si la RLS no la deja ver — la página responde con `notFound()`.
 */
export async function getQuoteForShare(
  id: string,
): Promise<QuoteForShare | null> {
  const supabase = await createClient()
  // Las fotos del catálogo se ordenan por `sort_order` en `buildEditorQuote`, no
  // aquí: PostgREST no ordena de forma fiable un embed anidado a dos niveles.
  const { data } = await supabase
    .from('quotes')
    .select(SELECT)
    .eq('id', id)
    .maybeSingle()

  return (data as unknown as QuoteForShare | null) ?? null
}
