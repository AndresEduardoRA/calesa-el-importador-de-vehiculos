'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import {
  computeQuote,
  quoteInsertRow,
  type QuoteInputs,
} from '@/features/cotizaciones/usa/lib/build-quote-usa'
import type { QuoteWithLinks } from '@/features/cotizaciones/types'

// ── Save quote ──────────────────────────────────────────────────────────────

export async function saveQuote(
  inputs: QuoteInputs,
  links: {
    vehicle_id?: string | null
    lead_id?: string | null
    vehicle_type?: string | null
    reference_url?: string | null
    kind?: string | null
    invoice_number?: string | null
    invoice_url?: string | null
    invoice_amount_usd?: number | null
    invoice_date?: string | null
    title?: string | null
    show_participation_guarantee?: boolean
    exchange_mode?: 'official' | 'blue' | 'both' | null
    show_bob?: boolean
  },
) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const computed = computeQuote(inputs)
  const row = quoteInsertRow(inputs, computed, user.id, links)

  const { error } = await supabase.from('quotes').insert(row)

  if (error) {
    return { error: error.message }
  }

  // if (links.vehicle_id) {
  //   const { error: vehicleError } = await supabase.rpc("update_vehicle_price", {
  //     p_vehicle_id: links.vehicle_id,
  //     p_price: computed.computed_total_usd_blue,
  //   });

  //   if (vehicleError) return { error: vehicleError.message };
  // }

  revalidatePath('/cotizaciones')
  redirect('/cotizaciones')
}

// ── Última cotización entregada de un vehículo ──────────────────────────────
// "Entregada" = kind='final' AND status='active'. Devuelve la más reciente para
// avisar/previsualizar antes de cotizar de nuevo el mismo vehículo (USA).

const DELIVERED_QUOTE_SELECT = [
  'id, created_at, created_by',
  'auction, fob_or_msrp, crane, transport, commission, documentation',
  'blue_dollar, official_dollar, fees_percent, transfer_percent',
  'computed_fees, computed_transfer_usa, computed_cif',
  'computed_tax_ga, computed_tax_iva, computed_tax_ice, computed_tax_total',
  'computed_policy, computed_total_usd, computed_total_bob, computed_total_usd_blue',
  'participation_guarantee, show_participation_guarantee',
  'hybrid_export_cost, special_usa_account_enabled, special_usa_account, constants_snapshot',
  'import_source, china_snapshot, catalog_vehicle_id',
  'status, kind, reference_url, title',
  'invoice_number, invoice_url, invoice_amount_usd, invoice_date',
  'exchange_mode, show_bob',
  'vehicle:vehicles(id, name, lot, year, image_url, image_url_2, image_url_3, image_url_4, image_url_5, source_url, auction_date, auction_end_at, yard_time_zone, color, mileage, transmission, engine_type, cylinders, drivetrain, fuel_type, primary_damage, secondary_damage, has_key, run_and_drive, title_code)',
  'lead:leads_safe(id, full_name)',
  'creator:profiles!quotes_created_by_fkey(handle, full_name)',
].join(', ')

export async function getDeliveredQuoteForVehicle(
  vehicleId: string,
): Promise<QuoteWithLinks | null> {
  const clean = vehicleId.trim()
  if (!clean) {
    return null
  }
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('quotes')
    .select(DELIVERED_QUOTE_SELECT)
    .eq('vehicle_id', clean)
    // .eq("kind", "final")
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error || !data) {
    return null
  }
  return data as unknown as QuoteWithLinks
}
