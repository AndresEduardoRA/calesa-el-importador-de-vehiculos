import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { conDosEnRojo, type T, terminar, urgentes } from './prueba/ajeno'
import { cuerpo, TIEMPO } from './prueba/escenario'

const SPEC = 'e2e/menu-de-la-fila.spec.ts'

// Un test del Nivel 1 (`.test.ts`) que cae también en main (ajeno-de-main.sh): con origin/main (el archivo tiene que existir ahí) y el CI de la punta de main.
const TEST = 'scripts/orquestador/ajeno-de-main.test.ts'
const AJENO_TEST = `RESULTADO: AJENO — ${TEST}:29 — pnpm exec vitest run ${TEST} cae igual sobre origin/main`

/** El CI del push a la punta de origin/main en ese estado; devuelve el sha. */
function ciDeMain(t: T, status: string, conclusion: string): string {
  const sha = execFileSync('git', ['-C', t.repo, 'rev-parse', 'origin/main'], {
    encoding: 'utf8',
  }).trim()
  t.cambiarGh((g) => {
    g.ci = {
      main: sha,
      corridas: [
        {
          databaseId: 77,
          headSha: sha,
          status,
          conclusion,
          event: 'push',
          createdAt: '2026-12-01T00:00:00Z',
        },
      ],
    }
  })
  return sha
}

const writeEncolado = (t: T, sha: string) =>
  writeFileSync(join(t.datos, 'estado/.main-rojo-encolado'), `${sha}\n`)

const encolado = (t: T) => {
  const f = join(t.datos, 'estado/.main-rojo-encolado')
  return existsSync(f) ? readFileSync(f, 'utf8').trim() : ''
}

it(
  'ajeno › un .test.ts ajeno con main en rojo y sin urgente viva crea la de main en rojo con el archivo y espera; la segunda tarea espera a la misma',
  () => {
    const t = conDosEnRojo(true)
    const sha = ciDeMain(t, 'completed', 'failure')
    expect(terminar(t, 'T7', AJENO_TEST).estado).toBe(0)
    const [u] = urgentes(t)
    expect(urgentes(t)).toHaveLength(1)
    expect(u?.title).toBe(`dejar verde main (${sha.slice(0, 7)})`)
    expect(u?.body).toContain(`rama: fix/main-rojo-${sha.slice(0, 7)}`)
    expect(u?.body).toContain('cierre: verificar')
    expect(u?.body).toContain(`\`${TEST}:29\``)
    expect(u?.body).toContain('cae igual sobre origin/main')
    expect(u?.body).toContain(
      'https://github.com/Cuenta/tienda-app/actions/runs/77',
    )
    expect(u?.body).not.toContain('{{')
    const m = `T${String(u?.number)}`
    expect(t.est('T7', 'estado')).toBe('esperando_ci')
    expect(t.est('T7', 'espera_a')).toBe(m)
    expect(t.est('T7', 'ajeno_spec')).toBe(`${TEST}:29`)
    expect(t.est('T7', 'arreglos')).toBe('0')
    // main-en-tanda no abre otra para ese sha.
    expect(encolado(t)).toBe(sha)
    expect(t.log()).toContain(
      `T7: espera a ${m} (test roto en main: ${TEST}:29; creé ${m})`,
    )

    // Otra tarea con el mismo archivo (sin línea) espera a la misma urgente: la de la rama de main en rojo ya encolada.
    expect(terminar(t, 'T8', AJENO_TEST.replace(':29', '')).estado).toBe(0)
    expect(urgentes(t)).toHaveLength(1)
    expect(t.est('T8', 'espera_a')).toBe(m)

    t.orq('espejo')
    expect(t.orq('plan').salida).toContain(
      `T7  esperando_ci · espera a ${m} (test roto en main: ${TEST}:29; ${m} está pendiente)`,
    )
  },
  TIEMPO,
)

it(
  'ajeno › un .test.ts ajeno con una urgente viva (la de main en rojo, o una que nombra el archivo) espera a esa sin crear otra',
  () => {
    // La de main en rojo de main-en-tanda.sh: sus caídos son jobs, no archivos; la reconoce el sha encolado.
    const a = conDosEnRojo(true)
    const sha = ciDeMain(a, 'completed', 'failure')
    a.issue(
      9,
      `\`\`\`yaml\ntitulo: dejar verde main (${sha.slice(0, 7)})\nrama: fix/main-rojo-${sha.slice(0, 7)}\ncierre: verificar\nurgente: si\n\`\`\`\n\n## Objetivo\n\n- job «Nivel 1 · tests, parte 2 de 3»\n`,
      ['cola', 'cola:urgente'],
    )
    a.orq('espejo')
    writeEncolado(a, sha)
    expect(terminar(a, 'T7', AJENO_TEST).estado).toBe(0)
    expect(a.est('T7', 'espera_a')).toBe('T9')
    expect(urgentes(a)).toHaveLength(1)

    // Una urgente que nombra el archivo.
    const b = conDosEnRojo(true)
    ciDeMain(b, 'completed', 'failure')
    b.issue(
      9,
      `\`\`\`yaml\ntitulo: otra cosa\nrama: fix/otra\ncierre: verificar\n\`\`\`\n\n## Objetivo\n\n- ${TEST}\n`,
      ['cola', 'cola:urgente'],
    )
    b.orq('espejo')
    expect(terminar(b, 'T7', AJENO_TEST).estado).toBe(0)
    expect(b.est('T7', 'espera_a')).toBe('T9')
    expect(urgentes(b)).toHaveLength(1)
  },
  TIEMPO,
)

it(
  'ajeno › un .test.ts que ya pasa en main (CI de su punta en verde) pone la rama al día sin sesión y sin crear nada',
  () => {
    const t = conDosEnRojo(true)
    ciDeMain(t, 'completed', 'success')
    const r = t.funciones(
      `ajeno_al_dia() { echo "al-dia $1 $2" >>"$EST/llamadas-al-dia"; return 0; }
       ID=T7; PREVIO=por_arreglar; RAMA=x; WT=/no-existe; RESULTADO_TEXTO=$(printf 'listo\n%s\n' ${JSON.stringify(AJENO_TEST)}); token_gh; despues_de_la_sesion`,
    )
    expect(r.estado).toBe(0)
    expect(urgentes(t)).toHaveLength(0)
    expect(t.est('T7', 'estado')).toBe('esperando_ci')
    expect(t.est('T7', 'ajeno_spec')).toBe('')
    expect(t.est('T7', 'espera_a')).toBe('')
    expect(t.est('T7', 'arreglos')).toBe('0')
    expect(t.log()).toContain(`T7: ${TEST} ya pasa en main`)
    expect(
      readFileSync(join(t.datos, 'estado/llamadas-al-dia'), 'utf8'),
    ).toContain('al-dia T7 70')
  },
  TIEMPO,
)

it(
  'ajeno › un .test.ts que ya pasa en main pero no se puede poner al día sin sesión va al arreglo de siempre; con la rama ya al día, también (cae por ella)',
  () => {
    const t = conDosEnRojo(true)
    ciDeMain(t, 'completed', 'success')
    // Sin worktree limpio (WT no existe): no hay merge sin sesión.
    expect(terminar(t, 'T7', AJENO_TEST).estado).toBe(0)
    expect(t.est('T7', 'estado')).toBe('por_arreglar')
    expect(t.est('T7', 'motivo.md')).toContain('que ya pasa en main')
    expect(urgentes(t)).toHaveLength(0)

    // La rama ya tenía todo main (ajeno_al_dia dice 2): no es ajeno.
    const r = t.funciones(
      `ajeno_al_dia() { return 2; }
       ID=T8; PREVIO=por_arreglar; RAMA=x; WT=/no-existe; RESULTADO_TEXTO=$(printf 'listo\n%s\n' ${JSON.stringify(AJENO_TEST)}); token_gh; despues_de_la_sesion`,
    )
    expect(r.estado).toBe(0)
    expect(t.est('T8', 'estado')).toBe('por_arreglar')
    expect(t.est('T8', 'motivo.md')).toContain('no es ajeno, cae por esta rama')
    expect(urgentes(t)).toHaveLength(0)
  },
  TIEMPO,
)

it(
  'ajeno › con el CI de la punta de main todavía corriendo no crea nada; al terminar en rojo, la vuelta siguiente la crea',
  () => {
    const t = conDosEnRojo(true)
    ciDeMain(t, 'in_progress', '')
    expect(terminar(t, 'T7', AJENO_TEST).estado).toBe(0)
    expect(t.est('T7', 'estado')).toBe('esperando_ci')
    expect(t.est('T7', 'ajeno_spec')).toBe(`${TEST}:29`)
    expect(t.est('T7', 'espera_a')).toBe('')
    expect(urgentes(t)).toHaveLength(0)
    t.orq('vigilar')
    expect(urgentes(t)).toHaveLength(0)
    expect(t.est('T7', 'estado')).toBe('esperando_ci')

    ciDeMain(t, 'completed', 'failure')
    t.orq('vigilar')
    expect(urgentes(t)).toHaveLength(1)
    expect(t.est('T7', 'espera_a')).toBe(`T${String(urgentes(t)[0]?.number)}`)
  },
  TIEMPO,
)

it(
  'ajeno › un AJENO con un archivo que no existe en main, que no es de scripts/ ni src/, o un spec sin línea, se trata como trabada',
  () => {
    const t = conDosEnRojo(true)
    ciDeMain(t, 'completed', 'failure')
    terminar(
      t,
      'T7',
      'RESULTADO: AJENO — scripts/guardas/no-existe.test.ts — cae igual en main',
    )
    expect(t.est('T7', 'estado')).toBe('trabada')
    expect(t.est('T7', 'trabada.md')).toContain('no existe en origin/main')
    terminar(
      t,
      'T8',
      'RESULTADO: AJENO — docs/ajeno.test.ts — cae igual en main',
    )
    expect(t.est('T8', 'estado')).toBe('trabada')
    t.ponerEst('T8', 'estado', 'corriendo')
    terminar(t, 'T8', `RESULTADO: AJENO — ${SPEC} — cae igual en main`)
    expect(t.est('T8', 'estado')).toBe('trabada')
    expect(t.est('T8', 'trabada.md')).toContain('un spec de e2e lleva su línea')
    expect(urgentes(t)).toHaveLength(0)
  },
  TIEMPO,
)

it(
  'ajeno › una trabada que dice que cae igual en main y nombra un PR se reintenta sola al integrarse ese PR (una vez; otro PR no cuenta)',
  () => {
    const t = conDosEnRojo(true)
    t.issue(9, cuerpo('fix/nueve'), ['cola', 'cola:urgente'])
    t.orq('espejo')
    t.ponerEst('T7', 'estado', 'trabada')
    t.ponerEst(
      'T7',
      'trabada.md',
      `El CI del PR 70 cae igual sobre origin/main (${TEST}:29); lo arregla el PR #730 (T729).`,
    )
    t.ponerEst('T8', 'estado', 'trabada')
    t.ponerEst('T8', 'trabada.md', 'Cae igual en main; lo arregla el PR #7300.')
    t.cambiarGh((g) => {
      g.prs['Cuenta/tienda-app']?.push({
        number: 730,
        rama: 'fix/nueve',
        estado: 'MERGED',
      })
    })
    t.ponerEst('T9', 'estado', 'esperando_ci')
    t.ponerEst('T9', 'pr', '730')
    t.orq('vigilar')
    expect(t.est('T9', 'estado')).toBe('integrado')
    expect(t.est('T7', 'estado')).toBe('por_arreglar')
    expect(t.est('T7', 'motivo.md')).toContain('#730')
    expect(t.est('T7', 'reintento_por_main')).toBe('730')
    expect(t.est('T8', 'estado')).toBe('trabada')
    expect(t.log()).toContain('T7: trabada por un rojo que cae igual en main')

    // Una sola vez por tarea: si vuelve a trabarse, no se reintenta otra vez por lo mismo.
    t.ponerEst('T7', 'estado', 'trabada')
    t.ponerEst('T7', 'trabada.md', 'Cae igual en main; lo arregla el PR #730.')
    expect(t.funciones('ajeno_reintentar_trabadas T9 730').estado).toBe(0)
    expect(t.est('T7', 'estado')).toBe('trabada')
  },
  TIEMPO,
)
