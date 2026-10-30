import type {
  ExchangeMode,
  QuoteWithLinks,
} from '@/features/cotizaciones/types'
import {
  isDealerContainer,
  storedDealerHybridRemoved,
  storedDealerPolicyManual,
  type DealerInputs,
} from '@/features/cotizaciones/dealer/lib/build-quote-dealer'
import type { DealerPrefill } from '@/features/cotizaciones/dealer/types'

/**
 * «Cotizar de nuevo» y Editar de una Compra directa USA, de punta a punta por
 * `URLSearchParams`: `buildDealerPrefillParams` (cotización → URL),
 * `dealerPrefillFromParams` (URL → estado del cotizador) y
 * `buildDealerEditPrefill` (los dos juntos, para la pantalla de editar).
 *
 * Viajan los MONTOS tal cual se guardaron —incluidas las constantes de la póliza
 * que congeló el snapshot—, no los de hoy: sin ellos recotizar daría otro total
 * sin avisar, que es justo lo que el snapshot existe para impedir. El export
 * híbrido quitado y la póliza manual viajan como marca; el `kind` no existe (es
 * siempre preventa) y tampoco `invoice_*`.
 */

/** Los campos numéricos del motor que viajan con el mismo nombre en la URL. */
const NUMERIC_FIELDS = [
  'dealer_price',
  'table_value',
  'fees_percent',
  'transfer_percent',
  'crane',
  'transport',
  'commission',
  'documentation',
  'blue_dollar',
  'official_dollar',
  'gasoline_dp_factor',
  'sure_percent',
  'flete',
  'gto_pto',
  'gto_garage',
  'utility',
  'ga_percent',
  'iva_percent',
  'ice_percent',
  'policy_garage_invoice',
  'policy_agencia',
  'policy_gas_and_sao',
  'policy_sales_invoice',
  'policy_storage',
] as const satisfies readonly (keyof DealerInputs)[]

type NumericField = (typeof NUMERIC_FIELDS)[number]

/** De las constantes de la póliza, las que el snapshot guarda con el mismo
 * nombre que el campo del motor. */
const SNAPSHOT_FIELDS: readonly NumericField[] = [
  'gasoline_dp_factor',
  'sure_percent',
  'flete',
  'gto_pto',
  'gto_garage',
  'utility',
  'ga_percent',
  'iva_percent',
  'ice_percent',
  'policy_garage_invoice',
  'policy_agencia',
  'policy_gas_and_sao',
  'policy_sales_invoice',
  'policy_storage',
]

function finiteNumber(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined
}

export function buildDealerPrefillParams(
  quote: QuoteWithLinks,
  resolvedExchangeMode: ExchangeMode,
): URLSearchParams {
  const snap = (quote.constants_snapshot ?? {}) as Record<string, unknown>
  const params = new URLSearchParams({
    source: 'dealer',
    exchange_mode: resolvedExchangeMode,
    show_bob: String(quote.show_bob),
    container: String(quote.dealer_container ?? 20),
  })

  const fromColumns: Record<
    Extract<
      NumericField,
      | 'dealer_price'
      | 'table_value'
      | 'fees_percent'
      | 'transfer_percent'
      | 'crane'
      | 'transport'
      | 'commission'
      | 'documentation'
      | 'blue_dollar'
      | 'official_dollar'
    >,
    number
  > = {
    dealer_price: quote.auction,
    table_value: quote.fob_or_msrp,
    fees_percent: quote.fees_percent,
    transfer_percent: quote.transfer_percent,
    crane: quote.crane,
    transport: quote.transport,
    commission: quote.commission,
    documentation: quote.documentation,
    blue_dollar: quote.blue_dollar,
    official_dollar: quote.official_dollar,
  }
  for (const [k, v] of Object.entries(fromColumns)) {
    params.set(k, String(v))
  }
  for (const k of SNAPSHOT_FIELDS) {
    const v = finiteNumber(snap[k])
    if (v !== undefined) {
      params.set(k, String(v))
    }
  }

  if (storedDealerHybridRemoved(quote)) {
    params.set('hybrid_export_removed', 'true')
  } else {
    params.set('hybrid_export_cost', String(quote.hybrid_export_cost))
  }

  // La póliza manual no es una constante: sólo viaja si el snapshot la marca.
  const manual = finiteNumber(snap['nationalization_usd'])
  if (storedDealerPolicyManual(quote) && manual !== undefined) {
    params.set('policy_manual_usd', String(manual))
  }

  if (quote.title) {
    params.set('title', quote.title)
  }
  if (quote.lead) {
    params.set('lead_id', quote.lead.id)
    params.set('lead_name', quote.lead.full_name)
  }
  return params
}

/** URL → prefill del cotizador. Lo que no viene o no es un número queda fuera,
 * y el cotizador usa el default de la fórmula publicada. */
export function dealerPrefillFromParams(
  get: (key: string) => string | undefined,
): DealerPrefill {
  const num = (k: string): number | undefined => {
    const raw = get(k)
    if (raw == null || raw.trim() === '') {
      return undefined
    }
    return finiteNumber(Number(raw))
  }

  const inputs: Partial<DealerInputs> = {}
  for (const k of NUMERIC_FIELDS) {
    const v = num(k)
    if (v !== undefined) {
      inputs[k] = v
    }
  }
  const container = num('container')
  if (isDealerContainer(container)) {
    inputs.container = container
  }
  if (get('hybrid_export_removed') === 'true') {
    inputs.hybrid_export_cost = null
  } else {
    const v = num('hybrid_export_cost')
    if (v !== undefined) {
      inputs.hybrid_export_cost = v
    }
  }
  const manual = num('policy_manual_usd')
  if (manual !== undefined) {
    inputs.policy_manual_usd = manual
  }

  const leadId = get('lead_id')
  const leadName = get('lead_name')
  return {
    ...(get('title') ? { title: get('title') as string } : {}),
    lead: leadId && leadName ? { id: leadId, name: leadName } : null,
    ...(Object.keys(inputs).length ? { inputs } : {}),
  }
}

/** El prefill de la pantalla de editar: «Cotizar de nuevo» sobre la misma fila. */
export function buildDealerEditPrefill(
  quote: QuoteWithLinks,
  exchangeMode: ExchangeMode,
): DealerPrefill {
  const params = buildDealerPrefillParams(quote, exchangeMode)
  return dealerPrefillFromParams((k) => params.get(k) ?? undefined)
}
