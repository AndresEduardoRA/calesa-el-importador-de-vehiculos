import { joinWithY } from './decision-card'
import { unmetWaitLabels, type VehicleWaitFact } from './vehicle-waits'
import type { VehicleFieldPredicate } from './vehicle-field-status'

/**
 * Motivo por el que un vehículo NO puede pasar de `fromStateId` a `toStateId`,
 * o `null` si el movimiento es válido. Espeja (sin llamarlo) el orden de
 * validación de `change_vehicle_state()` que importa para dar feedback previo:
 * transición configurada → requisitos bloqueantes (documentos, datos y, desde E2,
 * esperas a repuestos). No repite la validación de rol: quien usa este helper ya
 * decidió, con un booleano de permiso, si el caller puede intentar transicionar
 * en absoluto.
 *
 * Compartido por La cadena, la Bandeja del día y el cambio de estado en lote de
 * embarques y declaraciones. Nació duplicado dentro del tablero de operaciones,
 * que G11 retiró; el helper sobrevive porque nunca fue del tablero.
 */
/**
 * stateId destino -> un requisito de dato bloqueante que exige. `threshold_pct` es el umbral de
 * la fila (paso 3b: sólo «Chapería pagada (umbral)» lo tiene); viaja al predicado como en la base.
 */
export type FieldRequirementsByState = Map<
  string,
  { field_key: string; label: string; threshold_pct?: number | null }[]
>

/** Un requisito de documento bloqueante del destino, con su cantidad y
 *  formato (A5b, docs/repuestos-y-flujos.md §2.1, §2.2). */
export interface DocumentRequirementCheck {
  document_type_id: string
  name: string
  /** `1` reproduce la forma de siempre. */
  min_files: number
  max_files: number | null
  allowed_mime_types: string[] | null
}

/** Un documento aprobado y vivo de ESTE vehículo. */
export interface ApprovedDocumentFacts {
  document_type_id: string
  /** `null` cuenta para cualquier `allowed_mime_types` — documento viejo sin
   *  este dato, o fuente que no lo sabe (ver docs/DECISIONES.md, A5b). */
  mime_type: string | null
}

/**
 * El detalle que se agrega al nombre cuando un requisito con la forma de
 * siempre (`min_files = 1`, sin tope ni formato) seguiría dando `''` —
 * byte a byte lo que ya hacía este espejo antes de A5b. Misma prioridad que
 * `change_vehicle_state()`: tope excedido, después formato, después cantidad.
 */
function missingDocDetail(
  req: DocumentRequirementCheck,
  matching: number,
): string {
  if (req.max_files != null && matching > req.max_files) {
    return ` (hay ${matching}, máx. ${req.max_files})`
  }
  if (req.allowed_mime_types != null) {
    return ` (sólo ${req.allowed_mime_types.join('/')})`
  }
  if (req.min_files > 1) {
    return ` (${matching} de ${req.min_files})`
  }
  return ''
}

export function computeTransitionBlock({
  fromStateId,
  toStateId,
  transitionsFrom,
  requirementsByState,
  approvedDocs,
  fieldRequirementsByState,
  isFieldSet,
  waits,
}: {
  fromStateId: string
  toStateId: string
  /** stateId origen -> Set de stateId destino con transición configurada. */
  transitionsFrom: Map<string, Set<string>>
  /** stateId destino -> documentos bloqueantes que exige. */
  requirementsByState: Map<string, DocumentRequirementCheck[]>
  /** Documentos aprobados y vivos de ESTE vehículo (de cualquier tipo). */
  approvedDocs: ApprovedDocumentFacts[]
  /**
   * stateId destino -> datos bloqueantes que exige (A5b). Opcional: un
   * llamante que todavía no trae esta información sigue viendo sólo el
   * bloqueo documental, nunca un bloqueo fantasma.
   */
  fieldRequirementsByState?: FieldRequirementsByState
  /** Si ESTE vehículo tiene cargado el dato de `field_key` (A5b), con el umbral de la fila (3b). */
  isFieldSet?: VehicleFieldPredicate
  /**
   * Las esperas de ESTE vehículo a sus repuestos (E2, docs/flujos-por-origen.md §3.4):
   * lo que devuelve `vehicle_waits()`, con los números y el motivo que ya redactó la
   * base. Opcional: un llamante que todavía no las trae sigue viendo documentos y datos,
   * nunca un bloqueo fantasma. Una espera que no aplica no trae fila y no frena.
   */
  waits?: readonly VehicleWaitFact[]
}): string | null {
  if (fromStateId === toStateId) {
    return null
  }
  if (!transitionsFrom.get(fromStateId)?.has(toStateId)) {
    return 'Sin transición configurada entre esos estados.'
  }
  const missingDocs = (requirementsByState.get(toStateId) ?? []).flatMap(
    (req) => {
      const matching = approvedDocs.filter(
        (d) =>
          d.document_type_id === req.document_type_id &&
          (req.allowed_mime_types == null ||
            d.mime_type == null ||
            req.allowed_mime_types.includes(d.mime_type)),
      ).length
      const overCap = req.max_files != null && matching > req.max_files
      if (matching >= req.min_files && !overCap) {
        return []
      }
      return [req.name + missingDocDetail(req, matching)]
    },
  )
  const missingFields = (fieldRequirementsByState?.get(toStateId) ?? [])
    .filter((r) => !(isFieldSet?.(r.field_key, r.threshold_pct) ?? false))
    .map((r) => r.label)
  // E2: las esperas van al final, como en el mensaje de la base (documentos, datos, esperas).
  const missingWaits = unmetWaitLabels(waits, toStateId)
  const missing = [...missingDocs, ...missingFields, ...missingWaits]
  if (missing.length > 0) {
    return `Falta: ${missing.join(', ')}`
  }
  return null
}

/**
 * Reviste el motivo de `computeTransitionBlock()` con el nombre de la fase
 * destino, en las mismas palabras que `buildDecisionCard()` (`Falta A y B
 * para entrar a X`). El bug de origen era rotular esto como si lo pidiera la
 * fase actual; el dato siempre fue de la fase destino, esto solo lo dice
 * explícito. **No se re-redacta el helper**: esto es un paso aparte, para
 * los puntos de render que consumen su salida y ya tienen a mano el nombre
 * del destino.
 */
export function nameTransitionBlock(
  reason: string | null,
  targetName: string | null,
): string | null {
  if (reason == null || targetName == null || !reason.startsWith('Falta: ')) {
    return reason
  }
  const names = reason
    .slice('Falta: '.length)
    .split(', ')
    .filter((n) => n.length > 0)
  return `Falta ${joinWithY(names)} para entrar a ${targetName}`
}
