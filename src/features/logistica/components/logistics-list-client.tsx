'use client'

import { useEffect } from 'react'
import { useUrlState } from '@/hooks/use-url-state'
import type { VehicleState } from '@/types/database'
import type { LogisticsVehicleRow } from '../queries/logistics-vehicles-list'
import type { LogisticsDrawerContext } from '../queries/logistics-drawer-context'
import { markVisited } from '@/lib/visited-store'
import { LogisticsVehiclesTable } from './logistics-vehicles-table'
import { LogisticsVehicleDrawer } from './vehicle-drawer'

/**
 * Lista + drawer de `/logistica`: dueño de la selección, mismo reparto que
 * `ShipmentsListClient` (tabla/tarjetas presentacionales + un único drawer
 * fuera del `.map()`). Clic en una fila abre el drawer de logística, no
 * navega a `/vehiculos/{id}` — ver la nota de `OperationsBoard`, que hace lo
 * mismo desde el tablero.
 *
 * Qué vehículo está abierto vive en la URL (`?v=`), junto con la tab y la
 * sub-vista del drawer: recargar, compartir el enlace o volver de editar una
 * cotización reabre exactamente la misma superficie. Es el patrón de
 * `VehiclesListClient`, incluida la limpieza del id que queda huérfano al
 * cambiar de filtro o de página.
 */
export function LogisticsListClient({
  items,
  phases,
  context,
}: {
  items: LogisticsVehicleRow[]
  phases: VehicleState[]
  /** Sesión y permisos del drawer — resueltos server-side por la página. */
  context: LogisticsDrawerContext
}) {
  const [selectedId, setSelectedId] = useUrlState('v', { history: 'push' })

  const selected = selectedId
    ? (items.find((row) => row.id === selectedId) ?? null)
    : null

  useEffect(() => {
    if (selectedId && !selected) {
      setSelectedId(null)
    }
  }, [selectedId, selected, setSelectedId])

  return (
    <>
      <LogisticsVehiclesTable
        items={items}
        phases={phases}
        onOpen={(row) => {
          markVisited('vehicle', row.id)
          setSelectedId(row.id)
        }}
      />
      <LogisticsVehicleDrawer
        vehicle={selected}
        onClose={() => setSelectedId(null)}
        context={context}
        paramPrefix="v"
      />
    </>
  )
}
