import { notFound } from 'next/navigation'
import { getPerspective } from '@/lib/layout/perspective'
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
import { getDeclarationTaxStatus } from '@/features/logistica/queries/customs-tax-status'
import { taxDueLabel } from '@/features/logistica/lib/tax-payment'
import { daysSince } from '@/features/logistica/lib/days-in-state'
import { VehicleRelationsSection } from '@/features/logistica/components/vehicle-page'
import { changeVehicleStatePhase } from '@/features/logistica/actions/actions'
import { boliviaToday } from '@/lib/dates'

/** Ancla de la sección Relaciones, para la fila `Cliente` de `Pertenece a`. */
const RELATIONS_ANCHOR = 'relaciones'

export const dynamic = 'force-dynamic'

/**
 * Detalle logístico de un vehículo: timeline, embarque/DUI activos, margen
 * real, documentos y gastos. Es la mudanza de la tab "Logística" que vivía en
 * `/vehiculos/{id}` — mismos componentes, mismas queries, mismas actions: solo
 * cambió de casa. La ficha comercial queda con una referencia de solo lectura.
 *
 * Vive en el group `(logistica)`, así que hereda su chrome reducido y —lo
 * importante— su `requireProfile()`: el gate de `src/proxy.ts` se salta con un
 * header de prefetch, y esta página no llama a `requireProfile()` por su
 * cuenta.
 *
 * La ruta es plana (`/logistica/vehiculo/{id}`) y no cuelga del árbol de
 * carpetas: el mismo vehículo se alcanza desde varias carpetas (fase,
 * embarque, declaración), y anidarla multiplicaría URLs para el mismo recurso.
 *
 * **El gate de perspectiva (admin/owner, `notFound()` si no) vive en el
 * layout de `(logistica)`**, no acá — cubre toda la sección de una sola vez.
 * Antes esta página lo repetía por su cuenta; se sacó cuando el layout pasó a
 * cubrirlo, para no tener el mismo chequeo en dos lugares. `getPerspective()`
 * se sigue llamando acá porque `role` alimenta `getVehicleFlow()` (qué
 * destinos de `StateChanger` puede mover este rol), no por el gate.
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
  const { role } = await getPerspective()

  // `getLogisticsPermissions()` ya intersecta el rol real con la perspectiva
  // simulada (permisos_efectivos = permisos(rol_real) ∩ permisos(perspectiva)),
  // así que no hace falta repetir esa lógica acá.
  const [flow, permissions, drawerContext, phaseDurations] = await Promise.all([
    getVehicleFlow(id, role),
    getLogisticsPermissions(),
    getLogisticsDrawerContext(),
    // Vista PRE-AGREGADA, una fila por fase: se consulta entera y sin acotar
    // por ids, que es la excepción que `CLAUDE.md` contempla. Alimenta el
    // denominador de "N d · lo normal acá son M" (Decisión 5 del rediseño:
    // contra el promedio real, no contra `stale_after_days`, que está en NULL
    // en las 12 fases).
    getAvgDaysByPhase(),
  ])
  if (!flow) {
    notFound()
  }

  const { pageData, logistics, blockedReasons, steps } = flow
  const { vehicle, allStates, currentState, targets, history } = pageData

  // El plazo de tributos de la declaración que ampara al vehículo, para la fila
  // «Declaración de aduana» de `Pertenece a`. Es la única cosa que el drawer
  // operativo mostraba y esta página no, y por eso G11 la trajo al retirarlo.
  //
  // Sale de `taxDueLabel()`, la MISMA función que redacta la columna de
  // `/logistica/declaraciones`: así las dos superficies no pueden contar
  // distinto, y —a diferencia del `TaxDueBadge` viejo, que era solo por fecha—
  // esta mira el pago y no pinta vencida una DUI ya pagada.
  const declarationId = logistics.activeCustomsDeclaration?.id ?? null
  // El segundo argumento es solo el plazo de respaldo para cuando el RPC no
  // trae fila (declaración inexistente, o escondida por RLS). Va `null` a
  // propósito: `getVehicleActiveCustomsDeclaration` no proyecta `tax_due_date`,
  // y en ese caso «sin plazo cargado» es la verdad, no un plazo inventado.
  const customsTax = declarationId
    ? await getDeclarationTaxStatus(declarationId, null)
    : null
  const customsTaxDue = customsTax
    ? taxDueLabel(
        {
          duiNumber: logistics.activeCustomsDeclaration?.duiNumber ?? null,
          tax: customsTax,
        },
        boliviaToday(),
      )
    : null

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

  const avgDaysInCurrentPhase = currentState
    ? (phaseDurations.find((row) => row.stateId === currentState.id)?.avgDays ??
      null)
    : null

  // Depende de `permissions.canReadMargin`, así que no puede ir en el mismo
  // Promise.all — `getVehicleMargin` ya corta antes de llamar al RPC cuando es
  // falso, así que esto no le agrega una llamada de red a un asesor.
  const margin = await getVehicleMargin(id, permissions.canReadMargin)

  const subtitle = [
    vehicle.year != null ? String(vehicle.year) : null,
    vehicle.vin ? `VIN ${vehicle.vin}` : null,
  ]
    .filter((part) => part != null)
    .join(' · ')

  return (
    <section className="section space-y-6">
      <MarkVisited kind="vehicle" id={id} />
      <BackLink href="/logistica" label="Logística" />

      {/* Cabecera: identidad + avance de fase, el par que se mira junto */}
      <div className="card px-4 py-4">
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
            blockedReasons={blockedReasons}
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
        stateEnteredAt={stateEnteredAt}
        daysInState={daysInState}
        avgDaysInCurrentPhase={avgDaysInCurrentPhase}
        steps={steps}
        targets={targets}
        blockedReasons={blockedReasons}
        documents={logistics.documents}
        documentTypes={logistics.documentTypes}
        requirementsByState={logistics.requirementsByState}
        expenses={logistics.expenses}
        expenseCategories={logistics.expenseCategories}
        contactCompanies={logistics.contactCompanies}
        canWriteDocuments={permissions.canWriteDocuments}
        canWriteExpenses={permissions.canWriteExpenses}
        activeShipment={logistics.activeShipment}
        activeCustomsDeclaration={logistics.activeCustomsDeclaration}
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
      />
    </section>
  )
}
