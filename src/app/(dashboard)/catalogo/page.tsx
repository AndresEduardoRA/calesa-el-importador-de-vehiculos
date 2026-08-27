import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { PageHeader } from '@/components/ui/ui'
import { FilterShell } from '@/components/ui/filters'
import { PaginationBar } from '@/components/ui/pagination'
import { CatalogoTabs } from '@/features/catalogo/components/catalogo-tabs'
import { ChinaCatalogClient } from '@/features/catalogo/components/china-catalog-client'
import { OfficeCatalogClient } from '@/features/catalogo/components/office-catalog-client'
import { getCatalogCategories } from '@/features/catalogo/queries/catalog-categories'
import {
  buildChinaFilterGroups,
  buildOfficeFilterGroups,
  CATALOG_FILTER_PARAMS,
} from '@/features/catalogo/lib/catalog-filters'
import {
  getOfficeVehicles,
  OFFICE_VEHICLES_PAGE_SIZE,
} from '@/features/catalogo/queries/office-vehicles'
import { isQuotingReady } from '@/features/cotizaciones/queries/new-quote'
import {
  asCatalogOrigin,
  isOfficeStatus,
  type OfficeStatus,
} from '@/features/catalogo/types'

export const dynamic = 'force-dynamic'

/**
 * Catálogo, con los dos orígenes que el nav ya ofrecía y que hasta ahora
 * daban 404: `?origen=oficina` (vehículos en plaza, listos para vender) y
 * `?origen=china` (vehículos por importar).
 *
 * Server Component delgado: resuelve el gate, lee los `searchParams` y baja
 * todo por props. Solo el catálogo Oficina se consulta aquí; el de China lo
 * pide su componente cliente, que reutiliza el fetcher paginado que ya existe
 * en `features/cotizaciones/china`.
 */
export default async function CatalogoPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const sp = await searchParams
  const origen = asCatalogOrigin(sp.origen)
  const q = sp.q?.trim() ?? ''

  await requireProfile()
  const { role } = await getPerspective()
  const canManage = role === 'admin' || role === 'owner'
  // Global, no por origen: hoy el cotizador entero se cae si falta la
  // configuración de CUALQUIERA de los tres orígenes (ver isQuotingReady).
  const quoteReady = await isQuotingReady()

  const header = (
    <>
      <PageHeader
        kicker="Catálogo"
        title={origen === 'china' ? 'Catálogo China' : 'Vehículos en oficina'}
        subtitle={
          origen === 'china'
            ? 'Vehículos disponibles para importar desde China.'
            : 'Vehículos que ya están en oficina, listos para vender.'
        }
      />
      <CatalogoTabs active={origen} />
    </>
  )

  if (origen === 'china') {
    const categories = await getCatalogCategories()
    const categoryId = sp[CATALOG_FILTER_PARAMS.category] ?? ''
    return (
      <div className="section space-y-6">
        {header}
        <FilterShell
          storageKey="catalogo-china"
          searchPlaceholder="Buscar por descripción o modelo…"
          groups={buildChinaFilterGroups(categories)}
        >
          <ChinaCatalogClient
            categories={categories}
            q={q}
            categoryId={categoryId}
            canManage={canManage}
            quoteReady={quoteReady}
          />
        </FilterShell>
      </div>
    )
  }

  const page = Math.max(1, parseInt(sp.page ?? '1', 10) || 1)
  const status: OfficeStatus | undefined = isOfficeStatus(sp.estado)
    ? sp.estado
    : undefined

  // Admin/owner ven también las fichas despublicadas: son quienes las publican.
  const { rows, total } = await getOfficeVehicles({
    q,
    ...(status ? { status } : {}),
    page,
    includeInactive: canManage,
  })

  return (
    <div className="section space-y-6">
      {header}
      <FilterShell
        storageKey="catalogo-oficina"
        searchPlaceholder="Buscar por marca, modelo o título…"
        groups={buildOfficeFilterGroups()}
      >
        <OfficeCatalogClient
          rows={rows}
          canManage={canManage}
          quoteReady={quoteReady}
        />
        <PaginationBar
          page={page}
          pageSize={OFFICE_VEHICLES_PAGE_SIZE}
          total={total}
          searchParams={sp}
          basePath="/catalogo"
        />
      </FilterShell>
    </div>
  )
}
