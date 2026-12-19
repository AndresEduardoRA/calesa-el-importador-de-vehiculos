import { notFound } from 'next/navigation'
import { getRoleSubjects } from '@/features/auth/lib/role-subjects'
import { BackLink } from '@/components/ui/back-link'
import { MarkVisited } from '@/components/ui/mark-visited'
import { StateChanger } from '@/features/vehiculos/components/state-changer'
import { VehicleLogisticsDetail } from '@/features/vehiculos/components/vehicle-detail'
import { getVehicleFlow } from '@/features/vehiculos/queries/vehicle-flow'
import { getVehicleMargin } from '@/features/vehiculos/queries/vehicle-margin'
import {
  addVehicleExpense,
  updateVehicleExpense,
  deleteVehicleExpense,
} from '@/features/vehiculos/actions/logistics-actions'
import { getLogisticsPermissions } from '@/features/logistica/queries/logistics-permissions'
import { getLogisticsDrawerContext } from '@/features/logistica/queries/logistics-drawer-context'
import { getAvgDaysByPhase } from '@/features/logistica/queries/logistics-metrics'
import { VehiclePartsCard } from '@/features/repuestos/components/vehiculo/vehicle-parts-card'
import { getVehiclePartsCard } from '@/features/repuestos/queries/vehicle-parts-card'
import { getVehicleTransportCard } from '@/features/logistica/queries/vehicle-transport'
import { getVehicleBodyworkCard } from '@/features/logistica/queries/vehicle-bodywork'
import { saveVehicleBodywork } from '@/features/logistica/actions/vehicle-bodywork-actions'
import {
  BODYWORK_THRESHOLD_LABEL,
  bodyworkThresholdDetails,
  plataBodyworkHint,
  withBodyworkDetail,
} from '@/features/logistica/lib/bodywork'
import { getPerspective } from '@/lib/layout/perspective'
import { getVehicleTimeline } from '@/features/logistica/queries/vehicle-timeline'
import { VehicleNotesBlock } from '@/features/logistica/components/vehicle-notes'
import { countTimelineNotes } from '@/features/logistica/lib/vehicle-timeline'
import { getVehicleOutOfRule } from '@/features/logistica/queries/vehicle-out-of-rule'
import {
  getDeclarationTaxDueLabel,
  getVehicleBelongsTo,
} from '@/features/logistica/queries/vehicle-belongs-to'
import { getVehicleWaitEntries } from '@/features/logistica/queries/vehicle-wait-status'
import { getVehicleCustomsCard } from '@/features/logistica/queries/vehicle-customs'
import { upsertVehicleTransport } from '@/features/logistica/actions/vehicle-transport-actions'
import {
  addVehicleToCustomsDeclaration,
  createCustomsDeclarationWithVehicle,
  removeVehicleFromCustomsDeclaration,
  updateCustomsDeclaration,
} from '@/features/logistica/actions/customs-actions'
import {
  VehicleBodyworkCard,
  VehicleCustomsCard,
} from '@/features/logistica/components'
import { daysSince } from '@/features/logistica/lib/days-in-state'
import { VehicleRelationsSection } from '@/features/logistica/components/vehicle-page'
import { changeVehicleStatePhase } from '@/features/logistica/actions/actions'

/** Ancla de la sección Relaciones, para el vínculo con cliente/cotizaciones. */
const RELATIONS_ANCHOR = 'relaciones'

export const dynamic = 'force-dynamic'

/**
 * Detalle logístico de un vehículo: timeline, embarque/DUI a los que
 * pertenece, margen real, documentos y gastos. Es la mudanza de la tab
 * "Logística" que vivía en `/vehiculos/{id}` — mismos componentes, mismas
 * queries, mismas actions: solo cambió de casa. La ficha comercial queda con
 * una referencia de solo lectura.
 *
 * Vive en el group `(logistica)`, así que hereda su chrome reducido y —lo
 * importante— su `requireProfile()`: el gate de `src/proxy.ts` se salta con un
 * header de prefetch, y esta página no llama a `requireProfile()` por su
 * cuenta.
 *
 * La ruta es plana (`/logistica/vehiculo/{id}`) y no cuelga del árbol de
 * carpetas: el mismo vehículo se alcanza desde varias vistas, y anidarla
 * multiplicaría URLs para el mismo recurso.
 *
 * **El gate de la sección (`logistics.section.read`) vive en el layout de
 * `(logistica)`**, no acá — cubre toda la sección de una sola vez. Lo que sí
 * se chequea acá es el ALCANCE: desde que la sección se abre por clave (H11)
 * entra quien sólo ve sus vehículos, y la ficha de uno ajeno es un 404 —no una
 * cabecera con su historial y un `StateChanger` sin datos—. Lo decide
 * `can_access_vehicle_logistics` (`logistics.hasAccess`). `getRoleSubjects()`
 * (roles reales + perspectiva) se llama acá porque alimenta `getVehicleFlow()`
 * (qué destinos de `StateChanger` puede mover esta persona), no por el gate.
 *
 * `getVehicleFlow()` es la fuente única del flujo (F2 del rediseño): envuelve
 * `getVehicleLogisticsPageData` + `getVehicleLogisticsData`, arma
 * `blockedReasons` (compartido por `StateChanger` y `LogisticsStepper`) y
 * devuelve los `steps` ya resueltos — esta página no ensambla nada de eso.
 */
export default async function VehicleLogisticsPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const roleSubjects = await getRoleSubjects()

  // `getLogisticsPermissions()` ya intersecta el rol real con la perspectiva
  // simulada (permisos_efectivos = permisos(rol_real) ∩ permisos(perspectiva)),
  // así que no hace falta repetir esa lógica acá.
  const [flow, permissions, drawerContext, phaseDurations, perspective] =
    await Promise.all([
      getVehicleFlow(id, roleSubjects),
      getLogisticsPermissions(),
      getLogisticsDrawerContext(),
      // Vista PRE-AGREGADA, una fila por fase: se consulta entera y sin acotar
      // por ids, que es la excepción que `.claude/rules/datos.md` contempla. Alimenta el
      // denominador de "N d · lo normal acá son M": contra el promedio real, no
      // contra `stale_after_days`, que está en NULL en las 12 fases.
      getAvgDaysByPhase(),
      // Admin y dueño administran Contactos: el «cargalo en Contactos» de la chapería va con enlace.
      getPerspective(),
    ])
  if (!flow || !flow.logistics.hasAccess) {
    notFound()
  }

  const { pageData, logistics, blockedReasons, steps } = flow
  const {
    vehicle,
    allStates,
    currentState,
    targets,
    history,
    transitionsFrom,
  } = pageData

  // Mismo criterio que el resto del módulo: la entrada al estado ACTUAL sale
  // de filtrar el historial por `to_state_id`, no de la fila más reciente —
  // `current_state_id` se reasignó alguna vez por fuera de
  // `change_vehicle_state()` al jubilar estados.
  const stateEntry = currentState
    ? history.find((h) => h.to_state_id === currentState.id)
    : undefined
  const stateEnteredAt = stateEntry?.changed_at ?? null
  // Sin fila de entrada no se inventa un número: `null` significa "no sé desde
  // cuándo", que es distinto de "hace 0 días".
  const daysInState = stateEnteredAt ? daysSince(stateEnteredAt) : null

  // Las dos dependen de un flag de `permissions`, así que no pueden ir en el
  // Promise.all de arriba. `getVehicleMargin` ya corta antes de llamar al RPC
  // cuando `canReadMargin` es falso; `getVehicleTransportCard` sólo pide las
  // oferta de transporte (su propia RPC, gateada igual) cuando `canWriteTransport`
  // es verdad — ninguna de las dos le agrega una llamada de red a un asesor
  // de sólo lectura.
  const [
    margin,
    transportCard,
    customsCard,
    partsCard,
    outOfRule,
    waitEntries,
    belongsTo,
    timeline,
    bodyworkCard,
  ] = await Promise.all([
    getVehicleMargin(id, permissions.canReadMargin),
    getVehicleTransportCard(id, permissions.canWriteTransport),
    // La DUI del vehículo, su ventana de fase y a qué declaraciones abiertas se lo puede sumar:
    // sólo con `logistics.customs.write` se piden la ventana y la lista.
    getVehicleCustomsCard(id, permissions.canWriteCustoms),
    // `null` sin `parts.project.read` (ya con la perspectiva): no se monta nada.
    getVehiclePartsCard(id),
    // H3: qué le falta para cumplir su fase actual (la base lo evalúa, sólo si quien mira lo ve).
    getVehicleOutOfRule(id),
    // H10: sus esperas a Repuestos —frenan, se cumplen, o no aplican y por qué— de `vehicle_wait_status`.
    getVehicleWaitEntries(id),
    // «Pertenece a»: su grupo de embarque (por la referencia de su transporte)
    // y su declaración activa. Dos lecturas por `vehicle_id`, con la RLS.
    getVehicleBelongsTo(id),
    // El bloc de notas: la línea de tiempo (cambios de fase + notas sueltas, con documentos).
    getVehicleTimeline(id),
    // La chapería (`vehicle_bodywork_status`): los montos sólo a quien lee los pagos; los talleres
    // del selector sólo con `logistics.bodywork.write`.
    getVehicleBodyworkCard(id, permissions.canWriteBodywork),
  ])

  // Las URL firmadas que `getVehicleLogisticsData` ya generó para el cajón Documentos: el bloc
  // abre los archivos de una nota por el MISMO camino, sin firmar nada otra vez.
  const documentUrls = Object.fromEntries(
    logistics.documents.map((d) => [d.id, d.signedUrl]),
  )

  // El plazo de tributos de la declaración que ampara al vehículo, para la fila
  // «Declaración de aduana» de `Pertenece a`. Sale de `taxDueLabel()`, la MISMA
  // función que redacta la columna de `/logistica/declaraciones`: así las dos
  // superficies no pueden contar distinto, y —a diferencia del `TaxDueBadge`
  // viejo, que era solo por fecha— esta mira el pago y no pinta vencida una DUI
  // ya pagada. Depende de la declaración que acaba de resolverse, por eso va
  // después del `Promise.all`.
  const customsTaxDue = belongsTo.declaration
    ? await getDeclarationTaxDueLabel(belongsTo.declaration)
    : null

  // Paso 3b: junto a «Chapería pagada (umbral)» va el porqué de esa fase —con cifras sólo a quien
  // lee los pagos («Pagado 30 % · esta fase pide 50 % (USD 600 de 2.000)»), si no, el bit—, leído de
  // la misma `vehicle_bodywork_status` que la tarjeta. El motivo lo sigue decidiendo la base.
  const bodyworkDetails = bodyworkThresholdDetails(bodyworkCard.status)
  const currentBodyworkDetail = currentState
    ? bodyworkDetails[currentState.id]
    : undefined

  const subtitle = [
    vehicle.year != null ? String(vehicle.year) : null,
    vehicle.vin ? `VIN ${vehicle.vin}` : null,
  ]
    .filter((part) => part != null)
    .join(' · ')

  return (
    <section className="section space-y-4">
      <MarkVisited kind="vehicle" id={id} />
      <BackLink href="/logistica" label="Logística" />

      {/* Cabecera: identidad + avance de fase, el par que se mira junto */}
      <div className="card px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <span className="badge">Lote {vehicle.lot}</span>
              {logistics.pendingReviewCount > 0 && (
                <span className="badge">
                  {logistics.pendingReviewCount} documento(s) por revisar
                </span>
              )}
            </div>
            <h1 className="truncate text-2xl font-bold leading-tight sm:text-3xl">
              {vehicle.name}
            </h1>
            {subtitle && (
              <p className="mt-1 text-sm text-(--color-ink-faint)">
                {subtitle}
              </p>
            )}
          </div>

          <StateChanger
            current={currentState}
            targets={targets}
            blockedReasons={withBodyworkDetail(blockedReasons, bodyworkDetails)}
            onChange={changeVehicleStatePhase.bind(null, id)}
          />
        </div>
      </div>

      <VehicleLogisticsDetail
        vehicleId={vehicle.id}
        hasAccess={logistics.hasAccess}
        history={history}
        allStates={allStates}
        currentState={currentState}
        daysInState={daysInState}
        phaseDurations={phaseDurations}
        transitionsFrom={transitionsFrom}
        steps={steps}
        targets={targets}
        onChangeState={changeVehicleStatePhase.bind(null, id)}
        documents={logistics.documents}
        documentTypes={logistics.documentTypes}
        requirementsByState={logistics.requirementsByState}
        missingNonDocumentByState={withBodyworkDetail(
          logistics.missingNonDocumentByState,
          bodyworkDetails,
        )}
        missingContainerStateIds={logistics.missingContainerStateIds ?? []}
        expenses={logistics.expenses}
        expenseCategories={logistics.expenseCategories}
        contactCompanies={logistics.contactCompanies}
        canWriteDocuments={permissions.canWriteDocuments}
        canWriteExpenses={permissions.canWriteExpenses}
        shipmentReference={belongsTo.shipment?.reference ?? null}
        activeCustomsDeclaration={belongsTo.declaration}
        customsTaxDue={customsTaxDue}
        margin={margin}
        relationsAnchor={RELATIONS_ANCHOR}
        relations={
          <VehicleRelationsSection
            vehicleId={vehicle.id}
            context={drawerContext}
          />
        }
        onAddExpense={addVehicleExpense.bind(null, id)}
        onUpdateExpense={updateVehicleExpense.bind(null, id)}
        onDeleteExpense={deleteVehicleExpense.bind(null, id)}
        transport={transportCard.transport}
        ports={transportCard.ports}
        carrier={transportCard.carrier}
        offer={transportCard.offer}
        phaseLock={transportCard.phaseLock}
        containerWindow={transportCard.containerWindow}
        outOfRule={outOfRule}
        outOfRuleDocDetails={outOfRule?.docDetails ?? {}}
        {...(currentBodyworkDetail
          ? {
              outOfRuleFieldDetails: {
                [BODYWORK_THRESHOLD_LABEL]: currentBodyworkDetail,
              },
            }
          : {})}
        waits={waitEntries}
        canWriteTransport={permissions.canWriteTransport}
        onSaveTransport={upsertVehicleTransport.bind(null, id)}
        notesCount={countTimelineNotes(timeline.entries)}
        notesBlock={
          <VehicleNotesBlock
            vehicleId={vehicle.id}
            entries={timeline.entries}
            documentTypes={logistics.documentTypes}
            documentUrls={documentUrls}
            // La página ya cortó con 404 si no ve la logística del vehículo: quien llega acá escribe.
            canWrite={logistics.hasAccess}
            canAttach={permissions.canWriteDocuments}
          />
        }
        bodyworkHint={plataBodyworkHint(bodyworkCard.status)}
        bodyworkCard={
          bodyworkCard.status ? (
            <VehicleBodyworkCard
              status={bodyworkCard.status}
              shopOptions={bodyworkCard.shopOptions}
              canWrite={permissions.canWriteBodywork}
              canEditContacts={
                perspective.role === 'admin' || perspective.role === 'owner'
              }
              onSave={saveVehicleBodywork.bind(null, id)}
              phaseLock={bodyworkCard.phaseLock}
            />
          ) : null
        }
        customsCard={
          <VehicleCustomsCard
            vehicleId={vehicle.id}
            declaration={customsCard.declaration}
            customsWindow={customsCard.customsWindow}
            addable={customsCard.addable}
            brokers={logistics.contactCompanies}
            canWrite={permissions.canWriteCustoms}
            onCreate={createCustomsDeclarationWithVehicle}
            onAdd={addVehicleToCustomsDeclaration}
            onUpdate={updateCustomsDeclaration}
            onRemove={removeVehicleFromCustomsDeclaration}
          />
        }
        partsCard={
          partsCard ? (
            <VehiclePartsCard
              data={partsCard}
              vehicle={{ id: vehicle.id, name: vehicle.name, lot: vehicle.lot }}
            />
          ) : null
        }
      />
    </section>
  )
}
