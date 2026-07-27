/**
 * Payloads de las ayudas del cotizador (impuestos y transporte). Viven aquí y
 * no junto a sus actions porque un módulo `'use server'` sólo debe exportar
 * funciones async, y los editores inline del cotizador los necesitan.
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
  sort_order: number
  is_active?: boolean
}

export interface TransportRouteInput {
  name: string
  origins: string[]
  note: string | null
}
