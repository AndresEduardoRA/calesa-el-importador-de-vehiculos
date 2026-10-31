'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Modal } from '@/components/ui/modal'
import { fmtDate } from '@/lib/dates'
import {
  previewTrashRestore,
  restoreTrashBatch,
} from '@/features/vehiculos/actions/trash-actions'
import {
  restoreReturnLines,
  type TrashRestorePreview,
} from '@/features/vehiculos/lib/trash'

export interface TrashRestoreTarget {
  batchId: string
  vehicleId: string
}

/**
 * «Sacar de la papelera y reintentar» desde el cotizador USA (P4). Antes de escribir
 * nada muestra `trash_restore_preview` de ESTA raíz: qué vuelve con el vehículo
 * (cotizaciones, documentos, pagos, la web), lo que no vuelve, los vínculos con el
 * cliente y los avisos. Todo el texto sale de la vista previa.
 *
 * Restaura sólo este vehículo (`p_roots`): en un lote masivo, los demás siguen en la
 * papelera. Si la vista previa lo marca bloqueante (§8.1: ya hay un vivo con esa
 * plataforma y lote, o del mismo listado) no hay botón de restaurar ni ninguna
 * escritura. Cuando termina —restaurado, ya restaurado o saltado por un conflicto que
 * apareció entre medio— llama `onDone` y quien lo abrió vuelve a buscar el lote. La
 * action ya revalida: sin `router.refresh()`.
 */
export function TrashRestoreModal({
  target,
  onClose,
  onDone,
}: {
  target: TrashRestoreTarget
  onClose: () => void
  onDone: () => void
}) {
  const [preview, setPreview] = useState<TrashRestorePreview | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    let alive = true
    void previewTrashRestore(target.batchId).then((res) => {
      if (!alive) {
        return
      }
      if ('error' in res) {
        setLoadError(res.error)
        return
      }
      setPreview(res.data)
    })
    return () => {
      alive = false
    }
  }, [target.batchId])

  const root = preview?.roots.find(
    (r) => r.origin === 'usa' && r.id === target.vehicleId,
  )
  const links =
    preview?.links.filter((l) => l.root_id === target.vehicleId) ?? []
  const others = (preview?.roots.length ?? 1) - 1
  const blocking = root?.conflict?.blocking ?? false
  const lines = restoreReturnLines(root?.returns)

  async function restore() {
    setSubmitting(true)
    const res = await restoreTrashBatch(target.batchId, [
      { origin: 'usa', id: target.vehicleId },
    ])
    setSubmitting(false)
    if ('error' in res) {
      toast.error(res.error)
      return
    }
    const skipped = res.data.skipped.find((s) => s.id === target.vehicleId)
    if (skipped) {
      // Alguien creó el vivo entre la vista previa y el clic: no se restauró nada.
      toast.error(skipped.reason)
    } else if (res.data.alreadyRestored) {
      toast.info('Ya estaba fuera de la papelera.')
    } else {
      toast.success('Restaurado de la papelera.')
    }
    onDone()
  }

  return (
    <Modal open onClose={onClose} title="Sacar de la papelera" size="md">
      {/* El Modal compartido no expone role="dialog": el e2e ubica el contenido por esto. */}
      <div data-trash-restore-modal="">
        {loadError ? (
          <div className="space-y-4 text-sm">
            <p className="text-(--color-rust-ink)">{loadError}</p>
            <div className="flex justify-end">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={onClose}
              >
                Cerrar
              </button>
            </div>
          </div>
        ) : !preview ? (
          <p className="text-sm text-(--color-ink-soft)">Revisando…</p>
        ) : !root ? (
          <div className="space-y-4 text-sm">
            <p className="text-(--color-ink-soft)">
              Este vehículo ya no está en ese lote de la papelera. Volvé a
              buscar el lote.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={onDone}
              >
                Buscar de nuevo
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4 text-sm">
            <div className="space-y-1">
              <p className="font-medium text-(--color-ink)">
                {root.label ?? 'Vehículo'}
                {root.lot ? ` · Lote ${root.lot}` : ''}
              </p>
              <p className="text-(--color-ink-soft)">
                En la papelera desde el {fmtDate(preview.batch.created_at)}; se
                purga el {fmtDate(preview.batch.purge_after)}.
              </p>
            </div>

            {blocking ? (
              <div className="space-y-2 rounded-md border border-(--color-rust-ink)/30 bg-(--color-rust-soft) p-3 text-(--color-rust-ink)">
                <p>{root.conflict?.reason}</p>
                <p>
                  No se restaura nada.
                  {root.lot
                    ? ` Pegá el lote ${root.lot} para encontrar el que está vivo y usalo.`
                    : ''}
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-1">
                  <p className="font-medium text-(--color-ink)">
                    Vuelve con él:
                  </p>
                  <ul className="list-disc space-y-0.5 pl-5 text-(--color-ink-soft)">
                    {lines.comesBack.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </div>
                {lines.staysBehind.map((line) => (
                  <p key={line} className="text-(--color-ink-soft)">
                    {line}
                  </p>
                ))}
                {links.map((l) => (
                  <p
                    key={`${l.kind}-${l.lead_id ?? l.opportunity_id}`}
                    className="text-(--color-ink-soft)"
                  >
                    {l.will_relink
                      ? 'Se rehace el vínculo con el cliente.'
                      : `No se puede rehacer el vínculo con el cliente: ${l.reason ?? '—'}`}
                  </p>
                ))}
                {root.advisory && (
                  <p className="rounded-md border border-(--color-copper)/30 bg-(--color-copper)/5 p-2 text-(--color-copper-ink)">
                    {root.advisory}
                  </p>
                )}
                {others > 0 && (
                  <p className="text-(--color-ink-soft)">
                    Sólo se restaura este vehículo;{' '}
                    {others === 1 ? 'el otro' : `los otros ${others}`} del lote{' '}
                    {others === 1 ? 'sigue' : 'siguen'} en la papelera.
                  </p>
                )}
              </>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={onClose}
              >
                {blocking ? 'Cerrar' : 'Cancelar'}
              </button>
              {!blocking && (
                <button
                  type="button"
                  className="btn btn-copper btn-sm"
                  disabled={submitting}
                  onClick={() => void restore()}
                >
                  {submitting
                    ? 'Restaurando…'
                    : 'Sacar de la papelera y reintentar'}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}
