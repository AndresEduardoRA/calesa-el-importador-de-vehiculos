'use client'

import { AccordionSection } from '@/components/ui/accordion-section'
import type { FlowExplainerExample } from '../../lib/flow-explainer-model'

export function CasosTab({
  staleDaysDefault,
  blockingExample,
}: {
  staleDaysDefault: number | null
  blockingExample: FlowExplainerExample | null
}) {
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <AccordionSection title="Camino normal" defaultOpen>
          <p className="text-sm text-(--color-ink-soft)">
            El vehículo avanza fase por fase, en el orden de la cadena. Cada
            avance sigue siendo una decisión explícita y conserva su historial.
          </p>
        </AccordionSection>

        <AccordionSection title="Falta un documento">
          <p className="text-sm text-(--color-ink-soft)">
            {blockingExample ? (
              <>
                Si a un vehículo le falta un documento obligatorio de la fase
                siguiente —hoy, por ejemplo,{' '}
                <span className="font-medium text-(--color-ink)">
                  «{blockingExample.documentName}»
                </span>{' '}
                para entrar a{' '}
                <span className="font-medium text-(--color-ink)">
                  «{blockingExample.phase.name}»
                </span>
                — el sistema no lo deja avanzar y dice cuál falta, antes de
                intentarlo siquiera.
              </>
            ) : (
              'Si a un vehículo le falta un documento obligatorio de la fase siguiente, el sistema no lo deja avanzar y dice cuál falta, antes de intentarlo siquiera. Hoy ninguna fase tiene un documento obligatorio configurado.'
            )}
          </p>
        </AccordionSection>

        <AccordionSection title="Un vehículo se atrasa">
          <p className="text-sm text-(--color-ink-soft)">
            {staleDaysDefault === 0
              ? 'La alerta por demora está apagada: ningún vehículo se marca como trabado ni avisa a dueño y admin.'
              : `Si un vehículo lleva muchos días sin cambiar de fase${
                  staleDaysDefault != null
                    ? ` —hoy, más de ${staleDaysDefault} días, salvo que la fase tenga su propio umbral—`
                    : ''
                }, el sistema lo marca como trabado y avisa a dueño y admin al día siguiente.`}
          </p>
        </AccordionSection>
      </div>
    </div>
  )
}
