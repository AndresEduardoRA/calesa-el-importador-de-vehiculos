'use client'

import {
  addressKey,
  parentAddress,
  labelOf,
  resolveAddress,
  type NodeAddress,
} from '@/features/cotizaciones/lib/card-templates/address'
import type { QuoteCardDefinition } from '@/features/share/quote-card-definition'
import { cn } from '@/lib/utils'

function breadcrumbOf(address: NodeAddress): NodeAddress[] {
  const chain = [address]
  let current: NodeAddress | undefined = address
  while ((current = parentAddress(current))) {
    chain.unshift(current)
  }
  return chain
}

/**
 * El inspector (docs/rediseno/plantillas-tarjeta-plan.md §4.c): elige por
 * tipo de nodo. Esta primera versión sólo muestra dónde se está parado —
 * migas + título — y confirma que la dirección resuelve; el contenido por
 * tipo (§4.c) llega en el próximo commit.
 */
export function Inspector({
  definition,
  selection,
  onSelect,
}: {
  definition: QuoteCardDefinition
  selection: NodeAddress
  onSelect: (address: NodeAddress) => void
}) {
  const node = resolveAddress(definition, selection)
  const breadcrumb = breadcrumbOf(selection)

  return (
    <div
      className="space-y-3 rounded-lg border border-(--color-line) bg-(--color-surface) p-4"
      aria-live="polite"
    >
      <nav className="flex flex-wrap items-center gap-1 text-xs text-(--color-ink-faint)">
        {breadcrumb.map((address, i) => (
          <span key={addressKey(address)} className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onSelect(address)}
              className={cn(
                'hover:text-(--color-ink)',
                i === breadcrumb.length - 1 && 'font-medium text-(--color-ink)',
              )}
            >
              {labelOf(definition, address)}
            </button>
            {i < breadcrumb.length - 1 && <span aria-hidden>›</span>}
          </span>
        ))}
      </nav>

      <h3 className="text-sm font-semibold text-(--color-ink)">
        {labelOf(definition, selection)}
      </h3>
      <p className="text-xs text-(--color-ink-faint)">Tipo: {selection.kind}</p>

      {!node && (
        <p className="text-xs text-(--color-rust-ink)">
          Esta dirección ya no existe en la definición actual.
        </p>
      )}
    </div>
  )
}
