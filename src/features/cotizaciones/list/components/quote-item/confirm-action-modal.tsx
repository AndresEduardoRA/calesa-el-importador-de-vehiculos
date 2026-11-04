'use client'

import { Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import type { ConfirmAction } from '@/features/cotizaciones/list/hooks/use-quote-item-actions'

export function ConfirmActionModal({
  confirming,
  onClose,
  onConfirm,
  saving,
  pair = false,
}: {
  confirming: ConfirmAction | null
  onClose: () => void
  onConfirm: () => void
  saving: boolean
  /**
   * La cotización es una mitad de la pareja dealer 20/40: borrar, invalidar y reactivar actúan siempre sobre las
   * dos versiones (docs/dealer-pareja.md §8), y el texto lo dice.
   */
  pair?: boolean
}) {
  return (
    <Modal
      open={!!confirming}
      onClose={onClose}
      title={
        confirming === 'invalidate'
          ? 'Invalidar cotización'
          : confirming === 'reactivate'
            ? 'Reactivar cotización'
            : confirming === 'convert'
              ? 'Convertir en venta'
              : 'Eliminar cotización'
      }
      size="sm"
    >
      <div className="space-y-4">
        <p className="text-sm text-(--color-ink-soft)">
          {confirming === 'invalidate' &&
            (pair
              ? 'Se invalidan las dos versiones (20 y 40 pies). Esta acción indica que los datos ya no son correctos.'
              : 'La cotización se marcará como inválida. Esta acción indica que los datos ya no son correctos.')}
          {confirming === 'reactivate' &&
            (pair
              ? 'Se reactivan las dos versiones (20 y 40 pies).'
              : 'La cotización volverá a marcarse como activa.')}
          {confirming === 'convert' &&
            'La cotización pasará a ser una venta y, si tiene un vehículo de oficina vinculado, esa unidad quedará marcada como vendida. Esta acción no se puede deshacer.'}
          {confirming === 'delete' &&
            (pair
              ? 'Se borran las dos versiones (20 y 40 pies). Esta acción no se puede deshacer.'
              : 'Se eliminará permanentemente esta cotización. Esta acción no se puede deshacer.')}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onConfirm}
            disabled={saving}
            className="btn btn-sm"
            style={
              confirming === 'delete'
                ? { background: 'var(--color-rust)', color: '#fff' }
                : undefined
            }
          >
            {saving ? (
              <Loader2 size={13} className="inline animate-spin" />
            ) : null}
            {saving ? '…' : 'Confirmar'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="btn btn-ghost btn-sm"
          >
            Cancelar
          </button>
        </div>
      </div>
    </Modal>
  )
}
