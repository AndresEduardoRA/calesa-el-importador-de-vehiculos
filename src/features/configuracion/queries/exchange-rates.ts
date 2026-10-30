import 'server-only'
import { getAppSettingsRow } from '@/lib/app-settings'
import {
  quoteExchangeLabels,
  type ExchangeMode,
  type QuoteExchangeLabels,
} from '@/features/configuracion/lib/quote-settings'

export type { ExchangeMode }

export interface ExchangeRates {
  official: number
  blue: number
  /**
   * `'unified'` sólo cuando los TRES orígenes (usa/china/office) tienen ese
   * modo como default — es un resumen de una pregunta de negocio ("¿un dólar
   * o dos?"), no el default de ningún origen en particular. Los tres defaults
   * reales viven en `quote-settings.ts#quoteDisplayDefaults`; acá sólo
   * decide la etiqueta "Uni"/"Par" del topbar y el label del modal de dólar.
   */
  mode: ExchangeMode
  labels: QuoteExchangeLabels
  /** Última vez que `blue`/`official` cambiaron de valor real. `null` = sin registro. */
  ratesUpdatedAt: string | null
}

/**
 * El tipo de cambio vigente, para el topbar de `(dashboard)`.
 *
 * Vive en `configuracion` porque es la feature dueña del dato: acá está
 * `updateDollarRates`, la única escritura. Reemplaza a la
 * `getAdminDashboardData()` del dashboard, que hacía este mismo `select` cuando
 * el tipo de cambio era una tarjeta del panel.
 *
 * Deriva de `getAppSettingsRow()` (una lectura de `app_settings` por request),
 * así que la llame quien la llame en el mismo render no paga otro round-trip.
 */
export async function getExchangeRates(): Promise<ExchangeRates | null> {
  const { data } = await getAppSettingsRow()

  if (!data) {
    return null
  }

  const allUnified =
    data.quote_exchange_mode_usa === 'unified' &&
    data.quote_exchange_mode_china === 'unified' &&
    data.quote_exchange_mode_office === 'unified' &&
    data.quote_exchange_mode_dealer === 'unified'

  return {
    official: data.quote_official_dollar,
    blue: data.quote_blue_dollar,
    mode: allUnified ? 'unified' : 'both',
    labels: quoteExchangeLabels(data),
    ratesUpdatedAt: data.rates_updated_at,
  }
}
