import type {
  OfficeVehicle,
  OfficeVehicleImage,
  CatalogDrivetrain,
  CatalogBodyStyle,
} from '@/types/database'

/**
 * Estado COMERCIAL del vehículo. Es `text` con CHECK en la BD (no un enum), así
 * que el tipo estrecho vive acá. Ver el comentario de la columna en
 * `20260820120000_office_vehicles.sql`.
 */
export type OfficeStatus = 'available' | 'reserved' | 'sold' | 'withdrawn'

export const OFFICE_STATUSES: readonly OfficeStatus[] = [
  'available',
  'reserved',
  'sold',
  'withdrawn',
]

export function isOfficeStatus(value: unknown): value is OfficeStatus {
  return (
    typeof value === 'string' &&
    (OFFICE_STATUSES as readonly string[]).includes(value)
  )
}

/** Mismo vocabulario que `catalog_vehicles.condition`. */
export type OfficeCondition = 'new' | 'used'

export function isOfficeCondition(value: unknown): value is OfficeCondition {
  return value === 'new' || value === 'used'
}

/**
 * Ficha técnica de `catalog_vehicles` (China). `catalog_drivetrain` y
 * `catalog_body_style` son enums reales de la BD (no `text` con CHECK como
 * `OfficeStatus`), pero se documentan acá con el mismo patrón — array +
 * label en español + type guard — porque el enum de la BD guarda la clave y
 * el label en español para la UI vive en el `types.ts` de la feature.
 */
export const CATALOG_DRIVETRAINS: readonly CatalogDrivetrain[] = [
  'delantera',
  'trasera',
  'awd',
  '4x4',
  '6x6',
  'otra',
]

export const CATALOG_DRIVETRAIN_LABEL: Record<CatalogDrivetrain, string> = {
  delantera: 'Delantera',
  trasera: 'Trasera',
  awd: 'AWD',
  '4x4': '4x4',
  '6x6': '6x6',
  otra: 'Otra',
}

export function isCatalogDrivetrain(
  value: unknown,
): value is CatalogDrivetrain {
  return (
    typeof value === 'string' &&
    (CATALOG_DRIVETRAINS as readonly string[]).includes(value)
  )
}

export const CATALOG_BODY_STYLES: readonly CatalogBodyStyle[] = [
  'auto',
  'crossover',
  'vagoneta',
  'vagoneta_grande',
  'camioneta',
  'camioneta_grande',
  'camion',
  'tracto_camion',
  'utv',
  'atv',
  'motocicleta',
]

export const CATALOG_BODY_STYLE_LABEL: Record<CatalogBodyStyle, string> = {
  auto: 'Auto',
  crossover: 'Crossover',
  vagoneta: 'Vagoneta',
  vagoneta_grande: 'Vagoneta grande',
  camioneta: 'Camioneta',
  camioneta_grande: 'Camioneta grande',
  camion: 'Camión',
  tracto_camion: 'Tracto camión',
  utv: 'UTV',
  atv: 'ATV',
  motocicleta: 'Motocicleta',
}

export function isCatalogBodyStyle(value: unknown): value is CatalogBodyStyle {
  return (
    typeof value === 'string' &&
    (CATALOG_BODY_STYLES as readonly string[]).includes(value)
  )
}

/**
 * Columnas INTERNAS: nunca salen en una lectura del catálogo.
 *
 * `note` son observaciones internas y `min_price_usd` el piso de negociación:
 * mostrarlos en la ficha que un asesor abre delante del cliente sería filtrar
 * el margen. La regla se hace cumplir con el tipo —`OfficeVehiclePublic` no las
 * tiene, así que leerlas no compila— además de con el `SELECT` explícito de
 * cada query.
 */
export type OfficeInternalField = 'note' | 'min_price_usd'

export type OfficeVehiclePublic = Omit<OfficeVehicle, OfficeInternalField>

/** Fila del listado: los campos publicables + su portada. */
export type OfficeVehicleCard = OfficeVehiclePublic & {
  images: Pick<OfficeVehicleImage, 'url'>[]
}

/**
 * Ficha COMPLETA para el editor, campos internos incluidos. Solo la devuelve
 * `getOfficeVehicleForEdit`, que es admin/owner.
 */
export type OfficeVehicleEditable = OfficeVehicle

export interface OfficeVehiclesResult {
  rows: OfficeVehicleCard[]
  total: number
}

/**
 * Los tres orígenes que viven bajo `/vehiculos`, seleccionados con `?origen=`.
 * `usa` es el inventario de importación (tabla `vehicles`, `features/vehiculos`,
 * default); `china` son vehículos POR IMPORTAR (tabla `catalog_vehicles`);
 * `oficina` son vehículos que YA están en plaza y se venden (tabla
 * `office_vehicles`).
 */
export type CatalogOrigin = 'usa' | 'china' | 'oficina'

export function asCatalogOrigin(value: string | undefined): CatalogOrigin {
  if (value === 'china') {
    return 'china'
  }
  if (value === 'oficina') {
    return 'oficina'
  }
  return 'usa'
}
