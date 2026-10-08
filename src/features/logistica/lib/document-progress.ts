import { boliviaToday } from '@/lib/dates'
import { isDocumentInForce } from './document-expiry'

export interface DocumentProgress {
  approved: number
  expected: number
}

/**
 * Los tipos de documento que cuentan como cubiertos: existe al menos un
 * `vehicle_document` aprobado, no borrado y **vigente** de ese tipo (sin
 * `expires_on`, o con `expires_on` desde hoy en La Paz: paso 4 de «chapería,
 * llegadas y vencimientos», el espejo de la línea que la base agrega a cada
 * copia de la cuenta). `expires_on` es obligatorio en la entrada a propósito:
 * un lector que no lo pida no compila, en vez de contar vencidos en silencio.
 *
 * Es el predicado ÚNICO del progreso documental. La alternativa que se
 * consideró —mirar solo el documento vigente de cada tipo (el más reciente) y
 * exigir que *ese* esté aprobado— se descartó: una re-subida encima de un
 * aprobado no des-aprueba lo ya revisado, y además obligaría a que la lista y
 * el panel trajeran todos los documentos en vez de solo los aprobados (el
 * panel escanea hasta 500 vehículos).
 *
 * Quien recibe las filas ya filtradas por `status = 'approved'` desde SQL —la
 * lista y `getDocumentCoverage`— no necesita esta función: ya tiene el
 * conjunto. La usan las superficies que trabajan con los documentos completos
 * (el checklist y el drawer), para no re-derivar el predicado a mano.
 */
export function approvedDocumentTypeIds(
  documents: {
    document_type_id: string
    status: string
    expires_on: string | null
  }[],
  today: string = boliviaToday(),
): Set<string> {
  const ids = new Set<string>()
  for (const doc of documents) {
    if (doc.status === 'approved' && isDocumentInForce(doc.expires_on, today)) {
      ids.add(doc.document_type_id)
    }
  }
  return ids
}

/**
 * Aprobados/esperados sobre los requisitos de todas las etapas hasta la
 * actual inclusive (§2.4.5 del rediseño de logística).
 *
 * **Fuente única**: la consumen las cuatro superficies que muestran el dato —
 * el header de `DocumentChecklistPanel` (detalle y tab Documentos del drawer),
 * la columna de la lista y el tab Resumen del drawer. Si la regla cambia,
 * cambia acá y en ningún otro lado.
 *
 * `requirements` es el catálogo completo (bloqueantes y no), sin filtrar por
 * `is_blocking`: lo esperado incluye los no bloqueantes.
 *
 * `stateSortOrder` debe cubrir solo las fases del tablero
 * (`isBoardPhaseState`). Un vehículo cuyo estado actual NO es una fase
 * logística —"Reservado", "Entregado", "Subasta perdida"— no tiene ninguna
 * etapa "hasta la actual" que medir: `currentSortOrder` llega en `null` y el
 * resultado es `0/0`, que la UI pinta como "—". Contarle los requisitos de
 * las 12 fases sería inventarle un checklist que nadie le pidió.
 */
export function computeDocumentProgress({
  requirements,
  approvedTypeIds,
  stateSortOrder,
  currentSortOrder,
}: {
  requirements: {
    state_id: string
    document_type_id: string
    /** Cuántos aprobados pide este requisito (A5b). `1` para la forma de
     *  siempre, que es exactamente el `has()` booleano de antes de A5b. */
    min_files?: number
  }[]
  /** `Set` = sólo presencia (igual que siempre). `Map` = cuenta de aprobados
   *  y vivos por tipo, para requisitos con `min_files > 1` (A5b,
   *  docs/repuestos-y-flujos.md §2.2). */
  approvedTypeIds: Set<string> | Map<string, number>
  stateSortOrder: Map<string, number>
  currentSortOrder: number | null
}): DocumentProgress {
  if (currentSortOrder == null) {
    return { approved: 0, expected: 0 }
  }

  const countOf = (documentTypeId: string): number =>
    approvedTypeIds instanceof Map
      ? (approvedTypeIds.get(documentTypeId) ?? 0)
      : approvedTypeIds.has(documentTypeId)
        ? 1
        : 0

  let expected = 0
  let approved = 0
  for (const req of requirements) {
    const sortOrder = stateSortOrder.get(req.state_id)
    if (sortOrder == null || sortOrder > currentSortOrder) {
      continue
    }
    const minFiles = req.min_files ?? 1
    expected += minFiles
    approved += Math.min(countOf(req.document_type_id), minFiles)
  }
  return { approved, expected }
}

/**
 * El documento **vigente** de cada tipo: el primero que aparece por tipo en una
 * lista ya ordenada `created_at desc`.
 *
 * Estaba derivado inline en `DocumentChecklistPanel` y en la tarjeta `Ahora`
 * (retirada); el paso guiado habría sido la tercera copia. Vive junto a
 * `approvedDocumentTypeIds`, que es su hermano exacto: el uno dice "de este
 * tipo hay algo aprobado", el otro "lo último que pasó con este tipo".
 *
 * **No sirve para saber si un tipo está cubierto** — para eso está
 * `approvedDocumentTypeIds`, y la diferencia es deliberada: una re-subida
 * encima de un aprobado deja el vigente en `uploaded` sin des-aprobar lo ya
 * revisado, igual que lo ve `change_vehicle_state()` (le alcanza con que
 * EXISTA una fila `approved` no borrada). Esto sirve para contar qué pasó
 * último: si hay uno esperando revisión, si el anterior se rechazó y con qué
 * motivo, y por lo tanto si el botón dice "Subir", "Reemplazar" o "Volver a
 * subir".
 *
 * `documents` tiene que venir `created_at desc` — es como lo devuelven
 * `getVehicleLogisticsData` y el fetch del drawer.
 */
export function latestDocumentByType<T extends { document_type_id: string }>(
  documents: T[],
): Map<string, T> {
  const latest = new Map<string, T>()
  for (const doc of documents) {
    if (!latest.has(doc.document_type_id)) {
      latest.set(doc.document_type_id, doc)
    }
  }
  return latest
}

/**
 * Cuenta de aprobados **por tipo**, no sólo presencia — el `Map` que
 * `computeDocumentProgress` necesita para un requisito con `min_files > 1`
 * (A6: hasta acá nadie lo pasaba, siempre `approvedDocumentTypeIds`, que da
 * un `Set`). Cuenta sólo los vigentes, como la base (paso 4).
 */
export function approvedDocumentCounts(
  documents: {
    document_type_id: string
    status: string
    expires_on: string | null
  }[],
  today: string = boliviaToday(),
): Map<string, number> {
  const counts = new Map<string, number>()
  for (const doc of documents) {
    if (doc.status === 'approved' && isDocumentInForce(doc.expires_on, today)) {
      counts.set(
        doc.document_type_id,
        (counts.get(doc.document_type_id) ?? 0) + 1,
      )
    }
  }
  return counts
}

/**
 * Todos los documentos vivos de un tipo, en el mismo orden de entrada
 * (`created_at desc`, como los entrega `getVehicleLogisticsData`) — a
 * diferencia de `latestDocumentByType`, que da sólo el primero.
 *
 * A6: lo usa el checklist cuando un requisito pide más de un archivo
 * (`min_files > 1` o `max_files != null`) y tiene que listarlos todos, no
 * sólo "el vigente".
 */
export function documentsByType<T extends { document_type_id: string }>(
  documents: T[],
): Map<string, T[]> {
  const byType = new Map<string, T[]>()
  for (const doc of documents) {
    const list = byType.get(doc.document_type_id) ?? []
    list.push(doc)
    byType.set(doc.document_type_id, list)
  }
  return byType
}

/**
 * La cantidad de archivos que pide un requisito de documento. Lo mínimo que
 * miran `isMultiFileRequirement` y `isDocumentRequirementCovered`: cualquier
 * requisito de documento (`VehicleDocumentRequirement`, `PhaseRequirement`)
 * encaja sin conversión.
 */
export interface FileCountRule {
  minFiles: number
  /** `null` = sin tope (la base lo trata así). «Un archivo» es `1`, no `null`. */
  maxFiles: number | null
}

/**
 * ¿El requisito se atiende como **varios archivos** a la vez? Es todo lo que
 * no sea «mínimo 1 y máximo 1»: `maxFiles = null` es «sin tope» de verdad —no
 * «uno», que desde `20261007100000` es `maxFiles = 1`—, así que también cuenta.
 *
 * Es el único criterio de la pantalla: el checklist de la ficha y el paso
 * guiado lo comparten para elegir entre la fila de un archivo
 * (`DocumentChecklistRow`) y la de varios (`MultiDocumentChecklistRow`). Antes
 * vivía en el checklist (`isShaped`: `minFiles > 1 || maxFiles != null`), que
 * leía `null` como «uno».
 */
export function isMultiFileRequirement(req: FileCountRule): boolean {
  return !(req.minFiles === 1 && req.maxFiles === 1)
}

/**
 * Los tipos de documento que algún requisito pide como «un archivo» (mín. 1, máx. 1): ahí, aprobar
 * uno nuevo con otro aprobado y vigente del mismo tipo deja dos, y la base frena con «hay 2, máx. 1».
 * El diálogo de aprobar lo usa para ofrecer «Archivar el anterior» (paso 4, renovación anticipada).
 */
export function oneFileTypeIds(
  requirements: Iterable<FileCountRule & { documentTypeId: string }>,
): Set<string> {
  const ids = new Set<string>()
  for (const req of requirements) {
    if (!isMultiFileRequirement(req)) {
      ids.add(req.documentTypeId)
    }
  }
  return ids
}

/**
 * ¿`approvedCount` aprobados vivos cubren el requisito? Espeja el criterio de
 * falta de las RPC de cambio de fase (`_doc_requirement_shortfall`): falta si
 * hay **menos** que `minFiles` o, con tope, **más** que `maxFiles`. Pasarse del
 * tope también frena, porque la base lo exige exactamente así.
 */
export function isDocumentRequirementCovered(
  req: FileCountRule,
  approvedCount: number,
): boolean {
  return (
    approvedCount >= req.minFiles &&
    (req.maxFiles == null || approvedCount <= req.maxFiles)
  )
}
