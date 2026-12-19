'use client'

import { useCallback, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Modal } from '@/components/ui/modal'
import {
  previewTrash,
  sendToTrash,
} from '@/features/vehiculos/actions/trash-actions'
import type { TrashPreview, TrashRootRef } from '@/features/vehiculos/lib/trash'
import { TrashWaitLiftNotice } from './trash-wait-lift-notice'

/**
 * «Eliminar» de los tres orígenes (`docs/DECISIONES.md` › «Vehículos, catálogo y papelera»):
 * pide `trash_preview`, muestra bloqueos/advertencias reales — no una
 * suposición de la UI — y sólo entonces llama `trash_vehicles`. Un bloqueo de la
 * vista previa —incluido el de rol que `trash_preview` le suma al asesor— se
 * muestra como bloqueo y **no ofrece confirmar**: no hay botón ni casilla. Mismo patrón
 * que `useConfirm` (promesa que resuelve `true`/`false`), pero con contenido
 * rico (la UI NO puede reemplazar esto por un `confirm()` de texto: los
 * bloqueos y advertencias son el resultado de una RPC, no algo que se sepa de
 * antemano).
 */
export function useTrashConfirm() {
  const [roots, setRoots] = useState<TrashRootRef[] | null>(null)
  const [preview, setPreview] = useState<TrashPreview | null>(null)
  const [loading, setLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [ackWarnings, setAckWarnings] = useState(false)
  const resolveRef = useRef<(value: boolean) => void>(null)

  const requestTrash = useCallback((nextRoots: TrashRootRef[]) => {
    setRoots(nextRoots)
    setPreview(null)
    setAckWarnings(false)
    setLoading(true)
    void previewTrash(nextRoots).then((res) => {
      setLoading(false)
      if ('error' in res) {
        toast.error(res.error)
        setRoots(null)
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
    setRoots(null)
    setPreview(null)
    resolveRef.current?.(result)
  }

  async function confirm() {
    if (!roots || !preview) {
      return
    }
    setSubmitting(true)
    const res = await sendToTrash(roots, {
      confirmWarnings: true,
      expectedFingerprint: preview.fingerprint,
    })
    setSubmitting(false)
    if ('error' in res) {
      toast.error(res.error)
      return
    }
    toast.success(
      roots.length > 1
        ? `${res.data.roots.length} vehículo(s) mandados a la papelera`
        : 'Vehículo mandado a la papelera',
    )
    close(true)
  }

  const anyBlocked = preview?.roots.some((r) => !r.allowed) ?? false
  const anyWarnings = preview?.roots.some((r) => r.warnings.length > 0) ?? false
  const canConfirm =
    !loading && !!preview && !anyBlocked && (!anyWarnings || ackWarnings)

  const dialog = roots ? (
    <Modal
      open
      onClose={() => close(false)}
      title="Mandar a la papelera"
      size="md"
    >
      {loading || !preview ? (
        <p className="text-sm text-ink-soft">Revisando…</p>
      ) : (
        <div className="space-y-4">
          {preview.roots.map((r) => (
            <div key={`${r.origin}-${r.id}`} className="space-y-2 text-sm">
              {r.blockers.map((b) => (
                <p
                  key={b.code}
                  role="alert"
                  data-testid="trash-blocker"
                  className="rounded-md border border-rust/30 bg-rust/5 p-3 text-rust-ink"
                >
                  {b.message}
                </p>
              ))}
              {r.warnings.map((w) => (
                <p
                  key={w.code}
                  className="rounded-md border border-copper/30 bg-copper/5 p-3 text-(--color-copper-ink)"
                >
                  {w.message}
                </p>
              ))}
              {r.waitLifts && r.waitLifts.length > 0 && (
                <TrashWaitLiftNotice lifts={r.waitLifts} />
              )}
              {r.blockers.length === 0 && r.warnings.length === 0 && (
                <p className="text-ink-soft">
                  Se puede restaurar en cualquier momento durante 30 días.
                </p>
              )}
            </div>
          ))}

          {anyWarnings && !anyBlocked && (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={ackWarnings}
                onChange={(e) => setAckWarnings(e.target.checked)}
              />
              <span>
                Entiendo lo que se va a esconder por 30 días y quiero mandarlo a
                la papelera igual.
              </span>
            </label>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => close(false)}
            >
              {anyBlocked ? 'Entendido' : 'Cancelar'}
            </button>
            {!anyBlocked && (
              <button
                type="button"
                className="btn btn-copper btn-sm"
                disabled={!canConfirm || submitting}
                onClick={() => void confirm()}
              >
                {submitting ? 'Mandando…' : 'Mandar a la papelera'}
              </button>
            )}
          </div>
        </div>
      )}
    </Modal>
  ) : null

  return { requestTrash, dialog }
}
