import type { ApibaraVehicle, CopartScrapedData } from './types'

/**
 * Mapeo puro de `ApibaraVehicle` (Copart o IAAI, ya normalizado por
 * apibara.tech) → `CopartScrapedData` (schema de `vehicles`). No hace red ni
 * toca la base: es la única pieza a modificar si apibara cambia su contrato.
 * El transporte vive en `fetch.ts` y la orquestación/persistencia en
 * `actions/actions-copart.ts`.
 */

export const MIN_VEHICLE_YEAR = 2025

/**
 * true si `year` está definido y por debajo del mínimo. Única fuente de
 * verdad de la regla — no recalcular el umbral en otro lado: es una
 * ADVERTENCIA (naranja, no bloqueante), nunca impide importar ni guardar.
 */
export function isYearBelowMinimum(year: number | null | undefined): boolean {
  return year != null && year < MIN_VEHICLE_YEAR
}

// ──────────────────────────────────────────────────────────────────────────────
// VALIDACIÓN DE TÍTULO
//
// Regla de negocio real (no cosmética): rechaza títulos salvage/junk/flood.
// `title_code` (abajo) lee `sale_document.name` — confirmado con datos
// reales que esta función ya está activa (ver parse.test.ts).
// ──────────────────────────────────────────────────────────────────────────────

const REJECTED_TITLE_KEYWORDS = [
  'mv-907a',
  'bill of sale',
  'parts only',
  'junk',
  'junked',
  'duplicate',
  'scrap',
  'flood',
  'absent',
  'tbo',
  'vin altered',
  'applied with 1799',
  'owner attested',
  'repossession',
  'claim paid',
  'title pending',
  'nonrepairable',
  'non-repairable',
  'papers only',
]

export function validateTitleCode(titleCode?: string): string | null {
  if (!titleCode) {
    return null
  }
  const lower = titleCode.toLowerCase()
  for (const kw of REJECTED_TITLE_KEYWORDS) {
    if (lower.includes(kw)) {
      return `Título rechazado: "${titleCode}". Este tipo de documento no se acepta.`
    }
  }
  return null
}

// ──────────────────────────────────────────────────────────────────────────────
// MAPEO DEL VEHICLE DE APIBARA
//
// Rutas verificadas contra 3 respuestas REALES capturadas en sesión (2
// Copart, 1 IAAI, vía `GET /vehicles/urltodetails` — el mismo endpoint que
// usa `fetch.ts`), no contra el OpenAPI spec publicado (desactualizado: no
// documenta `vehicle_specs`/`condition`/`odometer.{mi,km}` correctamente).
// Detalle campo por campo en docs/ESTADO.md.
//
// Sin mapear a propósito, por falta de evidencia real suficiente (no por
// pereza):
//   - cylinders: no existe en el shape normalizado (solo aparece dentro del
//     volcado crudo `details.attributes.Cylinders` de IAAI, que Copart no
//     trae — no es un campo uniforme entre plataformas).
//   - estimated_retail_value: el shape real trae `pricing.estimated_cost.
//     {from,to,text}`, un RANGO de costo de reparación — semánticamente
//     distinto de "valor de reventa estimado", no hay un número único
//     equivalente sin inventar uno.
//   - yard_time_zone: apibara no da la zona IANA del yard en ninguna de las
//     3 capturas (ver el comentario de `auction_end_at` en types.ts).
//   - sale_status/sale_flags: no es que falten valores del mismo vocabulario,
//     es que el vocabulario disponible contesta OTRA pregunta. El único campo
//     de estado que manda apibara es `auction.state`, y los valores realmente
//     observados en las 3 capturas de `parse.test.ts` son exactamente dos:
//     `'finished'` (Copart 51015256) y `'open'` (Copart 98436375, IAAI
//     45364479). Eso es el CICLO DE VIDA del remate (sigue abierto / terminó),
//     no su DESENLACE: `finished` no distingue `SOLD` de `NO_SALE` ni de
//     `CANCELLED`, que son 3 de los 8 valores del enum destino
//     `public.sale_status` (FUTURE, PRE_BID, LIVE, SOLD, NO_SALE, PENDING,
//     CANCELLED, UNKNOWN). Y "el remate terminó" ya lo dice `auction_end_at`,
//     que sí se mapea acá abajo — mapear `finished → SOLD` no agregaría
//     información, agregaría una afirmación falsa la mitad de las veces.
//
//     QUÉ EVIDENCIA HARÍA FALTA para mapearlo (para el próximo que lo
//     intente, y para no volver a descubrirlo desde cero):
//       a) Respuestas reales de lotes cuyo remate YA TERMINÓ, unas vendidas y
//          otras no — al menos un par de cada una, para poder comparar. Con
//          `finished` en ambas y ningún otro campo que difiera, la conclusión
//          es que apibara no expone el desenlace y el mapeo queda cerrado
//          para siempre, no pendiente.
//       b) Si algo sí difiere: el nombre y los valores exactos de ese campo,
//          observados (no supuestos), cubriendo cada valor del enum que se
//          pretenda escribir. Un valor del enum sin un valor observado que lo
//          produzca no se mapea: se deja fuera.
//     Lo que NO cuenta como evidencia: el OpenAPI spec publicado ni la lista
//     de estados de su documentación — este mismo archivo (líneas de arriba)
//     documenta que el spec está desactualizado y describe campos donde no
//     están. Tampoco cuenta el vocabulario de Copart/IAAI en sí: lo que
//     importa es qué manda ESTE proveedor en ESTE endpoint.
//     Ojo con capturar: cada llamada a apibara es paga.
// ──────────────────────────────────────────────────────────────────────────────

export function mapApibaraVehicleToScrapedData(
  vehicle: ApibaraVehicle,
): CopartScrapedData {
  const result: CopartScrapedData = {}

  const lot = str(vehicle.lot_number)
  if (lot) {
    result.lot = lot
  }

  const title = str(vehicle.title)
  if (title) {
    result.name = title
  }

  const vin = str(vehicle.vin)
  if (vin) {
    result.vin = vin
  }

  const year = num(vehicle.year)
  if (year && year > 1980) {
    result.year = year
  }

  const color = str(vehicle.vehicle_specs?.exterior_color)
  if (color) {
    result.color = color
  }

  const transmission = str(vehicle.vehicle_specs?.transmission)
  if (transmission) {
    result.transmission = normTransmission(transmission)
  }

  // vehicles.mileage ya se consume en 3 lugares del código asumiendo
  // millas (sufijo " mi") — se lee `mi` directo, sin convertir `km`.
  // {mi:0, km:0} es un vehículo sin odómetro real (ej. un trailer), no
  // "cero millas": el guard > 0 ya lo trata como vacío.
  const mileage = num(vehicle.odometer?.mi)
  if (mileage && mileage > 0) {
    result.mileage = Math.round(mileage)
  }

  const location = str(vehicle.location?.display)
  if (location) {
    result.location = location
  }

  const images = extractImages(vehicle.media)
  if (images.length) {
    result.images = images
  }

  const auctionAt = str(vehicle.auction?.auction_at)
  if (auctionAt) {
    const d = new Date(auctionAt)
    if (!isNaN(d.getTime())) {
      result.auction_end_at = d.toISOString()
      result.auction_date = d.toISOString().slice(0, 10)
    }
  }

  const driveType = str(vehicle.vehicle_specs?.drive_type)
  if (driveType) {
    result.drivetrain = driveType
  }

  const fuelType = str(vehicle.vehicle_specs?.fuel_type)
  if (fuelType) {
    result.fuel_type = fuelType
  }

  const engineType = str(vehicle.vehicle_specs?.engine?.raw)
  if (engineType) {
    result.engine_type = engineType
  }

  const bodyStyle = str(vehicle.vehicle_specs?.body_style)
  if (bodyStyle) {
    result.body_style = bodyStyle
  }

  const buyNow = num(vehicle.pricing?.buy_now_usd)
  if (buyNow && buyNow > 0) {
    result.buy_now_price = buyNow
  }

  const primaryDamage = str(vehicle.condition?.primary_damage)
  if (primaryDamage) {
    result.primary_damage = primaryDamage
  }

  const secondaryDamage = str(vehicle.condition?.secondary_damage)
  if (secondaryDamage) {
    result.secondary_damage = secondaryDamage
  }

  if (typeof vehicle.condition?.has_key === 'boolean') {
    result.has_key = vehicle.condition.has_key
  }

  // Único valor confirmado contra datos reales: "RUNS AND DRIVES" → true.
  // "Unknown" también es un valor real observado — no se mapea a `false`
  // porque no hay evidencia de qué otros valores existen (STATIONARY? sin
  // confirmar) para poder decir con confianza que significan "no arranca".
  const runCondition = str(vehicle.condition?.run_condition?.value)
  if (runCondition?.toUpperCase() === 'RUNS AND DRIVES') {
    result.run_and_drive = true
  }

  const titleDoc = str(vehicle.sale_document?.name)
  if (titleDoc) {
    result.title_code = titleDoc
  }

  const vehicleType = str(vehicle.type)
  if (vehicleType) {
    result.vehicle_type = vehicleType
  }

  return result
}

/**
 * `media.items` mezcla imágenes con video/vr360 en el mismo array — solo
 * `type === 'image'` trae `thumb`/`full`/`large`; el resto trae `url` en su
 * lugar. Prioriza la más grande disponible. Si `items` falta, cae a
 * `media.thumbs` (array plano de URLs).
 */
function extractImages(media: ApibaraVehicle['media']): string[] {
  const items = media?.items
  if (Array.isArray(items) && items.length) {
    const urls = items
      .filter((it) => it?.type === 'image')
      .map((it) => it.large ?? it.full ?? it.thumb)
      .filter((u): u is string => typeof u === 'string' && !!u)
    if (urls.length) {
      return urls
    }
  }
  const thumbs = media?.thumbs
  if (Array.isArray(thumbs)) {
    return thumbs.filter((u): u is string => typeof u === 'string' && !!u)
  }
  return []
}

// ──────────────────────────────────────────────────────────────────────────────
// HELPERS GENÉRICOS
// ──────────────────────────────────────────────────────────────────────────────

function normTransmission(
  raw: string,
): 'automatic' | 'manual' | 'cvt' | 'other' {
  const t = raw.toLowerCase()
  if (t.includes('auto')) {
    return 'automatic'
  }
  if (t.includes('cvt')) {
    return 'cvt'
  }
  if (t.includes('manual')) {
    return 'manual'
  }
  return 'other'
}

function str(v: unknown): string | undefined {
  if (typeof v === 'string' && v.trim()) {
    return v.trim()
  }
  return undefined
}

function num(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) {
    return v
  }
  return undefined
}
