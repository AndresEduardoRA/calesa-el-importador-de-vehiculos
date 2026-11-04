'use client'

import { SegmentedControl } from '@/components/ui/segmented-control'
import { dealerContainerLabel } from '@/features/cotizaciones/lib/quote-pairs'
import type { QuoteDetail } from '@/features/cotizaciones/types'

/**
 * «20 pies | 40 pies» arriba de las tabs del drawer de una cotización dealer en pareja (docs/dealer-pareja.md §6.3):
 * cambia a la otra versión sin cerrar el drawer. Siempre se ven las dos opciones, la de 20 primero, con la abierta
 * marcada.
 */
export function QuotePairSwitch({
  current,
  sibling,
  onSelect,
}: {
  current: Pick<QuoteDetail, 'id' | 'dealer_container'>
  sibling: Pick<QuoteDetail, 'id' | 'dealer_container'>
  onSelect: (id: string) => void
}) {
  const options = [current, sibling]
    .flatMap((q) => {
      const label = dealerContainerLabel(q.dealer_container)
      return label === null
        ? []
        : [{ id: q.id, container: q.dealer_container ?? 0, label }]
    })
    .sort((a, b) => a.container - b.container)

  return (
    <SegmentedControl
      ariaLabel="Versión de la pareja dealer"
      className="mb-3"
      value={current.id}
      options={options.map((o) => ({ value: o.id, label: o.label }))}
      onChange={(id) => {
        if (id !== current.id) {
          onSelect(id)
        }
      }}
    />
  )
}
