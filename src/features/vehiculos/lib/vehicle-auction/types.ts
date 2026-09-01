/**
 * Tipos del proveedor de datos de subasta (apibara.tech, Copart + IAAI).
 * Aislados del transporte (`fetch.ts`) y del mapeo (`parse.ts`) para que un
 * cambio en el contrato de apibara toque un solo módulo.
 */

/**
 * Vehicle normalizado que devuelve apibara.tech (`GET /vehicles/{slugVin}` y
 * `GET /vehicles/urltodetails`), tal como lo documenta su OpenAPI spec. Cada
 * objeto anidado admite claves extra sin tipar (`additionalProperties: true`
 * en el spec) — `parse.ts` es el único lugar que puede leerlas, siempre de
 * forma defensiva (nunca asumir que existen).
 */
export interface ApibaraVehicle {
  platform?: 'copart' | 'iaai'
  lot_number?: string
  vin?: string
  title?: string
  year?: number
  make?: string
  model?: string
  type?: string
  color?: string
  fuel_type?: string
  transmission?: string
  drive_type?: string
  /** Unidad no documentada en el spec — ver nota en parse.ts. */
  odometer?: number
  /** Un solo string (sin distinción primary/secondary damage). */
  damage?: string
  auction?: {
    state?: string
    auction_at?: string // ISO 8601 con offset
    lot_status?: string
    lot_sub_status?: string
    [extra: string]: unknown
  }
  pricing?: {
    current_bid_usd?: number
    buy_now_usd?: number | null
    sale_price_usd?: number | null
    [extra: string]: unknown
  }
  location?: {
    display?: string
    state?: string
    facility_id?: string
    [extra: string]: unknown
  }
  media?: {
    thumbs_count?: number
    has_360?: boolean
    photos?: string[]
    [extra: string]: unknown
  }
  [extra: string]: unknown
}

/**
 * Resultado crudo de pedirle un vehículo a apibara — un `kind` por cada
 * desenlace HTTP posible (el spec no documenta un shape de body de error,
 * así que el `kind` se decide solo por status code). Es el seam que separa
 * "el lote no existe" de "el proveedor falló", para que la política de
 * reintentos (próximo prompt) pueda decidir sobre qué kind reintentar sin
 * tener que re-derivar nada.
 */
export type ProviderFetchResult =
  | { kind: 'ok'; vehicle: ApibaraVehicle }
  | { kind: 'not_found' } // 404
  | { kind: 'unauthorized' } // 401
  | { kind: 'quota_exceeded' } // 429
  | { kind: 'bad_request' } // 400
  | { kind: 'provider_error' } // 5xx, red caída, JSON inválido

export interface CopartScrapedData {
  lot?: string
  name?: string
  vin?: string
  year?: number
  color?: string
  transmission?: 'automatic' | 'manual' | 'cvt' | 'other'
  mileage?: number
  location?: string
  images?: string[]
  // Subasta: `auction_end_at` es el INSTANTE UTC devuelto por apibara;
  // `auction_date` es la fecha de calendario derivada de ese mismo instante
  // (en UTC — apibara no da la zona IANA del yard, así que puede correrse un
  // día cerca de medianoche respecto a la fecha local del yard).
  auction_date?: string // YYYY-MM-DD
  auction_end_at?: string // ISO 8601, instante UTC (timestamptz)
  /** apibara no da zona IANA del yard — queda vacío a propósito. */
  yard_time_zone?: string
  // Estados de subasta (dos ejes simultáneos)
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
  /**
   * Clasificación accionable del error (para la política de reintentos del
   * próximo prompt). Nada río abajo debe parsear el string `error` para
   * decidir comportamiento — todo lo accionable vive acá.
   */
  errorKind?:
    | 'not_found'
    | 'unauthorized'
    | 'quota_exceeded'
    | 'bad_request'
    | 'provider_error'
    /** Título rechazado / año fuera de rango — local, nunca reintentable. */
    | 'validation'
  /** true when vehicle info loaded but images failed to fetch */
  partial?: boolean
  imagesError?: boolean
  source?: 'copart' | 'iaai'
}
