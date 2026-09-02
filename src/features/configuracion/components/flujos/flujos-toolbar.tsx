import { GitBranch, List, Minus, Plus } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { FlowOrientation } from '@/features/configuracion/lib/flow-layout'

export function FlujosToolbar({
  mode,
  dir,
  zoom,
  isMobile,
  onModeChange,
  onDirChange,
  onZoomIn,
  onZoomOut,
}: {
  mode: 'graph' | 'list'
  dir: FlowOrientation
  zoom: number
  isMobile: boolean
  onModeChange: (mode: 'graph' | 'list') => void
  onDirChange: (dir: FlowOrientation) => void
  onZoomIn: () => void
  onZoomOut: () => void
}) {
  const showGraphControls = mode === 'graph' && !isMobile

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <div className="flex flex-none gap-1 rounded-lg border border-(--color-line) bg-(--color-card-bg) p-1">
        <button
          type="button"
          onClick={() => onModeChange('graph')}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium',
            mode === 'graph'
              ? 'bg-(--color-copper-soft) text-(--color-copper-ink)'
              : 'text-(--color-ink-soft)',
          )}
        >
          <GitBranch size={14} /> Grafo
        </button>
        <button
          type="button"
          onClick={() => onModeChange('list')}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium',
            mode === 'list'
              ? 'bg-(--color-copper-soft) text-(--color-copper-ink)'
              : 'text-(--color-ink-soft)',
          )}
        >
          <List size={14} /> Lista
        </button>
      </div>

      {showGraphControls && (
        <div className="flex flex-none gap-1 rounded-lg border border-(--color-line) bg-(--color-card-bg) p-1">
          {(['h', 'v'] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => onDirChange(d)}
              className={cn(
                'rounded-md px-3 py-1.5 text-sm font-medium',
                dir === d
                  ? 'bg-(--color-copper-soft) text-(--color-copper-ink)'
                  : 'text-(--color-ink-soft)',
              )}
            >
              {d === 'h' ? 'Horizontal' : 'Vertical'}
            </button>
          ))}
        </div>
      )}

      <p className="m-0 min-w-[180px] flex-1 text-xs text-(--color-ink-faint)">
        {mode === 'graph'
          ? 'Clic en un estado para ver sus saltos.'
          : 'Cada fila es un estado y los saltos que salen de él.'}
      </p>

      <div className="flex flex-none items-center gap-3">
        <span className="inline-flex items-center gap-1.5 text-[11.5px] text-(--color-ink-faint)">
          <span className="h-0.5 w-4 bg-(--color-line-strong)" /> camino normal
        </span>
        <span className="inline-flex items-center gap-1.5 text-[11.5px] text-(--color-ink-faint)">
          <span className="h-0.5 w-4 bg-(--color-copper)" /> sale de aquí
        </span>
        <span className="inline-flex items-center gap-1.5 text-[11.5px] text-(--color-ink-faint)">
          <span className="h-0.5 w-4 bg-(--color-pine)" /> entra aquí
        </span>

        {showGraphControls && (
          <div className="flex items-center overflow-hidden rounded-lg border border-(--color-line)">
            <button
              type="button"
              onClick={onZoomOut}
              className="flex h-7 w-[26px] items-center justify-center border-r border-(--color-line)"
            >
              <Minus size={13} />
            </button>
            <span className="px-2 font-mono text-[11px] text-(--color-ink-soft)">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={onZoomIn}
              className="flex h-7 w-6.5 items-center justify-center border-l border-(--color-line)"
            >
              <Plus size={13} />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
