import type {
  QuoteExportData,
  QuoteGroup,
  QuoteLineItem,
} from '@/features/share/quote-export'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import { snapNum } from '../../list/components/quote-item/utils'
import { formatAdvisorName } from '../../utils'
import { chinaNominalTotalUsd } from './build-quote-china'

/**
 * Convierte un `china_snapshot` (jsonb) al formato de `QuoteExportCard`.
 * No recalcula: usa los valores guardados (valor histórico).
 *
 * Estructura espejo de la tarjeta de referencia (3 grupos de pago):
 *   1) Paralelo · "1er pago"  → Compra, Documentos exportación, Transferencia
 *   2) Paralelo · "2do pago"  → Costos de importación (grúa + transp. + com. + ingreso)
 *   3) Oficial  · póliza      → Nacionalización (muestra el TC oficial)
 */
export function buildChinaExportData(params: {
  quoteId: string
  date: string
  title: string
  asesor: string
  snapshot: Record<string, unknown> | null
  exchangeMode?: ExchangeMode
  showBob?: boolean
  hideCurrency?: boolean
}): QuoteExportData {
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
      description: 'Documentos de exportación China',
    },
    {
      label: 'TRANSFERENCIA A CHINA',
      value: snapNum(s, 'transfer'),
      description: 'Comisión + 4% (transferencia a China)',
    },
  ].filter((it) => it.value > 0)

  // ── Grupo 2 (paralelo · 2do pago): costos de importación agrupados ──────
  const importTotal =
    snapNum(s, 'crane') +
    snapNum(s, 'transport') +
    snapNum(s, 'logistics_commission') +
    snapNum(s, 'entry_docs')

  const importItems: QuoteLineItem[] =
    importTotal > 0
      ? [
          {
            label: 'COSTOS DE IMPORTACIÓN',
            value: importTotal,
            description:
              'costo de importación China, Grúa, Transp. comisión y DOC de ingreso',
          },
        ]
      : []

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
            tipoCambio: 'Paralelo',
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
            tipoCambio: 'Paralelo',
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
            tipoCambio: 'Oficial',
            rate: tcOficial,
            plazo: '3½ a 4 meses',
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
