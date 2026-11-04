import type {
  QuoteExportData,
  QuoteGroup,
  QuoteLineItem,
} from '@/features/share/quote-export'
import type { ShareSummary } from '@/features/share/quote-share'
import type {
  ExchangeMode,
  QuoteWithLinks,
} from '@/features/cotizaciones/types'
import {
  FALLBACK_QUOTE_EXCHANGE_LABELS,
  type QuoteExchangeLabels,
} from '@/features/configuracion/lib/quote-settings'
import {
  buildDealerCardContext,
  type DealerCardContext,
  type DealerCardParams,
} from '@/features/cotizaciones/lib/card-context/dealer'
import {
  storedDealerNationalization,
  storedDealerVehicleType,
} from '@/features/cotizaciones/dealer/lib/build-quote-dealer'
import { vehicleTypeRules } from '@/features/cotizaciones/lib/vehicle-type'
import { formatAdvisorName } from '@/features/cotizaciones/utils'

/**
 * Los datos de exportación de una Compra dealer USA: la tarjeta (vía
 * `buildDealerCardContext`, que es lo que pinta `QuoteCard`), los grupos de pago
 * que lee el resto de Compartir y el resumen en texto.
 *
 * Una sola fuente de textos: los rubros y sus descripciones son los del bloque
 * de la hoja COTIZACIÓN del Excel oficial (filas 80-111) y los mismos que lleva
 * la plantilla `seed/dealer.ts`; cambiar uno obliga a cambiar el otro.
 */

const COPY = {
  category: 'COTIZACIÓN VEHÍCULOS DEALER EEUU - BOL',
  totalLabel: 'TOTAL DÓLARES (APROX.)',
  totalNote: 'Todo con papeles, fuera de Aduana Nacional Cochabamba',
  disclaimer:
    'Nota: Esta es una cotización referencial. Los valores deben ajustarse según el tipo de cambio del día que se realicen los pagos.',
  plazoPrimero: '2 días',
  plazoSegundo: '7 días',
  plazoNacionalizacion: '4 meses (aprox.)',
} as const

/** «1 VEHÍCULO CONTENEDOR DE 20 PIES» / «2 VEHÍCULOS CONTENEDOR DE 40 PIES». */
export function dealerContainerTitle(container: number): string {
  return container === 40
    ? '2 VEHÍCULOS CONTENEDOR DE 40 PIES'
    : '1 VEHÍCULO CONTENEDOR DE 20 PIES'
}

function fmtQuoteDate(createdAt: string): string {
  return new Date(createdAt).toLocaleDateString('es-BO', {
    timeZone: 'America/La_Paz',
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

/**
 * Los números de la tarjeta a partir de las columnas de la fila. Es el único
 * lugar que lee `quotes` para esta tarjeta, así que el export, el contexto de la
 * plantilla y el texto de Compartir no pueden divergir.
 */
export function dealerCardParamsFromQuote(
  quote: QuoteWithLinks,
  opts: {
    title: string
    advisorName?: string | null | undefined
    exchangeMode: ExchangeMode
    live?: boolean | undefined
    exchangeLabels?: QuoteExchangeLabels | undefined
  },
): DealerCardParams {
  const vehicleType = storedDealerVehicleType(quote)
  return {
    date: fmtQuoteDate(quote.created_at),
    title: opts.title,
    asesor:
      opts.advisorName ??
      quote.creator?.full_name ??
      quote.creator?.handle ??
      '—',
    container: quote.dealer_container ?? 20,
    dealerPrice: quote.auction,
    fees: quote.computed_fees ?? 0,
    transferPercent: quote.transfer_percent,
    transferUsa: quote.computed_transfer_usa ?? 0,
    crane: quote.crane,
    transport: quote.transport,
    vehicleType,
    hybridExportCost: vehicleTypeRules(vehicleType).hasHybridExport
      ? quote.hybrid_export_cost
      : 0,
    commission: quote.commission,
    documentation: quote.documentation,
    nationalization: storedDealerNationalization(quote),
    blueDollar: quote.blue_dollar,
    officialDollar: quote.official_dollar,
    totalUsdBlue: quote.computed_total_usd_blue ?? 0,
    totalUsdNominal: quote.computed_total_usd ?? 0,
    totalBob: quote.computed_total_bob ?? 0,
    exchangeMode: opts.exchangeMode,
    showBob: quote.show_bob,
    hideCurrency: opts.live ?? false,
    ...(opts.exchangeLabels ? { exchangeLabels: opts.exchangeLabels } : {}),
  }
}

type Line = Pick<QuoteLineItem, 'label' | 'value' | 'description'> & {
  /** Del contenedor, no de la pareja: Transporte y Export híbrido (docs/dealer-pareja.md §3.1). */
  perContainer?: true
}

/** Los rubros de cada bloque, en el orden del Excel; el que vale 0 no aparece
 * (lo mismo que hacen los `hideWhen` de la plantilla). */
function blocks(p: DealerCardParams): {
  primero: Line[]
  segundo: Line[]
  nacionalizacion: Line[]
} {
  const keep = (lines: Line[]) => lines.filter((l) => l.value > 0)
  return {
    primero: [
      {
        label: 'Precio Dealer',
        value: p.dealerPrice,
        description: 'Costo de la compra en dealer USA',
      },
      ...keep([
        {
          label: 'Fees y/o tax',
          value: p.fees,
          description: 'Tarifas del dealer USA, aprox.',
        },
        {
          label: 'Transferencia a USA',
          value: p.transferUsa,
          description: `Comisión giro ${Math.round(p.transferPercent * 100)}%`,
        },
      ]),
    ],
    segundo: keep([
      {
        label: 'Grúa',
        value: p.crane,
        description: 'Traslado al puerto USA',
      },
      {
        label: 'Export. Hybrid o Electric',
        value: vehicleTypeRules(p.vehicleType).hasHybridExport
          ? p.hybridExportCost
          : 0,
        description: 'Trámite en USA',
        perContainer: true,
      },
      {
        label: 'Transporte',
        value: p.transport,
        description: 'USA - Chile / Chile - Bolivia Cbba.',
        perContainer: true,
      },
      {
        label: 'Comisión',
        value: p.commission,
        description: 'Servicio de logística',
      },
      {
        label: 'Documentación de ingreso',
        value: p.documentation,
        description: 'Facturas y documento de ingreso',
      },
    ]),
    nacionalizacion: keep([
      {
        label: 'Nacionalización',
        value: p.nationalization,
        description: 'Póliza y gastos aduaneros',
      },
    ]),
  }
}

/** El contexto de la plantilla `dealer` para una cotización del listado. */
export function buildDealerCardContextFromQuote(
  quote: QuoteWithLinks,
  opts: Parameters<typeof dealerCardParamsFromQuote>[1],
): DealerCardContext {
  return buildDealerCardContext(dealerCardParamsFromQuote(quote, opts))
}

/**
 * `QuoteExportData` de una compra dealer. Los grupos repiten los tres bloques
 * de la tarjeta (paralelo 2 días · paralelo 7 días · oficial 4 meses); el total
 * es el del Excel (en dólar paralelo) y el oficial es la suma nominal.
 */
export function buildDealerExportData(
  quoteId: string,
  p: DealerCardParams,
): QuoteExportData {
  const labels = p.exchangeLabels ?? FALLBACK_QUOTE_EXCHANGE_LABELS
  const b = blocks(p)
  const toItems = (lines: Line[]): QuoteLineItem[] =>
    lines.map(({ label, value, description }) => ({
      label,
      value,
      description,
    }))

  const allGroups: QuoteGroup[] = [
    {
      items: toItems(b.primero),
      tipoCambio: labels.blue,
      rate: p.blueDollar,
      plazo: COPY.plazoPrimero,
      accent: 'parallel',
      defaultValueAccent: 'green',
    },
    {
      items: toItems(b.segundo),
      tipoCambio: labels.blue,
      rate: p.blueDollar,
      plazo: COPY.plazoSegundo,
      accent: 'parallel',
      defaultValueAccent: 'yellow',
      exchangeColor: 'yellow',
      plazoColor: 'yellow',
    },
    {
      items: toItems(b.nacionalizacion),
      tipoCambio: labels.official,
      rate: p.officialDollar,
      plazo: COPY.plazoNacionalizacion,
      accent: 'official',
      defaultValueAccent: 'orange',
    },
  ]
  const groups = allGroups.filter((g) => g.items.length > 0)

  return {
    quoteId,
    date: p.date,
    category: COPY.category,
    title: p.title,
    asesor: formatAdvisorName(p.asesor, 'first-two-initials'),
    groups,
    totalUsd: p.totalUsdBlue,
    totalUsdOfficial: p.totalUsdNominal,
    totalBob: p.totalBob,
    exchangeMode: p.exchangeMode,
    showBob: p.showBob,
    hideCurrency: p.hideCurrency,
    totalNote: COPY.totalNote,
    disclaimer: COPY.disclaimer,
    // Requeridos por el tipo compartido aunque esta tarjeta no tiene garantía.
    garantiaLabel: COPY.totalLabel,
    garantiaValue: Math.round(p.totalUsdBlue),
    showParticipationGuarantee: false,
  }
}

const usd = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`

/**
 * El resumen que Compartir pone en el texto de una compra dealer, que no tiene
 * vehículo del que sacar datos: el contenedor, los rubros por bloque y el total.
 */
export function buildDealerShareSummary(p: DealerCardParams): ShareSummary {
  const b = blocks(p)
  const line = (l: Line) => `${l.label}: ${usd(l.value)}`
  return {
    heading: dealerContainerTitle(p.container),
    lines: [
      ...b.primero.map(line),
      ...b.segundo.map(line),
      ...b.nacionalizacion.map(line),
      `${COPY.totalLabel}: ${usd(p.totalUsdBlue)}`,
    ],
    footer: COPY.totalNote,
  }
}

const isPlainLine = (l: Line) => l.perContainer !== true

/**
 * El resumen de Compartir de la pareja 20/40 pies (docs/dealer-pareja.md §7), hermana de
 * `buildDealerShareSummary`: lo que las dos versiones comparten sale **una vez** (`lines`) y cada
 * contenedor lleva su bloque (encabezado, lo suyo —transporte y export, si lo hay— y su total).
 *
 * «Compartido» es lo que no es del contenedor **y** vale lo mismo en las dos. La base garantiza
 * esa igualdad (`quotes_check_dealer_pair`), pero esta función es pura y no la da por hecha: un
 * rubro común que difiera no se esconde ni se promedia, cae en el bloque de cada contenedor.
 */
export function buildDealerPairShareSummary(
  p20: DealerCardParams,
  p40: DealerCardParams,
): ShareSummary {
  const linesOf = (p: DealerCardParams): Line[] => {
    const b = blocks(p)
    return [...b.primero, ...b.segundo, ...b.nacionalizacion]
  }
  const l20 = linesOf(p20)
  const l40 = linesOf(p40)
  const same = (l: Line) =>
    isPlainLine(l) &&
    l40.some(
      (o) => isPlainLine(o) && o.label === l.label && o.value === l.value,
    )
  const common = l20.filter(same)
  const isCommon = (l: Line) => common.some((c) => c.label === l.label)
  const line = (l: Line) => `${l.label}: ${usd(l.value)}`
  const section = (p: DealerCardParams, lines: Line[]) => ({
    heading: dealerContainerTitle(p.container),
    lines: [
      ...lines.filter((l) => !isCommon(l)).map(line),
      `${COPY.totalLabel}: ${usd(p.totalUsdBlue)}`,
    ],
  })
  return {
    heading: COPY.category,
    lines: common.map(line),
    sections: [section(p20, l20), section(p40, l40)],
    footer: COPY.totalNote,
  }
}

/** El resumen de Compartir a partir de una cotización del listado. `null` si no
 * es una compra dealer: ningún otro origen lo necesita (tienen vehículo). */
export function dealerShareSummaryOf(
  quote: QuoteWithLinks,
): ShareSummary | null {
  if (quote.import_source !== 'dealer') {
    return null
  }
  return buildDealerShareSummary(
    dealerCardParamsFromQuote(quote, {
      title: quote.title ?? '',
      exchangeMode: quote.exchange_mode ?? 'blue',
    }),
  )
}

/**
 * El resumen de Compartir de la pareja a partir de sus dos filas (la de 20 y la de 40), con el
 * mismo título y modo de cambio que `dealerShareSummaryOf`. `null` si alguna no es una compra dealer.
 */
export function dealerPairShareSummaryOf(
  q20: QuoteWithLinks,
  q40: QuoteWithLinks,
): ShareSummary | null {
  if (q20.import_source !== 'dealer' || q40.import_source !== 'dealer') {
    return null
  }
  const paramsOf = (q: QuoteWithLinks) =>
    dealerCardParamsFromQuote(q, {
      title: q.title ?? '',
      exchangeMode: q.exchange_mode ?? 'blue',
    })
  return buildDealerPairShareSummary(paramsOf(q20), paramsOf(q40))
}
