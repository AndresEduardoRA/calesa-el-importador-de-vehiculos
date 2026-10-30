import 'server-only'
import { getAppSettingsRow } from '@/lib/app-settings'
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
  dealerHistory: FormulaVersionHistoryRow[]
}

/**
 * `canSeeFormulas` en falso (ver `canSeeQuoteFormulas()`) salta las cuatro
 * lecturas de historial: un admin no las va a ver en pantalla, así que no
 * hace falta traerlas.
 */
export async function getCotizacionConfigData(
  canSeeFormulas: boolean,
): Promise<CotizacionConfigData> {
  const [
    { data: settings },
    usaHistory,
    chinaHistory,
    officeHistory,
    dealerHistory,
  ] = await Promise.all([
    getAppSettingsRow(),
    canSeeFormulas ? getFormulaVersionHistory('usa') : Promise.resolve([]),
    canSeeFormulas ? getFormulaVersionHistory('china') : Promise.resolve([]),
    canSeeFormulas ? getFormulaVersionHistory('office') : Promise.resolve([]),
    canSeeFormulas ? getFormulaVersionHistory('dealer') : Promise.resolve([]),
  ])

  return {
    settings: settings ?? null,
    usaHistory,
    chinaHistory,
    officeHistory,
    dealerHistory,
  }
}
