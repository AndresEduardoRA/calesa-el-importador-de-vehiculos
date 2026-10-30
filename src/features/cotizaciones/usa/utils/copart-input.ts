import { auctionLotOf } from '@/features/vehiculos/lib/source-key'
import { extractLot } from './index'
import { isAuctionUrl, isSupportedAuctionUrl } from './url'

/**
 * Antepone `https://` si el texto no arranca ya con `http://`/`https://`.
 * No reescribe nada más — mismo host/path/query que pegó el usuario, solo
 * garantiza una URL absoluta parseable con `new URL()` río abajo (server
 * action, `lookupVehicleBySourceUrl` / `sourceKeyFromUrl`).
 */
function withScheme(url: string): string {
  return /^https?:\/\//i.test(url) ? url : `https://${url}`
}

/**
 * Motivo por el que la entrada NO se puede importar, clasificado. Existe para
 * que la UI decida qué decir y qué salida ofrecer **sin parsear el string**
 * `error` — misma disciplina que `ScrapeResult.errorKind` del lado del
 * servidor.
 */
export type CopartInputErrorCode =
  /** Nada tecleado todavía. */
  | 'empty'
  /** URL de otra plataforma (Manheim, ADESA, un acortador…). */
  | 'unsupported_host'
  /** URL de copart/iaai que no apunta a un lote (ej. una búsqueda). */
  | 'no_lot_in_url'
  /** Texto que no es ni enlace ni número de lote válido. */
  | 'not_a_lot'

export type CopartInput =
  | { lot: string; original?: string }
  | { error: string; code: CopartInputErrorCode }

/**
 * Normaliza y valida la entrada del importador de vehículos (número de lote o
 * URL de Copart/IAAI) SIN llamar a ninguna API. Distintas formas de URL del
 * mismo lote resuelven al MISMO número de lote, para no scrapear dos veces
 * lo mismo.
 *
 * - URL: debe ser de copart.com o iaai.com y contener un lote de 6–9
 *   dígitos. `original` lleva el texto que pegó el usuario, con bordes
 *   recortados y `https://` antepuesto si vino sin esquema (ej.
 *   `copart.com/lot/123456` → `https://copart.com/lot/123456`) — necesario
 *   para que sea una URL absoluta parseable con `new URL()` río abajo. Sigue
 *   sin ser una URL reconstruida del lote: mismo host/path/query tal cual
 *   los pegó el usuario, solo se garantiza el esquema.
 * - Número: 6–9 dígitos (tolera espacios/guiones). Sin `original`: un lote
 *   suelto no tiene URL de origen que guardar (y tampoco hay forma de saber
 *   de qué plataforma es — ver `lotCacheKey` en `scraping-store.ts`).
 * - Cualquier otra cosa → error claro **con su `code`** (y el caller NO llama
 *   a la API).
 */
export function normalizeCopartInput(raw: string): CopartInput {
  const input = raw.trim()
  if (!input) {
    return {
      error: 'Pega un enlace de Copart/IAAI o un número de lote.',
      code: 'empty',
    }
  }

  if (isAuctionUrl(input)) {
    if (!isSupportedAuctionUrl(input)) {
      return {
        error: 'Solo se admiten enlaces de copart.com o iaai.com.',
        code: 'unsupported_host',
      }
    }
    const lot = extractLot(input)
    if (!/^\d{6,9}$/.test(lot)) {
      return {
        error: 'No se pudo leer el número de lote del enlace.',
        code: 'no_lot_in_url',
      }
    }
    return { lot, original: withScheme(input) }
  }

  const digits = input.replace(/[\s-]/g, '')
  if (/^\d{6,9}$/.test(digits)) {
    return { lot: digits }
  }

  return {
    error:
      'Ingresa un número de lote válido (6–9 dígitos) o un enlace de Copart/IAAI.',
    code: 'not_a_lot',
  }
}

/**
 * Con qué se abre el formulario del alta manual a partir de lo que la persona
 * tecleó o pegó en el campo único.
 *
 * - `lot`: solo si el número ES un lote. Una URL de IAAI trae el itemID del
 *   listado, que no es el `lot_number` (Stock #) que se guarda en `vehicles.lot`:
 *   sembrarlo ahí fue lo que creó filas duplicadas (`auctionLotOf`). En IAAI el
 *   campo queda vacío y lo escribe la persona. Un enlace que no es de un lote
 *   (búsqueda, otro host) tampoco siembra el campo obligatorio con la URL entera.
 * - `sourceUrl`: la URL con su esquema (sin él, `source_url` y `platform`
 *   quedaban en NULL y la fila se escapaba de la detección de duplicados); un
 *   enlace de otro sitio se conserva tal cual.
 */
export function manualVehicleSeed(raw: string): {
  lot: string
  sourceUrl: string | undefined
} {
  const text = raw.trim()
  const parsed = normalizeCopartInput(text)
  if ('error' in parsed) {
    return { lot: '', sourceUrl: text.includes('://') ? text : undefined }
  }
  return { lot: auctionLotOf(parsed) ?? '', sourceUrl: parsed.original }
}
