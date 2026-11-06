import Link from 'next/link'
import { Car, Trash2 } from 'lucide-react'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import { PageHeader, EmptyState } from '@/components/ui/ui'
import { FilterShell } from '@/components/ui/filters'
import { PaginationBar } from '@/components/ui/pagination'
import {
  VehiclesListClient,
  UsaNewVehicleInfoModal,
} from '@/features/vehiculos/components/vehicle-list'
import { buildVehicleFilterGroups } from '@/features/vehiculos/lib/vehicles-filters'
import { getVehicleFilterOptions } from '@/features/vehiculos/queries/vehicle-filter-options'
import {
  getVehiclesListData,
  VEHICLES_LIST_PAGE_SIZE,
} from '@/features/vehiculos/queries/vehicles-list'
import { CatalogoTabs } from '@/features/catalogo/components/catalogo-tabs'
import { ChinaCatalogClient } from '@/features/catalogo/components/china-catalog-client'
import { DealerCatalogClient } from '@/features/catalogo/components/dealer-catalog-client'
import { OfficeCatalogClient } from '@/features/catalogo/components/office-catalog-client'
import { NewVehicleButton } from '@/features/catalogo/components/new-vehicle-button'
import { getCatalogCategories } from '@/features/catalogo/queries/catalog-categories'
import { getCatalogFilterOptions } from '@/features/catalogo/queries/catalog-filter-options'
import {
  buildChinaFilterGroups,
  buildDealerFilterGroups,
  buildOfficeFilterGroups,
  parseChinaFilters,
  parseDealerFilters,
} from '@/features/catalogo/lib/catalog-filters'
import { getDealerFilterOptions } from '@/features/catalogo/queries/dealer-filter-options'
import { getDealerVehicle } from '@/features/catalogo/queries/dealer-vehicles'
import {
  getOfficeVehicles,
  OFFICE_VEHICLES_PAGE_SIZE,
} from '@/features/catalogo/queries/office-vehicles'
import {
  asCatalogOrigin,
  asDealerStatus,
  asDealerType,
  isOfficeStatus,
  type OfficeStatus,
} from '@/features/catalogo/types'
import { getWebShowcaseSwitches } from '@/features/configuracion/queries/web-showcase'
import { displayDefaultsFor } from '@/features/configuracion/lib/quote-settings'
import { getQuoteDisplaySettings } from '@/features/cotizaciones/queries/quotes-list'
import { isQuotingReady } from '@/features/cotizaciones/queries/new-quote'
import type { FilterSearchParams } from '@/lib/filter-params'

export const dynamic = 'force-dynamic'

/**
 * Inventario con cuatro orígenes conmutados por `?origen=`: `usa` (default,
 * `public.vehicles`, subasta Copart) es esta feature; `china`, `oficina` y
 * `dealer` vienen de `features/catalogo` (ver ese README). Server Component delgado:
 * resuelve el gate, lee los `searchParams` y baja todo por props — cada rama
 * pide solo lo que su origen necesita, no las tres en paralelo.
 */
export default async function VehiculosPage({
  searchParams,
}: {
  searchParams: Promise<FilterSearchParams>
}) {
  const sp = await searchParams
  const origen = asCatalogOrigin(sp.origen)
  const q = sp.q?.trim() ?? ''

  const profile = await requireProfile()
  const { role } = await getPerspective()
  const canManage = role === 'admin' || role === 'owner'
  // El tab Vitrina del drawer: su propia clave, no `canManage`.
  const canPublish = (await getEffectivePermissions()).has(
    'vehicles.showcase.write',
  )
  // Global, no por origen: hoy el cotizador entero se cae si falta la
  // configuración de CUALQUIERA de los tres orígenes (ver isQuotingReady).
  const quoteReady = await isQuotingReady()

  // Mismo conmutador de tabs en los cuatro orígenes, con el enlace a la
  // papelera al lado: visible para todos los roles (la RLS de
  // `trash_batches` ya acota qué ve un asesor vs. admin/owner). El origen dealer
  // no lo lleva: una ficha dealer no va a la papelera, se archiva
  // (docs/catalogo-dealer.md §1.2).
  const toolbarTop = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <CatalogoTabs key="catalogo-tabs" active={origen} />
      {origen !== 'dealer' && (
        <Link
          href="/vehiculos/papelera"
          className="btn btn-ghost btn-sm gap-1.5"
        >
          <Trash2 size={14} /> Papelera
        </Link>
      )}
    </div>
  )

  if (origen === 'dealer') {
    // La ficha del drawer se lee por id y no de la lista: `?dvid=` abre aunque
    // esté fuera de la primera página. Un error de lectura no es «no existe».
    const dvid = sp.dvid?.trim() ?? ''
    let detail = null
    let detailFailed = false
    if (dvid) {
      try {
        detail = await getDealerVehicle(dvid)
      } catch {
        detailFailed = true
      }
    }
    // Las opciones de los filtros de texto (null = no se pudieron leer: el panel sale sin esos grupos y esos filtros no se
    // aplican) y el modo de cambio de las cotizaciones que se listan en la pestaña Cotizaciones del drawer.
    const [facets, displaySettings] = await Promise.all([
      getDealerFilterOptions(),
      getQuoteDisplaySettings(),
    ])
    const dealerExchangeMode = displayDefaultsFor(
      displaySettings.defaults,
      'dealer',
    ).exchangeMode
    // Se resuelven en el servidor, dentro de la consulta por cursor; lo inválido se descarta acá y no llega a la RPC.
    const dealerFilters = parseDealerFilters(sp, facets)
    return (
      <div className="section space-y-6">
        <PageHeader
          kicker="Vehículos"
          title="Vehículos Dealer"
          subtitle="Autos de dealers de EEUU para cotizar la compra directa."
        />
        <FilterShell
          storageKey="catalogo-dealer"
          searchPlaceholder="Buscar por título, marca, modelo, VIN o dealer…"
          groups={buildDealerFilterGroups(facets, dealerFilters.priceCondition)}
          toolbarTop={toolbarTop}
          {...(canManage ? { searchTrailing: <NewVehicleButton /> } : {})}
        >
          <DealerCatalogClient
            q={q}
            status={asDealerStatus(sp.estado)}
            type={asDealerType(sp.tipo)}
            filters={dealerFilters}
            canManage={canManage}
            quoteReady={quoteReady}
            detail={detail}
            missingId={dvid && !detail && !detailFailed ? dvid : null}
            detailFailed={detailFailed}
            quotes={{
              exchangeMode: dealerExchangeMode,
              currentUserId: profile.id,
              currentUserRole: role,
              advisor: {
                name: profile.full_name ?? null,
                phone: profile.phone ?? null,
              },
            }}
          />
        </FilterShell>
      </div>
    )
  }

  if (origen === 'china') {
    const [categories, filterOptions, showcase] = await Promise.all([
      getCatalogCategories(),
      getCatalogFilterOptions(),
      getWebShowcaseSwitches(),
    ])
    const filters = parseChinaFilters(sp)
    return (
      <div className="section space-y-6">
        <PageHeader
          kicker="Vehículos"
          title="Vehículos China"
          subtitle="Disponibles para importar desde China."
        />
        <FilterShell
          storageKey="catalogo-china"
          searchPlaceholder="Buscar por descripción o modelo…"
          groups={buildChinaFilterGroups(categories, filterOptions.brands)}
          toolbarTop={toolbarTop}
          {...(canManage ? { searchTrailing: <NewVehicleButton /> } : {})}
        >
          <ChinaCatalogClient
            categories={categories}
            q={q}
            {...filters}
            canManage={canManage}
            canPublish={canPublish}
            quoteReady={quoteReady}
            showChina={showcase.showChina}
          />
        </FilterShell>
      </div>
    )
  }

  if (origen === 'oficina') {
    const page = Math.max(1, parseInt(sp.page ?? '1', 10) || 1)
    const status: OfficeStatus | undefined = isOfficeStatus(sp.estado)
      ? sp.estado
      : undefined

    // Admin/owner ven también las fichas despublicadas: son quienes las publican.
    const [{ rows, total }, showcase] = await Promise.all([
      getOfficeVehicles({
        q,
        ...(status ? { status } : {}),
        page,
        includeInactive: canManage,
      }),
      getWebShowcaseSwitches(),
    ])

    return (
      <div className="section space-y-6">
        <PageHeader
          kicker="Vehículos"
          title="Vehículos Oficina"
          subtitle="Vehículos que ya están en oficina, listos para vender."
        />
        <FilterShell
          storageKey="catalogo-oficina"
          searchPlaceholder="Buscar por marca, modelo o título…"
          groups={buildOfficeFilterGroups()}
          toolbarTop={toolbarTop}
          {...(canManage ? { searchTrailing: <NewVehicleButton /> } : {})}
        >
          <OfficeCatalogClient
            rows={rows}
            canManage={canManage}
            canPublish={canPublish}
            quoteReady={quoteReady}
            showOffice={showcase.showOffice}
          />
          <PaginationBar
            page={page}
            pageSize={OFFICE_VEHICLES_PAGE_SIZE}
            total={total}
            searchParams={sp}
            basePath="/vehiculos"
          />
        </FilterShell>
      </div>
    )
  }

  const page = Math.max(1, parseInt(sp.page ?? '1', 10) || 1)

  const [
    {
      list,
      total,
      stateMap,
      resSummary,
      quotesByVehicle,
      creatorsByVehicle,
      advisor,
      exchangeMode,
    },
    filterOptions,
    showcase,
  ] = await Promise.all([
    getVehiclesListData({ searchParams: sp, page }),
    getVehicleFilterOptions(),
    getWebShowcaseSwitches(),
  ])

  return (
    <section className="section space-y-6">
      <PageHeader
        kicker="Vehículos"
        title="Vehículos USA"
        subtitle="Administra el inventario de vehículos, su disponibilidad y estado."
      />
      <FilterShell
        storageKey="vehiculos"
        searchPlaceholder="Buscar por nombre, lote…"
        groups={buildVehicleFilterGroups(filterOptions)}
        toolbarTop={toolbarTop}
        searchTrailing={<NewVehicleButton key="new-vehicle-button" />}
      >
        <UsaNewVehicleInfoModal
          key="usa-new-vehicle-info-modal"
          quoteReady={quoteReady}
        />
        {list.length === 0 ? (
          <EmptyState
            icon={<Car size={32} />}
            title="No hay vehículos"
            description="Ajusta los filtros; los vehículos se registran desde el cotizador."
          />
        ) : (
          <>
            <VehiclesListClient
              list={list}
              stateMap={stateMap}
              resSummary={resSummary}
              quotesByVehicle={quotesByVehicle}
              creatorsByVehicle={creatorsByVehicle}
              advisor={advisor ?? undefined}
              exchangeMode={exchangeMode}
              currentUserId={profile.id}
              currentUserRole={role}
              quoteReady={quoteReady}
              showUsa={showcase.showUsa}
            />
            <PaginationBar
              page={page}
              pageSize={VEHICLES_LIST_PAGE_SIZE}
              total={total}
              searchParams={sp}
              basePath="/vehiculos"
            />
          </>
        )}
      </FilterShell>
    </section>
  )
}
