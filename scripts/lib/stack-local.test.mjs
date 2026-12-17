import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  baseDelBloque,
  baseDelRepo,
  baseHeredada,
  BLOQUE_POR_DEFECTO,
  CARRILES_DEL_ORQUESTADOR,
  DESFASES_DE_LOS_CARRILES,
  proyectoDelRepo,
  puertosExtraDeConfig,
  variablesDelCarril,
} from './stack-local.mjs'
import { carpetaTemporal } from './temporal.mjs'

test('dos proyectos con bloques distintos y todos sus carriles no comparten ningún puerto', () => {
  const usados = new Map()
  for (const [proyecto, bloque] of [
    ['tienda', 5],
    ['agenda', 6],
  ]) {
    const tabla = Object.fromEntries(
      [...Array(9)].map((_, i) => [`c${i + 1}`, 100 * (i + 1)]),
    )
    const conjuntos = [
      baseDelBloque(bloque),
      ...Object.keys(tabla).map((c) =>
        variablesDelCarril(proyecto, c, tabla, bloque),
      ),
    ]
    for (const v of conjuntos) {
      for (const [clave, puerto] of Object.entries(v)) {
        if (typeof puerto !== 'number') {
          continue
        }
        assert.ok(
          !usados.has(puerto),
          `${proyecto} ${clave} ${puerto} ya lo usa ${usados.get(puerto)}`,
        )
        assert.ok(puerto < 65536)
        usados.set(puerto, `${proyecto} ${clave}`)
      }
    }
  }
})

test('ningún bloque válido toca los puertos de importadora (546xx–548xx, 3000–3410)', () => {
  for (const b of [1, 2, 3, 5, 6, 7, 8, 9]) {
    for (let c = 0; c <= 9; c++) {
      const tabla = { x: 100 * c }
      const v =
        c === 0 ? baseDelBloque(b) : variablesDelCarril('p', 'x', tabla, b)
      for (const puerto of Object.values(v).filter(
        (x) => typeof x === 'number',
      )) {
        assert.ok(
          puerto < 54620 || puerto > 54830,
          `bloque ${b} carril ${c}: ${puerto}`,
        )
        assert.ok(
          puerto < 3000 || puerto > 3410,
          `bloque ${b} carril ${c}: ${puerto}`,
        )
      }
    }
  }
})

test('el bloque 4, uno fuera de rango y un carril desconocido fallan', () => {
  assert.throws(() => baseDelBloque(4), /choca/)
  assert.throws(() => baseDelBloque(10), /1 a 9/)
  assert.throws(
    () => variablesDelCarril('p', 'zz', { a: 100 }, 5),
    /carril desconocido/,
  )
  assert.equal(
    variablesDelCarril('tienda', 'a', { a: 100 }, 5).SUPABASE_PROJECT_ID,
    'tienda-a',
  )
})

test('los carriles del orquestador son a, b y c, con desfases 100, 200 y 300 que no se repiten', () => {
  assert.deepEqual(DESFASES_DE_LOS_CARRILES, { a: 100, b: 200, c: 300 })
  assert.deepEqual(CARRILES_DEL_ORQUESTADOR, ['a', 'b', 'c'])
  assert.equal(
    variablesDelCarril('turnos', 'b', DESFASES_DE_LOS_CARRILES, 5)
      .SUPABASE_API_PORT,
    55321 + 200,
  )
})

// ---------- los puertos salen del manifiesto del repo (.proyecto/proyecto.yaml) ----------

/** Un repo temporal con su copia del manifiesto: `puertos` es `{ bloque: N }` o `{ heredado: {…} }`; `remoto`, su origin. */
function repoConManifiesto({ slug, rol = 'app', puertos, remoto }) {
  const raiz = carpetaTemporal(`${slug}-`)
  execFileSync('git', ['init', '-q', '-b', 'main', raiz])
  if (remoto) {
    execFileSync('git', ['-C', raiz, 'remote', 'add', 'origin', remoto])
  }
  mkdirSync(join(raiz, '.proyecto'))
  writeFileSync(
    join(raiz, '.proyecto/proyecto.yaml'),
    `esquema: proyecto/v1
proyecto: ${slug}
nombre: ${slug}
semilla: null
repos:
  - rol: ${rol}
    nombre: ${slug}-${rol}
    github: Cuenta/${slug}-${rol}
    etapa: construccion
    semilla: null
    puertos: ${JSON.stringify(puertos)}
    provee: []
    consume: []
contratos: []
`,
  )
  return raiz
}

const puertosDe = (raiz, proyecto, tabla) => {
  const base = baseDelRepo(raiz)
  return [
    base,
    ...Object.keys(tabla).map((carril) =>
      variablesDelCarril(proyecto, carril, tabla, base),
    ),
  ]
}

test('dos proyectos con bloques distintos, leídos de sus manifiestos, no comparten ningún puerto (ni en sus carriles)', () => {
  const tabla = Object.fromEntries(
    [...Array(9)].map((_, i) => [`c${i + 1}`, 100 * (i + 1)]),
  )
  const usados = new Map()
  for (const [slug, bloque] of [
    ['tienda', 5],
    ['agenda', 6],
  ]) {
    const raiz = repoConManifiesto({ slug, puertos: { bloque } })
    assert.deepEqual(
      baseDelRepo(raiz),
      baseDelBloque(bloque),
      'sale del manifiesto, no del bloque por defecto',
    )
    for (const v of puertosDe(raiz, proyectoDelRepo(raiz), tabla)) {
      for (const [clave, puerto] of Object.entries(v)) {
        if (typeof puerto !== 'number') {
          continue
        }
        assert.ok(
          !usados.has(puerto),
          `${slug} ${clave} ${puerto} ya lo usa ${usados.get(puerto)}`,
        )
        usados.set(puerto, `${slug} ${clave}`)
      }
    }
  }
  assert.ok(usados.size > 100)
})

test('un repo con puertos heredados (546xx) los conserva y no choca con un bloque', () => {
  const raiz = repoConManifiesto({
    slug: 'calesa',
    puertos: { heredado: { api: 54621, base: 54622, app: 3000 } },
  })
  const base = baseDelRepo(raiz) // con manifiesto, no hay aviso ni bloque por defecto
  assert.deepEqual(base, baseHeredada({ api: 54621, base: 54622, app: 3000 }))
  assert.deepEqual(base, {
    SUPABASE_DB_SHADOW_PORT: 54620,
    SUPABASE_API_PORT: 54621,
    SUPABASE_DB_PORT: 54622,
    SUPABASE_STUDIO_PORT: 54623,
    SUPABASE_LOCAL_SMTP_PORT: 54624,
    SUPABASE_ANALYTICS_PORT: 54627,
    SUPABASE_EDGE_RUNTIME_INSPECTOR_PORT: 8083,
    PUERTO_APP: 3000,
    E2E_PORT: 3210,
  })
  // El carril a (+100) de calesa-app: lo que tiene hoy en .env.carril.
  const a = variablesDelCarril('calesa', 'a', { a: 100 }, base)
  assert.equal(a.SUPABASE_API_PORT, 54721)
  assert.equal(a.SUPABASE_DB_PORT, 54722)
  assert.equal(a.PUERTO_APP, 3100)
  assert.equal(a.E2E_PORT, 3310)
  assert.equal(a.SUPABASE_PROJECT_ID, 'calesa-a')
  // Con calesa-web en el bloque 5 (55xxx, 8xxx) y todos sus carriles: ni un puerto repetido.
  const web = repoConManifiesto({
    slug: 'calesa',
    rol: 'web',
    puertos: { bloque: 5 },
  })
  const tabla = { a: 100, b: 200, c: 300 }
  const usados = new Map()
  for (const [dueno, donde] of [
    ['app', raiz],
    ['web', web],
  ]) {
    for (const v of puertosDe(donde, 'calesa', tabla)) {
      for (const [clave, puerto] of Object.entries(v)) {
        if (typeof puerto !== 'number') {
          continue
        }
        // El inspector de edge de app se queda en 8083 (+carril): sólo choca si otro bloque cae ahí; el 5 usa 55329.
        assert.ok(
          !usados.has(puerto),
          `${dueno} ${clave} ${puerto} ya lo usa ${usados.get(puerto)}`,
        )
        usados.set(puerto, `${dueno} ${clave}`)
      }
    }
  }
})

test('sin manifiesto el bloque es el 5 y lo dice un aviso; el proyecto sale de config.toml, también con aviso', () => {
  const sin = carpetaTemporal('sin-manifiesto-')
  const avisos = []
  assert.equal(BLOQUE_POR_DEFECTO, 5)
  assert.deepEqual(
    baseDelRepo(sin, (a) => avisos.push(a)),
    baseDelBloque(5),
  )
  assert.equal(avisos.length, 1)
  assert.match(
    avisos[0],
    /no tiene \.proyecto\/proyecto\.yaml[\s\S]*bloque de puertos 5/,
  )
  // Sin manifiesto ni config.toml no hay nombre que dar: falla en vez de inventarlo.
  assert.throws(
    () => proyectoDelRepo(sin, () => {}),
    /no sé el nombre del proyecto/,
  )
  mkdirSync(join(sin, 'supabase'))
  writeFileSync(join(sin, 'supabase/config.toml'), 'project_id = "viejo"\n')
  const avisosDelNombre = []
  assert.equal(
    proyectoDelRepo(sin, (a) => avisosDelNombre.push(a)),
    'viejo',
  )
  assert.match(avisosDelNombre[0], /«viejo»/)
  // Un repo con manifiesto no avisa nada.
  const con = repoConManifiesto({ slug: 'tienda', puertos: { bloque: 6 } })
  const callado = []
  assert.deepEqual(
    baseDelRepo(con, (a) => callado.push(a)),
    baseDelBloque(6),
  )
  assert.equal(
    proyectoDelRepo(con, (a) => callado.push(a)),
    'tienda-app',
  )
  assert.deepEqual(callado, [])
})

test('un manifiesto inválido corta con el campo y el comando del validador', () => {
  const raiz = repoConManifiesto({ slug: 'roto', puertos: { bloque: 4 } })
  assert.throws(
    () => baseDelRepo(raiz),
    /puertos\.bloque: 1 a 9, nunca 4[\s\S]*validar_semilla\.py --manifiesto/,
  )
})

test('app y web de un mismo proyecto: sus carriles «a» no comparten pila ni puertos', () => {
  // Las dos copias del manifiesto son iguales (el proyecto entero); cada repo se elige por el nombre de su remoto.
  const manifiesto = `esquema: proyecto/v1
proyecto: turnero
nombre: Turnero
semilla: null
repos:
  - {rol: app, nombre: turnero-app, github: Cuenta/turnero-app, etapa: construccion, semilla: null, puertos: {bloque: 5}, provee: [], consume: []}
  - {rol: web, nombre: turnero-web, github: Cuenta/turnero-web, etapa: construccion, semilla: null, puertos: {bloque: 6}, provee: [], consume: []}
contratos: []
`
  const carriles = ['app', 'web'].map((rol) => {
    const raiz = carpetaTemporal(`turnero-${rol}-`)
    execFileSync('git', ['init', '-q', '-b', 'main', raiz])
    execFileSync('git', [
      '-C',
      raiz,
      'remote',
      'add',
      'origin',
      `https://github.com/Cuenta/turnero-${rol}.git`,
    ])
    mkdirSync(join(raiz, '.proyecto'))
    writeFileSync(join(raiz, '.proyecto/proyecto.yaml'), manifiesto)
    return variablesDelCarril(
      proyectoDelRepo(raiz),
      'a',
      DESFASES_DE_LOS_CARRILES,
      baseDelRepo(raiz),
    )
  })
  const [app, web] = carriles
  assert.equal(app.SUPABASE_PROJECT_ID, 'turnero-app-a')
  assert.equal(web.SUPABASE_PROJECT_ID, 'turnero-web-a')
  const puertos = (v) => Object.values(v).filter((x) => typeof x === 'number')
  const compartidos = puertos(app).filter((p) => puertos(web).includes(p))
  assert.deepEqual(compartidos, [])
})

// ---------- ip (cli-ip-crm): puertos heredados de su config.toml, con los extras que ese config fija ----------

const RAIZ_DEL_REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

/** Un repo temporal con el manifiesto y el config.toml de verdad de este repo, y su remoto. */
function repoComoIp() {
  const raiz = carpetaTemporal('ip-')
  execFileSync('git', ['init', '-q', '-b', 'main', raiz])
  execFileSync('git', [
    '-C',
    raiz,
    'remote',
    'add',
    'origin',
    'https://github.com/imandresalpiri/cli-ip-crm.git',
  ])
  for (const f of ['.proyecto/proyecto.yaml', 'supabase/config.toml']) {
    mkdirSync(dirname(join(raiz, f)), { recursive: true })
    copyFileSync(join(RAIZ_DEL_REPO, f), join(raiz, f))
  }
  return raiz
}

test('ip: la principal conserva los puertos de su config.toml, también el inspector 8093, smtp, pop3 y el pooler', () => {
  const raiz = repoComoIp()
  assert.equal(proyectoDelRepo(raiz), 'cli-ip-crm')
  assert.deepEqual(puertosExtraDeConfig(raiz), {
    SUPABASE_EDGE_RUNTIME_INSPECTOR_PORT: 8093,
    SUPABASE_LOCAL_SMTP_SMTP_PORT: 54345,
    SUPABASE_LOCAL_SMTP_POP3_PORT: 54346,
    SUPABASE_DB_POOLER_PORT: 54349,
  })
  const base = baseDelRepo(raiz)
  assert.equal(base.SUPABASE_API_PORT, 54341)
  assert.equal(base.SUPABASE_DB_PORT, 54342)
  assert.equal(base.SUPABASE_DB_SHADOW_PORT, 54340)
  assert.equal(base.SUPABASE_LOCAL_SMTP_PORT, 54344)
  assert.equal(base.SUPABASE_ANALYTICS_PORT, 54347)
  const a = variablesDelCarril(
    'cli-ip-crm',
    'a',
    DESFASES_DE_LOS_CARRILES,
    base,
  )
  assert.equal(a.SUPABASE_PROJECT_ID, 'cli-ip-crm-a')
  assert.equal(a.SUPABASE_API_PORT, 54441)
  assert.equal(a.SUPABASE_EDGE_RUNTIME_INSPECTOR_PORT, 8193)
  assert.equal(a.PUERTO_APP, 3120)
  assert.equal(a.E2E_PORT, 3330)
})

test('ip: sus carriles no comparten ningún puerto entre sí, con su principal (3000, 3210, 54340–54349, 8093) ni con calesa-app', () => {
  const usados = new Map()
  const anotar = (dueno, v) => {
    for (const [clave, puerto] of Object.entries(v)) {
      if (typeof puerto !== 'number') {
        continue
      }
      assert.ok(
        !usados.has(puerto),
        `${dueno} ${clave} ${puerto} ya lo usa ${usados.get(puerto)}`,
      )
      usados.set(puerto, `${dueno} ${clave}`)
    }
  }
  // La principal de ip tal como corre hoy: su config.toml, `pnpm dev` en 3000 y el e2e en 3210.
  for (let p = 54340; p <= 54349; p++) {
    usados.set(p, 'ip principal (config.toml)')
  }
  usados.set(8093, 'ip principal inspector')
  usados.set(3000, 'ip/calesa principal app')
  usados.set(3210, 'ip/calesa principal e2e')
  const ip = repoComoIp()
  const baseIp = baseDelRepo(ip)
  for (const c of CARRILES_DEL_ORQUESTADOR) {
    anotar(
      `ip ${c}`,
      variablesDelCarril('cli-ip-crm', c, DESFASES_DE_LOS_CARRILES, baseIp),
    )
  }
  // calesa-app: heredado {54621, 54622, 3000}, inspector 8083, y sus tres carriles.
  const calesa = baseHeredada({ api: 54621, base: 54622, app: 3000 })
  for (const c of CARRILES_DEL_ORQUESTADOR) {
    anotar(
      `calesa ${c}`,
      variablesDelCarril('calesa-app', c, DESFASES_DE_LOS_CARRILES, calesa),
    )
  }
})
