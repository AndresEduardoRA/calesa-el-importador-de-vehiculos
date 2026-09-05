'use client'

import { Minus, Plus } from 'lucide-react'

/**
 * Pill flotante de cámara (zoom), centrado abajo del lienzo. Solo controla
 * cómo se mira el documento — no tiene idea de nodos ni de selección, así que
 * vive junto a `EditorCanvas` en vez de en `share-editor.tsx`. La herramienta
 * mano vive en `CanvasToolbar` junto a Mover/Texto/Rectángulo/Elipse, no acá.
 */
export function ZoomControls({
  zoomPercent,
  onZoomIn,
  onZoomOut,
  onFit,
  on100,
}: {
  /** Porcentaje ya redondeado para mostrar (ej. 100, no 1). */
  zoomPercent: number
  onZoomIn: () => void
  onZoomOut: () => void
  onFit: () => void
  on100: () => void
}) {
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
      <div className="pointer-events-auto flex items-center gap-0.5 rounded-full border border-(--color-line) bg-(--color-surface) p-1 shadow-md">
        <button
          type="button"
          onClick={onZoomOut}
          className="btn btn-icon h-7 w-7"
          title="Alejar"
        >
          <Minus size={13} />
        </button>
        <span className="min-w-11 text-center text-xs font-medium tabular-nums text-(--color-ink-soft)">
          {zoomPercent}%
        </span>
        <button
          type="button"
          onClick={onZoomIn}
          className="btn btn-icon h-7 w-7"
          title="Acercar"
        >
          <Plus size={13} />
        </button>
        <div className="mx-0.5 h-4 w-px bg-(--color-line)" />
        <button
          type="button"
          onClick={onFit}
          className="btn btn-link h-7 rounded-full px-2 text-xs"
          title="Ajustar el documento a la pantalla"
        >
          Ajustar
        </button>
        <button
          type="button"
          onClick={on100}
          className="btn btn-link h-7 rounded-full px-2 text-xs"
          title="Ver a tamaño real"
        >
          100%
        </button>
      </div>
    </div>
  )
}
