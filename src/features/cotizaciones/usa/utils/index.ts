import {
  defaultInputs,
  type QuoteInputs,
} from '@/features/cotizaciones/usa/lib/build-quote-usa'
import type {
  QuoteRates,
  UsaFormulaParams,
} from '@/features/configuracion/lib/quote-formula'
import {
  engineOfficialDollar,
  type ExchangeMode,
} from '@/features/configuracion/lib/quote-settings'
import { vehicleTypeRules } from '@/features/cotizaciones/lib/vehicle-type'
import type { WizardDefaults, WizardState } from '../types'

/**
 * Los defaults contra los que el `XCell` pinta el anillo «modificado». Salen de
 * la versión de fórmula con la que se está cotizando: la publicada al crear, o
 * la propia de la cotización al editar una vieja (§4.2).
 */
export function makeDefaults(
  p: UsaFormulaParams,
  rates: QuoteRates,
): WizardDefaults {
  const d = defaultInputs(p, rates)
  return {
    fees_percent: d.fees_percent,
    transfer_percent: d.transfer_percent,
    commission: d.commission,
    documentation: d.documentation,
    hybrid_export_cost: d.hybrid_export_cost,
    special_usa_account: d.special_usa_account ?? 1000,
    gasoline_dp_factor: d.gasoline_dp_factor,
    flete: d.flete,
    sure_percent: d.sure_percent,
    gto_pto: d.gto_pto,
    gto_garage: d.gto_garage,
    utility: d.utility,
    ga_percent: d.ga_percent,
    iva_percent: d.iva_percent,
    ice_percent: d.ice_percent,
    policy_garage_invoice: d.policy_garage_invoice,
    policy_agencia: d.policy_agencia,
    policy_gas_and_sao: d.policy_gas_and_sao,
    policy_sales_invoice: d.policy_sales_invoice,
    policy_storage: d.policy_storage,
    official_dollar: d.official_dollar,
    blue_dollar: d.blue_dollar,
    participation_guarantee_percent: d.participation_guarantee_percent,
  }
}

export function initState(p: UsaFormulaParams, rates: QuoteRates): WizardState {
  const d = defaultInputs(p, rates)
  return {
    title: '',
    lotOrUrl: '',
    linkedVehicle: null,
    auction: 0,
    fees_percent: d.fees_percent,
    transfer_percent: d.transfer_percent,
    vehicleType: 'auto',
    crane: 0,
    transport: 0,
    commission: d.commission,
    documentation: d.documentation,
    hybrid_export_cost: d.hybrid_export_cost,
    special_usa_account_enabled: false,
    special_usa_account: d.special_usa_account ?? 1000,
    fob_or_msrp: 0,
    gasoline_dp_factor: d.gasoline_dp_factor,
    flete: d.flete,
    sure_percent: d.sure_percent,
    gto_pto: d.gto_pto,
    gto_garage: d.gto_garage,
    utility: d.utility,
    ga_percent: d.ga_percent,
    iva_percent: d.iva_percent,
    ice_percent: d.ice_percent,
    policy_garage_invoice: d.policy_garage_invoice,
    policy_agencia: d.policy_agencia,
    policy_gas_and_sao: d.policy_gas_and_sao,
    policy_sales_invoice: d.policy_sales_invoice,
    policy_storage: d.policy_storage,
    official_dollar: d.official_dollar,
    blue_dollar: d.blue_dollar,
    participation_guarantee_percent: d.participation_guarantee_percent,
    showParticipationGuarantee: true,
    leadId: '',
    kind: 'preliminary',
    officeVehicleId: null,
    invoice_number: '',
    invoice_url: '',
    invoice_amount_usd: null,
    invoice_date: '',
  }
}

/**
 * La entrada del motor a partir del wizard. `exchangeMode` es obligatorio: en
 * `unified` el motor ve el oficial = paralelo (`engineOfficialDollar`), y esta
 * función alimenta tanto lo que se ve como lo que se guarda.
 */
export function toQuoteInputs(
  s: WizardState,
  exchangeMode: ExchangeMode,
): QuoteInputs {
  const rules = vehicleTypeRules(s.vehicleType)
  const hasDoc = rules.hasDocumentation
  const hasHybrid = rules.hasHybridExport
  const hasPolicy = rules.hasPolicy
  const isUsaChile = rules.isUsaChile
  return {
    auction: s.auction,
    crane: s.crane,
    transport: s.transport,
    fob_or_msrp: isUsaChile ? 0 : s.fob_or_msrp,
    hybrid_export_cost: hasHybrid ? s.hybrid_export_cost : 0,
    commission: s.commission,
    documentation: hasDoc ? s.documentation : 0,
    special_usa_account_enabled: s.special_usa_account_enabled,
    special_usa_account: s.special_usa_account,
    blue_dollar: s.blue_dollar,
    official_dollar: engineOfficialDollar(exchangeMode, s),
    fees_percent: s.fees_percent,
    transfer_percent: s.transfer_percent,
    gasoline_dp_factor: isUsaChile ? 0 : s.gasoline_dp_factor,
    sure_percent: s.sure_percent,
    flete: s.flete,
    gto_pto: s.gto_pto,
    gto_garage: s.gto_garage,
    utility: s.utility,
    ga_percent: isUsaChile ? 0 : s.ga_percent,
    iva_percent: isUsaChile ? 0 : s.iva_percent,
    ice_percent: isUsaChile ? 0 : s.ice_percent,
    policy_garage_invoice: hasPolicy ? s.policy_garage_invoice : 0,
    policy_agencia: hasPolicy ? s.policy_agencia : 0,
    policy_gas_and_sao: hasPolicy ? s.policy_gas_and_sao : 0,
    policy_sales_invoice: hasPolicy ? s.policy_sales_invoice : 0,
    policy_storage: hasPolicy ? s.policy_storage : 0,
    participation_guarantee_percent: s.participation_guarantee_percent,
  }
}

export function extractLot(input: string): string {
  const path = input.match(/\/lot\/(\d{6,})/)
  if (path) {
    return path[1]!
  }
  const query = input.match(/[?&]lot(?:Number)?=(\d{6,})/i)
  if (query) {
    return query[1]!
  }
  const iaai = input.match(/\/VehicleDetail\/(\d+)/i)
  if (iaai) {
    return iaai[1]!
  }
  return input.trim()
}
