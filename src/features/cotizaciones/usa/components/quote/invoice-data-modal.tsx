'use client'

import { Modal } from '@/components/ui/modal'
import type { WizardUpdate } from '../../types'

export function InvoiceDataModal({
  open,
  onClose,
  invoiceNumber,
  invoiceDate,
  invoiceAmountUsd,
  invoiceUrl,
  update,
}: {
  open: boolean
  onClose: () => void
  invoiceNumber: string
  invoiceDate: string
  invoiceAmountUsd: number | null
  invoiceUrl: string
  update: WizardUpdate
}) {
  return (
    <Modal open={open} onClose={onClose} title="Datos de invoice" size="sm">
      <div className="space-y-3">
        <div>
          <label className="label">N° Invoice</label>
          <input
            className="input"
            placeholder="INV-12345"
            value={invoiceNumber}
            onChange={(e) => update({ invoice_number: e.target.value })}
          />
        </div>
        <div>
          <label className="label">Fecha invoice</label>
          <input
            className="input"
            type="date"
            value={invoiceDate}
            onChange={(e) => update({ invoice_date: e.target.value })}
          />
        </div>
        <div>
          <label className="label">Monto invoice (USD)</label>
          <input
            className="input"
            type="number"
            min="0"
            step="0.01"
            placeholder="0.00"
            value={invoiceAmountUsd ?? ''}
            onChange={(e) =>
              update({
                invoice_amount_usd: e.target.value
                  ? Number(e.target.value)
                  : null,
              })
            }
          />
        </div>
        <div>
          <label className="label">URL invoice</label>
          <input
            className="input"
            type="url"
            placeholder="https://…"
            value={invoiceUrl}
            onChange={(e) => update({ invoice_url: e.target.value })}
          />
        </div>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="btn btn-copper mt-4 w-full"
      >
        Listo
      </button>
    </Modal>
  )
}
