import { fmtUsd } from '@/lib/utils'
import { EXCHANGE_MODES_BY_SOURCE } from '@/features/configuracion/lib/quote-settings'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import type { QuoteComputed } from '@/features/cotizaciones/usa/types'
import type { ChinaComputed } from '@/features/cotizaciones/china/lib/build-quote-china'

/**
 * Qué controles ofrecer en la vista previa "como la ve el cliente" (usada en
 * `/configuracion/cotizacion`), por origen.
 *
 * China no tiene un total "solo oficial" distinto del paralelo
 * (`total_usd_blue === total_usd` siempre — ver `computeChinaQuote` en
 * `build-quote-china.ts`), así que `official`/`both` no aplican — pero
 * `blue`/`unified` sí cambian algo real (el XCell "Dólar oficial" se
 * deshabilita en `unified`), y por eso el selector SÍ se muestra, igual que el
 * cotizador real desde que tiene su propio segmentado de dos opciones
 * (`quote-config-header.tsx`, `EXCHANGE_MODES_BY_SOURCE.china`). La cuenta
 * especial USA es un input real del motor de USA que no existe en el de
 * China.
 */
export function resolvePreviewControls(source: 'usa' | 'china'): {
  exchangeMode: { default: ExchangeMode; selectable: boolean }
  specialAccountSupported: boolean
} {
  if (source === 'china') {
    return {
      exchangeMode: {
        default: EXCHANGE_MODES_BY_SOURCE.china[0],
        selectable: true,
      },
      specialAccountSupported: false,
    }
  }
  return {
    exchangeMode: { default: 'both', selectable: true },
    specialAccountSupported: true,
  }
}

export interface ExchangeModeExplanation {
  mode: ExchangeMode
  label: string
  /** Qué muestra en pantalla, con el número real de este ejemplo. */
  shows: string
  /** Lo no obvio del modo, cuando lo hay. */
  note?: string
}

/**
 * Los cuatro modos de tipo de cambio explicados con los números de ESTE
 * `computed` — no se recalcula nada acá, sólo se elige qué campo muestra cada
 * modo (la misma ruta que hace `QuoteTotalCard`).
 *
 * Lo que el lector se tiene que llevar: el modo es PRESENTACIÓN. Ningún motor
 * lo mira, y `computed_total_bob` —el total que se guarda en la cotización— es
 * el mismo en los cuatro.
 */
export function describeExchangeModes(
  computed: QuoteComputed,
): readonly ExchangeModeExplanation[] {
  const official = fmtUsd(computed.computed_total_usd)
  const blue = fmtUsd(computed.computed_total_usd_blue)

  return [
    {
      mode: 'official',
      label: 'Oficial',
      shows: `Una sola línea: ${official}.`,
      note: 'Es el total sumando dólares: costos + impuestos + póliza.',
    },
    {
      mode: 'blue',
      label: 'Paralelo',
      shows: `Una sola línea: ${blue}.`,
      note: 'Es el total en bolivianos dividido por el paralelo — el precio como si todo se hubiera pagado al paralelo.',
    },
    {
      mode: 'unified',
      label: 'Unificado',
      shows: `Una sola línea: ${blue} — el mismo número que Paralelo.`,
      note: 'No es un tipo de cambio nuevo: reutiliza el paralelo (`blue_dollar` / `computed_total_usd_blue`). En este modo se declara que hay un solo dólar, así que la distinción entre oficial y paralelo deja de mostrarse y los dos coinciden en pantalla. Las columnas `quote_unified_dollar` y `computed_total_unified` existen en la base, pero están marcadas como vestigiales y nadie las lee.',
    },
    {
      mode: 'both',
      label: 'Ambos',
      shows: `Las dos líneas: ${official} (oficial) y ${blue} (paralelo).`,
    },
  ]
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
