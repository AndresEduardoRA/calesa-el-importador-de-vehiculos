'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { checkAdminOrOwner } from '@/features/auth/lib/auth'
import {
  findDuplicateCategoryLabel,
  validateCategoryLabel,
  validateCategorySlugFormat,
} from '@/features/configuracion/lib/web-article-categories-validation'

type ServerClient = Awaited<ReturnType<typeof createClient>>

function revalidateCategoryPaths() {
  revalidatePath('/configuracion/sitio-web')
  revalidatePath('/configuracion/sitio-web/guias')
  revalidatePath('/configuracion/sitio-web/guias/categorias')
}

function fieldsFromFormData(formData: FormData): {
  label: string
  slug: string
} {
  return {
    label: String(formData.get('label') ?? '').trim(),
    slug: String(formData.get('slug') ?? '').trim(),
  }
}

async function checkLabelAvailable(
  supabase: ServerClient,
  label: string,
  excludeId: string | null,
): Promise<string | null> {
  const { data, error } = await supabase
    .from('web_article_categories')
    .select('id, label')
  if (error) {
    return error.message
  }
  const dup = findDuplicateCategoryLabel(data ?? [], label, excludeId)
  return dup ? `Ya existe una categoría llamada «${dup.label}»` : null
}

async function checkSlugAvailable(
  supabase: ServerClient,
  slug: string,
  excludeId: string | null,
): Promise<string | null> {
  let query = supabase
    .from('web_article_categories')
    .select('id')
    .eq('slug', slug)
    .limit(1)
  if (excludeId) {
    query = query.neq('id', excludeId)
  }
  const { data, error } = await query.maybeSingle()
  if (error) {
    return error.message
  }
  return data ? 'Ese slug ya lo usa otra categoría' : null
}

export async function createWebArticleCategory(formData: FormData) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const { label, slug } = fieldsFromFormData(formData)

  const labelError = validateCategoryLabel(label)
  if (labelError) {
    return { error: labelError }
  }
  const slugResult = validateCategorySlugFormat(slug)
  if (!slugResult.ok) {
    return { error: slugResult.error }
  }

  const supabase = await createClient()

  const labelError2 = await checkLabelAvailable(supabase, label, null)
  if (labelError2) {
    return { error: labelError2 }
  }
  const slugError = await checkSlugAvailable(supabase, slug, null)
  if (slugError) {
    return { error: slugError }
  }

  const { data: last } = await supabase
    .from('web_article_categories')
    .select('sort_order')
    .order('sort_order', { ascending: false })
    .limit(1)
    .maybeSingle()
  const nextOrder = last ? last.sort_order + 1 : 0

  const { data, error } = await supabase
    .from('web_article_categories')
    .insert({ label, slug, sort_order: nextOrder })
    .select('id')
    .maybeSingle()

  if (error) {
    return { error: error.message }
  }
  if (!data) {
    return { error: 'No se pudo crear la categoría.' }
  }

  revalidateCategoryPaths()
  return { ok: true }
}

/**
 * El slug se puede cambiar libremente mientras ninguna guía la use todavía
 * (`web_articles.category_id`): una vez que al menos una la referencia, se
 * bloquea — ver `docs/DECISIONES.md` (2026-09-15, "El slug de una categoría
 * usada no se puede cambiar") para el porqué. La etiqueta (`label`) no tiene
 * esa restricción: renombrarla es justo el caso de uso que dispara la
 * revalidación del sitio (`notify_web_content_revalidate` sobre esta tabla).
 */
export async function updateWebArticleCategory(id: string, formData: FormData) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()

  const { data: current, error: currentError } = await supabase
    .from('web_article_categories')
    .select('slug')
    .eq('id', id)
    .maybeSingle()

  if (currentError) {
    return { error: currentError.message }
  }
  if (!current) {
    return {
      error:
        'No se pudo guardar: esta categoría ya no existe (puede que la hayan borrado desde otra pestaña). Recargá la lista.',
    }
  }

  const { label, slug } = fieldsFromFormData(formData)

  const labelError = validateCategoryLabel(label)
  if (labelError) {
    return { error: labelError }
  }
  const labelDupError = await checkLabelAvailable(supabase, label, id)
  if (labelDupError) {
    return { error: labelDupError }
  }

  if (slug !== current.slug) {
    const { count, error: usageError } = await supabase
      .from('web_articles')
      .select('id', { count: 'exact' })
      .limit(0)
      .eq('category_id', id)
    if (usageError) {
      return { error: usageError.message }
    }
    if ((count ?? 0) > 0) {
      return {
        error:
          'No se puede cambiar el slug de una categoría que ya usa al menos una guía: cambiarlo rompería lo que el sitio (o su caché) ya haya servido con ese valor.',
      }
    }

    const slugResult = validateCategorySlugFormat(slug)
    if (!slugResult.ok) {
      return { error: slugResult.error }
    }
    const slugError = await checkSlugAvailable(supabase, slug, id)
    if (slugError) {
      return { error: slugError }
    }
  }

  const { data, error } = await supabase
    .from('web_article_categories')
    .update({ label, slug })
    .eq('id', id)
    .select('id')
    .maybeSingle()

  if (error) {
    return { error: error.message }
  }
  if (!data) {
    return {
      error:
        'No se pudo guardar: esta categoría ya no existe (puede que la hayan borrado desde otra pestaña). Recargá la lista.',
    }
  }

  revalidateCategoryPaths()
  return { ok: true }
}

/**
 * Jubilar/reactivar. No chequea referencias antes de jubilar, a propósito —
 * mismo criterio que `set_document_type_active` (ver
 * `20260915110000_document_type_catalog_rpcs.sql`): jubilar no destruye
 * nada, `web.guias` no filtra por `is_active`, así que una guía ya publicada
 * con esta categoría sigue publicándose exactamente igual. Avisar CUÁNTAS
 * guías la usan es responsabilidad de la pantalla (`CategoriesScreen`, que ya
 * tiene el conteo de `getWebArticleCategoriesData`), no de esta action.
 */
export async function setWebArticleCategoryActive(
  id: string,
  isActive: boolean,
) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('web_article_categories')
    .update({ is_active: isActive })
    .eq('id', id)
    .select('id')
    .maybeSingle()

  if (error) {
    return { error: error.message }
  }
  if (!data) {
    return {
      error:
        'No se pudo actualizar: esta categoría ya no existe (puede que la hayan borrado desde otra pestaña). Recargá la lista.',
    }
  }

  revalidateCategoryPaths()
  return { ok: true }
}

export async function reorderWebArticleCategories(orderedIds: string[]) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const results = await Promise.all(
    orderedIds.map((id, index) =>
      supabase
        .from('web_article_categories')
        .update({ sort_order: index })
        .eq('id', id),
    ),
  )

  const failed = results.find((r) => r.error)
  if (failed?.error) {
    return { error: failed.error.message }
  }

  revalidateCategoryPaths()
  return { ok: true }
}
