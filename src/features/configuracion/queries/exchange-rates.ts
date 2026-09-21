import 'server-only'
import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import type { AppSettings } from '@/types/database'
import {
  quoteExchangeLabels,
  type ExchangeMode,
  type QuoteExchangeLabels,
} from '@/features/configuracion/lib/quote-settings'

export type { ExchangeMode }

export interface ExchangeRates {
  official: number
  blue: number
  /** Se carga para los motores; el widget superior sigue mostrando dos tasas. */
  customs: number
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
 * `cache()` porque la llama el layout, que corre en cada request de todas las
 * rutas del grupo: si otro consumidor aparece en el mismo render, no paga un
 * segundo round-trip.
 */
export const getExchangeRates = cache(
  async (): Promise<ExchangeRates | null> => {
    const supabase = await createClient()

    const { data } = await supabase
      .from('app_settings')
      .select(
        'quote_official_dollar, quote_blue_dollar, quote_customs_dollar, quote_exchange_mode_usa, quote_exchange_mode_china, quote_exchange_mode_office, quote_label_official, quote_label_blue, quote_label_unified, quote_label_customs, rates_updated_at',
      )
      .eq('id', 1)
      .maybeSingle<AppSettings>()

    if (!data) {
      return null
    }

    const allUnified =
      data.quote_exchange_mode_usa === 'unified' &&
      data.quote_exchange_mode_china === 'unified' &&
      data.quote_exchange_mode_office === 'unified'

    return {
      official: data.quote_official_dollar,
      blue: data.quote_blue_dollar,
      customs: data.quote_customs_dollar,
      mode: allUnified ? 'unified' : 'both',
      labels: quoteExchangeLabels(data),
      ratesUpdatedAt: data.rates_updated_at,
    }
  },
)
