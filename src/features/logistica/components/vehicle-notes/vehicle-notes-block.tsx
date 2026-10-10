'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { StickyNote } from 'lucide-react'
import { toast } from 'sonner'
import { useConfirm } from '@/components/ui/use-confirm'
import { toastError } from '@/lib/toast-error'
import { deleteVehicleNote } from '../../actions/vehicle-note-actions'
import type { TimelineEntry } from '../../lib/vehicle-timeline'
import { NoteComposeForm } from './note-compose-form'
import type { NoteDocumentTypeOption } from './note-file-picker'
import { TimelineEntryItem } from './timeline-entry'

/**
 * El bloc de notas del vehículo (S2): UNA línea de tiempo —cada cambio de fase con su nota y las
 * notas sueltas entre fases, lo más nuevo arriba— con el formulario de nota nueva encima. Vive
 * en el cajón *Bitácora* de `/logistica/vehiculo/[id]` y reemplaza ahí al historial de sólo
 * lectura (la ficha comercial sigue con el suyo).
 *
 * **Dueño del estado de la lista**: qué nota se está editando (una a la vez) y el borrado con su
 * confirmación. Cada formulario lleva su propio borrador. La lista llega ya armada por
 * `getVehicleTimeline` (servidor); después de guardar, editar, borrar o adjuntar se vuelve a
 * leer porque las actions revalidan la ruta; `router.refresh()` sólo queda donde una action
 * no llegó a revalidar (un rechazo, o archivos que subieron sin vincularse).
 *
 * **Permisos**: `canWrite` (ve la logística del vehículo, que la página ya exige) muestra el
 * formulario; `canAttach` (`logistics.document.write`) muestra «Adjuntar archivo». Editar y
 * Borrar salen sólo en la nota que es de quien mira (`mine`), y la base lo exige igual.
 *
 * `documentUrls` son las URL firmadas que la página ya generó para el cajón *Documentos*
 * (id de documento → URL): acá no se firma nada.
 */
export function VehicleNotesBlock({
  vehicleId,
  entries,
  documentTypes,
  documentUrls,
  canWrite,
  canAttach,
}: {
  vehicleId: string
  entries: readonly TimelineEntry[]
  documentTypes: readonly NoteDocumentTypeOption[]
  documentUrls: Readonly<Record<string, string | null>>
  canWrite: boolean
  canAttach: boolean
}) {
  const router = useRouter()
  const [editingId, setEditingId] = useState<string | null>(null)
  const { confirm, dialog } = useConfirm()

  async function handleDelete(noteId: string, isPhaseNote: boolean) {
    const ok = await confirm(
      `¿Borrar esta nota? Los archivos que lleva NO se borran: siguen en los documentos del vehículo.${
        isPhaseNote
          ? ' Era la nota de un cambio de fase: el cambio queda sin nota.'
          : ''
      }`,
      { title: 'Borrar nota', confirmLabel: 'Borrar nota' },
    )
    if (!ok) {
      return
    }
    const res = await deleteVehicleNote(noteId)
    if (res.error != null) {
      toastError(res.error)
      // Otra pestaña pudo haberla borrado ya: se vuelve a leer la lista.
      router.refresh()
      return
    }
    if (editingId === noteId) {
      setEditingId(null)
    }
    toast.success('Nota borrada')
  }

  return (
    <section aria-label="Bloc de notas" className="space-y-4">
      {dialog}
      {canWrite && (
        <NoteComposeForm
          vehicleId={vehicleId}
          documentTypes={documentTypes}
          canAttach={canAttach}
        />
      )}

      {entries.length === 0 ? (
        <div className="flex flex-col items-center gap-1.5 rounded-lg border border-dashed border-(--color-line) px-4 py-6 text-center">
          <StickyNote
            size={20}
            aria-hidden
            className="text-(--color-ink-faint)"
          />
          <p className="m-0 text-sm font-medium text-(--color-ink)">
            Todavía no hay nada en la bitácora
          </p>
          <p className="m-0 max-w-sm text-[13px] text-(--color-ink-soft)">
            Acá van los cambios de fase y las notas del vehículo: qué se habló,
            qué se pidió, qué falta.
            {canWrite ? ' Escribí la primera arriba.' : ''}
          </p>
        </div>
      ) : (
        <ol
          aria-label="Línea de tiempo del vehículo"
          className="m-0 list-none space-y-4 p-0"
        >
          {entries.map((entry) => (
            <TimelineEntryItem
              key={`${entry.kind}-${entry.id}`}
              vehicleId={vehicleId}
              entry={entry}
              documentUrls={documentUrls}
              documentTypes={documentTypes}
              canAttach={canAttach}
              editingId={editingId}
              onEdit={setEditingId}
              onCloseEdit={() => setEditingId(null)}
              onDelete={(noteId, isPhaseNote) =>
                void handleDelete(noteId, isPhaseNote)
              }
            />
          ))}
        </ol>
      )}
    </section>
  )
}
