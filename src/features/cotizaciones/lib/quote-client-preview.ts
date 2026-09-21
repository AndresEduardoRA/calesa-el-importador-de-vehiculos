import { fmtUsd } from '@/lib/utils'
import {
  EXCHANGE_MODES_BY_SOURCE,
  usdEquivalentAtRate,
} from '@/features/configuracion/lib/quote-settings'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import type { QuoteComputed } from '@/features/cotizaciones/usa/types'
import {
  chinaNominalTotalUsd,
  type ChinaComputed,
} from '@/features/cotizaciones/china/lib/build-quote-china'

/**
 * Qué controles ofrecer en la vista previa "como la ve el cliente" (usada en
 * `/configuracion/cotizacion`), por origen.
 *
 * China ofrece los cinco modos, igual que el cotizador real
 * (`quote-config-header.tsx`, `EXCHANGE_MODES_BY_SOURCE.china`): el motor no
 * arma un total oficial sumando dólares (`total_usd_blue === total_usd`
 * siempre — ver `computeChinaQuote` en `build-quote-china.ts`), pero ese
 * total SÍ existe derivado del snapshot (`chinaNominalTotalUsd`), y
 * `chinaComputedForPreview` lo pone en `computed_total_usd` para que `'official'`
 * muestre el número real y no el paralelo mal etiquetado. La cuenta especial
 * USA es un input real del motor de USA que no existe en el de China.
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
 * Los cinco modos de tipo de cambio explicados con los números de ESTE
 * `computed` — no se recalcula nada acá, sólo se elige qué campo muestra cada
 * modo (la misma ruta que hace `QuoteTotalCard`).
 *
 * Lo que el lector se tiene que llevar: el modo es PRESENTACIÓN. Ningún motor
 * lo mira, y `computed_total_bob` —el total que se guarda en la cotización— es
 * el mismo en los cinco (salvo la coacción propia de `unified` en China).
 */
export function describeExchangeModes(
  computed: QuoteComputed,
  customsDollar: number,
): readonly ExchangeModeExplanation[] {
  const official = fmtUsd(computed.computed_total_usd)
  const blue = fmtUsd(computed.computed_total_usd_blue)
  const customs = fmtUsd(
    usdEquivalentAtRate(computed.computed_total_bob, customsDollar),
  )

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
      note: 'No es un tipo de cambio nuevo: reutiliza el paralelo (`blue_dollar` / `computed_total_usd_blue`). En este modo se declara que hay un solo dólar, así que la distinción entre oficial y paralelo deja de mostrarse y los dos coinciden en pantalla. Las columnas reservadas para una futura tasa unificada propia existen en la base, pero están marcadas como vestigiales y nadie las lee.',
    },
    {
      mode: 'both',
      label: 'Ambos',
      shows: `Las dos líneas: ${official} (oficial) y ${blue} (paralelo).`,
    },
    {
      mode: 'customs',
      label: 'Aduanero',
      shows: `Una sola línea: ${customs}.`,
      note: 'Es el mismo total en bolivianos reexpresado al dólar aduanero; no cambia impuestos ni póliza.',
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
 *
 * `computed_total_usd` NO es `china.total_usd` (ese es el paralelo — ver
 * `ChinaComputed`): es `chinaNominalTotalUsd(china.snapshot)`, el total
 * oficial derivado. `QuoteTotalCard`/`describeExchangeModes` leen ese campo
 * como "el total oficial" para cualquier origen, así que si acá se dejara el
 * paralelo, el modo `'official'` de esta vista previa mostraría el mismo
 * número que `'blue'` con la etiqueta cambiada — el bug que este cambio
 * corrige en el resto de la app.
 */
export function chinaComputedForPreview(china: ChinaComputed): QuoteComputed {
  return {
    ...china.poliza,
    computed_total_usd: chinaNominalTotalUsd(
      china.snapshot as unknown as Record<string, unknown>,
    ),
    computed_total_usd_blue: china.total_usd_blue,
    computed_total_bob: china.total_bob,
    computed_participation_guarantee: 0,
  }
}
