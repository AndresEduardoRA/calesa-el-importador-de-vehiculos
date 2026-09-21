import type { VehicleType, WizardPrefill, WizardState } from '../types'

const VALID_VEHICLE_TYPES: VehicleType[] = [
  'auto',
  'moto',
  'hybrid',
  'usa_chile',
]

function num(v: string | undefined): number | undefined {
  if (!v) {
    return undefined
  }
  const n = Number(v)
  return isNaN(n) ? undefined : n
}

/**
 * Convierte los parámetros de "Cotizar de nuevo" (URL o accordion) en un
 * `WizardPrefill`. Compartido por la página `/cotizaciones/nuevo` (server) y el
 * autorrelleno in-place del aviso de cotización previa (client).
 */
export function buildWizardPrefillFromParams(
  sp: Record<string, string | undefined>,
): WizardPrefill | undefined {
  const hasPrefill = !!(
    sp.auction ||
    sp.lead_id ||
    sp.vehicle_id ||
    sp.vehicle_name
  )
  if (!hasPrefill) {
    return undefined
  }

  // `num()` returns `undefined` for absent/invalid params. These must NOT end up
  // as `undefined` values in `state`, because merging (`{ ...defaults, ...state }`)
  // would overwrite valid defaults with `undefined` → NaN in the computed totals
  // → the quote insert fails and the wizard never redirects. Strip them below.
  const rawState = {
    auction: num(sp.auction) ?? 0,
    fob_or_msrp: num(sp.fob_or_msrp) ?? 0,
    crane: num(sp.crane) ?? 0,
    transport: num(sp.transport) ?? 0,
    commission: num(sp.commission),
    documentation: num(sp.documentation),
    hybrid_export_cost: num(sp.hybrid_export_cost) ?? 0,
    special_usa_account_enabled: sp.special_usa_account_enabled === 'true',
    ...(sp.special_usa_account
      ? { special_usa_account: Number(sp.special_usa_account) }
      : {}),
    blue_dollar: num(sp.blue_dollar),
    official_dollar: num(sp.official_dollar),
    customs_dollar: num(sp.customs_dollar),
    fees_percent: num(sp.fees_percent),
    transfer_percent: num(sp.transfer_percent),
    ...(sp.vehicle_type &&
    VALID_VEHICLE_TYPES.includes(sp.vehicle_type as VehicleType)
      ? { vehicleType: sp.vehicle_type as VehicleType }
      : {}),
    gasoline_dp_factor: num(sp.gasoline_dp_factor),
    flete: num(sp.flete),
    sure_percent: num(sp.sure_percent),
    gto_pto: num(sp.gto_pto),
    gto_garage: num(sp.gto_garage),
    utility: num(sp.utility),
    ga_percent: num(sp.ga_percent),
    iva_percent: num(sp.iva_percent),
    ice_percent: num(sp.ice_percent),
    policy_garage_invoice: num(sp.policy_garage_invoice),
    policy_agencia: num(sp.policy_agencia),
    policy_gas_and_sao: num(sp.policy_gas_and_sao),
    policy_sales_invoice: num(sp.policy_sales_invoice),
    policy_storage: num(sp.policy_storage),
    participation_guarantee_percent: num(sp.participation_guarantee_percent),
    ...(sp.show_participation_guarantee != null
      ? {
          showParticipationGuarantee:
            sp.show_participation_guarantee === 'true',
        }
      : {}),
    ...(sp.vehicle_id && sp.vehicle_name && sp.vehicle_lot
      ? {
          linkedVehicle: {
            id: sp.vehicle_id,
            name: sp.vehicle_name,
            lot: sp.vehicle_lot,
            image_url: sp.vehicle_image ?? null,
          },
          lotOrUrl: sp.vehicle_lot,
        }
      : {}),
    ...(sp.title
      ? { title: sp.title }
      : sp.vehicle_name
        ? { title: sp.vehicle_name }
        : {}),
    ...(sp.lead_id ? { leadId: sp.lead_id } : {}),
  }

  const state = Object.fromEntries(
    Object.entries(rawState).filter(([, v]) => v !== undefined),
  ) as Partial<WizardState>

  return {
    state,
    lead:
      sp.lead_id && sp.lead_name
        ? { id: sp.lead_id, name: sp.lead_name }
        : null,
  }
}
