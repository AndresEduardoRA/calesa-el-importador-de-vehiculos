import {
  validateQuoteSetting,
  type QuoteSettingKey,
  type QuoteSettingValue,
} from '@/features/configuracion/lib/quote-settings'
import type { AppSettings, ImportSource } from '@/types/database'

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

// ── Los params de una versión, tipados por origen ───────────────────────────

/**
 * `quote_formula_versions.params` de un origen, con TODAS sus claves y todas
 * numéricas. Es lo que reciben los motores en lugar de `AppSettings`.
 *
 * Los tres tipos son deliberadamente **incompatibles entre sí**: a
 * `UsaFormulaParams` le faltan las siete `quote_china_*` y a
 * `ChinaFormulaParams` las nueve de USA, así que el compilador rechaza pasarle
 * los params de un origen al `default*Inputs` del otro. Esa es la mitad de la
 * defensa contra el error que ningún test detectaría: las 12 claves compartidas
 * (§1.4) nacen con el MISMO número en la v1 de USA y en la de China, así que
 * confundirlas hoy no movería ni un total — y el día que diverjan la separación
 * sería falsa.
 */
export type UsaFormulaParams = Record<(typeof USA_FORMULA_KEYS)[number], number>
export type ChinaFormulaParams = Record<
  (typeof CHINA_FORMULA_KEYS)[number],
  number
>
/** Oficina no tiene ninguno: es `{}`, y por eso `defaultOfficeInputs` no lo pide. */
export type OfficeFormulaParams = Record<
  (typeof OFFICE_FORMULA_KEYS)[number],
  number
>

export interface FormulaParamsBySource {
  usa: UsaFormulaParams
  china: ChinaFormulaParams
  office: OfficeFormulaParams
}

/**
 * Los dos tipos de cambio, que **no** se versionan y siguen viviendo en
 * `app_settings` bajo `update_quote_constants` (§1.2): se mueven varias veces
 * por semana desde el widget del topbar y ya están congelados por cotización en
 * columnas planas. Por eso los motores los reciben aparte de los `params`.
 */
export interface QuoteRates {
  blue_dollar: number
  official_dollar: number
}

export function quoteRates(
  s: Pick<AppSettings, 'quote_blue_dollar' | 'quote_official_dollar'>,
): QuoteRates {
  return {
    blue_dollar: s.quote_blue_dollar,
    official_dollar: s.quote_official_dollar,
  }
}

/**
 * ¿La clave la gobierna una versión, o sigue siendo de `update_quote_constants`?
 *
 * Las 28 versionadas son la unión de los tres conjuntos por origen; las 5
 * restantes son tipo de cambio (3) y presentación (2). Lo usan
 * `updateQuoteSetting` para enrutar y el ⚙ para decidir si el aviso habla de un
 * origen o de todo el sistema.
 */
export function isVersionedQuoteSetting(key: string): boolean {
  return (
    (USA_FORMULA_KEYS as readonly string[]).includes(key) ||
    (CHINA_FORMULA_KEYS as readonly string[]).includes(key)
  )
}

/**
 * Estrecha el `params` jsonb de una versión al tipo de su origen.
 *
 * Devuelve `null` si le falta una clave o si alguna no es un número finito: una
 * versión incompleta tiene que ser un error visible, no un `undefined` que se
 * propague hasta un total en `NaN`. **No** se completa desde `app_settings` —
 * eso sería el mirror que §5.5 descarta, y volvería a atar los dos orígenes a
 * la misma columna.
 */
export function readFormulaParams<S extends ImportSource>(
  source: S,
  raw: Record<string, unknown> | null | undefined,
): FormulaParamsBySource[S] | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const out: Record<string, number> = {}
  for (const key of FORMULA_KEYS_BY_SOURCE[source]) {
    const v = raw[key]
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      return null
    }
    out[key] = v
  }
  return out as FormulaParamsBySource[S]
}
