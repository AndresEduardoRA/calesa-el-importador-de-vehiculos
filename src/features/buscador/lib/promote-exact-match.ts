/**
 * Promoción de identificador exacto (docs/buscador-global.md §6.3). Si el
 * término escrito es EXACTAMENTE un identificador y resuelve a un solo
 * resultado visible entre lo ya traído, ese resultado se promueve solo,
 * arriba de las secciones.
 *
 * Pura, sin I/O: opera sobre un `GlobalSearchResult` ya resuelto. Nunca dispara
 * una quinta consulta — eso sería un canal de tiempo (docs/buscador-global.md
 * §6.3, README "Puntos de extensión").
 */
import type {
  GlobalSearchLead,
  GlobalSearchResult,
  GlobalSearchVehicle,
} from '@/features/buscador/types'

export type PromotedMatch =
  | { kind: 'lead'; item: GlobalSearchLead }
  | { kind: 'vehicle'; item: GlobalSearchVehicle }

const VIN_LENGTH = 17

/**
 * Los tres casos, en orden, y mutuamente excluyentes por la FORMA del
 * término — nunca se prueba un caso si el anterior ya determinó que el
 * término no le corresponde:
 *
 * 1. `#<dígitos>` → `creator_seq` exacto. `creator_seq` es único por
 *    `(created_by, creator_seq)`, no globalmente: para un admin sin simular
 *    puede haber 2+ leads con el mismo número entre los ≤5 traídos. Si hay 0
 *    o ≥2 matches, NO se promueve nada (no cae a los pasos siguientes: un
 *    término con forma `#312` no tiene forma de lote ni de VIN).
 * 2. Término de 17 caracteres → VIN exacto (case-insensitive). Requiere que
 *    `GlobalSearchVehicle.vin` viaje en la respuesta
 *    (`20260828090000_search_vehicles_global_vin.sql`).
 * 3. Cualquier otro término → lote exacto (case-insensitive).
 */
export function promoteExactMatch(
  result: GlobalSearchResult,
  term: string,
): PromotedMatch | null {
  const creatorSeqMatch = /^#(\d+)$/.exec(term)
  if (creatorSeqMatch) {
    const seq = Number(creatorSeqMatch[1])
    const matches = result.leads.items.filter((l) => l.creator_seq === seq)
    return matches.length === 1 ? { kind: 'lead', item: matches[0]! } : null
  }

  if (term.length === VIN_LENGTH) {
    const promoted = promoteByField(result.vehicles.items, term, (v) => v.vin)
    if (promoted) {
      return { kind: 'vehicle', item: promoted }
    }
  }

  const byLot = promoteByField(result.vehicles.items, term, (v) => v.lot)
  return byLot ? { kind: 'vehicle', item: byLot } : null
}

function promoteByField<T>(
  items: T[],
  term: string,
  fieldOf: (item: T) => string | null,
): T | null {
  const needle = term.trim().toLowerCase()
  const matches = items.filter(
    (item) => fieldOf(item)?.trim().toLowerCase() === needle,
  )
  return matches.length === 1 ? matches[0]! : null
}
