import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { WebArticleCategory } from '@/types/database'

export interface WebArticleCategoryUsage {
  /** Guías (publicadas o no) que hoy tienen esta categoría. */
  total: number
  /** De esas, cuántas están publicadas — lo que de verdad se ve afectado si
   * se jubila o se renombra la categoría. */
  published: number
}

export interface WebArticleCategoriesData {
  categories: WebArticleCategory[]
  /** Uso por `category_id`, para poder avisar antes de jubilar o bloquear un
   * cambio de slug — una categoría sin entrada acá tiene uso cero. */
  usageById: Record<string, WebArticleCategoryUsage>
  loadError: string | null
}

/**
 * Trae el catálogo completo (activas y jubiladas, `getWebArticlesData` ya
 * hace su propio filtro para el formulario de guía) más cuántas guías usa
 * cada una. `web_articles` es una tabla chica de contenido de marketing —se
 * trae entera, mismo criterio que ya usa `getWebArticlesData()`—, no hace
 * falta acotarla por página.
 */
export async function getWebArticleCategoriesData(): Promise<WebArticleCategoriesData> {
  const supabase = await createClient()

  const [{ data: categories, error }, { data: articles }] = await Promise.all([
    supabase
      .from('web_article_categories')
      .select('*')
      .order('sort_order', { ascending: true }),
    supabase.from('web_articles').select('category_id, is_published'),
  ])

  const usageById: Record<string, WebArticleCategoryUsage> = {}
  for (const a of articles ?? []) {
    const usage = (usageById[a.category_id] ??= { total: 0, published: 0 })
    usage.total += 1
    if (a.is_published) {
      usage.published += 1
    }
  }

  return {
    categories: categories ?? [],
    usageById,
    loadError: error?.message ?? null,
  }
}
