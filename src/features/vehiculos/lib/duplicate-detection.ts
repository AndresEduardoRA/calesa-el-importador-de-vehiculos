/**
 * Lógica pura de detección de duplicados del importador (sin I/O). Dos
 * capas con roles distintos:
 *
 * 1. Por URL (`normalizeListingUrl`/`sameAuctionListing`/`findSourceUrlMatch`)
 *    — antes de llamar a apibara, compara lo pegado contra `source_url` ya
 *    guardados. Barata, evita gastar una llamada al proveedor.
 * 2. Por VIN (`normalizedVinOrNull`) — después de scrapear, antes de
 *    insertar. Es la única capa que agarra el mismo auto pegado desde
 *    Copart y desde IAAI (URLs de host distinto, por diseño no matchean en
 *    la capa 1). Avisa, no bloquea — un mismo VIN con otro lote es un
 *    relistado real en subastas de salvamento.
 *
 * Las queries a Supabase (`vehicle-crud.ts`) son envoltorios finos sobre
 * estas funciones — la parte con lógica de negocio real vive acá para
 * poder testearla sin mockear Supabase (no hay precedente de eso en el
 * repo; ver docs/ESTADO.md).
 */

/**
 * Reduce una URL a `host+path` para comparar: minúsculas, sin `www.`, sin
 * `/` final, ignora protocolo/query/hash. `null` si no es parseable — nunca
 * explota con una URL rota.
 */
export function normalizeListingUrl(raw: string): string | null {
  try {
    const u = new URL(raw)
    const host = u.hostname.toLowerCase().replace(/^www\./, '')
    const path = u.pathname.replace(/\/+$/, '') || '/'
    return `${host}${path}`
  } catch {
    return null
  }
}

/** ¿Las dos URLs apuntan al mismo listado (mismo host+path, ignorando query)? */
export function sameAuctionListing(a: string, b: string): boolean {
  const na = normalizeListingUrl(a)
  const nb = normalizeListingUrl(b)
  return na != null && na === nb
}

/**
 * Primer candidato cuyo `source_url` apunta al mismo listado que `pastedUrl`.
 * Candidatos con `source_url: null` (filas viejas, o cargadas por lote
 * pelado sin URL de origen) se saltan sin romper nada.
 */
export function findSourceUrlMatch<T extends { source_url: string | null }>(
  pastedUrl: string,
  candidates: T[],
): T | null {
  for (const candidate of candidates) {
    if (
      candidate.source_url &&
      sameAuctionListing(pastedUrl, candidate.source_url)
    ) {
      return candidate
    }
  }
  return null
}

/**
 * Guard central de la capa 2: recorta espacios, `''`/`null`/`undefined` →
 * `null`. Nunca se debe consultar la BD por VIN sin pasar primero por acá —
 * dos vehículos sin VIN NUNCA son duplicados entre sí, y un VIN vacío mal
 * pasado a una query `.eq()` de Supabase puede terminar comportándose como
 * "vin IS NULL" y matcheando cualquier fila sin VIN.
 */
export function normalizedVinOrNull(
  vin: string | null | undefined,
): string | null {
  const trimmed = vin?.trim()
  return trimmed ? trimmed : null
}
