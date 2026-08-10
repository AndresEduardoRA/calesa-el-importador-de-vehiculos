'use client'

import { useState } from 'react'
import type { RangeFilterField } from '@/components/ui/filters/types'

/**
 * Rango numérico abierto. Se confirma al salir del campo o con Enter — no en
 * cada tecla, para no navegar por cada dígito escrito.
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

  return (
    <div className="flex items-center gap-2">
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
        className="input py-1.5 text-sm"
      />
      <span className="text-xs text-(--color-ink-faint)">—</span>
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
        className="input py-1.5 text-sm"
      />
    </div>
  )
}
