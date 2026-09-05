/**
 * Resolución pura de atajos de teclado del editor: sin React ni DOM real, para
 * poder testearla bajo el `environment: 'node'` de este repo (mismo criterio
 * que `zoom.ts`). Quien la llama es responsable de no invocarla mientras se
 * escribe en un campo (`isEditableTarget`) o con un modal abierto.
 */

export interface KeyboardTarget {
  tagName?: string
  isContentEditable?: boolean
}

/** INPUT/TEXTAREA/SELECT (un <select> con foco también reacciona a flechas) y contentEditable. */
export function isEditableTarget(target: KeyboardTarget | null): boolean {
  if (!target) {
    return false
  }
  return (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.isContentEditable === true
  )
}

export type ShortcutAction =
  | { type: 'space-down' }
  | { type: 'deselect' }
  | { type: 'delete' }
  | { type: 'tool-select' }
  | { type: 'tool-hand' }
  | { type: 'insert-text' }
  | { type: 'insert-rect' }
  | { type: 'insert-ellipse' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'duplicate' }
  | { type: 'nudge'; dx: number; dy: number }
  | { type: 'fit' }
  | { type: 'zoom-in' }
  | { type: 'zoom-out' }

export interface KeydownInput {
  key: string
  code: string
  metaKey: boolean
  ctrlKey: boolean
  shiftKey: boolean
  repeat: boolean
}

const NUDGE_STEP = 1
const NUDGE_STEP_SHIFT = 10

/**
 * `null` = tecla sin atajo asignado; el llamador no hace nada (ni
 * `preventDefault`).
 */
export function resolveKeydownAction(e: KeydownInput): ShortcutAction | null {
  const mod = e.metaKey || e.ctrlKey
  const key = e.key.toLowerCase()

  if (e.code === 'Space') {
    return e.repeat ? null : { type: 'space-down' }
  }
  if (e.key === 'Escape') {
    return { type: 'deselect' }
  }
  if (e.key === 'Delete' || e.key === 'Backspace') {
    return { type: 'delete' }
  }

  if (mod) {
    if (key === 'z') {
      return e.shiftKey ? { type: 'redo' } : { type: 'undo' }
    }
    if (key === 'd') {
      return { type: 'duplicate' }
    }
    if (e.key === '0') {
      return { type: 'fit' }
    }
    if (e.key === '=' || e.key === '+') {
      return { type: 'zoom-in' }
    }
    if (e.key === '-') {
      return { type: 'zoom-out' }
    }
    return null
  }

  if (key === 'v') {
    return { type: 'tool-select' }
  }
  if (key === 'h') {
    return { type: 'tool-hand' }
  }
  if (key === 't') {
    return { type: 'insert-text' }
  }
  if (key === 'r') {
    return { type: 'insert-rect' }
  }
  if (key === 'e') {
    return { type: 'insert-ellipse' }
  }

  const step = e.shiftKey ? NUDGE_STEP_SHIFT : NUDGE_STEP
  switch (e.key) {
    case 'ArrowUp':
      return { type: 'nudge', dx: 0, dy: -step }
    case 'ArrowDown':
      return { type: 'nudge', dx: 0, dy: step }
    case 'ArrowLeft':
      return { type: 'nudge', dx: -step, dy: 0 }
    case 'ArrowRight':
      return { type: 'nudge', dx: step, dy: 0 }
  }

  return null
}
