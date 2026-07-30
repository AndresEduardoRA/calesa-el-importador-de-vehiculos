import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { AppSettings, CatalogCategory, Vehicle } from '@/types/database'

export interface NewQuoteData {
  settings: AppSettings | null
  vehicles: Pick<Vehicle, 'id' | 'name' | 'lot'>[]
  categories: CatalogCategory[]
}

/**
 * Todo lo que necesita el cotizador nuevo (settings + catálogos), en
 * paralelo. Ni los leads ni el catálogo China viajan por acá: el tab Cliente
 * (`QuoteClientTab`) los pide por lotes vía `fetchQuoteLeads` y el tab Catálogo
 * vía `fetchCatalogVehicles` (10 por página), en vez de traer las tablas
 * completas en esta carga. Las categorías sí: es una tabla chica que alimenta
 * las pills y el select del alta.
 */
export async function getNewQuoteData(): Promise<NewQuoteData> {
  const supabase = await createClient()

  const [{ data: settings }, { data: vehicles }, { data: categories }] =
    await Promise.all([
      supabase
        .from('app_settings')
        .select('*')
        .eq('id', 1)
        .maybeSingle<AppSettings>(),
      supabase
        .from('vehicles')
        .select('id, name, lot')
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .returns<Pick<Vehicle, 'id' | 'name' | 'lot'>[]>(),
      supabase
        .from('catalog_categories')
        .select('*')
        .order('sort_order')
        .order('name')
        .returns<CatalogCategory[]>(),
    ])

  return {
    settings: settings ?? null,
    vehicles: vehicles ?? [],
    categories: categories ?? [],
  }
}
