'use server'

import { createClient } from '@/lib/supabase/server'
import { num, s } from './form-helpers'

// ── Links de ayuda globales (owner_id NULL; la RLS limita la escritura a admin/owner) ──

function normUrl(raw: string): string {
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
}

export async function createGlobalHelpLink(formData: FormData) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const url = s(formData.get('url'))
  const { error } = await supabase.from('help_links').insert({
    name: s(formData.get('name')) ?? '',
    url: url ? normUrl(url) : '',
    sort_order: num(formData.get('sort_order')),
    owner_id: null,
  })
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}

export async function updateGlobalHelpLink(id: string, formData: FormData) {
  const supabase = await createClient()
  const url = s(formData.get('url'))
  const { error } = await supabase
    .from('help_links')
    .update({
      name: s(formData.get('name')) ?? '',
      url: url ? normUrl(url) : '',
      sort_order: num(formData.get('sort_order')),
    })
    .eq('id', id)
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}

export async function deleteGlobalHelpLink(id: string) {
  const supabase = await createClient()
  const { error } = await supabase.from('help_links').delete().eq('id', id)
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}
