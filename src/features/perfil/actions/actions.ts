'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'

function s(v: FormDataEntryValue | null): string | null {
  const t = (v as string | null)?.trim()
  return t ? t : null
}

function validateOwnAvatar(
  url: string | null,
  userId: string,
): { value: string | null; error?: string } {
  if (!url) {
    return { value: null }
  }
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const expected = `${base}/storage/v1/object/public/avatars/${userId}/avatar`
  if (!url.startsWith(expected)) {
    return { value: null, error: 'avatar_url inválido' }
  }
  return { value: url }
}

export async function updateProfile(formData: FormData) {
  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: 'No autenticado' }
  }

  const { value: avatar, error: vErr } = validateOwnAvatar(
    s(formData.get('avatar_url')),
    user.id,
  )
  if (vErr) {
    return { error: vErr }
  }

  // Estado actual para saber si hay que borrar el archivo
  const { data: current } = await supabase
    .from('profiles')
    .select('avatar_url')
    .eq('id', user.id)
    .single()

  const { error } = await supabase
    .from('profiles')
    .update({
      full_name: s(formData.get('full_name')) ?? '',
      phone: s(formData.get('phone')),
      handle: s(formData.get('handle')),
      avatar_url: avatar,
      bio: s(formData.get('bio')),
      address: s(formData.get('address')),
    })
    .eq('id', user.id)

  if (error) {
    return { error: error.message }
  }

  // Se quitó la foto y antes había una -> borrar del bucket
  if (!avatar && current?.avatar_url) {
    await supabase.storage.from('avatars').remove([`${user.id}/avatar`])
  }

  revalidatePath('/perfil')
  return { ok: true }
}

export async function updateSocial(formData: FormData) {
  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: 'No autenticado' }
  }

  const { error } = await supabase
    .from('profiles')
    .update({
      website: s(formData.get('website')),
      social_fb: s(formData.get('social_fb')),
      social_ig: s(formData.get('social_ig')),
      social_x: s(formData.get('social_x')),
      social_wa: s(formData.get('social_wa')),
      social_yt: s(formData.get('social_yt')),
      social_tiktok: s(formData.get('social_tiktok')),
    })
    .eq('id', user.id)

  if (error) {
    return { error: error.message }
  }
  revalidatePath('/perfil')
  return { ok: true }
}
