import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { WebArticle } from '@/types/database'

export interface AuthorOption {
  id: string
  full_name: string
  avatar_url: string | null
}

export interface CategoryOption {
  id: string
  slug: string
  label: string
}

export interface WebArticlesData {
  articles: WebArticle[]
  /** Perfiles elegibles para asignar como autor: `is_public_profile = true`,
   * porque `web.guias` publica nombre y foto de quien se ponga acá. */
  authorOptions: AuthorOption[]
  /** Perfiles referenciados por `author_id` en `articles`, elegibles o no —
   * para poder mostrar el nombre de un autor al que ya no le corresponde
   * salir en `authorOptions` (le sacaron `is_public_profile` después). */
  authorsById: Record<string, AuthorOption>
  /** Categorías elegibles para una guía nueva: `is_active = true`, ordenadas
   * por `sort_order` (catálogo `web_article_categories`, ver
   * docs/DECISIONES.md 2026-09-15). */
  categoryOptions: CategoryOption[]
  /** Todas las categorías (activas y jubiladas) por id — para poder mostrar
   * la etiqueta de una guía cuya categoría ya no está en `categoryOptions`. */
  categoriesById: Record<string, CategoryOption>
  loadError: string | null
}

export async function getWebArticlesData(): Promise<WebArticlesData> {
  const supabase = await createClient()

  const { data: articles, error } = await supabase
    .from('web_articles')
    .select('*')
    .order('sort_order', { ascending: true })

  const authorIds = [
    ...new Set(
      (articles ?? [])
        .map((a) => a.author_id)
        .filter((id): id is string => id != null),
    ),
  ]

  const [
    { data: authorOptions },
    { data: referencedAuthors },
    { data: categories },
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, full_name, avatar_url')
      .eq('is_public_profile', true)
      .order('full_name'),
    authorIds.length > 0
      ? supabase
          .from('profiles')
          .select('id, full_name, avatar_url')
          .in('id', authorIds)
      : Promise.resolve({ data: [] as AuthorOption[] }),
    supabase
      .from('web_article_categories')
      .select('id, slug, label, is_active')
      .order('sort_order', { ascending: true }),
  ])

  return {
    articles: articles ?? [],
    authorOptions: authorOptions ?? [],
    authorsById: Object.fromEntries(
      (referencedAuthors ?? []).map((p) => [p.id, p]),
    ),
    categoryOptions: (categories ?? [])
      .filter((c) => c.is_active)
      .map(({ id, slug, label }) => ({ id, slug, label })),
    categoriesById: Object.fromEntries(
      (categories ?? []).map((c) => [
        c.id,
        { id: c.id, slug: c.slug, label: c.label },
      ]),
    ),
    loadError: error?.message ?? null,
  }
}
