/**
 * Documentos de una unidad China (C5 de docs/flujos-por-origen.md §2.6, §6.3). **La regla vive en la
 * base** (`change_china_unit_state` cuenta los archivos al entrar a una fase, con las mismas reglas que
 * `change_part_item_state` y `change_vehicle_state`); esto es su espejo para dibujar —qué pide la
 * próxima fase, cuánto falta, qué subir— y para validar un archivo antes de subirlo. Puro y sin React.
 *
 * El espejo NO decide nada: si difiriera de la base, la pantalla diría una cosa y el movimiento
 * fallaría con otra. Por eso `china-documents.sql-parity.test.ts` le pasa los mismos casos que la
 * sonda de la base (`EVALUATOR_CASES`) y exige el mismo resultado.
 *
 * **Lo que no se repite**: la cuenta de un requisito (`requirementProgress`), los textos («PDF · 2 a
 * 4») y la validación de un archivo (`validateDocumentFile`) son los de repuestos: el criterio es uno
 * solo —el de `vehicle-files`— y un segundo evaluador copiado sería una forma de que los dos flujos
 * dejen de coincidir. Se importan de `repuestos/lib/item-documents` (submódulo concreto, nunca el
 * barrel de la feature).
 */

import {
  safeObjectName,
  type DocumentRequirement,
  type DocumentStatus,
} from '@/features/repuestos/lib/item-documents'
import type { ChinaRequirement, ChinaState, ChinaTransition } from '../types'

/** Un archivo de una unidad China, tal como lo muestra la ficha. */
export interface ChinaDocument {
  id: string
  unitId: string
  documentTypeId: string
  status: DocumentStatus
  /**
   * ¿Hay un archivo? Es `false` sólo mientras `status = 'pending'`. La ruta del objeto NO viaja a la
   * pantalla: ver el archivo pide una URL firmada por id (`/api/china/documento-url`), y la RLS de la
   * fila decide quién la recibe.
   */
  hasFile: boolean
  filename: string | null
  mimeType: string | null
  sizeBytes: number | null
  notes: string | null
  createdAt: string
  uploadedBy: string | null
  reviewedAt: string | null
}

/** Los requisitos de documento de la configuración, con la forma que entiende el evaluador. */
export function documentRequirementsOf(
  requirements: readonly ChinaRequirement[],
): DocumentRequirement[] {
  const out: DocumentRequirement[] = []
  for (const r of requirements) {
    if (r.kind !== 'document' || r.documentTypeId == null) {
      continue
    }
    out.push({
      stateId: r.stateId,
      documentTypeId: r.documentTypeId,
      documentTypeName: r.documentTypeName ?? '—',
      minFiles: r.minFiles,
      maxFiles: r.maxFiles,
      allowedMimeTypes: r.allowedMimeTypes,
      isBlocking: r.isBlocking,
    })
  }
  return out
}

/** Una fase destino y los documentos que pide para entrar. */
export interface DestinationRequirements {
  state: ChinaState
  requirements: DocumentRequirement[]
}

/**
 * Los requisitos de documento de **cada fase a la que la unidad puede ir desde donde está**
 * (transiciones salientes hacia fases activas), agrupados por destino y sin los destinos que no piden
 * ningún archivo. Es «lo que pide la próxima fase»: con un flujo lineal hay un solo grupo.
 */
export function requirementsForNextPhases(
  currentStateId: string,
  states: readonly ChinaState[],
  transitions: readonly ChinaTransition[],
  requirements: readonly DocumentRequirement[],
): DestinationRequirements[] {
  const byId = new Map(states.map((s) => [s.id, s]))
  const out: DestinationRequirements[] = []
  const seen = new Set<string>()
  for (const t of transitions) {
    if (t.fromStateId !== currentStateId || seen.has(t.toStateId)) {
      continue
    }
    const state = byId.get(t.toStateId)
    if (!state || !state.isActive) {
      continue
    }
    seen.add(t.toStateId)
    const reqs = requirements
      .filter((r) => r.stateId === t.toStateId)
      .sort((a, b) => a.documentTypeName.localeCompare(b.documentTypeName))
    if (reqs.length > 0) {
      out.push({ state, requirements: reqs })
    }
  }
  return out
}

// ── El nombre del objeto ────────────────────────────────────────────────────

/** El prefijo de China en `vehicle-files`: lo que las políticas de storage miran. */
export const CHINA_PREFIX = 'china/'

/**
 * `china/{unidad}/{uuid}-{archivo}` (§2.6). El uuid hace único cada objeto: dos subidas del mismo
 * archivo no se pisan ni se comparten, así que revertir una no puede romper la otra. El segundo
 * segmento **tiene que** ser el id de la unidad: lo exige el CHECK de la tabla.
 */
export function buildChinaDocumentPath(
  unitId: string,
  filename: string,
  uuid: string,
): string {
  return `${CHINA_PREFIX}${unitId}/${uuid}-${safeObjectName(filename)}`
}
