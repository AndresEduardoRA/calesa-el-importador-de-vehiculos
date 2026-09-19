import type { QuoteCardDefinition } from '@/features/share/quote-card-definition'
import { diffCardDefinition } from './diff'
import { addressesEqual, type NodeAddress } from './address'

// ─────────────────────────────────────────────────────────────────────────
// Deshacer/rehacer del editor de plantillas (docs/rediseno/
// plantillas-tarjeta-plan.md §5). Sigue el precedente de
// `share/editor/hooks/use-editor-doc.ts` (pasado/presente/futuro, "no gastar
// paso si no cambió nada" por `===`, "toda acción nueva vacía el futuro"),
// con tres diferencias que pide el plan: la selección VIAJA con cada paso
// (§4.g), hay coalescencia explícita por `coalesceKey` (§5) y esto es un
// reducer PURO en `lib/` — sin `useReducer`, sin React —, porque una
// mutación de definición no es sólo "reemplazar el documento": necesita
// saber qué había seleccionado antes y después para poder restaurarlo. El
// hook por origen que lo envuelve (`hooks/use-card-template-editor.ts`)
// nace en el commit 6.
// ─────────────────────────────────────────────────────────────────────────

/** Tope de pasos por origen (§5 del plan): las mutaciones son inmutables y
 *  comparten las ramas que no tocan, así que el costo es proporcional a lo
 *  cambiado, no al tamaño de la definición. */
export const HISTORY_LIMIT = 100

export interface CardHistoryEntry {
  definition: QuoteCardDefinition
  selectionBefore: NodeAddress
  selectionAfter: NodeAddress
  label: string
  coalesceKey?: string
}

export interface CardHistoryState {
  /** La definición antes del primer paso de `past` — lo que queda si se
   *  deshace todo. */
  base: QuoteCardDefinition
  past: CardHistoryEntry[]
  present: QuoteCardDefinition
  future: CardHistoryEntry[]
  selection: NodeAddress
  /** La última definición confirmada por el servidor (guardada, publicada o
   *  cargada) — contra la que se mide "hay cambios sin guardar" (§5, §7.a). */
  saved: QuoteCardDefinition
}

const CARD_SELECTION: NodeAddress = { kind: 'card' }

export function createCardHistory(
  definition: QuoteCardDefinition,
  saved: QuoteCardDefinition = definition,
): CardHistoryState {
  return {
    base: definition,
    past: [],
    present: definition,
    future: [],
    selection: CARD_SELECTION,
    saved,
  }
}

export type CardHistoryAction =
  | {
      type: 'push'
      definition: QuoteCardDefinition
      selectionBefore: NodeAddress
      selectionAfter: NodeAddress
      label: string
      coalesceKey?: string
    }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'select'; selection: NodeAddress }
  | { type: 'markSaved' }
  | {
      type: 'discard'
      selectionBefore: NodeAddress
      selectionAfter: NodeAddress
    }
  | { type: 'reset'; definition: QuoteCardDefinition }

function definitionBeforeLast(state: CardHistoryState): QuoteCardDefinition {
  const beforeLast = state.past[state.past.length - 2]
  return beforeLast ? beforeLast.definition : state.base
}

/** Agrega un paso — o, si `coalesceKey` coincide con el del último paso, lo
 *  funde en él (§5: "una sesión de escritura es un solo paso"). No hace
 *  nada si `definition` es referencialmente igual al presente. */
function pushEntry(
  state: CardHistoryState,
  entry: {
    definition: QuoteCardDefinition
    selectionBefore: NodeAddress
    selectionAfter: NodeAddress
    label: string
    coalesceKey?: string
  },
): CardHistoryState {
  if (entry.definition === state.present) {
    return state
  }

  const lastPast = state.past[state.past.length - 1]
  const coalesces =
    entry.coalesceKey != null && lastPast?.coalesceKey === entry.coalesceKey

  if (coalesces) {
    const merged: CardHistoryEntry = {
      ...lastPast,
      definition: entry.definition,
      selectionAfter: entry.selectionAfter,
      label: entry.label,
    }
    return {
      ...state,
      past: [...state.past.slice(0, -1), merged],
      present: entry.definition,
      future: [],
      selection: entry.selectionAfter,
    }
  }

  const grown = [
    ...state.past,
    {
      definition: entry.definition,
      selectionBefore: entry.selectionBefore,
      selectionAfter: entry.selectionAfter,
      label: entry.label,
      ...(entry.coalesceKey != null ? { coalesceKey: entry.coalesceKey } : {}),
    },
  ]
  const overflow = grown.length - HISTORY_LIMIT
  const past = overflow > 0 ? grown.slice(overflow) : grown
  const base = overflow > 0 ? grown[overflow - 1]!.definition : state.base

  return {
    ...state,
    base,
    past,
    present: entry.definition,
    future: [],
    selection: entry.selectionAfter,
  }
}

export function cardHistoryReducer(
  state: CardHistoryState,
  action: CardHistoryAction,
): CardHistoryState {
  switch (action.type) {
    case 'push':
      return pushEntry(state, action)

    case 'discard':
      return pushEntry(state, {
        definition: state.saved,
        selectionBefore: action.selectionBefore,
        selectionAfter: action.selectionAfter,
        label: 'Descartar',
      })

    case 'undo': {
      const last = state.past[state.past.length - 1]
      if (!last) {
        return state
      }
      return {
        ...state,
        past: state.past.slice(0, -1),
        present: definitionBeforeLast(state),
        future: [last, ...state.future],
        selection: last.selectionBefore,
      }
    }

    case 'redo': {
      const next = state.future[0]
      if (!next) {
        return state
      }
      return {
        ...state,
        past: [...state.past, next],
        present: next.definition,
        future: state.future.slice(1),
        selection: next.selectionAfter,
      }
    }

    case 'select':
      return addressesEqual(action.selection, state.selection)
        ? state
        : { ...state, selection: action.selection }

    case 'markSaved':
      return state.saved === state.present
        ? state
        : { ...state, saved: state.present }

    case 'reset':
      return createCardHistory(action.definition)

    default:
      return state
  }
}

export function canUndo(state: CardHistoryState): boolean {
  return state.past.length > 0
}

export function canRedo(state: CardHistoryState): boolean {
  return state.future.length > 0
}

export function undoLabel(state: CardHistoryState): string | undefined {
  return state.past[state.past.length - 1]?.label
}

export function redoLabel(state: CardHistoryState): string | undefined {
  return state.future[0]?.label
}

/** «Hay cambios sin guardar» (§5, §7.a): el mismo cálculo de
 *  `card-templates-admin.tsx:93-96`, contra `diffCardDefinition`. Deshacer
 *  hasta lo guardado deja la pantalla limpia porque compara por VALOR, no
 *  por referencia. */
export function hasUnsavedChanges(state: CardHistoryState): boolean {
  return diffCardDefinition(state.saved, state.present).length > 0
}
