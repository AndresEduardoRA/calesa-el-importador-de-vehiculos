'use client'

import { Check, FileCheck2 } from 'lucide-react'
import { AccordionSection } from '@/components/ui/accordion-section'
import { useVehicleDocuments } from '@/features/vehiculos/hooks/use-vehicle-documents'
import type {
  VehicleDocumentRequirement,
  VehicleDocumentRow,
} from '@/features/vehiculos/queries/vehicle-logistics'
import type { LogisticsStep } from '@/features/logistica/lib/stepper-status'
import type { VehicleState } from '@/types/database'
import { DocumentChecklistRow } from './document-checklist-row'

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
  const { uploadingTypeId, reviewingId, handleUpload, handleReview, dialog } =
    useVehicleDocuments(vehicleId, onChanged)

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
  // tipo → gana la nueva).
  const latestByType = new Map<string, VehicleDocumentRow>()
  for (const d of documents) {
    if (!latestByType.has(d.document_type_id)) {
      latestByType.set(d.document_type_id, d)
    }
  }

  let expectedTotal = 0
  let approvedTotal = 0
  for (const group of groups) {
    if (group.locked) {
      continue
    }
    for (const req of group.requirements) {
      expectedTotal += 1
      if (latestByType.get(req.documentTypeId)?.status === 'approved') {
        approvedTotal += 1
      }
    }
  }
  const pct =
    expectedTotal > 0 ? Math.round((approvedTotal / expectedTotal) * 100) : 0

  return (
    <div className="space-y-4">
      {dialog}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-semibold">
          <FileCheck2 size={16} className="text-(--color-copper)" />{' '}
          Documentación
        </h2>
        {expectedTotal > 0 ? (
          <div className="flex items-center gap-2 text-sm">
            <span className="font-medium">
              {approvedTotal} de {expectedTotal}
            </span>
            <div
              role="progressbar"
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-1.5 w-28 overflow-hidden rounded-full bg-(--color-line)"
            >
              <div
                className="h-full rounded-full bg-(--color-pine)"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        ) : (
          <span className="text-sm text-(--color-ink-faint)">
            Sin documentos esperados todavía
          </span>
        )}
      </div>

      {groups.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-(--color-ink-faint)">
          <Check size={14} /> Esta fase no requiere documentos.
        </p>
      ) : (
        <div className="space-y-2">
          {groups.map((group) => {
            const approved = group.requirements.filter(
              (r) => latestByType.get(r.documentTypeId)?.status === 'approved',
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
                    {group.requirements.map((req) => (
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
                      />
                    ))}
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
