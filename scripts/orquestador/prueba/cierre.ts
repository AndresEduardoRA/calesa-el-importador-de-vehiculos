import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { cuerpo, escenario } from './escenario'

// Lo que comparten las pruebas del cierre de la tanda (cierre-tanda.test.ts, cierre-tanda-limpieza.test.ts): un repo en mantenimiento con
// el cierre encendido y las tareas de la tanda ya integradas.

export const MAIN = 'a'.repeat(40)
export const OTRO = 'b'.repeat(40)
export const FECHA = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/La_Paz',
}).format(new Date())

export type T = ReturnType<typeof escenario>

/** Un repo en mantenimiento con el cierre encendido, contado desde el epoch 1, y main en MAIN. */
export function enMantenimiento(local = '') {
  const t = escenario(`CIERRE_TANDA="si"\n${local}`)
  const manifiesto = join(t.repo, '.proyecto/proyecto.yaml')
  writeFileSync(
    manifiesto,
    readFileSync(manifiesto, 'utf8').replace(
      'tienda-app, github: Cuenta/tienda-app, etapa: construccion',
      'tienda-app, github: Cuenta/tienda-app, etapa: mantenimiento',
    ),
  )
  t.ponerEst('.', '.cierre-desde', '1')
  t.cambiarGh((g) => {
    g.ci = { main: MAIN, corridas: [] }
    g.siguiente = 100 // lo que crea el orquestador, desde el #100 (nuevos)
  })
  return t
}

/** Las tareas (número → rama y campos extra), en la cola e integradas el 2026-01-01 con su PR 30+n y su issue cerrado; `otras`
 * (número → rama y estado), en la cola con ese estado. Termina con una vuelta del espejo. */
export function integradas(
  t: T,
  tareas: Record<number, [string, string?]>,
  otras: Record<number, [string, string]> = {},
) {
  for (const [n, [rama, extra]] of Object.entries(tareas)) {
    t.issue(Number(n), cuerpo(rama, extra))
  }
  for (const [n, [rama]] of Object.entries(otras)) {
    t.issue(Number(n), cuerpo(rama))
  }
  t.orq('espejo')
  for (const [n, [, estado]] of Object.entries(otras)) {
    t.ponerEst(`T${n}`, 'estado', estado)
  }
  for (const n of Object.keys(tareas)) {
    t.ponerEst(`T${n}`, 'estado', 'integrado')
    t.ponerEst(`T${n}`, 'integrado_en', '2026-01-01 10:00:00')
    t.ponerEst(`T${n}`, 'pr', String(30 + Number(n)))
    t.ponerEst(`T${n}`, 'issue_cerrado', '2026-01-01T14:00:00Z')
  }
  t.cambiarGh((g) => {
    for (const n of Object.keys(tareas)) {
      g.issues[n]!.state = 'closed'
    }
  })
  t.orq('espejo')
}

export const TRES: Record<number, [string, string?]> = {
  11: ['feat/once'],
  12: ['feat/doce'],
  13: ['feat/trece'],
}
export const corridas = (t: T) => t.gh().ci?.corridas ?? []
export const terminar = (t: T, conclusion: string) =>
  t.cambiarGh((g) => {
    for (const c of g.ci!.corridas) {
      Object.assign(c, { status: 'completed', conclusion })
    }
  })
export const nuevos = (t: T) =>
  Object.values(t.gh().issues).filter((i) => i.number >= 100)
