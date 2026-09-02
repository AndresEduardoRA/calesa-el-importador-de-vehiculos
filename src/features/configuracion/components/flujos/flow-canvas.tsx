import { cn } from '@/lib/utils'
import type {
  FlowBand,
  FlowEdge,
  NodeRect,
} from '@/features/configuracion/lib/flow-layout'
import type { VehicleState } from '@/types/database'

type EdgeTone = 'neutral' | 'out' | 'in'

const EDGE_STYLE: Record<
  EdgeTone,
  { stroke: string; width: number; opacity: number }
> = {
  neutral: { stroke: 'var(--color-line-strong)', width: 1.5, opacity: 0.9 },
  out: { stroke: 'var(--color-copper)', width: 2, opacity: 0.95 },
  in: { stroke: 'var(--color-pine)', width: 2, opacity: 0.85 },
}

export function FlowCanvas({
  states,
  bands,
  positions,
  canvasW,
  canvasH,
  edges,
  zoom,
  isMobile,
  selectedId,
  relatedIds,
  onSelect,
}: {
  states: VehicleState[]
  /** Vacío en orientación vertical — sin bandas ahí. */
  bands: FlowBand[]
  positions: Map<string, NodeRect>
  canvasW: number
  canvasH: number
  edges: { edge: FlowEdge; tone: EdgeTone }[]
  zoom: number
  isMobile: boolean
  selectedId: string | null
  relatedIds: Set<string>
  onSelect: (id: string) => void
}) {
  const BAND_W = 212

  return (
    <div className="min-w-0 overflow-auto rounded-2xl border border-(--color-line)">
      <div
        className="relative flex-none"
        style={{
          transformOrigin: '0 0',
          transform: isMobile ? undefined : `scale(${zoom})`,
          width: canvasW,
          height: canvasH,
          marginBottom: isMobile ? 0 : Math.round(canvasH * (zoom - 1)),
          marginRight: isMobile ? 0 : Math.round(canvasW * (zoom - 1)),
        }}
      >
        {bands.map((band, i) => (
          <div
            key={band.label}
            className="absolute rounded-xl border"
            style={{
              left: i * BAND_W + 8,
              top: 8,
              width: BAND_W - 16,
              height: canvasH - 16,
              borderColor:
                i % 2 ? 'var(--color-line)' : 'var(--color-section-line)',
              background:
                i % 2 ? 'var(--color-card-bg)' : 'var(--color-paper-soft)',
            }}
          >
            <p className="mt-2.5 text-center text-[10px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
              {band.label}
            </p>
          </div>
        ))}

        <svg
          viewBox={`0 0 ${canvasW} ${canvasH}`}
          className="pointer-events-none absolute top-0 left-0 h-full w-full overflow-visible"
        >
          {edges.map(({ edge, tone }) => {
            const style = EDGE_STYLE[tone]
            return (
              <path
                key={`${tone}-${edge.fromId}->${edge.toId}`}
                d={edge.d}
                fill="none"
                stroke={style.stroke}
                strokeWidth={style.width}
                strokeLinecap="round"
                opacity={style.opacity}
              />
            )
          })}
          {edges.map(({ edge, tone }) => (
            <circle
              key={`dot-${tone}-${edge.fromId}->${edge.toId}`}
              cx={edge.ex}
              cy={edge.ey}
              r={tone === 'neutral' ? 2.5 : 3.5}
              fill={EDGE_STYLE[tone].stroke}
              opacity={EDGE_STYLE[tone].opacity}
            />
          ))}
        </svg>

        {states.map((state) => {
          const pos = positions.get(state.id)
          if (!pos) {
            return null
          }
          const selected = state.id === selectedId
          const related = !selected && relatedIds.has(state.id)
          return (
            <button
              key={state.id}
              type="button"
              onClick={() => onSelect(state.id)}
              className={cn(
                'absolute flex items-center gap-2 rounded-[10px] bg-(--color-card-bg) px-2.5 text-left',
                selected
                  ? 'z-[3] border-[1.5px] border-(--color-copper) shadow-[0_0_0_4px_var(--color-copper-soft)]'
                  : related
                    ? 'z-[2] border border-(--color-copper-ink)/40'
                    : 'z-[2] border border-(--color-line)',
              )}
              style={{
                left: pos.x,
                top: pos.y,
                width: pos.w,
                height: pos.h,
                opacity: !selected && !related && selectedId ? 0.72 : 1,
              }}
            >
              <span
                className="h-[9px] w-[9px] flex-none rounded-full"
                style={{ background: state.color }}
              />
              <span
                className={cn(
                  'flex-1 truncate text-[12.5px] text-(--color-ink)',
                  selected ? 'font-semibold' : 'font-medium',
                )}
              >
                {state.name}
              </span>
              {state.is_initial && (
                <span className="badge badge-pine flex-none px-1.5 py-0.5 text-[10px]">
                  inicio
                </span>
              )}
              {state.is_final && (
                <span className="badge flex-none px-1.5 py-0.5 text-[10px]">
                  fin
                </span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
