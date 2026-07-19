'use server'

import { createClient } from '@/lib/supabase/server'
import { num, s } from './form-helpers'

export async function updateTransportRoute(id: string, formData: FormData) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const origins = s(formData.get('origins'))
  const { error } = await supabase
    .from('transport_routes')
    .update({
      name: s(formData.get('name')) ?? '',
      origins: origins
        ? origins
            .split(',')
            .map((o) => o.trim())
            .filter(Boolean)
        : [],
      note: s(formData.get('note')),
      updated_by: user?.id ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}

export async function createTransportRate(routeId: string, formData: FormData) {
  const supabase = await createClient()
  const { error } = await supabase.from('transport_rates').insert({
    route_id: routeId,
    category: s(formData.get('category')) ?? '',
    office_price: (() => {
      const v = s(formData.get('office_price'))
      return v != null ? Number(v) : null
    })(),
    client_price: (() => {
      const v = s(formData.get('client_price'))
      return v != null ? Number(v) : null
    })(),
    sort_order: num(formData.get('sort_order')),
  })
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}

export async function updateTransportRate(id: string, formData: FormData) {
  const supabase = await createClient()
  const officeRaw = s(formData.get('office_price'))
  const clientRaw = s(formData.get('client_price'))
  const { error } = await supabase
    .from('transport_rates')
    .update({
      category: s(formData.get('category')) ?? '',
      office_price: officeRaw != null ? Number(officeRaw) : null,
      client_price: clientRaw != null ? Number(clientRaw) : null,
      sort_order: num(formData.get('sort_order')),
      is_active: formData.get('is_active') === 'on',
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}

export async function deleteTransportRate(id: string) {
  const supabase = await createClient()
  const { error } = await supabase.from('transport_rates').delete().eq('id', id)
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}
