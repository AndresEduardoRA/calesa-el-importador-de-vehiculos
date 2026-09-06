import type { ExchangeMode } from '@/features/cotizaciones/types'
import type { QuoteComputed } from '@/features/cotizaciones/usa/types'
import type { ChinaComputed } from '@/features/cotizaciones/china/lib/build-quote-china'

/**
 * Qué controles ofrecer en la vista previa "como la ve el cliente" (usada en
 * `/configuracion/cotizacion`), por origen.
 *
 * China no tiene un total "solo oficial" distinto del paralelo
 * (`total_usd_blue === total_usd` siempre — ver `computeChinaQuote` en
 * `build-quote-china.ts`), así que el selector de 4 modos no aplica: se fija
 * en `'unified'` y no se muestra, igual que el cotizador real esconde su
 * propio selector de tipo de cambio para China (`quote-config-header.tsx`,
 * `source !== 'china'`). La cuenta especial USA es un input real del motor
 * de USA que no existe en el de China.
 */
export function resolvePreviewControls(source: 'usa' | 'china'): {
  exchangeMode: { default: ExchangeMode; selectable: boolean }
  specialAccountSupported: boolean
} {
  if (source === 'china') {
    return {
      exchangeMode: { default: 'unified', selectable: false },
      specialAccountSupported: false,
    }
  }
  return {
    exchangeMode: { default: 'both', selectable: true },
    specialAccountSupported: true,
  }
}

/**
 * Adapta `ChinaComputed` a la forma que espera `QuoteTotalCard`
 * (`QuoteComputed`) sin fabricar un objeto a mano ni forzar `as`: parte de
 * `poliza` (que ya ES un `QuoteComputed` real, resultado de correr
 * `computeQuote` para el leg de impuestos/póliza sobre la base de compra
 * China) y le pisa solo los 4 campos que `QuoteTotalCard` muestra, con los
 * totales reales de China. China no tiene garantía de participación, así
 * que ese campo se fuerza a 0.
 */
export function chinaComputedForPreview(china: ChinaComputed): QuoteComputed {
  return {
    ...china.poliza,
    computed_total_usd: china.total_usd,
    computed_total_usd_blue: china.total_usd_blue,
    computed_total_bob: china.total_bob,
    computed_participation_guarantee: 0,
  }
}
