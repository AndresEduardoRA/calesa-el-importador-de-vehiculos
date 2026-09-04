import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { ContactCategory } from '@/types/database'

export interface CategoriaWithCounts extends ContactCategory {
  companyCount: number
  personCount: number
}

/**
 * Todas las categorías (activas e inactivas) con conteos reales de empresas
 * y personas. `contact_person_categories` tiene filas del seed pero ninguna
 * UI de la app escribe ahí (el formulario de persona no tiene selector de
 * categorías, a propósito) — `personCount` va a reflejar solo el seed hasta
 * que un prompt futuro agregue ese selector.
 */
export async function getCategoriasData(): Promise<CategoriaWithCounts[]> {
  const supabase = await createClient()

  const [{ data: categorias }, { data: companyLinks }, { data: personLinks }] =
    await Promise.all([
      supabase
        .from('contact_categories')
        .select('*')
        .order('sort_order', { ascending: true })
        .returns<ContactCategory[]>(),
      supabase.from('contact_company_categories').select('category_id'),
      supabase.from('contact_person_categories').select('category_id'),
    ])

  const companyCountByCategory = new Map<string, number>()
  for (const link of companyLinks ?? []) {
    companyCountByCategory.set(
      link.category_id,
      (companyCountByCategory.get(link.category_id) ?? 0) + 1,
    )
  }

  const personCountByCategory = new Map<string, number>()
  for (const link of personLinks ?? []) {
    personCountByCategory.set(
      link.category_id,
      (personCountByCategory.get(link.category_id) ?? 0) + 1,
    )
  }

  return (categorias ?? []).map((c) => ({
    ...c,
    companyCount: companyCountByCategory.get(c.id) ?? 0,
    personCount: personCountByCategory.get(c.id) ?? 0,
  }))
}
