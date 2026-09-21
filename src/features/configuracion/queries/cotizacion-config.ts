import 'server-only'
import { createClient } from '@/lib/supabase/server'
import {
  getFormulaVersionHistory,
  type FormulaVersionHistoryRow,
} from '@/features/cotizaciones/queries/formula-versions'
import type { AppSettings } from '@/types/database'

export type CotizacionConfigData = {
  settings: AppSettings | null
  usaHistory: FormulaVersionHistoryRow[]
  chinaHistory: FormulaVersionHistoryRow[]
  officeHistory: FormulaVersionHistoryRow[]
}

/**
 * `canSeeFormulas` en falso (ver `canSeeQuoteFormulas()`) salta las tres
 * lecturas de historial: un admin no las va a ver en pantalla, así que no
 * hace falta traerlas.
 */
export async function getCotizacionConfigData(
  canSeeFormulas: boolean,
): Promise<CotizacionConfigData> {
  const supabase = await createClient()

  const [{ data: settings }, usaHistory, chinaHistory, officeHistory] =
    await Promise.all([
      supabase
        .from('app_settings')
        .select('*')
        .eq('id', 1)
        .maybeSingle<AppSettings>(),
      canSeeFormulas ? getFormulaVersionHistory('usa') : Promise.resolve([]),
      canSeeFormulas ? getFormulaVersionHistory('china') : Promise.resolve([]),
      canSeeFormulas ? getFormulaVersionHistory('office') : Promise.resolve([]),
    ])

  return {
    settings: settings ?? null,
    usaHistory,
    chinaHistory,
    officeHistory,
  }
}
