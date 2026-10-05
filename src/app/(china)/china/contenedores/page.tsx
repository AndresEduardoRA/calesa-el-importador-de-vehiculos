import { redirect } from 'next/navigation'
import { Container } from 'lucide-react'
import { EmptyState, PageHeader } from '@/components/ui/ui'
import { FilterShell } from '@/components/ui/filters'
import { PaginationBar } from '@/components/ui/pagination'
import { getFlowTransportOptions } from '@/features/configuracion/queries/flow-transport'
import {
  ContainersFilteredEmpty,
  ContainersScreen,
} from '@/features/china/components/contenedores'
import {
  buildContainerFilterGroups,
  hasContainerFilters,
  parseContainerFilters,
} from '@/features/china/lib/containers'
import { getChinaContainersData } from '@/features/china/queries/china-containers'
import { getChinaPermissions } from '@/features/china/queries/china-permissions'
import type { FilterSearchParams } from '@/lib/filter-params'

export const dynamic = 'force-dynamic'

/** `?page=` → entero ≥ 1; cualquier basura cae a la primera página. */
function parsePage(raw: string | undefined): number {
  const n = Number.parseInt(raw ?? '', 10)
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 100_000) : 1
}

/**
 * «Contenedores»: las unidades China agrupadas por contenedor, con su salida y su llegada estimada
 * (docs/flujos-por-origen.md §2.3, §2.7). El gate de entrada es el del layout (`china.unit.read`);
 * editar el transporte de un contenedor pide además `china.unit.write` y «Marcar llegó»,
 * `china.unit.advance`.
 *
 * Por defecto se ven los contenedores con alguna unidad en una fase que **no** es final; con
 * `?terminados=1` vuelven los que ya terminaron y con `?fase=` se mira una fase puntual. Los
 * filtros viven en la URL.
 */
export default async function ContenedoresPage({
  searchParams,
}: {
  searchParams: Promise<FilterSearchParams>
}) {
  const sp = await searchParams
  const page = parsePage(sp['page'])
  const filters = parseContainerFilters(sp)

  const permissions = await getChinaPermissions()
  // El layout ya exige `china.unit.read`: quien llega acá lee. Editar pide además escribir.
  const canEdit = permissions.canWrite
  const [data, offer] = await Promise.all([
    getChinaContainersData(sp, page),
    canEdit ? getFlowTransportOptions('china') : Promise.resolve(null),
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
    redirect(qs ? `/china/contenedores?${qs}` : '/china/contenedores')
  }

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        kicker="China"
        title="Contenedores"
        subtitle="Las unidades de cada contenedor, con su salida y su llegada estimada."
      />

      <FilterShell
        storageKey="china-contenedores"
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
              description="Una unidad aparece acá cuando tiene un número de contenedor y todavía no terminó su recorrido. El número se carga en el transporte de la unidad."
            />
          )
        ) : (
          <>
            {data.unitsTruncated && (
              <p
                role="status"
                className="m-0 rounded-lg border border-(--color-line) bg-(--color-paper-soft) px-3 py-2 text-[12.5px] text-(--color-ink-soft)"
              >
                Esta página trae más unidades de las que se pueden mostrar de
                una vez: afiná los filtros para ver el resto.
              </p>
            )}
            <ContainersScreen
              groups={data.groups}
              states={data.states}
              transitions={data.transitions}
              canAdvance={permissions.canAdvance}
              canEdit={canEdit}
              offer={offer}
            />
            <PaginationBar
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              searchParams={sp}
              basePath="/china/contenedores"
            />
          </>
        )}
      </FilterShell>
    </div>
  )
}
