'use client'

import { useCallback, useMemo, useReducer } from 'react'
import { reorderNodes, type LayerMove } from '../lib/doc'
import type { BackgroundSpec, EditorDoc, EditorNode, NodePatch } from '../types'

/** Cuántos pasos de deshacer se guardan. Un lienzo es pequeño; 50 sobra. */
const HISTORY_LIMIT = 50

interface History {
  past: EditorDoc[]
  present: EditorDoc
  future: EditorDoc[]
}

type Action =
  | { type: 'add'; node: EditorNode }
  | { type: 'update'; id: string; patch: NodePatch }
  | { type: 'remove'; id: string }
  | { type: 'reorder'; id: string; move: LayerMove }
  | { type: 'background'; background: BackgroundSpec }
  | { type: 'replace'; doc: EditorDoc }
  | { type: 'undo' }
  | { type: 'redo' }

function applyToDoc(doc: EditorDoc, action: Action): EditorDoc {
  switch (action.type) {
    case 'add':
      return { ...doc, nodes: [...doc.nodes, action.node] }
    case 'update':
      return {
        ...doc,
        nodes: doc.nodes.map((n) =>
          n.id === action.id
            ? // El parche solo trae claves válidas para este nodo; TS no puede
              // probarlo sobre una unión discriminada, de ahí el cast.
              ({ ...n, ...action.patch } as EditorNode)
            : n,
        ),
      }
    case 'remove':
      return { ...doc, nodes: doc.nodes.filter((n) => n.id !== action.id) }
    case 'reorder':
      return { ...doc, nodes: reorderNodes(doc.nodes, action.id, action.move) }
    case 'background':
      return { ...doc, background: action.background }
    case 'replace':
      return action.doc
    default:
      return doc
  }
}

function reducer(state: History, action: Action): History {
  if (action.type === 'undo') {
    const previous = state.past.at(-1)
    if (!previous) {
      return state
    }
    return {
      past: state.past.slice(0, -1),
      present: previous,
      future: [state.present, ...state.future],
    }
  }

  if (action.type === 'redo') {
    const next = state.future[0]
    if (!next) {
      return state
    }
    return {
      past: [...state.past, state.present],
      present: next,
      future: state.future.slice(1),
    }
  }

  const present = applyToDoc(state.present, action)
  // Una acción que no cambia nada (arrastrar y soltar en el mismo sitio, subir
  // una capa que ya está arriba) no debe gastar un paso de historial.
  if (present === state.present) {
    return state
  }

  return {
    past: [...state.past, state.present].slice(-HISTORY_LIMIT),
    present,
    future: [],
  }
}

export interface EditorDocApi {
  doc: EditorDoc
  canUndo: boolean
  canRedo: boolean
  addNode: (node: EditorNode) => void
  updateNode: (id: string, patch: NodePatch) => void
  removeNode: (id: string) => void
  reorderNode: (id: string, move: LayerMove) => void
  setBackground: (background: BackgroundSpec) => void
  replaceDoc: (doc: EditorDoc) => void
  undo: () => void
  redo: () => void
}

/**
 * Estado del lienzo con deshacer/rehacer.
 *
 * El historial se apila por acción, no por frame: arrastrar y transformar solo
 * despachan al soltar (`onDragEnd`/`onTransformEnd`), así un arrastre es UN
 * paso de deshacer y no doscientos.
 *
 * La selección NO vive aquí a propósito: es estado de UI, no contenido del
 * documento, y meterla dentro ensuciaría el JSON que mañana se guarda en la BD.
 */
export function useEditorDoc(initial: EditorDoc): EditorDocApi {
  const [state, dispatch] = useReducer(reducer, {
    past: [],
    present: initial,
    future: [],
  })

  const addNode = useCallback(
    (node: EditorNode) => dispatch({ type: 'add', node }),
    [],
  )
  const updateNode = useCallback(
    (id: string, patch: NodePatch) => dispatch({ type: 'update', id, patch }),
    [],
  )
  const removeNode = useCallback(
    (id: string) => dispatch({ type: 'remove', id }),
    [],
  )
  const reorderNode = useCallback(
    (id: string, move: LayerMove) => dispatch({ type: 'reorder', id, move }),
    [],
  )
  const setBackground = useCallback(
    (background: BackgroundSpec) =>
      dispatch({ type: 'background', background }),
    [],
  )
  const replaceDoc = useCallback(
    (doc: EditorDoc) => dispatch({ type: 'replace', doc }),
    [],
  )
  const undo = useCallback(() => dispatch({ type: 'undo' }), [])
  const redo = useCallback(() => dispatch({ type: 'redo' }), [])

  return useMemo(
    () => ({
      doc: state.present,
      canUndo: state.past.length > 0,
      canRedo: state.future.length > 0,
      addNode,
      updateNode,
      removeNode,
      reorderNode,
      setBackground,
      replaceDoc,
      undo,
      redo,
    }),
    [
      state.present,
      state.past.length,
      state.future.length,
      addNode,
      updateNode,
      removeNode,
      reorderNode,
      setBackground,
      replaceDoc,
      undo,
      redo,
    ],
  )
}
