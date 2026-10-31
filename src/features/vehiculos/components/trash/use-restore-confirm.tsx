'use client'

import { useCallback, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Modal } from '@/components/ui/modal'
import {
  previewTrashRestore,
  restoreTrashBatch,
} from '@/features/vehiculos/actions/trash-actions'
import {
  restoreReturnLines,
  TRASH_ORIGIN_LABEL,
  type TrashRestorePreview,
} from '@/features/vehiculos/lib/trash'

/**
 * Restaurar un lote (docs/papelera-vehiculos.md §8): pide
 * `trash_restore_preview` para mostrar los conflictos reales (placa/VIN/lote
 * reusado — bloqueante sólo para esa raíz, el resto del lote se restaura
 * igual) antes de llamar `trash_restore`.
 */
export function useRestoreConfirm() {
  const [batchId, setBatchId] = useState<string | null>(null)
  const [preview, setPreview] = useState<TrashRestorePreview | null>(null)
  const [loading, setLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const resolveRef = useRef<(value: boolean) => void>(null)

  const requestRestore = useCallback((id: string) => {
    setBatchId(id)
    setPreview(null)
    setLoading(true)
    void previewTrashRestore(id).then((res) => {
      setLoading(false)
      if ('error' in res) {
        toast.error(res.error)
        setBatchId(null)
        resolveRef.current?.(false)
        return
      }
      setPreview(res.data)
    })
    return new Promise<boolean>((resolve) => {
      resolveRef.current = resolve
    })
  }, [])

  function close(result: boolean) {
    setBatchId(null)
    setPreview(null)
    resolveRef.current?.(result)
  }

  async function confirm() {
    if (!batchId) {
      return
    }
    setSubmitting(true)
    const res = await restoreTrashBatch(batchId)
    setSubmitting(false)
    if ('error' in res) {
      toast.error(res.error)
      return
    }
    if (res.data.alreadyRestored) {
      toast.info('Este lote ya estaba restaurado')
    } else if (res.data.skipped.length > 0) {
      toast.warning(
        `Restaurado con ${res.data.skipped.length} excepción(es) — ver detalle en el lote`,
      )
    } else {
      toast.success('Lote restaurado')
    }
    close(true)
  }

  const blockingCount =
    preview?.roots.filter((r) => r.conflict?.blocking).length ?? 0

  const dialog = batchId ? (
    <Modal
      open
      onClose={() => close(false)}
      title="Restaurar de la papelera"
      size="md"
    >
      {loading || !preview ? (
        <p className="text-sm text-ink-soft">Revisando…</p>
      ) : (
        <div className="space-y-4 text-sm">
          {preview.roots.map((r) => (
            <div key={`${r.origin}-${r.id}`} className="space-y-1">
              <p className="font-medium">
                {TRASH_ORIGIN_LABEL[r.origin]}: {r.label ?? r.id}
              </p>
              {r.conflict && (
                <p className="rounded-md border border-rust/30 bg-rust/5 p-2 text-rust-ink">
                  {r.conflict.reason}
                </p>
              )}
              {!r.conflict?.blocking &&
                (() => {
                  // Qué vuelve con esta raíz (USA, desde 20261031120000): sale de la vista previa.
                  const lines = restoreReturnLines(r.returns)
                  return (
                    <>
                      {lines.comesBack.length > 0 && (
                        <p className="text-ink-soft">
                          Vuelve con él: {lines.comesBack.join(' · ')}
                        </p>
                      )}
                      {lines.staysBehind.map((line) => (
                        <p key={line} className="text-ink-soft">
                          {line}
                        </p>
                      ))}
                    </>
                  )
                })()}
              {r.advisory && (
                <p className="rounded-md border border-copper/30 bg-copper/5 p-2 text-(--color-copper-ink)">
                  {r.advisory}
                </p>
              )}
            </div>
          ))}

          {preview.links.map((l) => (
            <p key={`${l.kind}-${l.root_id}`} className="text-ink-soft">
              {l.will_relink
                ? `Se rehace el vínculo (${l.kind}) con el cliente.`
                : `No se puede rehacer el vínculo (${l.kind}): ${l.reason ?? '—'}`}
            </p>
          ))}

          {preview.quotes_elsewhere.length > 0 && (
            <p className="text-ink-soft">
              {preview.quotes_elsewhere.length} cotización(es) de este vehículo
              quedaron en otro lote y no vuelven con éste.
            </p>
          )}

          {blockingCount > 0 && (
            <p className="text-rust-ink">
              {blockingCount} vehículo(s) no se pueden restaurar por el
              conflicto de arriba; el resto del lote sí.
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => close(false)}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-copper btn-sm"
              disabled={submitting}
              onClick={() => void confirm()}
            >
              {submitting ? 'Restaurando…' : 'Restaurar'}
            </button>
          </div>
        </div>
      )}
    </Modal>
  ) : null

  return { requestRestore, dialog }
}
