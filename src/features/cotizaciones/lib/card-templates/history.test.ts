import { describe, expect, it } from 'vitest'
import type { NodeAddress } from './address'
import {
  HISTORY_LIMIT,
  canRedo,
  canUndo,
  cardHistoryReducer,
  createCardHistory,
  hasUnsavedChanges,
  redoLabel,
  undoLabel,
} from './history'
import { minimalCardDefinition } from './test-fixtures'

const CARD: NodeAddress = { kind: 'card' }

function groupSelection(groupId: string): NodeAddress {
  return { kind: 'group', groupId }
}

function withGroup(id: string) {
  return minimalCardDefinition({
    groups: [{ id, aside: [], rows: [], hideWhenEmpty: true }],
  })
}

describe('createCardHistory', () => {
  it('nace sin pasos, seleccionando el resumen', () => {
    const def = minimalCardDefinition()
    const state = createCardHistory(def)
    expect(state.present).toBe(def)
    expect(state.saved).toBe(def)
    expect(state.selection).toEqual(CARD)
    expect(canUndo(state)).toBe(false)
    expect(canRedo(state)).toBe(false)
  })
})

describe('push', () => {
  it('agrega un paso y mueve la selección a selectionAfter', () => {
    const def = minimalCardDefinition()
    const next = withGroup('a')
    const state = cardHistoryReducer(createCardHistory(def), {
      type: 'push',
      definition: next,
      selectionBefore: CARD,
      selectionAfter: groupSelection('a'),
      label: '+ Grupo',
    })
    expect(state.present).toBe(next)
    expect(state.selection).toEqual(groupSelection('a'))
    expect(canUndo(state)).toBe(true)
    expect(undoLabel(state)).toBe('+ Grupo')
  })

  it('no gasta paso si la definición es referencialmente igual a la presente', () => {
    const def = minimalCardDefinition()
    const state = createCardHistory(def)
    const next = cardHistoryReducer(state, {
      type: 'push',
      definition: def,
      selectionBefore: CARD,
      selectionAfter: CARD,
      label: 'no-op',
    })
    expect(next).toBe(state)
  })

  it('una acción nueva vacía el futuro', () => {
    const def = minimalCardDefinition()
    let state = createCardHistory(def)
    const v1 = withGroup('a')
    const v2 = withGroup('b')
    state = cardHistoryReducer(state, {
      type: 'push',
      definition: v1,
      selectionBefore: CARD,
      selectionAfter: CARD,
      label: 'paso 1',
    })
    state = cardHistoryReducer(state, { type: 'undo' })
    expect(canRedo(state)).toBe(true)
    state = cardHistoryReducer(state, {
      type: 'push',
      definition: v2,
      selectionBefore: CARD,
      selectionAfter: CARD,
      label: 'paso 2',
    })
    expect(canRedo(state)).toBe(false)
    expect(state.present).toBe(v2)
  })
})

describe('undo / redo', () => {
  it('deshacer vuelve al presente anterior y restaura selectionBefore', () => {
    const def = minimalCardDefinition()
    let state = createCardHistory(def)
    const v1 = withGroup('a')
    state = cardHistoryReducer(state, {
      type: 'push',
      definition: v1,
      selectionBefore: CARD,
      selectionAfter: groupSelection('a'),
      label: '+ Grupo',
    })
    state = cardHistoryReducer(state, { type: 'undo' })
    expect(state.present).toBe(def)
    expect(state.selection).toEqual(CARD)
    expect(canUndo(state)).toBe(false)
    expect(canRedo(state)).toBe(true)
    expect(redoLabel(state)).toBe('+ Grupo')
    expect(undoLabel(state)).toBeUndefined()
  })

  it('rehacer vuelve a aplicar el paso y restaura selectionAfter', () => {
    const def = minimalCardDefinition()
    let state = createCardHistory(def)
    const v1 = withGroup('a')
    state = cardHistoryReducer(state, {
      type: 'push',
      definition: v1,
      selectionBefore: CARD,
      selectionAfter: groupSelection('a'),
      label: '+ Grupo',
    })
    state = cardHistoryReducer(state, { type: 'undo' })
    state = cardHistoryReducer(state, { type: 'redo' })
    expect(state.present).toBe(v1)
    expect(state.selection).toEqual(groupSelection('a'))
    expect(canRedo(state)).toBe(false)
  })

  it('deshacer/rehacer con varios pasos navega al presente correcto en cada uno', () => {
    const def = minimalCardDefinition()
    const v1 = withGroup('a')
    const v2 = withGroup('b')
    const v3 = withGroup('c')
    let state = createCardHistory(def)
    for (const [i, v] of [v1, v2, v3].entries()) {
      state = cardHistoryReducer(state, {
        type: 'push',
        definition: v,
        selectionBefore: CARD,
        selectionAfter: CARD,
        label: `paso ${i + 1}`,
      })
    }
    state = cardHistoryReducer(state, { type: 'undo' })
    expect(state.present).toBe(v2)
    state = cardHistoryReducer(state, { type: 'undo' })
    expect(state.present).toBe(v1)
    state = cardHistoryReducer(state, { type: 'undo' })
    expect(state.present).toBe(def)
    state = cardHistoryReducer(state, { type: 'undo' }) // no hay más: no-op
    expect(state.present).toBe(def)
    state = cardHistoryReducer(state, { type: 'redo' })
    expect(state.present).toBe(v1)
  })

  it('deshacer/rehacer sin pasos no hacen nada', () => {
    const state = createCardHistory(minimalCardDefinition())
    expect(cardHistoryReducer(state, { type: 'undo' })).toBe(state)
    expect(cardHistoryReducer(state, { type: 'redo' })).toBe(state)
  })
})

describe('coalescencia', () => {
  it('funde pasos con el mismo coalesceKey en uno solo', () => {
    const def = minimalCardDefinition()
    let state = createCardHistory(def)
    const v1 = { ...def, footer: [] }
    const v2 = { ...def, footer: [{ id: 'nota', cells: [] }] }
    state = cardHistoryReducer(state, {
      type: 'push',
      definition: v1,
      selectionBefore: CARD,
      selectionAfter: CARD,
      label: 'texto: G',
      coalesceKey: 'text:fixed-cell:footer/nota/0',
    })
    state = cardHistoryReducer(state, {
      type: 'push',
      definition: v2,
      selectionBefore: CARD,
      selectionAfter: CARD,
      label: 'texto: Grúa',
      coalesceKey: 'text:fixed-cell:footer/nota/0',
    })
    expect(state.past).toHaveLength(1)
    expect(state.present).toBe(v2)
    expect(undoLabel(state)).toBe('texto: Grúa')
    // Deshacer el paso fundido vuelve al ORIGINAL, no a un estado intermedio.
    state = cardHistoryReducer(state, { type: 'undo' })
    expect(state.present).toBe(def)
  })

  it('un coalesceKey distinto abre un paso nuevo', () => {
    const def = minimalCardDefinition()
    let state = createCardHistory(def)
    const v1 = withGroup('a')
    const v2 = withGroup('b')
    state = cardHistoryReducer(state, {
      type: 'push',
      definition: v1,
      selectionBefore: CARD,
      selectionAfter: CARD,
      label: 'campo A',
      coalesceKey: 'field:a',
    })
    state = cardHistoryReducer(state, {
      type: 'push',
      definition: v2,
      selectionBefore: CARD,
      selectionAfter: CARD,
      label: 'campo B',
      coalesceKey: 'field:b',
    })
    expect(state.past).toHaveLength(2)
  })
})

describe('discard', () => {
  it('vuelve al último guardado como un paso deshacer-able', () => {
    const def = minimalCardDefinition()
    let state = createCardHistory(def)
    state = cardHistoryReducer(state, {
      type: 'push',
      definition: withGroup('a'),
      selectionBefore: CARD,
      selectionAfter: CARD,
      label: '+ Grupo',
    })
    state = cardHistoryReducer(state, {
      type: 'discard',
      selectionBefore: groupSelection('a'),
      selectionAfter: CARD,
    })
    expect(state.present).toBe(def)
    expect(canUndo(state)).toBe(true)
    state = cardHistoryReducer(state, { type: 'undo' })
    expect(state.present.groups.map((g) => g.id)).toEqual(['a'])
  })
})

describe('markSaved / hasUnsavedChanges', () => {
  it('hasUnsavedChanges compara por valor contra saved', () => {
    const def = minimalCardDefinition()
    let state = createCardHistory(def)
    expect(hasUnsavedChanges(state)).toBe(false)
    state = cardHistoryReducer(state, {
      type: 'push',
      definition: withGroup('a'),
      selectionBefore: CARD,
      selectionAfter: CARD,
      label: '+ Grupo',
    })
    expect(hasUnsavedChanges(state)).toBe(true)
    state = cardHistoryReducer(state, { type: 'markSaved' })
    expect(hasUnsavedChanges(state)).toBe(false)
    expect(state.saved).toBe(state.present)
  })

  it('deshacer hasta lo guardado deja la pantalla limpia', () => {
    const def = minimalCardDefinition()
    let state = createCardHistory(def)
    state = cardHistoryReducer(state, {
      type: 'push',
      definition: withGroup('a'),
      selectionBefore: CARD,
      selectionAfter: CARD,
      label: '+ Grupo',
    })
    state = cardHistoryReducer(state, { type: 'markSaved' })
    state = cardHistoryReducer(state, {
      type: 'push',
      definition: withGroup('b'),
      selectionBefore: CARD,
      selectionAfter: CARD,
      label: '+ Grupo 2',
    })
    expect(hasUnsavedChanges(state)).toBe(true)
    state = cardHistoryReducer(state, { type: 'undo' })
    expect(hasUnsavedChanges(state)).toBe(false)
  })
})

describe('reset', () => {
  it('limpia pasado, futuro y selección; saved = la nueva definición', () => {
    const def = minimalCardDefinition()
    let state = createCardHistory(def)
    state = cardHistoryReducer(state, {
      type: 'push',
      definition: withGroup('a'),
      selectionBefore: CARD,
      selectionAfter: groupSelection('a'),
      label: '+ Grupo',
    })
    const published = withGroup('c')
    state = cardHistoryReducer(state, { type: 'reset', definition: published })
    expect(state.present).toBe(published)
    expect(state.saved).toBe(published)
    expect(state.selection).toEqual(CARD)
    expect(canUndo(state)).toBe(false)
    expect(canRedo(state)).toBe(false)
  })
})

describe('tope de 100 pasos', () => {
  it('no crece más allá de HISTORY_LIMIT y sigue pudiendo deshacer hasta el borde', () => {
    const def = minimalCardDefinition()
    let state = createCardHistory(def)
    const versions = Array.from({ length: HISTORY_LIMIT + 10 }, (_, i) =>
      withGroup(`g${i}`),
    )
    for (const [i, v] of versions.entries()) {
      state = cardHistoryReducer(state, {
        type: 'push',
        definition: v,
        selectionBefore: CARD,
        selectionAfter: CARD,
        label: `paso ${i}`,
      })
    }
    expect(state.past).toHaveLength(HISTORY_LIMIT)
    expect(state.present).toBe(versions[versions.length - 1])
    // Deshacer HISTORY_LIMIT veces llega al borde (la definición que empujó
    // a la primera fuera del límite), no más atrás.
    for (let i = 0; i < HISTORY_LIMIT; i++) {
      state = cardHistoryReducer(state, { type: 'undo' })
    }
    expect(state.present).toBe(versions[9])
    expect(canUndo(state)).toBe(false)
  })
})

describe('select', () => {
  it('cambia la selección sin tocar historial', () => {
    const state = createCardHistory(minimalCardDefinition())
    const next = cardHistoryReducer(state, {
      type: 'select',
      selection: groupSelection('a'),
    })
    expect(next.selection).toEqual(groupSelection('a'))
    expect(next.past).toBe(state.past)
    // Seleccionar lo mismo (por valor) no crea un objeto de estado nuevo.
    expect(
      cardHistoryReducer(next, {
        type: 'select',
        selection: groupSelection('a'),
      }),
    ).toBe(next)
  })
})
