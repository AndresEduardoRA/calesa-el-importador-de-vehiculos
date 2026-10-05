/**
 * Lo que la fase ACTUAL de una entidad pide como bloqueante y no se puede vaciar mientras siga en
 * ella (H2, docs/auditoria-coherencia.md). El aviso junto al campo sale de las filas de
 * requisitos de la fase —`*_state_requirements` con `kind = 'field'` y `is_blocking`—, no de una
 * copia de la regla: quien decide es el trigger de la base y el aviso sólo adelanta su mensaje.
 */
export interface PhaseLock {
  /** Nombre de la fase actual de la entidad. */
  phaseName: string
  /** `field_key` de los requisitos bloqueantes de dato de esa fase (`transport.carrier`, `unit.vin`, `item.supplier`…). */
  fieldKeys: readonly string[]
}

/** El texto del aviso junto al campo. Se dice igual en los tres flujos. */
export function phaseLockHint(phaseName: string): string {
  return `Lo pide la fase «${phaseName}»: no se puede dejar vacío.`
}

/**
 * El aviso de un campo, o `undefined`. Sólo si la fase lo pide Y hoy tiene valor: un campo vacío
 * no se puede «vaciar» (lo que ya estaba fuera de regla se sigue editando) y avisarle sería ruido.
 */
export function phaseLockHintFor(
  lock: PhaseLock | null | undefined,
  fieldKey: string,
  hasValue: boolean,
): string | undefined {
  if (!lock || !hasValue || !lock.fieldKeys.includes(fieldKey)) {
    return undefined
  }
  return phaseLockHint(lock.phaseName)
}
