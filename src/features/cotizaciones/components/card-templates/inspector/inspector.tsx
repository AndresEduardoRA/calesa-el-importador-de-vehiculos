'use client'

import {
  addressKey,
  parentAddress,
  labelOf,
  resolveAddress,
  type NodeAddress,
} from '@/features/cotizaciones/lib/card-templates/address'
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

/**
 * El inspector (docs/rediseno/plantillas-tarjeta-plan.md §4.c): elige por
 * tipo de nodo. Todo de solo lectura todavía — las acciones que mutan están
 * anotadas como pendientes con su commit (`node-actions.tsx`); "Seleccionar
 * su fila/su columna" y "clic recorre" (rol) sí hacen algo ya, porque son
 * sólo selección.
 */
export function Inspector({
  definition,
  context,
  selection,
  onSelect,
  allowedVariables,
  variables,
}: {
  definition: QuoteCardDefinition
  context: CardContext
  selection: NodeAddress
  onSelect: (address: NodeAddress) => void
  allowedVariables: readonly string[]
  variables: Record<string, CardVariableMeta>
}) {
  const node = resolveAddress(definition, selection)
  const breadcrumb = breadcrumbOf(selection)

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

      {!node ? (
        <p className="text-xs text-(--color-rust-ink)">
          Esta dirección ya no existe en la definición actual.
        </p>
      ) : (
        <NodeBody
          definition={definition}
          context={context}
          node={node}
          allowedVariables={allowedVariables}
          variables={variables}
          onSelect={onSelect}
        />
      )}
    </div>
  )
}

function NodeBody({
  definition,
  context,
  node,
  allowedVariables,
  variables,
  onSelect,
}: {
  definition: QuoteCardDefinition
  context: CardContext
  node: NonNullable<ReturnType<typeof resolveAddress>>
  allowedVariables: readonly string[]
  variables: Record<string, CardVariableMeta>
  onSelect: (address: NodeAddress) => void
}) {
  switch (node.kind) {
    case 'card':
      return (
        <OverviewInspector
          definition={definition}
          allowedVariables={allowedVariables}
          onSelect={onSelect}
        />
      )
    case 'column':
      return <ColumnInspector column={node.column} />
    case 'section':
      return (
        <SectionInspector
          definition={definition}
          section={node.section}
          onSelect={onSelect}
        />
      )
    case 'fixed-row':
      return (
        <FixedRowInspector
          definition={definition}
          section={node.section}
          row={node.row}
          context={context}
          onSelect={onSelect}
        />
      )
    case 'group':
      return (
        <GroupInspector
          definition={definition}
          group={node.group}
          onSelect={onSelect}
        />
      )
    case 'item-row':
      return (
        <ItemRowInspector
          definition={definition}
          groupId={node.group.id}
          row={node.row}
          context={context}
          onSelect={onSelect}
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
        />
      ) : (
        <UnknownNodeInspector kind={node.cell.content.kind} raw={node.cell} />
      )
    case 'fixed-cell':
    case 'group-aside':
    case 'totals-aside':
      return KNOWN_CONTENT_KINDS.has(node.cell.content.kind) ? (
        <PlainCellInspector
          definition={definition}
          context={context}
          cell={node.cell}
          variables={variables}
        />
      ) : (
        <UnknownNodeInspector kind={node.cell.content.kind} raw={node.cell} />
      )
    case 'role':
      return (
        <RoleInspector
          definition={definition}
          styleId={node.styleId}
          style={node.style}
          onSelect={onSelect}
        />
      )
  }
}
