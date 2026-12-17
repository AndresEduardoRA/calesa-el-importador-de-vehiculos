import { execFileSync, spawnSync } from 'node:child_process'
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'

// `verificar.sh` corre lint, tipos, la suite y el mapa en paralelo y recuerda el árbol que pasó (docs/FLUJO.md). Se prueba con un `pnpm`
// falso y un `mapa.sh` falso: cada uno anota que arrancó y espera a que arranquen los cuatro (si corrieran en serie, ninguno vería a los
// cuatro). El guion se copia a un repo temporal y se corre desde ahí, como en un proyecto. Si la rama toca un `.sh`, corre también un
// `shellcheck` falso (da aviso si el archivo dice AVISO y anota con qué archivos lo llamaron); el respaldo de linuxbrew apunta a una
// carpeta vacía, para que el caso «sin binario» no dependa de la máquina.
const GUION_DEL_KIT = resolve('scripts/flujo/verificar.sh')
const raices: string[] = []
let raiz = ''
let repo = ''

const FALSO = (nombre: string) => `#!/usr/bin/env bash
mkdir -p "$RAIZ/arranques"
touch "$RAIZ/arranques/${nombre}"
for _ in $(seq 1 100); do
  [ "$(ls "$RAIZ/arranques" | wc -l)" -ge 4 ] && break
  sleep 0.05
done
echo "${nombre} $(ls "$RAIZ/arranques" | wc -l)" >>"$RAIZ/corridas"
case " $FALLA " in *" ${nombre} "*) echo "salida de ${nombre}"; echo "motivo-de-${nombre}" >&2; exit 3 ;; esac
exit 0
`

const FALSO_SHELLCHECK = `#!/usr/bin/env bash
printf '%s\\n' "$@" >>"$RAIZ/shellcheck-args"
for f in "$@"; do
  if grep -q AVISO "$f"; then echo "$f: aviso SC2046"; exit 1; fi
done
exit 0
`

beforeEach(() => {
  raiz = mkdtempSync(join(tmpdir(), 'verificar-'))
  raices.push(raiz)
  repo = join(raiz, 'repo')
  mkdirSync(join(raiz, 'bin'))
  writeFileSync(
    join(raiz, 'bin', 'pnpm'),
    `#!/usr/bin/env bash\nexec bash "$RAIZ/falso.sh" "$1"\n`,
  )
  chmodSync(join(raiz, 'bin', 'pnpm'), 0o755)
  writeFileSync(join(raiz, 'falso.sh'), FALSO('$1'))
  mkdirSync(join(raiz, 'con-shellcheck'))
  writeFileSync(join(raiz, 'con-shellcheck', 'shellcheck'), FALSO_SHELLCHECK)
  chmodSync(join(raiz, 'con-shellcheck', 'shellcheck'), 0o755)
  mkdirSync(join(raiz, 'brew'))
  execFileSync('git', ['init', '-q', '-b', 'main', repo])
  execFileSync('git', ['-C', repo, 'config', 'user.email', 'a@b.c'])
  execFileSync('git', ['-C', repo, 'config', 'user.name', 'a'])
  mkdirSync(join(repo, 'scripts/flujo'), { recursive: true })
  copyFileSync(GUION_DEL_KIT, join(repo, 'scripts/flujo/verificar.sh'))
  writeFileSync(join(repo, 'scripts/mapa.sh'), FALSO('mapa'))
  writeFileSync(join(repo, '.gitignore'), 'ignorado.txt\n')
  writeFileSync(join(repo, 'a.txt'), 'a\n')
  execFileSync('git', ['-C', repo, 'add', '-A'])
  execFileSync('git', ['-C', repo, 'commit', '-q', '-m', 'inicial'])
})
afterAll(() => {
  for (const r of raices) {
    rmSync(r, { recursive: true, force: true })
  }
})

// Un PATH con enlaces a todo lo ejecutable del PATH real menos `shellcheck`: el guion encuentra sus herramientas y no ese binario.
function sinShellcheck(): string {
  const dir = join(raiz, 'sin-shellcheck')
  if (existsSync(dir)) {
    return dir
  }
  mkdirSync(dir)
  // Un nombre se enlaza una vez (gana el primero del PATH); `existsSync` no sirve aquí: un enlace roto no existe para él.
  const enlazados = new Set<string>(['shellcheck'])
  for (const carpeta of (process.env['PATH'] ?? '').split(':')) {
    if (!carpeta || !existsSync(carpeta)) {
      continue
    }
    for (const nombre of readdirSync(carpeta)) {
      if (enlazados.has(nombre)) {
        continue
      }
      enlazados.add(nombre)
      symlinkSync(join(carpeta, nombre), join(dir, nombre))
    }
  }
  return dir
}

function verificar(
  opciones: { falla?: string; args?: string[]; sinShellcheck?: boolean } = {},
) {
  rmSync(join(raiz, 'arranques'), { recursive: true, force: true })
  rmSync(join(raiz, 'corridas'), { force: true })
  rmSync(join(raiz, 'shellcheck-args'), { force: true })
  // Sin binario, el PATH es sólo los enlaces: si siguiera el PATH real, un shellcheck instalado en /usr/bin (el CI) se encontraría igual.
  const primeros = [join(raiz, 'bin')]
  if (opciones.sinShellcheck) {
    primeros.push(sinShellcheck())
  } else {
    primeros.push(join(raiz, 'con-shellcheck'), process.env['PATH'] ?? '')
  }
  const r = spawnSync(
    'bash',
    [join(repo, 'scripts/flujo/verificar.sh'), ...(opciones.args ?? [])],
    {
      cwd: repo,
      encoding: 'utf8',
      env: {
        NODE_ENV: 'test',
        HOME: raiz,
        TMPDIR: raiz,
        RAIZ: raiz,
        FALLA: opciones.falla ?? '',
        VERIFICAR_BREW_BIN: join(raiz, 'brew'),
        PATH: primeros.join(':'),
      },
    },
  )
  const corridas = existsSync(join(raiz, 'corridas'))
    ? readFileSync(join(raiz, 'corridas'), 'utf8')
        .trim()
        .split('\n')
        .filter(Boolean)
    : []
  const shellcheck = existsSync(join(raiz, 'shellcheck-args'))
    ? readFileSync(join(raiz, 'shellcheck-args'), 'utf8').trim().split('\n')
    : []
  return { codigo: r.status, salida: r.stdout, corridas, shellcheck }
}

function recuerdo(rama = 'main') {
  const ruta = execFileSync(
    'git',
    ['-C', repo, 'rev-parse', '--git-path', `verificado-${rama}`],
    {
      encoding: 'utf8',
    },
  ).trim()
  const absoluta = resolve(repo, ruta)
  return existsSync(absoluta) ? readFileSync(absoluta, 'utf8').trim() : null
}

function commit(mensaje: string) {
  execFileSync('git', ['-C', repo, 'add', '-A'])
  execFileSync('git', ['-C', repo, 'commit', '-q', '-m', mensaje])
}

describe('verificar.sh', () => {
  it('corre los cuatro en paralelo, resume una línea por comando y guarda el árbol', () => {
    const r = verificar()
    expect(r.codigo).toBe(0)
    expect(r.corridas.sort()).toEqual([
      'lint 4',
      'mapa 4',
      'test 4',
      'typecheck 4',
    ])
    expect(r.salida).toContain('✓ pnpm lint')
    expect(r.salida).toContain('✓ pnpm typecheck')
    expect(r.salida).toContain('✓ pnpm test')
    expect(r.salida).toContain('✓ bash scripts/mapa.sh --check')
    expect(r.salida).toContain('todo verificado')
    expect(recuerdo()).toMatch(/^[0-9a-f]{40}$/)
  })

  it('con el mismo árbol dice «ya verificado» y no corre nada', () => {
    verificar()
    const r = verificar()
    expect(r.codigo).toBe(0)
    expect(r.salida).toContain('ya verificado')
    expect(r.corridas).toEqual([])
  })

  it('un commit que no cambia el árbol (o lo ignorado) no vuelve a correr', () => {
    verificar()
    writeFileSync(join(repo, 'ignorado.txt'), 'x\n')
    expect(verificar().corridas).toEqual([])
    execFileSync('git', [
      '-C',
      repo,
      'commit',
      '-q',
      '--allow-empty',
      '-m',
      'vacío',
    ])
    expect(verificar().corridas).toEqual([])
  })

  it('corre otra vez si cambió un archivo, sin commitear o commiteado', () => {
    verificar()
    writeFileSync(join(repo, 'a.txt'), 'b\n')
    expect(verificar().corridas).toHaveLength(4)
    expect(verificar().corridas).toEqual([])
    execFileSync('git', ['-C', repo, 'commit', '-q', '-am', 'cambio'])
    expect(verificar().corridas).toEqual([])
    writeFileSync(join(repo, 'nuevo.txt'), 'n\n')
    expect(verificar().corridas).toHaveLength(4)
  })

  it('--forzar corre igual aunque el árbol sea el verificado', () => {
    verificar()
    const r = verificar({ args: ['--forzar'] })
    expect(r.codigo).toBe(0)
    expect(r.corridas).toHaveLength(4)
  })

  it('si cae uno sale con 1, muestra su cola, corre los demás y no guarda el árbol', () => {
    const r = verificar({ falla: 'typecheck' })
    expect(r.codigo).toBe(1)
    expect(r.corridas).toHaveLength(4)
    expect(r.salida).toContain('✓ pnpm lint')
    expect(r.salida).toContain('✗ pnpm typecheck: salió con 3')
    expect(r.salida).toContain('motivo-de-typecheck')
    expect(recuerdo()).toBeNull()
    // sin árbol guardado, la siguiente corre otra vez
    expect(verificar().corridas).toHaveLength(4)
  })

  it('una caída borra el árbol guardado antes (con --forzar)', () => {
    verificar()
    expect(recuerdo()).not.toBeNull()
    const r = verificar({ falla: 'mapa', args: ['--forzar'] })
    expect(r.codigo).toBe(1)
    expect(recuerdo()).toBeNull()
  })

  it('un argumento que no conoce es un error de uso', () => {
    const r = verificar({ args: ['--otra'] })
    expect(r.codigo).toBe(2)
    expect(readdirSync(raiz)).not.toContain('corridas')
  })
})

describe('verificar.sh · shellcheck sobre los .sh tocados', () => {
  it('sin .sh tocado no corre shellcheck, no aparece en el resumen y no pide el binario', () => {
    const r = verificar({ sinShellcheck: true })
    expect(r.codigo).toBe(0)
    expect(r.salida).not.toContain('shellcheck')
    expect(r.shellcheck).toEqual([])
  })

  it('una rama con un .sh que tiene un aviso cae y no guarda el árbol', () => {
    execFileSync('git', ['-C', repo, 'checkout', '-q', '-b', 'feat'])
    mkdirSync(join(repo, 'scripts'), { recursive: true })
    writeFileSync(join(repo, 'scripts/malo.sh'), 'AVISO\n')
    commit('feat(kit): agregar un guion con aviso')
    const r = verificar()
    expect(r.codigo).toBe(1)
    expect(r.corridas).toHaveLength(4)
    expect(r.salida).toContain('✗ shellcheck 1 .sh')
    expect(r.salida).toContain('scripts/malo.sh: aviso SC2046')
    expect(r.shellcheck).toEqual(['--', 'scripts/malo.sh'])
    expect(recuerdo('feat')).toBeNull()
  })

  it('un .sh limpio pasa y el resumen lo cuenta', () => {
    execFileSync('git', ['-C', repo, 'checkout', '-q', '-b', 'feat'])
    writeFileSync(join(repo, 'bueno.sh'), 'echo hola\n')
    commit('feat(kit): agregar un guion limpio')
    const r = verificar()
    expect(r.codigo).toBe(0)
    expect(r.salida).toContain('✓ shellcheck 1 .sh')
    expect(r.salida).toContain('todo verificado')
    expect(recuerdo('feat')).toMatch(/^[0-9a-f]{40}$/)
  })

  it('dice que compara contra main cuando no hay origin/main', () => {
    execFileSync('git', ['-C', repo, 'checkout', '-q', '-b', 'feat'])
    writeFileSync(join(repo, 'bueno.sh'), 'echo hola\n')
    commit('feat(kit): agregar un guion limpio')
    const r = verificar()
    expect(r.salida).toContain('contra main (no hay origin/main)')
  })

  it('lo sin commitear cuenta, incluido lo nuevo sin agregar, y un nombre con espacios va intacto', () => {
    writeFileSync(join(repo, 'con espacio.sh'), 'echo hola\n')
    const r = verificar()
    expect(r.codigo).toBe(0)
    expect(r.salida).toContain('✓ shellcheck 1 .sh')
    expect(r.shellcheck).toEqual(['--', 'con espacio.sh'])
  })

  it('un .sh borrado en la rama no se pasa a shellcheck', () => {
    writeFileSync(join(repo, 'viejo.sh'), 'AVISO\n')
    commit('chore(kit): guion viejo')
    execFileSync('git', ['-C', repo, 'checkout', '-q', '-b', 'feat'])
    execFileSync('git', ['-C', repo, 'rm', '-q', 'viejo.sh'])
    commit('chore(kit): quitar el guion viejo')
    const r = verificar()
    expect(r.codigo).toBe(0)
    expect(r.salida).not.toContain('shellcheck')
    expect(r.shellcheck).toEqual([])
  })

  it('sin el binario y con un .sh tocado, esa línea cae con el mensaje y no guarda el árbol', () => {
    execFileSync('git', ['-C', repo, 'checkout', '-q', '-b', 'feat'])
    writeFileSync(join(repo, 'bueno.sh'), 'echo hola\n')
    commit('feat(kit): agregar un guion limpio')
    const r = verificar({ sinShellcheck: true })
    expect(r.codigo).toBe(1)
    expect(r.salida).toContain('✗ shellcheck 1 .sh')
    expect(r.salida).toContain('falta shellcheck (el CI lo corre)')
    expect(recuerdo('feat')).toBeNull()
  })
})
