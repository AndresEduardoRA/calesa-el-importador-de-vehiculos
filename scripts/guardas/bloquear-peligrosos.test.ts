import { execFileSync, spawnSync } from 'node:child_process'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  BLOQUEA,
  CON_DEPENDENCIAS,
  EN_UN_CARRIL,
  PASA,
} from './bloquear-peligrosos.casos'
import {
  BLOQUEA_ESPERAS,
  PASA_ESPERAS,
  type CasoDeEspera,
} from './bloquear-esperas.casos'
import { BLOQUEA_SECRETOS, PASA_SECRETOS } from './bloquear-secretos.casos'

// `bloquear-peligrosos.sh` es el hook PreToolUse de Bash: lo irreversible, lo de afuera, las dependencias y saltarse el candado de
// la base se rechazan siempre; una etiqueta nueva sí se empuja.
// Se prueba con el hook de verdad: una tabla de comandos → bloquea (exit 2 y el motivo por stderr) / pasa (exit 0), con repos de
// git temporales para la rama del push (el patrón de `scripts/ci-cambios.test.ts`).
const HOOK = resolve('.claude/hooks/bloquear-peligrosos.sh')

let raiz = ''
let enMain = ''
let enOtra = ''
let enCarril = ''

function git(cwd: string, ...args: string[]) {
  execFileSync(
    'git',
    ['-c', 'user.name=t', '-c', 'user.email=t@ejemplo.test', ...args],
    { cwd },
  )
}

function repo(nombre: string, rama: string): string {
  const dir = join(raiz, nombre)
  mkdirSync(dir)
  git(dir, 'init', '-q', '-b', 'main')
  writeFileSync(join(dir, 'README.md'), 'x\n')
  git(dir, 'add', '.')
  git(dir, 'commit', '-q', '-m', 'inicio')
  if (rama !== 'main') {
    git(dir, 'checkout', '-q', '-b', rama)
  }
  return dir
}

// `permite`: el ORQ_PERMITE del entorno del hook, el que el orquestador le da al proceso `claude` de una tarea; `hook`: otra copia
// del hook; `herramienta` y `segundoPlano`: Bash o Monitor, y si el Bash va con `run_in_background` (bloquear-esperas.sh).
function correr(
  command: string,
  opciones: {
    cwd?: string
    hook?: string
    agente?: string
    permite?: string
    herramienta?: string
    segundoPlano?: boolean
  } = {},
) {
  const r = spawnSync('bash', [opciones.hook ?? HOOK], {
    input: JSON.stringify({
      tool_name: opciones.herramienta ?? 'Bash',
      tool_input: {
        command,
        ...(opciones.segundoPlano === undefined
          ? {}
          : { run_in_background: opciones.segundoPlano }),
      },
      cwd: opciones.cwd ?? enMain,
      ...(opciones.agente ? { agent_type: opciones.agente } : {}),
    }),
    encoding: 'utf8',
    env: {
      NODE_ENV: 'test',
      PATH: process.env['PATH'] ?? '',
      ...(opciones.permite === undefined
        ? {}
        : { ORQ_PERMITE: opciones.permite }),
    },
  })
  return { estado: r.status, motivo: r.stderr }
}

beforeAll(() => {
  raiz = mkdtempSync(join(tmpdir(), 'bloquear-peligrosos-'))
  enMain = repo('en-main', 'main')
  enOtra = repo('en-otra', 'otra')
  // Un carril: un worktree de en-main con su `.env.carril` (scripts/worktree/preparar.sh).
  enCarril = join(raiz, 'en-carril')
  git(enMain, 'worktree', 'add', '-q', '-b', 'carril-a', enCarril)
  writeFileSync(
    join(enCarril, '.env.carril'),
    'CARRIL=a\nSUPABASE_PROJECT_ID=cli-ip-crm-a\nSUPABASE_DB_PORT=54442\n',
  )
})

afterAll(() => {
  rmSync(raiz, { recursive: true, force: true })
})

describe('bloquear-peligrosos.sh', () => {
  it.each(BLOQUEA)('bloquea: %s', (comando) => {
    const real = comando.replace('ENOTRA', enOtra).replace('ENMAIN', enMain)
    const { estado, motivo } = correr(real)
    expect({ estado, motivo: motivo.trim().length > 0 }).toEqual({
      estado: 2,
      motivo: true,
    })
  })

  it.each(PASA)('deja pasar: %s', (comando) => {
    const real = comando.replace('ENOTRA', enOtra).replace('ENMAIN', enMain)
    expect(correr(real).estado).toBe(0)
  })

  it('sin comando (otra herramienta, JSON raro, nada) no hace nada', () => {
    for (const entrada of ['{}', '{"tool_input":{}}', 'no es json', '']) {
      const r = spawnSync('bash', [HOOK], { input: entrada, encoding: 'utf8' })
      expect(r.status, entrada).toBe(0)
    }
  })
})

// Ni la clave de la app del orquestador ni el token de GitHub se leen o se imprimen (bloquear-secretos.sh, de calesa-app).
describe('los secretos de GitHub', () => {
  it.each(BLOQUEA_SECRETOS)('bloquea: %s', (comando) => {
    const { estado, motivo } = correr(comando, { cwd: enOtra })
    expect({
      estado,
      motivo: /clave de la app|token de GitHub/.test(motivo),
    }).toEqual({ estado: 2, motivo: true })
  })

  it.each(PASA_SECRETOS)('deja pasar: %s', (comando) => {
    expect(correr(comando, { cwd: enOtra }).estado).toBe(0)
  })

  it('sin bloquear-secretos.sh al lado, el hook bloquea todo', () => {
    const suelto = join(raiz, 'hook-sin-secretos')
    mkdirSync(suelto)
    for (const f of ['bloquear-peligrosos.sh', 'bloquear-esperas.sh']) {
      copyFileSync(resolve('.claude/hooks', f), join(suelto, f))
    }
    const { estado, motivo } = correr('git status', {
      hook: join(suelto, 'bloquear-peligrosos.sh'),
    })
    expect(estado).toBe(2)
    expect(motivo).toContain('bloquear-secretos.sh')
  })
})

// Esperar un proceso largo sondeándolo paga un turno con todo el contexto en cada vuelta: se lanza con `run_in_background` y se espera
// el aviso (bloquear-esperas.sh, de calesa-app).
describe('las esperas que sondean', () => {
  const correrEspera = (c: CasoDeEspera) =>
    correr(c.comando, {
      cwd: enOtra,
      ...(c.herramienta ? { herramienta: c.herramienta } : {}),
      ...(c.segundoPlano === undefined ? {} : { segundoPlano: c.segundoPlano }),
    })

  it.each(BLOQUEA_ESPERAS)('bloquea: $herramienta $comando', (caso) => {
    const { estado, motivo } = correrEspera(caso)
    expect({ estado, motivo: motivo.includes('run_in_background') }).toEqual({
      estado: 2,
      motivo: true,
    })
  })

  it.each(PASA_ESPERAS)('deja pasar: $herramienta $comando', (caso) => {
    expect(correrEspera(caso).estado).toBe(0)
  })

  it('sin bloquear-esperas.sh al lado, el hook bloquea todo', () => {
    const suelto = join(raiz, 'hook-sin-esperas')
    mkdirSync(suelto)
    for (const f of ['bloquear-peligrosos.sh', 'bloquear-secretos.sh']) {
      copyFileSync(resolve('.claude/hooks', f), join(suelto, f))
    }
    const { estado, motivo } = correr('git status', {
      hook: join(suelto, 'bloquear-peligrosos.sh'),
    })
    expect(estado).toBe(2)
    expect(motivo).toContain('bloquear-esperas.sh')
  })
})

// ip: en un carril, lo que usa su stack corre con el candado; en la principal (en-main, sin `.env.carril`), nunca.
describe('supabase en un carril', () => {
  it.each(EN_UN_CARRIL.PASA)('deja pasar en el carril: %s', (comando) => {
    const r = correr(comando, { cwd: enCarril })
    expect(r.estado, r.motivo).toBe(0)
  })

  it.each(EN_UN_CARRIL.BLOQUEA)('bloquea en el carril: %s', (comando) => {
    const { estado, motivo } = correr(comando, { cwd: enCarril })
    expect({ estado, motivo: motivo.trim().length > 0 }).toEqual({
      estado: 2,
      motivo: true,
    })
  })

  it.each(EN_UN_CARRIL.PASA.filter((c) => c.includes('supabase')))(
    'lo mismo en la principal se bloquea: %s',
    (comando) => {
      expect(correr(comando, { cwd: enMain }).estado).toBe(2)
    },
  )

  it('un `.env.carril` en la principal (no es un worktree) no la vuelve un carril', () => {
    writeFileSync(
      join(enMain, '.env.carril'),
      'SUPABASE_PROJECT_ID=cli-ip-crm-a\nSUPABASE_DB_PORT=54442\n',
    )
    try {
      expect(
        correr('bash scripts/candado.sh db -- supabase db reset', {
          cwd: enMain,
        }).estado,
      ).toBe(2)
    } finally {
      rmSync(join(enMain, '.env.carril'))
    }
  })
})

// La tarea de dependencias corre con ORQ_PERMITE=dependencias: `pnpm update` dentro de los rangos y `pnpm dedupe`, nada más.
describe('con permite: dependencias (ORQ_PERMITE)', () => {
  it.each(CON_DEPENDENCIAS.PASA)('deja pasar: %s', (comando) => {
    expect(correr(comando, { permite: 'dependencias' }).estado).toBe(0)
  })

  it.each(CON_DEPENDENCIAS.BLOQUEA)('sigue bloqueando: %s', (comando) => {
    const { estado, motivo } = correr(comando, { permite: 'dependencias' })
    expect({ estado, motivo: motivo.trim().length > 0 }).toEqual({
      estado: 2,
      motivo: true,
    })
  })

  it('otro permiso, o uno vacío, no lo da; en una lista con comas, sí', () => {
    expect(correr('pnpm update', { permite: 'otra' }).estado).toBe(2)
    expect(correr('pnpm update', { permite: '' }).estado).toBe(2)
    expect(correr('pnpm dedupe', { permite: 'otra' }).estado).toBe(2)
    expect(correr('pnpm update', { permite: 'otra,dependencias' }).estado).toBe(
      0,
    )
  })

  it('el permiso es el del entorno del hook: escrito en el comando no cuenta', () => {
    expect(correr('ORQ_PERMITE=dependencias pnpm update').estado).toBe(2)
    expect(correr('env ORQ_PERMITE=dependencias pnpm dedupe').estado).toBe(2)
  })
})

// Una sesión empuja sólo la rama en la que está; main avanza al integrarse el PR (docs/FLUJO.md).
describe('la rama del push', () => {
  it('un push sin rama sale de la rama del cwd: otra pasa, main no', () => {
    expect(correr('git push', { cwd: enOtra }).estado).toBe(0)
    expect(correr('git push origin', { cwd: enOtra }).estado).toBe(0)
    expect(correr('git push origin HEAD', { cwd: enOtra }).estado).toBe(0)
    expect(correr('git push', { cwd: enMain }).estado).toBe(2)
    expect(correr('git push origin HEAD', { cwd: enMain }).estado).toBe(2)
  })

  it('`git -C <carpeta>` manda sobre el cwd, también con una carpeta relativa', () => {
    expect(correr(`git -C ${enOtra} push`, { cwd: enMain }).estado).toBe(0)
    expect(correr(`git -C ${enMain} push`, { cwd: enOtra }).estado).toBe(2)
    expect(correr('git -C ../en-otra push', { cwd: enMain }).estado).toBe(0)
    expect(correr('git -C ../en-main push', { cwd: enOtra }).estado).toBe(2)
  })

  it('main nunca, ni nombrada desde otra rama; y sólo la rama propia', () => {
    expect(correr('git push origin main', { cwd: enOtra }).estado).toBe(2)
    expect(correr('git push origin otra', { cwd: enOtra }).estado).toBe(0)
    expect(correr('git push origin tercera', { cwd: enOtra }).estado).toBe(2)
  })

  it('un push junto a un `cd` se rechaza: el hook no ve en qué rama queda', () => {
    expect(correr('cd ../en-otra && git push', { cwd: enMain }).estado).toBe(2)
    expect(
      correr('cd ../en-otra && git push origin otra', { cwd: enOtra }).estado,
    ).toBe(2)
  })
})

// El revisor lee: su Bash pasa por `solo-lectura.sh` desde settings (los hooks de su frontmatter no corren con la carpeta sin confiar).
describe('el Bash del revisor', () => {
  it.each([
    'touch x',
    'git commit -m x',
    'echo hola > a.txt',
    'rm -f a.txt',
    'pnpm lint',
  ])('no corre: %s', (comando) => {
    expect(correr(comando, { agente: 'revisor' }).estado).toBe(2)
  })

  it.each([
    'git diff',
    'git log --oneline -3',
    'grep -rn flujo docs/',
    'cat package.json',
  ])('sí lee: %s', (comando) => {
    expect(correr(comando, { agente: 'revisor' }).estado).toBe(0)
  })

  it('otro agente, o la sesión principal, no pasa por la sola lectura', () => {
    expect(correr('touch x', { agente: 'general-purpose' }).estado).toBe(0)
    expect(correr('touch x').estado).toBe(0)
  })
})
