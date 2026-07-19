'use client'

import { Modal } from '@/components/ui/modal'
import { fmtUsd } from '@/lib/utils'

interface CommissionRow {
  category: string
  venta: number
  transporte: number
  grua: number
  total: number
}

const ROWS: readonly CommissionRow[] = [
  { category: 'Autos', venta: 200, transporte: 100, grua: 350, total: 650 },
  {
    category: 'Vagoneta mediana',
    venta: 250,
    transporte: 150,
    grua: 350,
    total: 750,
  },
  {
    category: 'Vagoneta grande',
    venta: 300,
    transporte: 150,
    grua: 350,
    total: 800,
  },
  { category: 'Camioneta', venta: 300, transporte: 150, grua: 350, total: 800 },
  { category: 'Minibús', venta: 350, transporte: 150, grua: 350, total: 850 },
  {
    category: 'Camión de 4 a 6TN',
    venta: 400,
    transporte: 400,
    grua: 350,
    total: 1150,
  },
]

export function ChinaCommissionModal({
  open,
  onClose,
  onSelect,
}: {
  open: boolean
  onClose: () => void
  onSelect: (total: number) => void
}) {
  return (
    <Modal open={open} onClose={onClose} title="Comisiones (China)" size="lg">
      <div className="space-y-3">
        <p className="text-xs text-(--color-ink-faint)">
          Haz clic en una fila para aplicar el total de comisión al campo.
        </p>

        <div className="overflow-x-auto rounded-lg border border-(--color-line)">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-(--color-line) bg-(--color-surface-2)">
                <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                  Tipo de vehículo
                </th>
                <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                  Venta
                </th>
                <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                  Transporte
                </th>
                <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                  Grúa
                </th>
                <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                  Total comisión
                </th>
              </tr>
            </thead>

            <tbody>
              {ROWS.map((row, i) => (
                <tr
                  key={row.category}
                  onClick={() => {
                    onSelect(row.total)
                    onClose()
                  }}
                  className={[
                    i > 0 ? 'border-t border-(--color-line)' : '',
                    'cursor-pointer transition-colors hover:bg-(--color-copper)/10 hover:text-(--color-copper)',
                  ].join(' ')}
                >
                  <td className="px-3 py-2.5">{row.category}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                    {fmtUsd(row.venta)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                    {fmtUsd(row.transporte)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                    {fmtUsd(row.grua)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums">
                    {fmtUsd(row.total)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  )
}
