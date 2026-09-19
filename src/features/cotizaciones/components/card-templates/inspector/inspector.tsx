'use client'

import {
  addressKey,
  parentAddress,
  labelOf,
  resolveAddress,
  type NodeAddress,
} from '@/features/cotizaciones/lib/card-templates/address'
import type { EditCardDefinition } from '@/features/cotizaciones/hooks/use-card-template-editor'
import type { CardTemplateVersionHistoryRow } from '@/features/cotizaciones/queries/card-template-version-history'
import type { CardVariableMeta } from '@/features/cotizaciones/lib/card-variables/types'
import type {
  CardContext,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'
import { cn } from '@/lib/utils'
import { OverviewInspector } from './overview-inspector'
import { ColumnInspector } from './column-inspector'
import { SectionInspector } from './section-inspector'
import { FixedRowInspector } from './fixed-row-inspector'
import { GroupInspector } from './group-inspector'
import { ItemRowInspector } from './item-row-inspector'
import { ItemCellInspector, PlainCellInspector } from './cell-inspector'
import { RoleInspector } from './role-inspector'
import { UnknownNodeInspector } from './unknown-node-inspector'

const KNOWN_CONTENT_KINDS = new Set(['text', 'value', 'logo', 'blank'])

function breadcrumbOf(address: NodeAddress): NodeAddress[] {
  const chain = [address]
  let current: NodeAddress | undefined = address
  while ((current = parentAddress(current))) {
    chain.unshift(current)
  }
  return chain
}

export interface InspectorVersionsProps {
  history: CardTemplateVersionHistoryRow[]
  historySelectedId: string | null
  isEditingSelected: boolean
  busy: boolean
  onSelectVersion: (row: CardTemplateVersionHistoryRow) => void
  onLoadIntoDraft: (row: CardTemplateVersionHistoryRow) => void
  onDiscardDraft: (row: CardTemplateVersionHistoryRow) => void
}

/**
 * El inspector (docs/rediseno/plantillas-tarjeta-plan.md §4.c): elige por
 * tipo de nodo, y compone los mismos controles chicos que componían los ocho
 * paneles (commit 6 de §14, §11). Sin `edit` — viendo una versión que no es
 * el borrador, §10 caso 6 — todo el inspector es de solo lectura: los mismos
 * valores, sin controles.
 */
export function Inspector({
  definition,
  context,
  selection,
  onSelect,
  onWrite,
  allowedVariables,
  variables,
  edit,
  versions,
  overflow,
}: {
  definition: QuoteCardDefinition
  context: CardContext
  selection: NodeAddress
  onSelect: (address: NodeAddress) => void
  /** «Escribir» (§4.c, commit 8 de §14): abre el mismo editor en el lugar
   *  que el doble clic sobre la tarjeta — un atajo del inspector, no una
   *  mutación propia. */
  onWrite?: (address: NodeAddress) => void
  allowedVariables: readonly string[]
  variables: Record<string, CardVariableMeta>
  edit?: EditCardDefinition
  versions: InspectorVersionsProps
  /** §10 caso 5: `addressKey → px` de cada celda que desborda su `<td>`
   *  (`CardCanvas`, medido después de dibujar). */
  overflow?: Map<string, number>
}) {
  const node = resolveAddress(definition, selection)
  const breadcrumb = breadcrumbOf(selection)
  const overflowPx = overflow?.get(addressKey(selection))

  return (
    <div
      className="flex max-h-full flex-col gap-3 overflow-y-auto rounded-lg border border-(--color-line) bg-(--color-surface) p-4"
      aria-live="polite"
    >
      <nav className="flex flex-wrap items-center gap-1 text-xs text-(--color-ink-faint)">
        {breadcrumb.map((address, i) => (
          <span key={addressKey(address)} className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onSelect(address)}
              className={cn(
                'flex min-h-11 items-center hover:text-(--color-ink) lg:min-h-0',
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

      {!node ? (
        <p className="text-xs text-(--color-rust-ink)">
          Esta dirección ya no existe en la definición actual.
        </p>
      ) : (
        <NodeBody
          definition={definition}
          context={context}
          node={node}
          selection={selection}
          allowedVariables={allowedVariables}
          variables={variables}
          onSelect={onSelect}
          {...(onWrite ? { onWrite } : {})}
          {...(edit ? { edit } : {})}
          versions={versions}
          {...(overflowPx != null ? { overflowPx } : {})}
        />
      )}
    </div>
  )
}

function NodeBody({
  definition,
  context,
  node,
  selection,
  allowedVariables,
  variables,
  onSelect,
  onWrite,
  edit,
  versions,
  overflowPx,
}: {
  definition: QuoteCardDefinition
  context: CardContext
  node: NonNullable<ReturnType<typeof resolveAddress>>
  selection: NodeAddress
  allowedVariables: readonly string[]
  variables: Record<string, CardVariableMeta>
  onSelect: (address: NodeAddress) => void
  onWrite?: (address: NodeAddress) => void
  edit?: EditCardDefinition
  versions: InspectorVersionsProps
  overflowPx?: number
}) {
  switch (node.kind) {
    case 'card':
      return (
        <OverviewInspector
          definition={definition}
          allowedVariables={allowedVariables}
          onSelect={onSelect}
          {...(edit ? { edit } : {})}
          history={versions.history}
          historySelectedId={versions.historySelectedId}
          isEditingSelected={versions.isEditingSelected}
          busy={versions.busy}
          onSelectVersion={versions.onSelectVersion}
          onLoadIntoDraft={versions.onLoadIntoDraft}
          onDiscardDraft={versions.onDiscardDraft}
        />
      )
    case 'column':
      return (
        <ColumnInspector
          definition={definition}
          column={node.column}
          {...(edit ? { edit } : {})}
        />
      )
    case 'section':
      return (
        <SectionInspector
          definition={definition}
          section={node.section}
          onSelect={onSelect}
          {...(edit ? { edit } : {})}
        />
      )
    case 'fixed-row':
      return (
        <FixedRowInspector
          definition={definition}
          section={node.section}
          row={node.row}
          context={context}
          variables={variables}
          onSelect={onSelect}
          {...(edit ? { edit } : {})}
        />
      )
    case 'group':
      return (
        <GroupInspector
          definition={definition}
          group={node.group}
          onSelect={onSelect}
          {...(edit ? { edit } : {})}
        />
      )
    case 'item-row':
      return (
        <ItemRowInspector
          definition={definition}
          groupId={node.group.id}
          row={node.row}
          context={context}
          variables={variables}
          onSelect={onSelect}
          {...(edit ? { edit } : {})}
        />
      )
    case 'item-cell':
      return KNOWN_CONTENT_KINDS.has(node.cell.content.kind) ? (
        <ItemCellInspector
          definition={definition}
          context={context}
          groupId={node.group.id}
          rowId={node.row.id}
          columnId={node.columnId}
          cell={node.cell}
          variables={variables}
          onSelect={onSelect}
          {...(onWrite ? { onWrite } : {})}
          {...(edit ? { edit } : {})}
          {...(overflowPx != null ? { overflowPx } : {})}
        />
      ) : (
        <UnknownNodeInspector
          kind={node.cell.content.kind}
          raw={node.cell}
          address={selection}
          {...(edit ? { edit } : {})}
        />
      )
    case 'fixed-cell':
      return KNOWN_CONTENT_KINDS.has(node.cell.content.kind) ? (
        <PlainCellInspector
          definition={definition}
          context={context}
          address={selection}
          cell={node.cell}
          variables={variables}
          canRemove={node.row.cells.length > 1}
          {...(onWrite ? { onWrite } : {})}
          {...(edit ? { edit } : {})}
          {...(overflowPx != null ? { overflowPx } : {})}
        />
      ) : (
        <UnknownNodeInspector
          kind={node.cell.content.kind}
          raw={node.cell}
          address={selection}
          {...(edit ? { edit } : {})}
        />
      )
    case 'group-aside':
    case 'totals-aside':
      return KNOWN_CONTENT_KINDS.has(node.cell.content.kind) ? (
        <PlainCellInspector
          definition={definition}
          context={context}
          address={selection}
          cell={node.cell}
          variables={variables}
          canRemove
          {...(onWrite ? { onWrite } : {})}
          {...(edit ? { edit } : {})}
          {...(overflowPx != null ? { overflowPx } : {})}
        />
      ) : (
        <UnknownNodeInspector
          kind={node.cell.content.kind}
          raw={node.cell}
          address={selection}
          {...(edit ? { edit } : {})}
        />
      )
    case 'role':
      return (
        <RoleInspector
          definition={definition}
          styleId={node.styleId}
          style={node.style}
          onSelect={onSelect}
          {...(edit ? { edit } : {})}
        />
      )
  }
}
