import worldCountryCodes from '@/features/configuracion/lib/world-country-codes.generated.json'

/**
 * Puente entre `ports.country` (texto libre) y la geometría versionada en
 * `public/geo/world.topo.json`. Antes era una lista cerrada (sólo EE. UU./
 * Chile): ahora el país de un puerto sale del PUNTO en el mapa, resuelto por
 * point-in-polygon (`point-in-country.ts`) contra `world.topo.json` —
 * cualquier país con geometría ahí resuelve, sin tocar este archivo.
 * `COUNTRY_GEOGRAPHY` deja de ser la lista de países permitidos y pasa a ser
 * sólo el detalle opcional —divisiones adm1 y ciudades de referencia— de los
 * países que lo tienen hoy (EE. UU. y Chile); el resto del mundo funciona
 * igual, con menos detalle (sin adm1, sin ciudades, con un bbox calculado de
 * su propio contorno en vez de uno curado a mano — ver `geometryBounds` en
 * `point-in-country.ts`, usado desde `use-political-map-dressing.ts`).
 *
 * `resolveCountryGeography()` compara por coincidencia laxa (sin acentos,
 * sin puntos, minúsculas) para que "Estados Unidos", "EE. UU.", "EEUU" y
 * "USA" caigan en la misma entrada. Además de esos alias históricos, resuelve
 * genéricamente cualquier nombre canónico en español de los países que
 * `world.topo.json` trae hoy, vía `Intl.DisplayNames` — sumar un país a
 * `world-country-codes.generated.json` (generado por
 * `scripts/gen-map-geometry.ts`, no a mano) alcanza para que su nombre
 * resuelva, sin escribirlo en ningún diccionario. Un valor que no resuelve
 * —o `null`— no es un error: la pestaña de ese país igual se arma (agrupando
 * por el valor crudo de `country`), sólo que sin geometría ni ciudades de
 * referencia.
 */

export interface ReferenceCity {
  name: string
  lat: number
  lng: number
}

export interface CountryGeography {
  /** Código ISO 3166-1 alpha-2 — matchea `properties.cc` de `world.topo.json`
   * cuando hay geometría para este país. */
  cc: string
  /** Nombre canónico, el que se muestra en la pestaña. */
  label: string
  /** `[[lngOeste, latSur], [lngEste, latNorte]]` — encuadre cuando no hay
   * `adm1`. Sólo los países curados de `COUNTRY_GEOGRAPHY` traen uno a mano;
   * el resto se calcula de su propio contorno (`geometryBounds`). */
  bbox?: [[number, number], [number, number]]
  /** Archivo `adm1-<adm1>.topo.json` con las divisiones internas, si hay uno. */
  adm1?: 'US' | 'CL'
  cities: ReferenceCity[]
}

const US_CITIES: ReferenceCity[] = [
  { name: 'Los Ángeles', lat: 34.05, lng: -118.24 },
  { name: 'Houston', lat: 29.76, lng: -95.37 },
  { name: 'Atlanta', lat: 33.75, lng: -84.39 },
  { name: 'Nueva York', lat: 40.71, lng: -74.01 },
  { name: 'Chicago', lat: 41.88, lng: -87.63 },
  { name: 'Miami', lat: 25.76, lng: -80.19 },
  { name: 'Dallas', lat: 32.78, lng: -96.8 },
  { name: 'Seattle', lat: 47.61, lng: -122.33 },
  { name: 'Denver', lat: 39.74, lng: -104.99 },
  { name: 'Phoenix', lat: 33.45, lng: -112.07 },
]

const CL_CITIES: ReferenceCity[] = [
  { name: 'Santiago', lat: -33.45, lng: -70.67 },
  { name: 'Arica', lat: -18.48, lng: -70.31 },
  { name: 'Iquique', lat: -20.22, lng: -70.14 },
  { name: 'Antofagasta', lat: -23.65, lng: -70.4 },
  { name: 'Valparaíso', lat: -33.05, lng: -71.62 },
  { name: 'La Serena', lat: -29.9, lng: -71.25 },
  { name: 'Calama', lat: -22.46, lng: -68.93 },
]

/**
 * Detalle curado a mano —adm1, ciudades de referencia y bbox fijo— para los
 * países que lo tienen hoy. Ya NO es la lista de países permitidos (ver
 * arriba): un país fuera de esta lista igual arma su pestaña y su mapa, con
 * geometría genérica si `world.topo.json` la tiene y sin geometría (pero sin
 * romper nada) si no.
 */
export const COUNTRY_GEOGRAPHY: readonly CountryGeography[] = [
  {
    cc: 'US',
    label: 'Estados Unidos',
    // Los 48 contiguos, no el país entero: MapLibre no proyecta Albers
    // (§1.d), y los tres puertos de EE. UU. de la base (Long Beach,
    // Savannah, Houston) están todos acá adentro.
    bbox: [
      [-125, 24],
      [-66, 50],
    ],
    adm1: 'US',
    cities: US_CITIES,
  },
  {
    cc: 'CL',
    label: 'Chile',
    bbox: [
      [-82, -37],
      [-54, -15],
    ],
    adm1: 'CL',
    cities: CL_CITIES,
  },
]

/**
 * País con el que arranca el mapa cuando `ports` está vacía: sin filas no
 * hay `groups`, así que `defaultActiveCountry` (que elige el primero en
 * orden alfabético) no tiene de dónde elegir y devuelve `null`. El mapa
 * necesita igual una `CountryGeography` para centrarse — sin ella
 * `usePoliticalMapDressing` no tiene bbox que encuadrar y el mapa queda
 * flotando en la vista mundial inicial, sin país en foco. Mismo criterio de
 * desempate que `defaultActiveCountry` (alfabético) pero aplicado a esta
 * lista curada en lugar de a los grupos, porque sin puertos no hay grupos
 * que ordenar.
 */
export function fallbackCountryGeography(): CountryGeography {
  return [...COUNTRY_GEOGRAPHY].sort((a, b) =>
    a.label.localeCompare(b.label, 'es'),
  )[0]!
}

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\./g, '')
    .trim()
    .replace(/\s+/g, ' ')
}

/**
 * Alias históricos que no son el nombre canónico en español de ningún país
 * — `resolveCountryGeography` los prueba antes del match genérico de abajo.
 * Un alias nuevo sólo si `ports.country` de verdad trae una variante así (no
 * se inventan "por las dudas").
 */
const ALIASES: Record<string, string> = {
  [normalize('EE. UU.')]: 'US',
  [normalize('EE UU')]: 'US',
  [normalize('EEUU')]: 'US',
  [normalize('USA')]: 'US',
  [normalize('US')]: 'US',
}

let genericNameIndex: Map<string, string> | null = null

/**
 * normalize(nombre canónico en español) → cc, para cada país de
 * `world-country-codes.generated.json` (los que `world.topo.json` trae hoy).
 * Se computa una sola vez — no cambia en la vida del proceso.
 */
function genericIndex(): Map<string, string> {
  if (!genericNameIndex) {
    const displayNames = new Intl.DisplayNames(['es'], { type: 'region' })
    const map = new Map<string, string>()
    for (const cc of worldCountryCodes as readonly string[]) {
      const name = displayNames.of(cc)
      if (name && name !== cc) {
        map.set(normalize(name), cc)
      }
    }
    genericNameIndex = map
  }
  return genericNameIndex
}

/**
 * `cc` ISO 3166-1 → nombre canónico en español, vía `Intl.DisplayNames` —
 * nunca hardcodeado, así que un `cc` nuevo (resuelto por point-in-polygon,
 * por ejemplo) nunca implica agregar su nombre en algún lado.
 */
export function countryNameEs(cc: string): string | null {
  try {
    const name = new Intl.DisplayNames(['es'], { type: 'region' }).of(cc)
    return name && name !== cc ? name : null
  } catch {
    return null
  }
}

function resolveCc(country: string): string | null {
  const key = normalize(country)
  return ALIASES[key] ?? genericIndex().get(key) ?? null
}

/**
 * Resuelve un `ports.country` (texto libre, puede ser `null`) contra la
 * geometría conocida — cualquier país de `world-country-codes.generated.json`,
 * no una lista cerrada. `null` si no hay match (texto irreconocible, país sin
 * geometría, vacío...) — la pestaña se arma igual del lado de quien llama,
 * sin geometría.
 */
export function resolveCountryGeography(
  country: string | null,
): CountryGeography | null {
  if (country == null) {
    return null
  }
  const cc = resolveCc(country)
  if (!cc) {
    return null
  }
  const curated = COUNTRY_GEOGRAPHY.find((c) => c.cc === cc)
  if (curated) {
    return curated
  }
  const label = countryNameEs(cc)
  if (!label) {
    return null
  }
  return { cc, label, cities: [] }
}
