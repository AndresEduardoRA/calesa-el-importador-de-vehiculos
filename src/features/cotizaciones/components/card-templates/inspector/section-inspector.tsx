import {
  labelOf,
  type FixedSection,
  type NodeAddress,
} from '@/features/cotizaciones/lib/card-templates/address'
import type { QuoteCardDefinition } from '@/features/share/quote-card-definition'
import { Section } from './content-section'
import { NodeActions } from './node-actions'

/** §4.c: la lista de filas de un bloque fijo; en Totales, además sus celdas
 *  laterales. */
export function SectionInspector({
  definition,
  section,
  onSelect,
}: {
  definition: QuoteCardDefinition
  section: FixedSection
  onSelect: (address: NodeAddress) => void
}) {
  const rows =
    section === 'totals' ? definition.totals.rows : definition[section]

  return (
    <div className="space-y-3">
      <Section title="Filas">
        {rows.length === 0 ? (
          <p className="text-xs text-(--color-ink-soft)">Sin filas.</p>
        ) : (
          <ul className="space-y-1">
            {rows.map((row) => {
              const address: NodeAddress = {
                kind: 'fixed-row',
                section,
                rowId: row.id,
              }
              return (
                <li key={row.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(address)}
                    className="block w-full rounded px-1.5 py-1 text-left text-xs hover:bg-(--color-surface-2)"
                  >
                    {labelOf(definition, address)}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </Section>

      {section === 'totals' && (
        <Section title="Celdas laterales">
          {definition.totals.aside.length === 0 ? (
            <p className="text-xs text-(--color-ink-soft)">Ninguna.</p>
          ) : (
            <ul className="space-y-1">
              {definition.totals.aside.map((_, i) => {
                const address: NodeAddress = { kind: 'totals-aside', index: i }
                return (
                  <li key={i}>
                    <button
                      type="button"
                      onClick={() => onSelect(address)}
                      className="block w-full rounded px-1.5 py-1 text-left text-xs hover:bg-(--color-surface-2)"
                    >
                      {labelOf(definition, address)}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </Section>
      )}

      <NodeActions
        actions={
          section === 'totals' ? ['+ Fila', '+ Celda lateral'] : ['+ Fila']
        }
      />
    </div>
  )
}
