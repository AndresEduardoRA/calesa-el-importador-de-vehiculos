'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { checkAdminOrOwner } from '@/features/auth/lib/auth'
import {
  validateWebArticleInput,
  type WebArticleInput,
} from '@/features/configuracion/lib/web-articles-validation'
import { validateSlugFormat } from '@/features/configuracion/lib/web-articles-slug'

function revalidateArticlePaths() {
  revalidatePath('/configuracion/sitio-web')
  revalidatePath('/configuracion/sitio-web/guias')
}

function inputFromFormData(formData: FormData): WebArticleInput {
  return {
    title: String(formData.get('title') ?? ''),
    bodyMd: String(formData.get('body_md') ?? ''),
    category: String(formData.get('category') ?? ''),
    excerpt: String(formData.get('excerpt') ?? ''),
    seoTitle: String(formData.get('seo_title') ?? ''),
    seoDescription: String(formData.get('seo_description') ?? ''),
  }
}

async function resolveAuthorId(
  supabase: Awaited<ReturnType<typeof createClient>>,
  formData: FormData,
): Promise<{ error: string } | { authorId: string | null }> {
  const raw = String(formData.get('author_id') ?? '').trim()
  if (raw === '') {
    return { authorId: null }
  }

  const { data, error } = await supabase
    .from('profiles')
    .select('id')
    .eq('id', raw)
    .eq('is_public_profile', true)
    .maybeSingle()

  if (error) {
    return { error: error.message }
  }
  if (!data) {
    return { error: 'El autor elegido no es un perfil público' }
  }
  return { authorId: data.id }
}

async function checkSlugAvailable(
  supabase: Awaited<ReturnType<typeof createClient>>,
  slug: string,
  excludeId: string | null,
): Promise<string | null> {
  let query = supabase
    .from('web_articles')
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
  if (data) {
    return 'Ese slug ya lo usa otra guía'
  }
  return null
}

export async function createWebArticle(formData: FormData) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const slug = String(formData.get('slug') ?? '').trim()
  const slugResult = validateSlugFormat(slug)
  if (!slugResult.ok) {
    return { error: slugResult.error }
  }

  const contentResult = validateWebArticleInput(inputFromFormData(formData))
  if (!contentResult.ok) {
    return { error: contentResult.errors.join(' · ') }
  }

  const supabase = await createClient()

  const slugError = await checkSlugAvailable(supabase, slug, null)
  if (slugError) {
    return { error: slugError }
  }

  const authorResult = await resolveAuthorId(supabase, formData)
  if ('error' in authorResult) {
    return { error: authorResult.error }
  }

  const { data: last } = await supabase
    .from('web_articles')
    .select('sort_order')
    .order('sort_order', { ascending: false })
    .limit(1)
    .maybeSingle()
  const nextOrder = last ? last.sort_order + 1 : 0

  const { data, error } = await supabase
    .from('web_articles')
    .insert({
      ...contentResult.data,
      slug,
      author_id: authorResult.authorId,
      sort_order: nextOrder,
    })
    .select('id')
    .maybeSingle()

  if (error) {
    return { error: error.message }
  }
  if (!data) {
    return { error: 'No se pudo crear la guía.' }
  }

  revalidateArticlePaths()
  return { ok: true }
}

export async function updateWebArticle(id: string, formData: FormData) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()

  const { data: current, error: currentError } = await supabase
    .from('web_articles')
    .select('slug, published_at')
    .eq('id', id)
    .maybeSingle()

  if (currentError) {
    return { error: currentError.message }
  }
  if (!current) {
    return {
      error:
        'No se pudo guardar: esta guía ya no existe (puede que la hayan borrado desde otra pestaña). Recargá la lista.',
    }
  }

  const slug = String(formData.get('slug') ?? '').trim()
  if (slug !== current.slug) {
    if (current.published_at != null) {
      return {
        error:
          'No se puede cambiar el slug de una guía que ya se publicó alguna vez: cambiarlo rompería su URL.',
      }
    }
    const slugResult = validateSlugFormat(slug)
    if (!slugResult.ok) {
      return { error: slugResult.error }
    }
    const slugError = await checkSlugAvailable(supabase, slug, id)
    if (slugError) {
      return { error: slugError }
    }
  }

  const contentResult = validateWebArticleInput(inputFromFormData(formData))
  if (!contentResult.ok) {
    return { error: contentResult.errors.join(' · ') }
  }

  const authorResult = await resolveAuthorId(supabase, formData)
  if ('error' in authorResult) {
    return { error: authorResult.error }
  }

  const { data, error } = await supabase
    .from('web_articles')
    .update({ ...contentResult.data, slug, author_id: authorResult.authorId })
    .eq('id', id)
    .select('id')
    .maybeSingle()

  if (error) {
    return { error: error.message }
  }
  if (!data) {
    return {
      error:
        'No se pudo guardar: esta guía ya no existe (puede que la hayan borrado desde otra pestaña). Recargá la lista.',
    }
  }

  revalidateArticlePaths()
  return { ok: true }
}

export async function setWebArticlePublished(id: string, published: boolean) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()

  if (!published) {
    const { data, error } = await supabase
      .from('web_articles')
      .update({ is_published: false })
      .eq('id', id)
      .select('id')
      .maybeSingle()

    if (error) {
      return { error: error.message }
    }
    if (!data) {
      return {
        error:
          'No se pudo actualizar: esta guía ya no existe (puede que la hayan borrado desde otra pestaña). Recargá la lista.',
      }
    }
    revalidateArticlePaths()
    return { ok: true }
  }

  // `published_at` se fija la primera vez que se publica
  // (`web_articles_publicado_chk`) y no se toca en publicaciones siguientes.
  const { data: current, error: currentError } = await supabase
    .from('web_articles')
    .select('published_at')
    .eq('id', id)
    .maybeSingle()

  if (currentError) {
    return { error: currentError.message }
  }
  if (!current) {
    return {
      error:
        'No se pudo actualizar: esta guía ya no existe (puede que la hayan borrado desde otra pestaña). Recargá la lista.',
    }
  }

  const { data, error } = await supabase
    .from('web_articles')
    .update({
      is_published: true,
      published_at: current.published_at ?? new Date().toISOString(),
    })
    .eq('id', id)
    .select('id')
    .maybeSingle()

  if (error) {
    return { error: error.message }
  }
  if (!data) {
    return {
      error:
        'No se pudo actualizar: esta guía ya no existe (puede que la hayan borrado desde otra pestaña). Recargá la lista.',
    }
  }

  revalidateArticlePaths()
  return { ok: true }
}

export async function deleteWebArticle(id: string) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.from('web_articles').delete().eq('id', id)

  if (error) {
    return { error: error.message }
  }

  revalidateArticlePaths()
  return { ok: true }
}

export async function reorderWebArticles(orderedIds: string[]) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const results = await Promise.all(
    orderedIds.map((id, index) =>
      supabase.from('web_articles').update({ sort_order: index }).eq('id', id),
    ),
  )

  const failed = results.find((r) => r.error)
  if (failed?.error) {
    return { error: failed.error.message }
  }

  revalidateArticlePaths()
  return { ok: true }
}
