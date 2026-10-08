/**
 * El «¿cuántos quedarían fuera de regla?» del inspector de `/configuracion/flujos` (H3,
 * docs/auditoria-coherencia.md) y los links de cada fuera de regla. Puro: sin I/O ni React.
 *
 * El número lo calcula la base (`vehicle_requirement_impact` y sus dos gemelas, con el MISMO evaluador
 * que la RPC de cambio de fase); acá sólo se arma el candidato que se le pregunta y se redacta la
 * respuesta.
 */

import type { OutOfRuleVisibility } from '@/lib/phase-out-of-rule'
import {
  countNoun,
  FLOW_STRUCTURE,
  nounForms,
  type FlowKind,
  type FlowRequirement,
} from './flow-model'

/** El requisito por el que se pregunta: uno que ya existe o uno que todavía no. */
export type RequirementCandidate =
  | { kind: 'field'; fieldKey: string; thresholdPct?: number }
  | {
      kind: 'document'
      documentTypeId: string
      minFiles: number
      maxFiles: number | null
      allowedMimeTypes: string[] | null
    }

/** De las entidades de la fase que quien mira puede ver (`checked`), cuántas no lo cumplen (`unmet`). */
export interface RequirementImpact {
  checked: number
  unmet: number
}

/** El candidato de un requisito que ya existe (con la forma que tiene hoy). Una espera no tiene. */
export function candidateOf(r: FlowRequirement): RequirementCandidate | null {
  if (r.kind === 'field' && r.fieldKey != null) {
    return {
      kind: 'field',
      fieldKey: r.fieldKey,
      ...(r.thresholdPct != null ? { thresholdPct: r.thresholdPct } : {}),
    }
  }
  if (r.kind === 'document' && r.documentTypeId != null) {
    return {
      kind: 'document',
      documentTypeId: r.documentTypeId,
      minFiles: r.minFiles,
      maxFiles: r.maxFiles,
      allowedMimeTypes: r.allowedMimeTypes,
    }
  }
  return null
}

/**
 * La respuesta del «cuántos quedarían», en una frase. `null` si no hay a quién contarle (la fase
 * está vacía o quien mira no ve a nadie de ella): sin gente adentro no hay nada que avisar.
 */
export function impactSentence(
  kind: FlowKind,
  { checked, unmet }: RequirementImpact,
): string | null {
  if (checked <= 0) {
    return null
  }
  const { one, many, feminine } = FLOW_STRUCTURE[kind].noun
  const f = nounForms(kind)
  const unico = feminine ? 'única' : 'único'
  const ninguno = feminine ? 'ninguna' : 'ninguno'
  if (unmet <= 0) {
    return checked === 1
      ? `${f.El} ${unico} ${one} que está acá ya lo cumple: ${ninguno} quedaría fuera de regla.`
      : `${f.Los} ${checked} ${many} que están acá ya lo cumplen: ${ninguno} quedaría fuera de regla.`
  }
  if (checked === 1) {
    return `${f.El} ${unico} ${one} que está acá no lo cumple hoy: quedaría fuera de regla.`
  }
  return unmet === 1
    ? `1 de ${f.los} ${checked} ${many} que están acá no lo cumple hoy: quedaría fuera de regla.`
    : `${unmet} de ${f.los} ${checked} ${many} que están acá no lo cumplen hoy: quedarían fuera de regla.`
}

/** Qué pasa con los que quedan fuera de regla: lo mismo en los tres flujos (el dueño lo decidió). */
export const OUT_OF_RULE_CONSEQUENCE =
  'Siguen en la fase y se pueden editar, pero no entrarían hoy: se los lista en esta fase y en su ficha hasta que lo cumplan.'

/** El título del bloque del inspector: «3 vehículos fuera de regla». */
export function outOfRuleHeadline(kind: FlowKind, total: number): string {
  const { one, many } = FLOW_STRUCTURE[kind].noun
  return `${total} ${total === 1 ? one : many} fuera de regla`
}

/**
 * Lo que «Fuera de regla» dice cuando quien mira NO ve a todos los de la fase: que la lista no cubre
 * lo que no ve, para que una lista vacía no se lea como «todos cumplen». Sin nombrarlos ni contarlos
 * más allá de lo que «están acá» ya cuenta (`present`):
 *  · `none` (no tiene la clave de leer el flujo): «Hay N X acá que no ves con tus permisos…» — el N es
 *    el de «están acá», la misma cifra que la franja de arriba;
 *  · `some` (USA, ve los suyos): sin número, «puede haber» otros.
 * `null` con `all`, o si no hay nadie en la fase (no hay a quién no ver).
 */
export function outOfRuleUnseenNote(
  kind: FlowKind,
  visibility: OutOfRuleVisibility,
  present: number,
): string | null {
  if (visibility === 'all' || present <= 0) {
    return null
  }
  const { many } = FLOW_STRUCTURE[kind].noun
  if (visibility === 'none') {
    return `Hay ${countNoun(kind, present)} acá que no ves con tus permisos: esta lista no puede decir si cumplen lo que pide la fase.`
  }
  return `Esta lista sólo incluye lo que ves con tus permisos: puede haber más ${many} acá que no ves y que no figuran.`
}

/** Cómo se nombra una entidad en el enlace del inspector. */
export function usaEntityName(name: string, lot: string | null): string {
  return lot ? `${name} · lote ${lot}` : name
}

export function chinaEntityName(
  modelLabel: string,
  vin: string | null,
): string {
  return vin ? `${modelLabel} (VIN ${vin})` : modelLabel
}

/** La ficha de cada entidad. */
export const outOfRuleHref = {
  usa: (id: string) => `/vehiculos/usa/${id}`,
  china: (id: string) => `/china/unidades/${id}`,
  parts: (projectId: string, itemId: string) =>
    `/repuestos/proyectos/${projectId}?item=${itemId}`,
} as const
