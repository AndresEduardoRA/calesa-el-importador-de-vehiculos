'use client'

import { useState } from 'react'
import type { VehicleState } from '@/types/database'
import type { LogisticsVehicleRow } from '../queries/logistics-vehicles-list'
import { markVisited } from '@/lib/visited-store'
import { LogisticsVehiclesTable } from './logistics-vehicles-table'
import { LogisticsVehicleDrawer } from './vehicle-drawer'

/**
 * Lista + drawer de `/logistica`: dueño de la selección, mismo reparto que
 * `ShipmentsListClient` (tabla/tarjetas presentacionales + un único drawer
 * fuera del `.map()`). Clic en una fila abre el drawer de logística, no
 * navega a `/vehiculos/{id}` — ver la nota de `OperationsBoard`, que hace lo
 * mismo desde el tablero.
 */
export function LogisticsListClient({
  items,
  phases,
  canOpenLogisticsDetail,
}: {
  items: LogisticsVehicleRow[]
  phases: VehicleState[]
  /** Bajado desde la página (`getPerspective()`, server) hasta el footer del
   *  drawer — ver `LogisticsVehicleDrawer`. */
  canOpenLogisticsDetail: boolean
}) {
  const [selected, setSelected] = useState<LogisticsVehicleRow | null>(null)

  return (
    <>
      <LogisticsVehiclesTable
        items={items}
        phases={phases}
        onOpen={(row) => {
          markVisited('vehicle', row.id)
          setSelected(row)
        }}
      />
      <LogisticsVehicleDrawer
        vehicle={selected}
        onClose={() => setSelected(null)}
        canOpenLogisticsDetail={canOpenLogisticsDetail}
      />
    </>
  )
}
