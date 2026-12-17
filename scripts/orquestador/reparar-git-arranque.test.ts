import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import {
  esperar,
  estado,
  lanzarGuion,
  leer,
  logDe,
  type Maquina,
  maquina,
  matarTodo,
  type Repo,
  repo,
  tarea,
  TIEMPO,
} from './prueba/maquina'

// El arranque del bucle repara git antes de retomar nada (`reparar_git_al_arrancar` de orquestador.sh, reparar-git.sh): sólo si alguna
// tarea quedó «su proceso ya no está» o `git fsck` da error; sin nada roto no dice ni avisa nada. Repos de prueba con origen bare.
let m: Maquina | undefined
afterEach(() => {
  if (m) {
    matarTodo(m)
  }
  m = undefined
})

const FALSO = 'deadbeef'.repeat(5)

/** La tarea quedó «corriendo» con un proceso que ya no existe (lo que deja un reinicio), y el bucle en pausa para que no lance nada. */
function corte(r: Repo, id: string) {
  tarea(r, id)
  const e = join(r.datos, 'estado')
  mkdirSync(join(e, id), { recursive: true })
  writeFileSync(join(e, id, 'estado'), 'corriendo\n')
  writeFileSync(join(e, id, 'pid'), '999999999\n')
  pausar(r)
}

function pausar(r: Repo) {
  mkdirSync(join(r.datos, 'estado'), { recursive: true })
  writeFileSync(join(r.datos, 'estado/.pausa-manual'), '')
}

/** El bucle arrancó (la reparación va antes de esa línea) y, con una tarea cortada, ya dio su primera vuelta. */
async function arriba(r: Repo, tambien = '') {
  const listo = await esperar(
    () => logDe(r).includes('orquestador arriba') && logDe(r).includes(tambien),
    60_000,
  )
  expect(listo, logDe(r)).toBe(true)
}

it(
  'tras un reinicio, repara el objeto vacío y avisa qué hizo; la tarea queda para retomar',
  async () => {
    m = maquina()
    const r = repo(m, 'uno')
    corte(r, 'T1')
    mkdirSync(join(r.ruta, '.git/objects/ab'), { recursive: true })
    writeFileSync(
      join(r.ruta, '.git/objects/ab/cdef0123456789abcdef0123456789abcdef01'),
      '',
    )
    lanzarGuion(r, {})
    await arriba(r, 'su proceso ya no está')
    const log = logDe(r)
    expect(log).toContain(
      'reparar git: reparado: borré 1 objeto(s) suelto(s) vacío(s)',
    )
    expect(log).toContain('AVISO · Git reparado tras un corte')
    expect(log.indexOf('Git reparado tras un corte')).toBeLessThan(
      log.indexOf('su proceso ya no está'),
    )
    // El log «su proceso ya no está» sale antes de fijar el estado (`revisar_procesos`): se espera el estado, no se lee de golpe.
    await esperar(() => estado(r, 'T1') === 'por_retomar', 10_000)
    expect(estado(r, 'T1')).toBe('por_retomar')
  },
  TIEMPO,
)

it(
  'una rama sin recuperar traba su tarea con el motivo; las demás siguen',
  async () => {
    m = maquina()
    const r = repo(m, 'uno')
    corte(r, 'T1')
    mkdirSync(join(r.ruta, '.git/refs/heads/feat'), { recursive: true })
    writeFileSync(join(r.ruta, '.git/refs/heads/feat/uno-t1'), `${FALSO}\n`)
    lanzarGuion(r, {})
    await arriba(r)
    expect(logDe(r)).toContain('reparar git: trabada: feat/uno-t1:')
    expect(estado(r, 'T1')).toBe('trabada')
    expect(leer(join(r.datos, 'estado/T1/trabada.md'))).toContain(
      'su rama feat/uno-t1',
    )
  },
  TIEMPO,
)

it(
  'repo sano y sin tareas cortadas: no dice ni avisa nada',
  async () => {
    m = maquina()
    const r = repo(m, 'uno')
    pausar(r)
    lanzarGuion(r, {})
    await arriba(r)
    expect(logDe(r)).not.toMatch(/reparar git|Git reparado|Reparar git/)
  },
  TIEMPO,
)

it(
  'git fsck con error revisa aunque ninguna tarea se haya cortado; una rama sin tarea sólo queda dicha',
  async () => {
    m = maquina()
    const r = repo(m, 'uno')
    pausar(r)
    writeFileSync(join(r.ruta, '.git/refs/heads/feat-suelta'), `${FALSO}\n`)
    lanzarGuion(r, {})
    await arriba(r)
    expect(logDe(r)).toContain('reparar git: trabada: feat-suelta:')
    expect(logDe(r)).toContain(
      'AVISO · Git reparado tras un corte · feat-suelta sin recuperar',
    )
  },
  TIEMPO,
)

it(
  'si la reparación pasa del tope, avisa y sigue',
  async () => {
    m = maquina()
    // config.local.env pisa a config.env (una variable de entorno no).
    const r = repo(m, 'uno', 'REPARAR_GIT_TOPE=1\n')
    corte(r, 'T1')
    writeFileSync(
      join(r.ruta, 'scripts/orquestador/reparar-git.sh'),
      'echo "reparado: algo"\nsleep 3571\n',
    )
    lanzarGuion(r, {})
    await arriba(r)
    const log = logDe(r)
    expect(log).toContain('AVISO · Reparar git · reparar-git.sh pasó de 1 s')
    expect(log).toContain('Alcanzó a hacer: algo')
    // Lo que el guion dejó vivo (un git colgado) se corta con él.
    const vivo = spawnSync('pgrep', ['-f', 'sleep 3571']).status === 0
    if (vivo) {
      spawnSync('pkill', ['-KILL', '-f', 'sleep 3571'])
    }
    expect(vivo).toBe(false)
  },
  TIEMPO,
)
