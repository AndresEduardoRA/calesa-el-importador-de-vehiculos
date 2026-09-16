import {
  nearestPort,
  type GeoPoint,
  type NearestPortResult,
} from '@/features/configuracion/lib/geo-distance'
import { COUNTRY_GEOGRAPHY } from '@/features/configuracion/lib/map-geography'
import type { Port } from '@/types/database'

const COORDS_RE = /^(-?\d{1,3}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/

/**
 * `-20.2087, -70.1526` → `{lat,lng}`. Sólo decimales, coma/punto y coma/
 * espacio como separador, signo y decimales opcionales — es lo que el
 * placeholder del campo promete. Ambigüedad resuelta como el mockup: si el
 * primer número cabe en ±90 y el segundo en ±180 es `lat,lng`; si sólo
 * funciona al revés, se acepta invertido.
 */
export function parseCoords(raw: string): GeoPoint | null {
  const m = raw.trim().match(COORDS_RE)
  if (!m) {
    return null
  }
  const a = parseFloat(m[1]!)
  const b = parseFloat(m[2]!)
  if (Math.abs(a) <= 90 && Math.abs(b) <= 180) {
    return { lat: a, lng: b }
  }
  if (Math.abs(b) <= 90 && Math.abs(a) <= 180) {
    return { lat: b, lng: a }
  }
  return null
}

export type SearchResult =
  | { kind: 'empty' }
  | {
      kind: 'coordinates'
      point: GeoPoint
      near: NearestPortResult | null
      hint: string
    }
  | { kind: 'port'; port: Port; hint: string }
  | {
      kind: 'city'
      cc: 'US' | 'CL'
      point: GeoPoint
      near: NearestPortResult | null
      hint: string
    }
  | { kind: 'country'; cc: 'US' | 'CL'; hint: string }
  // `hint` no vive acá: depende de si el filtro por texto libre —que corre
  // río abajo, sobre la tabla— encontró filas o no ("Sin coincidencias").
  | { kind: 'text'; query: string }

function coordinatesHint(
  point: GeoPoint,
  near: NearestPortResult | null,
): string {
  const base = `Coordenadas reconocidas · ${point.lat}, ${point.lng}`
  if (!near) {
    return base
  }
  return `${base} · el más cercano está en ${near.port.country ?? 'un país sin dato'}`
}

/**
 * Resuelve lo que el usuario escribió en el buscador, en el orden de §5.a
 * del plan (va de lo inequívoco a lo ambiguo): coordenadas → puerto conocido
 * → lugar conocido (ciudad o país) → texto libre. Las coordenadas van
 * primero porque no son el nombre de ningún puerto ni ciudad — probarlas
 * primero no le quita nada a nadie. Los puertos van antes que los lugares
 * porque «Iquique» es a la vez ciudad de referencia y ciudad de un puerto, y
 * lo que se quiere al escribir el nombre de un puerto es el puerto.
 *
 * `ports` es la base completa (no la de la pestaña activa): el más cercano
 * es global (decisión 3), y el nombre de un puerto puede coincidir aunque
 * esté en otro país.
 */
export function resolveSearch(
  query: string,
  ports: readonly Port[],
): SearchResult {
  const raw = query
  const point = parseCoords(raw)
  if (point) {
    const near = nearestPort(point, ports)
    return {
      kind: 'coordinates',
      point,
      near,
      hint: coordinatesHint(point, near),
    }
  }

  const t = raw.trim().toLowerCase()
  if (!t) {
    return { kind: 'empty' }
  }

  const port = ports.find((p) =>
    `${p.name} ${p.code ?? ''} ${p.city ?? ''}`.toLowerCase().includes(t),
  )
  if (port) {
    return {
      kind: 'port',
      port,
      hint: `Coincide con ${port.code ?? port.name}`,
    }
  }

  for (const country of COUNTRY_GEOGRAPHY) {
    const city = country.cities.find((c) => c.name.toLowerCase().includes(t))
    if (city) {
      const cityPoint = { lat: city.lat, lng: city.lng }
      const near = nearestPort(cityPoint, ports)
      return {
        kind: 'city',
        cc: country.cc,
        point: cityPoint,
        near,
        hint: `Lugar: ${city.name}`,
      }
    }
    if (country.label.toLowerCase().includes(t)) {
      return { kind: 'country', cc: country.cc, hint: `País: ${country.label}` }
    }
  }

  return { kind: 'text', query: raw }
}
