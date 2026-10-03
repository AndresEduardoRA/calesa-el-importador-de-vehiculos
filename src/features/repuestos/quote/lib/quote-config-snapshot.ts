/**
 * La foto «viva» con la que la pantalla de una cotización NUEVA calcula mientras se arma
 * (B10b): la misma forma que `create_part_quote` guarda en `part_quotes.config_snapshot`,
 * pero armada en el servidor de Next a partir de la configuración vigente. Sirve sólo para
 * la vista previa: **al guardar, la base arma la foto de verdad y la acción recalcula
 * todo con ella** (`resolveForSave`), así que una configuración que cambie entre medio no
 * deja un total que no corresponda a la foto de la cotización.
 *
 * Replica a propósito las reglas de la función SQL: los tramos **activos** de la moneda,
 * **todas** las cajas por tipo de la moneda y los tamaños **activos** de la moneda; y
 * «sin configuración en esa moneda» = ni un tramo, ni una caja, ni un tamaño.
 * Puro: sin I/O ni React.
 */

import type { PartCurrency } from '@/types/database'
import type { LocalRounding, QuoteSnapshot } from './quote-snapshot'

export interface LiveSettings {
  id: number
  importFactor: number
  localSurcharge: number
  localRounding: LocalRounding
}

export interface LiveBracket {
  minCost: number
  maxCost: number
  amount: number
  currency: PartCurrency
  isActive: boolean
}

export interface LiveBoxRate {
  partTypeId: string
  partTypeName: string
  amount: number
  currency: PartCurrency
}

export interface LiveBoxSize {
  amount: number
  currency: PartCurrency
  isActive: boolean
}

export interface LiveConfig {
  settings: LiveSettings
  brackets: readonly LiveBracket[]
  boxRates: readonly LiveBoxRate[]
  boxSizes: readonly LiveBoxSize[]
}

/**
 * La foto de una moneda, o `null` si esa moneda no tiene NADA cargado («Falta configurar
 * en BOB»): el cotizador no la ofrece para armar una cotización.
 */
export function buildLiveSnapshot(
  config: LiveConfig,
  currency: PartCurrency,
): QuoteSnapshot | null {
  const brackets = config.brackets
    .filter((b) => b.isActive && b.currency === currency)
    .map((b) => ({ minCost: b.minCost, maxCost: b.maxCost, amount: b.amount }))
    .sort((a, b) => a.minCost - b.minCost)
  const boxRates = config.boxRates
    .filter((r) => r.currency === currency)
    .map((r) => ({
      partTypeId: r.partTypeId,
      partTypeName: r.partTypeName,
      amount: r.amount,
    }))
  const boxSizes = config.boxSizes
    .filter((z) => z.isActive && z.currency === currency)
    .map((z) => z.amount)
    .sort((a, b) => a - b)

  if (brackets.length === 0 && boxRates.length === 0 && boxSizes.length === 0) {
    return null
  }
  return {
    version: 1,
    currency,
    settings: {
      id: config.settings.id,
      importFactor: config.settings.importFactor,
      localSurcharge: config.settings.localSurcharge,
      localRounding: config.settings.localRounding,
    },
    brackets,
    boxRates,
    boxSizes,
  }
}
