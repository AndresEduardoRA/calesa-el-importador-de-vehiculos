import { notFound } from 'next/navigation'
import { FileText, Info, Tag } from 'lucide-react'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { BackLink } from '@/components/ui/back-link'
import { MarkVisited } from '@/components/ui/mark-visited'
import { OriginTag } from '@/components/ui/origin-tag'
import { AccordionSection } from '@/components/ui/accordion-section'
import type { DetailTabItem } from '@/components/ui/detail-tabs'
import { fmtDateTime } from '@/lib/dates'
import { RETURN_TO_PARAM, sanitizeReturnTo } from '@/lib/return-to'
import { PublishedBadge } from '@/components/ui/publish-to-web'
import { chinaWebVisibility } from '@/features/catalogo/lib/web-visibility'
import { getWebShowcaseSwitches } from '@/features/configuracion/queries/web-showcase'
import { getCatalogVehicle } from '@/features/catalogo/queries/catalog-vehicles'
import { getCatalogCategories } from '@/features/catalogo/queries/catalog-categories'
import { isQuotingReady } from '@/features/cotizaciones/queries/new-quote'
import { getCatalogVehicleQuoteFlags } from '@/features/cotizaciones/queries/sold-vehicles'
import { chinaCatalogVehicleDeleteGate } from '@/features/cotizaciones/lib/china-catalog-delete-gate'
import { ChinaVehicleHeaderActions } from '@/features/catalogo/components/china-vehicle-header-actions'
import { ChinaVehicleTabs } from '@/features/catalogo/components/china-vehicle-tabs'
import { CatalogLinkQuotesTab } from '@/features/catalogo/components/catalog-link-quotes-tab'

export const dynamic = 'force-dynamic'

export default async function ChinaVehicleDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const { id } = await params
  const sp = await searchParams
  const returnTo = sanitizeReturnTo(sp[RETURN_TO_PARAM])
  await requireProfile()
  const { role } = await getPerspective()
  const canManage = role === 'admin' || role === 'owner'

  const [vehicle, categories, showcase, quoteReady, deleteGate] =
    await Promise.all([
      getCatalogVehicle(id),
      getCatalogCategories(),
      getWebShowcaseSwitches(),
      isQuotingReady(),
      canManage
        ? getCatalogVehicleQuoteFlags([id]).then((flags) =>
            chinaCatalogVehicleDeleteGate(flags.get(id) ?? []),
          )
        : Promise.resolve({ blocked: false, reason: null, orphanCount: 0 }),
    ])
  if (!vehicle) {
    notFound()
  }

  const category = categories.find((c) => c.id === vehicle.category_id)

  const webVisibility = chinaWebVisibility({
    isPublic: vehicle.is_public,
    isActive: vehicle.is_active,
    deletedAt: vehicle.deleted_at,
    categoryActive: category?.is_active ?? null,
    publicPriceUsd: vehicle.public_price_usd,
    imageCount: vehicle.images.length,
    showcaseOn: showcase.showChina,
  })

  const extraTabs: DetailTabItem[] = [
    {
      key: 'cotizaciones',
      label: 'Cotizaciones',
      showLabel: false,
      icon: <FileText size={14} />,
      content: (
        <CatalogLinkQuotesTab
          column="catalog_vehicle_id"
          linkedId={vehicle.id}
          title="Cotizaciones de este modelo"
          emptyMessage="Todavía no hay cotizaciones de este modelo."
        />
      ),
    },
  ]

  return (
    <div className="section space-y-6">
      <MarkVisited kind="catalog-china" id={id} />
      <BackLink
        href={returnTo ?? '/vehiculos?origen=china'}
        label="Catálogo China"
      />

      <div className="sticky card top-20 z-20 px-4 py-4 backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <OriginTag source="china" />
              {category && <span className="badge">{category.name}</span>}
              {/* `is_active` es el catálogo interno (si se ofrece al
                  cotizar), no la vitrina web — que va en el badge de al lado. */}
              {!vehicle.is_active && <span className="badge">Inactivo</span>}
              <PublishedBadge visibility={webVisibility} />
            </div>
            <h1 className="truncate text-2xl font-bold leading-tight sm:text-3xl">
              {vehicle.description}
            </h1>
          </div>

          <ChinaVehicleHeaderActions
            vehicle={vehicle}
            categories={categories}
            canManage={canManage}
            quoteReady={quoteReady}
            deleteGate={deleteGate}
          />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <ChinaVehicleTabs
            vehicle={vehicle}
            canManage={canManage}
            extraTabs={extraTabs}
            webVisibility={webVisibility}
          />
        </div>

        <div className="space-y-4">
          <AccordionSection
            title="Catálogo"
            icon={<Tag size={16} className="text-(--color-copper)" />}
            defaultOpen
          >
            <div className="divide-y divide-(--color-line)">
              <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
                <span className="text-(--color-ink-faint)">Categoría</span>
                <span className="text-right font-medium">
                  {category ? (
                    <a
                      href={`/vehiculos?origen=china&categoria=${category.id}`}
                      className="text-(--color-copper) hover:underline"
                    >
                      {category.name}
                    </a>
                  ) : (
                    'Sin categoría'
                  )}
                </span>
              </div>
              {/* Antes decía «Publicado», que era el nombre equivocado: esto
                  es `is_active`, o sea si el vehículo se ofrece al cotizar.
                  Publicar en el sitio es `is_public` y vive en el tab
                  Vitrina. */}
              <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
                <span className="text-(--color-ink-faint)">
                  Activo en el catálogo
                </span>
                <span className="text-right font-medium">
                  {vehicle.is_active ? 'Sí' : 'No'}
                </span>
              </div>
            </div>
          </AccordionSection>

          <AccordionSection
            title="Metadatos"
            icon={<Info size={16} className="text-(--color-copper)" />}
          >
            <div className="divide-y divide-(--color-line)">
              <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
                <span className="text-(--color-ink-faint)">Creado el</span>
                <span className="text-right font-medium">
                  {fmtDateTime(vehicle.created_at)}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
                <span className="text-(--color-ink-faint)">Actualizado el</span>
                <span className="text-right font-medium">
                  {fmtDateTime(vehicle.updated_at)}
                </span>
              </div>
            </div>
          </AccordionSection>
        </div>
      </div>
    </div>
  )
}
