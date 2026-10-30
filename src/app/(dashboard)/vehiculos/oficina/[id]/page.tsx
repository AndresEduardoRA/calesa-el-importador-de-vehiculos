import { notFound } from 'next/navigation'
import Link from 'next/link'
import {
  FileText,
  Info,
  BadgeCheck,
  UserRound,
  Car,
  Lock,
  Settings2,
  Megaphone,
} from 'lucide-react'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import { getLiveMode } from '@/lib/layout/live'
import { BackLink } from '@/components/ui/back-link'
import { MarkVisited } from '@/components/ui/mark-visited'
import { OriginTag } from '@/components/ui/origin-tag'
import { AccordionSection } from '@/components/ui/accordion-section'
import { PublishedBadge } from '@/components/ui/publish-to-web'
import type { DetailTabItem } from '@/components/ui/detail-tabs'
import { fmtDate, fmtDateTime } from '@/lib/dates'
import { fmtUsd } from '@/lib/utils'
import { RETURN_TO_PARAM, sanitizeReturnTo } from '@/lib/return-to'
import {
  getOfficeVehicle,
  getOfficeVehicleForEdit,
} from '@/features/catalogo/queries/office-vehicles'
import {
  getReservedLeadName,
  getSourceVehicleSummary,
} from '@/features/catalogo/queries/office-vehicle-links'
import { getSoldVehicleInfo } from '@/features/cotizaciones/queries/sold-vehicles'
import { officeWebVisibility } from '@/features/catalogo/lib/web-visibility'
import { getWebShowcaseSwitches } from '@/features/configuracion/queries/web-showcase'
import {
  OFFICE_STATUS_LABEL,
  OFFICE_STATUS_BADGE_CLASS,
} from '@/features/catalogo/lib/office-status'
import type { OfficeStatus } from '@/features/catalogo/types'
import { isQuotingReady } from '@/features/cotizaciones/queries/new-quote'
import { OfficeVehicleHeaderActions } from '@/features/catalogo/components/office-vehicle-header-actions'
import { OfficeVehicleTabs } from '@/features/catalogo/components/office-vehicle-tabs'
import { OfficeVehicleDeleteButton } from '@/features/catalogo/components/office-vehicle-delete-button'
import { CotizacionesTab } from '@/features/vehiculos/components/vehicle-detail-sections/cotizaciones-tab'
import { getQuoteDisplaySettings } from '@/features/cotizaciones/queries/quotes-list'
import { displayDefaultsFor } from '@/features/configuracion/lib/quote-settings'

export const dynamic = 'force-dynamic'

export default async function OfficeVehicleDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const { id } = await params
  const sp = await searchParams
  const returnTo = sanitizeReturnTo(sp[RETURN_TO_PARAM])
  const profile = await requireProfile()
  const { role } = await getPerspective()
  const canManage = role === 'admin' || role === 'owner'
  // Aparte de `canManage`: publicar en el sitio es su propia clave (perspectiva
  // ya aplicada) y no habilita editar la ficha ni el precio.
  const canPublish = (await getEffectivePermissions()).has(
    'vehicles.showcase.write',
  )
  const live = await getLiveMode()

  const [vehicle, { byOfficeVehicle }, quoteReady, showcase] =
    await Promise.all([
      getOfficeVehicle(id),
      getSoldVehicleInfo({ vehicleIds: [], officeVehicleIds: [id] }),
      isQuotingReady(),
      getWebShowcaseSwitches(),
    ])
  if (!vehicle) {
    notFound()
  }

  const status = (vehicle.status as OfficeStatus) ?? 'available'

  // El modo de cambio con el que se ven las cotizaciones que no traen el suyo
  // (las antiguas): el default de este origen.
  const quoteExchangeMode = displayDefaultsFor(
    (await getQuoteDisplaySettings()).defaults,
    'office',
  ).exchangeMode
  const soldInfo = byOfficeVehicle.get(id) ?? null

  const webVisibility = officeWebVisibility({
    isPublic: vehicle.is_public,
    isActive: vehicle.is_active,
    deletedAt: vehicle.deleted_at,
    status,
    priceUsd: vehicle.price_usd,
    imageCount: vehicle.images.length,
    showcaseOn: showcase.showOffice,
  })

  const [internal, reservedLeadName, sourceVehicle] = await Promise.all([
    canManage && !live ? getOfficeVehicleForEdit(id) : Promise.resolve(null),
    vehicle.reserved_for_lead_id
      ? getReservedLeadName(vehicle.reserved_for_lead_id)
      : Promise.resolve(null),
    vehicle.source_vehicle_id
      ? getSourceVehicleSummary(vehicle.source_vehicle_id)
      : Promise.resolve(null),
  ])

  const extraTabs: DetailTabItem[] = [
    {
      key: 'cotizaciones',
      label: 'Cotizaciones',
      showLabel: false,
      icon: <FileText size={14} />,
      content: (
        <CotizacionesTab
          link={{ column: 'office_vehicle_id', id: vehicle.id }}
          exchangeMode={quoteExchangeMode}
          urlParam="vcot"
          title="Cotizaciones"
          emptyMessage="Todavía no hay cotizaciones para este vehículo."
          currentUserId={profile.id}
          currentUserRole={role}
          advisor={{
            name: profile.full_name ?? null,
            phone: profile.phone ?? null,
          }}
        />
      ),
    },
  ]

  return (
    <div className="section space-y-6">
      <MarkVisited kind="catalog-office" id={id} />
      <BackLink
        href={returnTo ?? '/vehiculos?origen=oficina'}
        label="Vehículos en oficina"
      />

      <div className="sticky card top-20 z-20 px-4 py-4 backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <OriginTag source="office" />
              <span className={OFFICE_STATUS_BADGE_CLASS[status]}>
                {OFFICE_STATUS_LABEL[status]}
              </span>
              {/* `is_active` es el catálogo interno, no la vitrina web: la
                  vitrina va en el badge de al lado. */}
              {!vehicle.is_active && <span className="badge">Inactivo</span>}
              <PublishedBadge visibility={webVisibility} />
            </div>
            <h1 className="truncate text-2xl font-bold leading-tight sm:text-3xl">
              {vehicle.title}
            </h1>
          </div>

          <OfficeVehicleHeaderActions
            vehicle={vehicle}
            canManage={canManage}
            quoteReady={quoteReady}
          />
        </div>
        {!vehicle.is_active && (
          <p className="mt-2 text-xs text-(--color-ink-faint)">
            Este vehículo está inactivo: no se ofrece al cotizar y tampoco sale
            en el sitio público, aunque esté marcado como publicado.
          </p>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <OfficeVehicleTabs
            vehicle={vehicle}
            canManage={canManage}
            canPublish={canPublish}
            extraTabs={extraTabs}
            webVisibility={webVisibility}
          />
        </div>

        <div className="space-y-4">
          {(soldInfo || status === 'sold') && (
            <AccordionSection
              title="Venta"
              icon={<BadgeCheck size={16} className="text-(--color-pine)" />}
              defaultOpen
            >
              <div className="space-y-2 text-sm">
                {vehicle.sold_at && (
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-(--color-ink-faint)">Vendido el</span>
                    <span className="font-medium">
                      {fmtDate(vehicle.sold_at)}
                    </span>
                  </div>
                )}
                {vehicle.sold_price_usd != null && (
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-(--color-ink-faint)">
                      Precio de venta
                    </span>
                    <span className="font-medium">
                      {fmtUsd(vehicle.sold_price_usd)}
                    </span>
                  </div>
                )}
                {soldInfo ? (
                  <Link
                    href={`/cotizaciones?quote=${soldInfo.quoteId}`}
                    className="block text-(--color-copper) hover:underline"
                  >
                    Ver la cotización final
                  </Link>
                ) : (
                  status === 'sold' && (
                    <p className="text-xs text-(--color-ink-faint)">
                      Sin cotización final activa que respalde este estado — el
                      catálogo y el cotizador se contradicen.
                    </p>
                  )
                )}
                {!vehicle.sold_at && soldInfo && status !== 'sold' && (
                  <p className="text-xs text-(--color-ink-faint)">
                    Hay una cotización final activa, pero el catálogo no figura
                    como vendido — el catálogo y el cotizador se contradicen.
                  </p>
                )}
              </div>
            </AccordionSection>
          )}

          {vehicle.reserved_for_lead_id && (
            <AccordionSection
              title="Reserva"
              icon={<UserRound size={16} className="text-(--color-copper)" />}
            >
              {reservedLeadName ? (
                <Link
                  href={`/leads/${vehicle.reserved_for_lead_id}`}
                  className="text-sm text-(--color-copper) hover:underline"
                >
                  {reservedLeadName}
                </Link>
              ) : (
                <p className="text-sm text-(--color-ink-faint)">Reservado</p>
              )}
            </AccordionSection>
          )}

          {vehicle.source_vehicle_id && (
            <AccordionSection
              title="Origen del vehículo"
              icon={<Car size={16} className="text-(--color-copper)" />}
            >
              {sourceVehicle ? (
                <Link
                  href={`/vehiculos/usa/${sourceVehicle.id}`}
                  className="text-sm text-(--color-copper) hover:underline"
                >
                  {sourceVehicle.name} · Lote {sourceVehicle.lot}
                </Link>
              ) : (
                <p className="text-sm text-(--color-ink-faint)">
                  Vehículo de origen
                </p>
              )}
            </AccordionSection>
          )}

          {internal && (
            <AccordionSection
              title="Interno — no mostrar al cliente"
              icon={<Lock size={16} className="text-(--color-rust)" />}
            >
              <div className="space-y-2 text-sm">
                {internal.note && (
                  <p className="whitespace-pre-line">{internal.note}</p>
                )}
                {internal.min_price_usd != null && (
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-(--color-ink-faint)">
                      Piso de negociación
                    </span>
                    <span className="font-medium">
                      {fmtUsd(internal.min_price_usd)}
                    </span>
                  </div>
                )}
              </div>
            </AccordionSection>
          )}

          {canManage && (
            <AccordionSection
              title="Publicación"
              icon={<Megaphone size={16} className="text-(--color-copper)" />}
            >
              <div className="divide-y divide-(--color-line)">
                {/* Antes este bloque rotulaba `is_active` como «Publicado»,
                    que era el nombre de la columna equivocada. Publicar en el
                    sitio es `is_public` y se hace en el tab Vitrina; acá queda
                    lo que de verdad es: si la ficha está activa. */}
                <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
                  <span className="text-(--color-ink-faint)">
                    Activo en el catálogo
                  </span>
                  <span className="text-right font-medium">
                    {vehicle.is_active ? 'Sí' : 'No'}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
                  <span className="text-(--color-ink-faint)">
                    En el sitio público
                  </span>
                  <span className="text-right font-medium">
                    {webVisibility.visible
                      ? 'Sí'
                      : webVisibility.published
                        ? 'Marcado, pero no se ve'
                        : 'No'}
                  </span>
                </div>
                {vehicle.published_at && (
                  <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
                    <span className="text-(--color-ink-faint)">
                      Publicado el
                    </span>
                    <span className="text-right font-medium">
                      {fmtDate(vehicle.published_at)}
                    </span>
                  </div>
                )}
              </div>
            </AccordionSection>
          )}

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

          {canManage && (
            <AccordionSection
              title="Acciones"
              icon={<Settings2 size={16} className="text-(--color-copper)" />}
            >
              <OfficeVehicleDeleteButton id={vehicle.id} />
            </AccordionSection>
          )}
        </div>
      </div>
    </div>
  )
}
