import type { ShareExchangeMode } from '@/features/share/types'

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
