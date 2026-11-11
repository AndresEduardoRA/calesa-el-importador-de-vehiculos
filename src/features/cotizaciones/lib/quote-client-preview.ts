import { fmtUsd } from '@/lib/utils'
import { EXCHANGE_MODES_BY_SOURCE } from '@/features/configuracion/lib/quote-settings'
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
 * China ofrece los cuatro modos, igual que el cotizador real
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
 * Los cuatro modos de tipo de cambio explicados con los números de ESTE
 * `computed` — no se recalcula nada acá, sólo se elige qué campo muestra cada
 * modo (la misma ruta que hace `QuoteTotalCard`).
 *
 * Lo que el lector se tiene que llevar: Oficial, Paralelo y Ambos son
 * PRESENTACIÓN — ningún motor los mira, y `computed_total_bob` es el mismo en
 * los tres. UNIFICADO es la excepción: el cotizador le pasa al motor el
 * oficial = paralelo (`engineOfficialDollar`), así que su total es la suma de
 * las líneas y su Bs es esa suma × paralelo. Este `computed` se calculó con los
 * dos dólares distintos (es el de Oficial/Paralelo), por eso para Unificado se
 * muestra `computed_total_usd`: con un solo dólar, el total paralelo ES la
 * suma nominal.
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
      shows: `Una sola línea: ${official} — la suma de las líneas, como Oficial.`,
      note: 'Un solo dólar, el paralelo: el dólar oficial no se usa y todo se convierte al paralelo, la nacionalización (impuestos + póliza) incluida. Por eso el total en dólares es exactamente la suma de las líneas y el total en bolivianos es esa suma por el paralelo. A diferencia de Paralelo, que convierte la nacionalización al oficial, Unificado cambia el total en bolivianos. Las cotizaciones guardadas antes de este cambio no se recalculan.',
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
