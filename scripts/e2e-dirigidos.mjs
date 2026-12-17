// Los e2e que corre un PR en CI: el completo si el cambio toca algo compartido (Nivel 2, `scripts/nivel.mjs`) o algo que mueve a todos
// los specs; si no, los dirigidos a lo tocado; ninguno si no hay qué. Viene de calesa-app, adaptado a src/features.
//
//   node scripts/e2e-dirigidos.mjs --rango <base>...<head> [--github]   → JSON por stdout, o las líneas de $GITHUB_OUTPUT
//
// Un spec es dirigido si: cambió él; importa una fixture de `e2e/fixtures/` que cambió (o que importa a una que cambió); o nombra lo
// tocado: la feature `src/features/<f>/` (su nombre o su alias al empezar el del spec, `features/<f>/` o la ruta `/<f>` en su texto),
// la ruta `src/app/(<grupo>)/<r>/` (`/<r>`) o la de la API `src/app/api/<r>/` (`/api/<r>`). Un archivo de `src/` que no lleva a ningún
// spec pide el completo: mejor sobrar que faltar. Se prueba en `e2e-dirigidos.test.ts`.
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { pathToFileURL } from 'node:url'

import { esDocumento, nivelDe } from './nivel.mjs'

// Lo que mueve a todos los specs a la vez: el runner y su servidor, el login del setup, el reporter, las dependencias, la base
// (migraciones, seed y config.toml), el stack que leen las fixtures y el CI.
export const MUEVE_TODO = [
  /^playwright\.config\.ts$/,
  /^e2e\/auth\.setup\.ts$/,
  /^e2e\/reporters\//,
  /^package\.json$/,
  /^pnpm-lock\.yaml$/,
  /^next\.config\.ts$/,
  /^tsconfig\.json$/,
  /^supabase\/(migrations|seed)\//,
  /^supabase\/config\.toml$/,
  /^scripts\/(test-e2e|e2e-server)\.mjs$/,
  /^scripts\/lib\/(stack-local|env-de-prueba)\.mjs$/,
  /^scripts\/proyecto\//,
  /^\.proyecto\//,
  /^\.github\//,
  /^public\//,
]

// Las features cuyos specs no empiezan con su nombre: el prefijo de sus specs y las rutas que les dan pantalla.
export const ALIAS = {
  cotizaciones: { prefijos: ['cotizacion'], rutas: [] },
  vehiculos: { prefijos: ['vehiculo'], rutas: [] },
  leads: { prefijos: ['riesgo-leads'], rutas: [] },
  share: { prefijos: ['compartir'], rutas: ['compartir'] },
  repuestos: { prefijos: [], rutas: ['cotizaciones-repuestos'] },
}

export const esSpec = (a) => /^e2e\/[^/]+\.spec\.ts$/.test(a)
const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const nombreDeFixture = (archivo) =>
  /^e2e\/fixtures\/(.+?)(?:\.[cm]?[jt]sx?)?$/.exec(archivo)?.[1] ?? null

// Lo que nombra a una fixture: `fixtures/<nombre>` desde un spec, `./<nombre>` desde otra fixture.
export const patronDeFixture = (archivo) => {
  const nombre = nombreDeFixture(archivo)
  return nombre ? new RegExp(`fixtures/${escapar(nombre)}\\b`) : null
}
const patronLocal = (archivo) => {
  const nombre = nombreDeFixture(archivo)
  return nombre
    ? new RegExp(`['"\`]\\./${escapar(nombre)}(?:\\.[cm]?[jt]sx?)?['"\`]`)
    : null
}

// Las fixtures que cambiaron y las que las importan, hasta cerrar.
export function fixturesAfectadas(archivos, leer, todas) {
  const afectadas = new Set(
    archivos.filter((a) => a.startsWith('e2e/fixtures/')),
  )
  for (let cambio = true; cambio;) {
    cambio = false
    for (const f of todas) {
      if (afectadas.has(f)) {
        continue
      }
      const texto = leer(f) ?? ''
      if ([...afectadas].some((a) => patronLocal(a)?.test(texto))) {
        afectadas.add(f)
        cambio = true
      }
    }
  }
  return [...afectadas]
}

// Donde termina el nombre de una ruta: no sigue una letra, un número, `_` ni `-` (`/cotizaciones` no es `/cotizaciones-repuestos`).
const FIN_DE_RUTA = '(?![\\w-])'

/** Lo que un archivo tocado busca en los specs, o null si no lleva a ninguno por sí mismo (docs, scripts, pruebas de Vitest…). */
export function claveDe(archivo) {
  if (archivo.startsWith('e2e/')) {
    return null
  }
  const feature = /^src\/features\/([^/]+)\//.exec(archivo)?.[1]
  if (feature) {
    const alias = ALIAS[feature] ?? { prefijos: [], rutas: [] }
    const rutas = [feature, ...alias.rutas].map(escapar).join('|')
    return {
      prefijos: [feature, ...alias.prefijos],
      patron: new RegExp(
        `features/${escapar(feature)}/|['"\`]/(${rutas})${FIN_DE_RUTA}`,
      ),
    }
  }
  const api = /^src\/app\/api\/([^/]+)\//.exec(archivo)?.[1]
  if (api) {
    return {
      prefijos: [],
      patron: new RegExp(`/api/${escapar(api)}${FIN_DE_RUTA}`),
    }
  }
  const ruta = /^src\/app\/\([^/]+\)\/([^/_()][^/]*)\//.exec(archivo)?.[1]
  if (ruta) {
    return {
      prefijos: [ruta],
      patron: new RegExp(`['"\`]/${escapar(ruta)}${FIN_DE_RUTA}`),
    }
  }
  return null
}

/** Los specs que nombran una clave de `claveDe`: su nombre empieza con un prefijo o su texto la nombra. */
export function specsQueNombran(clave, specs, leer) {
  return specs.filter(
    (spec) =>
      clave.prefijos.some((p) => basename(spec).startsWith(p)) ||
      clave.patron.test(leer(spec) ?? ''),
  )
}

/** Los specs que nombran lo tocado y los archivos de `src/` que no llevan a ninguno. Puro. */
export function dirigidosDe(archivos, specs, leer, fixtures = []) {
  const elegidos = new Set(
    archivos.filter((a) => esSpec(a) && specs.includes(a)),
  )
  for (const f of fixturesAfectadas(archivos, leer, fixtures)) {
    const patron = patronDeFixture(f)
    for (const spec of specs) {
      if (patron?.test(leer(spec) ?? '')) {
        elegidos.add(spec)
      }
    }
  }
  const huerfanos = []
  for (const archivo of archivos) {
    // Un spec ya está elegido; una prueba de Vitest la cubre `pnpm test`; un `.md` (el README de una feature) no es código.
    if (
      esDocumento(archivo) ||
      esSpec(archivo) ||
      /\.(test|spec)\.[cm]?[jt]sx?$/.test(archivo)
    ) {
      continue
    }
    const clave = claveDe(archivo)
    if (!clave) {
      if (archivo.startsWith('src/')) {
        huerfanos.push(archivo)
      }
      continue
    }
    const llega = specsQueNombran(clave, specs, leer)
    if (llega.length === 0 && archivo.startsWith('src/')) {
      huerfanos.push(archivo)
    }
    for (const spec of llega) {
      elegidos.add(spec)
    }
  }
  return { elegidos, huerfanos }
}

/**
 * La elección para un conjunto de archivos tocados. `specs`: los `e2e/<x>.spec.ts` que existen en la cabeza del PR; `leer(archivo)`:
 * el contenido en esa cabeza, o null si ya no existe; `fixtures`: los archivos de `e2e/fixtures/`. Puro: sin I/O.
 */
export function e2eDelCambio(archivos, specs, leer, fixtures = []) {
  const nivel = nivelDe(archivos)
  if (nivel.nivel === 2) {
    return {
      modo: 'completo',
      motivo: `Nivel 2: ${nivel.disparadores.map((d) => d.id).join(', ')}`,
      specs: [],
    }
  }
  const todo = archivos.filter(
    (a) => MUEVE_TODO.some((p) => p.test(a)) && !esDocumento(a),
  )
  if (todo.length > 0) {
    return {
      modo: 'completo',
      motivo: `mueve a todos: ${todo.join(', ')}`,
      specs: [],
    }
  }
  const { elegidos, huerfanos } = dirigidosDe(archivos, specs, leer, fixtures)
  if (huerfanos.length > 0) {
    return {
      modo: 'completo',
      motivo: `sin spec que los nombre: ${huerfanos.join(', ')}`,
      specs: [],
    }
  }
  const lista = [...elegidos].sort()
  if (lista.length === 0) {
    return { modo: 'ninguno', motivo: 'nada que toque la app', specs: [] }
  }
  return {
    modo: 'dirigidos',
    motivo: `${String(lista.length)} specs de lo tocado`,
    specs: lista,
  }
}

// Specs dirigidos por bloque: con más, se reparten en bloques paralelos (hasta 4). El completo, en 8.
export const SPECS_POR_BLOQUE = 20
export const BLOQUES_DIRIGIDOS_MAX = 4
export const BLOQUES_DEL_COMPLETO = 8

/** Las líneas de $GITHUB_OUTPUT: el modo, los specs y los bloques de la matriz. */
export function salidaDeGithub(eleccion) {
  const bloques =
    eleccion.modo === 'completo'
      ? BLOQUES_DEL_COMPLETO
      : Math.min(
          BLOQUES_DIRIGIDOS_MAX,
          Math.max(1, Math.ceil(eleccion.specs.length / SPECS_POR_BLOQUE)),
        )
  return [
    `e2e_modo=${eleccion.modo}`,
    `e2e_specs=${eleccion.specs.join(' ')}`,
    `e2e_bloques=[${Array.from({ length: bloques }, (_, i) => i + 1).join(',')}]`,
    `e2e_de=${String(bloques)}`,
  ].join('\n')
}

function principal(argv) {
  const i = argv.indexOf('--rango')
  const rango = argv[i + 1]
  if (i < 0 || !rango) {
    throw new Error(
      'uso: node scripts/e2e-dirigidos.mjs --rango <base>...<head> [--github]',
    )
  }
  const git = (...args) =>
    execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  const cabeza = rango.split(/\.{2,3}/).pop() || 'HEAD'
  let archivos
  try {
    archivos = git('diff', '--name-only', rango).split('\n').filter(Boolean)
  } catch (error) {
    // Nunca en verde sin correr: sin el diff contra la base no se sabe qué specs correr.
    console.error(
      `::error::no se pudo calcular el diff ${rango}: ${String(error)}`,
    )
    process.exit(1)
  }
  const specs = readdirSync('e2e')
    .filter((f) => f.endsWith('.spec.ts'))
    .map((f) => `e2e/${f}`)
  const fixtures = readdirSync('e2e/fixtures').map((f) => `e2e/fixtures/${f}`)
  const leer = (a) => {
    try {
      return cabeza === 'HEAD'
        ? readFileSync(a, 'utf8')
        : git('show', `${cabeza}:${a}`)
    } catch {
      return null
    }
  }
  const eleccion = e2eDelCambio(archivos, specs, leer, fixtures)
  console.error(`e2e: ${eleccion.modo} (${eleccion.motivo})`)
  process.stdout.write(
    `${argv.includes('--github') ? salidaDeGithub(eleccion) : JSON.stringify(eleccion)}\n`,
  )
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  principal(process.argv.slice(2))
}
