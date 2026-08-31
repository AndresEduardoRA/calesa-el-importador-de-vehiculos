export interface OfficeDeleteGateQuote {
  kind: string
  status: string
}

export interface OfficeDeleteGateResult {
  blocked: boolean
  reason: string | null
}

/**
 * Un solo lugar para el texto, reusado por el gate y por quien ya sabe de
 * antemano (por id, sin traer `kind`/`status`) que un vehículo está
 * bloqueado — p. ej. el listado, que solo baja `deleteBlockedIds`.
 */
export const OFFICE_DELETE_BLOCKED_REASON =
  'Este vehículo tiene una cotización final; no se puede eliminar.'

/**
 * `quotes.office_vehicle_id` es `ON DELETE SET NULL`, y ese SET NULL
 * re-evalúa el CHECK `quotes_final_requires_vehicle`, que exige
 * `office_vehicle_id NOT NULL` en toda `kind='final'` de
 * `import_source='office'` — SIN importar su `status`. Por eso este gate
 * bloquea con cualquier `kind==='final'`, incluida una `invalidated`: sigue
 * teniendo la FK aunque ya no cuente como venta (`getSoldVehicleInfo` sí
 * filtra `status='active'`; acá es una pregunta distinta a propósito).
 * Borrar de todos modos rompe ese CHECK con un 23514 crudo de Postgres.
 */
export function officeVehicleDeleteGate(
  quotes: OfficeDeleteGateQuote[],
): OfficeDeleteGateResult {
  const hasFinal = quotes.some((q) => q.kind === 'final')
  return hasFinal
    ? { blocked: true, reason: OFFICE_DELETE_BLOCKED_REASON }
    : { blocked: false, reason: null }
}
