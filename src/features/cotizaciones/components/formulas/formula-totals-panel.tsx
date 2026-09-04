import { Card } from '@/components/ui/ui'
import { cn } from '@/lib/utils'

export interface FormulaTotalsBreakdownItem {
  label: string
  formatted: string
  /** `warn` es la garantía de participación: se muestra pero nunca suma. */
  tone?: 'default' | 'warn'
}

/**
 * Panel "Totales": USD/BOB lado a lado + desglose de qué se convierte al
 * paralelo y qué al oficial. `formula-grid.tsx` ya resuelve los números —
 * este componente sólo los presenta, sin llamar a ningún motor.
 *
 * Header rojo (`--color-rust`) y desglose en tono ámbar/rust: mapeo directo
 * de los hex del prototipo (`#f04438` = rust, `#7f1d1d` ≈ familia rust) a
 * tokens reales, sin inventar nada nuevo.
 */
export function FormulaTotalsPanel({
  totalUsdFormatted,
  totalBobFormatted,
  breakdown,
}: {
  totalUsdFormatted: string
  totalBobFormatted: string
  breakdown: readonly FormulaTotalsBreakdownItem[]
}) {
  return (
    <Card className="overflow-hidden p-0">
      <div className="bg-(--color-rust) px-3 py-1.5 text-[11px] font-bold tracking-wide text-white uppercase">
        Totales
      </div>
      <div className="grid grid-cols-2 divide-x divide-(--color-line) border-b border-(--color-line)">
        <div
          className="px-2.5 py-3 text-center"
          style={{
            background:
              'color-mix(in oklab, var(--color-amber) 8%, var(--color-card-bg))',
          }}
        >
          <div className="font-mono text-xl font-semibold tracking-tight">
            {totalUsdFormatted}
          </div>
        </div>
        <div className="bg-(--color-rust-soft) px-2.5 py-3 text-center">
          <div className="font-mono text-xl font-semibold tracking-tight text-(--color-rust-ink)">
            {totalBobFormatted}
          </div>
        </div>
      </div>
      <div>
        {breakdown.map((item) => (
          <div
            key={item.label}
            className="flex items-center gap-2.5 border-b border-(--color-line) px-3 py-2 last:border-b-0"
          >
            <span className="min-w-0 flex-1 text-xs text-(--color-ink-soft)">
              {item.label}
            </span>
            <span
              className={cn(
                'font-mono text-xs font-medium',
                item.tone === 'warn' && 'text-(--viz-status-warn)',
              )}
            >
              {item.formatted}
            </span>
          </div>
        ))}
      </div>
    </Card>
  )
}
