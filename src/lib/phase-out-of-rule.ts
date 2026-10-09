/**
 * «Fuera de regla» (H3, docs/auditoria-coherencia.md): una entidad parada en una fase que no cumple
 * lo que ésta pide de forma bloqueante —un dato o un documento—, evaluado por la base con el MISMO
 * evaluador que la RPC de cambio de fase (`vehicle_out_of_rule`, `china_unit_out_of_rule`,
 * `part_item_out_of_rule`). Acá no se evalúa nada: se dice. Las etiquetas llegan redactadas por la
 * base («Naviera», «DUI (0 de 1)», «DUI (hay 3, máx. 2)») y sólo se ordenan en una frase, en el mismo
 * lenguaje que ya usa «Para pasar a…» (`Falta A y B`).
 *
 * Puro: sin I/O ni React. Lo comparten el inspector de `/configuracion/flujos` y las tres fichas.
 */

/** Lo que le falta a una entidad para cumplir su fase actual. */
export interface OutOfRuleMissing {
  /** Datos: la etiqueta del catálogo de claves del flujo. */
  fields: readonly string[]
  /** Documentos, con el detalle que redacta la RPC: «DUI», «DUI (1 de 2)», «DUI (sólo application/pdf)»… */
  docs: readonly string[]
}

/** Lo que le falta a UNA entidad, con el nombre de la fase en la que está: lo que dice su ficha. */
export interface EntityOutOfRule extends OutOfRuleMissing {
  phaseName: string
}

/** Una entidad fuera de regla, con cómo se la nombra y a dónde lleva su ficha. */
export interface OutOfRuleEntity extends OutOfRuleMissing {
  id: string
  /** «Toyota Hilux · lote 56001», «Montacargas X (VIN …)», «Filtro de aceite». */
  name: string
  href: string
}

/** Los fuera de regla de UNA fase: cuántos hay en total y los primeros (el lector acota por fase). */
export interface PhaseOutOfRule {
  total: number
  items: readonly OutOfRuleEntity[]
}

/** `stateId → los fuera de regla de esa fase`. Una fase ausente no tiene a nadie fuera de regla. */
export type OutOfRuleByPhase = Readonly<Record<string, PhaseOutOfRule>>

/**
 * Cuánto de lo que está en una fase ve quien mira, a efectos de «Fuera de regla»: el lector sólo
 * devuelve lo que la persona ve (`all` = ve todo lo de ese flujo, y que la lista no nombre a nadie
 * quiere decir que todos cumplen; `some` = USA, por vehículo: ve los suyos y puede haber otros;
 * `none` = no tiene la clave de leer ese flujo, no ve ninguno). Sale del mismo gate que el lector, no
 * de comparar conteos: no es un oráculo, no dice cuántos hay de más.
 */
export type OutOfRuleVisibility = 'all' | 'some' | 'none'

/** Cuántos nombra el inspector por fase; el resto se cuenta («y N más»). */
export const OUT_OF_RULE_PHASE_LIMIT = 25

/** «A», «A y B», «A, B y C»: una sola forma de decir «falta A y B». */
export function joinWithY(items: readonly string[]): string {
  if (items.length <= 1) {
    return items[0] ?? ''
  }
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`
}

/** Lo que falta, en una línea: los datos primero y los documentos después (como el mensaje de la RPC). */
export function missingLine(missing: OutOfRuleMissing): string {
  return [...missing.fields, ...missing.docs].join(', ')
}

/** ¿Falta algo? (Una entidad en regla no tiene qué mostrar.) */
export function hasMissing(missing: OutOfRuleMissing): boolean {
  return missing.fields.length > 0 || missing.docs.length > 0
}

/**
 * Qué hacer con un documento que falta. El detalle de la base distingue el caso en que SOBRAN
 * archivos (pasó el tope: «hay 3, máx. 2») del resto (falta subirlo y aprobarlo): son dos arreglos
 * distintos y el segundo es el de siempre («subilo y aprobalo en Documentos»).
 */
export function docHint(doc: string): string {
  return /\(hay \d+, máx\. \d+\)/.test(doc)
    ? 'sobran archivos, dejá sólo los que pide la fase'
    : 'falta, subilo y aprobalo en Documentos'
}

/**
 * Qué hacer con un documento que falta PORQUE su aprobado venció (`vehicle_out_of_rule_expired_docs`,
 * 20261008170000; sólo la ficha USA): se renueva subiendo uno nuevo. `expiredOn` es `YYYY-MM-DD` y se
 * dice `dd/mm`, como la nota de «Pedí la renovación de «Póliza» (vence el 12/11)»; sin `Date`: no hay
 * huso que corra el día. También en un tipo «Pedir la renovación»: el botón de pedirla vive en
 * Documentos.
 */
export function expiredDocHint(expiredOn: string): string {
  const [, month, day] = expiredOn.split('-')
  return `venció el ${day}/${month}, subí uno nuevo y aprobalo en Documentos`
}

/** Qué hacer con un dato que falta. */
export const FIELD_HINT = 'falta, cargalo'

/** El título del aviso de la ficha. */
export function outOfRuleTitle(phaseName: string): string {
  return `Fuera de regla en «${phaseName}»`
}

/**
 * La frase del aviso de la ficha, en el lenguaje de «Para pasar a…»: «Para cumplir «X» falta A y B».
 */
export function outOfRuleSentence(
  phaseName: string,
  missing: OutOfRuleMissing,
): string {
  return `Para cumplir «${phaseName}» falta ${joinWithY([...missing.fields, ...missing.docs])}.`
}
