import {
  labelOf,
  type NodeAddress,
} from '@/features/cotizaciones/lib/card-templates/address'
import type {
  Group,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'
import { Row, Section } from './content-section'
import { NodeActions } from './node-actions'

function Swatch({ hex }: { hex: string }) {
  return (
    <span
      className="inline-block size-3.5 rounded-sm border border-(--color-line) align-text-bottom"
      style={{ background: hex }}
    />
  )
}

/** §4.c: banda, celdas laterales (cambio y plazo) y filas del grupo. */
export function GroupInspector({
  definition,
  group,
  onSelect,
}: {
  definition: QuoteCardDefinition
  group: Group
  onSelect: (address: NodeAddress) => void
}) {
  return (
    <div className="space-y-3">
      <Section title="Banda">
        {group.band ? (
          <div className="flex items-center gap-1.5 text-xs">
            <Swatch hex={definition.palette[group.band] ?? '#ffffff'} />
            <span className="font-mono">{group.band}</span>
          </div>
        ) : (
          <p className="text-xs text-(--color-ink-soft)">Sin banda.</p>
        )}
      </Section>

      <Section title="Cambio y plazo">
        {group.aside.length === 0 ? (
          <p className="text-xs text-(--color-ink-soft)">
            Ninguna celda lateral.
          </p>
        ) : (
          <ul className="space-y-1">
            {group.aside.map((_, i) => {
              const address: NodeAddress = {
                kind: 'group-aside',
                groupId: group.id,
                index: i,
              }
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

      <Section title="Filas">
        {group.rows.length === 0 ? (
          <p className="text-xs text-(--color-ink-soft)">
            Sin filas: no se dibuja.
          </p>
        ) : (
          <ul className="space-y-1">
            {group.rows.map((row) => {
              const address: NodeAddress = {
                kind: 'item-row',
                groupId: group.id,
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

      <Row
        label="Ocultar si queda sin filas"
        value={String(group.hideWhenEmpty)}
      />
      <NodeActions
        actions={['Subir', 'Bajar', 'Duplicar', 'Eliminar', '+ Grupo debajo']}
      />
    </div>
  )
}
