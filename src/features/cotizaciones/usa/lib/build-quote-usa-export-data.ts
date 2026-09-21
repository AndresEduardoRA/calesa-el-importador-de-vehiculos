import type {
  QuoteExportData,
  QuoteGroup,
  QuoteLineItem,
} from '@/features/share/quote-export'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import {
  FALLBACK_QUOTE_EXCHANGE_LABELS,
  usdEquivalentAtRate,
  type QuoteExchangeLabels,
} from '@/features/configuracion/lib/quote-settings'
import { formatAdvisorName } from '../../utils'

export const QUOTE_CATEGORIES: Record<string, string> = {
  auto: 'COTIZACIÓN VEHÍCULOS A GASOLINA EEUU - BOLVIA',
  moto: 'COTIZACIÓN MOTO EEUU - BOLIVIA',
  hybrid: 'COTIZACIÓN HÍBRIDOS Y ELÉCTRICOS EEUU - BOL',
  usa_chile: 'COTIZACIÓN VEHÍCULOS EEUU - CHILE',
}

export interface QuoteBuildParams {
  quoteId: string
  date: string
  vehicleType: string | undefined
  kind: string
  title: string
  asesor: string
  // inputs
  auction: number
  transfer_percent: number
  crane: number
  hybrid_export_cost: number
  transport: number
  commission: number
  documentation: number
  special_usa_account_enabled?: boolean | null
  special_usa_account?: number
  blue_dollar: number
  official_dollar: number
  customs_dollar: number
  // computed
  computed_fees: number
  computed_transfer_usa: number
  computed_policy: number
  computed_tax_ga: number
  computed_tax_ice: number
  computed_tax_iva: number
  computed_total_usd_blue: number
  computed_total_bob: number
  computed_total_usd?: number
  computed_total_unified?: number
  exchangeMode?: ExchangeMode
  /** Copy actual, resuelto al renderizar — nunca snapshot de la cotización. */
  exchangeLabels?: QuoteExchangeLabels
  showBob?: boolean
  /** Valor pre-calculado de la garantía en USD. Si no se provee, usa auction * 0.15. */
  garantiaValue?: number
  /** Si es false, oculta la garantía en el export. Default true. */
  showParticipationGuarantee?: boolean
  /** Modo Live: oculta los símbolos de moneda ($/Bs) en el export. */
  hideCurrency?: boolean
}

export function buildQuoteExportData(p: QuoteBuildParams): QuoteExportData {
  const labels = p.exchangeLabels ?? FALLBACK_QUOTE_EXCHANGE_LABELS
  const showPolicy = p.vehicleType !== 'usa_chile'
  const showDoc = p.vehicleType === 'auto' || p.vehicleType === 'hybrid'
  const showHybrid = p.vehicleType === 'hybrid'
  const isFinal = p.kind === 'final'

  const g1: QuoteLineItem[] = [
    {
      label: isFinal ? 'Precio' : 'Remate (costo aprox.)',
      value: p.auction,
      description: isFinal
        ? 'Costo adquirido en subasta Copart/IAAI'
        : 'Probabilidad de compra en subasta',
    },
    ...(p.special_usa_account_enabled === true &&
    (p.special_usa_account ?? 0) > 0
      ? [
          {
            label: 'Cuenta especial USA',
            value: p.special_usa_account!,
            description: 'Cargo adicional USA',
          },
        ]
      : []),
    ...(p.computed_fees > 0
      ? [
          {
            label: 'Fees / Tarifa USA',
            value: p.computed_fees,
            description: 'Comisión de subasta USA (aprox.)',
          },
        ]
      : []),
    ...(p.computed_transfer_usa > 0
      ? [
          {
            label: 'Transferencia a USA',
            value: p.computed_transfer_usa,
            description: `Comisión giro ${(p.transfer_percent * 100).toFixed(0)} %`,
          },
        ]
      : []),
  ]

  const g2: QuoteLineItem[] = [
    ...(p.crane > 0
      ? [
          {
            label: 'Grúa',
            value: p.crane,
            description: 'Traslado al puerto (USA)',
          },
        ]
      : []),
    ...(showHybrid && p.hybrid_export_cost > 0
      ? [
          {
            label: 'Costo Export. Hybrid',
            value: p.hybrid_export_cost,
            description: 'Trámite en USA',
          },
        ]
      : []),
    ...(p.transport > 0
      ? [
          {
            label: 'Transporte',
            value: p.transport,
            description:
              p.vehicleType === 'usa_chile'
                ? 'USA - Chile'
                : 'USA - Chile / Chile - Bolivia (Cbba.)',
          },
        ]
      : []),
    ...(p.commission > 0
      ? [
          {
            label: 'Comisión',
            value: p.commission,
            description: 'Servicio de logística',
          },
        ]
      : []),
    ...(showDoc && p.documentation > 0
      ? [
          {
            label: 'Documentación de ingreso',
            value: p.documentation,
            description: 'Facturas y documentos de ingreso',
          },
        ]
      : []),
  ]

  const g3: QuoteLineItem[] = [
    ...(showPolicy && p.computed_policy > 0
      ? [
          {
            label: 'Nacionalización',
            value:
              p.computed_policy +
              p.computed_tax_ga +
              p.computed_tax_ice +
              p.computed_tax_iva,
            description: 'Póliza y gastos aduaneros',
            valueAccent: 'orange' as const,
          },
        ]
      : []),
  ]

  const groups: QuoteGroup[] = [
    ...(g1.length > 0
      ? [
          {
            items: g1,
            tipoCambio: labels.blue,
            rate: p.blue_dollar,
            plazo: '2 días',
            accent: 'parallel' as const,
            defaultValueAccent: 'green' as const,
            exchangeColor: 'green' as const,
            plazoColor: 'green' as const,
          },
        ]
      : []),
    ...(g2.length > 0
      ? [
          {
            items: g2,
            tipoCambio: labels.blue,
            rate: p.blue_dollar,
            plazo: '7 días',
            accent: 'parallel' as const,
            defaultValueAccent: 'yellow' as const,
            exchangeColor: 'yellow' as const,
            plazoColor: 'yellow' as const,
            descAccent: 'light' as const,
          },
        ]
      : []),
    ...(g3.length > 0
      ? [
          {
            items: g3,
            tipoCambio: labels.official,
            rate: p.official_dollar,
            plazo: '4 meses',
            accent: 'official' as const,
            defaultValueAccent: 'green' as const,
          },
        ]
      : []),
  ]

  return {
    quoteId: p.quoteId,
    date: p.date,
    category: p.vehicleType
      ? (QUOTE_CATEGORIES[p.vehicleType] ?? 'COTIZACIÓN')
      : 'COTIZACIÓN',
    title: p.title,
    asesor: formatAdvisorName(p.asesor, 'first-two-initials'),
    groups,
    totalUsd: p.computed_total_usd_blue,
    totalUsdOfficial: p.computed_total_usd,
    totalUnified: p.computed_total_unified,
    totalUsdCustoms: usdEquivalentAtRate(
      p.computed_total_bob,
      p.customs_dollar,
    ),
    totalBob: p.computed_total_bob,
    exchangeMode: p.exchangeMode,
    showBob: p.showBob,
    totalNote:
      p.vehicleType === 'usa_chile'
        ? 'No incluye reparación'
        : 'Todo con papeles, fuera de Aduana Nacional Cochabamba (No incluye reparación)',
    disclaimer:
      'Nota: Está es una cotización referencial. Los valores deben ajustarse según el resultado final de la subasta y el tipo de cambio del día.',
    garantiaLabel: 'GARANTÍA PARA LA PARTICIPACIÓN:',
    garantiaValue: p.garantiaValue ?? Math.round(p.auction * 0.15),
    showParticipationGuarantee: p.showParticipationGuarantee,
    hideCurrency: p.hideCurrency,
  }
}
