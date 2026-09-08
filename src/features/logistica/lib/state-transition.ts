/**
 * Motivo por el que un vehículo NO puede pasar de `fromStateId` a `toStateId`,
 * o `null` si el movimiento es válido. Espeja (sin llamarlo) el orden de
 * validación de `change_vehicle_state()` que importa para dar feedback previo:
 * transición configurada → requisitos documentales bloqueantes. No repite la
 * validación de rol: quien usa este helper ya decidió, con un booleano de
 * permiso, si el caller puede intentar transicionar en absoluto.
 *
 * Compartido por La cadena, la Bandeja del día y el cambio de estado en lote de
 * embarques y declaraciones. Nació duplicado dentro del tablero de operaciones,
 * que G11 retiró; el helper sobrevive porque nunca fue del tablero.
 */
export function computeTransitionBlock({
  fromStateId,
  toStateId,
  transitionsFrom,
  requirementsByState,
  approvedTypeIds,
}: {
  fromStateId: string
  toStateId: string
  /** stateId origen -> Set de stateId destino con transición configurada. */
  transitionsFrom: Map<string, Set<string>>
  /** stateId destino -> documentos bloqueantes que exige. */
  requirementsByState: Map<string, { document_type_id: string; name: string }[]>
  /** document_type_id ya aprobados para ESTE vehículo. */
  approvedTypeIds: Set<string>
}): string | null {
  if (fromStateId === toStateId) {
    return null
  }
  if (!transitionsFrom.get(fromStateId)?.has(toStateId)) {
    return 'Sin transición configurada entre esos estados.'
  }
  const missing = (requirementsByState.get(toStateId) ?? []).filter(
    (r) => !approvedTypeIds.has(r.document_type_id),
  )
  if (missing.length > 0) {
    return `Falta: ${missing.map((r) => r.name).join(', ')}`
  }
  return null
}
