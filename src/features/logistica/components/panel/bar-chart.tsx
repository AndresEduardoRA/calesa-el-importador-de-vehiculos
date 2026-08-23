import { cn } from '@/lib/utils'

export interface BarChartRow {
  id: string
  label: string
  /**
   * `null` = **sin datos suficientes**, que no es lo mismo que cero. Una barra
   * en cero afirma "esta fase es instantánea"; `null` dibuja el estado vacío
   * explícito y no afirma nada.
   */
  value: number | null
  /** Cifra visible. Si falta, se usa `value` tal cual. */
  valueLabel?: string
  /** Qué se muestra cuando `value` es `null`. */
  emptyLabel?: string
  /** Línea secundaria bajo la etiqueta (mediana, p90, nº de observaciones…). */
  meta?: string
  /** Marca de referencia sobre la pista (umbral). */
  reference?: number | null
  referenceLabel?: string
  /** Destaca esta barra; el resto se apaga a `--viz-muted`. */
  emphasis?: boolean
  /** Texto que acompaña al destaque. El color NUNCA va solo. */
  emphasisNote?: string
  /** Color del estado, como punto de identidad junto a la etiqueta. */
  dotColor?: string | null
}

/**
 * Barras **horizontales** para categorías con nombres largos (§2.2.2,
 * métricas #2, #3 y #4). Horizontal porque son hasta 12 fases con nombres de
 * hasta 40 caracteres: en vertical las etiquetas se rotan o se truncan.
 *
 * **HTML/CSS, no SVG, y sin librería** (§2.2.4). La consecuencia buena es que
 * la etiqueta y la cifra son texto real: no hay colisión de labels, no hay
 * overflow que calcular, el gráfico ya es su propia tabla accesible y se puede
 * copiar y pegar. Solo la pista y la marca de umbral son geometría.
 *
 * **El orden lo pone quien llama, y no se reordena por magnitud**: para la
 * cadena logística el eje es el `sort_order` de los estados, porque la lectura
 * es "dónde se acumula el flujo", no "cuál es más grande".
 *
 * Sobre el color: el relleno lo pone el ROL de la marca (magnitud o énfasis),
 * nunca la identidad de la fase — los colores de `vehicle_states` no pasan el
 * validador como paleta (ver el comentario de `--viz-*` en `globals.css`).
 * La identidad va en `dotColor` + la etiqueta. Y el destaque de `emphasis`
 * siempre viene con `emphasisNote` en texto: quien no distinga colores lee la
 * misma conclusión.
 */
export function BarChart({
  rows,
  max,
  unit,
  emptyLabel = 'Sin datos',
}: {
  rows: BarChartRow[]
  /** Tope del eje. Si falta, el mayor `value` (o `reference`) de las filas. */
  max?: number
  /** Sufijo de la cifra: «d», «vehículos»… */
  unit?: string
  /** Mensaje cuando NINGUNA fila tiene dato. */
  emptyLabel?: string
}) {
  const candidates = rows.flatMap((r) => [r.value, r.reference ?? null])
  const withData = candidates.filter((v): v is number => v != null && v > 0)
  const scaleMax = max ?? (withData.length > 0 ? Math.max(...withData) : 0)
  const anyValue = rows.some((r) => r.value != null)

  if (rows.length === 0 || !anyValue) {
    return (
      <p className="py-6 text-center text-sm text-(--color-ink-faint)">
        {emptyLabel}
      </p>
    )
  }

  // Se apaga el resto solo si alguna fila pide el destaque. Sin `emphasis`
  // activo, todas las barras van con el color de magnitud.
  const hasEmphasis = rows.some((r) => r.emphasis)

  return (
    <ul className="space-y-3">
      {rows.map((row) => {
        const hasValue = row.value != null
        const pct =
          hasValue && scaleMax > 0
            ? Math.max((row.value! / scaleMax) * 100, row.value! > 0 ? 1.5 : 0)
            : 0
        const refPct =
          row.reference != null && scaleMax > 0
            ? Math.min((row.reference / scaleMax) * 100, 100)
            : null
        const fill =
          !hasEmphasis || row.emphasis
            ? 'var(--viz-series-1)'
            : 'var(--viz-muted)'

        return (
          <li key={row.id}>
            <div className="flex items-baseline justify-between gap-3">
              <div className="flex min-w-0 items-center gap-1.5">
                {row.dotColor && (
                  <span
                    aria-hidden
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: row.dotColor }}
                  />
                )}
                <span
                  className={cn(
                    'truncate text-xs',
                    row.emphasis
                      ? 'font-semibold text-(--color-ink)'
                      : 'text-(--color-ink-soft)',
                  )}
                >
                  {row.label}
                </span>
              </div>

              <span
                className={cn(
                  'tabular shrink-0 text-xs',
                  hasValue
                    ? 'font-medium text-(--color-ink)'
                    : 'text-(--color-ink-faint)',
                )}
              >
                {hasValue
                  ? `${row.valueLabel ?? row.value}${unit ? ` ${unit}` : ''}`
                  : (row.emptyLabel ?? 'Sin datos suficientes')}
              </span>
            </div>

            {hasValue ? (
              <div
                aria-hidden
                className="relative mt-1 h-2 w-full overflow-hidden rounded-full bg-(--viz-track)"
              >
                <div
                  className="h-full rounded-full"
                  style={{ width: `${pct}%`, backgroundColor: fill }}
                />
                {refPct != null && (
                  <span
                    className="absolute inset-y-0 w-0.5"
                    style={{
                      left: `${refPct}%`,
                      backgroundColor: 'var(--viz-reference)',
                    }}
                  />
                )}
              </div>
            ) : (
              // Pista punteada y vacía: se distingue a simple vista de una
              // barra en cero, que diría "esta fase dura cero días".
              <div
                aria-hidden
                className="mt-1 h-2 w-full rounded-full border border-dashed border-(--color-line-strong)"
              />
            )}

            {(row.meta ||
              (row.emphasis && row.emphasisNote) ||
              (hasValue && refPct != null && row.referenceLabel)) && (
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-(--color-ink-faint)">
                {row.emphasis && row.emphasisNote && (
                  <span className="font-medium text-(--viz-emphasis)">
                    {row.emphasisNote}
                  </span>
                )}
                {row.meta && <span>{row.meta}</span>}
                {hasValue && refPct != null && row.referenceLabel && (
                  <span>{row.referenceLabel}</span>
                )}
              </p>
            )}
          </li>
        )
      })}
    </ul>
  )
}
