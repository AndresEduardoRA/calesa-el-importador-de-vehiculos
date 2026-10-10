'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'
import {
  HANDLE_FORMAT_MESSAGE,
  HANDLE_TAKEN_MESSAGE,
  validateHandle,
} from '@/features/perfil/lib/handle'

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

/**
 * Un rechazo de la base al escribir `profiles`, dicho para quien guarda.
 * Nunca el texto de Postgres: lo que no se reconoce queda en el log del
 * servidor y sale un mensaje genérico.
 */
function profileWriteError(error: { code?: string; message: string }): string {
  if (error.code === '23505' && error.message.includes('profiles_handle_key')) {
    return HANDLE_TAKEN_MESSAGE
  }
  if (error.code === '23514' && error.message.includes('handle_format')) {
    return HANDLE_FORMAT_MESSAGE
  }
  console.error('updateProfile:', error)
  return 'No se pudo guardar el perfil. Probá de nuevo.'
}

export async function updateProfile(formData: FormData) {
  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: 'No autenticado' }
  }

  const handle = validateHandle(s(formData.get('handle')) ?? '')
  if (!handle.ok) {
    return { error: handle.error }
  }

  // `avatar_url` viene sólo si la foto cambió (`setPersonalFormFields`). Sin
  // el campo no se valida ni se escribe: el avatar guardado queda como está,
  // sea o no del bucket propio.
  const avatarSent = formData.has('avatar_url')
  let avatar: string | null = null
  if (avatarSent) {
    const checked = validateOwnAvatar(s(formData.get('avatar_url')), user.id)
    if (checked.error) {
      return { error: checked.error }
    }
    avatar = checked.value
  }

  // Sólo al quitar la foto hace falta saber si había una, para borrar el archivo
  let hadAvatar = false
  if (avatarSent && !avatar) {
    const { data: current } = await supabase
      .from('profiles')
      .select('avatar_url')
      .eq('id', user.id)
      .single()
    hadAvatar = !!current?.avatar_url
  }

  const { error } = await supabase
    .from('profiles')
    .update({
      full_name: s(formData.get('full_name')) ?? '',
      phone: s(formData.get('phone')),
      handle: handle.value,
      bio: s(formData.get('bio')),
      address: s(formData.get('address')),
      ...(avatarSent ? { avatar_url: avatar } : {}),
    })
    .eq('id', user.id)

  if (error) {
    return { error: profileWriteError(error) }
  }

  // Se quitó la foto y antes había una -> borrar del bucket
  if (hadAvatar) {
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
