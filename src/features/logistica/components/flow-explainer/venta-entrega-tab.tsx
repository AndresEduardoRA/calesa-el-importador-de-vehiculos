'use client'

import { Card } from '@/components/ui/ui'
import type { VehicleState } from '@/types/database'
import { PhaseList } from './phase-list'

export function VentaEntregaTab({
  states,
  onSelect,
}: {
  states: VehicleState[]
  onSelect: (state: VehicleState) => void
}) {
  return (
    <div className="space-y-4">
      <Card className="p-4">
        <p className="text-sm text-(--color-ink-soft)">
          Al salir de la cadena logística el vehículo sigue este camino
          comercial hasta quedar en manos del cliente.
        </p>
      </Card>

      <div>
        <p className="kicker mb-2">Venta y entrega</p>
        <PhaseList
          states={states}
          onSelect={onSelect}
          emptyLabel="No hay fases configuradas después de la cadena."
        />
      </div>

      <Card className="p-4">
        <p className="text-sm text-(--color-ink-soft)">
          Estas fases no tienen una pantalla propia para que el cliente vea en
          qué va su vehículo: ese seguimiento hoy se comunica por fuera de la
          app.
        </p>
      </Card>
    </div>
  )
}
