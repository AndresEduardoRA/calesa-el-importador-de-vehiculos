export interface GasolineDpDefaults {
  usa: number | null
  china: number | null
}

export interface PublishedFormulaParamsRow {
  import_source: string
  params: unknown
}

/**
 * Extrae únicamente el parámetro que puede ver un admin en
 * `/configuracion/cotizacion`. El resultado deliberadamente no conserva el
 * objeto `params`: así la página reducida nunca serializa la fórmula armada al
 * Client Component.
 */
export function gasolineDpDefaultsFromRows(
  rows: readonly PublishedFormulaParamsRow[],
): GasolineDpDefaults {
  const result: GasolineDpDefaults = { usa: null, china: null }

  for (const row of rows) {
    if (row.import_source !== 'usa' && row.import_source !== 'china') {
      continue
    }
    const params = row.params as Record<string, unknown> | null
    const value = params?.quote_gasoline_dp_factor
    if (typeof value === 'number' && Number.isFinite(value)) {
      result[row.import_source] = value
    }
  }

  return result
}
