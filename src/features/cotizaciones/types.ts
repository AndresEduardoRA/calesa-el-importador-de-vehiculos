import type { CatalogVehicle, CatalogVehicleImage } from '@/types/database'

/** Ítem del catálogo China con su imagen de portada (menor sort_order). */
export type CatalogVehicleCard = CatalogVehicle & {
  images: Pick<CatalogVehicleImage, 'url'>[]
}

/**
 * Forma de una cotización con sus relaciones (vehículo, lead, creador) tal como
 * la consultan las páginas de listado/detalle. Es el tipo transversal de la
 * feature: lo consumen list/, el accordion y `share/`.
 */
export type QuoteWithLinks = {
  id: string
  created_at: string
  created_by: string
  auction: number
  fob_or_msrp: number
  crane: number
  transport: number
  commission: number
  documentation: number
  hybrid_export_cost: number
  special_usa_account_enabled: boolean | null
  special_usa_account: number | null
  blue_dollar: number
  official_dollar: number
  fees_percent: number
  transfer_percent: number
  computed_fees: number | null
  computed_transfer_usa: number | null
  computed_cif: number | null
  computed_tax_ga: number | null
  computed_tax_iva: number | null
  computed_tax_ice: number | null
  computed_tax_total: number | null
  computed_policy: number | null
  computed_total_usd: number | null
  computed_total_bob: number | null
  computed_total_usd_blue: number | null
  computed_total_unified?: number | null | undefined
  unified_dollar?: number | undefined
  participation_guarantee: number | null
  show_participation_guarantee?: boolean | null | undefined
  exchange_mode: 'official' | 'blue' | 'both' | null
  show_bob: boolean
  favorites_count?: number | undefined
  reports_count: number | null
  constants_snapshot: Record<string, unknown> | null
  import_source: string
  china_snapshot: Record<string, unknown> | null
  catalog_vehicle_id: string | null
  status: string
  kind: string
  reference_url: string | null
  title: string | null
  invoice_number: string | null
  invoice_url: string | null
  invoice_amount_usd: number | null
  invoice_date: string | null
  vehicle: {
    id: string
    name: string
    lot: string
    year: number | null
    image_url: string | null
    image_url_2?: string | null | undefined
    image_url_3?: string | null | undefined
    image_url_4?: string | null | undefined
    image_url_5?: string | null | undefined
    source_url: string | null
    price?: number | null | undefined
    auction_date: string | null
    auction_end_at?: string | null | undefined
    yard_time_zone?: string | null | undefined
    // Technical details (optional — only present when query fetches them)
    color?: string | null | undefined
    mileage?: number | null | undefined
    transmission?: string | null | undefined
    engine_type?: string | null | undefined
    cylinders?: string | null | undefined
    drivetrain?: string | null | undefined
    fuel_type?: string | null | undefined
    primary_damage?: string | null | undefined
    secondary_damage?: string | null | undefined
    has_key?: boolean | null | undefined
    run_and_drive?: boolean | null | undefined
    title_code?: string | null | undefined
  } | null
  lead: { id: string; full_name: string } | null
  creator: { handle: string | null; full_name: string } | null
}

/** Redes sociales soportadas por el compartir (glifos en `constants.BRAND`). */
export type Network = 'whatsapp' | 'wa_status' | 'facebook' | 'tiktok'

/** Resultado estándar de las server actions de moderación del accordion. */
export type ActionResult = Promise<{ ok?: boolean; error?: string }>

/** Modo de copia usado por el compartir. */
export type CopyMode = 'img' | 'txt' | 'both' | null
