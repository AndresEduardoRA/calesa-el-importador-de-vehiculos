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
 *
 * **Su texto se oculta por debajo de `sm`** (`guias-plan.md` §7): a 390 px no
 * entra al lado del segmentado y los botones, así que el estado "Cambios sin
 * guardar" pasa a un punto sobre "Guardar" (`editor-header.tsx`) — este
 * componente solo cubre `sm` para arriba.
 */
export function SaveIndicator({
  saving,
  error,
  dirty,
  isEditing,
}: SaveIndicatorProps) {
  if (saving) {
    return (
      <span className="hidden items-center gap-1.5 font-mono text-xs text-(--color-ink-faint) sm:flex">
        <Loader2 size={12} className="animate-spin" />
        Guardando…
      </span>
    )
  }

  if (error != null) {
    return (
      <span className="hidden font-mono text-xs text-(--color-rust-ink) sm:inline">
        No se guardó
      </span>
    )
  }

  if (dirty) {
    return (
      <span className="hidden items-center gap-1.5 font-mono text-xs text-(--color-amber-ink) sm:flex">
        <span
          aria-hidden
          className="size-1.5 rounded-full bg-(--color-amber)"
        />
        Cambios sin guardar
      </span>
    )
  }

  return (
    <span className="hidden font-mono text-xs text-(--color-ink-faint) sm:inline">
      {isEditing ? 'Sin cambios' : 'Sin guardar todavía'}
    </span>
  )
}
