'use client'

import { cn } from '@/lib/utils'
import type { CanvasScale } from './card-canvas'

/**
 * Barra sobre el lienzo (§4.a): referencia, escala y las dimensiones medidas
 * — el alto es lo que cambia sin que el admin lo note (§10.5).
 */
export function CanvasToolbar({
  referenceLabel,
  isSample = false,
  scale,
  onScaleChange,
  width,
  height,
}: {
  referenceLabel: string
  /** §10 caso 8: el origen no tiene ninguna cotización todavía y
   *  `referenceLabel` describe una muestra armada del catálogo, no una
   *  cotización real — la línea se pinta en ámbar para que no se confunda
   *  con la de siempre. */
  isSample?: boolean
  scale: CanvasScale
  onScaleChange: (scale: CanvasScale) => void
  width: number
  height: number
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-(--color-line) bg-(--color-surface) px-3 py-2 text-xs">
      <span
        className={
          isSample
            ? 'font-medium text-(--color-amber-ink)'
            : 'text-(--color-ink-soft)'
        }
      >
        Referencia: {referenceLabel}
      </span>
      <div className="flex items-center gap-3">
        <div className="flex overflow-hidden rounded-md border border-(--color-line)">
          <button
            type="button"
            onClick={() => onScaleChange('fit')}
            className={cn(
              'min-h-11 px-2.5 py-1 font-medium lg:min-h-0',
              scale === 'fit'
                ? 'bg-(--color-copper-soft) text-(--color-copper-ink)'
                : 'text-(--color-ink-soft) hover:text-(--color-ink)',
            )}
          >
            Ajustar
          </button>
          <button
            type="button"
            onClick={() => onScaleChange(100)}
            className={cn(
              'min-h-11 border-l border-(--color-line) px-2.5 py-1 font-medium lg:min-h-0',
              scale === 100
                ? 'bg-(--color-copper-soft) text-(--color-copper-ink)'
                : 'text-(--color-ink-soft) hover:text-(--color-ink)',
            )}
          >
            100%
          </button>
        </div>
        <span className="font-mono text-(--color-ink-faint)">
          {width} × {height || '—'} px
        </span>
      </div>
    </div>
  )
}
