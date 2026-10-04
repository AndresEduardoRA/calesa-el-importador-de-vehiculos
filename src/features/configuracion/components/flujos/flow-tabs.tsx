import Link from 'next/link'
import { cn } from '@/lib/utils'
import {
  FLOW_QUERY_VALUE,
  type FlowKind,
} from '@/features/configuracion/lib/flow-model'

const LABEL: Record<FlowKind, string> = {
  usa: 'USA',
  china: 'China',
  parts: 'Repuestos',
}

/**
 * El selector de flujo de `/configuracion/flujos` (§1.1): una pestaña por cada
 * flujo que la persona puede ver, que lleva a `?flujo=`.
 *
 * Son **enlaces**, no un estado de cliente: la pestaña vive en la URL, así que
 * se puede compartir y sobrevive a recargar, y cada una renderiza su propio
 * flujo en el servidor (las dos leen tablas distintas). Sin `'use client'`.
 *
 * El padre le pasa **sólo las pestañas visibles** — `resolveFlowTab` decide
 * cuáles —: un flujo que la persona no puede ver no aparece ni deshabilitado.
 */
export function FlowTabs({
  tabs,
  active,
}: {
  tabs: readonly FlowKind[]
  active: FlowKind
}) {
  return (
    <nav
      aria-label="Flujo"
      className="inline-flex w-full gap-1 rounded-lg border border-(--color-line) bg-(--color-surface-2) p-1 sm:w-auto"
    >
      {tabs.map((kind) => (
        <Link
          key={kind}
          href={`/configuracion/flujos?flujo=${FLOW_QUERY_VALUE[kind]}`}
          aria-current={kind === active ? 'page' : undefined}
          className={cn(
            'flex flex-1 items-center justify-center rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors sm:flex-none sm:px-4',
            kind === active
              ? 'bg-(--color-copper-soft) text-(--color-copper-ink)'
              : 'text-(--color-ink-soft) hover:text-(--color-ink)',
          )}
        >
          {LABEL[kind]}
        </Link>
      ))}
    </nav>
  )
}
