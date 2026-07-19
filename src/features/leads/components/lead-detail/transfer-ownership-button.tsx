'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Loader2, ArrowRightLeft } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import type { Profile } from '@/types/database'

interface TransferResult {
  ok?: boolean
  error?: string
  data?: Record<string, unknown>
}

export function TransferOwnershipButton({
  advisors,
  onTransfer,
}: {
  advisors: Pick<Profile, 'id' | 'full_name'>[]
  onTransfer: (advisorId: string) => Promise<TransferResult>
}) {
  const router = useRouter()
  const [picking, setPicking] = useState(false)
  const [confirming, setConfirming] = useState<Pick<
    Profile,
    'id' | 'full_name'
  > | null>(null)
  const [busy, setBusy] = useState(false)

  function close() {
    setPicking(false)
    setConfirming(null)
  }

  async function confirm() {
    if (!confirming) {
      return
    }
    setBusy(true)
    const res = await onTransfer(confirming.id)
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    const reassigned =
      (res.data as { opportunities_reassigned?: number } | undefined)
        ?.opportunities_reassigned ?? 0
    toast.success(
      reassigned > 0
        ? `Propiedad transferida. ${reassigned} oportunidad${reassigned > 1 ? 'es' : ''} reasignada${reassigned > 1 ? 's' : ''}.`
        : 'Propiedad transferida correctamente.',
    )
    close()
    router.refresh()
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setPicking(true)}
        className="btn btn-ghost btn-sm"
      >
        <ArrowRightLeft size={14} /> Transferir propiedad
      </button>

      {/* Selector de asesor destino */}
      <Modal
        open={picking && !confirming}
        onClose={close}
        title="Transferir propiedad"
        size="sm"
      >
        <div className="space-y-3">
          <p className="text-sm text-(--color-ink-soft)">
            Selecciona el asesor que recibirá este lead. La acción es inmediata:
            el nuevo dueño asume la propiedad y tú quedarás con acceso
            compartido.
          </p>
          <div className="max-h-64 overflow-y-auto">
            {advisors.length === 0 ? (
              <p className="px-2 py-3 text-sm text-(--color-ink-faint)">
                No hay asesores disponibles.
              </p>
            ) : (
              advisors.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setConfirming(a)}
                  className="flex w-full items-center gap-2 rounded px-2 py-2.5 text-left text-sm hover:bg-(--color-surface-2)"
                >
                  {a.full_name}
                </button>
              ))
            )}
          </div>
        </div>
      </Modal>

      {/* Confirmación */}
      <Modal
        open={confirming !== null}
        onClose={close}
        title="Confirmar transferencia"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-(--color-ink-soft)">
            ¿Transferir la propiedad de este lead a{' '}
            <strong className="text-(--color-ink)">
              {confirming?.full_name}
            </strong>
            ? Esta acción es inmediata e irreversible desde aquí.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={confirm}
              disabled={busy}
              className="btn btn-copper btn-sm"
            >
              {busy && <Loader2 size={14} className="animate-spin" />}
              Transferir
            </button>
            <button
              type="button"
              onClick={close}
              className="btn btn-ghost btn-sm"
            >
              Cancelar
            </button>
          </div>
        </div>
      </Modal>
    </>
  )
}
