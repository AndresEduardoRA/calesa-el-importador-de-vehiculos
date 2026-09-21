import 'server-only'
import { createClient } from '@/lib/supabase/server'
import {
  getFormulaVersionHistory,
  type FormulaVersionHistoryRow,
} from '@/features/cotizaciones/queries/formula-versions'
import {
  gasolineDpDefaultsFromRows,
  type GasolineDpDefaults,
  type PublishedFormulaParamsRow,
} from '@/features/configuracion/lib/gasoline-dp-defaults'
import type { AppSettings } from '@/types/database'

export type CotizacionConfigData = {
  settings: AppSettings | null
  usaHistory: FormulaVersionHistoryRow[]
  chinaHistory: FormulaVersionHistoryRow[]
  officeHistory: FormulaVersionHistoryRow[]
  gasolineDpDefaults: GasolineDpDefaults
}

/**
 * `canSeeFormulas` en falso (ver `canSeeQuoteFormulas()`) salta las tres
 * lecturas de historial: un admin no las va a ver en pantalla, así que no
 * hace falta traerlas. La consulta acotada del factor DP corre siempre y se
 * reduce a dos números antes de salir de esta capa server-only.
 */
export async function getCotizacionConfigData(
  canSeeFormulas: boolean,
): Promise<CotizacionConfigData> {
  const supabase = await createClient()

  const [
    { data: settings },
    { data: factorRows },
    usaHistory,
    chinaHistory,
    officeHistory,
  ] = await Promise.all([
    supabase
      .from('app_settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle<AppSettings>(),
    supabase
      .from('quote_formula_versions')
      .select('import_source, params')
      .eq('status', 'published')
      .in('import_source', ['usa', 'china'])
      .returns<PublishedFormulaParamsRow[]>(),
    canSeeFormulas ? getFormulaVersionHistory('usa') : Promise.resolve([]),
    canSeeFormulas ? getFormulaVersionHistory('china') : Promise.resolve([]),
    canSeeFormulas ? getFormulaVersionHistory('office') : Promise.resolve([]),
  ])

  return {
    settings: settings ?? null,
    usaHistory,
    chinaHistory,
    officeHistory,
    gasolineDpDefaults: gasolineDpDefaultsFromRows(factorRows ?? []),
  }
}
