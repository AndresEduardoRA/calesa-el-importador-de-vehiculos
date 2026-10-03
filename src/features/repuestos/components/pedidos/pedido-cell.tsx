import Link from 'next/link'
import { fmtDate } from '@/lib/dates'
import { formatMoney } from '../../lib/item-format'
import type { PedidoColumn } from '../../lib/pedidos-columns'
import type { PedidoItemRow } from '../../types'

/**
 * El contenido de una celda de la hoja, según el `kind` de su columna. Sin
 * estado ni I/O. La del repuesto es un enlace a su drawer en el detalle del
 * proyecto. Lo que falta se dibuja como `—` apagado, no como una celda en
 * blanco: en una hoja densa, una celda vacía y una celda que no cargó son lo
 * mismo, y el guion deja ver que la fila no está cortada.
 */
export function PedidoCell({
  column,
  item,
  openHref,
}: {
  column: PedidoColumn
  item: PedidoItemRow
  /** El enlace al repuesto en el detalle del proyecto (con `returnTo`): lo lleva la columna del repuesto. */
  openHref?: string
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
      return <span className="tabular">{formatMoney(Number(value))}</span>
    case 'currency':
      return <span>{String(value)}</span>
    case 'number':
      return <span className="tabular">{String(value)}</span>
    case 'date':
      return <span className="tabular">{fmtDate(String(value))}</span>
    case 'text': {
      const text =
        column.key === 'description' && openHref ? (
          <Link
            href={openHref}
            className="font-medium text-(--color-ink) underline-offset-2 hover:text-(--color-copper) hover:underline"
          >
            {String(value)}
          </Link>
        ) : (
          <span>{String(value)}</span>
        )
      // Un repuesto en stock sólo llega a la hoja con «Incluir stock» (B8): se marca.
      return column.key === 'description' && item.surplus ? (
        <span className="inline-flex flex-wrap items-center gap-1.5">
          {text}
          <span
            data-surplus-badge
            className="badge"
            title="Está en stock: sale del trabajo de este proyecto hasta que se reasigne o se venda"
          >
            Stock
          </span>
        </span>
      ) : (
        text
      )
    }
  }
}
