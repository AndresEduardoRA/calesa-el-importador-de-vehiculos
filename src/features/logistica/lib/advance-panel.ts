import { boliviaToday } from '@/lib/dates'
import type { VehicleState } from '@/types/database'
import type { DecisionRequirementRow } from './decision-card'
import { isDocumentInForce } from './document-expiry'
import { isMultiFileRequirement } from './document-progress'
import type { PhaseRequirement } from './vehicle-journey'

/** Lo mínimo que el paso guiado mira de un documento de un tipo. */
export interface AdvanceDocument {
  status: string
  notes: string | null
  /** Paso 4: un aprobado vencido no cuenta, como en la base. */
  expires_on: string | null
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
 * - `rechazado` → el último se rechazó (en un requisito de varios: ninguno
 *   espera revisión y alguno se rechazó); hay que volver a subir.
 * - `excedido` → hay MÁS aprobados que el tope. La base también lo rechaza
 *   («hay 3, máx. 2»): sobra quitar o rechazar.
 * - `vencido` → el último (o, en uno de varios, alguno) está aprobado pero
 *   venció: no cuenta, igual que en la base (paso 4). Hay que subir uno vigente
 *   o corregir la fecha si estaba mal cargada.
 * - `falta` → nunca se subió ninguno de ese tipo, o los subidos no alcanzan.
 */
export type AdvanceStepState =
  'aprobado' | 'en_revision' | 'rechazado' | 'excedido' | 'vencido' | 'falta'

export interface AdvanceStep<
  T extends PhaseRequirement,
  D extends AdvanceDocument,
> {
  requirement: T
  /** El MISMO `blocking` que ya trae `DecisionCardData.rows`: se copia, no se
   *  recalcula. */
  blocking: boolean
  state: AdvanceStepState
  /** `isMultiFileRequirement`: se muestra la lista de archivos del tipo en vez
   *  de un único «documento vigente». */
  multi: boolean
  /** El documento vigente de ese tipo, si hay alguno. */
  document: D | undefined
  /** TODOS los vivos de ese tipo, `created_at desc` (`documentsByType`). */
  documents: D[]
  /** Cuántos de esos están aprobados: lo que la base compara con
   *  `min_files`/`max_files`. */
  approvedCount: number
}

export interface AdvancePlan<
  T extends PhaseRequirement,
  D extends AdvanceDocument,
> {
  steps: AdvanceStep<T, D>[]
  /** Lo que frena y no es un documento (datos y esperas, ya redactados): se muestra, no
   *  tiene subida ni aprobación. */
  otherMissing: string[]
  /** Cuántas filas siguen frenando: las de documento sin aprobar más `otherMissing`. */
  blockingCount: number
  /** `false` deshabilita «Confirmar». Es una guarda de pantalla, **no** la
   *  validación: la de verdad la hace `change_vehicle_state()` y su rechazo se
   *  muestra igual. */
  canConfirm: boolean
}

function stepState({
  blocking,
  multi,
  requirement,
  approvedCount,
  document,
  documents,
  today,
}: {
  blocking: boolean
  multi: boolean
  requirement: PhaseRequirement
  approvedCount: number
  document: AdvanceDocument | undefined
  documents: AdvanceDocument[]
  today: string
}): AdvanceStepState {
  const isExpired = (d: AdvanceDocument | undefined) =>
    d?.status === 'approved' && !isDocumentInForce(d.expires_on, today)
  // El orden importa: `blocking = false` gana sobre cualquier cosa que diga el
  // vigente. Una re-subida encima de un aprobado deja el vigente en `uploaded`
  // y el requisito sigue cubierto — es exactamente lo que ve el RPC, que pide
  // que EXISTAN `min_files` filas `approved` no borradas, no que la última lo sea.
  if (!blocking) {
    return 'aprobado'
  }
  if (requirement.maxFiles != null && approvedCount > requirement.maxFiles) {
    return 'excedido'
  }
  if (multi) {
    // Con varios, «el vigente» no alcanza: uno rechazado más nuevo no tapa a
    // otro que sigue esperando revisión.
    if (documents.some((d) => d.status === 'uploaded')) {
      return 'en_revision'
    }
    if (documents.some((d) => d.status === 'rejected')) {
      return 'rechazado'
    }
    if (documents.some(isExpired)) {
      return 'vencido'
    }
    return 'falta'
  }
  if (document?.status === 'uploaded') {
    return 'en_revision'
  }
  if (document?.status === 'rejected') {
    return 'rechazado'
  }
  if (isExpired(document)) {
    return 'vencido'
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
 * borrado, en la cantidad que pide `min_files`/`max_files`, para todo requisito
 * `is_blocking` del destino) por transitividad: `blocking` viene de
 * `approvedCounts` + `isDocumentRequirementCovered`, que es ese mismo predicado. Los datos y las
 * esperas que faltan (`otherMissing`, de A5b y E2) también lo deshabilitan: sin ellos el
 * botón quedaba habilitado y la base rechazaba recién al confirmar.
 */
export function buildAdvancePlan<
  T extends PhaseRequirement,
  D extends AdvanceDocument,
>({
  rows,
  latestByType,
  byType,
  otherMissing = [],
  today = boliviaToday(),
}: {
  rows: DecisionRequirementRow<T>[]
  /** Documento vigente por `document_type_id` (`latestDocumentByType`). */
  latestByType: Map<string, D>
  /** Todos los vivos por `document_type_id` (`documentsByType`). */
  byType: Map<string, D[]>
  /** `DecisionCardData.otherMissing`: datos y esperas que frenan y no son un documento. */
  otherMissing?: readonly string[]
  /** Hoy en La Paz (`YYYY-MM-DD`): contra qué se decide si un aprobado venció. */
  today?: string
}): AdvancePlan<T, D> {
  const steps = rows.map((row) => {
    const typeId = row.requirement.documentTypeId
    const document = latestByType.get(typeId)
    const documents = byType.get(typeId) ?? []
    const approvedCount = documents.filter(
      (d) => d.status === 'approved' && isDocumentInForce(d.expires_on, today),
    ).length
    const multi = isMultiFileRequirement(row.requirement)
    return {
      requirement: row.requirement,
      blocking: row.blocking,
      state: stepState({
        blocking: row.blocking,
        multi,
        requirement: row.requirement,
        approvedCount,
        document,
        documents,
        today,
      }),
      multi,
      document,
      documents,
      approvedCount,
    }
  })
  const blockingCount =
    steps.filter((s) => s.blocking).length + otherMissing.length
  return {
    steps,
    otherMissing: [...otherMissing],
    blockingCount,
    canConfirm: blockingCount === 0,
  }
}

/**
 * ¿El botón de la tarjeta de decisión abre el paso guiado?
 *
 * **«Alcanzable ≠ desbloqueado».** El riel y la tarjeta nombran la fase
 * siguiente del camino feliz aunque este rol no pueda moverla —son
 * informativos—, pero el paso guiado es una acción: solo se ofrece para un
 * destino que `resolveStateTargets` haya devuelto, que es el mismo filtro de
 * `is_active` + gate de rol que ya gatea al `StateChanger`.
 *
 * Desde A7 (docs/repuestos-y-flujos.md §4.2) `resolveStateTargets` espeja el
 * gate de rol real del RPC —lista de la transición, exención de owner/admin y
 * roles adicionales—, así que esta función no necesita replicar nada: un
 * destino que el RPC acepta está en `targets`, y uno que rechaza, no.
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
