import type {
  QuoteExportData,
  QuoteGroup,
  QuoteLineItem,
} from '@/features/share/quote-export'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import {
  FALLBACK_QUOTE_EXCHANGE_LABELS,
  type QuoteExchangeLabels,
} from '@/features/configuracion/lib/quote-settings'
import { officeDisplayBob, officeDisplayRate } from './build-quote-office'
import { formatAdvisorName } from '../../utils'

/**
 * Convierte una cotización de OFICINA al formato de `OfficeQuoteExportCard`.
 *
 * A diferencia de China, NO lee de un snapshot: una venta en plaza no tiene
 * `china_snapshot` ni `constants_snapshot` (ver el docblock de
 * `build-quote-office.ts`), así que recibe los números sueltos. Eso permite que
 * un solo builder sirva a los dos consumidores —el wizard, con los valores
 * vivos, y el listado, con las columnas planas de la fila— en vez de la pareja
 * `buildQuoteExportData` + `buildExportData` que necesita USA.
 *
 * Estructura: UN solo grupo de pago (contado, al TC paralelo) con hasta dos
 * líneas — precio acordado y descuento.
 */

// ── COPY PROVISIONAL — pendiente de texto definitivo ───────────────────────
// Los cinco textos fijos que ve el cliente. Centralizados acá a propósito:
// reemplazarlos es tocar este bloque y nada más.
const COPY = {
  category: 'VENTA EN OFICINA',
  plazo: 'Contado',
  priceLabel: 'PRECIO ACORDADO',
  priceDescription: 'Precio de venta del vehículo',
  discountLabel: 'DESCUENTO',
  /**
   * El descuento se muestra en POSITIVO (decisión de diseño: un signo menos en
   * una tabla de precios se lee como error de impresión), así que es esta
   * descripción la que tiene que dejar clara la resta.
   */
  discountDescription: 'Rebaja aplicada, ya restada del total',
  totalNote: 'Vehículo disponible en oficina, con papeles al día',
  disclaimer:
    'Nota: Esta es una cotización referencial. Los valores deben ajustarse según el tipo de cambio del día que se realicen los pagos.',
} as const

export function buildOfficeExportData(params: {
  quoteId: string
  date: string
  title: string
  asesor: string
  agreedPriceUsd: number
  discountUsd: number
  blueDollar: number
  officialDollar: number
  customsDollar: number
  totalUsd: number
  exchangeMode?: ExchangeMode | undefined
  exchangeLabels?: QuoteExchangeLabels | undefined
  showBob?: boolean | undefined
  hideCurrency?: boolean | undefined
}): QuoteExportData {
  const labels = params.exchangeLabels ?? FALLBACK_QUOTE_EXCHANGE_LABELS
  // TC y bolivianos de PRESENTACIÓN: los decide el selector del wizard, no el
  // motor. `quotes.computed_total_bob` sigue al paralelo — ver el docblock de
  // `officeDisplayRate`, que es el único lugar donde vive esta regla.
  const rate = officeDisplayRate(params.exchangeMode, {
    blue_dollar: params.blueDollar,
    official_dollar: params.officialDollar,
    customs_dollar: params.customsDollar,
  })
  const totalBob = officeDisplayBob(params.totalUsd, rate)
  // Se calcula siempre, sin condicionar al modo — la tarjeta decide si lo
  // pinta según `exchangeMode` (ver `OfficeQuoteExportCard`).
  const totalBobOfficial = officeDisplayBob(
    params.totalUsd,
    params.officialDollar,
  )

  const items: QuoteLineItem[] = [
    {
      label: COPY.priceLabel,
      value: params.agreedPriceUsd,
      description: COPY.priceDescription,
    },
    // Mismo idiom que China: el ítem desaparece si no aporta, en vez de pintar
    // una fila en 0.
    ...(params.discountUsd > 0
      ? [
          {
            label: COPY.discountLabel,
            value: params.discountUsd,
            description: COPY.discountDescription,
            valueAccent: 'orange' as const,
          },
        ]
      : []),
  ]

  const groups: QuoteGroup[] = [
    {
      items,
      tipoCambio: labels.blue,
      rate,
      plazo: COPY.plazo,
      accent: 'parallel',
      defaultValueAccent: 'green',
    },
  ]

  return {
    quoteId: params.quoteId,
    date: params.date,
    category: COPY.category,
    title: params.title,
    asesor: formatAdvisorName(params.asesor, 'first-two-initials'),
    groups,
    totalUsd: params.totalUsd,
    totalUsdCustoms: params.totalUsd,
    totalBob,
    totalBobOfficial,
    exchangeMode: params.exchangeMode,
    showBob: params.showBob,
    hideCurrency: params.hideCurrency,
    totalNote: COPY.totalNote,
    disclaimer: COPY.disclaimer,
    // `garantiaLabel`/`garantiaValue` son requeridos por el tipo compartido
    // aunque esta tarjeta no los pinte — misma situación que China. Se emite
    // además `showParticipationGuarantee: false` para que ninguna tarjeta que
    // reciba estos datos por error dibuje una garantía que acá no existe.
    garantiaLabel: 'TOTAL EN DÓLARES:',
    garantiaValue: Math.round(params.totalUsd),
    showParticipationGuarantee: false,
  }
}
