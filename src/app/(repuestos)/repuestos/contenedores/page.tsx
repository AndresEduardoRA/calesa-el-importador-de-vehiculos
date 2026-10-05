import { redirect } from 'next/navigation'
import { Container } from 'lucide-react'
import { EmptyState, PageHeader } from '@/components/ui/ui'
import { FilterShell } from '@/components/ui/filters'
import { PaginationBar } from '@/components/ui/pagination'
import { ContainersFilteredEmpty } from '@/features/repuestos/components/contenedores/containers-filtered-empty'
import { ContainersScreen } from '@/features/repuestos/components/contenedores/containers-screen'
import {
  buildContainerFilterGroups,
  hasContainerFilters,
  parseContainerFilters,
} from '@/features/repuestos/lib/containers'
import { getContainersData } from '@/features/repuestos/queries/containers'
import { getPartsPermissions } from '@/features/repuestos/queries/parts-permissions'
import type { FilterSearchParams } from '@/lib/filter-params'

export const dynamic = 'force-dynamic'

/** `?page=` → entero ≥ 1; cualquier basura cae a la primera página. */
function parsePage(raw: string | undefined): number {
  const n = Number.parseInt(raw ?? '', 10)
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 100_000) : 1
}

/**
 * «Contenedores»: la hoja «llegada de repuestos marítima» (B8): los repuestos
 * agrupados por número de contenedor, con su salida y su llegada estimada, y
 * «Marcar llegó», que mueve por lote los que llegaron a la fase que se elige. El
 * gate de entrada es el del layout (`parts.project.read`); mover pide
 * `parts.item.advance`.
 *
 * Por defecto se ven los contenedores con algún repuesto en una fase que **no** es
 * final; con `?terminados=1` vuelven los que ya terminaron y con `?fase=` se mira
 * una fase puntual. Los filtros viven en la URL.
 */
export default async function ContenedoresPage({
  searchParams,
}: {
  searchParams: Promise<FilterSearchParams>
}) {
  const sp = await searchParams
  const page = parsePage(sp['page'])
  const filters = parseContainerFilters(sp)

  const [permissions, data] = await Promise.all([
    getPartsPermissions(),
    getContainersData(sp, page),
  ])

  // Una página más allá del final: vuelve a la primera en vez de un vacío engañoso.
  if (page > 1 && data.groups.length === 0 && data.total === 0) {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(sp)) {
      if (value && key !== 'page') {
        params.set(key, value)
      }
    }
    const qs = params.toString()
    redirect(qs ? `/repuestos/contenedores?${qs}` : '/repuestos/contenedores')
  }

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        kicker="Repuestos"
        title="Contenedores"
        subtitle="Llegada marítima: los repuestos de cada contenedor, con su salida y su llegada estimada."
      />

      <FilterShell
        storageKey="repuestos-contenedores"
        searchPlaceholder="Buscar por número de contenedor…"
        groups={buildContainerFilterGroups(
          data.states.map((s) => ({
            value: s.id,
            label: s.isActive ? s.name : `${s.name} (jubilada)`,
            color: s.color,
          })),
        )}
      >
        {data.groups.length === 0 ? (
          hasContainerFilters(filters) ? (
            <ContainersFilteredEmpty />
          ) : (
            <EmptyState
              icon={<Container size={32} />}
              title="No hay contenedores pendientes"
              description="Un repuesto aparece acá cuando tiene un número de contenedor y todavía no terminó su recorrido. El número se carga en la hoja del proyecto."
            />
          )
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
            <ContainersScreen
              groups={data.groups}
              states={data.states}
              transitions={data.transitions}
              canAdvance={permissions.canAdvanceItems}
              canEdit={permissions.canWriteProject}
            />
            <PaginationBar
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              searchParams={sp}
              basePath="/repuestos/contenedores"
            />
          </>
        )}
      </FilterShell>
    </div>
  )
}
