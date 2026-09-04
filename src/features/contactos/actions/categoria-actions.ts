'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { s } from './form-helpers'

const CONTACTOS_PATH = '/configuracion/contactos'

export interface CategoriaActionResult {
  ok?: boolean
  error?: string
  categoriaId?: string
}

export async function createCategoria(
  formData: FormData,
): Promise<CategoriaActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const name = s(formData.get('name'))
  const description = s(formData.get('description'))
  if (!name) {
    return { error: 'El nombre es obligatorio' }
  }

  // Sin campo de orden en el alta (el prototipo no lo expone): las nuevas
  // categorías se agregan al final, mismo incremento de a 10 que ya usa el seed.
  const { data: last } = await supabase
    .from('contact_categories')
    .select('sort_order')
    .order('sort_order', { ascending: false })
    .limit(1)
    .maybeSingle()
  const sortOrder = (last?.sort_order ?? 0) + 10

  const { data, error } = await supabase
    .from('contact_categories')
    .insert({
      name,
      description,
      sort_order: sortOrder,
      created_by: user.id,
    })
    .select('id')
    .single()
  if (error) {
    if (error.code === '23505') {
      return { error: 'Ya existe una categoría con ese nombre.' }
    }
    return { error: error.message }
  }

  revalidatePath(CONTACTOS_PATH)
  return { ok: true, categoriaId: data.id as string }
}

export async function setCategoriaActive(
  id: string,
  isActive: boolean,
): Promise<CategoriaActionResult> {
  const supabase = await createClient()
  const { error } = await supabase
    .from('contact_categories')
    .update({ is_active: isActive })
    .eq('id', id)
  if (error) {
    return { error: error.message }
  }
  revalidatePath(CONTACTOS_PATH)
  return { ok: true }
}
