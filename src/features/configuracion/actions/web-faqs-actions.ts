'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { checkAdminOrOwner } from '@/features/auth/lib/auth'
import {
  validateWebFaqInput,
  type WebFaqInput,
} from '@/features/configuracion/lib/web-faqs-validation'

function revalidateFaqPaths() {
  revalidatePath('/configuracion/sitio-web')
  revalidatePath('/configuracion/sitio-web/preguntas')
}

function inputFromFormData(formData: FormData): WebFaqInput {
  return {
    question: String(formData.get('question') ?? ''),
    answer: String(formData.get('answer') ?? ''),
    category: String(formData.get('category') ?? ''),
  }
}

export async function createWebFaq(formData: FormData) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const result = validateWebFaqInput(inputFromFormData(formData))
  if (!result.ok) {
    return { error: result.errors.join(' · ') }
  }

  const supabase = await createClient()

  const { data: last } = await supabase
    .from('web_faqs')
    .select('sort_order')
    .order('sort_order', { ascending: false })
    .limit(1)
    .maybeSingle()
  const nextOrder = last ? last.sort_order + 1 : 0

  const { data, error } = await supabase
    .from('web_faqs')
    .insert({ ...result.data, sort_order: nextOrder })
    .select('id')
    .maybeSingle()

  if (error) {
    return { error: error.message }
  }
  if (!data) {
    return { error: 'No se pudo crear la pregunta.' }
  }

  revalidateFaqPaths()
  return { ok: true }
}

export async function updateWebFaq(id: string, formData: FormData) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const result = validateWebFaqInput(inputFromFormData(formData))
  if (!result.ok) {
    return { error: result.errors.join(' · ') }
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('web_faqs')
    .update(result.data)
    .eq('id', id)
    .select('id')
    .maybeSingle()

  if (error) {
    return { error: error.message }
  }
  if (!data) {
    return {
      error:
        'No se pudo guardar: esta pregunta ya no existe (puede que la hayan borrado desde otra pestaña). Recargá la lista.',
    }
  }

  revalidateFaqPaths()
  return { ok: true }
}

export async function setWebFaqPublished(id: string, published: boolean) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('web_faqs')
    .update({ is_published: published })
    .eq('id', id)
    .select('id')
    .maybeSingle()

  if (error) {
    return { error: error.message }
  }
  if (!data) {
    return {
      error:
        'No se pudo actualizar: esta pregunta ya no existe (puede que la hayan borrado desde otra pestaña). Recargá la lista.',
    }
  }

  revalidateFaqPaths()
  return { ok: true }
}

export async function deleteWebFaq(id: string) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.from('web_faqs').delete().eq('id', id)

  if (error) {
    return { error: error.message }
  }

  revalidateFaqPaths()
  return { ok: true }
}

export async function reorderWebFaqs(orderedIds: string[]) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const results = await Promise.all(
    orderedIds.map((id, index) =>
      supabase.from('web_faqs').update({ sort_order: index }).eq('id', id),
    ),
  )

  const failed = results.find((r) => r.error)
  if (failed?.error) {
    return { error: failed.error.message }
  }

  revalidateFaqPaths()
  return { ok: true }
}
