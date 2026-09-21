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
import { snapNum } from '../../list/components/quote-item/utils'
import { formatAdvisorName } from '../../utils'
import { chinaNominalTotalUsd } from './build-quote-china'

/**
 * Convierte un `china_snapshot` (jsonb) al formato de `QuoteExportCard`.
 * No recalcula: usa los valores guardados (valor histórico).
 *
 * Estructura espejo de la tarjeta de referencia (3 grupos de pago):
 *   1) Paralelo    · "1er pago" → Compra, Documentos exportación, Transferencia
 *   2) Paralelo    · "2do pago" → Grúa, Transp. marítimo, Desconsolidación,
 *                                 Transp. terrestre, Comisión, Doc. de ingreso
 *   3) Oficial/Flex · póliza    → Nacionalización (muestra el TC oficial)
 */
export function buildChinaExportData(params: {
  quoteId: string
  date: string
  title: string
  asesor: string
  snapshot: Record<string, unknown> | null
  customsDollar: number
  exchangeMode?: ExchangeMode
  exchangeLabels?: QuoteExchangeLabels
  showBob?: boolean
  hideCurrency?: boolean
}): QuoteExportData {
  const labels = params.exchangeLabels ?? FALLBACK_QUOTE_EXCHANGE_LABELS
  const s = params.snapshot

  const tcParalelo = snapNum(s, 'tc_paralelo')
  const tcOficial = snapNum(s, 'tc_oficial')
  const totalUsd = snapNum(s, 'total_usd')
  const totalBob = snapNum(s, 'total_bob')

  // ── Grupo 1 (paralelo · 1er pago) ──────────────────────────────────────
  const firstItems: QuoteLineItem[] = [
    {
      label: 'COMPRA EN CHINA',
      value: snapNum(s, 'purchase_china'),
      description: 'Precio de compra en China',
    },
    {
      label: 'DOCUMENTOS DE EXPORTACIÓN',
      value: snapNum(s, 'export_docs'),
      // Typo tal cual la imagen de referencia que aprobó el cliente
      // ("exportacion", sin tilde) — ver docstring de `importItems`.
      description: 'Documentos de exportacion China',
    },
    {
      label: 'TRANSFERENCIA A CHINA',
      value: snapNum(s, 'transfer'),
      description: 'Comisión + 4% (transferencia a China)',
    },
  ].filter((it) => it.value > 0)

  // ── Grupo 2 (paralelo · 2do pago): desagregado, un ítem por componente ──
  // Textos TAL CUAL los de la imagen de referencia que aprobó el cliente
  // (typos incluidos: "exportacion", "logistica" en otros labels de esta
  // misma tarjeta) — pasan a ser editables desde configuración en un prompt
  // aparte, no acá.
  const importItems: QuoteLineItem[] = [
    {
      label: 'GRUA',
      value: snapNum(s, 'crane'),
      description: 'Traslado al puerto (China)',
    },
    {
      label: 'TRANSPORTE MARITIMO',
      value: snapNum(s, 'transport'),
      description: 'CHINA / CHILE - IQUIQUE',
    },
    {
      label: 'DESCONSOLIDACION',
      value: snapNum(s, 'deconsolidation'),
      description: 'Cargos de manipuleo / Contenedor',
    },
    {
      label: 'TRANSPORTE TERRESTRE',
      value: snapNum(s, 'land_transport'),
      description: 'CHILE - IQUIQUE / BOLIVIA - CBBA',
    },
    {
      label: 'COMISION',
      value: snapNum(s, 'logistics_commission'),
      description: 'Servicio de logistica',
    },
    {
      label: 'DOCUMENTOS DE INGRESO',
      value: snapNum(s, 'entry_docs'),
      description: 'Facturas y documento de ingreso',
    },
  ].filter((it) => it.value > 0)

  // ── Grupo 3 (oficial · póliza) ─────────────────────────────────────────
  const policyUsd = snapNum(s, 'policy_usd')
  const policyItems: QuoteLineItem[] =
    policyUsd > 0
      ? [
          {
            label: 'PÓLIZA',
            value: policyUsd,
            description: 'Costo de la Póliza y gastos aduaneros',
          },
        ]
      : []

  const groups: QuoteGroup[] = [
    ...(firstItems.length > 0
      ? [
          {
            items: firstItems,
            tipoCambio: labels.blue,
            rate: tcParalelo,
            plazo: '1er pago',
            accent: 'parallel' as const,
            defaultValueAccent: 'green' as const,
          },
        ]
      : []),
    ...(importItems.length > 0
      ? [
          {
            items: importItems,
            tipoCambio: labels.blue,
            rate: tcParalelo,
            plazo: '2do pago',
            accent: 'parallel' as const,
            defaultValueAccent: 'green' as const,
          },
        ]
      : []),
    ...(policyItems.length > 0
      ? [
          {
            items: policyItems,
            tipoCambio: `${labels.official}/Flex`,
            rate: tcOficial,
            plazo: '4 meses',
            accent: 'official' as const,
            defaultValueAccent: 'green' as const,
          },
        ]
      : []),
  ]

  return {
    quoteId: params.quoteId,
    date: params.date,
    category: 'COTIZACIÓN ELECTRICOS CHINA',
    title: params.title,
    asesor: formatAdvisorName(params.asesor, 'first-two-initials'),
    groups,
    totalUsd,
    // Derivado del mismo `s`, no guardado (ver `chinaNominalTotalUsd`): el
    // render (`client-quote-result-image.tsx`) sólo lo usa cuando
    // `exchangeMode === 'official'` (`d.totalUsdOfficial ?? d.totalUsd`); se
    // computa siempre igual, sin condicionarlo acá, mismo criterio que
    // `totalUsd`.
    totalUsdOfficial: chinaNominalTotalUsd(s),
    totalUsdCustoms: usdEquivalentAtRate(totalBob, params.customsDollar),
    totalBob,
    exchangeMode: params.exchangeMode,
    showBob: params.showBob,
    hideCurrency: params.hideCurrency,
    totalNote: 'Todo con papeles, fuera de Aduana Nacional CBBA',
    disclaimer:
      'Nota: Está es una cotización referencial. Los valores deben ajustarse según el tipo de cambio del día que se realicen los pagos.',
    garantiaLabel: 'TOTAL EN DÓLARES:',
    garantiaValue: Math.round(totalUsd),
  }
}
