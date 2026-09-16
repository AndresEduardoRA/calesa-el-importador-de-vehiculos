import type { Port } from '@/types/database'

const EARTH_RADIUS_KM = 6371

export interface GeoPoint {
  lat: number
  lng: number
}

/** Distancia en línea recta (haversine), en km. Nunca tiempo de viaje — eso
 * queda explícito en la UI donde se muestra. */
export function distanceKm(a: GeoPoint, b: GeoPoint): number {
  const t = Math.PI / 180
  const dLat = (b.lat - a.lat) * t
  const dLng = (b.lng - a.lng) * t
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(s))
}

export interface NearestPortResult {
  port: Port
  distanceKm: number
}

/**
 * El puerto disponible más cercano a un punto, en TODA la base — no acotado
 * al país activo (decisión 3 del plan): la pregunta que contesta ("¿qué
 * puerto le queda más cerca a esta subasta?") no sabe de pestañas.
 *
 * `is_available === false` queda afuera del cálculo a propósito —
 * recomendar un puerto que no se puede usar es peor que no recomendar
 * ninguno (especificación §3; el mockup no cumple esta regla, acá sí manda
 * la especificación). El guard de coordenadas finitas es defensivo: hoy
 * `latitude`/`longitude` son NOT NULL con CHECK de rango, así que el estado
 * "puerto sin coordenadas" no puede existir, pero cubre igual un `0,0`.
 */
export function nearestPort(
  point: GeoPoint,
  ports: readonly Port[],
): NearestPortResult | null {
  let best: NearestPortResult | null = null
  for (const port of ports) {
    if (!port.is_available) {
      continue
    }
    if (!Number.isFinite(port.latitude) || !Number.isFinite(port.longitude)) {
      continue
    }
    const d = distanceKm(point, { lat: port.latitude, lng: port.longitude })
    if (!best || d < best.distanceKm) {
      best = { port, distanceKm: d }
    }
  }
  return best
}
