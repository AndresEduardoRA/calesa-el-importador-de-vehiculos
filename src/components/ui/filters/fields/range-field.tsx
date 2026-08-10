'use client'

import { useState } from 'react'
import { cn } from '@/lib/utils'
import type { RangeFilterField } from '@/components/ui/filters/types'

/**
 * Rango numérico abierto, como un único control: dos campos sin borde propio
 * dentro de una caja `.input`, separados por un guion. Se confirma al salir del
 * campo o con Enter — no en cada tecla, para no navegar por cada dígito.
 *
 * El padre lo remonta (vía `key`) cuando los params cambian desde fuera
 * (chip removido, "Limpiar filtros"), así el input nunca queda desincronizado.
 */
export function RangeField({
  field,
  min,
  max,
  onCommit,
}: {
  field: RangeFilterField
  min: string
  max: string
  onCommit: (entries: { param: string; value: string | null }[]) => void
}) {
  const [localMin, setLocalMin] = useState(min)
  const [localMax, setLocalMax] = useState(max)

  const commit = () => {
    if (localMin === min && localMax === max) {
      return
    }
    onCommit([
      { param: field.minParam, value: localMin.trim() || null },
      { param: field.maxParam, value: localMax.trim() || null },
    ])
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      commit()
    }
  }

  const inputCls =
    'min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-(--color-ink-faint) [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none'

  return (
    <div
      className={cn(
        'input flex items-center gap-1.5 px-2.5 py-1.5',
        'focus-within:border-(--color-brand-500) focus-within:shadow-(--shadow-focus-ring)',
      )}
    >
      {field.unit && (
        <span className="shrink-0 text-xs text-(--color-ink-faint)">
          {field.unit}
        </span>
      )}
      <input
        type="number"
        inputMode="numeric"
        value={localMin}
        step={field.step}
        placeholder={field.placeholderMin ?? 'Mín.'}
        onChange={(e) => setLocalMin(e.target.value)}
        onBlur={commit}
        onKeyDown={handleKeyDown}
        aria-label={`${field.label} — mínimo`}
        className={inputCls}
      />
      <span aria-hidden className="shrink-0 text-(--color-ink-faint)">
        –
      </span>
      {field.unit && (
        <span className="shrink-0 text-xs text-(--color-ink-faint)">
          {field.unit}
        </span>
      )}
      <input
        type="number"
        inputMode="numeric"
        value={localMax}
        step={field.step}
        placeholder={field.placeholderMax ?? 'Máx.'}
        onChange={(e) => setLocalMax(e.target.value)}
        onBlur={commit}
        onKeyDown={handleKeyDown}
        aria-label={`${field.label} — máximo`}
        className={inputCls}
      />
    </div>
  )
}
