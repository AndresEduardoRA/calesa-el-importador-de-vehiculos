import {
  buildChinaPrefillParams,
  buildOfficePrefillParams,
  buildUsaPrefillParams,
} from '@/features/cotizaciones/list/lib/prefill-params'
import { buildDealerEditPrefill } from '@/features/cotizaciones/dealer/lib/dealer-prefill'
import { buildWizardPrefillFromParams } from '@/features/cotizaciones/usa/utils/prefill'
import {
  CHINA_CONSTANT_KEYS,
  type ChinaConstantField,
} from '@/features/cotizaciones/china/lib/build-quote-china'
import type { ChinaPrefill } from '@/features/cotizaciones/china/types'
import type { OfficePrefill } from '@/features/cotizaciones/office/types'
import type { ExchangeMode, QuoteDetail } from '@/features/cotizaciones/types'
import type { WizardPrefill } from '@/features/cotizaciones/usa/types'
import type { QuoteKind } from '@/types/database'

/** `quotes.kind` es `text` con CHECK, así que el tipo generado lo da como `string`. */
function asQuoteKind(v: string): QuoteKind {
  return v === 'final' ? 'final' : 'preliminary'
}

/**
 * Convierte una cotización guardada en el prefill del wizard, **para editarla**.
 *
 * Reutiliza el camino de «Cotizar de nuevo» (`build*PrefillParams` →
 * `buildWizardPrefillFromParams`) para todo lo que es cálculo, y encima le suma
 * lo que ese camino descarta a propósito: `kind` y los `invoice_*`.
 *
 * Esa diferencia es el punto: recotizar CREA una cotización nueva, así que
 * arrastrar el estado `final` y el número de factura duplicaría un documento
 * fiscal. Editar trabaja sobre la MISMA fila, donde esos campos son suyos y
 * tienen que llegar tal cual están guardados.
 */
export function buildUsaEditPrefill(
  quote: QuoteDetail,
  exchangeMode: ExchangeMode,
): WizardPrefill {
  const params = Object.fromEntries(
    buildUsaPrefillParams(quote, exchangeMode).entries(),
  )
  // `buildWizardPrefillFromParams` devuelve `undefined` cuando no reconoce nada
  // que prellenar (su heurística mira auction/lead/vehículo). Editando siempre
  // hay algo, pero una preventa sin vehículo, sin cliente y con subasta en 0 cae
  // en ese hueco: se completa con un prefill vacío en vez de perder el estado.
  const base = buildWizardPrefillFromParams(params) ?? { state: {}, lead: null }

  return {
    ...base,
    state: {
      ...base.state,
      kind: asQuoteKind(quote.kind),
      officeVehicleId: quote.office_vehicle_id,
      ...(quote.invoice_number != null
        ? { invoice_number: quote.invoice_number }
        : {}),
      ...(quote.invoice_url != null ? { invoice_url: quote.invoice_url } : {}),
      ...(quote.invoice_amount_usd != null
        ? { invoice_amount_usd: quote.invoice_amount_usd }
        : {}),
      ...(quote.invoice_date != null
        ? { invoice_date: quote.invoice_date }
        : {}),
    },
  }
}

/** Ídem para China: suma `kind` e `invoice_*` sobre «Cotizar de nuevo». */
export function buildChinaEditPrefill(
  quote: QuoteDetail,
  exchangeMode: ExchangeMode,
): ChinaPrefill {
  const p = buildChinaPrefillParams(quote, exchangeMode)
  const num = (k: string) => {
    const v = p.get(k)
    if (v == null) {
      return undefined
    }
    const n = Number(v)
    return isNaN(n) ? undefined : n
  }

  // Las constantes se leen por el nombre del campo del motor, que es como
  // `buildChinaPrefillParams` las emite (ver `CHINA_CONSTANT_KEYS`).
  const constants: Partial<Record<ChinaConstantField, number>> = {}
  for (const field of Object.keys(
    CHINA_CONSTANT_KEYS,
  ) as ChinaConstantField[]) {
    const v = num(field)
    if (v !== undefined) {
      constants[field] = v
    }
  }

  const purchase = num('purchase_china')
  const msrp = num('msrp')
  const transport = num('transport')
  const blue = num('blue_dollar')
  const official = num('official_dollar')
  const manualPolicy = num('policy_manual_usd')

  return {
    catalog_vehicle_id: quote.catalog_vehicle_id,
    office_vehicle_id: quote.office_vehicle_id,
    kind: asQuoteKind(quote.kind),
    invoice: {
      invoice_number: quote.invoice_number ?? '',
      invoice_url: quote.invoice_url ?? '',
      invoice_amount_usd: quote.invoice_amount_usd,
      invoice_date: quote.invoice_date ?? '',
    },
    ...(Object.keys(constants).length ? { constants } : {}),
    ...(quote.title ? { title: quote.title } : {}),
    ...(purchase !== undefined ? { purchase_china: purchase } : {}),
    ...(msrp !== undefined ? { msrp } : {}),
    ...(transport !== undefined ? { transport } : {}),
    ...(blue !== undefined ? { blue_dollar: blue } : {}),
    ...(official !== undefined ? { official_dollar: official } : {}),
    ...(manualPolicy !== undefined ? { policy_manual_usd: manualPolicy } : {}),
    lead: quote.lead ? { id: quote.lead.id, name: quote.lead.full_name } : null,
  }
}

/** Ídem para Oficina: suma `kind` e `invoice_*` sobre «Cotizar de nuevo». */
export function buildOfficeEditPrefill(
  quote: QuoteDetail,
  exchangeMode: ExchangeMode,
): OfficePrefill {
  const p = buildOfficePrefillParams(quote, exchangeMode)
  const num = (k: string) => {
    const v = p.get(k)
    if (v == null) {
      return undefined
    }
    const n = Number(v)
    return isNaN(n) ? undefined : n
  }

  const agreed = num('agreed_price_usd')
  const discount = num('discount_usd')
  const blue = num('blue_dollar')
  const official = num('official_dollar')

  return {
    office_vehicle_id: quote.office_vehicle_id,
    kind: asQuoteKind(quote.kind),
    invoice: {
      invoice_number: quote.invoice_number ?? '',
      invoice_url: quote.invoice_url ?? '',
      invoice_amount_usd: quote.invoice_amount_usd,
      invoice_date: quote.invoice_date ?? '',
    },
    ...(quote.title ? { title: quote.title } : {}),
    ...(agreed !== undefined ? { agreed_price_usd: agreed } : {}),
    ...(discount !== undefined ? { discount_usd: discount } : {}),
    ...(blue !== undefined ? { blue_dollar: blue } : {}),
    ...(official !== undefined ? { official_dollar: official } : {}),
    lead: quote.lead ? { id: quote.lead.id, name: quote.lead.full_name } : null,
  }
}

export { buildDealerEditPrefill }
