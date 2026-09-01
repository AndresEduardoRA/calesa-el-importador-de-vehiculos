/**
 * Tipos del scraping de Copart. Aislados del transporte (`fetch.ts`) y del
 * parsing (`parse.ts`) para que un cambio en el HTML/JSON de Copart toque un
 * solo módulo.
 */

export interface CopartScrapedData {
  lot?: string
  name?: string
  year?: number
  color?: string
  transmission?: 'automatic' | 'manual' | 'cvt' | 'other'
  mileage?: number
  location?: string
  images?: string[]
  // Subasta: `auction_end_at` es el INSTANTE UTC (calculado con yard_time_zone);
  // `auction_date` es la fecha de calendario del yard.
  auction_date?: string // YYYY-MM-DD (fecha de calendario del yard)
  auction_end_at?: string // ISO 8601, instante UTC (timestamptz)
  yard_time_zone?: string // IANA del yard (ianaTimeZone del payload)
  // Estados de Copart (dos ejes simultáneos)
  sale_status?: string // uno solo (enum sale_status)
  sale_flags?: string[] // varias a la vez
  // Campos de detalle del lote
  engine_type?: string
  drivetrain?: string
  fuel_type?: string
  title_code?: string
  run_and_drive?: boolean
  // Precios y daños
  buy_now_price?: number
  estimated_retail_value?: number
  primary_damage?: string
  secondary_damage?: string
  // Características del vehículo
  cylinders?: string
  has_key?: boolean
  vehicle_type?: string
  body_style?: string
}

export interface ScrapeResult {
  data?: CopartScrapedData
  error?: string
  /** true when vehicle info loaded but images failed to fetch */
  partial?: boolean
  imagesError?: boolean
  source?: 'copart'
}
