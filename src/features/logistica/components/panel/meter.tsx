import { AlertTriangle, CheckCircle2, CircleDashed, Circle } from 'lucide-react'
import { TONE_COLOR, TONE_TEXT, type VizTone } from './viz-tone'

const TONE_ICON: Record<VizTone, React.ComponentType<{ size?: number }>> = {
  neutral: Circle,
  good: CheckCircle2,
  warn: AlertTriangle,
  critical: AlertTriangle,
}

/** Tono por cobertura. Los cortes espejan la lectura operativa: completo, casi, y el resto. */
export function coverageTone(approved: number, expected: number): VizTone {
  if (expected === 0) {
    return 'neutral'
  }
  const pct = approved / expected
  if (pct >= 1) {
    return 'good'
  }
  return pct >= 0.5 ? 'warn' : 'critical'
}

/**
 * Razón contra un límite (§2.2.2, métrica #5: documentación aprobada vs.
 * esperada por etapa). Una razón contra un tope es un meter, no una torta —
 * con 12 etapas, una torta serían 12 gajos ilegibles.
 *
 * No sustituye a `DocumentsProgressMeter` (`@/components/ui`), que es el
 * medidor único del dato por vehículo en la lista, el drawer y el checklist.
 * Este es el bloque etiquetado de la fila de KPIs del panel: agregado por
 * etapa, con tono, icono y porcentaje. Comparten el criterio de qué cuenta
 * como aprobado (`document-progress.ts`), no el markup.
 *
 * **Identidad nunca por color solo**: cada meter lleva icono + etiqueta +
 * la razón `aprobados/esperados` y el porcentaje en texto. El color es la
 * cuarta señal, no la primera.
 */
export function Meter({
  label,
  approved,
  expected,
  hint,
  emptyLabel = 'Nada esperado en esta etapa',
}: {
  label: string
  approved: number
  expected: number
  hint?: string
  emptyLabel?: string
}) {
  const tone = coverageTone(approved, expected)
  const Icon = expected === 0 ? CircleDashed : TONE_ICON[tone]
  const pct = expected === 0 ? 0 : Math.round((approved / expected) * 100)

  return (
    <div className="rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3">
      <div className="flex items-start gap-1.5">
        <span
          aria-hidden
          className="mt-px shrink-0"
          style={{
            color: expected === 0 ? 'var(--color-ink-faint)' : TONE_TEXT[tone],
          }}
        >
          <Icon size={14} />
        </span>
        <p className="min-w-0 flex-1 text-xs leading-snug text-(--color-ink-soft)">
          {label}
        </p>
      </div>

      {expected === 0 ? (
        <p className="mt-2 text-xs text-(--color-ink-faint)">{emptyLabel}</p>
      ) : (
        <>
          <p className="tabular mt-2 text-sm font-semibold">
            {approved}/{expected}
            <span className="ml-1.5 text-xs font-normal text-(--color-ink-faint)">
              {pct}%
            </span>
          </p>
          <div
            role="progressbar"
            aria-label={label}
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
            className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-(--viz-track)"
          >
            <div
              className="h-full rounded-full"
              style={{ width: `${pct}%`, backgroundColor: TONE_COLOR[tone] }}
            />
          </div>
        </>
      )}

      {hint && (
        <p className="mt-1.5 text-[11px] text-(--color-ink-faint)">{hint}</p>
      )}
    </div>
  )
}
