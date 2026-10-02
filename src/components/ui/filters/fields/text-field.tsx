'use client'

import { useState } from 'react'
import type { TextFilterField } from '@/components/ui/filters/types'

/**
 * Texto libre de un solo valor. Se confirma al salir del campo o con Enter —no
 * en cada tecla— y el padre lo remonta (vía `key`) cuando el param cambia desde
 * fuera (chip removido, "Limpiar filtros"), así el input nunca queda
 * desincronizado.
 */
export function TextField({
  field,
  value,
  onCommit,
}: {
  field: TextFilterField
  value: string
  onCommit: (next: string | null) => void
}) {
  const [local, setLocal] = useState(value)

  const commit = () => {
    const next = local.trim()
    if (next === value.trim()) {
      return
    }
    onCommit(next || null)
  }

  return (
    <input
      type="text"
      value={local}
      placeholder={field.placeholder ?? 'Contiene…'}
      onChange={(e) => setLocal(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          commit()
        }
      }}
      aria-label={field.label}
      className="input py-1.5 text-sm"
    />
  )
}
