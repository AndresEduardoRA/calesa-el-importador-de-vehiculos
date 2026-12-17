import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { correr, leer, nuevaRaiz, prJson } from './sin-sesion-banco'

// spec-arreglado.sh: un PR que cae en un spec que no toca se pone al día sin sesión cuando se integra el PR que arregla ese spec.
const git = (cwd: string, ...args: string[]) =>
  execFileSync(
    'git',
    ['-c', 'user.name=t', '-c', 'user.email=t@ejemplo.test', ...args],
    {
      cwd,
      encoding: 'utf8',
    },
  )

const SPEC = 'e2e/ficha.spec.ts'
const BLOQUE = 'e2e · bloque 3 de 8'

// Un origin con main; la tarea T1 (PR 5, rama feat/x) con su worktree y su estado `por_arreglar` tras caer en e2e/ficha.spec.ts:80, que
// no toca; y main que avanzó después con el arreglo de ese spec (el PR 9 de T2).
function escenario(raiz: string) {
  const origin = join(raiz, 'origin.git')
  const otro = join(raiz, 'otro')
  const wt = join(raiz, 'wts', 'T1')
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin])
  execFileSync('git', ['clone', '-q', origin, otro])
  mkdirSync(join(otro, 'e2e'))
  mkdirSync(join(otro, 'src'))
  writeFileSync(join(otro, SPEC), 'roto\n')
  writeFileSync(join(otro, 'src/a.ts'), 'export const a = 1\n')
  git(otro, 'add', '.')
  git(otro, 'commit', '-q', '-m', 'inicio')
  git(otro, 'push', '-q', 'origin', 'main')
  execFileSync('git', ['clone', '-q', origin, wt])
  git(wt, 'config', 'user.name', 't')
  git(wt, 'config', 'user.email', 't@ejemplo.test')
  git(wt, 'switch', '-q', '-c', 'feat/x')
  writeFileSync(join(wt, 'src/b.ts'), 'export const b = 1\n')
  git(wt, 'add', '.')
  git(wt, 'commit', '-q', '-m', 'tarea')
  git(wt, 'push', '-q', '-u', 'origin', 'feat/x')
  writeFileSync(join(otro, SPEC), 'arreglado\n')
  git(otro, 'add', '.')
  git(otro, 'commit', '-q', '-m', 'arregla el spec')
  git(otro, 'push', '-q', 'origin', 'main')
  writeFileSync(join(raiz, 'cola/T1.md'), '---\nid: T1\nrama: feat/x\n---\n')
  writeFileSync(join(raiz, 'gh/files-5'), 'src/b.ts\n')
  writeFileSync(join(raiz, 'gh/files-9'), `${SPEC}\n`)
  return { origin, wt, punta: git(wt, 'rev-parse', 'HEAD').trim() }
}

// La tarea T1 cae en `log` (lo que dice el job del bloque) y va a arreglo: lo que hace vigilar_prs con `a_ci_rojo`.
const FUNCIONES = `source ${JSON.stringify(resolve('scripts/orquestador/ajeno-de-main.sh'))}
source ${JSON.stringify(resolve('scripts/orquestador/spec-arreglado.sh'))}
`
type Job = { nombre: string; run: number; job?: number }
const CAE = (
  punta: string,
  jobs: Job[] = [{ nombre: BLOQUE, run: 77, job: 1 }],
) =>
  `${FUNCIONES}a_arreglar() { est_set "$1" estado por_arreglar; est_set "$1" arreglos $(($(num "$1" arreglos) + 1)); }
motivo_ci() { echo motivo; }
est_set T1 estado esperando_ci; est_set T1 arreglos 2; est_set T1 pr 5
a_ci_rojo T1 5 '${prJson(jobs, punta)}'`

const INTEGRA = `${FUNCIONES}al_dia_por_spec_arreglado T2 9; echo "rc=$?"`
const estado = (raiz: string, k: string) => leer(join(raiz, 'est/T1', k)).trim()

function conRojo(raiz: string, log: string, jobs?: Job[]) {
  const e = escenario(raiz)
  writeFileSync(join(raiz, 'gh/log-job-1'), log)
  const r = correr(raiz, CAE(e.punta, jobs))
  expect(r.status).toBe(0)
  return e
}

const ROJO_DEL_SPEC = `  1) [chromium] › ${SPEC}:80:5 › ficha › desplazamiento\n`

describe('al_dia_por_spec_arreglado', () => {
  it('el caso T683/T693: al integrarse el PR que toca el spec, la tarea se pone al día sin sesión y no suma arreglo', () => {
    const raiz = nuevaRaiz()
    const { origin } = conRojo(raiz, ROJO_DEL_SPEC)
    expect(estado(raiz, 'estado')).toBe('por_arreglar')
    expect(estado(raiz, 'arreglos')).toBe('3')
    expect(estado(raiz, 'specs_ajenos')).toBe(`${SPEC}:80`)
    const antes = git(origin, 'rev-parse', 'feat/x')
    const r = correr(raiz, INTEGRA)
    expect(r.stdout).toContain('rc=0')
    expect(estado(raiz, 'estado')).toBe('esperando_ci')
    expect(estado(raiz, 'arreglos')).toBe('2')
    expect(estado(raiz, 'specs_ajenos')).toBe('')
    expect(git(origin, 'rev-parse', 'feat/x')).not.toBe(antes)
    expect(git(origin, 'show', `feat/x:${SPEC}`)).toBe('arreglado\n')
    expect(leer(join(raiz, 'est/log'))).toContain(
      `T1: T2 arregló ${SPEC}:80, que la hacía caer: al día sin sesión`,
    )
    expect(leer(join(raiz, 'est/comentarios'))).toContain('T1: T2 arregló')
    expect(estado(raiz, 'espera_sha')).toBe(
      git(origin, 'rev-parse', 'feat/x~1').trim(),
    )
  })

  it('dos PR integrados seguidos que tocan el mismo spec: una sola puesta al día', () => {
    const raiz = nuevaRaiz()
    const { origin } = conRojo(raiz, ROJO_DEL_SPEC)
    correr(raiz, INTEGRA)
    const tras = git(origin, 'rev-parse', 'feat/x')
    expect(
      correr(raiz, `${FUNCIONES}al_dia_por_spec_arreglado T3 9; echo "rc=$?"`)
        .stdout,
    ).toContain('rc=0')
    expect(git(origin, 'rev-parse', 'feat/x')).toBe(tras)
    expect(estado(raiz, 'arreglos')).toBe('2')
  })
})

describe('al_dia_por_spec_arreglado: lo que sigue como siempre', () => {
  describe('con un rojo propio además sigue la sesión de siempre', () => {
    const sigueLaSesion = (raiz: string, origin: string) => {
      const antes = git(origin, 'rev-parse', 'feat/x')
      expect(correr(raiz, INTEGRA).stdout).toContain('rc=0')
      expect(estado(raiz, 'specs_ajenos_propio')).toBe('1')
      expect(estado(raiz, 'estado')).toBe('por_arreglar')
      expect(estado(raiz, 'arreglos')).toBe('3')
      expect(git(origin, 'rev-parse', 'feat/x')).toBe(antes)
    }

    it('un job que no es un bloque de e2e', () => {
      const raiz = nuevaRaiz()
      const jobs = [
        { nombre: BLOQUE, run: 77, job: 1 },
        { nombre: 'Nivel 1 · tests', run: 77, job: 2 },
      ]
      sigueLaSesion(raiz, conRojo(raiz, ROJO_DEL_SPEC, jobs).origin)
    })

    it('un spec que la rama toca', () => {
      const raiz = nuevaRaiz()
      const e = escenario(raiz)
      writeFileSync(join(raiz, 'gh/files-5'), 'src/b.ts\ne2e/mio.spec.ts\n')
      writeFileSync(
        join(raiz, 'gh/log-job-1'),
        `${ROJO_DEL_SPEC}  2) [chromium] › e2e/mio.spec.ts:3:1\n`,
      )
      expect(correr(raiz, CAE(e.punta)).status).toBe(0)
      sigueLaSesion(raiz, e.origin)
    })
  })

  it('sin worktree limpio sigue el camino de siempre y no gasta la lista dos veces', () => {
    const raiz = nuevaRaiz()
    const { origin, wt } = conRojo(raiz, ROJO_DEL_SPEC)
    writeFileSync(join(wt, 'src/b.ts'), 'sin commitear\n')
    const antes = git(origin, 'rev-parse', 'feat/x')
    expect(correr(raiz, INTEGRA).stdout).toContain('rc=0')
    expect(estado(raiz, 'estado')).toBe('por_arreglar')
    expect(estado(raiz, 'arreglos')).toBe('3')
    expect(git(origin, 'rev-parse', 'feat/x')).toBe(antes)
    expect(leer(join(raiz, 'est/log'))).toContain(
      'no pude ponerla al día sin sesión',
    )
  })

  it('la tarea que ya corre una sesión de arreglo no se toca', () => {
    const raiz = nuevaRaiz()
    const { origin } = conRojo(raiz, ROJO_DEL_SPEC)
    writeFileSync(join(raiz, 'est/T1/estado'), 'corriendo\n')
    const antes = git(origin, 'rev-parse', 'feat/x')
    expect(correr(raiz, INTEGRA).stdout).toContain('rc=0')
    expect(estado(raiz, 'estado')).toBe('corriendo')
    expect(estado(raiz, 'arreglos')).toBe('3')
    expect(git(origin, 'rev-parse', 'feat/x')).toBe(antes)
  })

  it('el PR que se integra no toca ese spec: nada cambia; y una lista de otra punta se olvida', () => {
    const raiz = nuevaRaiz()
    const { origin } = conRojo(raiz, ROJO_DEL_SPEC)
    writeFileSync(join(raiz, 'gh/files-9'), 'src/otro.ts\n')
    const antes = git(origin, 'rev-parse', 'feat/x')
    expect(correr(raiz, INTEGRA).stdout).toContain('rc=0')
    expect(estado(raiz, 'estado')).toBe('por_arreglar')
    expect(estado(raiz, 'specs_ajenos')).toBe(`${SPEC}:80`)
    // La sesión de arreglo empujó otra punta: la lista ya no vale.
    writeFileSync(join(raiz, 'gh/files-9'), `${SPEC}\n`)
    writeFileSync(join(raiz, 'est/T1/specs_ajenos_sha'), 'otra\n')
    expect(correr(raiz, INTEGRA).stdout).toContain('rc=0')
    expect(estado(raiz, 'estado')).toBe('por_arreglar')
    expect(estado(raiz, 'specs_ajenos')).toBe('')
    expect(git(origin, 'rev-parse', 'feat/x')).toBe(antes)
  })

  it('un bloque caído sin spec a la vista cuenta como propio', () => {
    const raiz = nuevaRaiz()
    conRojo(raiz, 'Error: algo raro\n')
    expect(estado(raiz, 'specs_ajenos')).toBe('')
  })
})
