'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'
import { QUOTE_DETAIL_SELECT } from '@/features/cotizaciones/queries/quote-select'
import type { QuoteDetail } from '@/features/cotizaciones/types'

export async function reportQuote(quoteId: string, reason: string | null) {
  const supabase = await createClient()
  const { error } = await supabase.rpc('report_quote', {
    p_quote_id: quoteId,
    ...(reason ? { p_reason: reason } : {}),
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/cotizaciones')
  return { ok: true }
}

/**
 * Descarta un reporte. La autorización es la RLS de `quote_reports`
 * (solo admin/owner); el trigger `trg_qrep_apply` recalcula `reports_count`.
 */
export async function deleteQuoteReport(reportId: string) {
  const supabase = await createClient()
  const { error } = await supabase
    .from('quote_reports')
    .delete()
    .eq('id', reportId)
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/cotizaciones')
  return { ok: true }
}

// Requires migration_quote_management.sql applied in Supabase.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = (supabase: any, name: string, args: Record<string, unknown>) =>
  supabase.rpc(name, args) as Promise<{ error: { message: string } | null }>

export async function invalidateQuote(quoteId: string) {
  const supabase = await createClient()
  const { error } = await rpc(supabase, 'set_quote_status', {
    p_quote_id: quoteId,
    p_status: 'invalid',
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/cotizaciones')
  return { ok: true }
}

export async function reactivateQuote(quoteId: string) {
  const supabase = await createClient()
  const { error } = await rpc(supabase, 'set_quote_status', {
    p_quote_id: quoteId,
    p_status: 'active',
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/cotizaciones')
  return { ok: true }
}

export async function convertQuoteToSale(
  quoteId: string,
  hasOfficeVehicle: boolean,
) {
  const supabase = await createClient()
  const { error } = await rpc(supabase, 'convert_quote_to_sale', {
    p_quote_id: quoteId,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/cotizaciones')
  if (hasOfficeVehicle) {
    revalidatePath('/vehiculos')
  }
  return { ok: true }
}

export async function deleteQuote(quoteId: string) {
  const supabase = await createClient()
  const { error } = await rpc(supabase, 'delete_quote', {
    p_quote_id: quoteId,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/cotizaciones')
  return { ok: true }
}

export async function toggleQuoteFavorite(quoteId: string) {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('toggle_quote_favorite', {
    p_quote_id: quoteId,
  })
  if (error) {
    return { error: error.message }
  }
  const row = (Array.isArray(data) ? data[0] : data) as {
    favorited: boolean
    count: number
  } | null
  return {
    ok: true,
    favorited: row?.favorited ?? false,
    count: row?.count ?? 0,
  }
}

export async function addQuoteComment(
  quoteId: string,
  body: string,
  parentId?: string | null,
) {
  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: 'No autenticado' }
  }
  const { error } = await supabase.from('quote_comments').insert({
    quote_id: quoteId,
    body: body.trim(),
    parent_id: parentId ?? null,
    author_id: user.id,
  })
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}

export async function editQuoteComment(id: string, body: string) {
  const supabase = await createClient()
  const { error } = await supabase
    .from('quote_comments')
    .update({ body: body.trim(), updated_at: new Date().toISOString() })
    .eq('id', id)
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}

export async function deleteQuoteComment(commentId: string) {
  const supabase = await createClient()
  const { error } = await supabase.rpc('delete_quote_comment', {
    p_comment_id: commentId,
  })
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}

// ── Última cotización entregada de un vehículo vinculado ────────────────────
// "Entregada" = kind='final' AND status='active'. Generalizada por columna de
// vínculo para que cada origen (USA: vehicle_id, Oficina: office_vehicle_id)
// mantenga su propia acción con el mismo nombre/comportamiento de siempre.

export async function getDeliveredQuoteForVehicleLink(
  id: string,
  column: 'vehicle_id' | 'office_vehicle_id',
): Promise<QuoteDetail | null> {
  const clean = id.trim()
  if (!clean) {
    return null
  }
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('quotes')
    .select(QUOTE_DETAIL_SELECT)
    .eq(column, clean)
    .eq('kind', 'final')
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error || !data) {
    return null
  }
  return data as unknown as QuoteDetail
}
