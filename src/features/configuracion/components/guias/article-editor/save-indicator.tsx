'use client'

import { Loader2 } from 'lucide-react'

interface SaveIndicatorProps {
  saving: boolean
  error: string | null
  dirty: boolean
  /** `true` en edición (`article != null`), `false` en el alta. */
  isEditing: boolean
}

/**
 * Indicador de guardado del encabezado: lee `saving`/`error`/`dirty` y no
 * escribe nada — ningún `setInterval`, a diferencia del "Guardado hace 5 s"
 * del mockup (`guias-plan.md` §4.e, decisión 2: Guardar sigue sacando del
 * editor, así que ese estado nunca es alcanzable acá).
 */
export function SaveIndicator({
  saving,
  error,
  dirty,
  isEditing,
}: SaveIndicatorProps) {
  if (saving) {
    return (
      <span className="flex items-center gap-1.5 font-mono text-xs text-(--color-ink-faint)">
        <Loader2 size={12} className="animate-spin" />
        Guardando…
      </span>
    )
  }

  if (error != null) {
    return (
      <span className="font-mono text-xs text-(--color-rust-ink)">
        No se guardó
      </span>
    )
  }

  if (dirty) {
    return (
      <span className="flex items-center gap-1.5 font-mono text-xs text-(--color-amber-ink)">
        <span
          aria-hidden
          className="size-1.5 rounded-full bg-(--color-amber)"
        />
        Cambios sin guardar
      </span>
    )
  }

  return (
    <span className="font-mono text-xs text-(--color-ink-faint)">
      {isEditing ? 'Sin cambios' : 'Sin guardar todavía'}
    </span>
  )
}
