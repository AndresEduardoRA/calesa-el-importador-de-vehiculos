'use client'

import { flushSync } from 'react-dom'
import { formatMoney } from '../../lib/item-format'
import type {
  BlockSummary,
  DraftLine,
  LineView,
} from '../../quote/lib/quote-lines'
import type { QuoteBlock } from '../../quote/lib/quote-engine'
import type { PartCurrency } from '@/types/database'
import type { SelectOption } from '../../types'
import { useSheetGrid } from '../proyecto/use-sheet-grid'
import {
  COMPUTED_TD,
  QUOTE_COL,
  QUOTE_COL_COUNT,
  QUOTE_FOCUS_SELECTOR,
} from './quote-grid'
import { QuoteAddRow } from './quote-add-row'
import { QuoteLineRow } from './quote-line-row'

const HEAD_CELL =
  'px-2 py-2 text-left text-[10.5px] font-medium tracking-[0.08em] whitespace-nowrap uppercase'

interface Column {
  label: string
  /** Las columnas de montos van a la derecha. */
  numeric?: boolean
}

/** Las columnas de cada bloque, en el orden de la planilla «REPUESTO <vehículo>.xlsx». */
const COLUMNS: Record<QuoteBlock, Column[]> = {
  import: [
    { label: 'Repuesto' },
    { label: 'Costo', numeric: true },
    { label: 'Costo × factor', numeric: true },
    { label: 'Logística', numeric: true },
    { label: 'Tamaño de caja' },
    { label: 'Total', numeric: true },
  ],
  local: [
    { label: 'Repuesto' },
    { label: 'Costo', numeric: true },
    { label: 'Logística', numeric: true },
    { label: 'Tamaño de caja' },
    { label: 'Total', numeric: true },
    { label: 'Total + recargo', numeric: true },
  ],
}

const TITLE: Record<QuoteBlock, { title: string; hint: string }> = {
  import: {
    title: 'Importado',
    hint: 'Costo × factor + logística + caja',
  },
  local: {
    title: 'Local · en Arica o puesto en Santa Cruz',
    hint: '(Costo + logística + caja) × (1 + recargo)',
  },
}

/**
 * Un bloque de la hoja del cotizador (importado o local): su tabla, la fila de «agregar»
 * al final y el total del bloque abajo. Es **un componente para los dos bloques** porque
 * sólo cambian las columnas y la fórmula (`COLUMNS`, y el orden de celdas de la fila).
 *
 * **Teclado como en el Excel** (`useSheetGrid`, el mismo de las hojas de repuestos y de
 * compras): Tab avanza a la celda de al lado y, al terminar la fila, baja a la primera de
 * la siguiente; Enter baja por la columna; al pasar la última fila se llega a «agregar un
 * repuesto». Esc cancela la celda. Cada bloque es su propia grilla.
 *
 * **A 390 px la tabla se desplaza dentro de su contenedor** (`overflow-x-auto`), nunca la
 * página.
 */
export function QuoteBlockSheet({
  block,
  currency,
  lines,
  views,
  summary,
  readOnly,
  typeOptions,
  sizes,
  onPatch,
  onAdd,
  onDelete,
}: {
  block: QuoteBlock
  currency: PartCurrency
  /** Las líneas de ESTE bloque, con el índice que tienen en la lista completa. */
  lines: readonly DraftLine[]
  views: readonly LineView[]
  summary: BlockSummary
  readOnly: boolean
  typeOptions: readonly SelectOption[]
  sizes: readonly number[]
  onPatch: (key: string, patch: Partial<DraftLine>) => void
  onAdd: (block: QuoteBlock, description: string) => void
  onDelete: (key: string) => void
}) {
  const { containerRef, focusCell, handleKeyDown } = useSheetGrid({
    rowCount: lines.length,
    colCount: QUOTE_COL_COUNT,
    focusSelector: QUOTE_FOCUS_SELECTOR,
  })

  const columns = COLUMNS[block]
  const local = block === 'local'
  const columnCount = columns.length + (readOnly ? 0 : 1)
  // Antes de la(s) columna(s) de total del pie: la etiqueta «Total del bloque».
  const labelSpan = columns.length - (local ? 2 : 1)

  function handleAdd(description: string) {
    // La línea nueva queda al final de su bloque y su costo es la próxima celda de la
    // grilla. Se dibuja **ya** (`flushSync`) para que el foco caiga ahí al instante: con
    // quien escribe de corrido (un lector de códigos, la mano que ya va por el costo) la
    // primera cifra no puede llegar antes que el foco.
    const row = lines.length
    flushSync(() => onAdd(block, description))
    focusCell((root) =>
      root.querySelector(
        `[data-cell][data-row="${row}"][data-col="${QUOTE_COL.cost}"] button`,
      ),
    )
  }

  return (
    <section
      aria-label={`Bloque ${TITLE[block].title}`}
      data-quote-block={block}
      className="min-w-0 space-y-2"
    >
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <h2 className="m-0 text-base font-bold">{TITLE[block].title}</h2>
        <span className="text-[12px] text-(--color-ink-faint)">
          {TITLE[block].hint} · {currency}
        </span>
      </div>

      <div
        ref={containerRef}
        role="region"
        aria-label={`Líneas del bloque ${block === 'import' ? 'importado' : 'local'}`}
        onKeyDown={readOnly ? undefined : handleKeyDown}
        className="card min-w-0 p-0"
      >
        {/* `relative`: el texto `sr-only` de la última columna es `absolute`; sin un
            ancestro posicionado dentro del scroll, su caja queda afuera y ensancha la
            PÁGINA. */}
        <div className="relative overflow-x-auto">
          <table className="w-full border-collapse text-[12.5px]">
            <thead>
              <tr className="border-b border-(--color-line) bg-(--color-paper-soft) text-(--color-ink-faint)">
                {columns.map((c) => (
                  <th
                    key={c.label}
                    scope="col"
                    className={`${HEAD_CELL} ${c.numeric ? 'text-right' : ''}`}
                  >
                    {c.label}
                  </th>
                ))}
                {!readOnly && (
                  <th scope="col" className="w-10 px-1 py-2">
                    <span className="sr-only">Borrar</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {lines.map((line, row) => {
                const view = views[row]
                return view ? (
                  <QuoteLineRow
                    key={line.key}
                    line={line}
                    view={view}
                    row={row}
                    readOnly={readOnly}
                    typeOptions={typeOptions}
                    sizes={sizes}
                    onPatch={(patch) => onPatch(line.key, patch)}
                    onDelete={() => onDelete(line.key)}
                  />
                ) : null
              })}

              {lines.length === 0 && readOnly && (
                <tr>
                  <td
                    colSpan={columnCount}
                    className="px-4 py-5 text-center text-(--color-ink-soft)"
                  >
                    Este bloque no tiene líneas.
                  </td>
                </tr>
              )}

              {!readOnly && (
                <QuoteAddRow
                  block={block}
                  columnCount={columnCount}
                  onAdd={handleAdd}
                />
              )}
            </tbody>
            <tfoot>
              <tr
                className="border-t border-(--color-line) bg-(--color-paper-soft) font-semibold"
                data-quote-total-row={block}
              >
                <td colSpan={labelSpan} className="px-2 py-2 text-[12.5px]">
                  Total del bloque
                  {summary.incomplete > 0 && (
                    <span
                      data-incomplete
                      className="ml-2 font-normal text-(--color-copper-ink)"
                    >
                      · faltan montos en {summary.incomplete}{' '}
                      {summary.incomplete === 1 ? 'línea' : 'líneas'}
                    </span>
                  )}
                </td>
                {local && (
                  <td
                    className={COMPUTED_TD}
                    data-testid="quote-subtotal-local"
                  >
                    {formatMoney(summary.subtotal)}
                  </td>
                )}
                <td
                  className={COMPUTED_TD}
                  data-testid={`quote-total-${block}`}
                >
                  {formatMoney(summary.total)}
                </td>
                {!readOnly && <td />}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </section>
  )
}
