/**
 * Centroide ponderado por área de un polígono (fórmula estándar del
 * "shoelace"), para las etiquetas de división/ciudad del mapa político — el
 * equivalente de `d3.geoPath#centroid` que usa el mockup, sin tirar de d3.
 * En un `MultiPolygon` (una región con islas, ej. EE. UU./Chile) usa el
 * anillo de mayor área: es donde tiene sentido poner el texto, no en un
 * islote perdido.
 */

type Ring = readonly (readonly [number, number])[]

function ringArea(ring: Ring): number {
  let sum = 0
  for (let i = 0; i < ring.length - 1; i++) {
    const [x0, y0] = ring[i]!
    const [x1, y1] = ring[i + 1]!
    sum += x0 * y1 - x1 * y0
  }
  return sum / 2
}

function ringCentroid(ring: Ring): [number, number] | null {
  const area = ringArea(ring)
  if (area === 0) {
    return null
  }
  let cx = 0
  let cy = 0
  for (let i = 0; i < ring.length - 1; i++) {
    const [x0, y0] = ring[i]!
    const [x1, y1] = ring[i + 1]!
    const cross = x0 * y1 - x1 * y0
    cx += (x0 + x1) * cross
    cy += (y0 + y1) * cross
  }
  const factor = 1 / (6 * area)
  return [cx * factor, cy * factor]
}

/** Área absoluta aproximada (mismas unidades que las coordenadas de entrada). */
export function outerRingArea(polygon: number[][][]): number {
  const ring = polygon[0] as Ring | undefined
  return ring ? Math.abs(ringArea(ring)) : 0
}

export function polygonCentroid(
  geometry:
    | { type: 'Polygon'; coordinates: number[][][] }
    | { type: 'MultiPolygon'; coordinates: number[][][][] },
): [number, number] | null {
  const polygons =
    geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates

  let best: { area: number; centroid: [number, number] } | null = null
  for (const polygon of polygons) {
    const ring = polygon[0] as Ring | undefined
    if (!ring || ring.length < 4) {
      continue
    }
    const area = Math.abs(ringArea(ring))
    const centroid = ringCentroid(ring)
    if (centroid && (!best || area > best.area)) {
      best = { area, centroid }
    }
  }
  return best?.centroid ?? null
}
