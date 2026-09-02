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

export async function getCotizacionConfigData(): Promise<CotizacionConfigData> {
  const supabase = await createClient()

  const [{ data: settings }, usaHistory, chinaHistory, officeHistory] =
    await Promise.all([
      supabase
        .from('app_settings')
        .select('*')
        .eq('id', 1)
        .maybeSingle<AppSettings>(),
      getFormulaVersionHistory('usa'),
      getFormulaVersionHistory('china'),
      getFormulaVersionHistory('office'),
    ])

  return {
    settings: settings ?? null,
    usaHistory,
    chinaHistory,
    officeHistory,
  }
}
