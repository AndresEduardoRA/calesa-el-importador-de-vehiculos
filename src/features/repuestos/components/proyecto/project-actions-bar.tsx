'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Archive, ArchiveRestore, RefreshCw } from 'lucide-react'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  refreshPartProjectVehicle,
  setPartProjectClosed,
} from '../../actions/project-detail-actions'
import {
  previewPartWaitLift,
  type WaitLiftPreviewResult,
} from '../../actions/wait-lift-actions'
import { CLOSE_LIFT_NOTE, waitLiftSentence } from '../../lib/wait-lift'

const CLOSE_MESSAGE =
  'Cerrar el proyecto lo archiva: deja de verse en la hoja de pedidos (vuelve con «Incluir cerrados») y se puede reabrir cuando haga falta.'

/**
 * Las acciones del proyecto, sólo con `parts.project.write`:
 *
 *  · **Actualizar datos del vehículo**: vuelve a copiar al proyecto la foto del
 *    vehículo vinculado. Sin un vehículo legible (en la papelera o purgado) no hay
 *    de dónde copiar y el botón se deshabilita diciéndolo.
 *  · **Cerrar / Reabrir**: archiva el proyecto (`closed_at`). No lo borra: la hoja
 *    de pedidos lo oculta por defecto y lo muestra con «Incluir cerrados». Al CERRAR,
 *    antes de confirmar, pregunta a quién destraba (H10, `previewPartWaitLift`): si cerrar
 *    deja sin frenar a un vehículo o una unidad en curso, la confirmación los lista. Sin
 *    nadie a quien destrabar el diálogo es el de siempre; reabrir no pregunta nada.
 */
export function ProjectActionsBar({
  projectId,
  closed,
  hasLinkedVehicle,
  vehicleReadable,
}: {
  projectId: string
  closed: boolean
  /** El proyecto está vinculado a un vehículo del inventario. */
  hasLinkedVehicle: boolean
  /** Ese vehículo se puede leer ahora (no está en la papelera ni purgado). */
  vehicleReadable: boolean
}) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [pending, startTransition] = useTransition()
  const [busy, setBusy] = useState<'close' | 'refresh' | 'preview' | null>(null)

  function run(
    kind: 'close' | 'refresh',
    action: () => Promise<{ error?: string }>,
    success: string,
  ) {
    setBusy(kind)
    startTransition(async () => {
      const result = await action()
      setBusy(null)
      if (result.error) {
        toast.error(result.error)
        return
      }
      toast.success(success)
      router.refresh()
    })
  }

  async function toggleClosed() {
    if (!closed) {
      setBusy('preview')
      let preview: WaitLiftPreviewResult
      try {
        preview = await previewPartWaitLift({ projectId })
      } catch {
        toast.error('No se pudo revisar qué destraba cerrar el proyecto.')
        return
      } finally {
        setBusy(null)
      }
      if ('error' in preview) {
        toast.error(preview.error)
        return
      }
      const lifts = preview.lines.length > 0
      const ok = await confirm(
        lifts ? `${CLOSE_MESSAGE} ${CLOSE_LIFT_NOTE}` : CLOSE_MESSAGE,
        {
          title: 'Cerrar proyecto',
          confirmLabel: 'Sí, cerrar',
          ...(lifts ? { details: preview.lines.map(waitLiftSentence) } : {}),
        },
      )
      if (!ok) {
        return
      }
    }
    run(
      'close',
      () => setPartProjectClosed({ projectId, closed: !closed }),
      closed ? 'Proyecto reabierto.' : 'Proyecto cerrado.',
    )
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {hasLinkedVehicle && (
          <button
            type="button"
            disabled={pending || !vehicleReadable}
            title={
              vehicleReadable
                ? 'Vuelve a copiar el nombre, el lote y el VIN del vehículo'
                : 'El vehículo está en la papelera o ya no existe: se conservan los datos copiados'
            }
            onClick={() =>
              run(
                'refresh',
                () => refreshPartProjectVehicle(projectId),
                'Datos del vehículo actualizados.',
              )
            }
            className="btn btn-ghost btn-sm"
          >
            <RefreshCw
              size={13}
              aria-hidden
              className={busy === 'refresh' ? 'animate-spin' : ''}
            />
            Actualizar datos del vehículo
          </button>
        )}
        <button
          type="button"
          disabled={pending || busy === 'preview'}
          onClick={() => void toggleClosed()}
          className="btn btn-ghost btn-sm"
        >
          {closed ? (
            <ArchiveRestore size={13} aria-hidden />
          ) : (
            <Archive size={13} aria-hidden />
          )}
          {closed ? 'Reabrir proyecto' : 'Cerrar proyecto'}
        </button>
      </div>
      {dialog}
    </>
  )
}
