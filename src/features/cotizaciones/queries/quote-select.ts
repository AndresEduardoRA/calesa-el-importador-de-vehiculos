/**
 * SELECT de PostgREST que produce un `QuoteDetail` completo.
 *
 * Incluye los campos que solo consume el drawer (garantía en %, moderación,
 * VIN) para que abrir el detalle no necesite una segunda query. Lo comparten
 * el listado de cotizaciones y el historial de un lead: ambas superficies
 * abren el mismo `QuoteQuickDrawer`, así que necesitan exactamente las mismas
 * columnas.
 *
 * Nota: se lee `leads_safe` (misma RLS que `leads`) para el embed del lead.
 */
export const QUOTE_DETAIL_SELECT = [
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
  'lead:leads_safe(id, full_name)',
  'creator:profiles!quotes_created_by_fkey(handle, full_name)',
  'reporter:profiles!quotes_reported_by_fkey(full_name)',
].join(', ')
