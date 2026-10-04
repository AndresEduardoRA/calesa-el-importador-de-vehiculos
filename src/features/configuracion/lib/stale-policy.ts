import type { FlowKind } from './flow-model'
import { resolveFlowRules, type StoredFlowRules } from './flow-rules'

/**
 * El umbral de demora efectivo de una fase, **calculado en un solo lugar**
 * (docs/DECISIONES.md, 2026-10-03, F1). En SQL es `flow_stale_threshold(flow,
 * own)`, que llama el cron `notify_stalled_logistics_vehicles`; esto es su espejo
 * para quien lee el umbral desde TypeScript: el dashboard del admin
 * (`admin-operations.ts`), el panel de logística (`logistics-metrics.ts`), el
 * cuello de botella (`phase-bottleneck.ts`) y el explicador de flujo
 * (`flow-explainer.client.ts`). Una sonda de `sql-parity` fija que los dos dan lo
 * mismo con la misma tabla de casos (`stale-threshold.sql-parity.test.ts`).
 *
 * **0 = sin alerta.** Ya lo era para la fase (`stale_after_days = 0`, opt-out
 * explícito) y los lectores ya lo tratan así; apagar la regla «alerta por demora»
 * del flujo devuelve 0 para todas las fases, de modo que ningún lector necesita
 * una rama propia.
 *
 * Puro: sin I/O ni React.
 */

/**
 * Cuando `app_settings` no tiene valor. Mismo número que `flow_stale_threshold()`;
 * vivía repetido en `admin-operations.ts` y `logistics-metrics.ts`.
 */
export const STALE_DAYS_FALLBACK = 15

export interface StalePolicy {
  /** La regla «alerta por demora» del flujo, soportada y encendida. */
  enabled: boolean
  /** `app_settings.logistics_stale_days_default`, ya con su fallback. */
  defaultDays: number
}

/** La política vigente, a partir de lo que dicen `flow_settings` y `app_settings`. */
export function resolveStalePolicy(input: {
  flow?: FlowKind
  stored: StoredFlowRules
  appDefaultDays: number | null | undefined
}): StalePolicy {
  return {
    enabled: resolveFlowRules(input.flow ?? 'usa', input.stored).stale_alert,
    defaultDays: input.appDefaultDays ?? STALE_DAYS_FALLBACK,
  }
}

/**
 * El umbral de una fase en días: 0 si la alerta del flujo está apagada o la fase
 * la desactivó (`own = 0`); si no, el propio (`own`), o el valor por defecto.
 */
export function effectiveStaleThreshold(
  policy: StalePolicy,
  own: number | null | undefined,
): number {
  if (!policy.enabled) {
    return 0
  }
  return own ?? policy.defaultDays
}
