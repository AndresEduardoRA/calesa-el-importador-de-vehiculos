'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { checkAdminOrOwner } from '@/features/auth/lib/auth'
import {
  validateWebArticleInput,
  type WebArticleInput,
} from '@/features/configuracion/lib/web-articles-validation'
import { sanitizeArticleHtml } from '@/features/configuracion/lib/web-articles-html.server'
import { validateSlugFormat } from '@/features/configuracion/lib/web-articles-slug'
import {
  WEB_ARTICLE_COVER_BUCKET,
  webArticleCoverPathFromPublicUrl,
} from '@/features/configuracion/lib/web-article-cover-images'

type ServerClient = Awaited<ReturnType<typeof createClient>>

function revalidateArticlePaths() {
  revalidatePath('/configuracion/sitio-web')
  revalidatePath('/configuracion/sitio-web/guias')
}

function coverUrlFromFormData(formData: FormData): string | null {
  return String(formData.get('cover_url') ?? '').trim() || null
}

/**
 * Borra del bucket `web-articles` los objetos de `paths` que ya no
 * referencia ninguna fila de `web_articles`, ni como portada (`cover_url`)
 * ni intercalados en el cuerpo (`body_html`). Con nombrado por hash, un
 * mismo objeto puede ser la portada de una guía Y una imagen dentro del
 * cuerpo de otra —o de la misma—, así que las dos columnas cuentan siempre
 * juntas (ver `docs/DECISIONES.md`, 2026-09-15: contar solo `cover_url`
 * borraba un objeto que `body_html` seguía usando). Calco de
 * `cleanupOrphanOfficeObjects` (`@/features/catalogo/actions/office-actions.ts`)
 * en el resto: obligatorio con naming por hash, porque dos guías pueden
 * compartir el mismo objeto.
 *
 * Compara contra el PATH (`{sha256}.{ext}`), no la URL completa: el hash es
 * hexadecimal, así que no hay comodines de `LIKE` (`%`/`_`) que escapar.
 */
async function cleanupOrphanWebArticleObjects(
  supabase: ServerClient,
  paths: (string | null)[],
) {
  const seen = new Set<string>()
  for (const path of paths) {
    if (!path || seen.has(path)) {
      continue
    }
    seen.add(path)
    const { count } = await supabase
      .from('web_articles')
      .select('id', { count: 'exact' })
      .limit(0)
      .or(`cover_url.like.%${path}%,body_html.like.%${path}%`)
    if ((count ?? 0) === 0) {
      await supabase.storage.from(WEB_ARTICLE_COVER_BUCKET).remove([path])
    }
  }
}

/**
 * El HTML que manda el browser (el `editor.getHTML()` de
 * `article-body-editor.tsx`) nunca es de fiar: se sanitiza acá, una sola
 * vez, y `bodyHtml`/`bodyText`/`imagePaths` que ven el resto de esta acción
 * ya son el resultado — el mismo parseo entrega las tres
 * (`sanitizeArticleHtml`). `imagePaths` son los paths de las imágenes
 * intercaladas que sobrevivieron el sanitizado (ya subidas por el cliente al
 * bucket `web-articles`): las usa el rollback/refcount de acá abajo.
 */
function inputFromFormData(formData: FormData): {
  input: WebArticleInput
  imagePaths: string[]
} {
  const {
    html: bodyHtml,
    text: bodyText,
    imagePaths,
  } = sanitizeArticleHtml(String(formData.get('body_html') ?? ''))
  return {
    input: {
      title: String(formData.get('title') ?? ''),
      bodyHtml,
      bodyText,
      categoryId: String(formData.get('category_id') ?? ''),
      excerpt: String(formData.get('excerpt') ?? ''),
      seoTitle: String(formData.get('seo_title') ?? ''),
      seoDescription: String(formData.get('seo_description') ?? ''),
    },
    imagePaths,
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

  const { input, imagePaths } = inputFromFormData(formData)
  const contentResult = validateWebArticleInput(input)
  if (!contentResult.ok) {
    return { error: contentResult.errors.join(' · ') }
  }

  const supabase = await createClient()
  const coverUrl = coverUrlFromFormData(formData)
  const coverPath = coverUrl ? webArticleCoverPathFromPublicUrl(coverUrl) : null
  const newPaths = [coverPath, ...imagePaths]

  // No hay fila previa: cualquier falla de acá en adelante dejaría `coverUrl`
  // y las imágenes intercaladas del cuerpo (ya subidos por el cliente) sin
  // ninguna fila que los referencie — rollback real, no solo refcount en el
  // próximo reemplazo.
  async function fail(message: string) {
    await cleanupOrphanWebArticleObjects(supabase, newPaths)
    return { error: message }
  }

  const slugError = await checkSlugAvailable(supabase, slug, null)
  if (slugError) {
    return fail(slugError)
  }

  const authorResult = await resolveAuthorId(supabase, formData)
  if ('error' in authorResult) {
    return fail(authorResult.error)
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
      cover_url: coverUrl,
      author_id: authorResult.authorId,
      sort_order: nextOrder,
    })
    .select('id')
    .maybeSingle()

  if (error) {
    return fail(error.message)
  }
  if (!data) {
    return fail('No se pudo crear la guía.')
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
    .select('slug, published_at, cover_url, body_html')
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

  const { input, imagePaths: newImagePaths } = inputFromFormData(formData)
  const contentResult = validateWebArticleInput(input)
  if (!contentResult.ok) {
    return { error: contentResult.errors.join(' · ') }
  }

  const oldImagePaths = sanitizeArticleHtml(current.body_html ?? '').imagePaths
  const coverUrl = coverUrlFromFormData(formData)
  const coverChanged = coverUrl !== current.cover_url
  const coverPath = coverUrl ? webArticleCoverPathFromPublicUrl(coverUrl) : null

  // Si `coverUrl`/`newImagePaths` son objetos recién subidos por el cliente,
  // una falla de acá en adelante los deja sin ninguna referencia: rollback
  // real, igual que en `createWebArticle`. Seguro de llamar incondicional —
  // lo que la fila (sin tocar, porque el update falló) sigue referenciando
  // no se borra: el refcount lo protege igual.
  async function fail(message: string) {
    await cleanupOrphanWebArticleObjects(supabase, [
      coverPath,
      ...newImagePaths,
    ])
    return { error: message }
  }

  const authorResult = await resolveAuthorId(supabase, formData)
  if ('error' in authorResult) {
    return fail(authorResult.error)
  }

  const { data, error } = await supabase
    .from('web_articles')
    .update({
      ...contentResult.data,
      slug,
      cover_url: coverUrl,
      author_id: authorResult.authorId,
    })
    .eq('id', id)
    .select('id')
    .maybeSingle()

  if (error) {
    return fail(error.message)
  }
  if (!data) {
    return fail(
      'No se pudo guardar: esta guía ya no existe (puede que la hayan borrado desde otra pestaña). Recargá la lista.',
    )
  }

  // Reemplazo/quite de portada e imágenes del cuerpo: lo que se dejó de usar
  // de este lado de la fila — refcount antes de borrarlo, por si otra guía
  // comparte el mismo objeto (portada de una, imagen intercalada de otra).
  const droppedCoverPath =
    coverChanged && current.cover_url
      ? webArticleCoverPathFromPublicUrl(current.cover_url)
      : null
  const droppedImagePaths = oldImagePaths.filter(
    (path) => !newImagePaths.includes(path),
  )
  await cleanupOrphanWebArticleObjects(supabase, [
    droppedCoverPath,
    ...droppedImagePaths,
  ])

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

  // Se lee ANTES del DELETE: después ya no hay a quién preguntarle qué
  // portada o imágenes intercaladas en el cuerpo tenía esta guía.
  const { data: current } = await supabase
    .from('web_articles')
    .select('cover_url, body_html')
    .eq('id', id)
    .maybeSingle()

  const { error } = await supabase.from('web_articles').delete().eq('id', id)

  if (error) {
    return { error: error.message }
  }

  if (current) {
    const coverPath = current.cover_url
      ? webArticleCoverPathFromPublicUrl(current.cover_url)
      : null
    const { imagePaths } = sanitizeArticleHtml(current.body_html ?? '')
    await cleanupOrphanWebArticleObjects(supabase, [coverPath, ...imagePaths])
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
