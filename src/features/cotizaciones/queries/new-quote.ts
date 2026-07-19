import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'
import type {
  AppSettings,
  CatalogCategory,
  LeadSafe,
  Vehicle,
} from '@/types/database'

export interface NewQuoteData {
  settings: AppSettings | null
  vehicles: Pick<Vehicle, 'id' | 'name' | 'lot'>[]
  leads: Pick<LeadSafe, 'id' | 'full_name'>[]
  categories: CatalogCategory[]
  catalogVehicles: CatalogVehicleCard[]
}

/** Todo lo que necesita el cotizador nuevo (settings + catálogos), en paralelo. */
export async function getNewQuoteData(): Promise<NewQuoteData> {
  const supabase = await createClient()

  const [
    { data: settings },
    { data: vehicles },
    { data: leads },
    { data: categories },
    { data: catalogVehicles },
  ] = await Promise.all([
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
      .from('leads_safe')
      .select('id, full_name')
      .order('full_name')
      .returns<Pick<LeadSafe, 'id' | 'full_name'>[]>(),
    supabase
      .from('catalog_categories')
      .select('*')
      .order('sort_order')
      .order('name')
      .returns<CatalogCategory[]>(),
    // Portada: solo la imagen de menor sort_order por vehículo (1 query, sin N+1).
    supabase
      .from('catalog_vehicles')
      .select('*, images:catalog_vehicle_images(url)')
      .order('sort_order')
      .order('sort_order', { referencedTable: 'catalog_vehicle_images' })
      .limit(1, { referencedTable: 'catalog_vehicle_images' })
      .returns<CatalogVehicleCard[]>(),
  ])

  return {
    settings: settings ?? null,
    vehicles: vehicles ?? [],
    leads: leads ?? [],
    categories: categories ?? [],
    catalogVehicles: catalogVehicles ?? [],
  }
}
