import {
  itemRoleStyleId,
  resolveColSpan,
} from '@/features/cotizaciones/components/quote-card-template/grid'
import {
  removeCellAt,
  setCellContentAt,
  setCellOverrideAt,
} from '@/features/cotizaciones/lib/card-templates/edit-ops'
import {
  addressKey,
  parentAddress,
  type NodeAddress,
} from '@/features/cotizaciones/lib/card-templates/address'
import type { EditCardDefinition } from '@/features/cotizaciones/hooks/use-card-template-editor'
import type { CardVariableMeta } from '@/features/cotizaciones/lib/card-variables/types'
import type {
  Cell,
  CardContext,
  Content,
  ItemCell,
  QuoteCardDefinition,
  StyleOverride,
} from '@/features/share/quote-card-definition'
import { AdvancedSection } from './advanced-section'
import { ContentSection } from './content-section'
import { ColorsSection } from './colors-section'
import { NodeActions } from './node-actions'
import { countExplicitStyleUsage, countItemColumnUsage } from './usage-counts'

/** «Escribir por el inspector» tiene que coalescer igual que «escribir en
 *  el lugar» (§5, §4.e commit 8 de §14: "un solo paso por sesión") — ambos
 *  caminos mutan con la misma `setCellContentAt`, así que necesitan la
 *  misma `coalesceKey` para producir EXACTAMENTE la misma definición y el
 *  mismo historial. Sólo se aplica a texto: cambiar de tipo de contenido
 *  (Texto→Variable, por ej.) es un clic discreto, no una sesión de tecleo,
 *  y coalescerlo pisaría un paso que el usuario esperaría deshacer aparte. */
function contentEditOptions(address: NodeAddress, content: Content) {
  return content.kind === 'text'
    ? {
        label: 'contenido de la celda',
        coalesceKey: `content:${addressKey(address)}`,
      }
    : { label: 'contenido de la celda' }
}

/**
 * §4.c, fila `item-cell`: contenido segmentado por tipo, color con "auto" y
 * avanzado (rol + cuántas otras lo comparten). "Vaciar" ya muta (content →
 * `blank`); "Escribir" abre el mismo editor en el lugar que el doble clic
 * sobre la tarjeta (§4.e, commit 8 de §14) — sólo si hay texto que escribir.
 * Sin `edit`: sólo lectura, como antes.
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
  onWrite,
  edit,
}: {
  definition: QuoteCardDefinition
  context: CardContext
  groupId: string
  rowId: string
  columnId: string
  cell: ItemCell
  variables: Record<string, CardVariableMeta>
  onSelect: (address: NodeAddress) => void
  onWrite?: (address: NodeAddress) => void
  edit?: EditCardDefinition
}) {
  const address: NodeAddress = { kind: 'item-cell', groupId, rowId, columnId }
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
        {...(edit
          ? {
              onChange: (content: ItemCell['content']) =>
                edit(
                  (d) => setCellContentAt(d, address, content),
                  contentEditOptions(address, content),
                ),
            }
          : {})}
      />
      <ColorsSection
        definition={definition}
        styleId={styleId}
        override={cell.override}
        {...(group?.band != null ? { bandToken: group.band } : {})}
        {...(edit
          ? {
              onChange: (override: StyleOverride | undefined) =>
                edit((d) => setCellOverrideAt(d, address, override), {
                  label: 'color de la celda',
                }),
            }
          : {})}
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
          className="btn btn-ghost btn-sm h-11 lg:h-auto"
        >
          Seleccionar su fila
        </button>
        <button
          type="button"
          onClick={() => onSelect({ kind: 'column', columnId })}
          className="btn btn-ghost btn-sm h-11 lg:h-auto"
        >
          Seleccionar su columna
        </button>
      </div>
      {edit && (
        <NodeActions
          actions={[
            {
              label: 'Vaciar',
              onClick: () =>
                edit((d) => setCellContentAt(d, address, { kind: 'blank' }), {
                  label: 'vaciar celda',
                }),
            },
            ...(onWrite && cell.content.kind === 'text'
              ? [{ label: 'Escribir', onClick: () => onWrite(address) }]
              : []),
          ]}
        />
      )}
    </div>
  )
}

/** §4.c, filas `fixed-cell`/`group-aside`/`totals-aside`: mismas secciones,
 *  con "avanzado" mostrando el span en vez del rol de columna. Sin `edit`:
 *  sólo lectura, como antes. */
export function PlainCellInspector({
  definition,
  context,
  address,
  cell,
  variables,
  canRemove,
  onWrite,
  edit,
}: {
  definition: QuoteCardDefinition
  context: CardContext
  address: NodeAddress
  cell: Cell
  variables: Record<string, CardVariableMeta>
  canRemove: boolean
  onWrite?: (address: NodeAddress) => void
  edit?: EditCardDefinition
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
        {...(edit
          ? {
              onChange: (content: Cell['content']) =>
                edit(
                  (d) => setCellContentAt(d, address, content),
                  contentEditOptions(address, content),
                ),
            }
          : {})}
      />
      <ColorsSection
        definition={definition}
        styleId={cell.style}
        override={cell.override}
        {...(edit
          ? {
              onChange: (override: StyleOverride | undefined) =>
                edit((d) => setCellOverrideAt(d, address, override), {
                  label: 'color de la celda',
                }),
            }
          : {})}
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
      {edit && (
        <NodeActions
          actions={[
            {
              label: 'Vaciar',
              onClick: () =>
                edit((d) => setCellContentAt(d, address, { kind: 'blank' }), {
                  label: 'vaciar celda',
                }),
            },
            ...(canRemove
              ? [
                  {
                    label: 'Quitar celda',
                    danger: true,
                    onClick: () =>
                      edit((d) => removeCellAt(d, address), {
                        label: 'quitar celda',
                        selection: parentAddress(address) ?? { kind: 'card' },
                      }),
                  },
                ]
              : []),
            ...(onWrite && cell.content.kind === 'text'
              ? [{ label: 'Escribir', onClick: () => onWrite(address) }]
              : []),
          ]}
        />
      )}
    </div>
  )
}
