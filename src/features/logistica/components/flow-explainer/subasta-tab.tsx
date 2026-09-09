'use client'

import { Card } from '@/components/ui/ui'
import type { VehicleState } from '@/types/database'
import { PhaseList } from './phase-list'

export function SubastaTab({
  states,
  onSelect,
}: {
  states: VehicleState[]
  onSelect: (state: VehicleState) => void
}) {
  const initial = states.find((s) => s.is_initial)

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <p className="text-sm text-(--color-ink-soft)">
          Un vehículo se carga en el sistema sin ninguna fase todavía. Recién
          entra al flujo cuando alguien lo mueve explícitamente a un estado
          inicial
          {initial ? (
            <>
              {' '}
              — hoy,{' '}
              <span className="font-medium text-(--color-ink)">
                {initial.name}
              </span>
              .
            </>
          ) : (
            '.'
          )}{' '}
          De ahí sale a subasta ganada o perdida.
        </p>
      </Card>

      <div>
        <p className="kicker mb-2">Antes de la cadena</p>
        <PhaseList
          states={states}
          onSelect={onSelect}
          emptyLabel="No hay fases configuradas antes de la cadena."
        />
      </div>
    </div>
  )
}
