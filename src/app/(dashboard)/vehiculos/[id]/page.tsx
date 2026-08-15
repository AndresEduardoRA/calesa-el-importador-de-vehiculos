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
} from 'lucide-react'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import { BackLink } from '@/components/ui/back-link'
import { AccordionSection } from '@/components/ui/accordion-section'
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
} from '@/features/vehiculos/components/vehicle-detail'
import {
  VehicleOverviewCard,
  VehicleSpecsAccordions,
  VehicleAuctionSummaryCard,
  CotizacionesTab,
  SeguimientosTab,
  LogisticaTab,
} from '@/features/vehiculos/components/vehicle-detail-sections'
import {
  changeVehicleState,
  linkVehicleToLead,
  unlinkVehicleFromLead,
  addVehiclePayment,
  deleteVehicle,
  addVehicleInterest,
  removeVehicleInterest,
  createVehicleReservation,
  confirmVehicleReservation,
  releaseVehicleReservation,
  notifyReservationWin,
  setPaymentRefund,
} from '@/features/vehiculos/actions/actions'
import {
  addVehicleExpense,
  updateVehicleExpense,
  deleteVehicleExpense,
} from '@/features/vehiculos/actions/logistics-actions'
import { getVehicleDetailData } from '@/features/vehiculos/queries/vehicle-detail'
import { getVehicleLogisticsData } from '@/features/vehiculos/queries/vehicle-logistics'
import { getVehicleMargin } from '@/features/vehiculos/queries/vehicle-margin'
import { getLogisticsPermissions } from '@/features/logistica/queries/logistics-permissions'

export const dynamic = 'force-dynamic'

export default async function VehicleDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const profile = await requireProfile()
  const { role } = await getPerspective()
  const isOwner = role === 'owner'
  const isAdminOrOwner = role === 'admin' || role === 'owner'

  const data = await getVehicleDetailData(id, role)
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

  // getLogisticsPermissions() ya intersecta el rol real con la perspectiva
  // simulada de arriba (permisos_efectivos = permisos(rol_real) ∩
  // permisos(perspectiva)) — no hace falta repetir esa lógica acá.
  const [logistics, permissions] = await Promise.all([
    getVehicleLogisticsData(id),
    getLogisticsPermissions(),
  ])
  // Depende de permissions.canReadMargin, así que no puede ir en el mismo
  // Promise.all — getVehicleMargin ya corta antes de llamar al RPC cuando es
  // falso, así que esto no le agrega una llamada de red a un asesor.
  const margin = await getVehicleMargin(id, permissions.canReadMargin)

  const blockedReasons: Record<string, string> = {}
  for (const t of targets) {
    const missing = logistics.missingRequirementsByState[t.id]
    if (missing?.length) {
      blockedReasons[t.id] = `Falta: ${missing.join(', ')}`
    }
  }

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
          vehicle={vehicle}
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
    // El tab entero desaparece bajo perspectiva de asesor: `isAdminOrOwner`
    // sale de getPerspective(), así que un dueño simulando asesor tampoco lo
    // ve. Los permisos de escritura *dentro* del tab son otra capa
    // (`getLogisticsPermissions`, ya intersectada con la perspectiva).
    ...(isAdminOrOwner
      ? [
          {
            key: 'logistica',
            label: 'Logística',
            icon: <Truck size={15} />,
            ...(logistics.pendingReviewCount > 0
              ? { count: logistics.pendingReviewCount }
              : {}),
            content: (
              <LogisticaTab
                vehicleId={vehicle.id}
                hasAccess={logistics.hasAccess}
                history={history}
                allStates={allStates}
                documents={logistics.documents}
                documentTypes={logistics.documentTypes}
                expenses={logistics.expenses}
                expenseCategories={logistics.expenseCategories}
                contactCompanies={logistics.contactCompanies}
                canWriteDocuments={permissions.canWriteDocuments}
                canWriteExpenses={permissions.canWriteExpenses}
                activeShipment={logistics.activeShipment}
                activeCustomsDeclaration={logistics.activeCustomsDeclaration}
                margin={margin}
                onAddExpense={addVehicleExpense.bind(null, id)}
                onUpdateExpense={updateVehicleExpense.bind(null, id)}
                onDeleteExpense={deleteVehicleExpense.bind(null, id)}
              />
            ),
          },
        ]
      : []),
  ]

  return (
    <div className="section space-y-6">
      <BackLink href="/vehiculos" label="Inventario" />

      {/* Cabecera fija: identidad + acciones principales */}
      <div className="sticky card top-20 z-20 px-4 py-4 backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <span className="badge">Lote {vehicle.lot}</span>
            </div>
            <h1 className="truncate text-2xl font-bold leading-tight sm:text-3xl">
              {vehicle.name}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <StateChanger
              current={currentState}
              targets={targets}
              blockedReasons={blockedReasons}
              onChange={changeVehicleState.bind(null, id)}
            />
            <EditVehicleButton vehicle={vehicle} />
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Columna principal: contenido voluminoso en tabs */}
        <div className="lg:col-span-2">
          {/* La tab de cotizaciones es la que más se consulta. */}
          <DetailTabs
            tabs={tabs}
            ariaLabel="Detalle del vehículo"
            defaultKey="cotizaciones"
            urlParam="vtab"
          />
        </div>

        {/* Columna lateral: ficha resumida */}
        <div className="space-y-4">
          <VehicleAuctionSummaryCard
            vehicle={vehicle}
            estimate={estimate}
            exchangeMode={exchangeMode}
            currentState={currentState}
          />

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
              />
            </AccordionSection>
          )}

          {canManageDelete && (
            <AccordionSection
              title="Acciones"
              icon={<Settings2 size={16} className="text-(--color-copper)" />}
            >
              <DeleteVehicleButton onDelete={deleteVehicle.bind(null, id)} />
            </AccordionSection>
          )}
        </div>
      </div>
    </div>
  )
}
