'use client'

import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import {
  slugify,
  uniqueSlug,
} from '@/features/cotizaciones/lib/card-templates/ids'
import {
  addColumnToDefinition,
  removeColumnFromDefinition,
} from '@/features/cotizaciones/lib/card-templates/columns'
import type { QuoteCardDefinition } from '@/features/share/quote-card-definition'

/**
 * Columnas del `<colgroup>`. Σ width siempre tiene que dar `definition.width`
 * (960 en v1) — agregar o quitar una columna es la única operación de este
 * panel donde el ancho SALE de otra columna, nunca aparece o desaparece solo
 * (docs/plantillas-cotizacion.md §8.3 punto 5).
 */
export function CardTemplateColumnsPanel({
  definition,
  onChange,
}: {
  definition: QuoteCardDefinition
  onChange: (next: QuoteCardDefinition) => void
}) {
  const [label, setLabel] = useState('')
  const [width, setWidth] = useState(80)
  const [afterColumnId, setAfterColumnId] = useState<string>('__end__')
  const [sourceColumnId, setSourceColumnId] = useState(
    definition.columns[definition.columns.length - 1]?.id ?? '',
  )
  const [removeAbsorbId, setRemoveAbsorbId] = useState<Record<string, string>>(
    {},
  )

  const sum = definition.columns.reduce((acc, c) => acc + c.width, 0)
  const sourceCol = definition.columns.find((c) => c.id === sourceColumnId)
  const wouldBeInvalid = !sourceCol || sourceCol.width - width <= 0

  function updateWidth(id: string, next: number) {
    onChange({
      ...definition,
      columns: definition.columns.map((c) =>
        c.id === id ? { ...c, width: next } : c,
      ),
    })
  }

  function updateLabel(id: string, next: string) {
    onChange({
      ...definition,
      columns: definition.columns.map((c) =>
        c.id === id ? { ...c, label: next } : c,
      ),
    })
  }

  function addColumn() {
    const trimmed = label.trim()
    if (!trimmed || wouldBeInvalid) {
      return
    }
    const id = uniqueSlug(trimmed, new Set(definition.columns.map((c) => c.id)))
    onChange(
      addColumnToDefinition(definition, {
        column: { id, label: trimmed, width },
        afterColumnId: afterColumnId === '__end__' ? null : afterColumnId,
        widthSourceColumnId: sourceColumnId,
      }),
    )
    setLabel('')
  }

  function removeColumn(id: string) {
    const absorbInto =
      removeAbsorbId[id] ?? definition.columns.find((c) => c.id !== id)?.id
    if (!absorbInto) {
      return
    }
    onChange(removeColumnFromDefinition(definition, id, absorbInto))
  }

  return (
    <Card className="space-y-3 p-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">Columnas</h3>
        <span
          className={
            sum === definition.width
              ? 'text-xs text-(--color-ink-faint)'
              : 'text-xs font-medium text-(--color-rust)'
          }
        >
          Σ ancho = {sum} / {definition.width}px
        </span>
      </div>

      <div className="space-y-2">
        {definition.columns.map((col) => (
          <div key={col.id} className="flex flex-wrap items-center gap-2">
            <span className="w-24 truncate font-mono text-xs text-(--color-ink-faint)">
              {col.id}
            </span>
            <input
              className="input flex-1"
              value={col.label}
              onChange={(e) => updateLabel(col.id, e.target.value)}
            />
            <input
              type="number"
              className="input w-20"
              min={1}
              value={col.width}
              onChange={(e) => updateWidth(col.id, Number(e.target.value))}
            />
            <span className="text-xs text-(--color-ink-faint)">px</span>
            {definition.columns.length > 1 && (
              <>
                <select
                  className="select"
                  value={removeAbsorbId[col.id] ?? ''}
                  onChange={(e) =>
                    setRemoveAbsorbId((prev) => ({
                      ...prev,
                      [col.id]: e.target.value,
                    }))
                  }
                  title="A qué columna pasa el ancho al quitar ésta"
                >
                  <option value="">ancho va a…</option>
                  {definition.columns
                    .filter((c) => c.id !== col.id)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm text-(--color-rust)"
                  onClick={() => removeColumn(col.id)}
                >
                  <Trash2 size={13} />
                </button>
              </>
            )}
          </div>
        ))}
      </div>

      <div className="space-y-2 border-t border-(--color-line) pt-3">
        <p className="text-xs font-medium text-(--color-ink-soft)">
          Agregar columna
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <input
            className="input flex-1"
            placeholder="Etiqueta (ej: Garantía)"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
          <span className="text-xs text-(--color-ink-faint)">
            id: {slugify(label || '…')}
          </span>
          <input
            type="number"
            className="input w-20"
            min={1}
            value={width}
            onChange={(e) => setWidth(Number(e.target.value))}
          />
          <span className="text-xs text-(--color-ink-faint)">
            px, restado de
          </span>
          <select
            className="select"
            value={sourceColumnId}
            onChange={(e) => setSourceColumnId(e.target.value)}
          >
            {definition.columns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label} ({c.width}px)
              </option>
            ))}
          </select>
          <span className="text-xs text-(--color-ink-faint)">posición</span>
          <select
            className="select"
            value={afterColumnId}
            onChange={(e) => setAfterColumnId(e.target.value)}
          >
            <option value="__end__">al final</option>
            {definition.columns.map((c) => (
              <option key={c.id} value={c.id}>
                después de {c.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={addColumn}
            disabled={!label.trim() || wouldBeInvalid}
          >
            <Plus size={13} /> Agregar
          </button>
        </div>
        {wouldBeInvalid && sourceCol && (
          <p className="text-xs text-(--color-rust)">
            {sourceCol.label} sólo tiene {sourceCol.width}px — elegí un ancho
            menor o restalo de otra columna.
          </p>
        )}
        <p className="text-xs text-(--color-ink-faint)">
          Si la columna nueva queda fuera de una celda fusionada (cabecera, nota
          del total, pie), esa fila va a marcar un hueco en «Validación» más
          abajo — se corrige extendiendo el rango de esa celda a mano.
        </p>
      </div>
    </Card>
  )
}
