'use client'

import { cn } from '@/lib/utils'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'

// Copart no tiene un único estado: el lote tiene un estado de ciclo (uno solo)
// y modalidades de venta que pueden coexistir.

const SALE_STATUS_OPTIONS = [
  { value: 'FUTURE', label: 'Futura' },
  { value: 'PRE_BID', label: 'Puja preliminar' },
  { value: 'LIVE', label: 'En subasta' },
  { value: 'SOLD', label: 'Vendida' },
  { value: 'NO_SALE', label: 'No vendida' },
  { value: 'PENDING', label: 'Pendiente de aprobación' },
  { value: 'CANCELLED', label: 'Cancelada' },
  { value: 'UNKNOWN', label: 'Desconocido' },
] as const

const SALE_FLAG_OPTIONS = [
  { value: 'BUY_NOW', label: 'Compra inmediata' },
  { value: 'PRE_BID_OPEN', label: 'Puja preliminar abierta' },
  { value: 'HAS_RESERVE', label: 'Con reserva' },
  { value: 'PURE_SALE', label: 'Sin reserva' },
] as const

/**
 * Detalles secundarios de la subasta (estado, modalidades y nota), fuera de la
 * vista principal para no competir con la fecha.
 *
 * Componente de SOLO presentación: el dueño del estado es `VehicleAuctionCard`,
 * que además renderiza los `<input type="hidden">` dentro del `<form>`. Es
 * imprescindible porque `Modal` usa un portal a `document.body` y se desmonta al
 * cerrarse: unos inputs nativos aquí dentro quedarían fuera del formulario y se
 * perderían.
 */
export function AuctionDetailsModal({
  open,
  onClose,
  saleStatus,
  onSaleStatusChange,
  saleFlags,
  onToggleFlag,
  auctionNote,
  onAuctionNoteChange,
  statusWarned = false,
}: {
  open: boolean
  onClose: () => void
  saleStatus: string
  onSaleStatusChange: (value: string) => void
  saleFlags: string[]
  onToggleFlag: (value: string) => void
  auctionNote: string
  onAuctionNoteChange: (value: string) => void
  /** Resalta el estado de venta cuando venía vacío del scrape. */
  statusWarned?: boolean
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Detalles de la subasta"
      size="md"
      // Se abre por encima del modal del wizard de cotización, que ya contiene
      // este formulario.
      zIndex={10000}
    >
      <div className="space-y-4">
        <Field label="Estado de venta">
          <select
            value={saleStatus}
            onChange={(e) => onSaleStatusChange(e.target.value)}
            className={cn(
              'select',
              statusWarned ? 'border-orange-400 dark:border-orange-600' : '',
            )}
          >
            {SALE_STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Modalidades de venta">
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {SALE_FLAG_OPTIONS.map((f) => (
              <label
                key={f.value}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-(--color-line) bg-(--color-surface-2) px-3 py-1 text-xs font-medium text-(--color-ink-soft) transition-colors hover:border-(--color-copper) has-[:checked]:border-(--color-copper) has-[:checked]:bg-(--color-copper-soft) has-[:checked]:text-(--color-copper-dark)"
              >
                <input
                  type="checkbox"
                  checked={saleFlags.includes(f.value)}
                  onChange={() => onToggleFlag(f.value)}
                  className="sr-only"
                />
                {f.label}
              </label>
            ))}
          </div>
        </Field>

        <Field label="Nota de subasta">
          <textarea
            rows={3}
            value={auctionNote}
            onChange={(e) => onAuctionNoteChange(e.target.value)}
            className="textarea"
          />
        </Field>
      </div>

      <div className="mt-4 flex justify-end">
        <button type="button" onClick={onClose} className="btn btn-secondary">
          Listo
        </button>
      </div>
    </Modal>
  )
}
