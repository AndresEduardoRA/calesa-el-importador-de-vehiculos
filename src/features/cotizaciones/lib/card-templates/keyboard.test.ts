import { describe, expect, it } from 'vitest'
import {
  resolveCardEditorKey,
  type CardEditorLevel,
  type CardKeydownInput,
} from './keyboard'

function key(overrides: Partial<CardKeydownInput> = {}): CardKeydownInput {
  return {
    key: '',
    code: '',
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    repeat: false,
    target: null,
    ...overrides,
  }
}

const LEVELS: CardEditorLevel[] = ['cell', 'row', 'group', 'column', 'summary']

describe('resolveCardEditorKey: guarda de modal', () => {
  it('no resuelve nada con un modal abierto, ni siquiera Ctrl+S o Escape', () => {
    expect(
      resolveCardEditorKey(key({ key: 's', ctrlKey: true }), 'cell', true),
    ).toBeNull()
    expect(
      resolveCardEditorKey(key({ key: 'Escape' }), 'cell', true),
    ).toBeNull()
  })
})

describe('resolveCardEditorKey: guarda de campo editable', () => {
  const editableTarget = { tagName: 'INPUT' }

  it('bloquea atajos normales con el foco en un campo', () => {
    expect(
      resolveCardEditorKey(
        key({ key: 'Delete', target: editableTarget }),
        'cell',
      ),
    ).toBeNull()
    expect(
      resolveCardEditorKey(
        key({ key: 'z', ctrlKey: true, target: editableTarget }),
        'cell',
      ),
    ).toBeNull()
  })

  it('Ctrl/⌘+S y Escape sí corren con el foco en un campo', () => {
    expect(
      resolveCardEditorKey(
        key({ key: 's', ctrlKey: true, target: editableTarget }),
        'cell',
      ),
    ).toEqual({ type: 'save' })
    expect(
      resolveCardEditorKey(
        key({ key: 'Escape', target: editableTarget }),
        'cell',
      ),
    ).toEqual({ type: 'escape' })
  })

  it('un <select> y contentEditable también cuentan como editable', () => {
    expect(
      resolveCardEditorKey(
        key({ key: 'Delete', target: { tagName: 'SELECT' } }),
        'cell',
      ),
    ).toBeNull()
    expect(
      resolveCardEditorKey(
        key({ key: 'Delete', target: { isContentEditable: true } }),
        'cell',
      ),
    ).toBeNull()
  })
})

describe('resolveCardEditorKey: atajos globales', () => {
  it('Ctrl/⌘+Z deshace, con Shift rehace', () => {
    expect(
      resolveCardEditorKey(key({ key: 'z', ctrlKey: true }), 'cell'),
    ).toEqual({
      type: 'undo',
    })
    expect(
      resolveCardEditorKey(key({ key: 'Z', metaKey: true }), 'cell'),
    ).toEqual({
      type: 'undo',
    })
    expect(
      resolveCardEditorKey(
        key({ key: 'z', ctrlKey: true, shiftKey: true }),
        'cell',
      ),
    ).toEqual({ type: 'redo' })
  })

  it('Ctrl+Y también rehace', () => {
    expect(
      resolveCardEditorKey(key({ key: 'y', ctrlKey: true }), 'cell'),
    ).toEqual({
      type: 'redo',
    })
  })

  it('Ctrl/⌘+D duplica', () => {
    expect(
      resolveCardEditorKey(key({ key: 'd', ctrlKey: true }), 'row'),
    ).toEqual({
      type: 'duplicate',
    })
  })

  it('? abre la ayuda', () => {
    expect(resolveCardEditorKey(key({ key: '?' }), 'summary')).toEqual({
      type: 'help',
    })
  })

  it('Shift+F10 y la tecla Menú abren el menú contextual', () => {
    expect(
      resolveCardEditorKey(key({ key: 'F10', shiftKey: true }), 'cell'),
    ).toEqual({ type: 'context-menu' })
    expect(resolveCardEditorKey(key({ key: 'ContextMenu' }), 'cell')).toEqual({
      type: 'context-menu',
    })
  })

  it('Delete y Backspace piden borrar, en cualquier nivel', () => {
    for (const level of LEVELS) {
      expect(resolveCardEditorKey(key({ key: 'Delete' }), level)).toEqual({
        type: 'delete',
      })
      expect(resolveCardEditorKey(key({ key: 'Backspace' }), level)).toEqual({
        type: 'delete',
      })
    }
  })

  it('Escape sube un nivel salvo en el resumen', () => {
    expect(resolveCardEditorKey(key({ key: 'Escape' }), 'cell')).toEqual({
      type: 'escape',
    })
    expect(resolveCardEditorKey(key({ key: 'Escape' }), 'summary')).toBeNull()
  })
})

describe('resolveCardEditorKey: mover fila/grupo (Alt+flechas)', () => {
  it('funciona en celda, fila y grupo; no en columna ni resumen', () => {
    expect(
      resolveCardEditorKey(key({ key: 'ArrowUp', altKey: true }), 'cell'),
    ).toEqual({ type: 'move', direction: 'up' })
    expect(
      resolveCardEditorKey(key({ key: 'ArrowDown', altKey: true }), 'row'),
    ).toEqual({ type: 'move', direction: 'down' })
    expect(
      resolveCardEditorKey(key({ key: 'ArrowUp', altKey: true }), 'group'),
    ).toEqual({ type: 'move', direction: 'up' })
    expect(
      resolveCardEditorKey(key({ key: 'ArrowUp', altKey: true }), 'column'),
    ).toBeNull()
    expect(
      resolveCardEditorKey(key({ key: 'ArrowUp', altKey: true }), 'summary'),
    ).toBeNull()
  })

  it('Alt+Inicio/Alt+Fin mueven al extremo', () => {
    expect(
      resolveCardEditorKey(key({ key: 'Home', altKey: true }), 'row'),
    ).toEqual({
      type: 'move',
      direction: 'start',
    })
    expect(
      resolveCardEditorKey(key({ key: 'End', altKey: true }), 'row'),
    ).toEqual({
      type: 'move',
      direction: 'end',
    })
  })

  it('Alt+←/→ no se resuelve a propósito (atrás/adelante del navegador)', () => {
    expect(
      resolveCardEditorKey(key({ key: 'ArrowLeft', altKey: true }), 'cell'),
    ).toBeNull()
    expect(
      resolveCardEditorKey(key({ key: 'ArrowRight', altKey: true }), 'cell'),
    ).toBeNull()
  })
})

describe('resolveCardEditorKey: ancho de columna con +/-', () => {
  it('sólo en nivel columna; 1px, o 10 con Shift', () => {
    expect(resolveCardEditorKey(key({ code: 'Equal' }), 'column')).toEqual({
      type: 'resize',
      deltaPx: 1,
    })
    expect(
      resolveCardEditorKey(
        key({ code: 'NumpadAdd', shiftKey: true }),
        'column',
      ),
    ).toEqual({ type: 'resize', deltaPx: 10 })
    expect(resolveCardEditorKey(key({ code: 'Minus' }), 'column')).toEqual({
      type: 'resize',
      deltaPx: -1,
    })
    expect(
      resolveCardEditorKey(
        key({ code: 'NumpadSubtract', shiftKey: true }),
        'column',
      ),
    ).toEqual({ type: 'resize', deltaPx: -10 })
    expect(resolveCardEditorKey(key({ code: 'Equal' }), 'cell')).toBeNull()
  })
})

describe('resolveCardEditorKey: Inicio/Fin', () => {
  it('Inicio/Fin sin modificador: primera/última celda de la FILA, sólo en celda', () => {
    expect(resolveCardEditorKey(key({ key: 'Home' }), 'cell')).toEqual({
      type: 'home',
    })
    expect(resolveCardEditorKey(key({ key: 'End' }), 'cell')).toEqual({
      type: 'end',
    })
    expect(resolveCardEditorKey(key({ key: 'Home' }), 'row')).toBeNull()
  })

  it('Ctrl+Inicio/Ctrl+Fin: primera/última celda de la TARJETA, en cualquier nivel', () => {
    for (const level of LEVELS) {
      expect(
        resolveCardEditorKey(key({ key: 'Home', ctrlKey: true }), level),
      ).toEqual({ type: 'card-home' })
      expect(
        resolveCardEditorKey(key({ key: 'End', ctrlKey: true }), level),
      ).toEqual({ type: 'card-end' })
    }
  })
})

describe('resolveCardEditorKey: seleccionar fila/columna desde una celda', () => {
  it('Shift+Espacio selecciona la fila, Ctrl+Espacio la columna, sólo desde una celda', () => {
    expect(
      resolveCardEditorKey(key({ code: 'Space', shiftKey: true }), 'cell'),
    ).toEqual({ type: 'select-row' })
    expect(
      resolveCardEditorKey(key({ code: 'Space', ctrlKey: true }), 'cell'),
    ).toEqual({ type: 'select-column' })
    expect(
      resolveCardEditorKey(key({ code: 'Space', shiftKey: true }), 'row'),
    ).toBeNull()
  })
})

describe('resolveCardEditorKey: Enter/F2', () => {
  it('en una celda, escribe; en cualquier otro nivel, baja un nivel', () => {
    expect(resolveCardEditorKey(key({ key: 'Enter' }), 'cell')).toEqual({
      type: 'write',
    })
    expect(resolveCardEditorKey(key({ key: 'F2' }), 'cell')).toEqual({
      type: 'write',
    })
    for (const level of ['row', 'group', 'column', 'summary'] as const) {
      expect(resolveCardEditorKey(key({ key: 'Enter' }), level)).toEqual({
        type: 'enter',
      })
    }
  })
})

describe('resolveCardEditorKey: flechas espaciales', () => {
  it('celda: las cuatro direcciones', () => {
    expect(resolveCardEditorKey(key({ key: 'ArrowUp' }), 'cell')).toEqual({
      type: 'arrow',
      direction: 'up',
    })
    expect(resolveCardEditorKey(key({ key: 'ArrowDown' }), 'cell')).toEqual({
      type: 'arrow',
      direction: 'down',
    })
    expect(resolveCardEditorKey(key({ key: 'ArrowLeft' }), 'cell')).toEqual({
      type: 'arrow',
      direction: 'left',
    })
    expect(resolveCardEditorKey(key({ key: 'ArrowRight' }), 'cell')).toEqual({
      type: 'arrow',
      direction: 'right',
    })
  })

  it('fila y grupo: sólo arriba/abajo', () => {
    for (const level of ['row', 'group'] as const) {
      expect(resolveCardEditorKey(key({ key: 'ArrowUp' }), level)).toEqual({
        type: 'arrow',
        direction: 'up',
      })
      expect(resolveCardEditorKey(key({ key: 'ArrowLeft' }), level)).toBeNull()
    }
  })

  it('columna: sólo izquierda/derecha', () => {
    expect(resolveCardEditorKey(key({ key: 'ArrowLeft' }), 'column')).toEqual({
      type: 'arrow',
      direction: 'left',
    })
    expect(resolveCardEditorKey(key({ key: 'ArrowUp' }), 'column')).toBeNull()
  })

  it('resumen: ninguna flecha', () => {
    expect(resolveCardEditorKey(key({ key: 'ArrowUp' }), 'summary')).toBeNull()
    expect(
      resolveCardEditorKey(key({ key: 'ArrowLeft' }), 'summary'),
    ).toBeNull()
  })
})

describe('resolveCardEditorKey: tecla sin atajo asignado', () => {
  it('devuelve null', () => {
    expect(resolveCardEditorKey(key({ key: 'a' }), 'cell')).toBeNull()
    expect(resolveCardEditorKey(key({ key: 'Tab' }), 'cell')).toBeNull()
  })
})
