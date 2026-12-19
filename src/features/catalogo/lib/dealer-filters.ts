/**
 * Los filtros de ficha de la lista dealer (`/vehiculos?origen=dealer`): lo que
 * `search_dealer_vehicles` filtra en el servidor desde `20261105138000`
 * (`docs/DECISIONES.md` › «Compra dealer USA» D6). Puro: sin I/O ni React.
 */

/** «Con precio nuevo» / «Con precio usado»: el `p_price_condition` de la RPC. */
export type DealerPriceCondition = 'new' | 'used'

export const DEALER_PRICE_CONDITIONS: readonly DealerPriceCondition[] = [
  'new',
  'used',
]

export function isDealerPriceCondition(
  value: unknown,
): value is DealerPriceCondition {
  return value === 'new' || value === 'used'
}

export interface DealerPriceFilter {
  min: number | null
  max: number | null
  condition: DealerPriceCondition | null
}

/**
 * Contra qué precio se compara el rango, y qué pide «con precio» (el espejo de
 * las dos condiciones de precio de la RPC; la sonda de `sql-parity` corre los
 * mismos casos contra la base y los compara con esto):
 *
 * - **Sin condición**, el rango se cumple si **cualquiera** de los dos precios
 *   cae adentro: «hay una forma de comprarlo en ese rango».
 * - **Con `new`**, la ficha tiene que tener precio nuevo y el rango mira sólo
 *   ése; **con `used`**, lo mismo con el usado.
 * - Los bordes entran. Una ficha sin precio nunca entra en un rango.
 */
export function dealerPriceMatches(
  prices: { newUsd: number | null; usedUsd: number | null },
  filter: DealerPriceFilter,
): boolean {
  const { min, max, condition } = filter
  if (condition === 'new' && prices.newUsd == null) {
    return false
  }
  if (condition === 'used' && prices.usedUsd == null) {
    return false
  }
  if (min == null && max == null) {
    return true
  }
  const candidates =
    condition === 'new'
      ? [prices.newUsd]
      : condition === 'used'
        ? [prices.usedUsd]
        : [prices.newUsd, prices.usedUsd]
  return candidates.some(
    (p) => p != null && (min == null || p >= min) && (max == null || p <= max),
  )
}

/** El rótulo del rango de precio dice contra qué precio se compara (y el chip lo repite). */
export function dealerPriceRangeLabel(
  condition: DealerPriceCondition | null,
): string {
  return condition === 'new'
    ? 'Precio nuevo'
    : condition === 'used'
      ? 'Precio usado'
      : 'Precio (nuevo o usado)'
}

/** Las opciones de los filtros de texto, ya limpias (`dealer_filter_facets()` + `cleanFacetValues`). */
export interface DealerFilterFacets {
  brands: string[]
  models: string[]
  dealers: string[]
  locations: string[]
  colors: string[]
}

/** Los filtros de ficha ya validados (lo que la página baja a la lista). Vacío / `null` = sin filtro. */
export interface DealerListFilters {
  brands: string[]
  models: string[]
  yearMin: number | null
  yearMax: number | null
  mileageMin: number | null
  mileageMax: number | null
  priceMin: number | null
  priceMax: number | null
  priceCondition: DealerPriceCondition | null
  dealers: string[]
  locations: string[]
  colors: string[]
}

export const EMPTY_DEALER_FILTERS: DealerListFilters = {
  brands: [],
  models: [],
  yearMin: null,
  yearMax: null,
  mileageMin: null,
  mileageMax: null,
  priceMin: null,
  priceMax: null,
  priceCondition: null,
  dealers: [],
  locations: [],
  colors: [],
}

/** ¿Hay algún filtro de ficha puesto? (el tipo y el estado van aparte). */
export function hasDealerFilters(f: DealerListFilters): boolean {
  return (
    f.brands.length > 0 ||
    f.models.length > 0 ||
    f.dealers.length > 0 ||
    f.locations.length > 0 ||
    f.colors.length > 0 ||
    f.yearMin != null ||
    f.yearMax != null ||
    f.mileageMin != null ||
    f.mileageMax != null ||
    f.priceMin != null ||
    f.priceMax != null ||
    f.priceCondition != null
  )
}

/**
 * Los parámetros de la RPC, **sólo los que tienen valor**: sin filtros es `{}` y el
 * pedido es el de siempre byte a byte (el drawer del cotizador y el buscador global
 * no mandan ninguno). El orden de las claves es fijo: `dealerFiltersKey` lo usa.
 */
export interface DealerFilterRpcArgs {
  p_brands?: string[]
  p_models?: string[]
  p_year_min?: number
  p_year_max?: number
  p_mileage_min?: number
  p_mileage_max?: number
  p_price_min?: number
  p_price_max?: number
  p_price_condition?: DealerPriceCondition
  p_dealers?: string[]
  p_locations?: string[]
  p_colors?: string[]
}

export function dealerFiltersToRpcArgs(
  f: DealerListFilters,
): DealerFilterRpcArgs {
  return {
    ...(f.brands.length > 0 ? { p_brands: f.brands } : {}),
    ...(f.models.length > 0 ? { p_models: f.models } : {}),
    ...(f.yearMin != null ? { p_year_min: f.yearMin } : {}),
    ...(f.yearMax != null ? { p_year_max: f.yearMax } : {}),
    ...(f.mileageMin != null ? { p_mileage_min: f.mileageMin } : {}),
    ...(f.mileageMax != null ? { p_mileage_max: f.mileageMax } : {}),
    ...(f.priceMin != null ? { p_price_min: f.priceMin } : {}),
    ...(f.priceMax != null ? { p_price_max: f.priceMax } : {}),
    ...(f.priceCondition != null
      ? { p_price_condition: f.priceCondition }
      : {}),
    ...(f.dealers.length > 0 ? { p_dealers: f.dealers } : {}),
    ...(f.locations.length > 0 ? { p_locations: f.locations } : {}),
    ...(f.colors.length > 0 ? { p_colors: f.colors } : {}),
  }
}

/**
 * La clave de consulta de los filtros: el JSON de sus args, en un orden fijo. Dos
 * objetos con los mismos valores dan la misma clave (cada render del servidor baja un
 * objeto nuevo: abrir el drawer con `?dvid=` no tiene que vaciar la lista).
 */
export function dealerFiltersKey(f: DealerListFilters): string {
  return JSON.stringify(dealerFiltersToRpcArgs(f))
}

/** La vuelta de `dealerFiltersKey`: los args que la clave describe. */
export function dealerRpcArgsFromKey(key: string): DealerFilterRpcArgs {
  return key ? (JSON.parse(key) as DealerFilterRpcArgs) : {}
}

/**
 * Un valor de texto como opción de un filtro multi. Los multi viajan en la URL como
 * CSV (`@/lib/filter-params`) y una ubicación lleva coma («Houston, TX»): en el
 * `value` la coma va como `%2C` y el `%` como `%25`; el `label` es el texto tal cual.
 */
export function encodeDealerFilterValue(value: string): string {
  return value.replace(/[%,]/g, (c) => (c === '%' ? '%25' : '%2C'))
}

/** La vuelta de `encodeDealerFilterValue` (sólo `%25` y `%2C`: cualquier otro `%` queda como está). */
export function decodeDealerFilterValue(value: string): string {
  return value.replace(/%(25|2C)/gi, (_, hex: string) =>
    hex === '25' ? '%' : ',',
  )
}

/**
 * Lo que devuelve `dealer_filter_facets()`, listo para el panel: sin espacios a los
 * costados, sin vacíos, sin repetidos y en orden español (el espejo de `cleaned()` de
 * `vehiculos/queries/vehicle-filter-options.ts`). No normaliza mayúsculas: «TOYOTA» y
 * «Toyota» son dos opciones, porque el filtro compara tal cual está guardado.
 */
export function cleanFacetValues(
  values: readonly string[] | null | undefined,
): string[] {
  const set = new Set<string>()
  for (const value of values ?? []) {
    const v = value.trim()
    if (v) {
      set.add(v)
    }
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'es'))
}
