'use client'

import { useEffect } from 'react'
import { markVisited, type VisitedKind } from '@/lib/visited-store'

/**
 * Marca un ítem como visitado al montar. Es para las páginas de detalle, que
 * son Server Components y no pueden tocar `localStorage` por su cuenta.
 *
 * Los listados no lo necesitan: marcan en el handler que abre el drawer. Esto
 * cubre la otra puerta de entrada — llegar por link directo, notificación o
 * enlace del dashboard sin pasar por la grilla.
 */
export function MarkVisited({ kind, id }: { kind: VisitedKind; id: string }) {
  useEffect(() => {
    markVisited(kind, id)
  }, [kind, id])

  return null
}
