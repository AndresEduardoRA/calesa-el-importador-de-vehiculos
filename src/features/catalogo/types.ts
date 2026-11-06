import { isVehicleType } from '@/features/cotizaciones/lib/vehicle-type'
import type { VehicleType } from '@/features/cotizaciones/usa/types'
import type {
  DealerVehicle,
  DealerVehicleImage,
  OfficeVehicle,
  OfficeVehicleImage,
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
 * Una fila de la lista del catálogo dealer: lo que devuelve `search_dealer_vehicles`
 * (la portada ya viene dentro). Los tipos generados de la RPC no marcan nada como
 * nullable porque son columnas de un `RETURNS TABLE`; acá se dice la verdad.
 */
export interface DealerVehicleRow {
  id: string
  title: string
  brand: string | null
  model: string | null
  year: number | null
  vehicle_type: string
  /** Los dos precios sugeridos (cualquiera puede faltar) con UNA fecha (docs/catalogo-dealer.md, D5). */
  dealer_price_new_usd: number | null
  dealer_price_used_usd: number | null
  dealer_price_at: string | null
  dealer_name: string | null
  is_active: boolean
  /** Tal cual lo devolvió la base (microsegundos incluidos): es el cursor, no un `Date`. */
  created_at: string
  cover_url: string | null
}

/** La ficha entera con sus fotos en orden (la portada primero) y quién la cargó: el drawer y el editor. */
export interface DealerVehicleDetail {
  vehicle: DealerVehicle
  images: Pick<DealerVehicleImage, 'id' | 'url' | 'sort_order'>[]
  creatorName: string | null
}

/** Qué fichas lista la pantalla: las tres posibilidades de `p_status`. */
export type DealerStatus = 'active' | 'archived' | 'all'

export function asDealerStatus(value: string | undefined): DealerStatus {
  return value === 'archived' || value === 'all' ? value : 'active'
}

/**
 * El filtro de tipo de la lista dealer: uno de los cuatro (el `p_type` de la RPC) o
 * ninguno. Lo que llega de `?tipo=` se valida acá: un valor inventado o escrito a mano
 * no llega a la RPC (que lo rechazaría con 22023) y la lista es la de siempre.
 */
export function asDealerType(value: string | undefined): VehicleType | null {
  return isVehicleType(value) ? value : null
}

/**
 * Los cuatro orígenes que viven bajo `/vehiculos`, seleccionados con `?origen=`.
 * `usa` es el inventario de importación (tabla `vehicles`, `features/vehiculos`,
 * default); `china` son vehículos POR IMPORTAR (tabla `catalog_vehicles`);
 * `oficina` son vehículos que YA están en plaza y se venden (tabla
 * `office_vehicles`); `dealer` son las fichas de la Compra dealer USA (tabla
 * `dealer_vehicles`, docs/catalogo-dealer.md).
 */
export type CatalogOrigin = 'usa' | 'china' | 'oficina' | 'dealer'

export function asCatalogOrigin(value: string | undefined): CatalogOrigin {
  if (value === 'china') {
    return 'china'
  }
  if (value === 'oficina') {
    return 'oficina'
  }
  if (value === 'dealer') {
    return 'dealer'
  }
  return 'usa'
}
