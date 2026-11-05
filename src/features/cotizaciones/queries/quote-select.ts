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
  'blue_dollar, official_dollar, unified_dollar, fees_percent, transfer_percent',
  'computed_fees, computed_transfer_usa, computed_cif',
  'computed_tax_ga, computed_tax_iva, computed_tax_ice, computed_tax_total',
  'computed_policy, computed_total_usd, computed_total_bob, computed_total_usd_blue, computed_total_unified',
  'participation_guarantee, show_participation_guarantee',
  'favorites_count, reports_count',
  'hybrid_export_cost, special_usa_account_enabled, special_usa_account, constants_snapshot',
  'import_source, china_snapshot, catalog_vehicle_id, office_vehicle_id',
  // La pareja 20/40 de una Compra dealer USA: el contenedor, el id que une las dos filas (NULL = suelta) y el destino
  // de transporte elegido (foto del nombre, docs/dealer-pareja.md §4; el desglose lo rotula).
  'dealer_container, dealer_pair_id, dealer_destination, dealer_vehicle_id',
  'status, kind, reference_url, title',
  'invoice_number, invoice_url, invoice_amount_usd, invoice_date',
  'exchange_mode, show_bob',
  'card_template_version_id',
  'lead:leads_safe(id, full_name)',
  'creator:profiles!quotes_created_by_fkey(handle, full_name)',
]

/**
 * Lo que el editor de una PAREJA dealer necesita de sus dos filas (`/cotizaciones/[id]/editar`): lo que cambia con el
 * contenedor (transporte, export híbrido), el destino y `updated_at`, el token de versión del RPC
 * `update_dealer_quote_pair` (docs/dealer-pareja.md §3.3). Lo compartido ya viene en `QUOTE_DETAIL_SELECT` de la fila
 * que se abrió; `updated_at` va acá y no ahí para no ensanchar el drawer ni el listado.
 */
export const DEALER_PAIR_EDIT_SELECT =
  'id, dealer_container, transport, hybrid_export_cost, dealer_destination, updated_at'

/** Vehículo de subasta enlazado. Incluye `vin`, que sólo usa el detalle. */
const VEHICLE_EMBED =
  'vehicle:vehicles(id, name, lot, year, vin, image_url, image_url_2, image_url_3, image_url_4, image_url_5, source_url, auction_date, auction_end_at, yard_time_zone, color, mileage, transmission, engine_type, cylinders, drivetrain, fuel_type, primary_damage, secondary_damage, has_key, run_and_drive, title_code, auction_note)'

/** Modelo China enlazado con sus fotos (se acotan a la portada con `onlyCoverPhoto`). */
const CATALOG_COVER_EMBED =
  'catalogCover:catalog_vehicles(description, year, images:catalog_vehicle_images(url, sort_order))'

/**
 * La ficha del catálogo dealer enlazada, con sus fotos (se acotan a la portada con `onlyCoverPhoto`). **Lista blanca
 * de tres columnas**: título, año y fotos. Ni el dealer, ni la ubicación, ni el enlace, ni el VIN, ni la nota, ni el
 * precio sugerido viajan en el listado (docs/catalogo-dealer.md §5).
 */
const DEALER_COVER_EMBED =
  'dealerCover:dealer_vehicles(title, year, images:dealer_vehicle_images(url, sort_order))'

/**
 * `QUOTE_LINKS_SELECT` más lo mínimo para la portada de un vehículo China, Oficina o
 * de una ficha dealer (nombre, año y fotos), sin el resto del detalle: es lo que lee la
 * pestaña Cotizaciones de sus fichas. Va con `onlyCoverPhoto`.
 */
export const QUOTE_LINKS_COVER_SELECT = [
  QUOTE_BASE_COLUMNS.join(', '),
  CATALOG_COVER_EMBED,
  'office:office_vehicles(id, title, year, images:office_vehicle_images(url, sort_order))',
  DEALER_COVER_EMBED,
].join(', ')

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
  // Las fotos de ambos embeds sólo sirven para la PORTADA de la card y del drawer:
  // `onlyCoverPhoto` las acota a una por fila en el listado.
  CATALOG_COVER_EMBED,
  'office:office_vehicles(id, title, brand, model, year, price_usd, status, images:office_vehicle_images(url, sort_order))',
  DEALER_COVER_EMBED,
  'reporter:profiles!quotes_reported_by_fkey(full_name)',
].join(', ')

/**
 * Las rutas de embed que llevan fotos en `QUOTE_DETAIL_SELECT`. Sin `'dealerCover.images'` cada cotización dealer
 * arrastraría todas las fotos de su ficha (hasta 12) en cada fila del listado.
 */
const COVER_EMBEDS = [
  'catalogCover.images',
  'office.images',
  'dealerCover.images',
] as const

/** Lo mínimo de un builder de PostgREST que necesita `onlyCoverPhoto`. */
interface CoverLimitable<T> {
  order: (column: string, options: { referencedTable: string }) => T
  limit: (count: number, options: { referencedTable: string }) => T
}

/**
 * Acota las fotos embebidas de `QUOTE_DETAIL_SELECT` a la de portada (menor
 * `sort_order`) POR FILA del resultado. Aplicarla a toda query de varias filas
 * que use ese SELECT: sin ella cada cotización China/Oficina arrastra todas las
 * fotos de su vehículo.
 *
 * Verificado contra PostgREST: `order` y `limit` sobre un embed anidado
 * (`catalogCover.images`) se aplican por fila padre, no una vez al total. El
 * desempate por `created_at` fija la portada cuando dos fotos comparten
 * `sort_order`. `coverPhotoUrl` igual elige el mínimo en JS, así que una query
 * que no la aplique sólo trae más bytes, nunca otra foto.
 */
export function onlyCoverPhoto<T extends CoverLimitable<T>>(query: T): T {
  let q = query
  for (const referencedTable of COVER_EMBEDS) {
    q = q
      .order('sort_order', { referencedTable })
      .order('created_at', { referencedTable })
      .limit(1, { referencedTable })
  }
  return q
}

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
  // Las fotos de la ficha dealer, con el mismo criterio: otro alias sobre la FK `dealer_vehicle_id`, para que
  // `/compartir/[id]` no dependa de que ninguna query la acote a la portada (`dealerCover` va con `onlyCoverPhoto`
  // en el listado). Sólo `url` y `sort_order`: lo demás de la ficha no sale en una imagen que se manda a un cliente.
  'dealerImages:dealer_vehicles(images:dealer_vehicle_images(url, sort_order))',
].join(', ')
