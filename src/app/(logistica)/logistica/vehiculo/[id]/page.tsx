import { notFound } from 'next/navigation'
import { getPerspective } from '@/lib/layout/perspective'
import { BackLink } from '@/components/ui/back-link'
import { StateChanger } from '@/features/vehiculos/components/state-changer'
import { VehicleLogisticsDetail } from '@/features/vehiculos/components/vehicle-detail'
import { getVehicleLogisticsPageData } from '@/features/vehiculos/queries/vehicle-logistics-page'
import { getVehicleLogisticsData } from '@/features/vehiculos/queries/vehicle-logistics'
import { getVehicleMargin } from '@/features/vehiculos/queries/vehicle-margin'
import {
  addVehicleExpense,
  updateVehicleExpense,
  deleteVehicleExpense,
} from '@/features/vehiculos/actions/logistics-actions'
import { getLogisticsPermissions } from '@/features/logistica/queries/logistics-permissions'
import { changeVehicleStatePhase } from '@/features/logistica/actions/actions'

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
 * **Bajo perspectiva de asesor la página entera responde `notFound()`.** El
 * link que lleva acá ya se oculta, pero la URL sigue siendo tecleable, y el
 * contenido está gateado por `can_access_vehicle_logistics()`, que resuelve
 * contra el rol REAL — sin este corte, un dueño simulando asesor veía la
 * página completa y la simulación mentía. Es fidelidad de simulación, **no** un
 * límite de seguridad: la RLS, el RPC y las actions siguen evaluando el rol
 * real, exactamente como antes.
 */
export default async function VehicleLogisticsPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const { role } = await getPerspective()
  if (role !== 'admin' && role !== 'owner') {
    notFound()
  }

  const data = await getVehicleLogisticsPageData(id, role)
  if (!data) {
    notFound()
  }

  const { vehicle, allStates, currentState, targets, history } = data

  // `getLogisticsPermissions()` ya intersecta el rol real con la perspectiva
  // simulada (permisos_efectivos = permisos(rol_real) ∩ permisos(perspectiva)),
  // así que no hace falta repetir esa lógica acá.
  const [logistics, permissions] = await Promise.all([
    getVehicleLogisticsData(id),
    getLogisticsPermissions(),
  ])
  // Depende de `permissions.canReadMargin`, así que no puede ir en el mismo
  // Promise.all — `getVehicleMargin` ya corta antes de llamar al RPC cuando es
  // falso, así que esto no le agrega una llamada de red a un asesor.
  const margin = await getVehicleMargin(id, permissions.canReadMargin)

  const blockedReasons: Record<string, string> = {}
  for (const t of targets) {
    const missing = logistics.missingRequirementsByState[t.id]
    if (missing?.length) {
      blockedReasons[t.id] = `Falta: ${missing.join(', ')}`
    }
  }

  const subtitle = [
    vehicle.year != null ? String(vehicle.year) : null,
    vehicle.vin ? `VIN ${vehicle.vin}` : null,
  ]
    .filter((part) => part != null)
    .join(' · ')

  return (
    <section className="section space-y-6">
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
    </section>
  )
}
