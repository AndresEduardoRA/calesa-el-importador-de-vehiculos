'use server'

// Actions del modal de Ayuda (links personales + ocultar/mostrar globales).
// No revalidan rutas: el cliente refresca con router.refresh() tras llamar
// (los datos viven en el layout, que es dinámico). La RLS es quien decide qué
// puede escribir cada usuario; acá no se reimplementa esa seguridad.

import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'

export interface ActionResult {
  ok?: boolean
  error?: string
}

function s(v: FormDataEntryValue | null): string | null {
  const t = (v as string | null)?.trim()
  return t ? t : null
}

function normalizeUrl(raw: string): string {
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
}

export async function createMyHelpLink(
  formData: FormData,
): Promise<ActionResult> {
  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: 'No autenticado' }
  }

  const name = s(formData.get('name'))
  const url = s(formData.get('url'))
  if (!name || !url) {
    return { error: 'Nombre y URL son obligatorios' }
  }

  // sort_order 100: los personales van después de los globales sembrados.
  const { error } = await supabase.from('help_links').insert({
    name,
    url: normalizeUrl(url),
    owner_id: user.id,
    sort_order: 100,
  })
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}

export async function updateMyHelpLink(
  id: string,
  formData: FormData,
): Promise<ActionResult> {
  const supabase = await createClient()
  const name = s(formData.get('name'))
  const url = s(formData.get('url'))
  if (!name || !url) {
    return { error: 'Nombre y URL son obligatorios' }
  }

  const { error } = await supabase
    .from('help_links')
    .update({ name, url: normalizeUrl(url) })
    .eq('id', id)
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}

export async function deleteMyHelpLink(id: string): Promise<ActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.from('help_links').delete().eq('id', id)
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}

export async function setGlobalLinkHidden(
  linkId: string,
  hidden: boolean,
): Promise<ActionResult> {
  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: 'No autenticado' }
  }

  const { error } = hidden
    ? await supabase
        .from('help_link_hidden')
        .insert({ link_id: linkId, user_id: user.id })
    : await supabase
        .from('help_link_hidden')
        .delete()
        .eq('link_id', linkId)
        .eq('user_id', user.id)
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}
