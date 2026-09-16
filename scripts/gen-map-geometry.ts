/**
 * gen-map-geometry — genera la geometría del mapa político de
 * Configuración › Puertos.
 *
 * QUÉ HACE. Escribe tres TopoJSON a `public/geo/`:
 *   - `world.topo.json`   — Chile, EE. UU. y sus 15 vecinos (contornos de país).
 *   - `adm1-US.topo.json` — los 50 estados + DC, más el contorno de la nación.
 *   - `adm1-CL.topo.json` — las 16 regiones de Chile, con nombre en español.
 * Los tres recortados a los países que hacen falta hoy (§2.a de
 * `docs/rediseno/puertos-plan.md`) y cuantizados a 1e4.
 *
 * FUENTES.
 *   - Mundo y EE. UU.: paquetes npm `world-atlas@2.0.2` / `us-atlas@3.0.1`
 *     (Natural Earth 1:50m / Census Bureau 1:10m — licencia ISC del paquete,
 *     datos de dominio público). Se leen locales, sin red.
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
const QUANTIZATION = 1e4

const NE_ADMIN1_URL =
  'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_1_states_provinces.geojson'

/** cc (alpha-2) → id numérico ISO 3166-1, tal como lo usa world-atlas. */
const WORLD_COUNTRIES: Record<string, string> = {
  CL: '152',
  US: '840',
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
  await genAdm1US()
  await genAdm1CL()
}

main().catch((err: unknown) => {
  console.error(err)
  process.exitCode = 1
})
