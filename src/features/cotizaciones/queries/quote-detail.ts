import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { QuoteDetail } from '@/features/cotizaciones/lib/quote-appraisal'
import type { QuoteAppraisalAttachment } from '@/features/share/lib/quote-appraisal'

const ATTACHMENTS_BUCKET = 'quote-files'
const SIGNED_URL_TTL_SECONDS = 60 * 60

const SELECT = [
  'id, created_at, created_by',
  'auction, fob_or_msrp, crane, transport, commission, documentation, hybrid_export_cost',
  'special_usa_account_enabled, special_usa_account',
  'blue_dollar, official_dollar, unified_dollar, fees_percent, transfer_percent',
  'computed_fees, computed_transfer_usa, computed_cif',
  'computed_tax_ga, computed_tax_iva, computed_tax_ice, computed_tax_total',
  'computed_policy, computed_total_usd, computed_total_bob, computed_total_usd_blue, computed_total_unified',
  'participation_guarantee, participation_guarantee_percent, show_participation_guarantee',
  'favorites_count, reports_count, reported_by, reported_at, report_reason',
  'constants_snapshot, import_source, china_snapshot, catalog_vehicle_id',
  'status, kind, reference_url, title',
  'invoice_number, invoice_url, invoice_amount_usd, invoice_date',
  'exchange_mode, show_bob',
  'vehicle:vehicles(id, name, lot, year, vin, image_url, image_url_2, image_url_3, image_url_4, image_url_5, source_url, auction_date, auction_end_at, yard_time_zone, color, mileage, transmission, engine_type, cylinders, drivetrain, fuel_type, primary_damage, secondary_damage, has_key, run_and_drive, title_code)',
  'lead:leads_safe(id, full_name)',
  'creator:profiles!quotes_created_by_fkey(handle, full_name)',
].join(', ')

/** Cotización del detalle (A1/A2). `null` si no existe o falla la query. */
export async function getQuoteDetail(id: string): Promise<QuoteDetail | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('quotes')
    .select(SELECT)
    .eq('id', id)
    .maybeSingle()
  if (error || !data) {
    return null
  }
  return data as unknown as QuoteDetail
}

/** Nombre de quien reportó la cotización (para la sección de moderación). */
export async function getReporterName(userId: string): Promise<string | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('profiles')
    .select('full_name')
    .eq('id', userId)
    .maybeSingle()
  return data?.full_name ?? null
}

/** Defaults de cambio/bolivianos de la app (fallback del detalle). */
export async function getQuoteDisplaySettings(): Promise<{
  quote_exchange_mode: string | null
  quote_show_bob: boolean | null
}> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('app_settings')
    .select('quote_exchange_mode, quote_show_bob')
    .eq('id', 1)
    .maybeSingle()
  return {
    quote_exchange_mode: data?.quote_exchange_mode ?? null,
    quote_show_bob: data?.quote_show_bob ?? null,
  }
}

/** Adjuntos de la cotización, ya con su signed URL de descarga (1h). */
export async function getQuoteAttachments(
  quoteId: string,
): Promise<QuoteAppraisalAttachment[]> {
  const supabase = await createClient()
  const { data: rows } = await supabase
    .from('quote_attachments')
    .select(
      'id, kind, storage_path, filename, mime_type, size_bytes, created_at',
    )
    .eq('quote_id', quoteId)
    .order('created_at', { ascending: false })

  return Promise.all(
    (rows ?? []).map(async (a) => {
      const { data: signed } = await supabase.storage
        .from(ATTACHMENTS_BUCKET)
        .createSignedUrl(a.storage_path, SIGNED_URL_TTL_SECONDS)
      return {
        id: a.id,
        filename: a.filename ?? a.storage_path.split('/').pop() ?? 'archivo',
        kind: a.kind,
        sizeBytes: a.size_bytes,
        createdAt: a.created_at,
        signedUrl: signed?.signedUrl ?? null,
        storagePath: a.storage_path,
      }
    }),
  )
}
