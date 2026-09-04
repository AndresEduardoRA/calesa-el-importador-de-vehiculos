'use server'

import { createClient } from '@/lib/supabase/server'
import type { Json } from '@/types/database'
import { validateTemplateName } from '../lib/template-name'
import type { EditorDoc, ShareTemplateVisibility } from '../types'

export interface TemplateActionResult {
  ok?: boolean
  error?: string
  templateId?: string
}

export async function createTemplate(
  name: string,
  doc: EditorDoc,
  visibility: ShareTemplateVisibility = 'private',
  thumbnail?: string,
): Promise<TemplateActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const trimmed = name.trim()
  const nameError = validateTemplateName(trimmed)
  if (nameError) {
    return { error: nameError }
  }

  const { data, error } = await supabase
    .from('share_templates')
    .insert({
      name: trimmed,
      doc: doc as unknown as Json,
      visibility,
      ...(thumbnail ? { thumbnail } : {}),
      owner_id: user.id,
    })
    .select('id')
    .single()
  if (error) {
    return { error: error.message }
  }
  return { ok: true, templateId: data.id as string }
}

export async function renameTemplate(
  id: string,
  name: string,
): Promise<TemplateActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const trimmed = name.trim()
  const nameError = validateTemplateName(trimmed)
  if (nameError) {
    return { error: nameError }
  }

  const { error } = await supabase
    .from('share_templates')
    .update({ name: trimmed })
    .eq('id', id)
  if (error) {
    return { error: error.message }
  }
  return { ok: true, templateId: id }
}

/** Solo el dueño puede borrar, sea privada o compartida — lo hace cumplir la RLS. */
export async function deleteTemplate(
  id: string,
): Promise<TemplateActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const { error } = await supabase.from('share_templates').delete().eq('id', id)
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}
