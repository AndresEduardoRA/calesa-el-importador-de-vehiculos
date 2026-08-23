import { Card } from '@/components/ui/ui'
import { cn } from '@/lib/utils'
import { TONE_TEXT, type VizTone } from './viz-tone'

export interface StatTileBreakdownItem {
  label: string
  value: string
}

/**
 * Cifra hero de una tarjeta del panel (§2.2.2, métrica #1: "vehículos
 * trabados"). El heurístico de forma de `dataviz` dice que cuando la historia
 * ES un número, un gráfico lo diluye — así que acá no hay gráfico.
 *
 * No reemplaza a `Stat` de `@/components/ui/ui`: aquel es el KPI chico del
 * dashboard, sin tono de estado ni desglose. Este es el bloque grande del
 * panel, y comparte con él el `Card` y la clase `.tabular`, para que se lea
 * como parte de la app y no como una pieza pegada.
 *
 * El `tone` nunca viaja solo: `hint` explica en palabras qué significa la
 * cifra, y el desglose lista los valores como texto. Alguien que no distinga
 * colores lee exactamente lo mismo.
 */
export function StatTile({
  label,
  value,
  unit,
  hint,
  tone = 'neutral',
  icon,
  breakdown,
  emptyLabel = 'Sin datos',
}: {
  label: string
  /** `null` = no hay dato (distinto de cero). */
  value: number | string | null
  unit?: string
  hint?: string
  tone?: VizTone
  icon?: React.ReactNode
  /** Desglose opcional bajo la cifra: siempre texto, nunca color. */
  breakdown?: StatTileBreakdownItem[]
  emptyLabel?: string
}) {
  const hasValue = value != null

  return (
    <Card className="flex h-full flex-col p-5">
      <div className="flex items-center gap-2">
        {icon && (
          <span
            aria-hidden
            className="shrink-0"
            style={{ color: TONE_TEXT[tone] }}
          >
            {icon}
          </span>
        )}
        <p className="kicker">{label}</p>
      </div>

      <p
        className={cn(
          'tabular mt-3 text-4xl font-semibold leading-none',
          !hasValue && 'text-(--color-ink-faint)',
        )}
        style={hasValue ? { color: TONE_TEXT[tone] } : undefined}
      >
        {hasValue ? value : emptyLabel}
        {hasValue && unit && (
          <span className="ml-1.5 text-base font-medium text-(--color-ink-soft)">
            {unit}
          </span>
        )}
      </p>

      {hint && <p className="mt-2 text-xs text-(--color-ink-faint)">{hint}</p>}

      {breakdown && breakdown.length > 0 && (
        <dl className="mt-4 space-y-1.5 border-t border-(--color-line) pt-3">
          {breakdown.map((item) => (
            <div key={item.label} className="flex items-baseline gap-2">
              <dt className="min-w-0 flex-1 truncate text-xs text-(--color-ink-soft)">
                {item.label}
              </dt>
              <dd className="tabular shrink-0 text-xs font-medium">
                {item.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </Card>
  )
}
