'use client'

import {
  AlignHorizontalJustifyCenter,
  AlignHorizontalJustifyEnd,
  AlignHorizontalJustifyStart,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  Circle,
  Hand,
  MousePointer2,
  Square,
  Type,
} from 'lucide-react'
import type { AddRequest } from './add-panel'

export type AlignEdge =
  'left' | 'center-h' | 'right' | 'top' | 'center-v' | 'bottom'

/**
 * Barra sobre el lienzo: herramienta activa (mover/mano), accesos directos de
 * texto/rectángulo/elipse (mismo `AddRequest` que ya dispara `AddPanel` — no
 * hay una segunda inserción) y, solo con selección, alinear contra los
 * bordes/centro del documento.
 */
export function CanvasToolbar({
  tool,
  onToolChange,
  onAdd,
  hasSelection,
  onAlign,
}: {
  tool: 'mover' | 'mano'
  onToolChange: (tool: 'mover' | 'mano') => void
  onAdd: (request: AddRequest) => void
  hasSelection: boolean
  onAlign: (edge: AlignEdge) => void
}) {
  return (
    <div className="flex h-9 shrink-0 items-center gap-1 overflow-x-auto border-b border-(--color-line) bg-(--color-surface) px-2">
      <button
        type="button"
        onClick={() => onToolChange('mover')}
        className={`btn btn-icon h-7 w-7 shrink-0 ${tool === 'mover' ? 'bg-copper-soft text-(--color-copper-dark)' : ''}`}
        title="Mover (V)"
        aria-pressed={tool === 'mover'}
      >
        <MousePointer2 size={14} />
      </button>
      <button
        type="button"
        onClick={() => onToolChange('mano')}
        className={`btn btn-icon h-7 w-7 shrink-0 ${tool === 'mano' ? 'bg-copper-soft text-(--color-copper-dark)' : ''}`}
        title="Mano (H)"
        aria-pressed={tool === 'mano'}
      >
        <Hand size={14} />
      </button>

      <div className="mx-1 h-4 w-px shrink-0 bg-(--color-line)" />

      <button
        type="button"
        onClick={() => onAdd({ kind: 'text' })}
        className="btn btn-icon h-7 w-7 shrink-0"
        title="Texto (T)"
      >
        <Type size={14} />
      </button>
      <button
        type="button"
        onClick={() => onAdd({ kind: 'shape', shape: 'rect' })}
        className="btn btn-icon h-7 w-7 shrink-0"
        title="Rectángulo (R)"
      >
        <Square size={14} />
      </button>
      <button
        type="button"
        onClick={() => onAdd({ kind: 'shape', shape: 'ellipse' })}
        className="btn btn-icon h-7 w-7 shrink-0"
        title="Elipse (E)"
      >
        <Circle size={14} />
      </button>

      {hasSelection && (
        <>
          <div className="mx-1 h-4 w-px shrink-0 bg-(--color-line)" />
          <button
            type="button"
            onClick={() => onAlign('left')}
            className="btn btn-icon h-7 w-7 shrink-0"
            title="Alinear a la izquierda"
          >
            <AlignHorizontalJustifyStart size={14} />
          </button>
          <button
            type="button"
            onClick={() => onAlign('center-h')}
            className="btn btn-icon h-7 w-7 shrink-0"
            title="Centrar horizontal"
          >
            <AlignHorizontalJustifyCenter size={14} />
          </button>
          <button
            type="button"
            onClick={() => onAlign('right')}
            className="btn btn-icon h-7 w-7 shrink-0"
            title="Alinear a la derecha"
          >
            <AlignHorizontalJustifyEnd size={14} />
          </button>
          <button
            type="button"
            onClick={() => onAlign('top')}
            className="btn btn-icon h-7 w-7 shrink-0"
            title="Alinear arriba"
          >
            <AlignVerticalJustifyStart size={14} />
          </button>
          <button
            type="button"
            onClick={() => onAlign('center-v')}
            className="btn btn-icon h-7 w-7 shrink-0"
            title="Centrar vertical"
          >
            <AlignVerticalJustifyCenter size={14} />
          </button>
          <button
            type="button"
            onClick={() => onAlign('bottom')}
            className="btn btn-icon h-7 w-7 shrink-0"
            title="Alinear abajo"
          >
            <AlignVerticalJustifyEnd size={14} />
          </button>
        </>
      )}
    </div>
  )
}
