import {
  DEALER_VEHICLES_MAX_PAGE,
  DEALER_VEHICLES_MIN_SEARCH,
  DEALER_VEHICLES_PAGE_SIZE,
  DEALER_VEHICLES_RENDER_CAP,
} from '@/features/catalogo/lib/dealer-vehicle-limits'
import type {
  DealerVehicleDetail,
  DealerVehicleRow,
} from '@/features/catalogo/types'

/**
 * La lógica pura de «Cargar más» de la lista dealer: cuánto pedir, cómo sumar la
 * página y cuándo decir «afiná la búsqueda». Sin I/O ni React, para probarla sin
 * pantalla. Las cotas viven en `dealer-vehicle-limits.ts`, en un solo punto.
 */

/** Lo que la pantalla hace con el término escrito. */
export type DealerSearchState = 'list' | 'too-short' | 'search'

/** Sin término = la lista; 1–2 letras = nada que consultar; 3 o más = búsqueda. */
export function dealerSearchState(q: string): DealerSearchState {
  const len = q.trim().length
  if (len === 0) {
    return 'list'
  }
  return len < DEALER_VEHICLES_MIN_SEARCH ? 'too-short' : 'search'
}

/**
 * Cuántas fichas pedir ahora (sin la de más que se pide para saber si hay otra
 * página): una página, pero nunca más de lo que cabe bajo el tope de dibujo ni
 * del tope de la RPC. 0 = el tope ya se alcanzó.
 */
export function nextPageLimit(loaded: number): number {
  return Math.max(
    0,
    Math.min(
      DEALER_VEHICLES_PAGE_SIZE,
      DEALER_VEHICLES_MAX_PAGE,
      DEALER_VEHICLES_RENDER_CAP - loaded,
    ),
  )
}

/**
 * Suma una página. `fetched` trae hasta `limit + 1` filas: si vino la de más,
 * hay otra página. Se descartan las que ya estaban (una ficha nueva puede
 * correr el borde entre dos pedidos) sin perder el cursor.
 */
export function appendDealerPage(
  prev: DealerVehicleRow[],
  fetched: DealerVehicleRow[],
  limit: number,
): { rows: DealerVehicleRow[]; hasMore: boolean } {
  const page = fetched.slice(0, limit)
  const seen = new Set(prev.map((r) => r.id))
  return {
    rows: [...prev, ...page.filter((r) => !seen.has(r.id))],
    hasMore: fetched.length > limit,
  }
}

/** Hay más fichas pero ya se dibujó el tope: el botón pasa a «afiná la búsqueda». */
export function renderCapReached(loaded: number, hasMore: boolean): boolean {
  return hasMore && loaded >= DEALER_VEHICLES_RENDER_CAP
}

/**
 * La ficha entera vista como una fila de la lista (con la portada = la primera foto):
 * lo que el cotizador necesita para elegir una ficha que abrió en el detalle, sin
 * volver a pedirla.
 */
export function dealerRowOf(detail: DealerVehicleDetail): DealerVehicleRow {
  const v = detail.vehicle
  return {
    id: v.id,
    title: v.title,
    brand: v.brand,
    model: v.model,
    year: v.year,
    vehicle_type: v.vehicle_type,
    dealer_price_new_usd: v.dealer_price_new_usd,
    dealer_price_used_usd: v.dealer_price_used_usd,
    dealer_price_at: v.dealer_price_at,
    dealer_name: v.dealer_name,
    is_active: v.is_active,
    created_at: v.created_at,
    cover_url: detail.images[0]?.url ?? null,
  }
}
