import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getDepreciationFactors } from '@/features/cotizaciones/queries/depreciation'
import {
  getPublishedFormulaVersions,
  type PublishedFormulas,
} from '@/features/cotizaciones/queries/formula-versions'
import type { DepreciationTables } from '@/features/cotizaciones/depreciation'
import type { AppSettings, CatalogCategory, Vehicle } from '@/types/database'

export interface NewQuoteData {
  /**
   * Sólo aporta lo que NO se versiona: los dos tipos de cambio y el modo de
   * presentación y opciones visibles del encabezado. Las 28 constantes de
   * cálculo salen de `formulas`.
   */
  settings: AppSettings | null
  /**
   * Las tres versiones publicadas de la fórmula, una por origen. `null` si
   * falta alguna: la página muestra la misma tarjeta que cuando falta
   * `settings`, en vez de calcular con números inventados.
   */
  formulas: PublishedFormulas | null
  vehicles: Pick<Vehicle, 'id' | 'name' | 'lot'>[]
  categories: CatalogCategory[]
  depreciation: DepreciationTables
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

  const [
    { data: settings },
    formulas,
    { data: vehicles },
    { data: categories },
    depreciation,
  ] = await Promise.all([
    supabase
      .from('app_settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle<AppSettings>(),
    getPublishedFormulaVersions(),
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
    // Solo las activas: las pills del cotizador no ofrecen factores dados de
    // baja. El editor las pide con `includeInactive` para poder reactivarlas.
    getDepreciationFactors(),
  ])

  return {
    settings: settings ?? null,
    formulas,
    vehicles: vehicles ?? [],
    categories: categories ?? [],
    depreciation,
  }
}

/**
 * Chequeo liviano de "¿se puede cotizar?" — mismo criterio que la tarjeta de
 * error de `/cotizaciones/nuevo` (`settings && formulas`), sin traer
 * `vehicles`/`categories`/`depreciation`. Todo-o-nada y no por origen: hoy el
 * cotizador entero se cae si falta la configuración de CUALQUIER origen, así
 * que no hay (ni hace falta) un "¿está listo solo China?" independiente.
 *
 * Lo usan los botones "Cotizar" de los quick-drawers (vehículos, catálogo)
 * para no mandar a nadie a esa tarjeta de error sin avisar antes del click.
 */
export async function isQuotingReady(): Promise<boolean> {
  const supabase = await createClient()
  const [{ data: settings }, formulas] = await Promise.all([
    supabase.from('app_settings').select('id').eq('id', 1).maybeSingle(),
    getPublishedFormulaVersions(),
  ])
  return settings != null && formulas != null
}
