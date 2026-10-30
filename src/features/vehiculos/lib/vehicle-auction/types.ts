/**
 * Tipos del proveedor de datos de subasta (apibara.tech, Copart + IAAI).
 * Aislados del transporte (`fetch.ts`) y del mapeo (`parse.ts`) para que un
 * cambio en el contrato de apibara toque un solo módulo.
 */

/**
 * Vehicle normalizado que devuelve apibara.tech (`GET /vehicles/{slugVin}` y
 * `GET /vehicles/urltodetails`). El shape acá es el de la API VIVA, no el
 * del OpenAPI spec publicado (que está desactualizado — no documenta
 * `vehicle_specs`/`condition`/`odometer.{mi,km}` correctamente; ver
 * docs/ESTADO.md). Verificado con 3 respuestas reales capturadas en sesión
 * (2 Copart, 1 IAAI) vía el mismo endpoint que usa `fetch.ts`. Cada objeto
 * anidado admite claves extra sin tipar — el shape real trae mucho más de
 * lo que `parse.ts` lee (pricing.estimated_cost, seller, auction.countdown,
 * `details` crudo de IAAI, etc.) — nunca asumir que un campo no tipado acá
 * existe sin confirmarlo con una respuesta real primero.
 */
export interface ApibaraVehicle {
  platform?: 'copart' | 'iaai'
  lot_number?: string
  vin?: string
  title?: string
  year?: number
  make?: string
  model?: string
  /** Puede ser `null` según la fuente (confirmado en Copart real). */
  type?: string | null
  auction?: {
    state?: string
    auction_at?: string // ISO 8601 con offset
    [extra: string]: unknown
  }
  pricing?: {
    current_bid_usd?: number | null
    buy_now_usd?: number | null
    [extra: string]: unknown
  }
  location?: {
    display?: string
    [extra: string]: unknown
  }
  /** Daño y llave — NO están en la raíz, viven acá. */
  condition?: {
    run_condition?: { value?: string } | null
    has_key?: boolean | null
    primary_damage?: string | null
    secondary_damage?: string | null
    [extra: string]: unknown
  }
  /**
   * Ambas unidades vienen juntas cuando hay odómetro real. `{mi:0, km:0}`
   * es un vehículo sin odómetro real (ej. un trailer), no "cero millas".
   */
  odometer?: {
    mi?: number | null
    km?: number | null
    [extra: string]: unknown
  }
  /** Color, motor, transmisión, combustible, tracción, carrocería — todo acá. */
  vehicle_specs?: {
    exterior_color?: string | null
    engine?: { raw?: string | null; [extra: string]: unknown } | null
    transmission?: string | null
    fuel_type?: string | null
    drive_type?: string | null
    body_style?: string | null
    [extra: string]: unknown
  }
  /** El nombre del documento de venta — equivalente al `tcd`/título de Copart/Decodo. */
  sale_document?: {
    name?: string | null
    [extra: string]: unknown
  }
  media?: {
    thumbs?: string[]
    /**
     * Mezcla imágenes con video/vr360 en el mismo array — filtrar por
     * `type === 'image'` antes de leer `thumb`/`full`/`large`. Las entradas
     * de video/vr360 traen `url` en vez de esos tres.
     */
    items?: Array<{
      type?: string
      thumb?: string
      full?: string
      large?: string
      url?: string
    }>
    [extra: string]: unknown
  }
  [extra: string]: unknown
}

/**
 * Resultado crudo de pedirle un vehículo a apibara — un `kind` por cada
 * desenlace HTTP posible (el spec no documenta un shape de body de error,
 * así que el `kind` se decide solo por status code). Es el seam que separa
 * "el lote no existe" de "el proveedor falló", para que la política de
 * reintentos pueda decidir sobre qué kind reintentar sin tener que
 * re-derivar nada.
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
  // Estados de subasta (dos ejes simultáneos) — sin mapear, y no por falta de
  // ganas: el único campo de estado que manda apibara (`auction.state`) habla
  // del ciclo de vida del remate (`open`/`finished`, los dos únicos valores
  // observados), no de su desenlace, así que no puede decir "vendido". Un
  // scrape los deja siempre `undefined` y la fila cae en su default
  // `'UNKNOWN'`; se llenan solo a mano. Qué evidencia haría falta para
  // mapearlos, en detalle: el bloque de campos sin mapear de parse.ts.
  sale_status?: string
  sale_flags?: string[]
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
   * Clasificación accionable del error (para la política de reintentos).
   * Nada río abajo debe parsear el string `error` para decidir
   * comportamiento — todo lo accionable vive acá.
   */
  errorKind?:
    | 'not_found'
    | 'unauthorized'
    | 'quota_exceeded'
    | 'bad_request'
    | 'provider_error'
    /**
     * Título rechazado, o respuesta de apibara sin `name` (lote sin datos
     * utilizables) — ambos locales, nunca reintentables. El año fuera de
     * rango ya NO cae acá: es `yearWarning` (abajo), viaja junto a `data`.
     */
    | 'validation'
  /** true when vehicle info loaded but images failed to fetch */
  partial?: boolean
  imagesError?: boolean
  /** Año por debajo de MIN_VEHICLE_YEAR — aviso no bloqueante, viaja junto a `data`. */
  yearWarning?: boolean
  source?: 'copart' | 'iaai'
  /**
   * Vehículo ya guardado con el mismo VIN (capa 2 de detección de
   * duplicados, ver `lib/duplicate-detection.ts`). Presente solo cuando
   * apibara trajo VIN y matcheó contra un vehículo existente no borrado —
   * es un AVISO, no bloquea el guardado. Mismo shape que `ExistingVehicle`
   * en `vehicle-quick-find.tsx`, para pasarlo directo a `onSelectExisting`.
   */
  possibleDuplicate?: {
    id: string
    lot: string
    name: string
    image_url: string | null
    /** Cuántas filas vivas MÁS tienen ese VIN (se muestra la más antigua). */
    extraMatches?: number
  }
  /** La comprobación por VIN falló: no se sabe si ya está en la base. */
  duplicateCheckFailed?: true
}
