import type { ImportSource } from '@/types/database'

/**
 * Allowlist de columnas de `app_settings` que el cotizador puede editar como
 * "valor por defecto", con el tipo esperado de cada una.
 *
 * Vive en `lib/` (y no junto a la action) porque un módulo `'use server'` sólo
 * puede exportar funciones async: la constante y el tipo se comparten entre la
 * action `updateQuoteSetting` y los XCells del cotizador.
 */
export const QUOTE_SETTING_TYPES = {
  // USA
  quote_ga_percent: 'number',
  quote_iva_percent: 'number',
  quote_ice_percent: 'number',
  quote_commission: 'number',
  quote_documentation: 'number',
  quote_hybrid_export_cost: 'number',
  quote_special_usa_account: 'number',
  // China
  quote_china_ga_percent: 'number',
  quote_china_iva_percent: 'number',
  quote_china_ice_percent: 'number',
  quote_china_export_docs: 'number',
  quote_china_crane: 'number',
  quote_china_logistics_commission: 'number',
  quote_china_entry_docs: 'number',
  // Compartidas
  quote_official_dollar: 'number',
  quote_blue_dollar: 'number',
  quote_unified_dollar: 'number',
  quote_fees_percent: 'number',
  quote_transfer_percent: 'number',
  quote_gasoline_dp_factor: 'number',
  quote_sure_percent: 'number',
  quote_flete: 'number',
  quote_gto_pto: 'number',
  quote_gto_garage: 'number',
  quote_utility: 'number',
  quote_policy_garage_invoice: 'number',
  quote_policy_agencia: 'number',
  quote_policy_gas_and_sao: 'number',
  quote_policy_sales_invoice: 'number',
  quote_policy_storage: 'number',
  quote_participation_guarantee_percent: 'number',
  // Modo de cotización
  quote_exchange_mode: 'string',
  quote_show_bob: 'boolean',
} as const

export type QuoteSettingKey = keyof typeof QUOTE_SETTING_TYPES

export type QuoteSettingValue = number | string | boolean

/** Valores admitidos por el RPC `update_quote_constants` para el modo. */
export const EXCHANGE_MODE_VALUES = [
  'official',
  'blue',
  'unified',
  'both',
] as const

/**
 * `exchange_mode` es `text` en la BD, pero la app solo usa estos 4 valores.
 * Vive acá, junto a la allowlist y al mapa por origen, para que la lista de
 * modos tenga una sola definición — `cotizaciones/types.ts` lo reexporta
 * porque es de donde lo importan ~20 archivos de esa feature.
 */
export type ExchangeMode = (typeof EXCHANGE_MODE_VALUES)[number]

/**
 * Qué modos tienen una LECTURA VÁLIDA en cada origen.
 *
 * CHINA SOLO TIENE DOS, y no es una limitación de la UI. `computeChinaQuote`
 * arma primero el total en bolivianos y recién después lo divide por el
 * paralelo (`china/lib/build-quote-china.ts`), así que
 * `total_usd_blue === total_usd` siempre: no existe una línea "oficial"
 * distinta que mostrar. `official` pintaría el número del paralelo con la
 * etiqueta equivocada, y `both` —que promete dos líneas— degeneraría en
 * "paralelo + Bs", justo lo que ya hace el checkbox «Ver total Bs». Lo que sí
 * decide el modo en China es si la cotización reconoce dos dólares o uno: con
 * `unified` el wizard deshabilita el dólar oficial y relabela el paralelo.
 *
 * Es la fuente única de la que salen los segmentados del cotizador, los radios
 * del ⚙ y la vista previa de `/configuracion/cotizacion`, que antes armaban su
 * propia copia literal de la lista cada uno.
 */
export const EXCHANGE_MODES_BY_SOURCE = {
  usa: EXCHANGE_MODE_VALUES,
  china: ['blue', 'unified'],
  office: EXCHANGE_MODE_VALUES,
} as const satisfies Record<ImportSource, readonly ExchangeMode[]>

/** `true` si `value` es un modo con lectura válida en ese origen. */
export function isExchangeModeForSource(
  source: ImportSource,
  value: string,
): value is ExchangeMode {
  return (EXCHANGE_MODES_BY_SOURCE[source] as readonly string[]).includes(value)
}

/**
 * Valida una pareja clave/valor contra la allowlist. Devuelve el mensaje de
 * error, o `null` si es válida.
 */
export function validateQuoteSetting(
  key: string,
  value: QuoteSettingValue,
): string | null {
  const expected = (QUOTE_SETTING_TYPES as Record<string, string | undefined>)[
    key
  ]
  if (!expected) {
    return `Ajuste desconocido: ${key}`
  }
  if (expected === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return 'Valor numérico inválido'
    }
    return null
  }
  if (expected === 'boolean') {
    return typeof value === 'boolean' ? null : 'Valor booleano inválido'
  }
  if (key === 'quote_exchange_mode') {
    return EXCHANGE_MODE_VALUES.includes(
      value as (typeof EXCHANGE_MODE_VALUES)[number],
    )
      ? null
      : 'Modo de cotización inválido'
  }
  return typeof value === 'string' ? null : 'Valor inválido'
}
