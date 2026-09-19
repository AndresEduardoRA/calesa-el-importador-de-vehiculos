import { isEditableTarget } from '@/features/share/editor/lib/keyboard'

// ─────────────────────────────────────────────────────────────────────────
// Resolución pura de los atajos del lienzo (docs/rediseno/
// plantillas-tarjeta-plan.md §6) — sin React ni DOM real, mismo criterio que
// `share/editor/lib/keyboard.ts`. `isEditableTarget` se REUSA de ahí (no se
// reimplementa): `cotizaciones` puede depender de `share`, nunca al revés,
// y se importa por submódulo, no por el barrel de la feature.
//
// El "nivel" de la selección (§6: Celda/Fila/Grupo/Columna/Resumen) importa
// para DOS teclas, no para todas: `Enter`/`F2` significan "escribir" sólo
// sobre una celda y "bajar un nivel" en cualquier otro; `Escape` sube un
// nivel salvo en el Resumen, que no tiene padre. El resto de los atajos son
// globales o dependen sólo de qué eje tiene sentido mover en ese nivel
// (flechas), algo que sí resuelve esta función porque está en la misma
// tabla de niveles.
// ─────────────────────────────────────────────────────────────────────────

export type CardEditorLevel = 'cell' | 'row' | 'group' | 'column' | 'summary'

export type CardEditorAction =
  | { type: 'arrow'; direction: 'up' | 'down' | 'left' | 'right' }
  | { type: 'enter' }
  | { type: 'write' }
  | { type: 'escape' }
  | { type: 'select-row' }
  | { type: 'select-column' }
  | { type: 'move'; direction: 'up' | 'down' | 'start' | 'end' }
  | { type: 'resize'; deltaPx: number }
  | { type: 'delete' }
  | { type: 'duplicate' }
  | { type: 'context-menu' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'save' }
  | { type: 'home' }
  | { type: 'end' }
  | { type: 'card-home' }
  | { type: 'card-end' }
  | { type: 'help' }

export interface CardEditorKeyboardTarget {
  tagName?: string
  isContentEditable?: boolean
}

export interface CardKeydownInput {
  key: string
  code: string
  metaKey: boolean
  ctrlKey: boolean
  shiftKey: boolean
  altKey: boolean
  repeat: boolean
  target: CardEditorKeyboardTarget | null
}

const RESIZE_STEP = 1
const RESIZE_STEP_SHIFT = 10

/**
 * `null` = ninguna acción para esta combinación en este nivel (el llamador
 * no hace `preventDefault`). `modalOpen` corta todo — un modal abierto tiene
 * sus propios atajos (§6, "Guardas y conflictos").
 */
export function resolveCardEditorKey(
  input: CardKeydownInput,
  level: CardEditorLevel,
  modalOpen = false,
): CardEditorAction | null {
  if (modalOpen) {
    return null
  }

  const mod = input.metaKey || input.ctrlKey
  const key = input.key.toLowerCase()
  const editable = isEditableTarget(input.target)

  // Ctrl/⌘+S y Escape corren aunque el foco esté en un campo (§6).
  if (mod && key === 's') {
    return { type: 'save' }
  }
  if (input.key === 'Escape') {
    return level === 'summary' ? null : { type: 'escape' }
  }
  if (editable) {
    return null
  }

  if (mod && key === 'z') {
    return input.shiftKey ? { type: 'redo' } : { type: 'undo' }
  }
  if (input.ctrlKey && key === 'y') {
    return { type: 'redo' }
  }
  if (mod && key === 'd') {
    return { type: 'duplicate' }
  }
  if (input.key === '?') {
    return { type: 'help' }
  }
  if ((input.shiftKey && input.key === 'F10') || input.key === 'ContextMenu') {
    return { type: 'context-menu' }
  }
  if (input.key === 'Delete' || input.key === 'Backspace') {
    return { type: 'delete' }
  }

  // Alt+←/→ no se resuelve a propósito: en Chrome de Windows/Linux es
  // "atrás/adelante" del navegador (decisión del plan, §6).
  if (
    input.altKey &&
    (level === 'cell' || level === 'row' || level === 'group')
  ) {
    if (input.key === 'ArrowUp') {
      return { type: 'move', direction: 'up' }
    }
    if (input.key === 'ArrowDown') {
      return { type: 'move', direction: 'down' }
    }
    if (input.key === 'Home') {
      return { type: 'move', direction: 'start' }
    }
    if (input.key === 'End') {
      return { type: 'move', direction: 'end' }
    }
  }

  if (level === 'column' && !input.altKey) {
    if (
      input.code === 'Equal' ||
      input.code === 'NumpadAdd' ||
      input.code === 'Minus' ||
      input.code === 'NumpadSubtract'
    ) {
      const sign = input.code === 'Equal' || input.code === 'NumpadAdd' ? 1 : -1
      const step = input.shiftKey ? RESIZE_STEP_SHIFT : RESIZE_STEP
      return { type: 'resize', deltaPx: sign * step }
    }
  }

  if (mod && input.key === 'Home') {
    return { type: 'card-home' }
  }
  if (mod && input.key === 'End') {
    return { type: 'card-end' }
  }
  if (level === 'cell' && !mod) {
    if (input.key === 'Home') {
      return { type: 'home' }
    }
    if (input.key === 'End') {
      return { type: 'end' }
    }
  }

  if (input.code === 'Space' && level === 'cell') {
    if (input.shiftKey) {
      return { type: 'select-row' }
    }
    if (input.ctrlKey) {
      return { type: 'select-column' }
    }
  }

  if (input.key === 'Enter' || input.key === 'F2') {
    return level === 'cell' ? { type: 'write' } : { type: 'enter' }
  }

  if (!input.altKey && !mod) {
    switch (input.key) {
      case 'ArrowUp':
        return level === 'cell' || level === 'row' || level === 'group'
          ? { type: 'arrow', direction: 'up' }
          : null
      case 'ArrowDown':
        return level === 'cell' || level === 'row' || level === 'group'
          ? { type: 'arrow', direction: 'down' }
          : null
      case 'ArrowLeft':
        return level === 'cell' || level === 'column'
          ? { type: 'arrow', direction: 'left' }
          : null
      case 'ArrowRight':
        return level === 'cell' || level === 'column'
          ? { type: 'arrow', direction: 'right' }
          : null
    }
  }

  return null
}

export { isEditableTarget }
