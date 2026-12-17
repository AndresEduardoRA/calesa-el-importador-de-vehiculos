import { execFileSync, spawnSync } from 'node:child_process'
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

import { LISTA_BLANCA } from '../lib/env-de-prueba.mjs'

// scripts/worktree/preparar.sh, de punta a punta, contra una copia del repo en el temporal: una «principal» (un git con los
// scripts del carril, el manifiesto y el config.toml de verdad) y sus worktrees. Supabase y pnpm son falsos: anotan con qué
// stack los llamaron y no arrancan nada. Ninguna prueba toca el repo real, su .env ni un contenedor.

const RAIZ = resolve(import.meta.dirname, '../..')
const ARCHIVOS = [
  'scripts/worktree/preparar.sh',
  'scripts/worktree/solo-carril.sh',
  'scripts/lib/carril.sh',
  'scripts/lib/stack-local.mjs',
  'scripts/lib/env-de-prueba.mjs',
  'scripts/proyecto/manifiesto.mjs',
  '.proyecto/proyecto.yaml',
  'supabase/config.toml',
]
const VERSION = (
  JSON.parse(readFileSync(join(RAIZ, 'package.json'), 'utf8')) as {
    devDependencies: Record<string, string>
  }
).devDependencies['supabase'] as string

// Lo que pondría una persona en el .env de la principal: claves conocidas, desconocidas y una URL de producción. Ninguna
// debe llegar al carril.
const CENTINELA = 'CLAVE-FALSA'
const ENV_DE_LA_PRINCIPAL = [
  `NEXT_PUBLIC_SUPABASE_URL=https://${CENTINELA}-url.supabase.co`,
  `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${CENTINELA}-publica`,
  `SUPABASE_SERVICE_ROLE_KEY=${CENTINELA}-servicio`,
  `CLIENT_SESSION_SECRET=${CENTINELA}-sesion`,
  `NEXT_PUBLIC_VAPID_PUBLIC_KEY=${CENTINELA}-vapid-publica`,
  `VAPID_PRIVATE_KEY=${CENTINELA}-vapid-privada`,
  `VAPID_SUBJECT=mailto:${CENTINELA}@ejemplo.com`,
  `PUSH_WEBHOOK_SECRET=${CENTINELA}-webhook`,
  `DEEPSEEK_API_KEY=${CENTINELA}-deepseek`,
  `APIBARA_API_KEY=${CENTINELA}-apibara`,
  `WHATSAPP_TOKEN=${CENTINELA}-whatsapp`,
  `UNA_QUE_NADIE_CONOCE=${CENTINELA}-desconocida`,
  '',
].join('\n')

// La CLI falsa: `--version`, `start`/`stop`/`status` y `status -o env`, con lo que exporta el carril. Anota cada llamada con
// su project_id y su puerto de la base. FALLA_START=1 hace caer el start; URL_REMOTA=1 hace que status dé una URL de afuera.
const SUPABASE_FALSA = `#!/usr/bin/env bash
echo "supabase $* | \${SUPABASE_PROJECT_ID:-} \${SUPABASE_DB_PORT:-}" >> "$REGISTRO"
case "$1" in
  --version) echo "${VERSION}" ;;
  start) [ -z "\${FALLA_START:-}" ] || { echo "address already in use" >&2; exit 1; }; touch "$ESTADO/\${SUPABASE_PROJECT_ID}" ;;
  stop) rm -f "$ESTADO/\${SUPABASE_PROJECT_ID}" ;;
  status)
    [ -f "$ESTADO/\${SUPABASE_PROJECT_ID}" ] || exit 1
    if [ "\${2:-}" = -o ]; then
      if [ -n "\${URL_REMOTA:-}" ]; then echo 'API_URL="https://abcd.supabase.co"'; else echo "API_URL=\\"http://127.0.0.1:\${SUPABASE_API_PORT}\\""; fi
      echo 'ANON_KEY="anon-del-carril"'
      echo 'SERVICE_ROLE_KEY="servicio-del-carril"'
    fi ;;
esac
`
// pnpm falso: `db:reset` pasa por la guarda de verdad (solo-carril.sh), que exige el carril.
const PNPM_FALSO = `#!/usr/bin/env bash
echo "pnpm $*" >> "$REGISTRO"
case " $* " in
  *" db:reset "*) exec bash scripts/worktree/solo-carril.sh db:reset -- bash -c 'echo "db:reset | $SUPABASE_PROJECT_ID" >> "$REGISTRO"' ;;
  *" install "*) echo "pnpm install no debía correr" >&2; exit 1 ;;
esac
`

const temporales: string[] = []
afterAll(() => {
  for (const t of temporales.splice(0)) {
    rmSync(t, { recursive: true, force: true })
  }
})

// Sin las variables de git de un gancho (GIT_DIR, GIT_INDEX_FILE…), que apuntarían al repo real.
type Entorno = Record<string, string | undefined>

const entornoLimpio = (): Entorno =>
  Object.fromEntries(
    Object.entries(process.env).filter(
      ([k]) =>
        !k.startsWith('GIT_') &&
        k !== 'CARRIL' &&
        !k.startsWith('SUPABASE_') &&
        !k.startsWith('E2E_') &&
        k !== 'PUERTO_APP',
    ),
  )

const git = (cwd: string, ...args: string[]) =>
  execFileSync(
    'git',
    [
      '-c',
      'core.hooksPath=/dev/null',
      '-c',
      'user.email=t@t',
      '-c',
      'user.name=t',
      ...args,
    ],
    {
      cwd,
      env: entornoLimpio() as NodeJS.ProcessEnv,
      stdio: 'pipe',
    },
  )

function nuevaPrincipal() {
  const t = mkdtempSync(join(tmpdir(), 'preparar-'))
  temporales.push(t)
  const principal = join(t, 'principal')
  mkdirSync(principal)
  git(principal, 'init', '-q', '-b', 'main')
  for (const f of ARCHIVOS) {
    mkdirSync(dirname(join(principal, f)), { recursive: true })
    copyFileSync(join(RAIZ, f), join(principal, f))
  }
  writeFileSync(
    join(principal, 'package.json'),
    JSON.stringify({ devDependencies: { supabase: VERSION } }),
  )
  writeFileSync(join(principal, '.gitignore'), '.env*\nnode_modules\n')
  git(principal, 'add', '-A')
  git(principal, 'commit', '-q', '-m', 'base')
  writeFileSync(join(principal, '.env'), ENV_DE_LA_PRINCIPAL)
  const bin = join(t, 'bin')
  mkdirSync(bin)
  writeFileSync(join(bin, 'pnpm'), PNPM_FALSO)
  chmodSync(join(bin, 'pnpm'), 0o755)
  const estado = join(t, 'estado')
  mkdirSync(estado)
  return { t, principal, bin, estado, registro: join(t, 'registro.log') }
}

type Principal = ReturnType<typeof nuevaPrincipal>

function nuevoWorktree(
  p: Principal,
  nombre: string,
  { version = VERSION } = {},
) {
  const dir = join(p.t, nombre)
  git(p.principal, 'worktree', 'add', '-q', '-b', nombre, dir)
  // node_modules: los dos paquetes que usan los scripts (enlazados a los del repo) y la CLI falsa.
  mkdirSync(join(dir, 'node_modules/.bin'), { recursive: true })
  for (const paquete of ['yaml', 'web-push']) {
    symlinkSync(
      realpathSync(join(RAIZ, 'node_modules', paquete)),
      join(dir, 'node_modules', paquete),
    )
  }
  writeFileSync(
    join(dir, 'node_modules/.bin/supabase'),
    SUPABASE_FALSA.replace(`echo "${VERSION}"`, `echo "${version}"`),
  )
  chmodSync(join(dir, 'node_modules/.bin/supabase'), 0o755)
  return dir
}

function preparar(p: Principal, cwd: string, extra: Entorno = {}) {
  return spawnSync('bash', ['scripts/worktree/preparar.sh'], {
    cwd,
    encoding: 'utf8',
    env: {
      ...entornoLimpio(),
      NODE_ENV: 'test',
      PATH: `${p.bin}:${process.env['PATH'] ?? ''}`,
      REGISTRO: p.registro,
      ESTADO: p.estado,
      ...extra,
    },
  })
}

const registro = (p: Principal) =>
  existsSync(p.registro) ? readFileSync(p.registro, 'utf8') : ''

describe('preparar.sh', () => {
  it('ninguna clave del .env de la principal llega al carril: su .env sale del stack del carril y de valores de prueba', () => {
    const p = nuevaPrincipal()
    const a = nuevoWorktree(p, 'a')
    const r = preparar(p, a)
    expect(r.status, r.stderr).toBe(0)

    const env = readFileSync(join(a, '.env'), 'utf8')
    expect(env).not.toContain(CENTINELA)
    expect(r.stdout + r.stderr).not.toContain(CENTINELA)
    const claves = env
      .split('\n')
      .filter((l) => /^[A-Z]/.test(l))
      .map((l) => l.split('=')[0])
    for (const k of claves) {
      expect(LISTA_BLANCA).toContain(k)
    }
    expect(claves).not.toContain('DEEPSEEK_API_KEY')
    expect(env).toContain('NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54441')
    expect(env).toContain(
      'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=anon-del-carril',
    )

    const carril = readFileSync(join(a, '.env.carril'), 'utf8')
    expect(carril).toContain('CARRIL=a')
    expect(carril).toContain('SUPABASE_PROJECT_ID=cli-ip-crm-a')
    expect(carril).toContain('SUPABASE_DB_PORT=54442')
    expect(carril).toContain('SUPABASE_EDGE_RUNTIME_INSPECTOR_PORT=8193')

    // Supabase se llamó sólo con el stack del carril, y db:reset pasó la guarda del carril.
    const log = registro(p)
    expect(log).toMatch(
      /supabase start -x studio,imgproxy,logflare,vector \| cli-ip-crm-a 54442/,
    )
    expect(log).toContain('db:reset | cli-ip-crm-a')
    for (const l of log
      .split('\n')
      .filter(
        (x) => x.startsWith('supabase ') && !x.startsWith('supabase --version'),
      )) {
      expect(l).toMatch(/\| cli-ip-crm-a 54442$/)
    }
  })

  it('un segundo worktree toma la primera letra libre (b), y volver a preparar el primero lo deja en la suya', () => {
    const p = nuevaPrincipal()
    const a = nuevoWorktree(p, 'a')
    const b = nuevoWorktree(p, 'b')
    expect(preparar(p, a).status).toBe(0)
    const r = preparar(p, b)
    expect(r.status, r.stderr).toBe(0)
    expect(readFileSync(join(b, '.env.carril'), 'utf8')).toContain(
      'SUPABASE_PROJECT_ID=cli-ip-crm-b',
    )
    expect(preparar(p, a).status).toBe(0)
    expect(readFileSync(join(a, '.env.carril'), 'utf8')).toContain('CARRIL=a')
  })

  it('en la principal no hace nada y sale con 64', () => {
    const p = nuevaPrincipal()
    const r = preparar(p, p.principal)
    expect(r.status).toBe(64)
    expect(r.stderr).toMatch(/principal/)
    expect(existsSync(join(p.principal, '.env.carril'))).toBe(false)
    expect(readFileSync(join(p.principal, '.env'), 'utf8')).toBe(
      ENV_DE_LA_PRINCIPAL,
    )
    expect(registro(p)).toBe('')
  })

  it('si el stack no arranca (puerto ocupado), lo baja y suelta la letra', () => {
    const p = nuevaPrincipal()
    const a = nuevoWorktree(p, 'a')
    const r = preparar(p, a, { FALLA_START: '1' })
    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/suelto el carril a/)
    expect(registro(p)).toMatch(
      /supabase stop --no-backup \| cli-ip-crm-a 54442/,
    )
    expect(existsSync(join(a, '.env.carril'))).toBe(false)
    expect(existsSync(join(a, '.env'))).toBe(false)
  })

  it('si el stack da una URL que no es 127.0.0.1, no escribe el .env, lo baja y suelta la letra', () => {
    const p = nuevaPrincipal()
    const a = nuevoWorktree(p, 'a')
    const r = preparar(p, a, { URL_REMOTA: '1' })
    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/no es del stack local/)
    expect(existsSync(join(a, '.env'))).toBe(false)
    expect(existsSync(join(a, '.env.carril'))).toBe(false)
    expect(registro(p)).toMatch(/supabase stop --no-backup/)
  })

  it('con un .env.local en el carril (Next lo cargaría encima) para antes de arrancar nada', () => {
    const p = nuevaPrincipal()
    const a = nuevoWorktree(p, 'a')
    writeFileSync(
      join(a, '.env.local'),
      `NEXT_PUBLIC_SUPABASE_URL=https://${CENTINELA}.supabase.co\n`,
    )
    const r = preparar(p, a)
    expect(r.status).toBe(64)
    expect(r.stderr).toMatch(/\.env\.local/)
    expect(registro(p)).not.toMatch(/supabase start/)
  })

  it('con otra versión de la CLI que la fijada en package.json, para antes de arrancar nada', () => {
    const p = nuevaPrincipal()
    const a = nuevoWorktree(p, 'a', { version: '3.1.0' })
    const r = preparar(p, a)
    expect(r.status).toBe(64)
    expect(r.stderr).toMatch(/3\.1\.0/)
    expect(registro(p)).not.toMatch(/supabase start/)
  })
})

describe('solo-carril.sh › exigir_carril', () => {
  const correr = (p: Principal, cwd: string, extra: Entorno = {}) =>
    spawnSync(
      'bash',
      ['scripts/worktree/solo-carril.sh', 'db:reset', '--', 'echo', 'corrió'],
      {
        cwd,
        encoding: 'utf8',
        env: { ...entornoLimpio(), ...extra } as NodeJS.ProcessEnv,
      },
    )

  it('en la principal se niega con 64, aunque alguien le haya puesto un .env.carril', () => {
    const p = nuevaPrincipal()
    let r = correr(p, p.principal)
    expect(r.status).toBe(64)
    expect(r.stdout).not.toContain('corrió')
    writeFileSync(
      join(p.principal, '.env.carril'),
      'SUPABASE_PROJECT_ID=cli-ip-crm-a\nSUPABASE_DB_PORT=54442\n',
    )
    r = correr(p, p.principal)
    expect(r.status).toBe(64)
    expect(r.stderr).toMatch(/principal/)
  })

  it('en un worktree con el project_id o el puerto de la principal se niega; en un carril de verdad, corre', () => {
    const p = nuevaPrincipal()
    const a = nuevoWorktree(p, 'a')
    expect(correr(p, a).status).toBe(64) // sin .env.carril
    writeFileSync(
      join(a, '.env.carril'),
      'SUPABASE_PROJECT_ID=ip\nSUPABASE_DB_PORT=54442\n',
    )
    expect(correr(p, a).stderr).toMatch(/project_id es «ip»/)
    writeFileSync(
      join(a, '.env.carril'),
      'SUPABASE_PROJECT_ID=cli-ip-crm-a\nSUPABASE_DB_PORT=54342\n',
    )
    expect(correr(p, a).stderr).toMatch(
      /puerto de la base es el de la principal/,
    )
    // Una variable del entorno que apunta a la principal también se niega, aunque el archivo esté bien.
    writeFileSync(
      join(a, '.env.carril'),
      'SUPABASE_PROJECT_ID=cli-ip-crm-a\nSUPABASE_DB_PORT=54442\n',
    )
    expect(correr(p, a, { SUPABASE_PROJECT_ID: 'ip' }).status).toBe(64)
    const r = correr(p, a)
    expect(r.status, r.stderr).toBe(0)
    expect(r.stdout).toContain('corrió')
  })
})
