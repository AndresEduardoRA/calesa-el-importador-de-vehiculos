import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  correr,
  empujado,
  escenario,
  git,
  leer,
  nuevaRaiz,
  type Doc,
  unir,
} from './sin-sesion-banco'

describe('motivo de un job: log_del_job', () => {
  it('lee el log del job caído, no el de toda la corrida', () => {
    const raiz = nuevaRaiz()
    writeFileSync(join(raiz, 'gh/log-job-4'), 'lo del job\n')
    writeFileSync(join(raiz, 'gh/log-9'), 'lo del agregador\n')
    expect(correr(raiz, 'log_del_job 4 9').stdout).toBe('lo del job\n')
    expect(correr(raiz, "log_del_job '' 9").stdout).toBe('lo del agregador\n')
  })
})

const PENDIENTES: Doc = {
  base: '# Pendientes\n\n- uno\n',
  rama: '# Pendientes\n\n- uno\n- de la tarea\n',
  main: '# Pendientes\n\n- uno\n- de main\n',
}

describe('poner_al_dia_sin_sesion', () => {
  it('los dos lados agregan al final de la misma sección: une, commitea y empuja', () => {
    const raiz = nuevaRaiz()
    const { origin, wt } = escenario(raiz, { 'docs/PENDIENTES.md': PENDIENTES })
    const r = correr(raiz, `poner_al_dia_sin_sesion T1 9; echo "rc=$?"`)
    expect(r.stdout).toContain('rc=0')
    const doc = empujado(origin, 'docs/PENDIENTES.md')
    expect(doc).toContain('- de la tarea')
    expect(doc).toContain('- de main')
    expect(doc).not.toContain('<<<<<<<')
    expect(git(wt, 'status', '--porcelain')).toBe('')
    expect(leer(join(raiz, 'est/log'))).toContain(
      'los archivos que chocaban (docs/PENDIENTES.md) unidos',
    )
  })

  it('un doc nuevo en los dos lados (base vacía): se une', () => {
    const raiz = nuevaRaiz()
    const { origin } = escenario(raiz, {
      'docs/NUEVO.md': {
        base: '',
        rama: '- de la tarea\n',
        main: '- de main\n',
      },
    })
    expect(
      correr(raiz, `poner_al_dia_sin_sesion T1 9; echo "rc=$?"`).stdout,
    ).toContain('rc=0')
    const doc = empujado(origin, 'docs/NUEVO.md')
    expect(doc).toContain('- de la tarea')
    expect(doc).toContain('- de main')
    expect(doc).not.toContain('<<<<<<<')
  })
})

const topes = (n: number) =>
  `export const P = {\n  '/leads': ${String(n)},\n}\n`
const TOPE_QUE_BAJA: Doc = {
  base: topes(560),
  rama: topes(540),
  main: topes(580),
}

describe('poner_al_dia_sin_sesion: un lado reescribió líneas', () => {
  it('la misma línea con textos distintos: se toma la de main, se suma la de la rama y empuja', () => {
    const raiz = nuevaRaiz()
    const { origin } = escenario(raiz, {
      'docs/PENDIENTES.md': {
        base: '# Pendientes\n\n- uno largo\n- dos\n',
        rama: '# Pendientes\n\n- uno corto\n- dos\n',
        main: '# Pendientes\n\n- uno distinto\n- dos\n',
      },
    })
    expect(unir(raiz).stdout).toContain('rc=0')
    expect(empujado(origin, 'docs/PENDIENTES.md')).toBe(
      '# Pendientes\n\n- uno distinto\n- uno corto\n- dos\n',
    )
  })

  it('la rama comprime y main agrega: lo de main más lo nuevo de la rama, sin duplicar lo que ya está', () => {
    const raiz = nuevaRaiz()
    const { origin } = escenario(raiz, {
      'docs/PENDIENTES.md': {
        base: '# P\n\n- a: larga\n- b: larga\n',
        rama: '# P\n\n- a: corta\n- b: larga\n- e: de la rama\n- c: nueva\n',
        main: '# P\n\n- a: larga\n- b: larga\n- c: nueva\n- d: nueva\n',
      },
    })
    expect(unir(raiz).stdout).toContain('rc=0')
    const doc = empujado(origin, 'docs/PENDIENTES.md')
    expect(doc.match(/- c: nueva/g)).toHaveLength(1)
    expect(doc).toContain('- d: nueva')
    expect(doc).toContain('- a: corta')
    expect(doc).toContain('- e: de la rama')
    expect(doc).not.toContain('<<<<<<<')
  })

  it('el choque de una ficha de módulo (el de T925 sobre repuestos): conserva las dos reglas y empuja', () => {
    const raiz = nuevaRaiz()
    const cabeza = '# repuestos\n\n## Reglas\n\n'
    const ruta = 'src/modules/repuestos/CLAUDE.md'
    const { origin, wt } = escenario(raiz, {
      [ruta]: {
        base: `${cabeza}- el ítem se edita en un panel con su historial completo y su alta rápida\n- la compra se cierra con su comprobante\n`,
        rama: `${cabeza}- el ítem se edita en un panel\n- la compra se cierra con su comprobante y su pago\n- el alta lleva la regla de T925\n`,
        main: `${cabeza}- el ítem se edita en un panel con su historial completo y su alta rápida\n- la compra se cierra con su comprobante\n- la regla de T929\n`,
      },
    })
    expect(unir(raiz).stdout).toContain('rc=0')
    const doc = empujado(origin, ruta)
    expect(doc).toContain('- la regla de T929')
    expect(doc).toContain('- el alta lleva la regla de T925')
    expect(doc).not.toContain('<<<<<<<')
    expect(git(wt, 'status', '--porcelain')).toBe('')
    expect(leer(join(raiz, 'est/log'))).toContain(
      'lo de main y lo nuevo de la rama',
    )
  })

  it('si mapa.sh --check cae tras tomar lo de main: no empuja y va la sesión', () => {
    const raiz = nuevaRaiz()
    const { origin, wt } = escenario(raiz, {
      'docs/PENDIENTES.md': {
        base: '# P\n\n- uno largo\n',
        rama: '# P\n\n- uno corto\n',
        main: '# P\n\n- uno distinto\n',
      },
    })
    const antes = git(origin, 'rev-parse', 'feat/x')
    expect(unir(raiz, false).stdout).toContain('rc=1')
    expect(git(origin, 'rev-parse', 'feat/x')).toBe(antes)
    expect(git(wt, 'status', '--porcelain')).toBe('')
    expect(leer(join(raiz, 'est/log'))).toContain('no pasa mapa.sh --check')
  })

  it('varios docs, uno unible y otro no: no une ninguno', () => {
    const raiz = nuevaRaiz()
    const { origin, wt } = escenario(raiz, {
      'docs/PENDIENTES.md': PENDIENTES,
      'e2e/soporte/presupuestos.ts': TOPE_QUE_BAJA,
    })
    const antes = git(origin, 'rev-parse', 'feat/x')
    expect(unir(raiz).stdout).toContain('rc=1')
    expect(git(origin, 'rev-parse', 'feat/x')).toBe(antes)
    expect(git(wt, 'status', '--porcelain')).toBe('')
  })
})

describe('poner_al_dia_sin_sesion: lo que no une', () => {
  it('choque también en código: deja el worktree como estaba y va la sesión', () => {
    const raiz = nuevaRaiz()
    const { origin, wt } = escenario(
      raiz,
      { 'docs/PENDIENTES.md': PENDIENTES },
      true,
    )
    const antes = git(origin, 'rev-parse', 'feat/x')
    const r = correr(raiz, `poner_al_dia_sin_sesion T1 9; echo "rc=$?"`)
    expect(r.stdout).toContain('rc=1')
    expect(git(origin, 'rev-parse', 'feat/x')).toBe(antes)
    expect(git(wt, 'status', '--porcelain')).toBe('')
  })
})

describe('migraciones_tras_main', () => {
  const M = 'supabase/migrations'

  // main con la base; la rama con dos migraciones propias; main que después integra `deMain` (o nada).
  function escenario(raiz: string, deMain: string | null) {
    const origin = join(raiz, 'origin.git')
    const otro = join(raiz, 'otro')
    const wt = join(raiz, 'wts', 'T1')
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin])
    execFileSync('git', ['clone', '-q', origin, otro])
    mkdirSync(join(otro, M), { recursive: true })
    writeFileSync(join(otro, M, '20261117104552_base.sql'), 'select 1;\n')
    git(otro, 'add', '.')
    git(otro, 'commit', '-q', '-m', 'inicio')
    git(otro, 'push', '-q', 'origin', 'main')
    execFileSync('git', ['clone', '-q', origin, wt])
    git(wt, 'config', 'user.name', 't')
    git(wt, 'config', 'user.email', 't@ejemplo.test')
    git(wt, 'switch', '-q', '-c', 'feat/x')
    writeFileSync(join(wt, M, '20261118100000_mia.sql'), 'select 2;\n')
    writeFileSync(join(wt, M, '20261118100005_otra.sql'), 'select 3;\n')
    git(wt, 'add', '.')
    git(wt, 'commit', '-q', '-m', 'tarea')
    git(wt, 'push', '-q', '-u', 'origin', 'feat/x')
    if (deMain) {
      writeFileSync(join(otro, M, deMain), 'select 4;\n')
      git(otro, 'add', '.')
      git(otro, 'commit', '-q', '-m', 'main integra otra migración')
      git(otro, 'push', '-q', 'origin', 'main')
    }
    writeFileSync(join(raiz, 'cola/T1.md'), '---\nid: T1\nrama: feat/x\n---\n')
    return { origin, wt }
  }
  const enLaRama = (origin: string) =>
    git(origin, 'ls-tree', '--name-only', 'feat/x', `${M}/`)
      .split('\n')
      .filter(Boolean)
      .map((r) => r.replace(`${M}/`, ''))

  it('main integró una más nueva: merge y las de la rama después, en su orden, empujadas', () => {
    const raiz = nuevaRaiz()
    // Una de main «del futuro»: las renombradas salen un segundo después de ella (el reloj de esta máquina queda atrás).
    const { origin, wt } = escenario(raiz, '20991231000000_de_main.sql')
    const r = correr(raiz, `migraciones_tras_main T1 9; echo "rc=$?"`)
    expect(r.stdout).toContain('rc=0')
    expect(enLaRama(origin)).toEqual([
      '20261117104552_base.sql',
      '20991231000000_de_main.sql',
      '20991231000001_mia.sql',
      '20991231000002_otra.sql',
    ])
    expect(git(origin, 'log', '-1', '--format=%s', 'feat/x').trim()).toBe(
      'chore(db): llevar las migraciones de la rama después de las de main',
    )
    expect(git(wt, 'status', '--porcelain')).toBe('')
    expect(leer(join(raiz, 'est/log'))).toContain(
      '2 migraciones renombradas después de las de main',
    )
  })

  it('las de la rama ya van después: no toca nada y sigue lo de siempre', () => {
    const raiz = nuevaRaiz()
    const { origin } = escenario(raiz, '20261118090000_anterior.sql')
    const antes = git(origin, 'rev-parse', 'feat/x')
    expect(
      correr(raiz, `migraciones_tras_main T1 9; echo "rc=$?"`).stdout,
    ).toContain('rc=1')
    expect(git(origin, 'rev-parse', 'feat/x')).toBe(antes)
  })

  it('sin migraciones nuevas en main: no toca nada', () => {
    const raiz = nuevaRaiz()
    const { origin } = escenario(raiz, null)
    const antes = git(origin, 'rev-parse', 'feat/x')
    expect(
      correr(raiz, `migraciones_tras_main T1 9; echo "rc=$?"`).stdout,
    ).toContain('rc=1')
    expect(git(origin, 'rev-parse', 'feat/x')).toBe(antes)
  })
})
