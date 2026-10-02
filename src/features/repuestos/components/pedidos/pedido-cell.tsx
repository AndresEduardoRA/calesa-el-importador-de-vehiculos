import { fmtDate } from '@/lib/dates'
import type { PedidoColumn } from '../../lib/pedidos-columns'
import type { PedidoItemRow } from '../../types'

const MONEY = new Intl.NumberFormat('es-BO', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/**
 * El contenido de una celda de la hoja, según el `kind` de su columna. Sin
 * estado ni I/O. Lo que falta se dibuja como `—` apagado, no como una celda en
 * blanco: en una hoja densa, una celda vacía y una celda que no cargó son lo
 * mismo, y el guion deja ver que la fila no está cortada.
 */
export function PedidoCell({
  column,
  item,
}: {
  column: PedidoColumn
  item: PedidoItemRow
}) {
  const value = item[column.key]

  if (column.kind === 'state') {
    return (
      <span className="inline-flex items-center gap-1.5">
        <span
          aria-hidden
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ background: item.stateColor }}
        />
        <span className="font-medium">{item.stateName}</span>
      </span>
    )
  }

  if (value == null || value === '') {
    return <span className="text-(--color-ink-faint)">—</span>
  }

  switch (column.kind) {
    case 'money':
      return <span className="tabular">{MONEY.format(Number(value))}</span>
    case 'number':
      return <span className="tabular">{String(value)}</span>
    case 'date':
      return <span className="tabular">{fmtDate(String(value))}</span>
    case 'text':
      return <span>{String(value)}</span>
  }
}
