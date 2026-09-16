import type { Json } from '@/types/database'

export type PortFeature = {
  type: 'Feature'
  geometry: { type: 'Polygon'; coordinates: number[][][] }
  properties: Record<string, unknown>
}

export function parseArea(area: Json | null): PortFeature | null {
  if (!area || typeof area !== 'object' || Array.isArray(area)) {
    return null
  }
  const a = area as Record<string, unknown>
  if (a.type === 'Feature') {
    return a as unknown as PortFeature
  }
  if (a.type === 'Polygon') {
    return {
      type: 'Feature',
      geometry: a as unknown as PortFeature['geometry'],
      properties: {},
    }
  }
  return null
}
