/**
 * Los SELECT de PostgREST sobre `public.quotes`, en un solo lugar.
 *
 * Hay DOS formas de cotización, y espejan la distinción que `types.ts` ya
 * modela: `QuoteWithLinks` (la forma corriente) y `QuoteDetail`, su superset con
 * lo que sólo necesita el drawer — garantía en %, moderación y VIN.
 *
 * Por eso NO hay una sola constante para todo. Las superficies de `vehiculos`
 * omiten el embed `vehicle:vehicles(...)` a propósito: ya están en el contexto
 * de un vehículo, y traer sus 25 columnas por cada cotización de cada fila del
 * inventario sería repetir el mismo objeto N veces para nada.
 *
 * Nota: se lee `leads_safe` (misma RLS que `leads`) para el embed del lead.
 */

/** Columnas comunes a las dos formas. Sin embeds de vehículo, sin moderación. */
const QUOTE_BASE_COLUMNS = [
  'id, created_at, created_by',
  'auction, fob_or_msrp, crane, transport, commission, documentation',
  'discount_usd',
  'blue_dollar, official_dollar, customs_dollar, unified_dollar, fees_percent, transfer_percent',
  'computed_fees, computed_transfer_usa, computed_cif',
  'computed_tax_ga, computed_tax_iva, computed_tax_ice, computed_tax_total',
  'computed_policy, computed_total_usd, computed_total_bob, computed_total_usd_blue, computed_total_unified',
  'participation_guarantee, show_participation_guarantee',
  'favorites_count, reports_count',
  'hybrid_export_cost, special_usa_account_enabled, special_usa_account, constants_snapshot',
  'import_source, china_snapshot, catalog_vehicle_id, office_vehicle_id',
  'status, kind, reference_url, title',
  'invoice_number, invoice_url, invoice_amount_usd, invoice_date',
  'exchange_mode, show_bob',
  'card_template_version_id',
  'lead:leads_safe(id, full_name)',
  'creator:profiles!quotes_created_by_fkey(handle, full_name)',
]

/** Vehículo de subasta enlazado. Incluye `vin`, que sólo usa el detalle. */
const VEHICLE_EMBED =
  'vehicle:vehicles(id, name, lot, year, vin, image_url, image_url_2, image_url_3, image_url_4, image_url_5, source_url, auction_date, auction_end_at, yard_time_zone, color, mileage, transmission, engine_type, cylinders, drivetrain, fuel_type, primary_damage, secondary_damage, has_key, run_and_drive, title_code, auction_note)'

/**
 * Forma corriente (`QuoteWithLinks`): sin moderación y **sin** el embed del
 * vehículo, porque quien la usa ya lo tiene por contexto.
 */
export const QUOTE_LINKS_SELECT = QUOTE_BASE_COLUMNS.join(', ')

/**
 * Forma completa (`QuoteDetail`) que consume el `QuoteQuickDrawer`. La comparten
 * el listado de cotizaciones, el historial de un lead y el aviso de «última
 * cotización entregada»: las tres abren el mismo drawer, así que necesitan
 * exactamente las mismas columnas.
 */
export const QUOTE_DETAIL_SELECT = [
  ...QUOTE_BASE_COLUMNS,
  'participation_guarantee_percent',
  // Sólo lo usa el editor (`/cotizaciones/[id]/editar`), para recalcular con LA
  // versión de la cotización y no con la vigente. Va acá y no en
  // QUOTE_BASE_COLUMNS porque las superficies de `vehiculos` no lo necesitan.
  'formula_version_id',
  'reported_by, reported_at, report_reason',
  VEHICLE_EMBED,
  'office:office_vehicles(id, title, brand, model, year, price_usd, status)',
  'reporter:profiles!quotes_reported_by_fkey(full_name)',
].join(', ')

/**
 * El detalle más el vehículo del catálogo China con sus fotos, para
 * `/compartir/[id]`: `import_source` decide de dónde salen las imágenes.
 */
export const QUOTE_SHARE_SELECT = [
  QUOTE_DETAIL_SELECT,
  'catalog:catalog_vehicles(*, images:catalog_vehicle_images(url, sort_order))',
  // Segundo embed sobre la MISMA FK que `office:`, con otro alias, para traer
  // las fotos del vehículo de oficina solo acá. No se suman al embed `office:`
  // de `QUOTE_DETAIL_SELECT` porque ese lo usa el listado, y cargaría las fotos
  // de cada fila para nada. Verificado contra PostgREST: el alias alcanza, no
  // hace falta desambiguar la FK con `!fk`.
  'officeImages:office_vehicles(images:office_vehicle_images(url, sort_order))',
].join(', ')
