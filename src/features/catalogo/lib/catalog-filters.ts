/**
 * Esquema declarativo del panel de filtros de `/vehiculos`, uno por origen.
 * Puro: cada builder recibe lo que la página ya cargó y devuelve la
 * descripción que consume `FilterShell` — el mismo patrón que
 * `vehiculos/lib/vehicles-filters.ts`.
 *
 * `CATALOG_FILTER_PARAMS` es la única fuente de verdad de los nombres de
 * param. `status` reusa el `estado` de siempre; `category` es nuevo y no
 * choca con `origen`/`q`/`page`.
 */

import type { FilterGroupDef } from '@/components/ui/filters/types'
import type { CatalogCategory } from '@/types/database'

export const CATALOG_FILTER_PARAMS = {
  status: 'estado',
  category: 'categoria',
} as const

export function buildOfficeFilterGroups(): FilterGroupDef[] {
  return [
    {
      id: 'estado',
      label: 'Estado',
      defaultOpen: true,
      fields: [
        {
          kind: 'single',
          label: 'Estado',
          param: CATALOG_FILTER_PARAMS.status,
          options: [
            { value: 'available', label: 'Disponible' },
            { value: 'reserved', label: 'Reservado' },
            { value: 'sold', label: 'Vendido' },
            { value: 'withdrawn', label: 'Retirado' },
          ],
        },
      ],
    },
  ]
}

export function buildChinaFilterGroups(
  categories: CatalogCategory[],
): FilterGroupDef[] {
  if (categories.length === 0) {
    return []
  }
  return [
    {
      id: 'categoria',
      label: 'Categoría',
      defaultOpen: true,
      fields: [
        {
          kind: 'single',
          label: 'Categoría',
          param: CATALOG_FILTER_PARAMS.category,
          options: categories.map((c) => ({ value: c.id, label: c.name })),
        },
      ],
    },
  ]
}
