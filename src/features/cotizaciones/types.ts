import type { ExchangeMode } from '@/features/configuracion/lib/quote-settings'
import type {
  CatalogVehicle,
  CatalogVehicleImage,
  Quote,
  SaleStatus,
  Vehicle,
} from '@/types/database'

/** Ítem del catálogo China con su imagen de portada (menor sort_order). */
export type CatalogVehicleCard = CatalogVehicle & {
  images: Pick<CatalogVehicleImage, 'url'>[]
}

/** Orden de la lista de vehículos del cotizador (columna derecha, tab Vehículos). */
export type QuoteVehicleOrder = 'cierre' | 'cotizacion'

/**
 * Fila de la vista `quote_picker_vehicles` con solo los campos que necesita la
 * card del selector. `id/name/lot/sale_status` son NOT NULL en la tabla base
 * (la vista los tipa nullable) — el fetcher los entrega ya no-nulos.
 */
export interface QuotePickerVehicle {
  id: string
  name: string
  lot: string
  image_url: string | null
  buy_now_price: number | null
  estimated_retail_value: number | null
  current_state_id: string | null
  auction_end_at: string | null
  auction_end_utc: string | null
  yard_time_zone: string | null
  sale_status: SaleStatus
  auction_sort_at: string | null
  last_quoted_at: string | null
}

// La unión y el mapa de modos por origen viven en `configuracion` (la feature
// dueña de los ajustes del cotizador); acá se reexporta porque es de donde lo
// importan ~20 archivos de esta feature.
export type { ExchangeMode }

/** Lead elegido en un combobox de cotizaciones (china/usa/client-assign). */
export type SelectedLead = { id: string; name: string } | null

/** Columnas de `vehicles` embebidas al traer una cotización con su vehículo. */
type QuoteLinkedVehicle = Pick<
  Vehicle,
  | 'id'
  | 'name'
  | 'lot'
  | 'year'
  | 'image_url'
  | 'image_url_2'
  | 'image_url_3'
  | 'image_url_4'
  | 'image_url_5'
  | 'source_url'
  | 'auction_date'
  | 'auction_end_at'
  | 'yard_time_zone'
  | 'color'
  | 'mileage'
  | 'transmission'
  | 'engine_type'
  | 'cylinders'
  | 'drivetrain'
  | 'fuel_type'
  | 'primary_damage'
  | 'secondary_damage'
  | 'has_key'
  | 'run_and_drive'
  | 'title_code'
  | 'auction_note'
>

/**
 * Forma de una cotización con sus relaciones (vehículo, lead, creador) tal como
 * la consultan las páginas de listado/detalle. Es el tipo transversal de la
 * feature: lo consumen list/, el accordion y `share/`.
 */
export type QuoteWithLinks = Omit<
  Pick<
    Quote,
    | 'id'
    | 'created_at'
    | 'created_by'
    | 'auction'
    | 'fob_or_msrp'
    | 'crane'
    | 'transport'
    | 'commission'
    | 'documentation'
    | 'discount_usd'
    | 'hybrid_export_cost'
    | 'special_usa_account_enabled'
    | 'special_usa_account'
    | 'blue_dollar'
    | 'official_dollar'
    | 'fees_percent'
    | 'transfer_percent'
    | 'computed_fees'
    | 'computed_transfer_usa'
    | 'computed_cif'
    | 'computed_tax_ga'
    | 'computed_tax_iva'
    | 'computed_tax_ice'
    | 'computed_tax_total'
    | 'computed_policy'
    | 'computed_total_usd'
    | 'computed_total_bob'
    | 'computed_total_usd_blue'
    | 'computed_total_unified'
    | 'unified_dollar'
    | 'participation_guarantee'
    | 'show_participation_guarantee'
    | 'favorites_count'
    | 'reports_count'
    | 'constants_snapshot'
    | 'import_source'
    | 'china_snapshot'
    | 'catalog_vehicle_id'
    | 'office_vehicle_id'
    | 'dealer_container'
    | 'dealer_pair_id'
    | 'dealer_destination'
    | 'dealer_vehicle_id'
    | 'status'
    | 'kind'
    | 'reference_url'
    | 'title'
    | 'invoice_number'
    | 'invoice_url'
    | 'invoice_amount_usd'
    | 'invoice_date'
    | 'exchange_mode'
    | 'show_bob'
    | 'card_template_version_id'
  >,
  'exchange_mode'
> & {
  exchange_mode: ExchangeMode | null
  vehicle: QuoteLinkedVehicle | null
  lead: { id: string; full_name: string } | null
  creator: { handle: string | null; full_name: string } | null
}

/** Una foto embebida de un vehículo del catálogo (China u Oficina). */
export interface CoverPhotoRow {
  url: string
  sort_order: number
}

/**
 * Superset de `QuoteWithLinks` con los campos que solo necesita el detalle
 * (drawer): garantía en %, moderación y VIN. Es lo que devuelve `getQuotesList`
 * — el drawer abre sin ningún fetch adicional.
 */
export type QuoteDetail = QuoteWithLinks & {
  participation_guarantee_percent: number
  /**
   * De qué versión de la fórmula salieron los defaults. `null` = anterior al
   * versionado (sin backfill). Lo consume el
   * editor para recalcular con ESA versión y no con la vigente.
   */
  formula_version_id: string | null
  reported_by: string | null
  reported_at: string | null
  report_reason: string | null
  reporter: { full_name: string | null } | null
  /** Vehículo del catálogo Oficina, cuando la venta sale de la oficina. */
  office: {
    id: string
    title: string
    brand: string
    model: string | null
    year: number | null
    price_usd: number | null
    status: string
    /** Sólo la portada en el listado (`onlyCoverPhoto`); sin ordenar en otros. */
    images?: CoverPhotoRow[]
  } | null
  /**
   * Modelo del catálogo China enlazado, con su(s) foto(s) de portada. `null` =
   * sin vínculo, o vínculo a un modelo en la papelera (la RLS lo esconde y la FK
   * `catalog_vehicle_id` sigue puesta). Opcional: lo traen `QUOTE_DETAIL_SELECT`
   * y sus derivados, no las superficies que arman un `QuoteDetail` a mano.
   */
  catalogCover?: {
    description: string
    year: number | null
    images: CoverPhotoRow[]
  } | null
  /**
   * La ficha del catálogo dealer enlazada (`dealer_vehicle_id`), con su(s) foto(s) de portada. Sólo título, año y
   * fotos (lista blanca de `DEALER_COVER_EMBED`). `null` = sin vínculo. Opcional por lo mismo que `catalogCover`.
   */
  dealerCover?: {
    title: string
    year: number | null
    images: CoverPhotoRow[]
  } | null
  vehicle:
    | (QuoteWithLinks['vehicle'] & {
        vin?: string | null
      })
    | null
}

/** Resultado estándar de las server actions de moderación de una cotización. */
export type ActionResult = Promise<{ ok?: boolean; error?: string }>
