import {
  itemRoleStyleId,
  resolveColSpan,
} from '@/features/cotizaciones/components/quote-card-template/grid'
import {
  removeCellAt,
  resizeColumn,
  setCellContentAt,
  setCellOverrideAt,
  setCellSpanAt,
  setStyleWrap,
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

/** §10 caso 5: texto largo que desborda su celda — la capa lo mide después
 *  de dibujar (`CardCanvas`, `scrollWidth > clientWidth`) y acá se ofrecen
 *  las tres salidas: acortar (informativo, no hay botón para eso), ajustar
 *  línea en el rol (con cuántas otras celdas lo comparten, porque tocarlo
 *  las cambia a todas), o ensanchar la columna — sólo en `item-cell`, con
 *  columna propia; en `fixed-cell`/`*-aside` el `span` puede cubrir varias
 *  y ensanchar "la" columna sería ambiguo. */
function OverflowNotice({
  overflowPx,
  styleId,
  shared,
  columnId,
  edit,
}: {
  overflowPx: number
  styleId: string
  shared: number
  columnId?: string
  edit?: EditCardDefinition
}) {
  const px = Math.round(overflowPx)
  return (
    <div className="rounded-md border border-(--color-rust-ink)/40 bg-red-50 p-2.5 text-xs text-(--color-rust-ink) dark:bg-red-500/15">
      <p>
        El texto se pasa ↔ {px} px de su celda. Acortalo, o probá una de estas
        dos salidas — las dos dependen de la cotización de referencia: con otro
        texto más largo puede volver a desbordar.
      </p>
      {edit && (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() =>
              edit((d) => setStyleWrap(d, styleId, true), {
                label: `ajuste de línea del rol «${styleId}»`,
              })
            }
            className="btn btn-secondary btn-sm h-11 lg:h-auto"
          >
            Ajustar línea en su rol ({shared} celda{shared === 1 ? '' : 's'})
          </button>
          {columnId && (
            <button
              type="button"
              onClick={() =>
                edit((d) => resizeColumn(d, columnId, px), {
                  label: 'ancho de columna',
                })
              }
              className="btn btn-secondary btn-sm h-11 lg:h-auto"
            >
              Ensanchar la columna
            </button>
          )}
        </div>
      )}
    </div>
  )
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
  overflowPx,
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
  overflowPx?: number
}) {
  const address: NodeAddress = { kind: 'item-cell', groupId, rowId, columnId }
  const group = definition.groups.find((g) => g.id === groupId)
  const styleId = itemRoleStyleId(columnId)
  const shared = countItemColumnUsage(definition, columnId)

  return (
    <div className="space-y-3">
      {overflowPx != null && (
        <OverflowNotice
          overflowPx={overflowPx}
          styleId={styleId}
          shared={shared}
          columnId={columnId}
          {...(edit ? { edit } : {})}
        />
      )}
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
  overflowPx,
}: {
  definition: QuoteCardDefinition
  context: CardContext
  address: NodeAddress
  cell: Cell
  variables: Record<string, CardVariableMeta>
  canRemove: boolean
  onWrite?: (address: NodeAddress) => void
  edit?: EditCardDefinition
  overflowPx?: number
}) {
  const spanLabel =
    cell.span === 'all'
      ? 'todas'
      : cell.span[0] === cell.span[1]
        ? cell.span[0]
        : `${cell.span[0]} → ${cell.span[1]}`
  const colSpan = resolveColSpan(definition.columns, cell.span)
  const shared = countExplicitStyleUsage(definition, cell.style)
  // §10 caso 2(a): el `span` puede nombrar una columna que ya no existe
  // (pasa al quitar una columna, `columns.ts:9-12`, que a propósito no
  // arregla spans) — el renderer la degrada a `colSpan: 1` en silencio; acá
  // se dice y se ofrece una salida siempre válida.
  const columnIds = new Set(definition.columns.map((c) => c.id))
  const danglingColumns =
    cell.span === 'all'
      ? []
      : [...new Set(cell.span)].filter((id) => !columnIds.has(id))

  return (
    <div className="space-y-3">
      {danglingColumns.length > 0 && (
        <div className="rounded-md border border-(--color-rust-ink)/40 bg-red-50 p-2.5 text-xs text-(--color-rust-ink) dark:bg-red-500/15">
          <p>
            Apunta a {danglingColumns.map((id) => `«${id}»`).join(' y ')}, que
            ya no existe.
          </p>
          {edit && (
            <button
              type="button"
              onClick={() =>
                edit((d) => setCellSpanAt(d, address, 'all'), {
                  label: 'ocupar toda la fila',
                })
              }
              className="btn btn-secondary btn-sm mt-1.5 h-11 lg:h-auto"
            >
              Arreglar: ocupar toda la fila
            </button>
          )}
        </div>
      )}
      {overflowPx != null && (
        <OverflowNotice
          overflowPx={overflowPx}
          styleId={cell.style}
          shared={shared}
          {...(edit ? { edit } : {})}
        />
      )}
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
