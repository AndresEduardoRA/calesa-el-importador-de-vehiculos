import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { cuerpo, escenario, TIEMPO } from './prueba/escenario'

// La entrada de la cola en los issues (README.md › «La cola en los issues»): de a un proceso con su candado, y la spec con la rama de
// una tarea integrada, con un gh falso (prueba/escenario.ts).

it(
  'cola en issues › la entrada se publica de a un proceso: con el candado tomado por otro, espera y no abre un issue de más',
  async () => {
    const t = escenario()
    mkdirSync(join(t.datos, 'entrada'))
    writeFileSync(
      join(t.datos, 'entrada/nueva.md'),
      '---\ntitulo: una nueva\nrama: feat/nueva\n---\n',
    )
    mkdirSync(join(t.datos, 'estado'), { recursive: true })
    const candado = join(t.datos, 'estado/.entrada.lock')
    // Otro proceso (la vuelta del bucle) publicando: tiene el candado.
    const otro = spawn('flock', [candado, 'sleep', '30'])
    while (spawnSync('flock', ['-n', candado, 'true']).status === 0) {
      await new Promise((r) => setTimeout(r, 50))
    }
    try {
      expect(t.orqCon({ ENTRADA_ESPERA_S: '1' }, 'entrada').estado).toBe(0)
      expect(t.gh().issues).toEqual({})
      expect(existsSync(join(t.datos, 'entrada/nueva.md'))).toBe(true)
      expect(t.log()).toContain('la entrada la está publicando otro proceso')
    } finally {
      otro.kill()
    }
    await new Promise((r) => otro.once('exit', r))
    t.orq('entrada')
    expect(Object.keys(t.gh().issues)).toEqual(['5'])
    expect(existsSync(join(t.datos, 'entrada/nueva.md'))).toBe(false)
  },
  TIEMPO,
)

it(
  'cola en issues › una spec de la entrada con la rama de una tarea integrada no se publica y queda con su motivo',
  () => {
    const t = escenario()
    t.issue(5, cuerpo('feat/cinco'))
    t.orq('espejo')
    t.ponerEst('T5', 'estado', 'integrado')
    mkdirSync(join(t.datos, 'entrada'))
    writeFileSync(
      join(t.datos, 'entrada/otra.md'),
      '---\ntitulo: otra vez\nrama: feat/cinco\n---\n',
    )
    expect(t.orq('entrada').estado).toBe(0)
    expect(Object.keys(t.gh().issues)).toEqual(['5'])
    expect(
      readFileSync(join(t.datos, 'entrada/otra.md.error'), 'utf8'),
    ).toContain('la rama «feat/cinco» ya es de T5, que está integrada')
    // Con otra rama, se publica.
    writeFileSync(
      join(t.datos, 'entrada/otra.md'),
      '---\ntitulo: otra vez\nrama: feat/cinco-2\n---\n',
    )
    t.orq('entrada')
    expect(t.cola()).toEqual(['T5-cinco.md', 'T6-cinco-2.md'])
  },
  TIEMPO,
)

it(
  'cola en issues › una spec de la entrada con un depende que no es T<n> ni <repo>:<rama> no se publica y el .error nombra todas las malas',
  () => {
    const t = escenario()
    mkdirSync(join(t.datos, 'entrada'))
    const f = join(t.datos, 'entrada/mala.md')
    writeFileSync(
      f,
      '---\ntitulo: mala\nrama: feat/mala\ndepende: T701 TBASE\n---\n',
    )
    expect(t.orq('entrada').estado).toBe(0)
    expect(t.gh().issues).toEqual({})
    expect(readFileSync(`${f}.error`, 'utf8').trim()).toBe(
      'depende: «TBASE» no es T<n> ni <repo>:<rama>',
    )
    expect(t.log()).toContain('depende: «TBASE» no es T<n> ni <repo>:<rama>')

    writeFileSync(
      f,
      '---\ntitulo: mala\nrama: feat/mala\ndepende: T701 TBASE T7x\n---\n',
    )
    t.orq('entrada')
    expect(readFileSync(`${f}.error`, 'utf8').trim()).toBe(
      'depende: «TBASE», «T7x» no son T<n> ni <repo>:<rama>',
    )
    expect(t.gh().issues).toEqual({})
  },
  TIEMPO,
)

it(
  'cola en issues › un depende vacío, T<n> de una tarea que no existe o <repo>:<rama> sí se publica',
  () => {
    const t = escenario()
    mkdirSync(join(t.datos, 'entrada'))
    const f = join(t.datos, 'entrada')
    writeFileSync(
      join(f, 'a.md'),
      '---\ntitulo: a\nrama: feat/a\ndepende:\n---\n',
    )
    writeFileSync(
      join(f, 'b.md'),
      '---\ntitulo: b\nrama: feat/b\ndepende: T999\n---\n',
    )
    writeFileSync(
      join(f, 'c.md'),
      '---\ntitulo: c\nrama: feat/c\ndepende: kit:feat/x T999\n---\n',
    )
    expect(t.orq('entrada').estado).toBe(0)
    expect(Object.keys(t.gh().issues)).toHaveLength(3)
    expect(existsSync(join(f, 'c.md'))).toBe(false)
  },
  TIEMPO,
)

it(
  'cola en issues › una tarea pendiente con un depende mal escrito queda trabada con el motivo y se avisa una sola vez',
  () => {
    const t = escenario()
    t.issue(5, cuerpo('feat/cinco', 'depende: T701 TBASE\n'))
    t.issue(6, cuerpo('feat/seis', 'depende: kit:feat/x\n'))
    t.orq('espejo')
    expect(t.est('T5', 'estado')).toBe('')
    expect(t.funciones('token_gh; trabar_depende_mal_escrito').estado).toBe(0)
    expect(t.est('T5', 'estado')).toBe('trabada')
    expect(t.est('T5', 'trabada.md')).toContain(
      'depende: «TBASE» no es T<n> ni <repo>:<rama>',
    )
    expect(t.est('T6', 'estado')).not.toBe('trabada')
    // Una segunda vuelta no vuelve a avisar: ya no está pendiente.
    t.funciones('token_gh; trabar_depende_mal_escrito')
    expect(t.log().match(/AVISO · T5 trabada/g)).toHaveLength(1)
    expect(t.log().match(/T5: depende: «TBASE»/g)).toHaveLength(1)
  },
  TIEMPO,
)

const TRABADA =
  '```yaml\ntitulo: con decisiones\nrama: feat/turnos\n```\n\n## Decisiones ya tomadas\n\n- Una.\n'

it(
  'cola en issues › una respuesta por la entrada a una trabada se aplica en el acto aunque el comentario sea del bot',
  () => {
    const t = escenario()
    t.issue(7, TRABADA)
    t.orq('espejo')
    t.ponerEst('T7', 'estado', 'trabada')
    t.cambiarGh((g) => {
      g.issues[7]!.labels.push('cola:trabada')
    })
    // Con la rama ya empezada (su worktree), la tarea se retoma.
    mkdirSync(join(t.datos, 'worktrees/T7'), { recursive: true })
    writeFileSync(join(t.datos, 'worktrees/T7/.git'), 'gitdir: x\n')
    mkdirSync(join(t.datos, 'entrada'))
    writeFileSync(
      join(t.datos, 'entrada/respuesta-T7.md'),
      'Usa tres turnos.\n',
    )
    expect(t.orq('entrada').estado).toBe(0)
    expect(existsSync(join(t.datos, 'entrada/respuesta-T7.md'))).toBe(false)
    expect(t.est('T7', 'estado')).toBe('por_retomar')
    expect(t.est('T7', 'respuesta.md')).toBe('Usa tres turnos.')
    expect(t.gh().issues[7]!.body).toMatch(
      /- Una\.\n- Respuesta de la persona \(\d{4}-\d\d-\d\d\): Usa tres turnos\./,
    )
    expect(t.spec('T7-turnos.md')).toContain('- Respuesta de la persona (')
    const c = t.gh().issues[7]!.comentarios.map((x) => x.body)
    expect(c[0]).toBe('Usa tres turnos.\n')
    expect(c.at(-1)).toContain('recibí tu respuesta')
    // La etiqueta la quita el espejo de la vuelta siguiente, y no vuelve a tomar la respuesta.
    t.orq('espejo')
    expect(t.gh().issues[7]!.labels).not.toContain('cola:trabada')
    expect(
      t.gh().issues[7]!.body.match(/Respuesta de la persona/g),
    ).toHaveLength(1)
  },
  TIEMPO,
)

it(
  'cola en issues › una respuesta por la entrada a una tarea que no está trabada sólo queda como comentario; una vacía no se publica',
  () => {
    const t = escenario()
    t.issue(7, TRABADA)
    t.orq('espejo')
    mkdirSync(join(t.datos, 'entrada'))
    writeFileSync(
      join(t.datos, 'entrada/respuesta-T7.md'),
      'Usa tres turnos.\n',
    )
    writeFileSync(join(t.datos, 'entrada/respuesta-T8.md'), '  \n')
    expect(t.orq('entrada').estado).toBe(0)
    expect(t.gh().issues[7]!.comentarios.map((x) => x.body)).toEqual([
      'Usa tres turnos.\n',
    ])
    expect(t.gh().issues[7]!.body).not.toContain('Respuesta de la persona')
    expect(t.est('T7', 'estado')).not.toBe('por_retomar')
    expect(t.est('T7', 'respuesta.md')).toBe('')
    expect(existsSync(join(t.datos, 'entrada/respuesta-T8.md'))).toBe(false)
    expect(t.log()).toContain('respuesta-T8.md está vacía')
  },
  TIEMPO,
)
