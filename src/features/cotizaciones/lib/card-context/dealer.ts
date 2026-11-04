import {
  FALLBACK_QUOTE_EXCHANGE_LABELS,
  rateForMode,
  type QuoteExchangeLabels,
} from '@/features/configuracion/lib/quote-settings'
import { vehicleTypeRules } from '@/features/cotizaciones/lib/vehicle-type'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import type { VehicleType } from '@/features/cotizaciones/usa/types'
import { formatAdvisorName } from '@/features/cotizaciones/utils'

/**
 * Contexto de presentación de la tarjeta COMPRA DEALER USA
 * (docs/plantillas-cotizacion.md §4.1). El título del contenedor («1 VEHÍCULO
 * CONTENEDOR DE 20 PIES») no se arma acá: es un `lookup` de la plantilla sobre
 * `container`, así que el contexto sólo expone el número.
 */
export interface DealerCardContext {
  date: string
  title: string
  asesor: string
  /** 20 | 40 (pies). */
  container: number
  dealer_price: number
  fees: number
  transfer_percent: number
  transfer_usa: number
  crane: number
  /** `false` si el vehículo no es híbrido ni eléctrico (`vehicle_type !== 'hybrid'`). */
  show_hybrid_export: boolean
  hybrid_export_cost: number
  transport: number
  commission: number
  documentation: number
  /** Póliza + impuestos, o la póliza manual. Se paga al dólar oficial. */
  nationalization: number
  blue_dollar: number
  official_dollar: number
  total_usd_display: number
  total_bob: number
  show_bob: boolean
  hide_currency: boolean
  exchange_mode: ExchangeMode
}

/** Los números de la cotización que la tarjeta necesita (columnas de `quotes`). */
export interface DealerCardParams {
  date: string
  title: string
  asesor: string
  container: number
  dealerPrice: number
  fees: number
  transferPercent: number
  transferUsa: number
  crane: number
  transport: number
  /** El tipo de vehículo: sólo Híbrido / Eléctrico muestra el export. */
  vehicleType: VehicleType
  hybridExportCost: number
  commission: number
  documentation: number
  nationalization: number
  blueDollar: number
  officialDollar: number
  /** Total en dólar paralelo (`computed_total_usd_blue`). */
  totalUsdBlue: number
  /** Suma nominal (`computed_total_usd`), la lectura «oficial». */
  totalUsdNominal: number
  totalBob: number
  exchangeMode?: ExchangeMode | undefined
  exchangeLabels?: QuoteExchangeLabels | undefined
  showBob?: boolean | undefined
  hideCurrency?: boolean | undefined
}

export function buildDealerCardContext(p: DealerCardParams): DealerCardContext {
  const mode = p.exchangeMode ?? 'blue'
  return {
    date: p.date,
    title: p.title,
    asesor: formatAdvisorName(p.asesor, 'first-two-initials'),
    container: p.container,
    dealer_price: p.dealerPrice,
    fees: p.fees,
    transfer_percent: p.transferPercent,
    transfer_usa: p.transferUsa,
    crane: p.crane,
    show_hybrid_export: vehicleTypeRules(p.vehicleType).hasHybridExport,
    hybrid_export_cost: p.hybridExportCost,
    transport: p.transport,
    commission: p.commission,
    documentation: p.documentation,
    nationalization: p.nationalization,
    blue_dollar: p.blueDollar,
    official_dollar: p.officialDollar,
    total_usd_display: rateForMode(
      mode,
      { official: p.totalUsdNominal, parallel: p.totalUsdBlue },
      p.exchangeLabels ?? FALLBACK_QUOTE_EXCHANGE_LABELS,
    ).rate,
    total_bob: p.totalBob,
    show_bob: p.showBob ?? true,
    hide_currency: p.hideCurrency ?? false,
    exchange_mode: mode,
  }
}
