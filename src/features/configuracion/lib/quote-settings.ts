import type { AppSettings, ImportSource } from '@/types/database'
import { isImportSource } from '@/lib/import-source'

/**
 * Allowlist de claves que el cotizador puede editar como "valor por defecto",
 * con el tipo esperado de cada una. Casi todas son columnas de `app_settings`;
 * las ocho `quote_dealer_*` no: nacieron versionadas y viven sólo en
 * `quote_formula_versions.params` (las versionadas las enruta
 * `isVersionedQuoteSetting`, y las columnas que sí escribe
 * `update_quote_constants` son `UnversionedQuoteSettingKey`).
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
  quote_china_deconsolidation: 'number',
  quote_china_land_transport: 'number',
  quote_china_logistics_commission: 'number',
  quote_china_entry_docs: 'number',
  // Compra dealer USA (sólo versionadas, sin columna en app_settings)
  quote_dealer_transport_20: 'number',
  quote_dealer_transport_40: 'number',
  quote_dealer_hybrid_export_20: 'number',
  quote_dealer_hybrid_export_40: 'number',
  quote_dealer_fees_percent: 'number',
  quote_dealer_crane: 'number',
  quote_dealer_commission: 'number',
  quote_dealer_documentation: 'number',
  // Compartidas
  quote_official_dollar: 'number',
  quote_blue_dollar: 'number',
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
  // Modo de cotización — uno por origen, no un solo default global (ver
  // EXCHANGE_MODES_BY_SOURCE más abajo para el porqué de China).
  quote_exchange_mode_usa: 'string',
  quote_exchange_mode_china: 'string',
  quote_exchange_mode_office: 'string',
  quote_exchange_mode_dealer: 'string',
  quote_show_bob_usa: 'boolean',
  quote_show_bob_china: 'boolean',
  quote_show_bob_office: 'boolean',
  quote_show_bob_dealer: 'boolean',
  // Qué opciones aparecen en el selector de tipo de cambio del encabezado.
  // Son independientes por origen; no ocultan los XCell de las tasas.
  quote_show_exchange_mode_official_usa: 'boolean',
  quote_show_exchange_mode_blue_usa: 'boolean',
  quote_show_exchange_mode_unified_usa: 'boolean',
  quote_show_exchange_mode_both_usa: 'boolean',
  quote_show_exchange_mode_official_china: 'boolean',
  quote_show_exchange_mode_blue_china: 'boolean',
  quote_show_exchange_mode_unified_china: 'boolean',
  quote_show_exchange_mode_both_china: 'boolean',
  quote_show_exchange_mode_official_office: 'boolean',
  quote_show_exchange_mode_blue_office: 'boolean',
  quote_show_exchange_mode_unified_office: 'boolean',
  quote_show_exchange_mode_both_office: 'boolean',
  quote_show_exchange_mode_official_dealer: 'boolean',
  quote_show_exchange_mode_blue_dealer: 'boolean',
  quote_show_exchange_mode_unified_dealer: 'boolean',
  quote_show_exchange_mode_both_dealer: 'boolean',
  // Nombres visibles de los tipos de dólar — editables desde
  // /configuracion/cotizacion, se resuelven en render (20260920110000).
  quote_label_official: 'string',
  quote_label_blue: 'string',
  quote_label_unified: 'string',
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
 * CHINA TIENE LOS CUATRO desde que existe un total "oficial" derivable: el
 * motor (`computeChinaQuote`, `china/lib/build-quote-china.ts`) arma primero
 * el total en bolivianos y recién después lo divide por el paralelo —
 * `total_usd_blue === total_usd` sigue siendo cierto siempre, esa columna
 * sigue siendo el paralelo — pero `china_snapshot` guarda los ocho
 * componentes en dólares (`purchase_china`, `export_docs`, `transfer`,
 * `crane`, `transport`, `logistics_commission`, `entry_docs`, `policy_usd`)
 * y sumarlos da un total "oficial" real, distinto del paralelo por la
 * póliza (el único tramo pagado al TC oficial): ver
 * `chinaNominalTotalUsd` en `china/lib/build-quote-china.ts`. `official` y
 * `both` pasaron de "no tienen nada que mostrar" a "se derivan en
 * presentación, sin tocar ninguna columna". Con `unified` el wizard
 * deshabilita el dólar oficial y lo coacciona al paralelo antes del motor
 * (`engineOfficialDollar`, abajo) y relabela el paralelo. Eso vale hoy para
 * China, USA y Compra dealer; Oficina es un solo precio y sigue siendo sólo
 * presentación.
 *
 * Es la fuente única de la que salen los segmentados del cotizador, los radios
 * del ⚙ y la vista previa de `/configuracion/cotizacion`, que antes armaban su
 * propia copia literal de la lista cada uno.
 */
export const EXCHANGE_MODES_BY_SOURCE = {
  usa: EXCHANGE_MODE_VALUES,
  // 'blue'/'unified' primero: son los dos modos que ya tenía China antes de
  // ganar 'official'/'both', y el orden decide el default (`[0]`, ver
  // `defaultExchangeModeForSource`/`resolvePreviewControls`) y el orden del
  // segmentado — agregar los dos nuevos al final no reordena los que ya había.
  china: ['blue', 'unified', 'official', 'both'],
  office: EXCHANGE_MODE_VALUES,
  // Compra dealer USA lee sus columnas como USA (nominal, paralelo y Bs), así
  // que tiene los mismos cuatro. Su default es `blue` por la columna, no por
  // el orden.
  dealer: EXCHANGE_MODE_VALUES,
} as const satisfies Record<ImportSource, readonly ExchangeMode[]>

/** `true` si `value` es un modo con lectura válida en ese origen. */
export function isExchangeModeForSource(
  source: ImportSource,
  value: string,
): value is ExchangeMode {
  return (EXCHANGE_MODES_BY_SOURCE[source] as readonly string[]).includes(value)
}

// ── Modo de cambio → tasa + etiqueta ────────────────────────────────────────

/** Las dos tasas de origen que un modo resuelve entre sí. El nombre de la
 * segunda es `parallel`, no `blue`, para coincidir con `RateBasis`
 * (`share/lib/quote-appraisal-amounts.ts`) — mismo concepto, dos vocabularios
 * que ya convivían en la app (`blue_dollar` en `quotes`/los wizards,
 * `parallel` en la tabla de montos del avalúo). */
export interface ExchangeRatePair<T = number> {
  official: T
  parallel: T
}

export interface ResolvedExchangeRate<T = number> {
  /** La tasa (o el monto ya expresado en esa base) que corresponde a este modo. */
  rate: T
  /** Cuál de las dos tasas de `ExchangeRatePair` se usó. */
  basis: 'official' | 'parallel'
  /** Etiqueta canónica de la tasa resuelta; `null` en `'both'`, que muestra
   * oficial y paralelo aparte y no tiene una etiqueta "primaria" única.
   * Variantes cortas ("Uni"/"Par") o con sufijo ("(Bs)") se componen en el
   * caller a partir de ésta — no viven acá para no multiplicar abreviaturas. */
  label: string | null
  /** Cómo se llama el campo "paralelo" bajo este modo. Sólo cambia en
   * `'unified'` (declara un solo dólar y lo llama "Unificado"); en los otros
   * tres modos el campo paralelo sigue llamándose "Paralelo" aunque el modo
   * no sea `'blue'` — es el nombre del INPUT, no la etiqueta del total. */
  parallelFieldLabel: string
}

/**
 * Nombres visibles de los tres tipos de dólar que tienen modo.
 * `rateForMode`/`exchangeModeOptions` la reciben en vez de traer el nombre a
 * mano, para que renombrar un tipo desde `/configuracion/cotizacion` se vea
 * en todos lados sin tocar código — incluida una cotización vieja al
 * re-exportarse: el nombre se resuelve en render, nunca se congela.
 */
export interface QuoteExchangeLabels {
  official: string
  blue: string
  unified: string
}

/** Espeja el `DEFAULT` de las tres columnas — mismo rol que
 * `FALLBACK_QUOTE_DISPLAY_DEFAULTS` para cuando no hay fila de `app_settings`
 * que leer. */
export const FALLBACK_QUOTE_EXCHANGE_LABELS: QuoteExchangeLabels = {
  official: 'Oficial',
  blue: 'Paralelo',
  unified: 'Unificado',
}

/** Arma un `QuoteExchangeLabels` de una fila de `app_settings` (o de un
 * `select` acotado a las tres columnas). */
export function quoteExchangeLabels(
  s: Pick<
    AppSettings,
    'quote_label_official' | 'quote_label_blue' | 'quote_label_unified'
  >,
): QuoteExchangeLabels {
  return {
    official: s.quote_label_official,
    blue: s.quote_label_blue,
    unified: s.quote_label_unified,
  }
}

/**
 * Única tabla de la que sale la TASA por modo — el nombre visible ya no vive
 * acá (20260920110000): antes repartida en ~15 ternarios
 * (`exchangeMode === 'official' ? … : …`) por toda la app, ninguno
 * exhaustivo: agregar un modo no los hacía fallar en compilación, sólo caían
 * todos al `else` en silencio. El `satisfies` fuerza lo contrario acá: falta
 * una clave de `ExchangeMode` y esto no compila.
 */
const EXCHANGE_MODE_BASIS = {
  official: 'official',
  blue: 'parallel',
  unified: 'parallel',
  both: 'parallel',
} satisfies Record<ExchangeMode, 'official' | 'parallel'>

/**
 * Resuelve la tasa + etiqueta primaria de `mode`. Genérico en `T` para poder
 * resolver entre montos nullable ya calculados (`computed_total_usd` /
 * `computed_total_usd_blue`, ambos `number | null`) y no sólo entre tasas
 * crudas — el mecanismo de selección es el mismo en los dos casos.
 *
 * `labels` ya NO trae un nombre fijo por modo: los recibe de
 * `quoteExchangeLabels()`/`FALLBACK_QUOTE_EXCHANGE_LABELS` — ver
 * `QuoteExchangeLabels`. `'both'` sigue devolviendo `label: null` (muestra
 * oficial y paralelo aparte, no tiene una etiqueta "primaria" única) y
 * `parallelFieldLabel` sigue siendo el nombre del campo "paralelo" del
 * formulario, no el de la tasa resuelta — sólo cambia bajo `'unified'`.
 *
 * Esto elige QUÉ MOSTRAR. El dólar oficial que entra al motor lo decide
 * `engineOfficialDollar`, no esta tabla.
 */
export function rateForMode<T = number>(
  mode: ExchangeMode,
  rates: ExchangeRatePair<T>,
  labels: QuoteExchangeLabels,
): ResolvedExchangeRate<T> {
  const basis = EXCHANGE_MODE_BASIS[mode]
  return {
    rate: rates[basis],
    basis,
    label: mode === 'both' ? null : labels[mode],
    parallelFieldLabel: mode === 'unified' ? labels.unified : labels.blue,
  }
}

/**
 * El dólar oficial que ve el MOTOR de una cotización de USA, Compra dealer o
 * China — el único punto donde `unified` deja de ser presentación.
 *
 * En `unified` hay UN solo dólar (el paralelo): el XCell «Dólar oficial» dice
 * «No aplica en modo unificado», así que el motor tampoco puede verlo. Con
 * oficial = paralelo, la nacionalización (impuestos + póliza) se convierte al
 * mismo dólar que el resto: total USD = suma de las líneas de la tarjeta y
 * total Bs = esa suma × paralelo.
 *
 * Se aplica ANTES del motor (los motores no cambian) y sobre lo que se ve Y lo
 * que se guarda, así que `official_dollar` queda guardado ya coaccionado. No
 * muta el estado del wizard: volver a Paralelo restaura el oficial tipeado.
 *
 * NO se resuelve con `rateForMode`: su base manda `blue` y `both` también al
 * paralelo, y esos modos tienen que seguir entregándole al motor el oficial
 * real (su Bs no se mueve). Las cotizaciones ya guardadas no se recalculan.
 */
export function engineOfficialDollar(
  mode: ExchangeMode,
  rates: { official_dollar: number; blue_dollar: number },
): number {
  return mode === 'unified' ? rates.blue_dollar : rates.official_dollar
}

/** De qué origen es cada clave `quote_exchange_mode_*` — para validar contra
 * `EXCHANGE_MODES_BY_SOURCE` sin repetir el `_usa`/`_china`/`_office` a mano. */
const EXCHANGE_MODE_KEY_SOURCE: Partial<Record<QuoteSettingKey, ImportSource>> =
  {
    quote_exchange_mode_usa: 'usa',
    quote_exchange_mode_china: 'china',
    quote_exchange_mode_office: 'office',
    quote_exchange_mode_dealer: 'dealer',
  }

/** Espeja `char_length(btrim(...)) BETWEEN 1 AND 40` de los tres CHECK
 * `app_settings_quote_label_*_chk` (20260920110000) — mismos números en los
 * dos lados, fijado por `quote-label-settings.sql-parity.test.ts`. */
export const QUOTE_LABEL_MIN_LENGTH = 1
export const QUOTE_LABEL_MAX_LENGTH = 40

/** Las tres claves `quote_label_*` — nombres visibles de los tipos de dólar. */
const QUOTE_LABEL_KEYS: ReadonlySet<string> = new Set([
  'quote_label_official',
  'quote_label_blue',
  'quote_label_unified',
])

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
  const modeSource = EXCHANGE_MODE_KEY_SOURCE[key as QuoteSettingKey]
  if (modeSource) {
    return isExchangeModeForSource(modeSource, value as string)
      ? null
      : `Modo de cotización inválido para ${modeSource}`
  }
  if (QUOTE_LABEL_KEYS.has(key)) {
    if (typeof value !== 'string') {
      return 'Valor inválido'
    }
    const trimmed = value.trim()
    if (trimmed.length < QUOTE_LABEL_MIN_LENGTH) {
      return 'El nombre no puede estar vacío'
    }
    if (trimmed.length > QUOTE_LABEL_MAX_LENGTH) {
      return `El nombre no puede superar los ${QUOTE_LABEL_MAX_LENGTH} caracteres`
    }
    return null
  }
  return typeof value === 'string' ? null : 'Valor inválido'
}

// ── Defaults de presentación por origen ─────────────────────────────────────

export interface QuoteSourceDisplayDefaults {
  exchangeMode: ExchangeMode
  showBob: boolean
}

/** El default de cada origen, para pantallas que necesitan los tres a la vez
 * (el listado de cotizaciones mezcla orígenes; `/configuracion/cotizacion` los
 * edita juntos). */
export type QuoteDisplayDefaults = Record<
  ImportSource,
  QuoteSourceDisplayDefaults
>

/** Defaults por origen más los nombres globales con los que se pintan los
 * tipos de dólar. Es la lectura única de `app_settings` para una superficie
 * que mezcla cotizaciones de distintos orígenes. */
export interface QuotePresentationSettings {
  defaults: QuoteDisplayDefaults
  labels: QuoteExchangeLabels
}

type QuoteDisplaySettingsRow = Pick<
  AppSettings,
  | 'quote_exchange_mode_usa'
  | 'quote_exchange_mode_china'
  | 'quote_exchange_mode_office'
  | 'quote_exchange_mode_dealer'
  | 'quote_show_bob_usa'
  | 'quote_show_bob_china'
  | 'quote_show_bob_office'
  | 'quote_show_bob_dealer'
>

type ExchangeModeColumn =
  | 'quote_exchange_mode_usa'
  | 'quote_exchange_mode_china'
  | 'quote_exchange_mode_office'
  | 'quote_exchange_mode_dealer'

type ShowBobColumn =
  | 'quote_show_bob_usa'
  | 'quote_show_bob_china'
  | 'quote_show_bob_office'
  | 'quote_show_bob_dealer'

const RAW_EXCHANGE_MODE_COLUMN: Record<ImportSource, ExchangeModeColumn> = {
  usa: 'quote_exchange_mode_usa',
  china: 'quote_exchange_mode_china',
  office: 'quote_exchange_mode_office',
  dealer: 'quote_exchange_mode_dealer',
}

const SHOW_BOB_COLUMN: Record<ImportSource, ShowBobColumn> = {
  usa: 'quote_show_bob_usa',
  china: 'quote_show_bob_china',
  office: 'quote_show_bob_office',
  dealer: 'quote_show_bob_dealer',
}

/**
 * El modo de cambio por defecto de ESE origen. Nunca devuelve un modo sin
 * lectura válida ahí (`quote_exchange_mode_china` está atada por su propio
 * CHECK a `blue`/`unified`, pero esto es la misma garantía del lado de
 * TypeScript, sin ir a la base): si el valor guardado no calificara — no
 * debería pasar, es el mismo caso que ya cubre el CHECK — cae al primero de
 * `EXCHANGE_MODES_BY_SOURCE[source]` en vez de propagar un modo inválido.
 */
export function defaultExchangeModeForSource(
  source: ImportSource,
  settings: QuoteDisplaySettingsRow,
): ExchangeMode {
  const raw = settings[RAW_EXCHANGE_MODE_COLUMN[source]]
  return isExchangeModeForSource(source, raw)
    ? raw
    : EXCHANGE_MODES_BY_SOURCE[source][0]
}

/** El "mostrar bolivianos" por defecto de ese origen. */
export function defaultShowBobForSource(
  source: ImportSource,
  settings: QuoteDisplaySettingsRow,
): boolean {
  return settings[SHOW_BOB_COLUMN[source]]
}

export const EXCHANGE_MODE_VISIBILITY_COLUMN = {
  usa: {
    official: 'quote_show_exchange_mode_official_usa',
    blue: 'quote_show_exchange_mode_blue_usa',
    unified: 'quote_show_exchange_mode_unified_usa',
    both: 'quote_show_exchange_mode_both_usa',
  },
  china: {
    official: 'quote_show_exchange_mode_official_china',
    blue: 'quote_show_exchange_mode_blue_china',
    unified: 'quote_show_exchange_mode_unified_china',
    both: 'quote_show_exchange_mode_both_china',
  },
  office: {
    official: 'quote_show_exchange_mode_official_office',
    blue: 'quote_show_exchange_mode_blue_office',
    unified: 'quote_show_exchange_mode_unified_office',
    both: 'quote_show_exchange_mode_both_office',
  },
  dealer: {
    official: 'quote_show_exchange_mode_official_dealer',
    blue: 'quote_show_exchange_mode_blue_dealer',
    unified: 'quote_show_exchange_mode_unified_dealer',
    both: 'quote_show_exchange_mode_both_dealer',
  },
} as const satisfies Record<ImportSource, Record<ExchangeMode, QuoteSettingKey>>

type ExchangeModeVisibilityColumn =
  (typeof EXCHANGE_MODE_VISIBILITY_COLUMN)[ImportSource][ExchangeMode]

type QuoteExchangeModeVisibilityRow = Pick<
  AppSettings,
  ExchangeModeVisibilityColumn
>

export type QuoteExchangeModeVisibility = Record<ExchangeMode, boolean>

/** Visibilidad de cada opción del selector de tipo de cambio para un origen. */
export function exchangeModeVisibilityForSource(
  source: ImportSource,
  settings: QuoteExchangeModeVisibilityRow,
): QuoteExchangeModeVisibility {
  const columns = EXCHANGE_MODE_VISIBILITY_COLUMN[source]
  return {
    official: settings[columns.official],
    blue: settings[columns.blue],
    unified: settings[columns.unified],
    both: settings[columns.both],
  }
}

/**
 * Modos que deben aparecer en el selector del encabezado. El fallback a todos
 * evita dejar el control vacío ante datos corruptos; los CHECK de la base
 * garantizan que el modo por defecto sea visible y hacen este caso imposible
 * para escrituras normales.
 */
export function visibleExchangeModesForSource(
  source: ImportSource,
  settings: QuoteExchangeModeVisibilityRow,
): ExchangeMode[] {
  const visibility = exchangeModeVisibilityForSource(source, settings)
  const visible = EXCHANGE_MODES_BY_SOURCE[source].filter(
    (mode) => visibility[mode],
  )
  return visible.length > 0
    ? [...visible]
    : [...EXCHANGE_MODES_BY_SOURCE[source]]
}

/** Fallback cuando no hay fila de `app_settings` que leer (`maybeSingle()`
 * vino vacío) — mismos valores que el `DEFAULT` de cada columna en la
 * migración. */
export const FALLBACK_QUOTE_DISPLAY_DEFAULTS: QuoteDisplayDefaults = {
  usa: { exchangeMode: 'both', showBob: true },
  china: { exchangeMode: 'blue', showBob: true },
  office: { exchangeMode: 'both', showBob: true },
  dealer: { exchangeMode: 'blue', showBob: true },
}

export const FALLBACK_QUOTE_PRESENTATION_SETTINGS: QuotePresentationSettings = {
  defaults: FALLBACK_QUOTE_DISPLAY_DEFAULTS,
  labels: FALLBACK_QUOTE_EXCHANGE_LABELS,
}

/** Arma el `QuoteDisplayDefaults` de todos los orígenes de una sola fila de
 * `app_settings` (o de un `select` acotado a sus columnas). */
export function quoteDisplayDefaults(
  settings: QuoteDisplaySettingsRow,
): QuoteDisplayDefaults {
  const forSource = (source: ImportSource): QuoteSourceDisplayDefaults => ({
    exchangeMode: defaultExchangeModeForSource(source, settings),
    showBob: defaultShowBobForSource(source, settings),
  })
  return {
    usa: forSource('usa'),
    china: forSource('china'),
    office: forSource('office'),
    dealer: forSource('dealer'),
  }
}

/** Construye todos los datos de presentación desde una fila (o `select`
 * acotado) de `app_settings`. */
export function quotePresentationSettings(
  settings: QuoteDisplaySettingsRow &
    Pick<
      AppSettings,
      'quote_label_official' | 'quote_label_blue' | 'quote_label_unified'
    >,
): QuotePresentationSettings {
  return {
    defaults: quoteDisplayDefaults(settings),
    labels: quoteExchangeLabels(settings),
  }
}

/**
 * Indexa un `QuoteDisplayDefaults` por el `import_source` de una fila de
 * `quotes` — que llega tipado `text` desde la BD (no enum), así que es
 * `string` en TypeScript. Mismo cast que ya hace el resto de la app
 * (`import_source as ImportSource`, ej. `build-editor-quote.ts`), centralizado
 * acá para no repetirlo en cada listado que mezcla los tres orígenes.
 */
export function displayDefaultsFor(
  defaults: QuoteDisplayDefaults,
  importSource: string,
): QuoteSourceDisplayDefaults {
  // Un valor que no es un origen conocido (no debería pasar: lo impide el
  // CHECK de `quotes`) cae en USA en vez de devolver `undefined` y romper al
  // leer `.exchangeMode`.
  return isImportSource(importSource) ? defaults[importSource] : defaults.usa
}
