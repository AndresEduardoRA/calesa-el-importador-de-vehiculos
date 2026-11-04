import type { CatalogBodyStyle, CatalogFuelType } from '@/types/database'

/**
 * Payloads de las ayudas del cotizador (impuestos, transporte y depreciación).
 * Viven aquí y no junto a sus actions porque un módulo `'use server'` sólo debe
 * exportar funciones async, y los editores inline del cotizador los necesitan.
 *
 * Los porcentajes van en decimal (0.1494 = 14,94%); la conversión desde el
 * entero que escribe el usuario ocurre en la UI.
 */

export interface TaxVehicleTypeInput {
  label: string
  ga: number
  iva: number
  /** `null` = ICE variable (se resuelve por la tabla de tramos). */
  ice: number | null
  sort_order: number
  is_active?: boolean
  /** Carrocerías/combustibles que resuelven a este tipo fiscal — ver
   * `lib/tax-transport-resolver.ts`. Vacío = no participa en la resolución
   * automática. */
  body_styles: CatalogBodyStyle[]
  fuel_types: CatalogFuelType[]
}

export interface TaxIceBracketInput {
  /** 0 = año actual, -1 = año anterior. */
  year_offset: number
  displacement: string
  ice: number
  sort_order: number
  is_active?: boolean
}

export interface TransportRateInput {
  category: string
  /** `null` = tarifa no disponible para esa categoría (se muestra «X»). */
  office_price: number | null
  client_price: number | null
  /** Sólo la ruta `dealer`: el precio del destino (`category`) para un
   * contenedor de 20 / 40 pies, `null` = sin precio para ese contenedor. Una
   * tarifa es de un solo tipo: con alguno de los dos, `office_price` y
   * `client_price` van en `null` (lo exige un CHECK de la base). USA y China
   * no los pasan, y entonces el UPDATE no los toca. */
  price_20?: number | null
  price_40?: number | null
  sort_order: number
  is_active?: boolean
  /** Carrocerías que resuelven a esta tarifa dentro de su ruta — ver
   * `lib/tax-transport-resolver.ts`. Vacío = no participa en la resolución
   * automática. Sin `fuel_types`: el combustible no aplica a transporte. */
  body_styles: CatalogBodyStyle[]
}

export interface TransportRouteInput {
  name: string
  origins: string[]
  note: string | null
}

/** `total` no va acá: es columna generada (venta + transporte + grúa). */
export interface ChinaCommissionRateInput {
  category: string
  venta: number
  transporte: number
  grua: number
  sort_order: number
  is_active?: boolean
}

/**
 * Las cuatro variantes de la tabla de depreciación. Espejo del CHECK
 * `quote_depreciation_factors_scope_chk`; si se agrega una variante hay que
 * tocar los dos lados.
 *
 * Vive acá y no en `cotizaciones` porque la dependencia entre las dos features
 * es de un solo sentido (cotizaciones → configuracion) y esta lista la
 * necesitan tanto la action que valida como el editor que la consume.
 */
export const DEPRECIATION_SCOPES = [
  'usa',
  'usa_moto',
  'china',
  'china_moto',
] as const

export type DepreciationScope = (typeof DEPRECIATION_SCOPES)[number]

export function isDepreciationScope(v: string): v is DepreciationScope {
  return (DEPRECIATION_SCOPES as readonly string[]).includes(v)
}

/**
 * Un factor de depreciación (`año → factor`).
 *
 * `factor` NO es un porcentaje ni una proporción en todas las variantes: en
 * `usa`/`china` va entre 0.326 y 1.0, pero en `usa_moto` son multiplicadores
 * entre 5 y 30. Se escribe y se guarda tal cual, sin conversión — a diferencia
 * de los `Tax*Input`, que sí se guardan en decimal.
 */
export interface QuoteDepreciationFactorInput {
  scope: DepreciationScope
  year: number
  factor: number
  sort_order: number
  is_active?: boolean
}
