'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import type { LeadTag } from '@/types/database'

export async function getMyTags(): Promise<LeadTag[]> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('lead_tags')
    .select('*')
    .order('name')
    .returns<LeadTag[]>()
  return data ?? []
}

export async function createMyTag(
  name: string,
  color: string,
): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { ok: false, error: 'No autenticado' }
  }

  const { error } = await supabase.from('lead_tags').insert({
    name: name.trim(),
    color,
    owner_id: user.id,
  })

  if (error) {
    if (error.code === '23505') {
      return { ok: false, error: 'Ya existe una etiqueta con ese nombre.' }
    }
    return { ok: false, error: error.message }
  }

  revalidatePath('/perfil')
  return { ok: true }
}

export async function updateMyTag(
  id: string,
  name: string,
  color: string,
): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient()
  const { error } = await supabase
    .from('lead_tags')
    .update({ name: name.trim(), color })
    .eq('id', id)

  if (error) {
    if (error.code === '23505') {
      return { ok: false, error: 'Ya existe una etiqueta con ese nombre.' }
    }
    return { ok: false, error: error.message }
  }

  revalidatePath('/perfil')
  return { ok: true }
}

export async function deleteMyTag(
  id: string,
): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient()
  const { error } = await supabase.from('lead_tags').delete().eq('id', id)
  if (error) {
    return { ok: false, error: error.message }
  }
  revalidatePath('/perfil')
  return { ok: true }
}
