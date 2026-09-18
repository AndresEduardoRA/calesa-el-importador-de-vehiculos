'use client'

import { Plus } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import { CellEditor } from './card-template-field-controls'
import { FixedRowsPanel } from './card-template-fixed-rows-panel'
import type {
  Cell,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'
import type { CardVariableMeta } from '@/features/cotizaciones/lib/card-variables/types'

/**
 * Bloque de totales: filas (TOTAL DÓLARES, TOTAL BOLIVIANOS…) + el `aside`
 * con `rowSpan: 'block'` sobre las filas visibles (la nota del total y el
 * logo — docs/plantillas-cotizacion.md §3.1). Es donde vive «la nota» que
 * pide el enunciado.
 */
export function CardTemplateTotalsPanel({
  definition,
  variables,
  onChange,
}: {
  definition: QuoteCardDefinition
  variables: Record<string, CardVariableMeta>
  onChange: (next: QuoteCardDefinition) => void
}) {
  const aside = definition.totals.aside

  function updateAside(next: Cell[]) {
    onChange({ ...definition, totals: { ...definition.totals, aside: next } })
  }

  function addAsideCell() {
    const defaultStyle = Object.keys(definition.styles)[0] ?? 'blank'
    const cell: Cell = {
      span: [definition.columns[0]!.id, definition.columns[0]!.id],
      rowSpan: 'block',
      style: defaultStyle,
      content: { kind: 'text', text: '' },
    }
    updateAside([...aside, cell])
  }

  return (
    <div className="space-y-4">
      <FixedRowsPanel
        title="Totales — filas"
        description="TOTAL DÓLARES, TOTAL BOLIVIANOS y variantes (ej. el boliviano oficial de Oficina)."
        definition={definition}
        rows={definition.totals.rows}
        variables={variables}
        onChange={(rows) =>
          onChange({ ...definition, totals: { ...definition.totals, rows } })
        }
      />

      <Card className="space-y-3 p-4">
        <h3 className="text-sm font-semibold">Totales — nota y logo (aside)</h3>
        <p className="text-xs text-(--color-ink-faint)">
          Se emiten una sola vez, cubriendo todas las filas visibles del bloque
          de totales (rowSpan). Acá vive la nota del total (ej. «Todo con
          papeles, fuera de Aduana…») y el logo.
        </p>
        <div className="space-y-2">
          {aside.map((cell, i) => (
            <CellEditor
              key={i}
              cell={cell}
              definition={definition}
              variables={variables}
              onChange={(next) => {
                const copy = [...aside]
                copy[i] = next
                updateAside(copy)
              }}
              onRemove={() => updateAside(aside.filter((_, x) => x !== i))}
            />
          ))}
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={addAsideCell}
        >
          <Plus size={13} /> Agregar celda
        </button>
      </Card>
    </div>
  )
}
