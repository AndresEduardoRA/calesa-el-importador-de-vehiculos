import {
  itemRoleStyleId,
  resolveColSpan,
} from '@/features/cotizaciones/components/quote-card-template/grid'
import type { NodeAddress } from '@/features/cotizaciones/lib/card-templates/address'
import type { CardVariableMeta } from '@/features/cotizaciones/lib/card-variables/types'
import type {
  Cell,
  CardContext,
  ItemCell,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'
import { AdvancedSection } from './advanced-section'
import { ContentSection } from './content-section'
import { ColorsSection } from './colors-section'
import { NodeActions } from './node-actions'
import { countExplicitStyleUsage, countItemColumnUsage } from './usage-counts'

/**
 * §4.c, fila `item-cell`: contenido segmentado por tipo, color con "auto" y
 * avanzado (rol + cuántas otras lo comparten). "Seleccionar su fila/su
 * columna" son las dos únicas acciones que SÍ hacen algo ya (son sólo
 * selección, no mutan nada); el resto queda anotado como pendiente.
 */
export function ItemCellInspector({
  definition,
  context,
  groupId,
  rowId,
  columnId,
  cell,
  variables,
  onSelect,
}: {
  definition: QuoteCardDefinition
  context: CardContext
  groupId: string
  rowId: string
  columnId: string
  cell: ItemCell
  variables: Record<string, CardVariableMeta>
  onSelect: (address: NodeAddress) => void
}) {
  const group = definition.groups.find((g) => g.id === groupId)
  const styleId = itemRoleStyleId(columnId)
  const shared = countItemColumnUsage(definition, columnId)

  return (
    <div className="space-y-3">
      <ContentSection
        definition={definition}
        context={context}
        content={cell.content}
        variables={variables}
      />
      <ColorsSection
        definition={definition}
        styleId={styleId}
        override={cell.override}
        {...(group?.band != null ? { bandToken: group.band } : {})}
      />
      <AdvancedSection
        facts={[
          { label: 'Rol', value: styleId },
          {
            label: 'Lo comparten',
            value: `${shared} celda${shared === 1 ? '' : 's'}`,
          },
        ]}
      />
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => onSelect({ kind: 'item-row', groupId, rowId })}
          className="btn btn-ghost btn-sm"
        >
          Seleccionar su fila
        </button>
        <button
          type="button"
          onClick={() => onSelect({ kind: 'column', columnId })}
          className="btn btn-ghost btn-sm"
        >
          Seleccionar su columna
        </button>
      </div>
      <NodeActions actions={['Vaciar', 'Escribir']} pendingCommit={8} />
    </div>
  )
}

/** §4.c, filas `fixed-cell`/`group-aside`/`totals-aside`: mismas secciones,
 *  con "avanzado" mostrando el span en vez del rol de columna. */
export function PlainCellInspector({
  definition,
  context,
  cell,
  variables,
}: {
  definition: QuoteCardDefinition
  context: CardContext
  cell: Cell
  variables: Record<string, CardVariableMeta>
}) {
  const spanLabel =
    cell.span === 'all'
      ? 'todas'
      : cell.span[0] === cell.span[1]
        ? cell.span[0]
        : `${cell.span[0]} → ${cell.span[1]}`
  const colSpan = resolveColSpan(definition.columns, cell.span)
  const shared = countExplicitStyleUsage(definition, cell.style)

  return (
    <div className="space-y-3">
      <ContentSection
        definition={definition}
        context={context}
        content={cell.content}
        variables={variables}
      />
      <ColorsSection
        definition={definition}
        styleId={cell.style}
        override={cell.override}
      />
      <AdvancedSection
        facts={[
          { label: 'Columnas que ocupa', value: `${spanLabel} (${colSpan})` },
          { label: 'Rol', value: cell.style },
          {
            label: 'Lo comparten',
            value: `${shared} celda${shared === 1 ? '' : 's'}`,
          },
          ...(cell.rowSpan === 'block'
            ? [{ label: 'Alto', value: 'todo el bloque' }]
            : []),
        ]}
      />
      <NodeActions
        actions={['Vaciar', 'Escribir', 'Quitar celda']}
        pendingCommit={8}
      />
    </div>
  )
}
