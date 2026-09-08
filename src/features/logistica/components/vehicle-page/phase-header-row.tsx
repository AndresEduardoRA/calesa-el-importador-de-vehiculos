import type { VehicleState } from '@/types/database'

/**
 * La fila de fase del prototipo: punto de color · nombre · días · píldora con
 * lo que falta.
 *
 * **El denominador de los días es el promedio real de la fase**, no un umbral
 * (Decisión 5 del rediseño). `vehicle_states.stale_after_days` está en NULL en
 * las 12 fases, así que un "de 15 d" saldría del default global y compararía
 * todas las fases contra el mismo número — que es justo lo que la tarjeta
 * "Días promedio por etapa" ya muestra que es falso (van de 6 a 11 días).
 * `logistics_state_durations` lo calcula pre-agregado, una fila por fase.
 *
 * **Sin promedio no se dibuja barra ni denominador.** Una fase sin estadías
 * cerradas no es una fase de cero días: es una fase de la que todavía no se
 * sabe nada, y una barra al 0 % afirmaría lo primero (README de logística,
 * "cero no es lo mismo que no sé").
 *
 * El punto de color sale de `vehicle_states.color` y va **al lado** de la
 * etiqueta, nunca como única señal: esos hues no pasan el validador como
 * paleta y el nombre nunca depende del color para leerse.
 */
export function PhaseHeaderRow({
  currentState,
  daysInState,
  avgDays,
  blockingCount,
  expectedCount,
}: {
  currentState: VehicleState | null
  daysInState: number | null
  /** Promedio de estadías cerradas de esta fase. `null` = sin datos. */
  avgDays: number | null
  /** Requisitos que faltan y frenan. */
  blockingCount: number
  /** Requisitos que faltan y no frenan. */
  expectedCount: number
}) {
  if (!currentState) {
    return null
  }

  // Se recorta al 100 %: pasarse del promedio es información, pero una barra
  // que se sale de su riel no dice cuánto.
  const ratio =
    daysInState != null && avgDays != null && avgDays > 0
      ? Math.min(1, daysInState / avgDays)
      : null
  const overAverage =
    daysInState != null &&
    avgDays != null &&
    avgDays > 0 &&
    daysInState > avgDays

  const missing = blockingCount + expectedCount

  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
      <span
        className="h-2 w-2 shrink-0 rounded-full"
        style={{ background: currentState.color ?? 'var(--color-line-strong)' }}
        aria-hidden
      />
      <span className="text-[15px] font-semibold">{currentState.name}</span>

      {daysInState != null ? (
        <span className="tabular shrink-0 text-xs text-(--color-ink-faint)">
          {avgDays != null
            ? `${daysInState} d · lo normal acá son ${Math.round(avgDays)}`
            : `${daysInState} d`}
        </span>
      ) : null}

      {ratio != null ? (
        <span
          className="h-1 w-16 shrink-0 overflow-hidden rounded-full bg-(--color-line)"
          aria-hidden
        >
          <span
            className={`block h-full rounded-full ${
              overAverage ? 'bg-(--color-rust)' : 'bg-(--color-copper)'
            }`}
            style={{ width: `${Math.round(ratio * 100)}%` }}
          />
        </span>
      ) : null}

      <span className="flex-1" />

      {missing > 0 ? (
        <span
          className={`badge ${blockingCount > 0 ? 'badge-rust' : ''}`}
          title={
            blockingCount > 0
              ? `${blockingCount} de los ${missing} frena${blockingCount === 1 ? '' : 'n'} la salida de esta fase`
              : 'Ninguno frena la salida de esta fase'
          }
        >
          {missing} requisito{missing === 1 ? '' : 's'} sin cumplir
        </span>
      ) : (
        <span className="badge badge-pine">Sin requisitos pendientes</span>
      )}
    </div>
  )
}
