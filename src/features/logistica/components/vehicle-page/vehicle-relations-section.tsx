'use client'

import type { LogisticsDrawerContext } from '../../queries/logistics-drawer-context'
import { VehicleRelationsTab } from './relations-tab'

/**
 * La superficie de Relaciones —ficha comercial, cliente y cotizaciones— como
 * sección de la página del vehículo.
 *
 * §B.4 del rediseño pidió conservarla: el prototipo la reduce a una fila
 * "Cliente → Marisol Quiroga" con chevron, pero es **el único camino desde
 * logística a una cotización**, y borrarla dejaría esa puerta sin reemplazo.
 *
 * Monta `VehicleRelationsTab`, que era la tab «Relaciones» del drawer operativo
 * y se mudó a `vehicle-page/` en G11 al retirarse ese drawer. Resuelve su
 * master/detail in-place con `QuoteMasterDetail` y su botón "Volver", así que no
 * apila un segundo `Drawer` ni pelea con el foco.
 *
 * `onCloseDrawer` no tiene destinatario en una página: no hay drawer que
 * cerrar. Se pasa un no-op en vez de cambiarle el contrato a
 * `VehicleQuickDrawerBody`/`LeadQuickDrawerBody`, que sí lo exigen.
 */
export function VehicleRelationsSection({
  vehicleId,
  context,
}: {
  vehicleId: string
  context: LogisticsDrawerContext
}) {
  return (
    <div className="space-y-3">
      <h2 className="text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
        Relaciones
      </h2>
      <VehicleRelationsTab
        vehicleId={vehicleId}
        context={context}
        onCloseDrawer={NOOP}
        relParam="rel"
        vehicleTabParam="ftab"
        vehicleQuoteParam="fcot"
        leadTabParam="ltab"
        quoteTabParam="qtab"
        quoteHistoryParam="qhist"
      />
    </div>
  )
}

function NOOP() {}
