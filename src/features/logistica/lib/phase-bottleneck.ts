import {
  effectiveStaleThreshold,
  type StalePolicy,
} from '@/features/configuracion/lib/stale-policy'

/**
 * Cuál de las fases es el cuello de botella, y con qué criterio.
 *
 * **Δ contra el umbral, no magnitud pura**: una etapa que dura 40 días con un
 * umbral de 60 está mejor que una de 20 con umbral de 10. Sin umbral útil
 * (0: el opt-out explícito de `stale_after_days`, o la alerta por demora del
 * flujo apagada) se cae a la magnitud.
 *
 * Vivía inline en `panel/phase-duration-card.tsx` y subió acá cuando La cadena
 * pasó a necesitar la misma respuesta: con dos copias, La cadena y Medición
 * podían señalar cuellos distintos sobre los mismos datos. §B.2 del rediseño
 * pedía `queries/`, pero esto no hace I/O —recibe las filas ya resueltas— y en
 * este repo lo puro va en `lib/`.
 */
export interface BottleneckCandidate {
  stateId: string
  /** Promedio de estadías CERRADAS. `null` = sin datos suficientes: no compite. */
  avgDays: number | null
  /** Umbral propio de la fase. `null` = usar el default de la política. */
  staleAfterDays: number | null
}

/**
 * Qué tan pasada de rosca está una fase respecto de su propio umbral.
 * Exportada porque el orden de las notas de grupo la usa para ordenar, no solo
 * para elegir el máximo.
 */
export function bottleneckScore(
  row: BottleneckCandidate,
  policy: StalePolicy,
): number | null {
  if (row.avgDays == null) {
    return null
  }
  const threshold = effectiveStaleThreshold(policy, row.staleAfterDays)
  return threshold > 0 ? row.avgDays / threshold : row.avgDays
}

/**
 * El `stateId` de la fase con peor Δ, o `null` si ninguna tiene estadías
 * cerradas. Una fase sin datos no es un cuello de botella con cero: es una
 * fase de la que todavía no se sabe nada (README de logística, «Cero no es lo
 * mismo que "no sé"»).
 */
export function bottleneckStateId(
  rows: BottleneckCandidate[],
  policy: StalePolicy,
): string | null {
  let worst: BottleneckCandidate | null = null
  let worstScore = -Infinity
  for (const row of rows) {
    const score = bottleneckScore(row, policy)
    if (score == null) {
      continue
    }
    if (worst == null || score > worstScore) {
      worst = row
      worstScore = score
    }
  }
  return worst?.stateId ?? null
}
