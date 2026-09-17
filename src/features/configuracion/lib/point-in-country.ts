import { countryNameEs } from '@/features/configuracion/lib/map-geography'

export interface PointInCountryGeometry {
  type: 'Polygon' | 'MultiPolygon'
  coordinates: number[][][] | number[][][][]
}

export interface PointInCountryFeature {
  geometry: PointInCountryGeometry
  properties: { cc?: string | undefined }
}

export interface ResolvedPointCountry {
  cc: string
  label: string
}

/**
 * Ray casting sobre un anillo. Los anillos de GeoJSON son `[lng, lat]` —
 * acá se nombra explícito (`lngI`/`latI`) para no confundir el orden.
 */
function isInRing(
  lat: number,
  lng: number,
  ring: readonly (readonly number[])[],
): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const pi = ring[i]!
    const pj = ring[j]!
    const lngI = pi[0]!
    const latI = pi[1]!
    const lngJ = pj[0]!
    const latJ = pj[1]!
    const intersects =
      latI > lat !== latJ > lat &&
      lng < ((lngJ - lngI) * (lat - latI)) / (latJ - latI) + lngI
    if (intersects) {
      inside = !inside
    }
  }
  return inside
}

/** GeoJSON: el primer anillo es el exterior, el resto son agujeros — un
 * punto está adentro del polígono si cae en el exterior y en ningún agujero. */
function isInPolygonRings(
  lat: number,
  lng: number,
  rings: readonly (readonly (readonly number[])[])[],
): boolean {
  const [outer, ...holes] = rings
  if (!outer || !isInRing(lat, lng, outer)) {
    return false
  }
  return !holes.some((hole) => isInRing(lat, lng, hole))
}

function isInGeometry(
  lat: number,
  lng: number,
  geometry: PointInCountryGeometry,
): boolean {
  if (geometry.type === 'Polygon') {
    return isInPolygonRings(lat, lng, geometry.coordinates as number[][][])
  }
  return (geometry.coordinates as number[][][][]).some((rings) =>
    isInPolygonRings(lat, lng, rings),
  )
}

/**
 * lat/lng → país, por point-in-polygon offline contra los contornos de
 * `world.topo.json` (sin API — la decisión de diseño del rediseño de
 * puertos: el país de un puerto sale del punto en el mapa, no al revés).
 *
 * `null` no es un error: mar abierto, un país que no está en el recorte de
 * `world.topo.json` (~18 países hoy), o un polígono sin `properties.cc`
 * degradan igual a "no se pudo determinar el país" — el campo País del
 * formulario queda editable a mano para ese caso.
 */
export function resolveCountryFromPoint(
  lat: number,
  lng: number,
  features: readonly PointInCountryFeature[],
): ResolvedPointCountry | null {
  for (const feature of features) {
    if (!isInGeometry(lat, lng, feature.geometry)) {
      continue
    }
    const cc = feature.properties.cc
    if (!cc) {
      continue
    }
    const label = countryNameEs(cc)
    if (!label) {
      continue
    }
    return { cc, label }
  }
  return null
}

/**
 * Bbox `[[lngOeste, latSur], [lngEste, latNorte]]` de una geometría —
 * calculado de sus propias coordenadas, para encuadrar el mapa en un país
 * sin entrada curada en `COUNTRY_GEOGRAPHY` (sin esto no tendría dónde
 * centrarse la primera vez que se navega a él, antes de que tenga puertos).
 */
export function geometryBounds(
  geometry: PointInCountryGeometry,
): [[number, number], [number, number]] | null {
  let minLng = Infinity
  let minLat = Infinity
  let maxLng = -Infinity
  let maxLat = -Infinity
  let has = false

  const visitRing = (ring: readonly (readonly number[])[]) => {
    for (const point of ring) {
      const lng = point[0]!
      const lat = point[1]!
      has = true
      minLng = Math.min(minLng, lng)
      maxLng = Math.max(maxLng, lng)
      minLat = Math.min(minLat, lat)
      maxLat = Math.max(maxLat, lat)
    }
  }

  const polygons =
    geometry.type === 'Polygon'
      ? [geometry.coordinates as number[][][]]
      : (geometry.coordinates as number[][][][])
  for (const rings of polygons) {
    for (const ring of rings) {
      visitRing(ring)
    }
  }

  return has
    ? [
        [minLng, minLat],
        [maxLng, maxLat],
      ]
    : null
}
