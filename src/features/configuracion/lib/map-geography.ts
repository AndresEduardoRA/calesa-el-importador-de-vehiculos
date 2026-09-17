/**
 * Puente entre `ports.country` (texto libre) y la geometría versionada en
 * `public/geo/*.topo.json`. La lista de abajo **es** la lista cerrada de
 * países que decisión 4 de `docs/rediseno/puertos-plan.md` pide: sale de qué
 * contornos existen, no al revés.
 *
 * `resolveCountryGeography()` compara por coincidencia laxa (sin acentos, sin
 * puntos, minúsculas) para que "Estados Unidos", "EE. UU.", "EEUU" y "USA"
 * caigan en la misma entrada. Un valor que no resuelve —o `null`— no es un
 * error: la pestaña de ese país igual se arma (agrupando por el valor crudo
 * de `country`), sólo que sin geometría ni ciudades de referencia (§2.d del
 * plan). Es el camino por el que China entra el día que exista un puerto
 * chino, sin tocar este archivo.
 */

export interface ReferenceCity {
  name: string
  lat: number
  lng: number
}

export interface CountryGeography {
  /** Código de dos letras — matchea `properties.cc` de `world.topo.json`. */
  cc: 'US' | 'CL'
  /** Nombre canónico, el que se muestra en la pestaña. */
  label: string
  /** `[[lngOeste, latSur], [lngEste, latNorte]]` — encuadre cuando no hay `adm1`. */
  bbox: [[number, number], [number, number]]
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
 * Países con geometría versionada hoy. China queda deliberadamente afuera
 * (§2.a/§2.e del plan): sus 5 puertos son "la propuesta nueva" del mockup, no
 * datos reales, y su geometría (medida en §2.b) no se versiona hasta que
 * exista un puerto chino de verdad — el día que exista, este archivo suma su
 * entrada y `adm1-CN.topo.json` al lado de los otros dos.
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
 * lista cerrada en lugar de a los grupos, porque sin puertos no hay grupos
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

/** Alias normalizado → `cc`. Cada país de `COUNTRY_GEOGRAPHY` entra por su `label`. */
const ALIASES: Record<string, CountryGeography['cc']> = {
  [normalize('Estados Unidos')]: 'US',
  [normalize('EE. UU.')]: 'US',
  [normalize('EE UU')]: 'US',
  [normalize('EEUU')]: 'US',
  [normalize('USA')]: 'US',
  [normalize('US')]: 'US',
  [normalize('Chile')]: 'CL',
}

/**
 * Resuelve un `ports.country` (texto libre, puede ser `null`) contra la
 * geometría conocida. `null` si no hay match — la pestaña se arma igual del
 * lado de quien la llama, sin geometría (§2.d).
 */
export function resolveCountryGeography(
  country: string | null,
): CountryGeography | null {
  if (country == null) {
    return null
  }
  const cc = ALIASES[normalize(country)]
  if (!cc) {
    return null
  }
  return COUNTRY_GEOGRAPHY.find((c) => c.cc === cc) ?? null
}
