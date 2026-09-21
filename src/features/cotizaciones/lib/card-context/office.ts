import type { ExchangeMode } from '@/features/cotizaciones/types'
import {
  officeDisplayBob,
  officeDisplayRate,
} from '@/features/cotizaciones/office/lib/build-quote-office'
import { formatAdvisorName } from '@/features/cotizaciones/utils'

/** Contexto de presentación de la tarjeta OFICINA (docs/plantillas-cotizacion.md §4.1). */
export interface OfficeCardContext {
  date: string
  title: string
  asesor: string
  agreed_price: number
  discount: number
  rate: number
  total_usd: number
  total_bob: number
  total_bob_official: number
  show_bob: boolean
  has_official_bob: boolean
  hide_currency: boolean
  exchange_mode: ExchangeMode
}

export function buildOfficeCardContext(params: {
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
  showBob?: boolean | undefined
  hideCurrency?: boolean | undefined
}): OfficeCardContext {
  const rate = officeDisplayRate(params.exchangeMode, {
    blue_dollar: params.blueDollar,
    official_dollar: params.officialDollar,
    customs_dollar: params.customsDollar,
  })

  return {
    date: params.date,
    title: params.title,
    asesor: formatAdvisorName(params.asesor, 'first-two-initials'),
    agreed_price: params.agreedPriceUsd,
    discount: params.discountUsd,
    rate,
    total_usd: params.totalUsd,
    total_bob: officeDisplayBob(params.totalUsd, rate),
    total_bob_official: officeDisplayBob(
      params.totalUsd,
      params.officialDollar,
    ),
    show_bob: params.showBob ?? true,
    has_official_bob: params.exchangeMode === 'both',
    hide_currency: params.hideCurrency ?? false,
    exchange_mode: params.exchangeMode ?? 'blue',
  }
}
