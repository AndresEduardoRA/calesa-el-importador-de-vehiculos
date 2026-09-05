import { describe, expect, it } from 'vitest'
import {
  isEditableTarget,
  resolveKeydownAction,
  type KeydownInput,
} from '@/features/share/editor/lib/keyboard'

function key(partial: Partial<KeydownInput>): KeydownInput {
  return {
    key: '',
    code: '',
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    repeat: false,
    ...partial,
  }
}

describe('isEditableTarget', () => {
  it('null no es editable', () => {
    expect(isEditableTarget(null)).toBe(false)
  })

  it('INPUT/TEXTAREA/SELECT son editables', () => {
    expect(isEditableTarget({ tagName: 'INPUT' })).toBe(true)
    expect(isEditableTarget({ tagName: 'TEXTAREA' })).toBe(true)
    expect(isEditableTarget({ tagName: 'SELECT' })).toBe(true)
  })

  it('contentEditable es editable', () => {
    expect(isEditableTarget({ isContentEditable: true })).toBe(true)
  })

  it('un DIV normal no es editable', () => {
    expect(isEditableTarget({ tagName: 'DIV' })).toBe(false)
  })
})

describe('resolveKeydownAction', () => {
  it('espacio sin repetición inicia el paneo transitorio', () => {
    expect(resolveKeydownAction(key({ code: 'Space' }))).toEqual({
      type: 'space-down',
    })
  })

  it('espacio en repetición (tecla mantenida) no reemite la acción', () => {
    expect(
      resolveKeydownAction(key({ code: 'Space', repeat: true })),
    ).toBeNull()
  })

  it('Escape deselecciona', () => {
    expect(resolveKeydownAction(key({ key: 'Escape' }))).toEqual({
      type: 'deselect',
    })
  })

  it('Delete y Backspace borran', () => {
    expect(resolveKeydownAction(key({ key: 'Delete' }))).toEqual({
      type: 'delete',
    })
    expect(resolveKeydownAction(key({ key: 'Backspace' }))).toEqual({
      type: 'delete',
    })
  })

  it('V selecciona la herramienta mover', () => {
    expect(resolveKeydownAction(key({ key: 'v' }))).toEqual({
      type: 'tool-select',
    })
    expect(resolveKeydownAction(key({ key: 'V' }))).toEqual({
      type: 'tool-select',
    })
  })

  it('H selecciona la herramienta mano', () => {
    expect(resolveKeydownAction(key({ key: 'h' }))).toEqual({
      type: 'tool-hand',
    })
  })

  it('T inserta texto', () => {
    expect(resolveKeydownAction(key({ key: 't' }))).toEqual({
      type: 'insert-text',
    })
  })

  it('R inserta un rectángulo', () => {
    expect(resolveKeydownAction(key({ key: 'r' }))).toEqual({
      type: 'insert-rect',
    })
  })

  it('E inserta una elipse', () => {
    expect(resolveKeydownAction(key({ key: 'e' }))).toEqual({
      type: 'insert-ellipse',
    })
  })

  it('Ctrl+Z deshace, Ctrl+Shift+Z rehace', () => {
    expect(resolveKeydownAction(key({ key: 'z', ctrlKey: true }))).toEqual({
      type: 'undo',
    })
    expect(
      resolveKeydownAction(key({ key: 'z', ctrlKey: true, shiftKey: true })),
    ).toEqual({ type: 'redo' })
  })

  it('Cmd (metaKey) funciona igual que Ctrl', () => {
    expect(resolveKeydownAction(key({ key: 'z', metaKey: true }))).toEqual({
      type: 'undo',
    })
  })

  it('Ctrl/Cmd+D duplica', () => {
    expect(resolveKeydownAction(key({ key: 'd', ctrlKey: true }))).toEqual({
      type: 'duplicate',
    })
  })

  it('Ctrl/Cmd+0 encuadra, +/- hacen zoom', () => {
    expect(resolveKeydownAction(key({ key: '0', ctrlKey: true }))).toEqual({
      type: 'fit',
    })
    expect(resolveKeydownAction(key({ key: '=', ctrlKey: true }))).toEqual({
      type: 'zoom-in',
    })
    expect(resolveKeydownAction(key({ key: '+', ctrlKey: true }))).toEqual({
      type: 'zoom-in',
    })
    expect(resolveKeydownAction(key({ key: '-', ctrlKey: true }))).toEqual({
      type: 'zoom-out',
    })
  })

  it('una combinación con modificador sin atajo asignado no hace nada', () => {
    expect(resolveKeydownAction(key({ key: 'x', ctrlKey: true }))).toBeNull()
  })

  it('flechas mueven 1px, con Shift 10px', () => {
    expect(resolveKeydownAction(key({ key: 'ArrowUp' }))).toEqual({
      type: 'nudge',
      dx: 0,
      dy: -1,
    })
    expect(resolveKeydownAction(key({ key: 'ArrowDown' }))).toEqual({
      type: 'nudge',
      dx: 0,
      dy: 1,
    })
    expect(resolveKeydownAction(key({ key: 'ArrowLeft' }))).toEqual({
      type: 'nudge',
      dx: -1,
      dy: 0,
    })
    expect(
      resolveKeydownAction(key({ key: 'ArrowRight', shiftKey: true })),
    ).toEqual({ type: 'nudge', dx: 10, dy: 0 })
  })

  it('una tecla sin atajo no hace nada', () => {
    expect(resolveKeydownAction(key({ key: 'q' }))).toBeNull()
  })
})
