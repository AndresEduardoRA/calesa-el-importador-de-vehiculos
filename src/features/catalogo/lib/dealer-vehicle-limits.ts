/**
 * Las cotas del catálogo dealer en UN solo punto (docs/catalogo-dealer.md §2 y §8).
 * `dealer-catalog.sql-parity.test.ts` compara cada una con su gemela en SQL: el
 * tope de página con el `least(…, 50)` de `search_dealer_vehicles`, el de fotos con
 * el `>= 12` de `dealer_vehicle_images_cap` y los tipos con el CHECK de
 * `dealer_vehicles.vehicle_type`.
 */

/** El tope de una página de la RPC (`least(coalesce(p_limit, 12), 50)`). */
export const DEALER_VEHICLES_MAX_PAGE = 50

/** Cuántas fichas pide una pantalla por vez (más una, para saber si hay más). */
export const DEALER_VEHICLES_PAGE_SIZE = 12

/** Cuántas tarjetas se dibujan como máximo; pasado esto, «afiná la búsqueda». */
export const DEALER_VEHICLES_RENDER_CAP = 120

/** Fotos por ficha (`dealer_vehicle_images_cap`). */
export const DEALER_VEHICLE_MAX_IMAGES = 12

/** Los cuatro tipos de USA, los mismos que `VehicleType` (`cotizaciones/usa/types.ts`). */
export const DEALER_VEHICLE_TYPES = [
  'moto',
  'auto',
  'usa_chile',
  'hybrid',
] as const

export type DealerVehicleType = (typeof DEALER_VEHICLE_TYPES)[number]

/** El piso de la búsqueda: con 1 o 2 letras la RPC devuelve nada y la pantalla ni consulta. */
export const DEALER_VEHICLES_MIN_SEARCH = 3
