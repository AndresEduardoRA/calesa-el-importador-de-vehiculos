import type { ShareExchangeMode } from '@/features/share/types'

/**
 * El vehículo enlazado de una cotización que NO es de subasta (catálogo China u
 * Oficina), ya aplanado a lo que necesita la capa de compartir: el dominio
 * (`cotizaciones`) lo arma por origen y `share/` no sabe de dónde salió.
 * Las fotos y las características se piden recién al abrir Compartir.
 */
export type ShareLinkedVehicle = {
  name: string
  /** Fotos en el orden del catálogo (la portada primero). */
  photos: string[]
  /** Características ya rotuladas y formateadas («Año» → «2024»). */
  facts: { label: string; value: string }[]
}

/**
 * El resumen en texto de una cotización que no tiene vehículo del que sacar
 * datos (Compra directa USA): lo arma el dominio con sus rubros y total, y
 * `buildVehicleText` lo pone en el lugar de la ficha. Va ya formateado: `share/`
 * no sabe qué es un contenedor ni una póliza.
 */
export type ShareSummary = {
  /** Encabezado, ej. «1 VEHÍCULO CONTENEDOR DE 20 TN». */
  heading: string
  /** Una línea por rubro y la del total, ej. «Grúa: $1,200». */
  lines: string[]
  /** Cierre opcional, ej. la nota del total. */
  footer?: string
}

/**
 * Forma mínima y neutral de una cotización que necesita la capa de compartir
 * (texto, imagen y social art). Es un subconjunto estructural: el dominio
 * (`cotizaciones`) pasa su `QuoteWithLinks`, que es asignable a este tipo.
 *
 * Vive en `share/` para que la capa de compartir no dependa de `cotizaciones`.
 */
export type ShareableQuote = {
  /** Necesario para enlazar al editor (`/compartir/[quoteId]`). */
  id: string
  title: string | null
  created_at: string
  reference_url: string | null
  exchange_mode: ShareExchangeMode | null
  computed_total_usd: number | null
  computed_total_usd_blue: number | null
  creator: { handle: string | null; full_name: string } | null
  /**
   * Vehículo de catálogo (China/Oficina). Sólo se usa cuando `vehicle` (el de
   * subasta) es `null`; `undefined`/`null` = no hay o aún no se cargó.
   */
  linkedVehicle?: ShareLinkedVehicle | null | undefined
  /**
   * Resumen en texto cuando no hay ningún vehículo (Compra directa USA). Sólo
   * se usa si `vehicle` y `linkedVehicle` faltan.
   */
  summary?: ShareSummary | null | undefined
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
    auction_date: string | null
    auction_end_at?: string | null | undefined
    yard_time_zone?: string | null | undefined
    color?: string | null | undefined
    mileage?: number | null | undefined
    transmission?: string | null | undefined
    engine_type?: string | null | undefined
    drivetrain?: string | null | undefined
    fuel_type?: string | null | undefined
    run_and_drive?: boolean | null | undefined
    title_code?: string | null | undefined
    auction_note?: string | null | undefined
  } | null
}
