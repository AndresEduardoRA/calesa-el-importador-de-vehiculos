/**
 * gen-map-geometry — genera la geometría del mapa político de
 * Configuración › Puertos.
 *
 * QUÉ HACE. Escribe tres TopoJSON a `public/geo/` y un JSON chico a
 * `src/features/configuracion/lib/`:
 *   - `world.topo.json`   — el recorte de países de `WORLD_COUNTRIES` de
 *     abajo (contornos de país). Ya NO es sólo Chile/EE. UU./vecinos: sumar
 *     un país es sumar su `id` numérico ISO acá, nada más — el resto de la
 *     app (`resolveCountryFromPoint`, el selector de país) sale de este
 *     archivo, no de una lista escrita a mano en otro lado.
 *   - `adm1-US.topo.json` — los 50 estados + DC, más el contorno de la nación.
 *   - `adm1-CL.topo.json` — las 16 regiones de Chile, con nombre en español.
 *   - `world-country-codes.generated.json` — los `cc` de `world.topo.json`,
 *     nada más (sin geometría): lo usa `map-geography.ts` para poder
 *     resolver el nombre en español de cualquiera de estos países de forma
 *     síncrona (`Intl.DisplayNames`, sin diccionario a mano) sin tener que
 *     importar el TopoJSON completo (~170 KB) sólo para leer una lista de
 *     códigos. Mismo criterio "no editar a mano" que los `.topo.json`.
 * Cuantizados a 1e4 (los TopoJSON).
 *
 * FUENTES.
 *   - Mundo: paquete npm `world-atlas@2.0.2` (Natural Earth 1:50m — licencia
 *     ISC del paquete, datos de dominio público). Se lee local, sin red. El
 *     paquete trae los ~240 países del mundo; `WORLD_COUNTRIES` recorta a
 *     los que la app puede necesitar hoy — ampliar el recorte no pide una
 *     fuente nueva, sólo agregar el id.
 *   - EE. UU.: paquete npm `us-atlas@3.0.1` (Census Bureau 1:10m), local,
 *     sin red.
 *   - Chile (admin-1): Natural Earth 1:10m no trae Chile en su recorte
 *     empaquetado en npm, así que se descarga el GeoJSON completo (dominio
 *     público) del mirror `nvkelso/natural-earth-vector` y se filtra a
 *     `adm0_a3 === 'CHL'`. Requiere red — es el único paso que la necesita.
 *
 * POR QUÉ EXISTE. `public/geo/*.topo.json` se commitea y **no se edita a
 * mano** — este script es la única forma de regenerarlo, igual que
 * `gen-sql-snapshot.ts` con el catálogo de Postgres. La salida es
 * determinista contra las mismas fuentes: regenerar sin cambios deja
 * `git diff` vacío.
 *
 * Uso: pnpm gen:map-geometry
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import type { FeatureCollection } from 'geojson'
import { topology } from 'topojson-server'
import { feature } from 'topojson-client'
import type { Topology } from 'topojson-specification'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const OUT_DIR = path.join(__dirname, '..', 'public', 'geo')
const SRC_LIB_DIR = path.join(
  __dirname,
  '..',
  'src',
  'features',
  'configuracion',
  'lib',
)
const QUANTIZATION = 1e4

const NE_ADMIN1_URL =
  'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_1_states_provinces.geojson'

/**
 * cc (alpha-2) → id numérico ISO 3166-1, tal como lo usa world-atlas. Sumar
 * un país es sumar su entrada acá y regenerar — `CN` se sumó para que
 * `configuracion/puertos` pueda resolver un clic en China por
 * point-in-polygon (antes del alta del primer puerto chino no había ninguna
 * geometría real que "mereciera" versionarse; el punto en el mapa la pide
 * ahora, así que entra igual que cualquier otro país de la lista).
 */
const WORLD_COUNTRIES: Record<string, string> = {
  CL: '152',
  US: '840',
  CN: '156',
  AR: '032',
  BO: '068',
  PE: '604',
  BR: '076',
  PY: '600',
  UY: '858',
  CA: '124',
  MX: '484',
  CU: '192',
  BS: '044',
  GT: '320',
  BZ: '084',
  HN: '340',
  EC: '218',
  CO: '170',
}

type GeneratedTopology = Topology & { generator: string }

function withHeader(topo: Topology, source: string): GeneratedTopology {
  return {
    ...topo,
    generator: `pnpm gen:map-geometry — no editar a mano. Fuente: ${source}.`,
  }
}

function writeJson(fileName: string, data: unknown): void {
  const filePath = path.join(OUT_DIR, fileName)
  fs.writeFileSync(filePath, JSON.stringify(data))
  const bytes = fs.statSync(filePath).size
  console.warn(`✓ public/geo/${fileName} (${(bytes / 1024).toFixed(0)} KB)`)
}

function readLocalTopology(pkgRelativePath: string): Topology {
  const filePath = path.join(__dirname, '..', 'node_modules', pkgRelativePath)
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as Topology
}

async function genWorld(): Promise<void> {
  const raw = readLocalTopology('world-atlas/countries-50m.json')
  const countriesObject = raw.objects.countries
  if (!countriesObject) {
    throw new Error('world-atlas/countries-50m.json no tiene objects.countries')
  }
  const fc = feature(raw, countriesObject) as unknown as FeatureCollection

  const wantedIds = new Set(Object.values(WORLD_COUNTRIES))
  const idToCc = new Map(
    Object.entries(WORLD_COUNTRIES).map(([cc, id]) => [id, cc]),
  )
  const features = fc.features.filter((f) => wantedIds.has(String(f.id)))
  if (features.length !== wantedIds.size) {
    const found = new Set(features.map((f) => String(f.id)))
    const missing = [...wantedIds].filter((id) => !found.has(id))
    throw new Error(`world-atlas no trae estos ids ISO: ${missing.join(', ')}`)
  }
  const withCc = features.map((f) => ({
    ...f,
    properties: { cc: idToCc.get(String(f.id)) },
  }))
  const countriesFc: FeatureCollection = {
    type: 'FeatureCollection',
    features: withCc,
  }

  const topo = topology({ countries: countriesFc }, QUANTIZATION)
  writeJson('world.topo.json', withHeader(topo, 'world-atlas@2.0.2'))
}

/**
 * Sólo los `cc` de `WORLD_COUNTRIES`, sin geometría — `map-geography.ts` lo
 * importa para resolver el nombre en español de cualquiera de estos países
 * (`Intl.DisplayNames`) sin tener que traerse el TopoJSON completo ni
 * mantener un diccionario de nombres a mano. Vive en `src/` (no en
 * `public/geo/`) porque lo consume código TypeScript por import, no el mapa
 * por fetch — mismo patrón que `database.generated.ts`: auto-generado, no
 * se edita a mano.
 */
function genWorldCountryCodes(): void {
  const codes = Object.keys(WORLD_COUNTRIES).sort()
  const filePath = path.join(SRC_LIB_DIR, 'world-country-codes.generated.json')
  fs.writeFileSync(filePath, `${JSON.stringify(codes, null, 2)}\n`)
  console.warn(
    `✓ src/features/configuracion/lib/world-country-codes.generated.json (${codes.length} países)`,
  )
}

async function genAdm1US(): Promise<void> {
  const raw = readLocalTopology('us-atlas/states-10m.json')
  const statesObject = raw.objects.states
  const nationObject = raw.objects.nation
  if (!statesObject || !nationObject) {
    throw new Error('us-atlas/states-10m.json no tiene objects.states/.nation')
  }
  const statesFc = feature(raw, statesObject) as unknown as FeatureCollection
  const nationFc = feature(raw, nationObject) as unknown as FeatureCollection

  // Sólo los 50 estados + DC — us-atlas también trae 5 territorios
  // (Puerto Rico, Guam, Samoa Americana, Islas Marianas del Norte, Islas
  // Vírgenes) que el mapa político no necesita: el encuadre de §1.d es
  // fitBounds a los 48 contiguos, y ninguno de los tres puertos de EE. UU.
  // está fuera de los 50 + DC.
  const TERRITORIES = new Set([
    'American Samoa',
    'Commonwealth of the Northern Mariana Islands',
    'Guam',
    'Puerto Rico',
    'United States Virgin Islands',
  ])
  const states = statesFc.features.filter(
    (f) => !TERRITORIES.has(String(f.properties?.name)),
  )
  const statesFiltered: FeatureCollection = {
    type: 'FeatureCollection',
    features: states,
  }

  const topo = topology(
    { states: statesFiltered, nation: nationFc },
    QUANTIZATION,
  )
  writeJson('adm1-US.topo.json', withHeader(topo, 'us-atlas@3.0.1'))
}

async function genAdm1CL(): Promise<void> {
  console.warn(`Descargando ${NE_ADMIN1_URL} …`)
  const res = await fetch(NE_ADMIN1_URL)
  if (!res.ok) {
    throw new Error(
      `No se pudo descargar ne_10m_admin_1_states_provinces.geojson: HTTP ${res.status}`,
    )
  }
  const ne = (await res.json()) as FeatureCollection
  const chile = ne.features.filter((f) => f.properties?.adm0_a3 === 'CHL')
  if (chile.length !== 16) {
    throw new Error(
      `Se esperaban 16 regiones de Chile en Natural Earth admin-1 y se encontraron ${chile.length}`,
    )
  }
  const regions = chile.map((f) => ({
    ...f,
    properties: { name: f.properties?.name as string },
  }))
  const regionsFc: FeatureCollection = {
    type: 'FeatureCollection',
    features: regions,
  }

  const topo = topology({ regions: regionsFc }, QUANTIZATION)
  writeJson(
    'adm1-CL.topo.json',
    withHeader(
      topo,
      'Natural Earth 10m admin-1 (nvkelso/natural-earth-vector)',
    ),
  )
}

async function main(): Promise<void> {
  fs.mkdirSync(OUT_DIR, { recursive: true })
  await genWorld()
  genWorldCountryCodes()
  await genAdm1US()
  await genAdm1CL()
}

main().catch((err: unknown) => {
  console.error(err)
  process.exitCode = 1
})
