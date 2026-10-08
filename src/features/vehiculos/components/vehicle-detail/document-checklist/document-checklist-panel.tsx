'use client'

import { Check, FileCheck2 } from 'lucide-react'
import { AccordionSection } from '@/components/ui/accordion-section'
import { DocumentsProgressMeter } from '@/components/ui/documents-progress-meter'
import { useVehicleDocuments } from '@/features/vehiculos/hooks/use-vehicle-documents'
import type {
  VehicleDocumentRequirement,
  VehicleDocumentRow,
} from '@/features/vehiculos/queries/vehicle-logistics'
import {
  approvedDocumentCounts,
  computeDocumentProgress,
  documentsByType,
  isMultiFileRequirement,
  latestDocumentByType,
  oneFileTypeIds,
} from '@/features/logistica/lib/document-progress'
import type { LogisticsStep } from '@/features/logistica/lib/stepper-status'
import { documentTypeInfoMap } from '@/features/logistica/lib/document-expiry'
import type { VehicleState } from '@/types/database'
import { DocumentChecklistRow } from './document-checklist-row'
import { MultiDocumentChecklistRow } from './document-checklist-row-multi'

interface ChecklistGroup {
  state: VehicleState
  requirements: VehicleDocumentRequirement[]
  locked: boolean
  isCurrent: boolean
}

/**
 * Checklist de documentos esperados por etapa (2.4 del rediseño de
 * logística): un grupo por cada estado de `steps` que tiene requisitos en
 * `requirementsByState` — más siempre el grupo de la etapa actual, aunque no
 * tenga requisitos (PASO 0: 8 de las 15 fases del tablero no piden ningún
 * documento; sin este forzado, el checklist simplemente saltearía la etapa en
 * curso y se leería como un panel roto en vez de "esta fase no requiere
 * nada"). Cada grupo pertenece a un único `state_id`, así que el candado de
 * "todavía no aplica" es una propiedad del grupo entero, no de cada fila.
 */
export function DocumentChecklistPanel({
  vehicleId,
  documents,
  requirementsByState,
  steps,
  currentState,
  canWrite,
  onChanged,
}: {
  vehicleId: string
  documents: VehicleDocumentRow[]
  requirementsByState: Record<string, VehicleDocumentRequirement[]>
  steps: LogisticsStep[]
  currentState: VehicleState | null
  canWrite: boolean
  /** Qué hacer tras subir o revisar. Sin esto el hook cae a `router.refresh()`,
   *  que es lo correcto en la página de detalle (los datos vienen del Server
   *  Component) pero no en el drawer de logística, que se alimenta de un fetch
   *  cliente propio y no se enteraría del cambio. */
  onChanged?: (() => void) | undefined
}) {
  const {
    uploadingTypeId,
    reviewingId,
    deletingId,
    handleUpload,
    handleReview,
    handleRequestRenewal,
    handleDelete,
    dialog,
  } = useVehicleDocuments(vehicleId, onChanged, {
    documents,
    // Paso 4: aprobar uno nuevo con otro vigente del mismo tipo, en un requisito de un archivo,
    // ofrece archivar el anterior.
    oneFileTypeIds: oneFileTypeIds(Object.values(requirementsByState).flat()),
    // Paso 5: qué tipos vencen — subirlos pide «Vence el» y aprobarlos la exige.
    types: documentTypeInfoMap({
      requirements: Object.values(requirementsByState).flat(),
      documents,
    }),
  })

  // `Infinity` a propósito y SOLO para el candado de las filas: un vehículo
  // fuera de la cadena logística ("Reservado", "Entregado") no debe quedarse
  // sin poder subir un documento. El conteo de abajo NO usa este valor —
  // ahí "sin fase" sí significa "nada que medir", ver `computeDocumentProgress`.
  const currentSortOrder = currentState?.sort_order ?? Infinity

  const groups: ChecklistGroup[] = steps
    .map((step) => ({
      state: step.state,
      requirements: requirementsByState[step.state.id] ?? [],
      locked: step.state.sort_order > currentSortOrder,
      isCurrent: step.state.id === currentState?.id,
    }))
    .filter((g) => g.requirements.length > 0 || g.isCurrent)

  // `documents` ya viene ordenado `created_at desc`: el primer match por tipo
  // es el vigente (una fila rechazada + una re-subida más nueva del mismo
  // tipo → gana la nueva). El criterio se comparte con el paso guiado, así
  // que vive en `logistica/lib/document-progress`, no inline acá.
  const latestByType = latestDocumentByType(documents)
  // A6: todos los vivos de cada tipo, para el requisito de varios archivos
  // (`isMultiFileRequirement`) — `latestByType` sigue siendo lo que usa la fila simple.
  const byType = documentsByType(documents)

  // El total NO se cuenta acá: sale de `computeDocumentProgress`, la misma
  // función que alimenta la columna de la lista y el tab Resumen del drawer.
  // Antes este panel llevaba su propia cuenta y daba otro número que el resto
  // — el drawer llegaba a mostrar las dos versiones en dos pestañas.
  // A6: Map (cuenta real), no Set (presencia) — para que un requisito con
  // `min_files > 1` sume de verdad en vez de contar 1 por tipo.
  const approvedCounts = approvedDocumentCounts(documents)
  // "Fase actual" = la del vehículo SI es una fase del tablero. `steps` ya son
  // solo fases (`isBoardPhaseState`), así que no encontrarla es la respuesta:
  // el vehículo está fuera de la cadena y no hay etapas "hasta la actual".
  const currentPhase =
    steps.find((step) => step.state.id === currentState?.id)?.state ?? null
  const isInPhase = currentPhase != null
  const progress = computeDocumentProgress({
    requirements: Object.entries(requirementsByState).flatMap(
      ([stateId, reqs]) =>
        reqs.map((r) => ({
          state_id: stateId,
          document_type_id: r.documentTypeId,
          min_files: r.minFiles,
        })),
    ),
    approvedTypeIds: approvedCounts,
    stateSortOrder: new Map(
      steps.map((step) => [step.state.id, step.state.sort_order]),
    ),
    currentSortOrder: currentPhase?.sort_order ?? null,
  })

  return (
    <div className="space-y-4">
      {dialog}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-semibold">
          <FileCheck2 size={16} className="text-(--color-copper)" />{' '}
          Documentación
        </h2>
        <DocumentsProgressMeter
          approved={progress.approved}
          expected={progress.expected}
          variant="header"
          emptyLabel={
            isInPhase
              ? 'Sin documentos esperados todavía'
              : 'Sin fase logística: nada que medir'
          }
        />
      </div>

      {groups.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-(--color-ink-faint)">
          <Check size={14} /> Esta fase no requiere documentos.
        </p>
      ) : (
        <div className="space-y-2">
          {groups.map((group) => {
            // Mismo predicado que el total, para que los parciales sumen lo
            // que dice el header.
            const approved = group.requirements.filter((r) =>
              approvedCounts.has(r.documentTypeId),
            ).length
            return (
              <AccordionSection
                key={group.state.id}
                title={group.state.name}
                meta={
                  group.requirements.length > 0
                    ? `${approved}/${group.requirements.length}`
                    : undefined
                }
                defaultOpen={group.isCurrent}
              >
                {group.requirements.length === 0 ? (
                  <p className="flex items-center gap-2 text-sm text-(--color-ink-faint)">
                    <Check size={14} /> Esta fase no requiere documentos.
                  </p>
                ) : (
                  <div>
                    {group.requirements.map((req) =>
                      isMultiFileRequirement(req) ? (
                        <MultiDocumentChecklistRow
                          key={req.documentTypeId}
                          requirement={req}
                          documents={byType.get(req.documentTypeId) ?? []}
                          locked={group.locked}
                          lockedStateName={group.state.name}
                          canWrite={canWrite}
                          uploadingTypeId={uploadingTypeId}
                          reviewingId={reviewingId}
                          deletingId={deletingId}
                          onUpload={handleUpload}
                          onReview={handleReview}
                          onDelete={handleDelete}
                        />
                      ) : (
                        <DocumentChecklistRow
                          key={req.documentTypeId}
                          requirement={req}
                          document={latestByType.get(req.documentTypeId)}
                          locked={group.locked}
                          lockedStateName={group.state.name}
                          canWrite={canWrite}
                          uploadingTypeId={uploadingTypeId}
                          reviewingId={reviewingId}
                          onUpload={handleUpload}
                          onReview={handleReview}
                          onRequestRenewal={handleRequestRenewal}
                        />
                      ),
                    )}
                  </div>
                )}
              </AccordionSection>
            )
          })}
        </div>
      )}
    </div>
  )
}
