'use client'

import { useMemo, useReducer } from 'react'
import {
  canRedo,
  canUndo,
  cardHistoryReducer,
  createCardHistory,
  hasUnsavedChanges,
  redoLabel,
  undoLabel,
  type CardHistoryState,
} from '@/features/cotizaciones/lib/card-templates/history'
import type { NodeAddress } from '@/features/cotizaciones/lib/card-templates/address'
import type { QuoteCardDefinition } from '@/features/share/quote-card-definition'
import type { ImportSource } from '@/types/database'

// ─────────────────────────────────────────────────────────────────────────
// Estado del editor de plantillas POR ORIGEN (docs/rediseno/
// plantillas-tarjeta-plan.md §5, §7.a, commit 6 de §14): envuelve el reducer
// puro de `lib/card-templates/history.ts` en un `Map` — cambiar de pestaña
// de origen nunca pierde el historial de la otra (decisión 3 del plan).
//
// A propósito NO se resincroniza solo cuando cambian las props del servidor:
// eso pisaría el historial después de "Guardar borrador" (§5: "deshacer
// después de guardar vuelve a dejar cambios sin guardar", el historial se
// CONSERVA). En vez de inferir la intención comparando JSON, quien llama
// (`card-templates-admin.tsx`) ya sabe qué pasó en cada operación del
// servidor y llama al método que corresponde: `markSaved` después de guardar
// (mueve sólo el puntero de "guardado", conserva pasado/futuro) o
// `resetOrigin` después de publicar/descartar/cargar una versión (esas SÍ
// vacían el historial, con la definición que el propio llamador ya tiene a
// mano — no hace falta esperar el `router.refresh()`).
// ─────────────────────────────────────────────────────────────────────────

const ORIGINS: readonly ImportSource[] = ['usa', 'china', 'office']

type HistoryMap = Partial<Record<ImportSource, CardHistoryState>>

type Action =
  | {
      type: 'edit'
      origin: ImportSource
      mutate: (definition: QuoteCardDefinition) => QuoteCardDefinition
      label: string
      selection?: NodeAddress
      coalesceKey?: string
    }
  | { type: 'select'; origin: ImportSource; selection: NodeAddress }
  | { type: 'undo'; origin: ImportSource }
  | { type: 'redo'; origin: ImportSource }
  | { type: 'discardChanges'; origin: ImportSource }
  | { type: 'markSaved'; origin: ImportSource }
  | { type: 'reset'; origin: ImportSource; definition: QuoteCardDefinition }

function initHistories(
  baseDefinitions: Partial<Record<ImportSource, QuoteCardDefinition>>,
): HistoryMap {
  const out: HistoryMap = {}
  for (const origin of ORIGINS) {
    const base = baseDefinitions[origin]
    if (base) {
      out[origin] = createCardHistory(base)
    }
  }
  return out
}

function reducer(state: HistoryMap, action: Action): HistoryMap {
  if (action.type === 'reset') {
    return { ...state, [action.origin]: createCardHistory(action.definition) }
  }

  const current = state[action.origin]
  if (!current) {
    return state
  }

  switch (action.type) {
    case 'edit': {
      const nextDefinition = action.mutate(current.present)
      const next = cardHistoryReducer(current, {
        type: 'push',
        definition: nextDefinition,
        selectionBefore: current.selection,
        selectionAfter: action.selection ?? current.selection,
        label: action.label,
        ...(action.coalesceKey != null
          ? { coalesceKey: action.coalesceKey }
          : {}),
      })
      return next === current ? state : { ...state, [action.origin]: next }
    }
    case 'select': {
      const next = cardHistoryReducer(current, {
        type: 'select',
        selection: action.selection,
      })
      return next === current ? state : { ...state, [action.origin]: next }
    }
    case 'undo': {
      const next = cardHistoryReducer(current, { type: 'undo' })
      return next === current ? state : { ...state, [action.origin]: next }
    }
    case 'redo': {
      const next = cardHistoryReducer(current, { type: 'redo' })
      return next === current ? state : { ...state, [action.origin]: next }
    }
    case 'discardChanges': {
      const next = cardHistoryReducer(current, {
        type: 'discard',
        selectionBefore: current.selection,
        selectionAfter: current.selection,
      })
      return next === current ? state : { ...state, [action.origin]: next }
    }
    case 'markSaved': {
      const next = cardHistoryReducer(current, { type: 'markSaved' })
      return next === current ? state : { ...state, [action.origin]: next }
    }
  }
}

export interface CardTemplateOriginEditor {
  definition: QuoteCardDefinition
  selection: NodeAddress
  select: (address: NodeAddress) => void
  canUndo: boolean
  canRedo: boolean
  undoLabel: string | undefined
  redoLabel: string | undefined
  undo: () => void
  redo: () => void
  hasUnsavedChanges: boolean
  /** «Descartar cambios» (local, se puede deshacer) — NO es «Descartar
   *  borrador» (servidor): eso es `resetOrigin`, después de que la action
   *  confirma el borrado. */
  discardChanges: () => void
  /** Después de un «Guardar borrador» exitoso: mueve el puntero de guardado
   *  al presente sin tocar pasado/futuro (§5). */
  markSaved: () => void
  edit: (
    mutate: (definition: QuoteCardDefinition) => QuoteCardDefinition,
    options: { label: string; selection?: NodeAddress; coalesceKey?: string },
  ) => void
}

/** La firma de `CardTemplateOriginEditor['edit']`, para que los inspectores
 *  no tengan que importar todo el tipo del editor sólo para tipar la prop
 *  que reciben. */
export type EditCardDefinition = CardTemplateOriginEditor['edit']

function buildOriginEditor(
  origin: ImportSource,
  state: CardHistoryState | undefined,
  dispatch: React.Dispatch<Action>,
): CardTemplateOriginEditor | null {
  if (!state) {
    return null
  }
  return {
    definition: state.present,
    selection: state.selection,
    select: (address) =>
      dispatch({ type: 'select', origin, selection: address }),
    canUndo: canUndo(state),
    canRedo: canRedo(state),
    undoLabel: undoLabel(state),
    redoLabel: redoLabel(state),
    undo: () => dispatch({ type: 'undo', origin }),
    redo: () => dispatch({ type: 'redo', origin }),
    hasUnsavedChanges: hasUnsavedChanges(state),
    discardChanges: () => dispatch({ type: 'discardChanges', origin }),
    markSaved: () => dispatch({ type: 'markSaved', origin }),
    edit: (mutate, options) =>
      dispatch({
        type: 'edit',
        origin,
        mutate,
        label: options.label,
        ...(options.selection ? { selection: options.selection } : {}),
        ...(options.coalesceKey ? { coalesceKey: options.coalesceKey } : {}),
      }),
  }
}

export function useCardTemplateHistories(
  baseDefinitions: Partial<Record<ImportSource, QuoteCardDefinition>>,
): {
  editors: Record<ImportSource, CardTemplateOriginEditor | null>
  resetOrigin: (origin: ImportSource, definition: QuoteCardDefinition) => void
} {
  const [state, dispatch] = useReducer(reducer, baseDefinitions, initHistories)

  const editors = useMemo(
    () =>
      Object.fromEntries(
        ORIGINS.map((origin) => [
          origin,
          buildOriginEditor(origin, state[origin], dispatch),
        ]),
      ) as Record<ImportSource, CardTemplateOriginEditor | null>,
    [state],
  )

  const resetOrigin = useMemo(
    () => (origin: ImportSource, definition: QuoteCardDefinition) =>
      dispatch({ type: 'reset', origin, definition }),
    [],
  )

  return { editors, resetOrigin }
}
