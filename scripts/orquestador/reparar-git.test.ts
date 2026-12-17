import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

// reparar-git.sh: lo que un corte (reinicio, luz) deja a medias en git. Repos temporales con un origen bare local; nada sale a la red.
const GUION = resolve('scripts/orquestador/reparar-git.sh')
const raices: string[] = []
afterAll(() => {
  for (const r of raices) {
    rmSync(r, { recursive: true, force: true })
  }
})

const ENTORNO = {
  ...process.env,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  GIT_AUTHOR_NAME: 'a',
  GIT_AUTHOR_EMAIL: 'a@a',
  GIT_COMMITTER_NAME: 'a',
  GIT_COMMITTER_EMAIL: 'a@a',
  LC_ALL: 'C',
}

function git(cwd: string, ...args: string[]) {
  const p = spawnSync('git', args, { cwd, encoding: 'utf8', env: ENTORNO })
  return {
    rc: p.status,
    salida: (p.stdout + p.stderr).trim(),
    out: p.stdout.trim(),
  }
}
const ok = (cwd: string, ...args: string[]) => {
  const r = git(cwd, ...args)
  if (r.rc !== 0) {
    throw new Error(`git ${args.join(' ')}: ${r.salida}`)
  }
  return r.out
}

type Escenario = {
  raiz: string
  r: string
  origen: string
  est: string
  wt: string
}

/** Origen bare, un clon `r` con main empujado, y la carpeta de estado. */
function escenario(): Escenario {
  const raiz = mkdtempSync(join(tmpdir(), 'reparar-git-'))
  raices.push(raiz)
  const origen = join(raiz, 'origen.git')
  const r = join(raiz, 'r')
  ok(raiz, 'init', '-q', '-b', 'main', '--bare', origen)
  ok(raiz, 'clone', '-q', origen, r)
  writeFileSync(join(r, 'a.txt'), 'uno\n')
  ok(r, 'add', 'a.txt')
  ok(r, 'commit', '-qm', 'inicio')
  ok(r, 'push', '-q', 'origin', 'main')
  const est = join(raiz, 'estado')
  mkdirSync(est)
  return { raiz, r, origen, est, wt: join(raiz, 'wt') }
}

const objeto = (r: string, id: string) =>
  join(r, '.git/objects', id.slice(0, 2), id.slice(2))
const FALSO = 'deadbeef'.repeat(5)

function reparar(e: Escenario, ...extra: string[]) {
  const p = spawnSync('bash', [GUION, e.r, e.est, ...extra], {
    encoding: 'utf8',
    env: ENTORNO,
  })
  return { rc: p.status, salida: p.stdout.trim(), err: p.stderr.trim() }
}

/** Una rama con dos commits locales; el segundo ya no está en disco. Su reflog conserva el primero. */
function ramaConPuntaPerdida(e: Escenario, nombre: string) {
  ok(e.r, 'checkout', '-q', '-b', nombre, 'main')
  writeFileSync(join(e.r, 'b.txt'), 'uno\n')
  ok(e.r, 'add', 'b.txt')
  ok(e.r, 'commit', '-qm', 'uno')
  const bueno = ok(e.r, 'rev-parse', 'HEAD')
  writeFileSync(join(e.r, 'b.txt'), 'dos\n')
  ok(e.r, 'commit', '-qam', 'dos')
  const perdido = ok(e.r, 'rev-parse', 'HEAD')
  ok(e.r, 'checkout', '-q', 'main')
  return { bueno, perdido }
}

/** Un objeto suelto queda de sólo lectura: para dejarlo de 0 bytes (como un corte) se reemplaza. */
function vaciar(ruta: string) {
  rmSync(ruta)
  writeFileSync(ruta, '')
}

/** Deja en `e` los cuatro daños de un corte y devuelve los ids que las comprobaciones necesitan. */
function prepararDanos(e: Escenario) {
  // Una rama cuyo último commit nunca llegó al disco; su reflog tiene el anterior.
  const { bueno, perdido } = ramaConPuntaPerdida(e, 'feat/uno')
  // Sin reflog, la rama vuelve a lo que tiene origin.
  ok(e.r, 'checkout', '-q', '-b', 'feat/dos', 'main')
  writeFileSync(join(e.r, 'c.txt'), 'c\n')
  ok(e.r, 'add', 'c.txt')
  ok(e.r, 'commit', '-qm', 'en origin')
  const enOrigen = ok(e.r, 'rev-parse', 'HEAD')
  ok(e.r, 'push', '-q', 'origin', 'feat/dos')
  ok(e.r, 'checkout', '-q', 'main')

  // Un worktree con un archivo en stage cuyo blob quedó vacío.
  ok(e.r, 'worktree', 'add', '-q', e.wt, '-b', 'wtb', 'main')
  writeFileSync(join(e.wt, 'n.txt'), 'contenido que hay que conservar\n')
  ok(e.wt, 'add', 'n.txt')
  const blob = ok(e.wt, 'rev-parse', ':n.txt')

  // Un commit-graph que nombra un commit que ya no existe.
  ok(e.r, 'checkout', '-q', '-b', 'efimera', 'main')
  writeFileSync(join(e.r, 'd.txt'), 'd\n')
  ok(e.r, 'add', 'd.txt')
  ok(e.r, 'commit', '-qm', 'efímero')
  const efimero = ok(e.r, 'rev-parse', 'HEAD')
  ok(e.r, 'checkout', '-q', 'main')
  ok(e.r, 'commit-graph', 'write', '--reachable')
  ok(e.r, 'branch', '-D', 'efimera')

  rmSync(objeto(e.r, perdido))
  rmSync(objeto(e.r, efimero))
  rmSync(join(e.r, '.git/logs/refs/heads/feat/dos'))
  writeFileSync(join(e.r, '.git/refs/heads/feat/dos'), `${FALSO}\n`)
  vaciar(objeto(e.r, blob))
  mkdirSync(join(e.r, '.git/objects/ab'), { recursive: true })
  writeFileSync(
    join(e.r, '.git/objects/ab/cdef0123456789abcdef0123456789abcdef01'),
    '',
  )
  return { bueno, perdido, enOrigen, blob, efimero }
}

describe('reparar-git.sh', () => {
  it('repara los cuatro daños de un corte y deja git fsck limpio y git fetch funcionando', () => {
    const e = escenario()
    const { bueno, perdido, enOrigen, blob, efimero } = prepararDanos(e)

    // Están rotos de verdad (si no, la prueba no prueba nada).
    expect(
      git(e.r, 'fsck', '--connectivity-only', '--no-dangling').rc,
    ).not.toBe(0)
    expect(git(e.r, 'commit-graph', 'verify').rc).not.toBe(0)
    expect(existsSync(objeto(e.r, efimero))).toBe(false)
    expect(statSync(objeto(e.r, blob)).size).toBe(0)

    const { salida } = reparar(e)

    expect(salida).toMatch(
      /reparado: borré 2 objeto\(s\) suelto\(s\) vacío\(s\)/,
    )
    expect(salida).toContain(
      `la rama feat/uno apuntaba a ${perdido.slice(0, 8)}`,
    )
    expect(salida).toContain(`vuelve a ${bueno.slice(0, 8)} (de su reflog)`)
    expect(salida).toContain(`la rama feat/dos apuntaba a ${FALSO.slice(0, 8)}`)
    expect(salida).toContain(
      `vuelve a ${enOrigen.slice(0, 8)} (de origin/feat/dos)`,
    )
    expect(salida).toMatch(/reparado: el commit-graph tenía errores/)
    expect(salida).toMatch(/reparado: el índice de wt/)
    expect(salida).not.toContain('trabada:')

    expect(ok(e.r, 'rev-parse', 'feat/uno')).toBe(bueno)
    expect(ok(e.r, 'rev-parse', 'feat/dos')).toBe(enOrigen)
    // Lo roto del commit-graph quedó apartado, no borrado.
    expect(
      readdirSync(e.est).some((f) => f.startsWith('.commit-graph-roto-')),
    ).toBe(true)
    // El árbol de trabajo del worktree no perdió nada y lo que estaba en stage vuelve a estarlo.
    expect(readFileSync(join(e.wt, 'n.txt'), 'utf8')).toBe(
      'contenido que hay que conservar\n',
    )
    expect(git(e.wt, 'status', '--porcelain').out).toBe('A  n.txt')

    expect(git(e.r, 'fsck', '--no-dangling').salida).toBe('')
    expect(git(e.wt, 'fsck', '--no-dangling').rc).toBe(0)
    expect(git(e.r, 'commit-graph', 'verify').rc).toBe(0)
    expect(git(e.r, 'fetch', 'origin').rc).toBe(0)

    // Una segunda vuelta no encuentra nada.
    expect(reparar(e, '--forzar').salida).toBe('')
  })

  it('repo sano: no hace nada y no dice nada, con o sin --forzar', () => {
    const e = escenario()
    ok(e.r, 'worktree', 'add', '-q', e.wt, '-b', 'wtb', 'main')
    const antes = ok(e.r, 'for-each-ref')
    for (const extra of [[], ['--forzar']]) {
      const { rc, salida, err } = reparar(e, ...extra)
      expect([rc, salida, err]).toEqual([0, '', ''])
    }
    expect(ok(e.r, 'for-each-ref')).toBe(antes)
    expect(readdirSync(e.est)).toEqual([])
  })

  it('una rama sin reflog ni remoto queda trabada con el motivo y las demás siguen', () => {
    const e = escenario()
    const { bueno } = ramaConPuntaPerdida(e, 'feat/uno')
    ok(e.r, 'branch', 'feat/huerfana', 'main')
    rmSync(join(e.r, '.git/logs/refs/heads/feat/huerfana'))
    writeFileSync(join(e.r, '.git/refs/heads/feat/huerfana'), `${FALSO}\n`)
    const perdido = ok(e.r, 'rev-parse', 'feat/uno')
    rmSync(objeto(e.r, perdido))

    const { salida } = reparar(e)

    expect(salida).toMatch(
      /^trabada: feat\/huerfana: su punta \(deadbeef\) no existe y ni su reflog ni origin\/feat\/huerfana/m,
    )
    expect(salida).toContain(`vuelve a ${bueno.slice(0, 8)}`)
    // La trabada sigue como estaba (no se inventa una punta ni se borra la rama).
    expect(
      readFileSync(join(e.r, '.git/refs/heads/feat/huerfana'), 'utf8').trim(),
    ).toBe(FALSO)
  })

  it('un worktree que ya no existe se salta', () => {
    const e = escenario()
    ok(e.r, 'worktree', 'add', '-q', e.wt, '-b', 'wtb', 'main')
    rmSync(e.wt, { recursive: true })
    writeFileSync(join(e.r, '.git/objects/ab-vacio'), '')
    mkdirSync(join(e.r, '.git/objects/cd'), { recursive: true })
    writeFileSync(
      join(e.r, '.git/objects/cd/ef0123456789abcdef0123456789abcdef0123'),
      '',
    )
    const { rc, salida } = reparar(e, '--forzar')
    expect(rc).toBe(0)
    expect(salida).toMatch(/borré 1 objeto/)
    expect(salida).not.toContain('fallo')
    expect(existsSync(e.wt)).toBe(false)
  })

  it('sin argumentos o sin repo, no revienta', () => {
    const p = spawnSync('bash', [GUION], { encoding: 'utf8' })
    expect(p.status).toBe(2)
    const e = escenario()
    const r = spawnSync('bash', [GUION, join(e.raiz, 'no-existe'), e.est], {
      encoding: 'utf8',
    })
    expect(r.status).toBe(0)
    expect(r.stdout).toContain('fallo:')
  })
})
