import { redirect } from 'next/navigation'
import { PageHeader } from '@/components/ui/ui'
import { FilterShell } from '@/components/ui/filters'
import { PaginationBar } from '@/components/ui/pagination'
import { NewProjectButton } from '@/features/repuestos/components/pedidos/new-project-button'
import { PedidosEmptyState } from '@/features/repuestos/components/pedidos/pedidos-empty-state'
import { PedidosFilteredEmpty } from '@/features/repuestos/components/pedidos/pedidos-filtered-empty'
import { PedidosScreen } from '@/features/repuestos/components/pedidos/pedidos-screen'
import { countLoadedCatalogs } from '@/features/repuestos/lib/catalog-entries'
import {
  buildPedidosFilterGroups,
  parsePedidosFilters,
} from '@/features/repuestos/lib/pedidos-filters'
import { getPartsCatalogs } from '@/features/repuestos/queries/parts-catalogs'
import {
  canLinkChinaUnits,
  getPartsPermissions,
} from '@/features/repuestos/queries/parts-permissions'
import { getPedidosData } from '@/features/repuestos/queries/pedidos'
import { getPedidosFilterOptions } from '@/features/repuestos/queries/pedidos-filter-options'
import type { FilterSearchParams } from '@/lib/filter-params'

export const dynamic = 'force-dynamic'

/** `?page=` → entero ≥ 1; cualquier basura cae a la primera página. */
function parsePage(raw: string | undefined): number {
  const n = Number.parseInt(raw ?? '', 10)
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 100_000) : 1
}

/**
 * «Pedidos»: la hoja principal de repuestos. El gate de entrada es el del layout
 * (`parts.project.read`); acá no se repite.
 *
 * Los filtros viven en la URL (nuqs + `FilterShell`): `searchParams` es la única
 * fuente de verdad, así que filtrar por cliente o por VIN sobrevive a recargar y
 * a compartir el enlace. El alta de proyecto sólo se ofrece con
 * `parts.project.write`, y la selección para mover por lote con
 * `parts.item.advance`.
 *
 * Tres vacíos, y la diferencia importa: **nada cargado** (la guía de arranque:
 * catálogos y flujo), **un filtro que no dejó nada** (quitar filtros) y un
 * proyecto **sin repuestos todavía** (su bloque se dibuja igual).
 */
export default async function RepuestosPage({
  searchParams,
}: {
  searchParams: Promise<FilterSearchParams>
}) {
  const sp = await searchParams
  const page = parsePage(sp['page'])

  const [permissions, data, canLinkChinaUnit] = await Promise.all([
    getPartsPermissions(),
    getPedidosData(sp, page),
    canLinkChinaUnits(),
  ])

  // Una página más allá del final (un enlace viejo, un filtro que ahora deja
  // menos): vuelve a la primera en vez de mostrar un vacío engañoso.
  if (page > 1 && data.groups.length === 0 && data.hasAnyProject) {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(sp)) {
      if (value && key !== 'page') {
        params.set(key, value)
      }
    }
    const qs = params.toString()
    redirect(qs ? `/repuestos?${qs}` : '/repuestos')
  }

  const header = (
    <PageHeader
      kicker="Repuestos"
      title="Pedidos"
      subtitle="Los repuestos de cada vehículo, fase por fase."
      action={
        permissions.canWriteProject ? (
          <NewProjectButton canLinkChinaUnit={canLinkChinaUnit} />
        ) : undefined
      }
    />
  )

  if (!data.hasAnyProject) {
    const catalogs = await getPartsCatalogs(false)
    return (
      <div className="space-y-6">
        {header}
        <PedidosEmptyState
          permissions={permissions}
          loadedCatalogs={countLoadedCatalogs(catalogs)}
        />
      </div>
    )
  }

  const options = await getPedidosFilterOptions(data.states)

  return (
    <div className="min-w-0 space-y-6">
      {header}

      <FilterShell
        storageKey="repuestos"
        searchPlaceholder="Buscar por repuesto, tracking u orden de origen…"
        groups={buildPedidosFilterGroups(options)}
      >
        {data.groups.length === 0 ? (
          <PedidosFilteredEmpty
            closedHidden={!parsePedidosFilters(sp).incluirCerrados}
          />
        ) : (
          <>
            {data.itemsTruncated && (
              <p
                role="status"
                className="m-0 rounded-lg border border-(--color-line) bg-(--color-paper-soft) px-3 py-2 text-[12.5px] text-(--color-ink-soft)"
              >
                Esta página trae más repuestos de los que se pueden mostrar de
                una vez: afiná los filtros para ver el resto.
              </p>
            )}
            <PedidosScreen
              groups={data.groups}
              states={data.states}
              canAdvance={permissions.canAdvanceItems}
            />
            <PaginationBar
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              searchParams={sp}
              basePath="/repuestos"
            />
          </>
        )}
      </FilterShell>
    </div>
  )
}
