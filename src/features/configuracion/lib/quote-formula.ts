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
 * últimas doce (modo + mostrar Bs + visibilidad de TC por origen, más tres
 * nombres globales) NUNCA se versionan.
 *
 * Espejo de `validate_quote_formula_params` en SQL
 * (`supabase/migrations/20260827000000_quote_formula_versions.sql`) — ese es
 * el candado real, porque PostgREST expone las tres RPC de escritura directo
 * al navegador. Esto de acá es el feedback rápido en el editor; si algún día
 * divergen, manda la base.
 */

/** Compartidas: hoy las leen los DOS motores (USA y China) de la misma
 * columna de `app_settings`. */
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
  'quote_china_deconsolidation',
  'quote_china_land_transport',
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

/**
 * Compra dealer USA (`import_source = 'dealer'`): sus ocho claves propias —
 * transporte y export híbrido POR CONTENEDOR (20 / 40 pies), fee/tax del dealer,
 * grúa, comisión y documentación— más las de la póliza con los mismos nombres
 * que USA (las 12 compartidas y GA/IVA/ICE), en su propia serie de versiones:
 * publicar dealer no mueve USA, ni al revés. Las ocho `quote_dealer_*` no
 * tienen columna en `app_settings` (nacieron versionadas: README de
 * cotizaciones, «Columna nueva en `app_settings` sólo si no se versiona»).
 */
export const DEALER_FORMULA_KEYS = [
  'quote_dealer_transport_20',
  'quote_dealer_transport_40',
  'quote_dealer_hybrid_export_20',
  'quote_dealer_hybrid_export_40',
  'quote_dealer_fees_percent',
  'quote_dealer_crane',
  'quote_dealer_commission',
  'quote_dealer_documentation',
  'quote_ga_percent',
  'quote_iva_percent',
  'quote_ice_percent',
  ...SHARED_FORMULA_KEYS,
] as const satisfies readonly QuoteSettingKey[]

/**
 * Tipo de cambio: se mueve varias veces por semana y ya está congelado por
 * cotización en columnas planas. Meterlo en la versión ahogaría el historial.
 *
 * La tercera columna de tipo de cambio de `app_settings` NO está acá
 * (20260920100000): nunca tuvo una lectura real — el modo `unified` reutiliza
 * el paralelo (`quoteRates()` más abajo sólo tiene `blue_dollar`/
 * `official_dollar`) — así que no es "tipo de cambio editable", es la columna
 * vestigial que documenta `docs/PLAN.md`. Sigue viva en la base, sin dropear;
 * sólo salió de la allowlist (`QUOTE_SETTING_TYPES`) y del `coalesce` de
 * `update_quote_constants`.
 */
export const RATE_KEYS = [
  'quote_official_dollar',
  'quote_blue_dollar',
] as const satisfies readonly QuoteSettingKey[]

/** No entran a ningún cálculo: eligen qué columna se muestra, qué opciones
 * aparecen en el header o cómo se llama cada modo. Seis ajustes por origen
 * (USA, China, Oficina y Compra dealer USA) y los tres nombres globales — tocarlos no publica una fórmula N+1. */
export const PRESENTATION_KEYS = [
  'quote_exchange_mode_usa',
  'quote_exchange_mode_china',
  'quote_exchange_mode_office',
  'quote_exchange_mode_dealer',
  'quote_show_bob_usa',
  'quote_show_bob_china',
  'quote_show_bob_office',
  'quote_show_bob_dealer',
  'quote_show_exchange_mode_official_usa',
  'quote_show_exchange_mode_blue_usa',
  'quote_show_exchange_mode_unified_usa',
  'quote_show_exchange_mode_both_usa',
  'quote_show_exchange_mode_official_china',
  'quote_show_exchange_mode_blue_china',
  'quote_show_exchange_mode_unified_china',
  'quote_show_exchange_mode_both_china',
  'quote_show_exchange_mode_official_office',
  'quote_show_exchange_mode_blue_office',
  'quote_show_exchange_mode_unified_office',
  'quote_show_exchange_mode_both_office',
  'quote_show_exchange_mode_official_dealer',
  'quote_show_exchange_mode_blue_dealer',
  'quote_show_exchange_mode_unified_dealer',
  'quote_show_exchange_mode_both_dealer',
  'quote_label_official',
  'quote_label_blue',
  'quote_label_unified',
] as const satisfies readonly QuoteSettingKey[]

type ListedKey =
  | (typeof USA_FORMULA_KEYS)[number]
  | (typeof CHINA_FORMULA_KEYS)[number]
  | (typeof OFFICE_FORMULA_KEYS)[number]
  | (typeof DEALER_FORMULA_KEYS)[number]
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
  dealer: DEALER_FORMULA_KEYS,
}

/** Los orígenes cuya fórmula tiene esa clave, en el orden de `ImportSource`.
 * Una clave con el mismo nombre en dos orígenes vive en DOS series
 * independientes: el editor y el ⚙ lo avisan con esta lista, en vez de asumir
 * que sólo USA y China comparten. */
export function formulaSourcesWithKey(key: string): ImportSource[] {
  return (Object.keys(FORMULA_KEYS_BY_SOURCE) as ImportSource[]).filter(
    (source) =>
      (FORMULA_KEYS_BY_SOURCE[source] as readonly string[]).includes(key),
  )
}

/**
 * Sufijo estable de la nota autogenerada por `autoNote()` en
 * `settings-actions.ts` («flete: 900 → 950, desde el cotizador»). Extraído
 * acá —y no repetido como literal en los dos lados— para que la sección
 * Fórmulas de `/configuracion` pueda distinguir en el historial las
 * versiones que publicó el ⚙ del cotizador de las que publicó un admin
 * desde esta pantalla, sin arriesgar que los dos literales diverjan. Un
 * módulo `'use server'` sólo puede exportar funciones async, así que la
 * constante vive acá y no junto a `autoNote`.
 */
export const AUTO_NOTE_SUFFIX = ', desde el cotizador'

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

/** Compra dealer USA: incompatible con `UsaFormulaParams` (le faltan las de
 * subasta y le sobran las ocho `quote_dealer_*`), así que tampoco se cruzan. */
export type DealerFormulaParams = Record<
  (typeof DEALER_FORMULA_KEYS)[number],
  number
>

export interface FormulaParamsBySource {
  usa: UsaFormulaParams
  china: ChinaFormulaParams
  office: OfficeFormulaParams
  dealer: DealerFormulaParams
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

/** Toda clave que vive en alguna fórmula versionada. Se arma con los arreglos
 * de cada origen —no con `FORMULA_KEYS_BY_SOURCE`— para que una clave quede
 * clasificada desde que existe su arreglo, aunque su origen todavía no esté en
 * `ImportSource`. */
const VERSIONED_KEYS: ReadonlySet<string> = new Set<string>([
  ...USA_FORMULA_KEYS,
  ...CHINA_FORMULA_KEYS,
  ...OFFICE_FORMULA_KEYS,
  ...DEALER_FORMULA_KEYS,
])

/**
 * ¿La clave la gobierna una versión, o sigue siendo de `update_quote_constants`?
 *
 * Las versionadas son la unión de los conjuntos por origen; el resto son los
 * dos tipos de cambio y la presentación (modo + mostrar Bs + visibilidad de
 * TC, por origen, más tres nombres). Lo usan `updateQuoteSetting` para
 * enrutar y el ⚙ para decidir si el aviso habla de un origen o de todo el
 * sistema.
 */
export function isVersionedQuoteSetting(key: string): boolean {
  return VERSIONED_KEYS.has(key)
}

/** Las claves de `QUOTE_SETTING_TYPES` que SÍ son columnas de `app_settings`
 * que se escriben con `update_quote_constants`: tipo de cambio y presentación.
 * Las versionadas viven en `quote_formula_versions.params` (y las ocho
 * `quote_dealer_*` ni siquiera tienen columna). */
export type UnversionedQuoteSettingKey =
  (typeof RATE_KEYS)[number] | (typeof PRESENTATION_KEYS)[number]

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

// ── Metadata para el editor de Fórmulas en /configuracion ──────────────────

export interface FormulaFieldMeta {
  label: string
  format: 'usd' | 'pct' | 'raw'
  /**
   * Una línea, lenguaje llano (sin jerga contable ni notación matemática):
   * qué hace este parámetro — si suma o multiplica, y sobre qué. Se muestra
   * SIEMPRE visible junto al input en `FormulaEditor`, no en un tooltip.
   * `quote-formula.test.ts` revienta si falta una, o si sobra una de un
   * parámetro que ya no existe.
   */
  description: string
}

/**
 * Label y formato de cada clave, tomados TAL CUAL de los `defaultSetting`/
 * `format` que ya usan los wizards (`usa/components/quote/index.tsx`,
 * `usa/components/quote/advanced-config-section.tsx`,
 * `china/components/quote/index.tsx`,
 * `china/components/quote/advanced-china-config.tsx`) — mismo nombre visible
 * en los dos lugares a propósito, para no tener dos vocabularios del mismo
 * parámetro. Por eso son dos mapas y no uno: `quote_transfer_percent` es
 * «Transferencia a USA» en USA y «Transferencia» en China, aunque sea la
 * misma clave.
 */
export const USA_FIELD_META: Record<
  (typeof USA_FORMULA_KEYS)[number],
  FormulaFieldMeta
> = {
  quote_commission: {
    label: 'Comisión',
    format: 'usd',
    description:
      'Monto fijo en dólares que se suma a los costos del lado de Estados Unidos, tal cual.',
  },
  quote_documentation: {
    label: 'Documentación de ingreso',
    format: 'usd',
    description:
      'Monto fijo en dólares que se suma a los costos del lado de Estados Unidos.',
  },
  quote_fees_percent: {
    label: 'Fees / Tarifa USA',
    format: 'pct',
    description:
      'Porcentaje que se multiplica por el precio de subasta, para un cargo extra que se suma a los costos del lado de Estados Unidos.',
  },
  quote_hybrid_export_cost: {
    label: 'Costo export. híbrido / eléctrico',
    format: 'usd',
    description:
      'Monto fijo en dólares que se suma a los costos del lado de Estados Unidos, sólo cuando el vehículo es híbrido o eléctrico.',
  },
  quote_special_usa_account: {
    label: 'Cuenta especial USA',
    format: 'usd',
    description:
      'Monto fijo en dólares que se suma a los costos del lado de Estados Unidos, pero sólo si esta cuenta está activada en la cotización — apagada, no afecta el total.',
  },
  quote_ga_percent: {
    label: 'GA',
    format: 'pct',
    description:
      'Porcentaje que se multiplica por el CIF (el vehículo puesto en Bolivia, antes de impuestos) para calcular el primer impuesto de importación.',
  },
  quote_iva_percent: {
    label: 'IVA',
    format: 'pct',
    description:
      'Porcentaje que se multiplica por el CIF MÁS el GA ya sumado, no por el CIF solo.',
  },
  quote_ice_percent: {
    label: 'ICE',
    format: 'pct',
    description:
      'Igual que el IVA: porcentaje que se multiplica por el CIF más el GA ya sumado, no por el CIF solo.',
  },
  quote_participation_guarantee_percent: {
    label: 'Garantía de participación',
    format: 'pct',
    description:
      'Porcentaje que se multiplica por el precio de subasta. Se muestra aparte: nunca se suma al total de la cotización.',
  },
  quote_gasoline_dp_factor: {
    label: 'Factor DP gasolina',
    format: 'raw',
    description:
      'Es lo primero que se aplica: multiplica el FOB (o la subasta, si todavía no hay FOB cargado) antes de cualquier otro cálculo — con 0.80 el sistema arranca usando el 80% del valor declarado.',
  },
  quote_transfer_percent: {
    label: 'Transferencia a USA',
    format: 'pct',
    description:
      'Porcentaje que se multiplica por la subasta más el fee ya calculado, para un cargo que se suma a los costos del lado de Estados Unidos.',
  },
  quote_sure_percent: {
    label: 'Seguro',
    format: 'pct',
    description:
      'Porcentaje que se multiplica por el FOB YA ajustado por el factor DP de gasolina, no por el FOB original — el resultado se suma al CIF.',
  },
  quote_flete: {
    label: 'Flete marítimo',
    format: 'usd',
    description: 'Monto fijo en dólares que se suma directo al CIF.',
  },
  quote_gto_pto: {
    label: 'Gastos PTO',
    format: 'usd',
    description: 'Monto fijo en dólares que se suma al CIF.',
  },
  quote_gto_garage: {
    label: 'Gastos garaje',
    format: 'usd',
    description: 'Monto fijo en dólares que se suma al CIF.',
  },
  quote_utility: {
    label: 'Utilidad',
    format: 'usd',
    description: 'Monto fijo en dólares que se suma al CIF.',
  },
  quote_policy_garage_invoice: {
    label: 'Factura garaje',
    format: 'usd',
    description:
      'Monto fijo en dólares que se suma a los otros gastos de despacho (la póliza); esa suma se convierte a bolivianos al tipo de cambio oficial, no al paralelo.',
  },
  quote_policy_agencia: {
    label: 'Agencia',
    format: 'usd',
    description:
      'Monto fijo en dólares que se suma a los otros gastos de despacho (la póliza); esa suma se convierte a bolivianos al tipo de cambio oficial, no al paralelo.',
  },
  quote_policy_gas_and_sao: {
    label: 'Gas y SAO',
    format: 'usd',
    description:
      'Monto fijo en dólares que se suma a los otros gastos de despacho (la póliza); esa suma se convierte a bolivianos al tipo de cambio oficial, no al paralelo.',
  },
  quote_policy_sales_invoice: {
    label: 'Factura ventas',
    format: 'usd',
    description:
      'Monto fijo en dólares que se suma a los otros gastos de despacho (la póliza); esa suma se convierte a bolivianos al tipo de cambio oficial, no al paralelo.',
  },
  quote_policy_storage: {
    label: 'Almacenaje',
    format: 'usd',
    description:
      'Monto fijo en dólares que se suma a los otros gastos de despacho (la póliza); esa suma se convierte a bolivianos al tipo de cambio oficial, no al paralelo.',
  },
}

export const CHINA_FIELD_META: Record<
  (typeof CHINA_FORMULA_KEYS)[number],
  FormulaFieldMeta
> = {
  quote_china_export_docs: {
    label: 'Documentos de exportación',
    format: 'usd',
    description:
      'Monto fijo en dólares que se suma a los gastos que se pagan al tipo de cambio paralelo, y también entra en el cálculo de la transferencia.',
  },
  quote_china_crane: {
    label: 'Grúa',
    format: 'usd',
    description:
      'Monto fijo en dólares que se suma a los gastos que se pagan al tipo de cambio paralelo.',
  },
  quote_china_deconsolidation: {
    label: 'Desconsolidación',
    format: 'usd',
    description:
      'Monto fijo en dólares que se suma a los gastos que se pagan al tipo de cambio paralelo.',
  },
  quote_china_land_transport: {
    label: 'Transporte terrestre',
    format: 'usd',
    description:
      'Monto fijo en dólares que se suma a los gastos que se pagan al tipo de cambio paralelo.',
  },
  quote_china_logistics_commission: {
    label: 'Comisión',
    format: 'usd',
    description:
      'Monto fijo en dólares que se suma a los gastos que se pagan al tipo de cambio paralelo.',
  },
  quote_china_entry_docs: {
    label: 'Documentos de ingreso',
    format: 'usd',
    description:
      'Monto fijo en dólares que se suma a los gastos que se pagan al tipo de cambio paralelo.',
  },
  quote_china_ga_percent: {
    label: 'GA China',
    format: 'pct',
    description:
      'Porcentaje que se multiplica por el CIF para calcular el primer impuesto de importación (hoy en 0%; el campo existe por si cambia).',
  },
  quote_china_iva_percent: {
    label: 'IVA China',
    format: 'pct',
    description:
      'Porcentaje que se multiplica por el CIF MÁS el GA ya sumado, no por el CIF solo.',
  },
  quote_china_ice_percent: {
    label: 'ICE China',
    format: 'pct',
    description:
      'Igual que el IVA: porcentaje que se multiplica por el CIF más el GA ya sumado, no por el CIF solo (hoy en 0%).',
  },
  quote_gasoline_dp_factor: {
    label: 'Factor DP gasolina',
    format: 'raw',
    description:
      'Es lo primero que se aplica: multiplica la compra en China antes de cualquier otro cálculo — con 0.80 el sistema arranca usando el 80% del valor declarado.',
  },
  quote_transfer_percent: {
    label: 'Transferencia',
    format: 'pct',
    description:
      'Porcentaje que se multiplica por la compra en China más los documentos de exportación, para un cargo que se paga al tipo de cambio paralelo.',
  },
  quote_sure_percent: {
    label: 'Seguro',
    format: 'pct',
    description:
      'Porcentaje que se multiplica por la compra en China YA ajustada por el factor DP de gasolina, no por el valor original — el resultado se suma al CIF.',
  },
  quote_flete: {
    label: 'Flete marítimo',
    format: 'usd',
    description: 'Monto fijo en dólares que se suma directo al CIF.',
  },
  quote_gto_pto: {
    label: 'Gastos PTO',
    format: 'usd',
    description: 'Monto fijo en dólares que se suma al CIF.',
  },
  quote_gto_garage: {
    label: 'Gastos garaje',
    format: 'usd',
    description: 'Monto fijo en dólares que se suma al CIF.',
  },
  quote_utility: {
    label: 'Utilidad',
    format: 'usd',
    description: 'Monto fijo en dólares que se suma al CIF.',
  },
  quote_policy_garage_invoice: {
    label: 'Factura garaje',
    format: 'usd',
    description:
      'Monto fijo en dólares que se suma a los otros gastos de despacho (la póliza); esa suma se convierte a bolivianos al tipo de cambio oficial, no al paralelo.',
  },
  quote_policy_agencia: {
    label: 'Agencia',
    format: 'usd',
    description:
      'Monto fijo en dólares que se suma a los otros gastos de despacho (la póliza); esa suma se convierte a bolivianos al tipo de cambio oficial, no al paralelo.',
  },
  quote_policy_gas_and_sao: {
    label: 'Gas y SAO',
    format: 'usd',
    description:
      'Monto fijo en dólares que se suma a los otros gastos de despacho (la póliza); esa suma se convierte a bolivianos al tipo de cambio oficial, no al paralelo.',
  },
  quote_policy_sales_invoice: {
    label: 'Factura ventas',
    format: 'usd',
    description:
      'Monto fijo en dólares que se suma a los otros gastos de despacho (la póliza); esa suma se convierte a bolivianos al tipo de cambio oficial, no al paralelo.',
  },
  quote_policy_storage: {
    label: 'Almacenaje',
    format: 'usd',
    description:
      'Monto fijo en dólares que se suma a los otros gastos de despacho (la póliza); esa suma se convierte a bolivianos al tipo de cambio oficial, no al paralelo.',
  },
}

/**
 * Compra dealer USA. Las claves de la póliza reusan el rótulo y la
 * descripción de USA (es el mismo motor, `computeQuote`, sobre el valor
 * tabla); las ocho propias dicen de qué contenedor son cuando importa.
 */
export const DEALER_FIELD_META: Record<
  (typeof DEALER_FORMULA_KEYS)[number],
  FormulaFieldMeta
> = {
  quote_dealer_transport_20: {
    label: 'Transporte · 20 pies',
    format: 'usd',
    description:
      'Flete por vehículo con contenedor de 20 pies (viaja uno solo). Se suma a los costos del lado de Estados Unidos, al paralelo.',
  },
  quote_dealer_transport_40: {
    label: 'Transporte · 40 pies',
    format: 'usd',
    description:
      'Flete por vehículo con contenedor de 40 pies (viajan dos, así que es la mitad del contenedor). Se suma a los costos del lado de Estados Unidos, al paralelo.',
  },
  quote_dealer_hybrid_export_20: {
    label: 'Export híbrido / eléctrico · 20 pies',
    format: 'usd',
    description:
      'Trámite de exportación de un híbrido o eléctrico, por vehículo con contenedor de 20 pies. Se suma al lado de Estados Unidos sólo si el tipo de vehículo de la cotización es Híbrido / Eléctrico.',
  },
  quote_dealer_hybrid_export_40: {
    label: 'Export híbrido / eléctrico · 40 pies',
    format: 'usd',
    description:
      'Lo mismo con contenedor de 40 pies (por vehículo). Sólo cuenta con el tipo Híbrido / Eléctrico.',
  },
  quote_dealer_fees_percent: {
    label: 'Fee / tax del dealer',
    format: 'pct',
    description:
      'Porcentaje que se multiplica por el precio del dealer. Depende del estado donde se compra, por eso se puede cambiar en cada cotización.',
  },
  quote_dealer_crane: {
    label: 'Grúa',
    format: 'usd',
    description:
      'Traslado del dealer al puerto, por vehículo. Se suma al lado de Estados Unidos; sube si el dealer está lejos.',
  },
  quote_dealer_commission: {
    label: 'Comisión',
    format: 'usd',
    description:
      'Monto fijo en dólares que se suma a los costos del lado de Estados Unidos, tal cual.',
  },
  quote_dealer_documentation: {
    label: 'Documentación',
    format: 'usd',
    description:
      'Monto fijo en dólares que se suma a los costos del lado de Estados Unidos, con los tipos Auto Gasolina e Híbrido / Eléctrico.',
  },
  quote_transfer_percent: {
    label: 'Transferencia',
    format: 'pct',
    description:
      'Porcentaje que se multiplica por el precio del dealer más el fee ya calculado; se suma al lado de Estados Unidos.',
  },
  quote_ga_percent: USA_FIELD_META.quote_ga_percent,
  quote_iva_percent: USA_FIELD_META.quote_iva_percent,
  quote_ice_percent: USA_FIELD_META.quote_ice_percent,
  quote_gasoline_dp_factor: {
    label: 'Factor DP',
    format: 'raw',
    description:
      'Es lo primero que se aplica: multiplica el valor tabla (o el precio del dealer, si no hay valor tabla) antes de calcular la póliza.',
  },
  quote_sure_percent: USA_FIELD_META.quote_sure_percent,
  quote_flete: USA_FIELD_META.quote_flete,
  quote_gto_pto: USA_FIELD_META.quote_gto_pto,
  quote_gto_garage: USA_FIELD_META.quote_gto_garage,
  quote_utility: USA_FIELD_META.quote_utility,
  quote_policy_garage_invoice: USA_FIELD_META.quote_policy_garage_invoice,
  quote_policy_agencia: USA_FIELD_META.quote_policy_agencia,
  quote_policy_gas_and_sao: USA_FIELD_META.quote_policy_gas_and_sao,
  quote_policy_sales_invoice: USA_FIELD_META.quote_policy_sales_invoice,
  quote_policy_storage: USA_FIELD_META.quote_policy_storage,
}

/**
 * Agrupación del editor por sección. Sólo
 * afecta el orden/encabezados visuales; la validación real sigue siendo
 * `FORMULA_KEYS_BY_SOURCE`.
 */
export const USA_FIELD_GROUPS: {
  title: string
  keys: readonly (typeof USA_FORMULA_KEYS)[number][]
}[] = [
  {
    title: 'Fórmula base',
    keys: [
      'quote_commission',
      'quote_documentation',
      'quote_fees_percent',
      'quote_transfer_percent',
      'quote_hybrid_export_cost',
      'quote_special_usa_account',
    ],
  },
  {
    title: 'Impuestos',
    keys: [
      'quote_ga_percent',
      'quote_iva_percent',
      'quote_ice_percent',
      'quote_participation_guarantee_percent',
    ],
  },
  {
    title: 'CIF',
    keys: [
      'quote_gasoline_dp_factor',
      'quote_sure_percent',
      'quote_flete',
      'quote_gto_pto',
      'quote_gto_garage',
      'quote_utility',
    ],
  },
  {
    title: 'Póliza',
    keys: [
      'quote_policy_garage_invoice',
      'quote_policy_agencia',
      'quote_policy_gas_and_sao',
      'quote_policy_sales_invoice',
      'quote_policy_storage',
    ],
  },
]

export const CHINA_FIELD_GROUPS: {
  title: string
  keys: readonly (typeof CHINA_FORMULA_KEYS)[number][]
}[] = [
  {
    title: 'Componentes China',
    keys: [
      'quote_china_export_docs',
      'quote_china_crane',
      'quote_china_deconsolidation',
      'quote_china_land_transport',
      'quote_china_logistics_commission',
      'quote_china_entry_docs',
      'quote_transfer_percent',
    ],
  },
  {
    title: 'Impuestos China',
    keys: [
      'quote_china_ga_percent',
      'quote_china_iva_percent',
      'quote_china_ice_percent',
    ],
  },
  {
    title: 'CIF',
    keys: [
      'quote_gasoline_dp_factor',
      'quote_sure_percent',
      'quote_flete',
      'quote_gto_pto',
      'quote_gto_garage',
      'quote_utility',
    ],
  },
  {
    title: 'Póliza',
    keys: [
      'quote_policy_garage_invoice',
      'quote_policy_agencia',
      'quote_policy_gas_and_sao',
      'quote_policy_sales_invoice',
      'quote_policy_storage',
    ],
  },
]
