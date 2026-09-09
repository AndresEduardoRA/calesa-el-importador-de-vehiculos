'use client'

import Link from 'next/link'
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
            El vehículo avanza fase por fase, en el orden de la cadena. Mientras
            está en tránsito, un embarque lo agrupa con otros vehículos del
            mismo barco; mientras se nacionaliza, una declaración aduanera lo
            agrupa con los de la misma DUI. Ninguno de los dos mueve la fase por
            sí solo — avanzar sigue siendo una decisión explícita, vehículo por
            vehículo o en lote.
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
            Si un vehículo lleva muchos días sin cambiar de fase
            {staleDaysDefault != null
              ? ` —hoy, más de ${staleDaysDefault} días, salvo que la fase tenga su propio umbral—`
              : ''}
            , el sistema lo marca como trabado y avisa a dueño y admin al día
            siguiente.
          </p>
        </AccordionSection>

        <AccordionSection title="Una declaración vencida">
          <p className="text-sm text-(--color-ink-soft)">
            Cada declaración aduanera tiene un plazo para pagar sus tributos. Si
            se vence sin que se haya pagado, el sistema la marca como vencida y
            avisa a dueño y admin — hasta que se registre el pago, no antes.
          </p>
        </AccordionSection>
      </div>

      <div className="rounded border border-dashed border-(--color-line-strong) bg-(--color-surface)/50 px-5 py-4">
        <p className="text-sm font-semibold">Antes de que esto funcione</p>
        <ul className="mt-2 space-y-1.5 text-sm text-(--color-ink-soft)">
          <li>
            Puertos de origen y destino —{' '}
            <Link
              href="/configuracion/puertos"
              className="font-medium text-(--color-copper-ink) hover:underline"
            >
              Administrar puertos
            </Link>
            .
          </li>
          <li>
            Navieras y despachantes de aduana —{' '}
            <Link
              href="/configuracion/contactos"
              className="font-medium text-(--color-copper-ink) hover:underline"
            >
              Administrar contactos
            </Link>
            .
          </li>
        </ul>
      </div>
    </div>
  )
}
