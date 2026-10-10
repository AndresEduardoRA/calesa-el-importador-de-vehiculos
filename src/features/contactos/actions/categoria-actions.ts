'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'
import { s } from './form-helpers'
import {
  CONTACT_CATEGORY_PURPOSE_LABEL,
  type ContactCategoryPurposeKey,
} from '@/features/contactos/lib/contact-category-purpose'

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
  const user = await getSessionUser(supabase)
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

/**
 * Edita nombre, descripción y orden. Un `sort_order` vacío no se toca (el alta
 * lo asigna solo, de a 10); uno no numérico se rechaza en vez de guardarse a
 * medias.
 */
export async function updateCategoria(
  id: string,
  formData: FormData,
): Promise<CategoriaActionResult> {
  const name = s(formData.get('name'))
  const description = s(formData.get('description'))
  const rawOrder = s(formData.get('sort_order'))
  if (!name) {
    return { error: 'El nombre es obligatorio' }
  }
  let sortOrder: number | null = null
  if (rawOrder != null) {
    sortOrder = Number(rawOrder)
    if (!Number.isInteger(sortOrder)) {
      return { error: 'El orden debe ser un número entero' }
    }
  }

  const supabase = await createClient()
  const { error } = await supabase
    .from('contact_categories')
    .update({
      name,
      description,
      ...(sortOrder != null ? { sort_order: sortOrder } : {}),
    })
    .eq('id', id)
  if (error) {
    if (error.code === '23505') {
      return { error: 'Ya existe una categoría con ese nombre.' }
    }
    return { error: error.message }
  }

  revalidatePath(CONTACTOS_PATH)
  return { ok: true }
}

/**
 * Las asignaciones a empresas y personas caen en cascada (la FK es `CASCADE`),
 * y eso lo avisa la UI con el conteo antes de confirmar. Lo que NO se borra en
 * silencio es una categoría con «Se usa como»: los selectores cableados por
 * código caerían al fallback de «todas las empresas». Se re-chequea acá aunque
 * la UI ya lo anticipe.
 */
export async function deleteCategoria(
  id: string,
): Promise<CategoriaActionResult> {
  const supabase = await createClient()
  const { data: categoria, error: readError } = await supabase
    .from('contact_categories')
    .select('name, purpose_key')
    .eq('id', id)
    .maybeSingle()
  if (readError) {
    return { error: readError.message }
  }
  if (!categoria) {
    return { error: 'La categoría ya no existe.' }
  }
  if (categoria.purpose_key) {
    const label =
      CONTACT_CATEGORY_PURPOSE_LABEL[
        categoria.purpose_key as ContactCategoryPurposeKey
      ]
    return {
      error: `No se puede eliminar «${categoria.name}»: está marcada como ${label}. Desmarcala en «Se usa como» primero.`,
    }
  }

  const { error } = await supabase
    .from('contact_categories')
    .delete()
    .eq('id', id)
  if (error) {
    return { error: error.message }
  }

  revalidatePath(CONTACTOS_PATH)
  return { ok: true }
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

/**
 * «Se usa como» (§3.3): marca o desmarca qué selector se alimenta de esta
 * categoría. `purposeKey: null` desmarca y libera el propósito para que otra
 * categoría lo tome. El `UNIQUE` de `contact_categories_purpose_key_chk`
 * rechaza con `23505` si otra categoría —activa o jubilada, ver
 * docs/DECISIONES.md— ya lo tiene: acá se traduce a un mensaje que nombra a
 * esa categoría en vez de dejar pasar el error crudo de Postgres.
 */
export async function setCategoriaPurpose(
  id: string,
  purposeKey: ContactCategoryPurposeKey | null,
): Promise<CategoriaActionResult> {
  const supabase = await createClient()
  const { error } = await supabase
    .from('contact_categories')
    .update({ purpose_key: purposeKey })
    .eq('id', id)
  if (error) {
    if (error.code === '23505' && purposeKey) {
      const { data: holder } = await supabase
        .from('contact_categories')
        .select('name')
        .eq('purpose_key', purposeKey)
        .neq('id', id)
        .maybeSingle()
      const label = CONTACT_CATEGORY_PURPOSE_LABEL[purposeKey]
      return {
        error: holder
          ? `"${holder.name}" ya está marcada como ${label}. Desmarcála primero para pasarle el propósito a esta categoría.`
          : `Ya hay otra categoría marcada como ${label}.`,
      }
    }
    return { error: error.message }
  }
  revalidatePath(CONTACTOS_PATH)
  return { ok: true }
}
