import type { VehicleState } from '@/types/database'
import type { DecisionRequirementRow } from './decision-card'
import type { PhaseRequirement } from './vehicle-journey'

/** Lo mínimo que el paso guiado mira del documento vigente de un tipo. */
export interface AdvanceDocument {
  status: string
  notes: string | null
}

/**
 * Por qué una fila está como está. **No decide si frena** —eso ya lo decidió
 * `buildDecisionCard`, y este módulo no vuelve a leer los requisitos—, solo
 * refina el motivo para poder redactarlo y elegir el botón.
 *
 * - `aprobado` → no frena (`SUBIDO`).
 * - `en_revision` → hay uno subido esperando aprobación. **Sigue frenando**:
 *   `change_vehicle_state()` exige `status = 'approved'`, así que subir no
 *   destraba, aprobar sí.
 * - `rechazado` → el último se rechazó; hay que volver a subir.
 * - `falta` → nunca se subió ninguno de ese tipo.
 */
export type AdvanceStepState =
  'aprobado' | 'en_revision' | 'rechazado' | 'falta'

export interface AdvanceStep<
  T extends PhaseRequirement,
  D extends AdvanceDocument,
> {
  requirement: T
  /** El MISMO `blocking` que ya trae `DecisionCardData.rows`: se copia, no se
   *  recalcula. */
  blocking: boolean
  state: AdvanceStepState
  /** El documento vigente de ese tipo, si hay alguno. */
  document: D | undefined
}

export interface AdvancePlan<
  T extends PhaseRequirement,
  D extends AdvanceDocument,
> {
  steps: AdvanceStep<T, D>[]
  /** Cuántas filas siguen frenando. */
  blockingCount: number
  /** `false` deshabilita «Confirmar». Es una guarda de pantalla, **no** la
   *  validación: la de verdad la hace `change_vehicle_state()` y su rechazo se
   *  muestra igual. */
  canConfirm: boolean
}

function stepState(
  blocking: boolean,
  document: AdvanceDocument | undefined,
): AdvanceStepState {
  // El orden importa: `blocking = false` gana sobre cualquier cosa que diga el
  // vigente. Una re-subida encima de un aprobado deja el vigente en `uploaded`
  // y el requisito sigue cubierto — es exactamente lo que ve el RPC, que pide
  // que EXISTA una fila `approved` no borrada, no que la última lo sea.
  if (!blocking) {
    return 'aprobado'
  }
  if (document?.status === 'uploaded') {
    return 'en_revision'
  }
  if (document?.status === 'rejected') {
    return 'rechazado'
  }
  return 'falta'
}

/**
 * Las filas del paso guiado, a partir de las filas que la tarjeta de decisión
 * ya resolvió.
 *
 * **Segunda lectura de los requisitos, cero.** Entra `DecisionCardData.rows`
 * —los bloqueantes de la fase DESTINO, ya partidos por `splitPhaseRequirements`
 * contra `approvedDocumentTypeIds`— y sale lo mismo con el documento vigente
 * pegado al lado. Si el panel calculara su propia lista podría discrepar con la
 * tarjeta que lo abrió, que es justo la confusión que este rediseño corrige.
 *
 * `canConfirm` espeja el predicado del servidor (`status = 'approved'` y no
 * borrado, para todo requisito `is_blocking` del destino) por transitividad:
 * `blocking` viene de `approvedTypeIds`, que es ese mismo predicado.
 */
export function buildAdvancePlan<
  T extends PhaseRequirement,
  D extends AdvanceDocument,
>({
  rows,
  latestByType,
}: {
  rows: DecisionRequirementRow<T>[]
  /** Documento vigente por `document_type_id` (`latestDocumentByType`). */
  latestByType: Map<string, D>
}): AdvancePlan<T, D> {
  const steps = rows.map((row) => {
    const document = latestByType.get(row.requirement.documentTypeId)
    return {
      requirement: row.requirement,
      blocking: row.blocking,
      state: stepState(row.blocking, document),
      document,
    }
  })
  const blockingCount = steps.filter((s) => s.blocking).length
  return { steps, blockingCount, canConfirm: blockingCount === 0 }
}

/**
 * ¿El botón de la tarjeta de decisión abre el paso guiado?
 *
 * **«Alcanzable ≠ desbloqueado».** El riel y la tarjeta nombran la fase
 * siguiente del camino feliz aunque este rol no pueda moverla —son
 * informativos—, pero el paso guiado es una acción: solo se ofrece para un
 * destino que `resolveStateTargets` haya devuelto, que es el mismo filtro de
 * `is_active` + `allowed_roles` que ya gatea al `StateChanger`.
 *
 * El caso admin/owner que el RPC exime (mira `allowed_roles` de la
 * *transición*, y a esos dos roles ni eso) **se resuelve del lado del RPC**:
 * esta función no lo replica. Si un destino queda fuera por esa asimetría, el
 * camino sigue siendo «Cambiar estado» en la cabecera, que lista los mismos
 * `targets` y deja que el servidor conteste.
 */
export function isAdvanceTargetReachable({
  target,
  targets,
}: {
  target: VehicleState | null
  /** Los `targets` que ya resolvió `resolveStateTargets`. */
  targets: VehicleState[]
}): boolean {
  return target != null && targets.some((t) => t.id === target.id)
}
