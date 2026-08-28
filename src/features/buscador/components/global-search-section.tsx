'use client'

import type { GlobalSearchSection as Section } from '@/features/buscador/types'

/**
 * Una sección del panel: label + filas, o su ausencia. Sin lógica de dominio
 * — recibe ya resueltos el render de cada fila y el id de cada una.
 *
 * Reglas de render (docs/buscador-global.md §8.1, §6.1):
 * - `section.failed` → mensaje técnico de ESA sección. Nunca "hay resultados
 *   que no podés ver": es un fallo de infraestructura, no de alcance.
 * - No falló y, tras excluir `excludeId` (la entidad ya promovida arriba, si
 *   la hay), quedan 0 items → no se renderiza nada. Sin "0 resultados": una
 *   sección vacía por recorte y una vacía porque no hay nada tienen que ser
 *   indistinguibles, y no aparecer es la forma más simple de lograrlo.
 * - Si quedan items → encabezado (solo el label, sin número) + filas.
 */
export function GlobalSearchSection<T extends { id: string }>({
  label,
  section,
  excludeId,
  activeRowId,
  rowIdOf,
  renderRow,
}: {
  label: string
  section: Section<T>
  excludeId?: string | null
  activeRowId: string | null
  rowIdOf: (item: T) => string
  renderRow: (item: T, active: boolean) => React.ReactNode
}) {
  if (section.failed) {
    return (
      <div className="px-3 py-2">
        <p className="mb-1 text-xs font-medium uppercase text-(--color-ink-faint)">
          {label}
        </p>
        <p className="text-xs text-(--color-ink-faint)">
          No se pudo consultar {label.toLowerCase()} en este momento.
        </p>
      </div>
    )
  }

  const items = section.items.filter((item) => item.id !== excludeId)
  if (items.length === 0) {
    return null
  }

  return (
    <div className="px-1 py-2">
      <p className="mb-1 px-2 text-xs font-medium uppercase text-(--color-ink-faint)">
        {label}
      </p>
      <div>
        {items.map((item) => (
          <div key={item.id}>
            {renderRow(item, rowIdOf(item) === activeRowId)}
          </div>
        ))}
      </div>
    </div>
  )
}
