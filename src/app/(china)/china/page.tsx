import { redirect } from 'next/navigation'
import { PageHeader } from '@/components/ui/ui'
import { FilterShell } from '@/components/ui/filters'
import { PaginationBar } from '@/components/ui/pagination'
import {
  UnitsEmptyState,
  UnitsFilteredEmpty,
  UnitsScreen,
} from '@/features/china/components/hoja'
import { buildChinaFilterGroups } from '@/features/china/lib/china-filters'
import { getChinaFilterOptions } from '@/features/china/lib/china-filter-options'
import { getChinaPermissions } from '@/features/china/queries/china-permissions'
import { getChinaUnitsData } from '@/features/china/queries/china-units'
import type { FilterSearchParams } from '@/lib/filter-params'

export const dynamic = 'force-dynamic'

/** `?page=` → entero ≥ 1; cualquier basura cae a la primera página. */
function parsePage(raw: string | undefined): number {
  const n = Number.parseInt(raw ?? '', 10)
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 100_000) : 1
}

/**
 * «Unidades»: la hoja de unidades China (docs/flujos-por-origen.md §2.7). El gate de entrada es el
 * del layout (`china.unit.read`); acá no se repite.
 *
 * Los filtros viven en la URL (nuqs + `FilterShell`): `searchParams` es la única fuente de verdad,
 * así que filtrar por fase, contenedor, cliente o modelo sobrevive a recargar y a compartir el
 * enlace. La selección para mover por lote sólo se ofrece con `china.unit.advance`.
 *
 * Tres vacíos, y la diferencia importa: **nada cargado** (la guía de arranque: flujo y venta), **un
 * filtro que no dejó nada** (quitar filtros) y una página más allá del final (vuelve a la primera).
 */
export default async function ChinaPage({
  searchParams,
}: {
  searchParams: Promise<FilterSearchParams>
}) {
  const sp = await searchParams
  const page = parsePage(sp['page'])

  const [permissions, data] = await Promise.all([
    getChinaPermissions(),
    getChinaUnitsData(sp, page),
  ])

  // Una página más allá del final (un enlace viejo, un filtro que ahora deja menos): vuelve a la
  // primera en vez de mostrar un vacío engañoso.
  if (page > 1 && data.units.length === 0 && data.hasAnyUnit) {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(sp)) {
      if (value && key !== 'page') {
        params.set(key, value)
      }
    }
    const qs = params.toString()
    redirect(qs ? `/china?${qs}` : '/china')
  }

  const header = (
    <PageHeader
      kicker="China"
      title="Unidades"
      subtitle="Cada unidad vendida en una cotización China, fase por fase."
    />
  )

  if (!data.hasAnyUnit) {
    return (
      <div className="space-y-6">
        {header}
        <UnitsEmptyState permissions={permissions} />
      </div>
    )
  }

  return (
    <div className="min-w-0 space-y-6">
      {header}

      <FilterShell
        storageKey="china"
        searchPlaceholder="Buscar por modelo, cliente o VIN…"
        groups={buildChinaFilterGroups(getChinaFilterOptions(data.states))}
      >
        {data.units.length === 0 ? (
          <UnitsFilteredEmpty />
        ) : (
          <>
            <UnitsScreen
              units={data.units}
              states={data.states}
              canAdvance={permissions.canAdvance}
            />
            <PaginationBar
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              searchParams={sp}
              basePath="/china"
            />
          </>
        )}
      </FilterShell>
    </div>
  )
}
