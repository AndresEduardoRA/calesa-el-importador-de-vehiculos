'use server'

import { createClient } from '@/lib/supabase/server'
import { requireRole } from '@/features/auth/lib/auth'
import type { TablesUpdate } from '@/types/database'
import { num } from './form-helpers'

const NUMERIC_KEYS = [
  'quote_commission',
  'quote_documentation',
  'quote_hybrid_export_cost',
  'quote_special_usa_account',
  'quote_official_dollar',
  'quote_blue_dollar',
  'quote_unified_dollar',
  'quote_fees_percent',
  'quote_transfer_percent',
  'quote_gasoline_dp_factor',
  'quote_sure_percent',
  'quote_flete',
  'quote_gto_pto',
  'quote_gto_garage',
  'quote_utility',
  'quote_ga_percent',
  'quote_iva_percent',
  'quote_ice_percent',
  'quote_policy_garage_invoice',
  'quote_policy_agencia',
  'quote_policy_gas_and_sao',
  'quote_policy_sales_invoice',
  'quote_policy_storage',
  'quote_china_export_docs',
  'quote_china_crane',
  'quote_china_logistics_commission',
  'quote_china_entry_docs',
  'quote_china_ga_percent',
  'quote_china_iva_percent',
  'quote_china_ice_percent',
  'quote_participation_guarantee_percent',
] as const

export async function updateSettings(formData: FormData) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const payload: TablesUpdate<'app_settings'> = {
    registration_open: formData.get('registration_open') === 'on',
    quote_exchange_mode:
      (formData.get('quote_exchange_mode') as string) || 'both',
    quote_show_bob: formData.get('quote_show_bob') === 'on',
    updated_by: user.id,
  }
  for (const k of NUMERIC_KEYS) {
    payload[k] = num(formData.get(k))
  }

  const { error } = await supabase
    .from('app_settings')
    .update(payload)
    .eq('id', 1)
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}

export async function updateQuoteConstants(formData: FormData) {
  const supabase = await createClient()
  const constants: Record<string, number | boolean | string> = {
    quote_exchange_mode:
      (formData.get('quote_exchange_mode') as string) || 'both',
    quote_show_bob: formData.get('quote_show_bob') === 'on',
  }
  for (const k of NUMERIC_KEYS) {
    constants[k] = num(formData.get(k))
  }
  const { error } = await supabase.rpc('update_quote_constants', {
    p_constants: constants,
  })
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}

/**
 * Actualiza sólo el tipo de cambio (dólar oficial y paralelo) — atajo usado por
 * el panel de dólar del cotizador (`dollar-inputs.tsx`). Escribe vía el mismo
 * RPC `update_quote_constants` que `updateQuoteConstants`.
 */
export async function updateDollarRates(formData: FormData) {
  await requireRole('admin', 'owner')
  const supabase = await createClient()

  const official = Number(formData.get('quote_official_dollar'))
  const blue = Number(formData.get('quote_blue_dollar'))

  if (!Number.isFinite(official) || official <= 0) {
    return { error: 'Dólar oficial inválido' }
  }
  if (!Number.isFinite(blue) || blue <= 0) {
    return { error: 'Dólar paralelo inválido' }
  }

  const { error } = await supabase.rpc('update_quote_constants', {
    p_constants: { quote_official_dollar: official, quote_blue_dollar: blue },
  })
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}
