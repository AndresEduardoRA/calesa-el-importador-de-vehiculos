import {
  validateQuoteSetting,
  type QuoteSettingKey,
  type QuoteSettingValue,
} from '@/features/configuracion/lib/quote-settings'
import type { ImportSource } from '@/types/database'

/**
 * Vocabulario de `quote_formula_versions.params`: qué claves de
 * `QUOTE_SETTING_TYPES` pertenecen a la fórmula de cada origen (USA / China /
 * Oficina), cuáles son tipo de cambio y cuáles son de presentación — estas
 * últimas dos NUNCA se versionan (ver docs/formulas-versionadas.md §1.2).
 *
 * Espejo de `validate_quote_formula_params` en SQL
 * (`supabase/migrations/20260827000000_quote_formula_versions.sql`) — ese es
 * el candado real, porque PostgREST expone las tres RPC de escritura directo
 * al navegador. Esto de acá es el feedback rápido en el editor; si algún día
 * divergen, manda la base.
 */

/** Compartidas: hoy las leen los DOS motores (USA y China) de la misma
 * columna de `app_settings` — ver docs/formulas-versionadas.md §1.4. */
const SHARED_FORMULA_KEYS = [
  'quote_gasoline_dp_factor',
  'quote_transfer_percent',
  'quote_sure_percent',
  'quote_flete',
  'quote_gto_pto',
  'quote_gto_garage',
  'quote_utility',
  'quote_policy_garage_invoice',
  'quote_policy_agencia',
  'quote_policy_gas_and_sao',
  'quote_policy_sales_invoice',
  'quote_policy_storage',
] as const satisfies readonly QuoteSettingKey[]

export const USA_FORMULA_KEYS = [
  'quote_commission',
  'quote_documentation',
  'quote_fees_percent',
  'quote_hybrid_export_cost',
  'quote_special_usa_account',
  'quote_ga_percent',
  'quote_iva_percent',
  'quote_ice_percent',
  'quote_participation_guarantee_percent',
  ...SHARED_FORMULA_KEYS,
] as const satisfies readonly QuoteSettingKey[]

export const CHINA_FORMULA_KEYS = [
  'quote_china_export_docs',
  'quote_china_crane',
  'quote_china_logistics_commission',
  'quote_china_entry_docs',
  'quote_china_ga_percent',
  'quote_china_iva_percent',
  'quote_china_ice_percent',
  ...SHARED_FORMULA_KEYS,
] as const satisfies readonly QuoteSettingKey[]

/** Oficina no tiene ningún parámetro versionable: una venta en plaza no importa nada. */
export const OFFICE_FORMULA_KEYS =
  [] as const satisfies readonly QuoteSettingKey[]

/** Tipo de cambio: se mueve varias veces por semana y ya está congelado por
 * cotización en columnas planas. Meterlo en la versión ahogaría el historial. */
export const RATE_KEYS = [
  'quote_official_dollar',
  'quote_blue_dollar',
  'quote_unified_dollar',
] as const satisfies readonly QuoteSettingKey[]

/** No entran a ningún cálculo: eligen qué columna se muestra. */
export const PRESENTATION_KEYS = [
  'quote_exchange_mode',
  'quote_show_bob',
] as const satisfies readonly QuoteSettingKey[]

type ListedKey =
  | (typeof USA_FORMULA_KEYS)[number]
  | (typeof CHINA_FORMULA_KEYS)[number]
  | (typeof OFFICE_FORMULA_KEYS)[number]
  | (typeof RATE_KEYS)[number]
  | (typeof PRESENTATION_KEYS)[number]

type AssertTrue<T extends true> = T

/**
 * Guarda de exhaustividad en tiempo de compilación: si `QUOTE_SETTING_TYPES`
 * gana una clave 34 que no se agregó a ninguno de los cinco conjuntos de
 * arriba, este archivo deja de compilar acá — "Type 'false' does not satisfy
 * the constraint 'true'" — hasta que alguien la clasifique.
 */
export type AllQuoteSettingKeysClassified = AssertTrue<
  [QuoteSettingKey] extends [ListedKey] ? true : false
>

export const FORMULA_KEYS_BY_SOURCE: Record<
  ImportSource,
  readonly QuoteSettingKey[]
> = {
  usa: USA_FORMULA_KEYS,
  china: CHINA_FORMULA_KEYS,
  office: OFFICE_FORMULA_KEYS,
}

/**
 * Valida `params` de una versión de fórmula contra el vocabulario de su
 * origen, reusando `validateQuoteSetting` para el tipo de cada valor.
 * Devuelve el mensaje de error, o `null` si es válido.
 */
export function validateFormulaParams(
  source: ImportSource,
  params: Record<string, unknown>,
): string | null {
  const allowed = new Set<string>(FORMULA_KEYS_BY_SOURCE[source])
  for (const [key, value] of Object.entries(params)) {
    if (!allowed.has(key)) {
      return `La clave "${key}" no pertenece a la fórmula de ${source} (o es tipo de cambio / presentación, que no se versiona)`
    }
    const invalid = validateQuoteSetting(key, value as QuoteSettingValue)
    if (invalid) {
      return invalid
    }
  }
  return null
}
