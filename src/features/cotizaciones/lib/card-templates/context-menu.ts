import { labelOf, type NodeAddress } from './address'
import type {
  Content,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'

// ─────────────────────────────────────────────────────────────────────────
// Menú contextual (docs/rediseno/plantillas-tarjeta-plan.md §4.d, commit 8 de
// §14): pura, sin React — decide QUÉ ofrece el menú para una dirección, con
// las mismas etiquetas que la columna «Acciones» de §4.c (`node-actions.tsx`)
// para que sea de verdad "un atajo": todo lo que ofrece existe también en el
// inspector. Quien llama (`card-templates-admin.tsx`) resuelve cada `id` a
// la misma función de `edit-ops.ts`/`groups.ts` que ya usa el botón
// equivalente del inspector — nunca una mutación paralela. Cada acción trae
// su PROPIA `address`: en una celda de ítem, «Subir fila» actúa sobre la
// FILA agrupada bajo «Fila «GRUA»» (§4.d), no sobre la celda que abrió el
// menú.
//
// Alcance a propósito acotado (§4.d no pide paridad total): reordenar,
// duplicar, eliminar/vaciar y escribir — lo que un clic derecho ahorra más
// seguido. Agregar una fila/columna o quitar una celda lateral siguen
// viviendo sólo en el inspector, porque piden un formulario (una etiqueta,
// a qué columna absorbe el ancho) que un menú no puede ofrecer de un clic.
// ─────────────────────────────────────────────────────────────────────────

export type ContextMenuActionId =
  'move-up' | 'move-down' | 'duplicate' | 'delete' | 'write'

export type ContextMenuEntry =
  | { kind: 'heading'; label: string }
  | { kind: 'separator' }
  | {
      kind: 'action'
      id: ContextMenuActionId
      label: string
      address: NodeAddress
      danger?: boolean
      disabled?: boolean
    }

function rowActionEntries(
  address: NodeAddress,
  label: string,
  index: number,
  count: number,
): ContextMenuEntry[] {
  return [
    {
      kind: 'action',
      id: 'move-up',
      label: `Subir ${label}`,
      address,
      disabled: index <= 0,
    },
    {
      kind: 'action',
      id: 'move-down',
      label: `Bajar ${label}`,
      address,
      disabled: index === -1 || index >= count - 1,
    },
    { kind: 'action', id: 'duplicate', label: 'Duplicar', address },
    { kind: 'action', id: 'delete', label: 'Eliminar', address, danger: true },
  ]
}

/** «Vaciar» siempre; «Escribir» sólo si hay algo que escribir (§4.e abre el
 *  editor en el lugar sólo sobre contenido de texto). */
function cellActionEntries(
  address: NodeAddress,
  cell: { content: Content } | undefined,
): ContextMenuEntry[] {
  return [
    { kind: 'action', id: 'delete', label: 'Vaciar', address },
    ...(cell?.content.kind === 'text'
      ? ([{ kind: 'action', id: 'write', label: 'Escribir', address }] as const)
      : []),
  ]
}

/** Las filas y celdas de una `fixed-row`/`item-row` — o de la fila que
 *  contiene una `fixed-cell`/`item-cell` (§4.d: "en una celda de ítem, las
 *  acciones de fila se ofrecen agrupadas bajo «Fila «GRUA»»"). */
export function contextMenuEntriesFor(
  definition: QuoteCardDefinition,
  address: NodeAddress,
): ContextMenuEntry[] {
  switch (address.kind) {
    case 'fixed-row': {
      const rows =
        address.section === 'totals'
          ? definition.totals.rows
          : definition[address.section]
      const index = rows.findIndex((r) => r.id === address.rowId)
      return rowActionEntries(address, 'fila', index, rows.length)
    }
    case 'item-row': {
      const group = definition.groups.find((g) => g.id === address.groupId)
      const index = group?.rows.findIndex((r) => r.id === address.rowId) ?? -1
      return rowActionEntries(address, 'fila', index, group?.rows.length ?? 0)
    }
    case 'group': {
      const index = definition.groups.findIndex((g) => g.id === address.groupId)
      return rowActionEntries(address, 'grupo', index, definition.groups.length)
    }
    case 'fixed-cell': {
      const rowAddress: NodeAddress = {
        kind: 'fixed-row',
        section: address.section,
        rowId: address.rowId,
      }
      const rows =
        address.section === 'totals'
          ? definition.totals.rows
          : definition[address.section]
      const row = rows.find((r) => r.id === address.rowId)
      const cell = row?.cells[address.index]
      return [
        { kind: 'heading', label: `Fila «${labelOf(definition, rowAddress)}»` },
        ...contextMenuEntriesFor(definition, rowAddress),
        { kind: 'separator' },
        ...cellActionEntries(address, cell),
      ]
    }
    case 'item-cell': {
      const rowAddress: NodeAddress = {
        kind: 'item-row',
        groupId: address.groupId,
        rowId: address.rowId,
      }
      const group = definition.groups.find((g) => g.id === address.groupId)
      const cell = group?.rows.find((r) => r.id === address.rowId)?.cells[
        address.columnId
      ]
      return [
        { kind: 'heading', label: `Fila «${labelOf(definition, rowAddress)}»` },
        ...contextMenuEntriesFor(definition, rowAddress),
        { kind: 'separator' },
        ...cellActionEntries(address, cell),
      ]
    }
    case 'group-aside':
    case 'totals-aside': {
      const cell =
        address.kind === 'group-aside'
          ? definition.groups.find((g) => g.id === address.groupId)?.aside[
              address.index
            ]
          : definition.totals.aside[address.index]
      return cellActionEntries(address, cell)
    }
    default:
      return []
  }
}
