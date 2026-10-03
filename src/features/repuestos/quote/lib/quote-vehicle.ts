/**
 * El encabezado de la planilla («REPUESTO <vehículo>.xlsx»): año, marca, modelo y versión
 * del vehículo, su VIN y de dónde vienen las piezas. Puro: sin I/O ni React.
 *
 * El inventario guarda el año, la marca y el modelo en columnas, pero no la **versión**
 * (XLE, Limited…): vive dentro del nombre («2022 TOYOTA RAV4 XLE»). Se la obtiene
 * quitándole al nombre lo que ya está en las otras columnas; lo que sobra es la versión.
 */

export interface VehicleFacts {
  year: number | null
  brand: string | null
  model: string | null
  /** El nombre completo del vehículo, tal cual está en el inventario. */
  name: string
}

export interface QuoteVehicleHeader {
  year: string | null
  brand: string | null
  model: string | null
  version: string | null
}

/** Las palabras de un texto, sin distinguir mayúsculas ni tildes. */
function words(text: string | null | undefined): string[] {
  return (text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
}

/**
 * La versión: el nombre sin el año, la marca ni el modelo, respetando cómo quedó escrito
 * lo que sobra. `null` si no sobra nada.
 */
export function deriveVersion(facts: VehicleFacts): string | null {
  const known = new Set([
    ...words(facts.year == null ? null : String(facts.year)),
    ...words(facts.brand),
    ...words(facts.model),
  ])
  const rest = facts.name
    .split(/\s+/)
    .filter(Boolean)
    .filter((w) => !known.has(words(w).join('')))
  return rest.length > 0 ? rest.join(' ') : null
}

export function vehicleHeader(facts: VehicleFacts): QuoteVehicleHeader {
  return {
    year: facts.year == null ? null : String(facts.year),
    brand: facts.brand?.trim() || null,
    model: facts.model?.trim() || null,
    version: deriveVersion(facts),
  }
}

/**
 * De dónde vienen las piezas del bloque importado, como lo escribe la planilla: el nombre
 * de la bodega elegida en mayúsculas («MIAMI»). Sin bodega, lo dice en vez de inventar una.
 */
export function quoteOriginLabel(warehouseName: string | null): string {
  const name = warehouseName?.trim()
  return name ? name.toLocaleUpperCase('es') : 'Sin bodega elegida'
}
