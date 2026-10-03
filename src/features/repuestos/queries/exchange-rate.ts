import 'server-only'

import { getExchangeRates } from '@/features/configuracion/queries/exchange-rates'
import { isUsableRate, type PartsExchangeRate } from '../lib/money'

/**
 * El tipo de cambio que se usa para el total convertido de repuestos: **el
 * paralelo** de `app_settings.quote_blue_dollar` (bolivianos por dólar), con el
 * nombre que el dueño le puso en `/configuracion/cotizacion`. Es la tasa que la
 * app ya usa en todos los modos salvo «oficial» (`EXCHANGE_MODE_BASIS` en
 * `configuracion/lib/quote-settings.ts`), y repuestos no tiene un modo propio.
 *
 * `null` cuando no hay tipo de cambio configurado (o no es una tasa que se pueda
 * dividir): entonces **no se convierte nada** y no se inventa una tasa.
 *
 * Es una lectura de `configuracion` (la feature dueña del dato), la misma que
 * hace el layout del panel para todo rol; no hay una copia de la tasa acá.
 */
export async function getPartsExchangeRate(): Promise<PartsExchangeRate | null> {
  const rates = await getExchangeRates()
  if (!rates || !isUsableRate(rates.blue)) {
    return null
  }
  return {
    rate: rates.blue,
    label: rates.labels.blue,
    updatedAt: rates.ratesUpdatedAt,
  }
}
