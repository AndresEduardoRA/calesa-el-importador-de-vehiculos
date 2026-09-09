import 'server-only'
import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import type { AppSettings } from '@/types/database'
import type { ExchangeMode } from '@/features/configuracion/lib/quote-settings'

export type { ExchangeMode }

export interface ExchangeRates {
  official: number
  blue: number
  /** Qué valores mostrar: `quote_exchange_mode`, con fallback a `both`. */
  mode: ExchangeMode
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
        'quote_official_dollar, quote_blue_dollar, quote_exchange_mode, rates_updated_at',
      )
      .eq('id', 1)
      .maybeSingle<AppSettings>()

    if (!data) {
      return null
    }

    return {
      official: data.quote_official_dollar,
      blue: data.quote_blue_dollar,
      mode: (data.quote_exchange_mode as ExchangeMode) ?? 'both',
      ratesUpdatedAt: data.rates_updated_at,
    }
  },
)
