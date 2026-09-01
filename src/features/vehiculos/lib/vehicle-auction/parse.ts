import type { ApibaraVehicle, CopartScrapedData } from './types'

/**
 * Mapeo puro de `ApibaraVehicle` (Copart o IAAI, ya normalizado por
 * apibara.tech) → `CopartScrapedData` (schema de `vehicles`). No hace red ni
 * toca la base: es la única pieza a modificar si apibara cambia su contrato.
 * El transporte vive en `fetch.ts` y la orquestación/persistencia en
 * `actions/actions-copart.ts`.
 */

export const MIN_VEHICLE_YEAR = 2025

// ──────────────────────────────────────────────────────────────────────────────
// VALIDACIÓN DE TÍTULO
//
// Regla de negocio real (no cosmética): rechaza títulos salvage/junk/flood.
// apibara no documenta un campo equivalente al `tcd` de Copart/Decodo — esta
// función queda lista para cuando se confirme uno (ver `title_code` abajo),
// pero mientras tanto recibe `undefined` y no rechaza nada. Es una pérdida
// real de protección para vehículos importados desde apibara hasta que se
// confirme el campo con una llamada real a la API.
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
// Campos documentados por el OpenAPI spec de apibara y mapeados acá:
//   lot_number, vin, title, year, color, transmission, drive_type,
//   fuel_type, type, odometer, damage, auction.auction_at,
//   pricing.buy_now_usd, location.display, media.photos.
//
// Campos que el parser de Copart/Decodo daba por sentados y que apibara NO
// documenta (`additionalProperties: true` permite que existan sin listar,
// pero no se adivina el nombre): engine_type, title_code, run_and_drive,
// estimated_retail_value, secondary_damage, cylinders, has_key, body_style.
// Quedan vacíos hasta confirmarlos con una llamada real a la API (bloqueado
// hoy: la API key en .env está expirada — ver docs/ESTADO.md).
//
// sale_status/sale_flags: el spec no documenta el vocabulario real de
// auction.state/lot_status/lot_sub_status (solo da un ejemplo suelto de cada
// uno, sin enum) — mapear sin datos reales sería adivinar un enum de
// negocio. Quedan sin setear (el formulario ya cae a 'UNKNOWN'/sin flags por
// defecto cuando el campo falta) hasta poder confirmarlos.
//
// yard_time_zone: apibara no da la zona IANA del yard — queda vacío a
// propósito, sin tabla estado→timezone inventada. `auction_date` se deriva
// como la fecha de calendario EN UTC de `auction_at` (puede correrse un día
// cerca de medianoche respecto a la fecha local real del yard).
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

  const color = str(vehicle.color)
  if (color) {
    result.color = color
  }

  const transmission = str(vehicle.transmission)
  if (transmission) {
    result.transmission = normTransmission(transmission)
  }

  // Unidad no confirmada (mi o km) — el spec no la documenta. Se toma tal
  // cual, igual que el comportamiento anterior con Copart/Decodo (que
  // también asumía millas sin confirmación explícita del proveedor).
  const odometer = num(vehicle.odometer)
  if (odometer && odometer > 0) {
    result.mileage = Math.round(odometer)
  }

  const location = str(vehicle.location?.display)
  if (location) {
    result.location = location
  }

  const photos = vehicle.media?.photos
  if (Array.isArray(photos)) {
    const urls = photos.filter((u): u is string => typeof u === 'string' && !!u)
    if (urls.length) {
      result.images = urls
    }
  }

  const auctionAt = str(vehicle.auction?.auction_at)
  if (auctionAt) {
    const d = new Date(auctionAt)
    if (!isNaN(d.getTime())) {
      result.auction_end_at = d.toISOString()
      result.auction_date = d.toISOString().slice(0, 10)
    }
  }

  const driveType = str(vehicle.drive_type)
  if (driveType) {
    result.drivetrain = driveType
  }

  const fuelType = str(vehicle.fuel_type)
  if (fuelType) {
    result.fuel_type = fuelType
  }

  const buyNow = num(vehicle.pricing?.buy_now_usd)
  if (buyNow && buyNow > 0) {
    result.buy_now_price = buyNow
  }

  const damage = str(vehicle.damage)
  if (damage) {
    result.primary_damage = damage
  }

  const vehicleType = str(vehicle.type)
  if (vehicleType) {
    result.vehicle_type = vehicleType
  }

  return result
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
