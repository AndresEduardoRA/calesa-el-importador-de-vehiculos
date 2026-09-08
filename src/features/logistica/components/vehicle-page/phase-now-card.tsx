'use client'

import { Lock } from 'lucide-react'
import { TypedUploadButton } from '@/features/vehiculos/components/vehicle-detail/document-checklist'
import { useVehicleDocuments } from '@/features/vehiculos/hooks/use-vehicle-documents'
import type {
  VehicleDocumentRequirement,
  VehicleDocumentRow,
} from '@/features/vehiculos/queries/vehicle-logistics'
import type { PhaseRequirementSplit } from '../../lib/vehicle-journey'
import {
  PhaseBlockCard,
  PhaseBlockEmpty,
  PhaseBlockItem,
} from './phase-block-card'

/**
 * `Ahora`: qué falta en la fase en la que está el vehículo, y el botón para
 * resolverlo.
 *
 * **Distingue "falta y frena" de "falta".** Es la diferencia entre un requisito
 * `is_blocking` y uno esperado, y no es cosmética: el primero hace que
 * `change_vehicle_state()` rechace la transición, el segundo no. Mezclarlos
 * haría que las cinco fases que G3 sembró —todas `is_blocking = false`— se
 * leyeran como si trabaran algo, y que el requisito que sí traba se perdiera
 * entre avisos. La partición la hace `splitPhaseRequirements`; acá solo se
 * pinta.
 *
 * **La subida ya tipada se reusa, no se reescribe.** Cada faltante monta el
 * mismo `TypedUploadButton` que usa el checklist —su input oculto, el
 * `documentTypeId` fijo en el `onChange`, sin ningún `<select>`— sobre el mismo
 * `useVehicleDocuments`, que a su vez llama a `uploadVehicleDocument`. Un
 * segundo camino de subida acá significaría una segunda validación de MIME y
 * tamaño, y un segundo lugar donde arreglar el rollback de Storage. La fila
 * entera del checklist (`DocumentChecklistRow`) no entra: está pensada para un
 * panel ancho, y acá la columna es un tercio de eso.
 *
 * **Sin `logistics.document.write` se ve el faltante y no el botón**
 * (`canWrite` corta dentro de la fila). La tarjeta es diagnóstico antes que
 * acción: saber qué falta no depende de poder subirlo (§E.4).
 *
 * Que un componente de `logistica` monte uno de `vehiculos` es la excepción que
 * `CLAUDE.md` contempla —componer la vista de otra feature no es una
 * dependencia de datos, y va en cualquier sentido—; el drawer operativo ya hace
 * exactamente esto con `DocumentChecklistPanel`.
 */
export function PhaseNowCard({
  vehicleId,
  phaseName,
  split,
  documents,
  canWrite,
  isInChain,
}: {
  vehicleId: string
  phaseName: string | null
  split: PhaseRequirementSplit<VehicleDocumentRequirement>
  /** Documentos del vehículo, `created_at desc` — el primero por tipo es el vigente. */
  documents: VehicleDocumentRow[]
  canWrite: boolean
  /** `false` = fase jubilada o fuera de la cadena: no hay requisitos que pedir. */
  isInChain: boolean
}) {
  // `handleReview` no se desestructura a propósito: aprobar y rechazar son del
  // checklist de abajo, que muestra el documento y su historial. Acá la única
  // acción es destrabar lo que falta.
  const { uploadingTypeId, handleUpload, dialog } =
    useVehicleDocuments(vehicleId)

  const latestByType = new Map<string, VehicleDocumentRow>()
  for (const doc of documents) {
    if (!latestByType.has(doc.document_type_id)) {
      latestByType.set(doc.document_type_id, doc)
    }
  }

  const missing = split.blocking.length + split.expected.length

  /**
   * El botón de un faltante. Solo aparece con permiso: sin
   * `logistics.document.write` la tarjeta sigue diciendo qué falta —que es su
   * trabajo principal— y no ofrece una acción que la RLS rechazaría.
   *
   * El texto cambia según lo que haya pasado antes con ese tipo, igual que en
   * el checklist: "Volver a subir" después de un rechazo no es lo mismo que
   * subir por primera vez, y esconder esa diferencia haría pensar que el
   * archivo anterior no llegó.
   */
  function uploadFor(req: VehicleDocumentRequirement) {
    if (!canWrite) {
      return undefined
    }
    const previous = latestByType.get(req.documentTypeId)
    return (
      <TypedUploadButton
        documentTypeId={req.documentTypeId}
        label={
          previous?.status === 'rejected'
            ? 'Volver a subir'
            : previous?.status === 'uploaded'
              ? 'Reemplazar'
              : 'Subir'
        }
        onUpload={handleUpload}
        uploading={uploadingTypeId === req.documentTypeId}
        className="btn btn-secondary btn-sm w-full"
        icon
      />
    )
  }

  /** Lo que le pasó al último documento de este tipo, si hubo alguno. */
  function statusNote(req: VehicleDocumentRequirement) {
    const previous = latestByType.get(req.documentTypeId)
    if (previous?.status === 'rejected') {
      return previous.notes
        ? ` El anterior se rechazó: ${previous.notes}`
        : ' El anterior se rechazó.'
    }
    if (previous?.status === 'uploaded') {
      return ' Hay uno subido esperando revisión.'
    }
    return ''
  }

  return (
    <PhaseBlockCard
      kicker="Ahora"
      icon={Lock}
      tone={missing > 0 ? 'alert' : 'neutral'}
    >
      {dialog}

      {!isInChain ? (
        <PhaseBlockEmpty>
          Su estado no es una fase de la cadena, así que no hay requisitos
          definidos para acá.
        </PhaseBlockEmpty>
      ) : missing === 0 ? (
        <PhaseBlockEmpty>
          {split.done.length > 0
            ? 'Nada pendiente en esta fase: todo lo que pide está aprobado.'
            : 'Esta fase no pide ningún documento.'}
        </PhaseBlockEmpty>
      ) : null}

      {split.blocking.map((req, i) => (
        <PhaseBlockItem
          key={req.documentTypeId}
          tone="blocking"
          action={uploadFor(req)}
        >
          Falta {req.documentTypeName}
          {i === 0
            ? `, y ${split.blocking.length === 1 ? 'es lo que frena' : 'frena'} la salida de ${phaseName ?? 'esta fase'}.`
            : ', y también frena la salida.'}
          {statusNote(req)}
        </PhaseBlockItem>
      ))}

      {split.expected.map((req) => (
        <PhaseBlockItem
          key={req.documentTypeId}
          tone="expected"
          action={uploadFor(req)}
        >
          Falta {req.documentTypeName} — se espera en esta fase, pero no frena
          el avance.
          {statusNote(req)}
        </PhaseBlockItem>
      ))}

      {split.done.length > 0 ? (
        <PhaseBlockItem tone="done">
          {split.done.length} documento{split.done.length === 1 ? '' : 's'} de
          esta fase ya aprobado{split.done.length === 1 ? '' : 's'}.
        </PhaseBlockItem>
      ) : null}
    </PhaseBlockCard>
  )
}
