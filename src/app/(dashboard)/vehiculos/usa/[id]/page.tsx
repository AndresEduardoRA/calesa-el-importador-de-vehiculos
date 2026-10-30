import { notFound } from 'next/navigation'
import {
  Info,
  FileText,
  MessageSquare,
  UserRound,
  Heart,
  CalendarCheck,
  Wallet,
  Settings2,
  Truck,
  Ship,
  Wrench,
  Globe,
} from 'lucide-react'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { getRoleSubjects } from '@/features/auth/lib/role-subjects'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import { RETURN_TO_PARAM, sanitizeReturnTo } from '@/lib/return-to'
import { BackLink } from '@/components/ui/back-link'
import { MarkVisited } from '@/components/ui/mark-visited'
import { OriginTag } from '@/components/ui/origin-tag'
import { AccordionSection } from '@/components/ui/accordion-section'
import { PublishedBadge } from '@/components/ui/publish-to-web'
import { DetailTabs, type DetailTabItem } from '@/components/ui/detail-tabs'
import { fmtDateTime } from '@/lib/dates'
import { StateChanger } from '@/features/vehiculos/components/state-changer'
import {
  LeadLinker,
  DeleteVehicleButton,
  VehicleInterests,
  VehicleReservations,
  PaymentsPanel,
  EditVehicleButton,
  VehicleLogisticsReference,
  VehicleWebShowcase,
} from '@/features/vehiculos/components/vehicle-detail'
import {
  VehicleOverviewCard,
  VehicleSpecsAccordions,
  VehicleAuctionSummaryCard,
  CotizacionesTab,
  SeguimientosTab,
} from '@/features/vehiculos/components/vehicle-detail-sections'
import {
  changeVehicleState,
  linkVehicleToLead,
  unlinkVehicleFromLead,
  addVehiclePayment,
  addVehicleInterest,
  removeVehicleInterest,
  createVehicleReservation,
  confirmVehicleReservation,
  releaseVehicleReservation,
  notifyReservationWin,
  setPaymentRefund,
  setVehiclePaymentPurpose,
  confirmVehiclePayment,
} from '@/features/vehiculos/actions/actions'
import { getVehicleDetailData } from '@/features/vehiculos/queries/vehicle-detail'
import { getVehicleLogisticsReference } from '@/features/vehiculos/queries/vehicle-logistics-reference'
import { getVehicleTransportCard } from '@/features/logistica/queries/vehicle-transport'
import { getVehicleBodyworkStatus } from '@/features/logistica/queries/vehicle-bodywork'
import { bodyworkPaidLine } from '@/features/logistica/lib/bodywork'
import { getVehicleOutOfRule } from '@/features/logistica/queries/vehicle-out-of-rule'
import { getVehicleWaitEntries } from '@/features/logistica/queries/vehicle-wait-status'
import { PhaseOutOfRuleNotice } from '@/components/ui/phase-out-of-rule-notice'
import { EntityWaitsPanel } from '@/components/ui/entity-waits-panel'
import { getLogisticsPermissions } from '@/features/logistica/queries/logistics-permissions'
import { upsertVehicleTransport } from '@/features/logistica/actions/vehicle-transport-actions'
import { VehicleTransportCardBody } from '@/features/logistica/components'
import { hasTransportData } from '@/features/logistica/lib/transport-data'
import { VehiclePartsCardBody } from '@/features/repuestos/components/vehiculo/vehicle-parts-card'
import { getVehiclePartsCard } from '@/features/repuestos/queries/vehicle-parts-card'
import { getWebShowcaseSwitches } from '@/features/configuracion/queries/web-showcase'
import { usaWebVisibility } from '@/features/vehiculos/lib/web-visibility'
import { vehicleImageUrls } from '@/features/vehiculos/lib/vehicle-images'
import { deriveLogisticsSteps } from '@/features/logistica/lib/stepper-status'
import { buildStateTargetBlockedReasons } from '@/features/vehiculos/lib/blocked-reasons'
import { getVehicleStateChangePreview } from '@/features/vehiculos/queries/vehicle-state-preview'

export const dynamic = 'force-dynamic'

export default async function VehicleDetailPage({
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
  const [{ role }, roleSubjects] = await Promise.all([
    getPerspective(),
    getRoleSubjects(),
  ])
  const isOwner = role === 'owner'
  const isAdminOrOwner = role === 'admin' || role === 'owner'
  // La pestaña Vitrina y su badge van por clave, no por rol (perspectiva ya aplicada).
  const effectivePermissions = await getEffectivePermissions()
  const canPublish = effectivePermissions.has('vehicles.showcase.write')

  const data = await getVehicleDetailData(id, role, roleSubjects)
  if (!data) {
    notFound()
  }

  const {
    vehicle,
    allStates,
    currentState,
    targets,
    leads,
    payments,
    history,
    interests,
    reservations,
    estimate,
    exchangeMode,
    canCreateReservation,
  } = data

  // El detalle logístico (documentos, gastos, margen real, timeline) se mudó a
  // `/logistica/vehiculo/{id}`. Acá queda lo mínimo que esta página sigue
  // necesitando: los requisitos bloqueantes que atenúan destinos en
  // `StateChanger` —que no es un control logístico, también cubre los estados
  // de venta— y la referencia de solo lectura del sidebar.
  const [logistics, showcase, permissions, outOfRule, waitEntries] =
    await Promise.all([
      getVehicleLogisticsReference(id),
      getWebShowcaseSwitches(),
      getLogisticsPermissions(),
      // H3: qué le falta para cumplir su fase actual (la base lo evalúa, sólo si quien mira lo ve).
      getVehicleOutOfRule(id),
      // H10: sus esperas a Repuestos —frenan, se cumplen, o no aplican y por qué— de `vehicle_wait_status`.
      getVehicleWaitEntries(id),
    ])

  // Depende de `permissions.canWriteTransport` (la RPC de la oferta de transporte
  // exige esa clave), así que no puede ir en el mismo Promise.all de arriba.
  const transportCard = await getVehicleTransportCard(
    id,
    permissions.canWriteTransport,
  )
  // `null` sin `parts.project.read` (ya con la perspectiva): no se monta nada.
  const partsCard = await getVehiclePartsCard(id)
  // «Chapería: pagado X de Y» en la cabecera de Pagos, que sólo ven admin y dueño (los dos leen los
  // pagos, así que la RPC les trae los montos). A los demás no se les pide.
  const bodywork = isAdminOrOwner ? await getVehicleBodyworkStatus(id) : null

  // Espeja el `WHERE` de `web.vehiculos_usa`: publicar el vehículo y marcar su
  // fase como vitrina son DOS cosas, y se hacen en dos pantallas distintas.
  const webVisibility = usaWebVisibility({
    isPublic: vehicle.is_public,
    deletedAt: vehicle.deleted_at,
    state: currentState
      ? {
          name: currentState.name,
          isPublicListing: currentState.is_public_listing,
          isActive: currentState.is_active,
        }
      : null,
    publicPriceUsd: vehicle.public_price_usd,
    imageCount: vehicleImageUrls(vehicle).length,
    showcaseOn: showcase.showUsa,
  })

  // Por qué un destino no se puede elegir TODAVÍA, antes de confirmar. Dos fuentes: lo que esta
  // pantalla puede leer (documentos, datos y esperas de `logistics`) y, para lo que no ve, lo que
  // la base DIRÍA — `preview_vehicle_state_changes` ejecuta `change_vehicle_state` en sólo lectura
  // (mismo cálculo, no un espejo). Quien mueve el vehículo pero no puede leer lo que lo frena (un
  // asesor con un rol adicional que no lo registró) recibía «sin acceso» y el destino aparecía
  // habilitado; la base lo rechazaba recién al confirmar.
  const preview = await getVehicleStateChangePreview(
    id,
    targets.map((t) => t.id),
  )
  const { stepper: blockedReasons, changer: stateChangerBlockedReasons } =
    buildStateTargetBlockedReasons({
      targets,
      missingRequirementsByState: logistics.missingRequirementsByState,
      preview,
    })

  // Mismo flujo que el detalle logístico, derivado con la misma función pura:
  // la ficha ya tenía las cuatro entradas en el scope, así que el mini-stepper
  // del sidebar no cuesta ninguna lectura extra.
  const logisticsSteps = deriveLogisticsSteps({
    allStates,
    currentState,
    blockedReasons,
    history,
  })

  const canManageDelete =
    isOwner || role === 'admin' || profile.id === vehicle.created_by

  const tabs: DetailTabItem[] = [
    {
      key: 'resumen',
      label: 'Resumen',
      icon: <Info size={15} />,
      content: (
        <div className="space-y-4">
          <VehicleOverviewCard
            vehicle={vehicle}
            estimate={estimate}
            exchangeMode={exchangeMode}
          />
          <VehicleSpecsAccordions vehicle={vehicle} />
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
      ),
    },
    {
      key: 'cotizaciones',
      label: 'Cotizaciones',
      icon: <FileText size={15} />,
      content: (
        <CotizacionesTab
          link={{ column: 'vehicle_id', vehicle }}
          exchangeMode={exchangeMode as ExchangeMode}
          urlParam="vcot"
          currentUserId={profile.id}
          currentUserRole={role}
          advisor={{
            name: profile.full_name ?? null,
            phone: profile.phone ?? null,
          }}
        />
      ),
    },
    {
      key: 'seguimientos',
      label: 'Seguimientos',
      icon: <MessageSquare size={15} />,
      content: <SeguimientosTab vehicleId={vehicle.id} />,
    },
    ...(canPublish && webVisibility
      ? [
          {
            key: 'vitrina',
            label: 'Vitrina',
            icon: <Globe size={15} />,
            content: (
              <VehicleWebShowcase
                vehicleId={vehicle.id}
                visibility={webVisibility}
                canManage={canPublish}
                highlight={vehicle.public_highlight}
                priceOverride={{
                  usd: vehicle.public_price_usd,
                  note: vehicle.public_price_note,
                }}
              />
            ),
          },
        ]
      : []),
  ]

  return (
    <div className="section space-y-6">
      <MarkVisited kind="vehicle" id={id} />
      <BackLink href={returnTo ?? '/vehiculos'} label="Inventario" />

      {/* Cabecera fija: identidad + acciones principales */}
      <div className="sticky card top-20 z-20 px-4 py-4 backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <OriginTag source="usa" />
              <span className="badge">Lote {vehicle.lot}</span>
              {canPublish && <PublishedBadge visibility={webVisibility} />}
            </div>
            <h1 className="truncate text-2xl font-bold leading-tight sm:text-3xl">
              {vehicle.name}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <StateChanger
              current={currentState}
              targets={targets}
              blockedReasons={stateChangerBlockedReasons}
              onChange={changeVehicleState.bind(null, id)}
            />
            <EditVehicleButton vehicle={vehicle} />
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Columna principal: contenido voluminoso en tabs */}
        <div className="min-w-0 lg:col-span-2">
          <DetailTabs
            tabs={tabs}
            ariaLabel="Detalle del vehículo"
            defaultKey="resumen"
            urlParam="vtab"
          />
        </div>

        {/* Columna lateral: ficha resumida */}
        {/* `min-w-0`: sin él, un ítem de grid no se achica por debajo de su contenido y la tabla de
            Pagos (que ya tiene su propio scroll horizontal) ensanchaba la página a 375 px. */}
        <div className="min-w-0 space-y-4">
          <VehicleAuctionSummaryCard
            vehicle={vehicle}
            estimate={estimate}
            exchangeMode={exchangeMode}
            currentState={currentState}
          />

          {outOfRule && (
            <PhaseOutOfRuleNotice
              outOfRule={outOfRule}
              docDetails={outOfRule.docDetails}
            />
          )}

          <EntityWaitsPanel entries={waitEntries} />

          {/* Referencia logística: visible para TODOS los roles — un asesor
              tiene que poder ver en qué anda su vehículo. El enlace al detalle
              logístico completo, en cambio, solo bajo perspectiva admin/owner
              (la propia página también corta por perspectiva). */}
          <AccordionSection
            title="Logística"
            icon={<Truck size={16} className="text-(--color-copper)" />}
          >
            <VehicleLogisticsReference
              vehicleId={vehicle.id}
              currentState={currentState}
              history={history}
              createdAt={vehicle.created_at}
              steps={logisticsSteps}
              reference={logistics}
              // Los enlaces a /logistica (el detalle, el grupo de embarque, la
              // declaración) sólo si la sección abre para quien mira (por clave,
              // H11) y el vehículo está a su alcance: un enlace que no abre es
              // navegación rota.
              canOpenLogistics={
                effectivePermissions.has('logistics.section.read') &&
                logistics.hasAccess
              }
            />
          </AccordionSection>

          {/* Transporte: igual que Logística, visible para todos los roles —
              can_access_vehicle_logistics() decide fila a fila, y sin fila de
              transporte el cuerpo ya muestra su propio estado vacío. Abre
              desplegada cuando hay datos (§5.3): es lo que se consulta, no un
              detalle secundario. */}
          <AccordionSection
            title="Transporte"
            icon={<Ship size={16} className="text-(--color-copper)" />}
            defaultOpen={hasTransportData(transportCard.transport)}
          >
            <VehicleTransportCardBody
              transport={transportCard.transport}
              ports={transportCard.ports}
              carrier={transportCard.carrier}
              offer={transportCard.offer}
              phaseLock={transportCard.phaseLock}
              containerWindow={transportCard.containerWindow}
              canWrite={permissions.canWriteTransport}
              onSave={upsertVehicleTransport.bind(null, id)}
            />
          </AccordionSection>

          {partsCard && (
            <AccordionSection
              title="Repuestos"
              icon={<Wrench size={16} className="text-(--color-copper)" />}
            >
              <VehiclePartsCardBody
                data={partsCard}
                vehicle={{
                  id: vehicle.id,
                  name: vehicle.name,
                  lot: vehicle.lot,
                }}
              />
            </AccordionSection>
          )}

          {isAdminOrOwner && (
            <AccordionSection
              title="Cliente"
              icon={<UserRound size={16} className="text-(--color-copper)" />}
            >
              <LeadLinker
                leads={leads}
                currentLeadId={vehicle.current_lead_id}
                onLink={linkVehicleToLead.bind(null, id)}
                onUnlink={unlinkVehicleFromLead.bind(null, id)}
                canUnlink={isAdminOrOwner}
              />
            </AccordionSection>
          )}

          <AccordionSection
            title="Intereses"
            icon={<Heart size={16} className="text-(--color-copper)" />}
          >
            <VehicleInterests
              interests={interests}
              leads={leads}
              onAdd={addVehicleInterest.bind(null, id)}
              onRemove={removeVehicleInterest.bind(null, id)}
            />
          </AccordionSection>

          <AccordionSection
            title="Reservas"
            icon={<CalendarCheck size={16} className="text-(--color-copper)" />}
          >
            <VehicleReservations
              reservations={reservations}
              leads={leads}
              isOwner={isOwner}
              isAdminOrOwner={isAdminOrOwner}
              currentUserId={profile.id}
              canCreate={canCreateReservation}
              onCreate={createVehicleReservation.bind(null, id)}
              onConfirm={confirmVehicleReservation.bind(null, id)}
              onRelease={releaseVehicleReservation.bind(null, id)}
              onNotifyWin={notifyReservationWin.bind(null, id)}
            />
          </AccordionSection>

          {isAdminOrOwner && (
            <AccordionSection
              title="Pagos"
              icon={<Wallet size={16} className="text-(--color-copper)" />}
            >
              <PaymentsPanel
                payments={payments}
                leadId={vehicle.current_lead_id}
                isAdminOrOwner={isAdminOrOwner}
                onAddPayment={addVehiclePayment.bind(null, id)}
                onSetRefund={setPaymentRefund.bind(null, id)}
                onSetPurpose={setVehiclePaymentPurpose.bind(null, id)}
                onConfirmPayment={confirmVehiclePayment.bind(null, id)}
                bodyworkLine={bodyworkPaidLine(bodywork)}
              />
            </AccordionSection>
          )}

          {canManageDelete && (
            <AccordionSection
              title="Acciones"
              icon={<Settings2 size={16} className="text-(--color-copper)" />}
            >
              <DeleteVehicleButton id={id} />
            </AccordionSection>
          )}
        </div>
      </div>
    </div>
  )
}
