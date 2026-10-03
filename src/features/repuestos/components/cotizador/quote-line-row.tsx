'use client'

import { Trash2 } from 'lucide-react'
import { formatMoney } from '../../lib/item-format'
import type { DraftLine, LineView } from '../../quote/lib/quote-lines'
import type { SelectOption } from '../../types'
import { QUOTE_COL } from './quote-grid'
import { QuoteComputedCell } from './quote-computed-cell'
import { QuoteReadonlyAmount } from './quote-readonly-amount'
import { QuoteNumberCell } from './quote-number-cell'
import { QuoteSizeSelect } from './quote-size-select'
import { QuoteTextCell } from './quote-text-cell'
import { QuoteTypeSelect } from './quote-type-select'

/**
 * Una fila de la hoja del cotizador, en el orden de columnas de la planilla:
 *
 *  · importado: Repuesto | Costo | Costo × factor | Logística | Tamaño de caja | Total
 *  · local:     Repuesto | Costo | Logística | Tamaño de caja | Total | Total + recargo
 *
 * Las celdas que se editan (descripción, costo, logística, tipo y caja) son parte de la
 * grilla de teclado; las calculadas no. Sin permiso de escribir (o con la cotización ya
 * aceptada) todo es de sólo lectura y la fila no lleva celdas de grilla.
 */
export function QuoteLineRow({
  line,
  view,
  row,
  readOnly,
  typeOptions,
  sizes,
  onPatch,
  onDelete,
}: {
  line: DraftLine
  view: LineView
  row: number
  readOnly: boolean
  typeOptions: readonly SelectOption[]
  sizes: readonly number[]
  onPatch: (patch: Partial<DraftLine>) => void
  onDelete: () => void
}) {
  const local = line.block === 'local'
  const label = line.description || `línea ${row + 1}`
  const typeName =
    typeOptions.find((o) => o.value === line.partTypeId)?.label ?? 'Sin tipo'

  const logistics = readOnly ? (
    <td
      className="min-w-32 px-2 py-1 text-right align-top"
      data-field="logistics"
    >
      <QuoteReadonlyAmount
        value={view.logisticsUsed}
        modified={view.logisticsModified}
      />
    </td>
  ) : (
    <td className="w-32 min-w-32 px-1 py-1 align-top" data-field="logistics">
      <QuoteNumberCell
        ariaLabel={`Logística de ${label}`}
        nav={{ row, col: QUOTE_COL.logistics }}
        value={view.logisticsUsed}
        suggested={view.logisticsSuggested}
        {...(view.missingCost ? {} : { emptyLabel: 'pide el monto' })}
        onChange={(n) =>
          onPatch({
            logisticsOverride: n === view.logisticsSuggested ? null : n,
          })
        }
        onClear={() => onPatch({ logisticsOverride: null })}
      />
    </td>
  )

  const box = readOnly ? (
    <td className="px-2 py-1 align-top text-[12.5px]" data-field="box">
      <div className="flex items-center justify-between gap-2">
        <span className="text-(--color-ink-soft)">{typeName}</span>
        <QuoteReadonlyAmount value={view.boxUsed} modified={view.boxModified} />
      </div>
    </td>
  ) : (
    <td className="min-w-52 px-1 py-1 align-top" data-field="box">
      <div className="flex items-start gap-1.5">
        <QuoteTypeSelect
          ariaLabel={`Tipo de pieza de ${label}`}
          nav={{ row, col: QUOTE_COL.type }}
          value={line.partTypeId}
          options={typeOptions}
          // Elegir el tipo sugiere SU caja: una caja pisada era para el tipo anterior.
          onChange={(partTypeId) => onPatch({ partTypeId, boxOverride: null })}
        />
        <div className="w-28 shrink-0">
          <QuoteNumberCell
            ariaLabel={`Caja de ${label}`}
            nav={{ row, col: QUOTE_COL.box }}
            value={view.boxUsed}
            suggested={view.boxSuggested}
            {...(view.missingCost ? {} : { emptyLabel: 'pide el monto' })}
            onChange={(n) =>
              onPatch({ boxOverride: n === view.boxSuggested ? null : n })
            }
            onClear={() => onPatch({ boxOverride: null })}
          />
        </div>
      </div>
      {view.boxSuggested == null && (
        <div className="mt-1">
          <QuoteSizeSelect
            ariaLabel={`Tamaño de caja estándar de ${label}`}
            nav={{ row, col: QUOTE_COL.size }}
            sizes={sizes}
            current={view.boxUsed}
            onPick={(size) => onPatch({ boxOverride: size })}
          />
        </div>
      )}
    </td>
  )

  return (
    <tr
      data-quote-line
      data-row={row}
      {...(line.id ? { 'data-line-id': line.id } : {})}
      className="group border-b border-(--color-line)/60 hover:bg-(--color-surface-2)"
    >
      <td className="min-w-40 px-1 py-1 align-top" data-field="description">
        {readOnly ? (
          <span className="block px-1 py-1 text-[12.5px] text-(--color-ink)">
            {line.description}
          </span>
        ) : (
          <QuoteTextCell
            ariaLabel={`Repuesto, línea ${row + 1}`}
            nav={{ row, col: QUOTE_COL.description }}
            value={line.description}
            onCommit={(description) => onPatch({ description })}
          />
        )}
      </td>

      <td className="w-28 min-w-28 px-1 py-1 align-top" data-field="cost">
        {readOnly ? (
          <span className="block text-right font-mono text-[12.5px] tabular-nums">
            {line.cost == null ? '—' : formatMoney(line.cost)}
          </span>
        ) : (
          <QuoteNumberCell
            ariaLabel={`Costo de ${label}`}
            nav={{ row, col: QUOTE_COL.cost }}
            value={line.cost}
            onChange={(n) => onPatch({ cost: n })}
            onClear={() => onPatch({ cost: null })}
          />
        )}
      </td>

      {local ? (
        <>
          {logistics}
          {box}
          <QuoteComputedCell value={view.subtotal} field="subtotal" />
          <QuoteComputedCell value={view.total} field="total" />
        </>
      ) : (
        <>
          <QuoteComputedCell value={view.costWithFactor} field="cost-factor" />
          {logistics}
          {box}
          <QuoteComputedCell value={view.total} field="total" />
        </>
      )}

      {!readOnly && (
        <td className="w-10 px-1 py-1 align-top">
          <button
            type="button"
            onClick={onDelete}
            aria-label={`Borrar ${label}`}
            title="Borrar la línea"
            className="flex h-8 w-8 items-center justify-center rounded-md text-(--color-ink-faint) outline-none hover:bg-(--color-paper-soft) hover:text-(--color-rust-ink) focus-visible:ring-2 focus-visible:ring-(--color-copper)"
          >
            <Trash2 size={14} aria-hidden />
          </button>
        </td>
      )}
    </tr>
  )
}
