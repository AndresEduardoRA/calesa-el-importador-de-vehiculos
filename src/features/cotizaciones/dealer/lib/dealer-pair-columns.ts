import type { Tables } from '@/types/database'

/**
 * Qué columnas de `quotes` comparten las dos filas de la pareja 20/40 pies de una
 * Compra dealer USA y cuáles lleva cada contenedor (docs/dealer-pareja.md §1.1,
 * §3.1 y §3.3). Son el espejo en TypeScript de dos listas que viven en SQL, y
 * `test/sql-parity/dealer-pair.sql-parity.test.ts` impide que se separen:
 *
 * - `quotes_check_dealer_pair()` compara `DEALER_PAIR_SHARED_COLUMNS` al
 *   commit (`v_shared`);
 * - `update_dealer_quote_pair()` escribe `DEALER_PAIR_WRITTEN_SHARED_COLUMNS`
 *   igual en las dos filas, y `DEALER_PAIR_PER_CONTAINER_COLUMNS` por contenedor.
 *
 * Cada nombre tiene que ser una columna real de `quotes` (`satisfies`): un
 * renombre en la base rompe el typecheck acá antes que la RPC en producción.
 */
type QuoteColumn = keyof Tables<'quotes'>

/**
 * Lo que las dos filas de una pareja tienen que tener IGUAL. Es lo que compara
 * el trigger diferido: un PATCH directo que cambie una sola fila muere en el
 * commit (23514). Incluye las columnas constantes de una dealer
 * (`participation_guarantee`, `special_usa_account`, `invoice_*`…): hoy
 * `dealerQuoteRow` las escribe siempre iguales y comparar de más no cuesta nada.
 */
export const DEALER_PAIR_SHARED_COLUMNS = [
  'created_by',
  'created_at',
  'kind',
  'status',
  'lead_id',
  'title',
  'formula_version_id',
  'card_template_version_id',
  'exchange_mode',
  'show_bob',
  'auction',
  'fob_or_msrp',
  'fees_percent',
  'transfer_percent',
  'crane',
  'commission',
  'documentation',
  'blue_dollar',
  'official_dollar',
  'computed_fees',
  'computed_transfer_usa',
  'computed_cif',
  'computed_tax_ga',
  'computed_tax_iva',
  'computed_tax_ice',
  'computed_tax_total',
  'computed_policy',
  'constants_snapshot',
  'dealer_destination',
  'dealer_vehicle_id',
  'participation_guarantee',
  'participation_guarantee_percent',
  'show_participation_guarantee',
  'special_usa_account_enabled',
  'special_usa_account',
  'china_snapshot',
  'discount_usd',
  'invoice_number',
  'invoice_url',
  'invoice_amount_usd',
  'invoice_date',
  'deleted_at',
  'trash_batch_id',
] as const satisfies readonly QuoteColumn[]

/**
 * De las compartidas, las que una EDICIÓN nunca toca: identidad y ciclo de vida
 * (`status` cambia con `set_quote_status`, la papelera con sus RPC). El trigger
 * las compara; `update_dealer_quote_pair` no las escribe.
 */
export const DEALER_PAIR_LIFECYCLE_COLUMNS = [
  'created_by',
  'created_at',
  'kind',
  'status',
  'deleted_at',
  'trash_batch_id',
] as const satisfies readonly (typeof DEALER_PAIR_SHARED_COLUMNS)[number][]

/**
 * Lo que cambia con el contenedor: Transporte, Export híbrido y los totales que
 * salen de ellos. Lo único que `update_dealer_quote_pair` recibe por contenedor.
 */
export const DEALER_PAIR_PER_CONTAINER_COLUMNS = [
  'transport',
  'hybrid_export_cost',
  'computed_total_usd',
  'computed_total_bob',
  'computed_total_usd_blue',
] as const satisfies readonly QuoteColumn[]

/**
 * Las claves de `dealerQuoteRow` que no son ni compartidas ni por contenedor:
 * dicen QUÉ es la fila (origen, preventa, contenedor, sin vehículo). La RPC
 * nunca las escribe; el contenedor y el origen los fijan el alta y los CHECK.
 */
export const DEALER_PAIR_IDENTITY_COLUMNS = [
  'import_source',
  'kind',
  'dealer_container',
  'vehicle_id',
  'catalog_vehicle_id',
  'office_vehicle_id',
] as const satisfies readonly QuoteColumn[]

/** Lo que `update_dealer_quote_pair` escribe igual en las dos filas
 * (`p_shared`): las compartidas menos el ciclo de vida. */
export const DEALER_PAIR_WRITTEN_SHARED_COLUMNS =
  DEALER_PAIR_SHARED_COLUMNS.filter(
    (c) => !(DEALER_PAIR_LIFECYCLE_COLUMNS as readonly string[]).includes(c),
  )
