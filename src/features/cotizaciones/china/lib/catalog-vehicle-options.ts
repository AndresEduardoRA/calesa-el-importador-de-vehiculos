import type {
  CatalogBodyStyle,
  CatalogDrivetrain,
  CatalogFuelType,
  TransmissionType,
} from '@/types/database'

/**
 * Fuente única de la ficha técnica de `catalog_vehicles` (China): valores +
 * label en español + type guard para cada campo. `catalogo` la importa de
 * acá (nunca al revés) porque esta es la feature de la que `catalogo`
 * depende, no la inversa.
 */

/** Mismo vocabulario que `office_vehicles.condition`, pero es un dominio
 * distinto (tabla propia de China) — no reusar `OfficeCondition`. */
export type CatalogCondition = 'new' | 'used'

export const CATALOG_CONDITIONS: readonly CatalogCondition[] = ['new', 'used']

export const CATALOG_CONDITION_LABEL: Record<CatalogCondition, string> = {
  new: 'Nuevo',
  used: 'Usado',
}

export function isCatalogCondition(value: unknown): value is CatalogCondition {
  return value === 'new' || value === 'used'
}

export const CATALOG_FUEL_TYPES: readonly CatalogFuelType[] = [
  'gasoline',
  'diesel',
  'hybrid',
  'plugin_hybrid',
  'electric',
  'gnv',
  'glp',
  'hidrogeno',
  'other',
]

export const CATALOG_FUEL_TYPE_LABEL: Record<CatalogFuelType, string> = {
  gasoline: 'Gasolina',
  diesel: 'Diésel',
  hybrid: 'Híbrido',
  plugin_hybrid: 'Híbrido enchufable',
  electric: 'Eléctrico',
  gnv: 'GNV',
  glp: 'GLP',
  hidrogeno: 'Hidrógeno',
  other: 'Otro',
}

export function isCatalogFuelType(value: unknown): value is CatalogFuelType {
  return (
    typeof value === 'string' &&
    (CATALOG_FUEL_TYPES as readonly string[]).includes(value)
  )
}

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
 * Subconjunto propio de China del enum `transmission_type` (compartido con
 * `vehicles`/`office_vehicles`): incluye `robotizada`/`secuencial` a
 * propósito, distinto de `vehiculos/lib/form-fields.ts` y de
 * `office-vehicle-modal.tsx`, que no los ofrecen.
 */
export const CATALOG_TRANSMISSIONS: readonly TransmissionType[] = [
  'automatic',
  'manual',
  'cvt',
  'robotizada',
  'secuencial',
  'other',
]

export const CATALOG_TRANSMISSION_LABEL: Record<TransmissionType, string> = {
  automatic: 'Automática',
  manual: 'Manual',
  cvt: 'CVT',
  robotizada: 'Robotizada',
  secuencial: 'Secuencial',
  other: 'Otra',
}

export function isCatalogTransmission(
  value: unknown,
): value is TransmissionType {
  return (
    typeof value === 'string' &&
    (CATALOG_TRANSMISSIONS as readonly string[]).includes(value)
  )
}
