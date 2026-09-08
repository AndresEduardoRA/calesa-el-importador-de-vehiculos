'use client'

import type { LogisticsDrawerContext } from '../../queries/logistics-drawer-context'
import { LogisticsDrawerRelacionesTab } from '../vehicle-drawer/relaciones-tab'

/**
 * La superficie de Relaciones —ficha comercial, cliente y cotizaciones— como
 * sección de la página del vehículo.
 *
 * §B.4 del rediseño pidió conservarla: el prototipo la reduce a una fila
 * "Cliente → Marisol Quiroga" con chevron, pero es **el único camino desde
 * logística a una cotización**, y borrarla dejaría esa puerta sin reemplazo.
 *
 * Se monta el mismo componente del drawer, sin extenderlo: ya resuelve su
 * master/detail in-place con `QuoteMasterDetail` y su botón "Volver", así que
 * no apila un segundo `Drawer` ni pelea con el foco. Sus params van **sin el
 * prefijo `v`** que usa el drawer, para que las dos superficies no se pisen la
 * URL si alguna vez conviven.
 *
 * `onCloseDrawer` no tiene destinatario en una página: no hay drawer que
 * cerrar. Se pasa un no-op en vez de cambiarle el contrato al componente, que
 * sigue vivo en su uso original hasta G11.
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
      <LogisticsDrawerRelacionesTab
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
