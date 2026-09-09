'use client'

import { Card } from '@/components/ui/ui'
import { AccordionSection } from '@/components/ui/accordion-section'
import type { VehicleState } from '@/types/database'
import { LogisticsStepper } from '../stepper'
import { deriveLogisticsSteps } from '../../lib/stepper-status'
import { BarChart, type BarChartRow, PanelCard } from '../panel'
import type { FlowExplainerExample } from '../../lib/flow-explainer-model'
import { PhaseList } from './phase-list'

/**
 * El gráfico principal del tramo de la cadena: reusa `LogisticsStepper`
 * —el mismo componente de la ficha de un vehículo real— sobre el catálogo
 * completo, sin vehículo detrás. `deriveLogisticsSteps` con `currentState:
 * null` y sin historial deja las 12 fases en `sin_registro`: es la lectura
 * honesta cuando no se está describiendo el recorrido de nadie en particular.
 */
export function CadenaTab({
  states,
  chain,
  retired,
  vehicleCounts,
  blockingExample,
  onSelect,
}: {
  states: VehicleState[]
  chain: VehicleState[]
  retired: VehicleState[]
  vehicleCounts: Record<string, number> | null
  blockingExample: FlowExplainerExample | null
  onSelect: (state: VehicleState) => void
}) {
  const steps = deriveLogisticsSteps({
    allStates: states,
    currentState: null,
    blockedReasons: {},
    history: [],
  })

  const rows: BarChartRow[] = chain.map((state) => ({
    id: state.id,
    label: state.name,
    value: vehicleCounts ? (vehicleCounts[state.id] ?? 0) : null,
    dotColor: state.color,
  }))

  return (
    <div className="space-y-4">
      <LogisticsStepper
        steps={steps}
        daysInCurrentPhase={null}
        elapsedDays={null}
        remaining={null}
        title="Las fases de la cadena, en el orden en que pasan"
        showMeta={false}
      />

      <Card className="p-4">
        <p className="text-sm text-(--color-ink-soft)">
          Acá entran un{' '}
          <span className="font-medium text-(--color-ink)">embarque</span> y una{' '}
          <span className="font-medium text-(--color-ink)">
            declaración aduanera
          </span>
          . Ninguno de los dos es una fase más: son formas de agrupar varios
          vehículos para operar sobre todos a la vez (asignar flete, cargar
          tributos, avanzarlos en lote). Un vehículo sigue avanzando fase por
          fase aunque esté agrupado en uno.
        </p>
      </Card>

      <PanelCard
        title="Vehículos en cada fase, hoy"
        hint="En el orden de la cadena."
      >
        <BarChart rows={rows} unit="veh." />
      </PanelCard>

      <AccordionSection title="¿Qué hace avanzar una fase, y qué la bloquea?">
        <ol className="list-decimal space-y-1.5 pl-4 text-sm text-(--color-ink-soft)">
          <li>El vehículo tiene que existir y no estar borrado.</li>
          <li>La fase de destino tiene que existir y seguir vigente.</li>
          <li>
            Tiene que haber un camino configurado entre la fase actual y la de
            destino.
          </li>
          <li>
            Dueño y admin siempre pueden moverlo; un asesor solo si esa fase se
            lo permite explícitamente.
          </li>
          <li>
            Ningún documento{' '}
            <span className="font-medium text-(--color-ink)">obligatorio</span>{' '}
            de la fase de destino puede faltar, aprobado.
            {blockingExample && (
              <>
                {' '}
                Por ejemplo, hoy{' '}
                <span className="font-medium text-(--color-ink)">
                  «{blockingExample.phase.name}»
                </span>{' '}
                exige{' '}
                <span className="font-medium text-(--color-ink)">
                  «{blockingExample.documentName}»
                </span>{' '}
                antes de dejar entrar a un vehículo.
              </>
            )}
          </li>
        </ol>
      </AccordionSection>

      <AccordionSection
        title="Fases que ya no se usan"
        meta={retired.length || undefined}
      >
        <p className="mb-2 text-sm text-(--color-ink-soft)">
          Un ciclo más simple de tres fases las reemplazó. Ya no se puede mover
          ningún vehículo a ellas, pero los vehículos que las tienen en su
          historial las conservan.
        </p>
        <PhaseList
          states={retired}
          onSelect={onSelect}
          emptyLabel="No hay fases jubiladas."
        />
      </AccordionSection>
    </div>
  )
}
