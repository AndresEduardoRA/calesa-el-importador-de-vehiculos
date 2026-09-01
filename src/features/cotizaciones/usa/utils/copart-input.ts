import { extractLot } from './index'
import { isAuctionUrl, isSupportedAuctionUrl } from './url'

export type CopartInput = { lot: string; original?: string } | { error: string }

/**
 * Normaliza y valida la entrada del importador de vehículos (número de lote o
 * URL de Copart/IAAI) SIN llamar a ninguna API. Distintas formas de URL del
 * mismo lote resuelven al MISMO número de lote, para no scrapear dos veces
 * lo mismo.
 *
 * - URL: debe ser de copart.com o iaai.com y contener un lote de 6–9
 *   dígitos. `original` lleva el texto tal cual lo pegó el usuario (solo
 *   bordes recortados) — es lo que se persiste como `source_url`, no una
 *   URL reconstruida del lote.
 * - Número: 6–9 dígitos (tolera espacios/guiones). Sin `original`: un lote
 *   suelto no tiene URL de origen que guardar (y tampoco hay forma de saber
 *   de qué plataforma es — ver `lotCacheKey` en `scraping-store.ts`).
 * - Cualquier otra cosa → error claro (y el caller NO llama a la API).
 */
export function normalizeCopartInput(raw: string): CopartInput {
  const input = raw.trim()
  if (!input) {
    return { error: 'Pega un enlace de Copart/IAAI o un número de lote.' }
  }

  if (isAuctionUrl(input)) {
    if (!isSupportedAuctionUrl(input)) {
      return { error: 'Solo se admiten enlaces de copart.com o iaai.com.' }
    }
    const lot = extractLot(input)
    if (!/^\d{6,9}$/.test(lot)) {
      return { error: 'No se pudo leer el número de lote del enlace.' }
    }
    return { lot, original: input }
  }

  const digits = input.replace(/[\s-]/g, '')
  if (/^\d{6,9}$/.test(digits)) {
    return { lot: digits }
  }

  return {
    error:
      'Ingresa un número de lote válido (6–9 dígitos) o un enlace de Copart/IAAI.',
  }
}
