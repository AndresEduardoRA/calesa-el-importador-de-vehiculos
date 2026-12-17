import { writeFileSync } from 'node:fs'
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
  orq,
  repo,
  type Repo,
  sesiones,
  tarea,
  TIEMPO,
} from './prueba/maquina'

// Un corte de internet (orquestador.sh › es_corte_de_red, marcar_sin_red, probar_red): una sesión que termina porque no llega a la API
// no suma retomas ni arreglos, la tarea vuelve a su estado y no se lanza nada hasta que la prueba de red pasa. Con el guion real y el
// `claude` falso (prueba/claude-falso.sh); la prueba de red es PRUEBA_DE_RED: `test -e <archivo>`.
let m: Maquina | undefined
afterEach(() => {
  if (m) {
    matarTodo(m)
  }
  m = undefined
})

const lineas = (r: Repo, texto: string) =>
  logDe(r)
    .split('\n')
    .filter((l) => l.includes(texto)).length
const marca = (r: Repo) => join(r.datos, 'estado/.sin-red')
const quieto = (ms = 3000) => new Promise((res) => setTimeout(res, ms))

/** Un proyecto con la prueba de red en `red` y el claude falso que sólo responde si existe `api`. */
function escenario(local = '') {
  const mm = maquina()
  const red = join(mm.raiz, 'hay-red')
  const api = join(mm.raiz, 'hay-api')
  const r = repo(mm, 'uno', `PRUEBA_DE_RED="test -e ${red}"\n${local}`)
  return {
    mm,
    r,
    red,
    api,
    extra: { CLAUDE_FALSO_MODO: 'sin-red', CLAUDE_FALSO_API: api },
  }
}

it(
  'una sesión que no llega a la API no gasta retomas: la tarea vuelve, no se lanza nada sin red y, al volver, sale sola',
  async () => {
    const { mm, r, red, api, extra } = escenario('MAX_RETOMAS=1\n')
    m = mm
    tarea(r, 'T1')
    lanzarGuion(r, extra, 'bucle')
    expect(await esperar(() => leer(marca(r)).trim() !== '')).toBe(true)
    // Varias vueltas del bucle (INTERVALO=1) sin lanzar otra sesión: ni retoma ni trabada.
    await quieto()
    expect(sesiones(mm)).toHaveLength(1)
    expect(estado(r, 'T1')).toBe('pendiente')
    expect(estado(r, 'T1', 'retomas')).toBe('')
    expect(lineas(r, 'sin red desde')).toBe(1)
    expect(logDe(r)).not.toContain('volvió la red')

    // Resuelve el DNS pero la API no responde: se lanza, vuelve a fallar y sigue sin gastar nada (MAX_RETOMAS=1).
    writeFileSync(red, '')
    expect(await esperar(() => sesiones(mm).length === 2)).toBe(true)
    expect(await esperar(() => lineas(r, 'sin red desde') === 2)).toBe(true)
    await quieto(1500)
    expect(estado(r, 'T1', 'retomas')).toBe('')
    expect(estado(r, 'T1')).not.toBe('trabada')

    // La API vuelve: la sesión corre de verdad y termina como cualquiera.
    writeFileSync(api, '')
    expect(await esperar(() => estado(r, 'T1') === 'trabada')).toBe(true)
    expect(estado(r, 'T1', 'retomas')).toBe('')
    expect(estado(r, 'T1', 'arreglos')).toBe('')
    expect(lineas(r, 'volvió la red')).toBeGreaterThanOrEqual(1)
  },
  TIEMPO,
)

it(
  'varias tareas cortadas por el mismo corte vuelven todas, el log lo dice una vez y el aviso sólo si duró más de SIN_RED_AVISAR_MIN',
  async () => {
    const { mm, r, red, api, extra } = escenario('SIN_RED_AVISAR_MIN=0\n')
    m = mm
    tarea(r, 'T1')
    tarea(r, 'T2')
    writeFileSync(api, '')
    // Las dos sesiones salen al mismo tiempo y las dos se cortan.
    const cortes = { ...extra, CLAUDE_FALSO_API: join(mm.raiz, 'no-hay') }
    lanzarGuion(r, cortes, 'bucle')
    expect(
      await esperar(
        () => sesiones(mm).length >= 2 && leer(marca(r)).trim() !== '',
      ),
    ).toBe(true)
    await quieto()
    expect(sesiones(mm)).toHaveLength(2)
    for (const id of ['T1', 'T2']) {
      expect(estado(r, id)).toBe('pendiente')
      expect(estado(r, id, 'retomas')).toBe('')
    }
    expect(lineas(r, 'sin red desde')).toBe(1)
    expect(lineas(r, 'AVISO · Volvió la red')).toBe(0)

    writeFileSync(red, '')
    expect(await esperar(() => lineas(r, 'volvió la red a las') >= 1)).toBe(
      true,
    )
    expect(await esperar(() => lineas(r, 'AVISO · Volvió la red') >= 1)).toBe(
      true,
    )
  },
  TIEMPO,
)

it(
  'un corte corto no avisa al volver (el umbral por defecto son 10 min)',
  async () => {
    const { mm, r, red, extra } = escenario()
    m = mm
    tarea(r, 'T1')
    lanzarGuion(r, extra, 'bucle')
    expect(await esperar(() => leer(marca(r)).trim() !== '')).toBe(true)
    writeFileSync(red, '')
    expect(await esperar(() => lineas(r, 'volvió la red a las') >= 1)).toBe(
      true,
    )
    expect(lineas(r, 'AVISO · Volvió la red')).toBe(0)
  },
  TIEMPO,
)

it(
  'un error de la API que no es de red (500) se trata como hoy: gasta una retoma y no pone la marca de sin red',
  () => {
    m = maquina()
    const r = repo(m, 'uno')
    tarea(r, 'T1')
    const p = orq(r, { CLAUDE_FALSO_MODO: 'error-5xx' }, 'correr', 'T1')
    expect(p.salida).toContain('para retomar (1/')
    expect(estado(r, 'T1')).toBe('por_retomar')
    expect(estado(r, 'T1', 'retomas')).toBe('1')
    expect(leer(marca(r))).toBe('')
    expect(logDe(r)).not.toContain('sin red desde')
  },
  TIEMPO,
)

it(
  'un result bueno que nombra EAI_AGAIN no es un corte: sólo cuenta una sesión que terminó mal',
  () => {
    m = maquina()
    const r = repo(m, 'uno')
    tarea(r, 'T1')
    const salida = join(m.raiz, 'salida.txt')
    writeFileSync(
      salida,
      'Arreglé el manejo de EAI_AGAIN y ENOTFOUND, pero no publiqué el PR.',
    )
    orq(
      r,
      { CLAUDE_FALSO_MODO: 'salida', CLAUDE_FALSO_SALIDA: salida },
      'correr',
      'T1',
    )
    expect(estado(r, 'T1', 'retomas')).toBe('1')
    expect(leer(marca(r))).toBe('')
  },
  TIEMPO,
)

it(
  'los otros errores de conexión (ENOTFOUND, ECONNREFUSED, ECONNRESET, ETIMEDOUT) también son un corte; `reanudar` quita la marca',
  () => {
    m = maquina()
    const r = repo(m, 'uno')
    tarea(r, 'T1')
    for (const e of ['ENOTFOUND', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT']) {
      orq(
        r,
        {
          CLAUDE_FALSO_MODO: 'sin-red',
          CLAUDE_FALSO_TEXTO: `API Error: Unable to connect (${e})`,
        },
        'correr',
        'T1',
      )
      expect(estado(r, 'T1', 'retomas'), e).toBe('')
      expect(leer(marca(r)).trim(), e).not.toBe('')
      orq(r, {}, 'reanudar')
      expect(leer(marca(r)), e).toBe('')
    }
  },
  TIEMPO,
)
