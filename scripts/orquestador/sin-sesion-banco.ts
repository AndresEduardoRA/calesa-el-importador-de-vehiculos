import { execFileSync, spawnSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterAll, expect } from 'vitest'

// El banco de las pruebas de sin-sesion.sh (sin-sesion.test.ts, sin-sesion-ci.test.ts): lo que el orquestador arregla sin abrir una sesión. Se carga con `source` en un bash con lo mínimo de orquestador.sh
// (estado en archivos, `log` a un archivo, `ghr` falso que responde desde archivos) y se llama a cada función.
const GUION = resolve('scripts/orquestador/sin-sesion.sh')
const raices: string[] = []
afterAll(() => {
  for (const r of raices) {
    rmSync(r, { recursive: true, force: true })
  }
})

export function nuevaRaiz() {
  const raiz = mkdtempSync(join(tmpdir(), 'sin-sesion-'))
  raices.push(raiz)
  for (const d of ['est', 'wts', 'gh', 'cola']) {
    mkdirSync(join(raiz, d))
  }
  return raiz
}

// Corre `cuerpo` con las funciones del orquestador que usa sin-sesion.sh. `ghr` responde: `api --paginate` (los archivos del PR) con
// gh/files (o gh/files-<n> para el PR n), `run view` con gh/log-<run> y `run rerun` anota en gh/rerun.
export function correr(raiz: string, cuerpo: string) {
  const preludio = `
set -uo pipefail
EST=${JSON.stringify(join(raiz, 'est'))}; WTS=${JSON.stringify(join(raiz, 'wts'))}; COLA=${JSON.stringify(join(raiz, 'cola'))}
G=${JSON.stringify(join(raiz, 'gh'))}
log() { printf '%s\\n' "$*" >>"$EST/log"; }
est_get() { cat "$EST/$1/$2" 2>/dev/null || true; }
est_set() { mkdir -p "$EST/$1"; printf '%s\\n' "$3" >"$EST/$1/$2"; }
num() { local v; v=$(est_get "$1" "$2"); echo "$(printf %s "$v" | grep . || echo 0)"; }
est_del() { rm -f "$EST/$1/$2"; }
estado_de() { est_get "$1" estado; }
ids() { ls "$EST" | grep -E '^T[0-9]+$' || true; }
comentar() { printf '%s: %s\\n' "$1" "$2" >>"$EST/comentarios"; }
campo() { sed -n "s/^$2: *//p" "$1" | head -n 1; }
spec_de() { echo "$COLA/$1.md"; }
ghr() {
  case "$1 $2" in
    "api --paginate") f="$G/files-$(sed -nE 's#.*pulls/([0-9]+)/files.*#\\1#p' <<<"$3")"; if [ -f "$f" ]; then cat "$f"; else cat "$G/files"; fi ;;
    "run view") if [ "$3" = --job ]; then cat "$G/log-job-$4" 2>/dev/null; else cat "$G/log-$3" 2>/dev/null; fi ;;
    "run list") cat "$G/runs" 2>/dev/null || return 1 ;;
    "pr view") cat "$G/rama" 2>/dev/null ;;
    "run rerun") echo "$3" >>"$G/rerun" ;;
  esac
}
source ${JSON.stringify(GUION)}
`
  return spawnSync('bash', ['-c', preludio + cuerpo], { encoding: 'utf8' })
}

export const leer = (f: string) => {
  try {
    return readFileSync(f, 'utf8')
  } catch {
    return ''
  }
}

export function prJson(
  caidos: { nombre: string; run: number; job?: number }[],
  sha = 'abc123',
) {
  return JSON.stringify({
    headRefOid: sha,
    statusCheckRollup: [
      ...caidos.map((c) => ({
        __typename: 'CheckRun',
        name: c.nombre,
        conclusion: 'FAILURE',
        detailsUrl: `https://github.com/o/r/actions/runs/${String(c.run)}/job/${String(c.job ?? 1)}`,
      })),
      {
        __typename: 'CheckRun',
        name: 'Listo · todo en verde',
        conclusion: 'FAILURE',
        detailsUrl: '',
      },
    ],
  })
}

export type Doc = { base: string; rama: string; main: string }
export const git = (cwd: string, ...args: string[]) =>
  execFileSync(
    'git',
    ['-c', 'user.name=t', '-c', 'user.email=t@ejemplo.test', ...args],
    {
      cwd,
      encoding: 'utf8',
    },
  )

// Un origin desnudo con main, la rama de la tarea en su worktree ($WTS/T1) y main que avanzó después tocando lo mismo.
export function escenario(
  raiz: string,
  docs: Record<string, Doc>,
  tambienCodigo = false,
) {
  const origin = join(raiz, 'origin.git')
  const otro = join(raiz, 'otro')
  const wt = join(raiz, 'wts', 'T1')
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin])
  execFileSync('git', ['clone', '-q', origin, otro])
  mkdirSync(join(otro, 'docs'))
  mkdirSync(join(otro, 'src'))
  const escribir = (raiz: string, ruta: string, texto: string) => {
    mkdirSync(dirname(join(raiz, ruta)), { recursive: true })
    writeFileSync(join(raiz, ruta), texto)
  }
  for (const [ruta, d] of Object.entries(docs)) {
    if (d.base) {
      escribir(otro, ruta, d.base)
    }
  }
  writeFileSync(join(otro, 'src/a.ts'), 'export const a = 1\n')
  git(otro, 'add', '.')
  git(otro, 'commit', '-q', '-m', 'inicio')
  git(otro, 'push', '-q', 'origin', 'main')
  execFileSync('git', ['clone', '-q', origin, wt])
  // poner_al_dia_sin_sesion commitea con la identidad del repo, como en la máquina del orquestador (en CI no hay una global).
  git(wt, 'config', 'user.name', 't')
  git(wt, 'config', 'user.email', 't@ejemplo.test')
  git(wt, 'switch', '-q', '-c', 'feat/x')
  for (const [ruta, d] of Object.entries(docs)) {
    escribir(wt, ruta, d.rama)
  }
  if (tambienCodigo) {
    writeFileSync(join(wt, 'src/a.ts'), 'export const a = 2\n')
  }
  git(wt, 'add', '.')
  git(wt, 'commit', '-q', '-m', 'tarea')
  git(wt, 'push', '-q', '-u', 'origin', 'feat/x')
  for (const [ruta, d] of Object.entries(docs)) {
    escribir(otro, ruta, d.main)
  }
  if (tambienCodigo) {
    writeFileSync(join(otro, 'src/a.ts'), 'export const a = 3\n')
  }
  git(otro, 'add', '.')
  git(otro, 'commit', '-q', '-m', 'main avanza')
  git(otro, 'push', '-q', 'origin', 'main')
  writeFileSync(join(raiz, 'cola/T1.md'), '---\nid: T1\nrama: feat/x\n---\n')
  return { origin, wt }
}
export const empujado = (origin: string, ruta: string) =>
  git(origin, 'show', `feat/x:${ruta}`)

// La rama no se mueve, el worktree queda limpio y el log dice por qué no se unió.
export function noSeUne(
  raiz: string,
  origin: string,
  wt: string,
  motivo: string,
) {
  const antes = git(origin, 'rev-parse', 'feat/x')
  const r = correr(raiz, `poner_al_dia_sin_sesion T1 9; echo "rc=$?"`)
  expect(r.stdout).toContain('rc=1')
  expect(git(origin, 'rev-parse', 'feat/x')).toBe(antes)
  expect(git(wt, 'status', '--porcelain')).toBe('')
  expect(leer(join(raiz, 'est/log'))).toContain(motivo)
}

// Un `mapa.sh --check` de mentira (pasa o cae): lo que decide si una unión «tomando lo de main» se empuja.
export function unir(raiz: string, mapa = true) {
  const f = join(raiz, 'mapa-falso.sh')
  writeFileSync(f, mapa ? 'exit 0\n' : 'exit 1\n')
  return correr(
    raiz,
    `MAPA_SH=${f}; poner_al_dia_sin_sesion T1 9; echo "rc=$?"`,
  )
}
