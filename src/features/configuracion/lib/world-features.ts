import { countryNameEs } from '@/features/configuracion/lib/map-geography'

export interface WorldCountryFeature {
  type: 'Feature'
  geometry: {
    type: 'Polygon' | 'MultiPolygon'
    coordinates: number[][][] | number[][][][]
  }
  properties: { cc: string }
  id?: string | number
}

export interface Adm1Feature {
  type: 'Feature'
  geometry: {
    type: 'Polygon' | 'MultiPolygon'
    coordinates: number[][][] | number[][][][]
  }
  properties: { name: string }
}

async function fetchTopoFeatures<T>(
  url: string,
  objectName: string,
): Promise<T[]> {
  const res = await fetch(url)
  if (!res.ok) {
    throw new Error(`No se pudo cargar ${url}`)
  }
  const topo = await res.json()
  const topojson = await import('topojson-client')
  const object = topo.objects[objectName]
  if (!object) {
    return []
  }
  const fc = topojson.feature(topo, object) as unknown as {
    type: 'FeatureCollection'
    features: T[]
  }
  return fc.features
}

const worldCache = new Map<string, Promise<WorldCountryFeature[]>>()
const adm1Cache = new Map<string, Promise<Adm1Feature[]>>()

/**
 * Países del mapa político — `world.topo.json`, fetch + cache únicos: lo
 * comparten el dibujo del mapa (`usePoliticalMapDressing`), el
 * point-in-polygon del clic (`political-map.tsx`) y el selector de país
 * (`listWorldCountries`, acá abajo), sin repetir la descarga.
 */
export function loadWorldCountryFeatures(): Promise<WorldCountryFeature[]> {
  let cached = worldCache.get('world')
  if (!cached) {
    cached = fetchTopoFeatures<WorldCountryFeature>(
      '/geo/world.topo.json',
      'countries',
    )
    worldCache.set('world', cached)
  }
  return cached
}

export function loadAdm1(adm1: 'US' | 'CL'): Promise<Adm1Feature[]> {
  let cached = adm1Cache.get(adm1)
  if (!cached) {
    const file = adm1 === 'US' ? 'adm1-US' : 'adm1-CL'
    const objectName = adm1 === 'US' ? 'states' : 'regions'
    cached = fetchTopoFeatures<Adm1Feature>(
      `/geo/${file}.topo.json`,
      objectName,
    )
    adm1Cache.set(adm1, cached)
  }
  return cached
}

export function loadUsNation(): Promise<WorldCountryFeature[]> {
  const key = 'us-nation'
  let cached = worldCache.get(key)
  if (!cached) {
    cached = fetchTopoFeatures<WorldCountryFeature>(
      '/geo/adm1-US.topo.json',
      'nation',
    )
    worldCache.set(key, cached)
  }
  return cached
}

export interface WorldCountryOption {
  cc: string
  label: string
}

/**
 * Opciones para el selector de país (`CountryPicker`): un país por `cc`
 * presente en `world.topo.json`, con su nombre en español vía
 * `Intl.DisplayNames` — ninguno hardcodeado acá, así que sumar un país al
 * mapa (`scripts/gen-map-geometry.ts`) alcanza para que aparezca en la
 * lista, sin tocar este archivo.
 */
export async function listWorldCountries(): Promise<WorldCountryOption[]> {
  const features = await loadWorldCountryFeatures()
  const seen = new Set<string>()
  const options: WorldCountryOption[] = []
  for (const feature of features) {
    const cc = feature.properties.cc
    if (!cc || seen.has(cc)) {
      continue
    }
    const label = countryNameEs(cc)
    if (!label) {
      continue
    }
    seen.add(cc)
    options.push({ cc, label })
  }
  options.sort((a, b) => a.label.localeCompare(b.label, 'es'))
  return options
}
