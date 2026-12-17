import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

// `scripts/ci-cambios.sh` decide si CI corre la base y el e2e (job `cambios` de `.github/workflows/ci.yml`). Se prueba contra un
// repo de git de verdad, en una carpeta temporal: commits sólo de docs, de una feature, de la base, sin commit de comparación, con
// uno que el clon no tiene y con un clon superficial (lo que pasaría sin `fetch-depth: 0`). Viene de calesa-app.
const SCRIPT = resolve(import.meta.dirname, 'ci-cambios.sh')
const CEROS = '0'.repeat(40)

let raiz = ''
let repo = ''
const commits: Record<string, string> = {}

const entornoGit = () =>
  Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')),
  )

function git(cwd: string, ...args: string[]): string {
  return execFileSync(
    'git',
    [
      '-c',
      'user.name=ci',
      '-c',
      'user.email=ci@ejemplo.test',
      '-c',
      'core.hooksPath=/dev/null',
      ...args,
    ],
    { cwd, encoding: 'utf8', env: entornoGit() as NodeJS.ProcessEnv },
  ).trim()
}

function commitear(nombre: string, archivos: string[]) {
  for (const archivo of archivos) {
    mkdirSync(dirname(join(repo, archivo)), { recursive: true })
    writeFileSync(join(repo, archivo), `${nombre}\n`)
  }
  git(repo, 'add', '--', ...archivos)
  git(repo, 'commit', '-q', '-m', nombre)
  commits[nombre] = git(repo, 'rev-parse', 'HEAD')
}

function decidir(cwd: string, entorno: Record<string, string>, hasta: string) {
  const r = spawnSync('bash', [SCRIPT], {
    cwd,
    encoding: 'utf8',
    env: {
      NODE_ENV: 'test',
      PATH: process.env['PATH'] ?? '',
      DESPUES: hasta,
      ...entorno,
    },
  })
  return Object.fromEntries(
    r.stdout
      .trim()
      .split('\n')
      .map((l) => l.split('=')),
  ) as Record<string, string>
}

const NADA = { base: 'false', e2e: 'false' }
const TODO = { base: 'true', e2e: 'true' }

beforeAll(() => {
  raiz = mkdtempSync(join(tmpdir(), 'ci-cambios-'))
  repo = join(raiz, 'repo')
  mkdirSync(repo)
  git(repo, 'init', '-q', '-b', 'main')
  commitear('inicio', ['README.md'])
  commitear('docs', ['docs/DECISIONES.md', 'src/features/leads/README.md'])
  commitear('feature', ['src/features/leads/components/LeadCard.tsx'])
  commitear('migracion', ['supabase/migrations/20261217000000_x.sql'])
  commitear('tipos', ['src/types/database.ts'])
  commitear('paridad', ['test/sql-parity/manifest.ts'])
  commitear('spec', ['e2e/leads-ambito-volumen.spec.ts'])
  commitear('lockfile', ['pnpm-lock.yaml'])
  commitear('guion-md', ['scripts/worktree/LEEME.md'])
})

afterAll(() => {
  rmSync(raiz, { recursive: true, force: true })
})

describe('ci-cambios.sh', () => {
  const pr = (desde: string, hasta: string, cwd = repo) =>
    decidir(
      cwd,
      { EVENTO: 'pull_request', BASE_PR: commits[desde] ?? desde },
      commits[hasta] ?? hasta,
    )

  it('un PR sólo de docs (también el README de una feature) no corre ni la base ni el e2e', () => {
    expect(pr('inicio', 'docs')).toEqual(NADA)
  })

  it('una feature corre el e2e y no la base', () => {
    expect(pr('docs', 'feature')).toEqual({ base: 'false', e2e: 'true' })
  })

  it('una migración, los tipos o la paridad SQL corren la base', () => {
    expect(pr('feature', 'migracion')).toEqual(TODO)
    expect(pr('migracion', 'tipos')).toEqual(TODO)
    expect(pr('tipos', 'paridad')).toEqual({ base: 'true', e2e: 'false' })
  })

  it('un spec corre el e2e; el lockfile, todo', () => {
    expect(pr('paridad', 'spec')).toEqual({ base: 'false', e2e: 'true' })
    expect(pr('spec', 'lockfile')).toEqual(TODO)
  })

  it('un .md de scripts/ cuenta: el código lo lee al correr', () => {
    expect(pr('lockfile', 'guion-md').e2e).toBe('true')
  })

  it('un push a main corre la base si la toca, nunca el e2e (ya pasó por la cola)', () => {
    expect(
      decidir(
        repo,
        { EVENTO: 'push', ANTES: commits['feature'] ?? '' },
        commits['migracion'] ?? '',
      ),
    ).toEqual({
      base: 'true',
      e2e: 'false',
    })
  })

  it('en la cola de integración decide sobre HEAD^1...HEAD, como el PR', () => {
    expect(
      decidir(repo, { EVENTO: 'merge_group' }, commits['feature'] ?? ''),
    ).toEqual({ base: 'false', e2e: 'true' })
    expect(
      decidir(repo, { EVENTO: 'merge_group' }, commits['docs'] ?? ''),
    ).toEqual(NADA)
  })

  it('ante la duda, todo: sin base, base en ceros, un commit que no está, un clon superficial o un dispatch', () => {
    expect(decidir(repo, { EVENTO: 'pull_request' }, 'HEAD')).toEqual(TODO)
    expect(decidir(repo, { EVENTO: 'push', ANTES: CEROS }, 'HEAD')).toEqual({
      base: 'true',
      e2e: 'false',
    })
    expect(pr('f'.repeat(40), 'docs')).toEqual(TODO)
    expect(decidir(repo, { EVENTO: 'workflow_dispatch' }, 'HEAD')).toEqual(TODO)
    const superficial = join(raiz, 'superficial')
    git(raiz, 'clone', '-q', '--depth=1', `file://${repo}`, superficial)
    expect(pr('docs', 'HEAD', superficial)).toEqual(TODO)
  })
})
