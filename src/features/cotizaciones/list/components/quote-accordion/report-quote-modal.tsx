'use client'

import { Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/modal'

export function ReportQuoteModal({
  open,
  onClose,
  reason,
  onReasonChange,
  onConfirm,
  saving,
}: {
  open: boolean
  onClose: () => void
  reason: string
  onReasonChange: (v: string) => void
  onConfirm: () => void
  saving: boolean
}) {
  return (
    <Modal open={open} onClose={onClose} title="Reportar cotización" size="sm">
      <div className="space-y-3">
        <p className="text-sm text-(--color-ink-soft)">
          Indica si esta cotización tiene datos incorrectos o desactualizados.
        </p>
        <input
          type="text"
          className="input text-sm"
          placeholder="Motivo (opcional)"
          value={reason}
          onChange={(e) => onReasonChange(e.target.value)}
          autoFocus
        />
        <div className="flex gap-2 border-t border-(--color-line) pt-3">
          <button
            type="button"
            onClick={onConfirm}
            disabled={saving}
            className="btn btn-sm"
            style={{ background: 'var(--color-rust)', color: '#fff' }}
          >
            {saving ? (
              <Loader2 size={13} className="inline animate-spin" />
            ) : null}
            Confirmar reporte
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
