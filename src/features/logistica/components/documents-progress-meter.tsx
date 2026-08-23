import { cn } from '@/lib/utils'

/**
 * Aprobados/esperados de documentación (§2.4.5), en texto + barra fina.
 * El texto es siempre el portador principal del dato — la barra es refuerzo
 * visual, nunca la única señal (mismo criterio que `LogisticsStepRow`: forma
 * + color, nunca solo color). `expected === 0` no dibuja una barra 0/0: el
 * mismo "—" que usa el resto de columnas sin dato de
 * `logistics-vehicles-table.tsx`.
 *
 * Comparte esta pieza la tabla de la lista y el drawer — no
 * `DocumentChecklistPanel` (F4), que se queda con su propio medidor inline.
 */
export function DocumentsProgressMeter({
  approved,
  expected,
  className,
}: {
  approved: number
  expected: number
  className?: string
}) {
  if (expected === 0) {
    return <span className="text-(--color-ink-faint)">—</span>
  }

  const pct = Math.round((approved / expected) * 100)

  return (
    <div className={cn('flex items-center gap-1.5', className)}>
      <span className="text-xs font-medium tabular-nums">
        {approved}/{expected}
      </span>
      <div
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-1 w-12 shrink-0 overflow-hidden rounded-full bg-(--color-line)"
      >
        <div
          className="h-full rounded-full bg-(--color-pine)"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}
