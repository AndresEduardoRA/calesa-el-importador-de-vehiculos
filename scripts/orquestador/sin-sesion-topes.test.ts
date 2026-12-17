import { describe, expect, it } from 'vitest'
import {
  correr,
  empujado,
  escenario,
  git,
  noSeUne,
  nuevaRaiz,
  unir,
  type Doc,
} from './sin-sesion-banco'

const FICHA = 'src/modules/equipo/CLAUDE.md'
const REGLA = '.claude/rules/ui.md'
const TOPES = 'e2e/soporte/presupuestos.ts'
const ts = (leads: number, comentario = '// medido') =>
  `export const P = {\n  ${comentario}\n  '/leads': ${String(leads)},\n  '/perfil': 440,\n}\n`
const FICHA_REESCRITA: Doc = {
  base: '# Equipo\n\n- larga\n',
  rama: '# Equipo\n\n- corta\n',
  main: '# Equipo\n\n- otra\n',
}

describe('poner_al_dia_sin_sesion: fichas, reglas y topes', () => {
  it('una ficha y una regla donde los dos lados agregan: se unen', () => {
    const raiz = nuevaRaiz()
    const { origin } = escenario(raiz, {
      [FICHA]: {
        base: '# Equipo\n\n- uno\n',
        rama: '# Equipo\n\n- uno\n- de la tarea\n',
        main: '# Equipo\n\n- uno\n- de main\n',
      },
      [REGLA]: {
        base: '# UI\n\n- uno\n',
        rama: '# UI\n\n- uno\n- mía\n',
        main: '# UI\n\n- uno\n- suya\n',
      },
    })
    expect(
      correr(raiz, `poner_al_dia_sin_sesion T1 9; echo "rc=$?"`).stdout,
    ).toContain('rc=0')
    for (const ruta of [FICHA, REGLA]) {
      const doc = empujado(origin, ruta)
      expect(doc).not.toContain('<<<<<<<')
      expect(doc).toMatch(/de la tarea|mía/)
      expect(doc).toMatch(/de main|suya/)
    }
  })

  it('una ficha reescrita por un lado: toma lo de main, suma lo de la rama y empuja', () => {
    const raiz = nuevaRaiz()
    const { origin } = escenario(raiz, { [FICHA]: FICHA_REESCRITA })
    expect(unir(raiz).stdout).toContain('rc=0')
    expect(empujado(origin, FICHA)).not.toContain('<<<<<<<')
  })
})

describe('poner_al_dia_sin_sesion: topes', () => {
  it('dos topes distintos en la misma línea: gana el mayor y la línea es la de main', () => {
    const raiz = nuevaRaiz()
    const { origin, wt } = escenario(raiz, {
      [TOPES]: {
        base: ts(560, '// medido 550'),
        rama: ts(600, '// medido 590'),
        main: ts(580, '// medido 570'),
      },
    })
    // El comentario también difiere pero sólo en números (590 / 570): se queda el de main.
    expect(
      correr(raiz, `poner_al_dia_sin_sesion T1 9; echo "rc=$?"`).stdout,
    ).toContain('rc=0')
    expect(empujado(origin, TOPES)).toBe(ts(600, '// medido 570'))
    expect(git(wt, 'status', '--porcelain')).toBe('')
  })

  it('las cifras de RENDIMIENTO.md: la medida de main y el mayor de los topes', () => {
    const raiz = nuevaRaiz()
    const doc = (medida: string, tope: string) =>
      `# R\n\n- \`/leads/[id]\` ${medida} / ${tope} · \`/vehiculos/[id]\` 546,2 / 550\n`
    const { origin } = escenario(raiz, {
      'docs/RENDIMIENTO.md': {
        base: doc('602,9', '610'),
        rama: doc('611,0', '620'),
        main: doc('604,1', '610'),
      },
    })
    expect(
      correr(raiz, `poner_al_dia_sin_sesion T1 9; echo "rc=$?"`).stdout,
    ).toContain('rc=0')
    expect(empujado(origin, 'docs/RENDIMIENTO.md')).toBe(doc('604,1', '620'))
  })

  it('un tope que baja en un lado: no une y va la sesión', () => {
    const raiz = nuevaRaiz()
    const { origin, wt } = escenario(raiz, {
      [TOPES]: { base: ts(560), rama: ts(540), main: ts(580) },
    })
    noSeUne(
      raiz,
      origin,
      wt,
      `${TOPES}: un lado reescribió líneas y los topes no se unen: un tope baja`,
    )
  })

  it('un lado cambia algo más que números en los topes: no une', () => {
    const raiz = nuevaRaiz()
    const { origin, wt } = escenario(raiz, {
      [TOPES]: {
        base: ts(560),
        rama: ts(600, '// con el modal nuevo'),
        main: ts(580, '// con Artes'),
      },
    })
    noSeUne(
      raiz,
      origin,
      wt,
      `${TOPES}: un lado reescribió líneas y los topes no se unen: un lado cambió algo más que números`,
    )
  })

  it('topes y una ficha reescrita en el mismo choque: si el mapa cae, no une ninguno', () => {
    const raiz = nuevaRaiz()
    const { origin, wt } = escenario(raiz, {
      [TOPES]: { base: ts(560), rama: ts(600), main: ts(580) },
      [FICHA]: FICHA_REESCRITA,
    })
    const antes = git(origin, 'rev-parse', 'feat/x')
    expect(unir(raiz, false).stdout).toContain('rc=1')
    expect(git(origin, 'rev-parse', 'feat/x')).toBe(antes)
    expect(git(wt, 'status', '--porcelain')).toBe('')
  })
})
