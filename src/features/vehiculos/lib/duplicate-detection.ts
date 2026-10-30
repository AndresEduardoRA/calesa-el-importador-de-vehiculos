/**
 * Lógica pura de detección de duplicados del importador (sin I/O). Dos
 * capas con roles distintos:
 *
 * 1. Por listado (`pickSourceKeyMatch`, sobre la clave de `source-key.ts`) —
 *    antes de llamar a apibara, busca por igualdad la clave del enlace pegado
 *    contra `vehicles.source_key`. Barata, evita gastar una llamada al
 *    proveedor. La clave la guarda la base (trigger + índice), así que ya no
 *    hay nada que comparar en TypeScript: acá solo se ELIGE entre candidatos.
 * 2. Por VIN (`normalizedVinOrNull`, `pickOldest`) — después de scrapear,
 *    antes de insertar. Es la única capa que agarra el mismo auto pegado desde
 *    Copart y desde IAAI (claves distintas, por diseño no matchean en la capa
 *    1). Avisa, no bloquea — un mismo VIN con otro lote es un relistado real
 *    en subastas de salvamento.
 *
 * Las queries a Supabase (`vehicle-crud.ts`) son envoltorios finos sobre
 * estas funciones — la parte con lógica de negocio real vive acá para
 * poder testearla sin mockear Supabase (no hay precedente de eso en el
 * repo; ver docs/ESTADO.md).
 */
import { listingIdOf } from '@/features/vehiculos/lib/source-key'

interface Candidate {
  id: string
  created_at: string
}

/** De la más antigua a la más nueva; el `id` desempata para que el orden no dependa de la base. */
function byAge(a: Candidate, b: Candidate): number {
  return (
    Date.parse(a.created_at) - Date.parse(b.created_at) ||
    a.id.localeCompare(b.id)
  )
}

/**
 * La más antigua. Es la regla cuando hay varias filas vivas para lo mismo y no
 * hay otro criterio: es estable (editar una fila no la cambia, a diferencia de
 * `updated_at`) y suele ser la que otras cosas ya referencian (cotizaciones,
 * logística). Quien llama dice cuántas más hay (`extraMatches`).
 */
export function pickOldest<T extends Candidate>(rows: readonly T[]): T | null {
  return [...rows].sort(byAge)[0] ?? null
}

/**
 * Entre las filas vivas con la misma clave de origen, la que se muestra.
 *
 * En IAAI `vehicles.lot` es el `lot_number` (Stock #), no el itemID de la URL;
 * una fila con `lot` = itemID es la que sembró el alta manual vieja. Si se
 * actualiza esa desde el scrape, su `lot` pasa a ser el `lot_number` —que ya
 * ocupa la otra fila del mismo listado— y el índice (platform, lot) rechaza el
 * guardado sin salida. Por eso en IAAI se prefiere la fila cuyo `lot` NO es el
 * itemID; de ahí en más, la más antigua (`pickOldest`). En Copart el lote es el
 * número de la URL siempre: no hay fila «sembrada», solo cuenta la antigüedad.
 */
export function pickSourceKeyMatch<T extends Candidate & { lot: string }>(
  key: string,
  rows: readonly T[],
): T | null {
  const itemId = key.startsWith('iaai:') ? listingIdOf(key) : null
  const seeded = (r: T) => (itemId != null && r.lot === itemId ? 1 : 0)
  return (
    [...rows].sort((a, b) => seeded(a) - seeded(b) || byAge(a, b))[0] ?? null
  )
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
