'use client'

import { Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import type { ConfirmAction } from '@/features/cotizaciones/list/hooks/use-quote-item-actions'

export function ConfirmActionModal({
  confirming,
  onClose,
  onConfirm,
  saving,
}: {
  confirming: ConfirmAction | null
  onClose: () => void
  onConfirm: () => void
  saving: boolean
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
            'La cotización se marcará como inválida. Esta acción indica que los datos ya no son correctos.'}
          {confirming === 'reactivate' &&
            'La cotización volverá a marcarse como activa.'}
          {confirming === 'convert' &&
            'La cotización pasará a ser una venta y, si tiene un vehículo de oficina vinculado, esa unidad quedará marcada como vendida. Esta acción no se puede deshacer.'}
          {confirming === 'delete' &&
            'Se eliminará permanentemente esta cotización. Esta acción no se puede deshacer.'}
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
