import { expect, it } from 'vitest'
import { conDosEnRojo, terminar, urgentes } from './prueba/ajeno'
import { TIEMPO } from './prueba/escenario'

// Un e2e que cae también en main (ajeno-de-main.sh, README.md › «Un rojo ajeno en main»), con el gh falso (prueba/escenario.ts): una
// sesión de arreglo que termina en AJENO crea una sola tarea urgente, la tarea queda esperando y, al integrarse la urgente, se pone al
// día con main sin abrir otra sesión si tiene su worktree limpio; si no, va la sesión de arreglo (nunca `update-branch`).
const SPEC = 'e2e/menu-de-la-fila.spec.ts'
const AJENO = `RESULTADO: AJENO — ${SPEC}:281 [movil] — cae igual sobre origin/main; la rama no lo toca`

it(
  'ajeno › una sesión que termina en AJENO crea una sola urgente para dos tareas con el mismo spec, y ellas esperan',
  () => {
    const t = conDosEnRojo()
    expect(terminar(t, 'T7', AJENO).estado).toBe(0)
    const [u] = urgentes(t)
    expect(urgentes(t)).toHaveLength(1)
    expect(u?.title).toBe(`dejar verde ${SPEC}:281 en main`)
    expect(u?.labels).toEqual(expect.arrayContaining(['cola', 'cola:urgente']))
    expect(u?.body).toContain('rama: fix/e2e-main-menu-de-la-fila-281')
    expect(u?.body).toContain('cierre: verificar')
    expect(u?.body).toContain('cae igual sobre origin/main; la rama no lo toca')
    const m = `T${String(u?.number)}`
    // La que lo encontró queda esperando al CI con su espera anotada, sin gastar el intento de arreglo.
    expect(t.est('T7', 'estado')).toBe('esperando_ci')
    expect(t.est('T7', 'espera_a')).toBe(m)
    expect(t.est('T7', 'arreglos')).toBe('0')
    expect(t.log()).toContain(`T7 espera a ${m} (e2e roto en main: ${SPEC})`)

    // La segunda tarea con el mismo spec espera a la misma urgente: no hay otro issue.
    expect(
      terminar(t, 'T8', AJENO.replace('[movil]', '[chromium]')).estado,
    ).toBe(0)
    expect(urgentes(t)).toHaveLength(1)
    expect(t.est('T8', 'espera_a')).toBe(m)

    // El espejo sube el `depende` al issue de cada una y `plan` dice a quién esperan.
    t.orq('espejo')
    expect(t.spec(t.cola().find((f) => f.startsWith('T7-'))!)).toContain(
      `depende: ${m}`,
    )
    expect(t.gh().issues[7]?.body).toContain(`depende: ${m}`)
    expect(t.orq('plan').salida).toContain(
      `T7  esperando_ci · espera a ${m} (e2e roto en main: ${SPEC}:281; ${m} está pendiente)`,
    )
  },
  TIEMPO,
)

it(
  'ajeno › mientras la urgente no se integra el rojo no abre sesión; al integrarse, sin worktree limpio, va la sesión de arreglo y nunca update-branch',
  () => {
    const t = conDosEnRojo()
    terminar(t, 'T7', AJENO)
    const m = t.est('T7', 'espera_a')

    // Rojo de «Listo» con la urgente sin integrar: sigue esperando (nada de por_arreglar ni de un arreglo gastado).
    t.orq('vigilar')
    expect(t.est('T7', 'estado')).toBe('esperando_ci')
    expect(t.est('T7', 'arreglos')).toBe('0')
    expect(t.est('T8', 'estado')).toBe('corriendo')

    // Una urgente trabada: sigue esperando y `plan` lo dice.
    t.ponerEst(m, 'estado', 'trabada')
    t.orq('vigilar')
    expect(t.est('T7', 'estado')).toBe('esperando_ci')
    expect(t.orq('plan').salida).toContain(`${m} está trabada`)

    // La urgente se integra: sin worktree limpio no hay merge sin sesión (ni update-branch por la API); sigue el camino de siempre,
    // la sesión de arreglo, que trae main.
    t.ponerEst(m, 'estado', 'integrado')
    t.orq('vigilar')
    expect(
      t.llamadas().some((l) => l.args.some((a) => a.includes('update-branch'))),
    ).toBe(false)
    expect(t.gh().prs['Cuenta/tienda-app']?.[0]?.sha).toBe('aaa')
    expect(t.est('T7', 'espera_a')).toBe('')
    expect(t.est('T7', 'estado')).toBe('por_arreglar')
    expect(t.est('T7', 'arreglos')).toBe('1')
    expect(t.log()).toContain(
      `T7: ${m} integrada pero no pude poner al día el PR #70 sin sesión`,
    )
  },
  TIEMPO,
)

it(
  'ajeno › un spec que ya arregla otra tarea viva (la de la noche, la de main en rojo) se espera sin crear otra',
  () => {
    const t = conDosEnRojo()
    t.issue(
      9,
      `\`\`\`yaml\ntitulo: dejar verde el e2e de main\nrama: fix/main-en-rojo-abc1234\ncierre: verificar\n\`\`\`\n\n## Objetivo\n\n- ${SPEC}:281 [movil]\n`,
      ['cola', 'cola:urgente'],
    )
    t.orq('espejo')
    expect(terminar(t, 'T7', AJENO).estado).toBe(0)
    expect(t.est('T7', 'espera_a')).toBe('T9')
    expect(urgentes(t)).toHaveLength(1)
  },
  TIEMPO,
)

it(
  'ajeno › sin red al crear la urgente la tarea queda esperando y la vuelta siguiente la crea',
  () => {
    const t = conDosEnRojo()
    t.cambiarGh((g) => {
      g.sinRed = true
    })
    expect(terminar(t, 'T7', AJENO).estado).toBe(0)
    expect(t.est('T7', 'estado')).toBe('esperando_ci')
    expect(t.est('T7', 'espera_a')).toBe('')
    expect(t.est('T7', 'ajeno_spec')).toBe(`${SPEC}:281`)
    expect(urgentes(t)).toHaveLength(0)

    t.cambiarGh((g) => {
      g.sinRed = false
    })
    t.orq('vigilar')
    expect(urgentes(t)).toHaveLength(1)
    expect(t.est('T7', 'espera_a')).toBe(`T${String(urgentes(t)[0]?.number)}`)
    expect(t.est('T7', 'estado')).toBe('esperando_ci')
  },
  TIEMPO,
)

it(
  'ajeno › un AJENO sin spec y línea válidos, o fuera de un arreglo, se trata como trabada',
  () => {
    const t = conDosEnRojo()
    terminar(t, 'T7', 'RESULTADO: AJENO — el menú de la fila — cae en main')
    expect(t.est('T7', 'estado')).toBe('trabada')
    expect(t.est('T7', 'trabada.md')).toContain('sin «<spec>:<línea>» válido')
    expect(t.log()).toContain('T7 trabada')
    expect(urgentes(t)).toHaveLength(0)

    const fuera = t.funciones(
      `ID=T8; PREVIO=por_retomar; RAMA=x; WT=/no-existe; RESULTADO_TEXTO='${AJENO}'; token_gh; despues_de_la_sesion`,
    )
    expect(fuera.estado).toBe(0)
    expect(t.est('T8', 'estado')).toBe('trabada')
    expect(urgentes(t)).toHaveLength(0)
  },
  TIEMPO,
)

it(
  'ajeno › una tarea no espera más de MAX_AJENOS veces: a la siguiente, trabada',
  () => {
    const t = conDosEnRojo()
    t.ponerEst('T7', 'ajenos', '3')
    terminar(t, 'T7', AJENO)
    expect(t.est('T7', 'estado')).toBe('trabada')
    expect(urgentes(t)).toHaveLength(0)
  },
  TIEMPO,
)

// Una urgente por spec, no por línea (T700 y T696, 2026-11-30: el mismo spec en las líneas 111 y 124 abrió dos urgentes y la segunda se
// trabó sin nada que arreglar).
it(
  'ajeno › el mismo spec en otra línea espera a la misma urgente y le suma la línea en un comentario',
  () => {
    const t = conDosEnRojo()
    terminar(t, 'T7', AJENO.replace(':281', ':124'))
    const [u] = urgentes(t)
    const m = `T${String(u?.number)}`
    expect(u?.body).toContain('rama: fix/e2e-main-menu-de-la-fila-124')

    terminar(
      t,
      'T8',
      AJENO.replace(':281', ':111').replace('[movil]', '[chromium]'),
    )
    expect(urgentes(t)).toHaveLength(1)
    expect(t.est('T8', 'espera_a')).toBe(m)
    expect(t.est('T8', 'estado')).toBe('esperando_ci')
    expect(t.log()).toContain(`T8 espera a ${m} (e2e roto en main: ${SPEC}`)
    // La línea nueva queda en la evidencia de la urgente viva, para que la arregle también.
    const comentarios =
      t.gh().issues[Number(m.slice(1))]?.comentarios.map((c) => c.body) ?? []
    expect(comentarios.filter((c) => c.includes(`${SPEC}:111`))).toHaveLength(1)
    expect(comentarios.join('\n')).toContain(
      'cae igual sobre origin/main; la rama no lo toca',
    )

    // Una tercera tarea con la misma línea no repite el comentario, y la línea del cuerpo no pide otro.
    t.ponerEst('T7', 'ajenos', '0')
    terminar(t, 'T7', AJENO.replace(':281', ':111'))
    expect(urgentes(t)).toHaveLength(1)
    const despues =
      t.gh().issues[Number(m.slice(1))]?.comentarios.map((c) => c.body) ?? []
    expect(despues.filter((c) => c.includes(`${SPEC}:111`))).toHaveLength(1)
  },
  TIEMPO,
)

it(
  'ajeno › otro spec no cuenta como el mismo, y una urgente ya integrada con la línea nueva en rojo crea otra',
  () => {
    const t = conDosEnRojo()
    terminar(t, 'T7', AJENO.replace(':281', ':124'))
    const m = `T${String(urgentes(t)[0]?.number)}`

    // Un spec que sólo comparte el comienzo del nombre no es el mismo.
    terminar(t, 'T8', AJENO.replace('menu-de-la-fila', 'menu-de-la-fila-extra'))
    expect(urgentes(t)).toHaveLength(2)
    expect(t.est('T8', 'espera_a')).not.toBe(m)

    // La urgente se integró y la línea nueva sigue cayendo en main: va otra (la rama lleva la línea nueva).
    t.ponerEst(m, 'estado', 'integrado')
    t.ponerEst('T8', 'ajenos', '0')
    t.ponerEst('T8', 'estado', 'corriendo')
    t.ponerEst('T8', 'previo', 'por_arreglar')
    t.ponerEst('T8', 'espera_a', '')
    terminar(t, 'T8', AJENO.replace(':281', ':300'))
    const nueva = urgentes(t).find((i) =>
      i.body.includes('rama: fix/e2e-main-menu-de-la-fila-300'),
    )
    expect(nueva).toBeDefined()
    expect(t.est('T8', 'espera_a')).toBe(`T${String(nueva?.number)}`)
  },
  TIEMPO,
)

// Una urgente de main que llega cuando ya no hay nada que arreglar: `RESULTADO: SIN_CAMBIOS` la omite sola.
const SIN_CAMBIOS = (u: string, linea: string) =>
  `ID=${u}; PREVIO=por_correr; RAMA=fix/e2e-main-menu-de-la-fila-281; WT=/no-existe; RESULTADO_TEXTO=$(printf 'listo\\n%s\\n' ${JSON.stringify(linea)}); token_gh; despues_de_la_sesion`
const EVIDENCIA = `pnpm test:e2e ${SPEC} --project=movil sobre origin/main (a1b2c3d): 3 passed`

it(
  'ajeno › una urgente que termina en SIN_CAMBIOS queda omitida, cierra su issue con la evidencia y quien la esperaba se pone al día',
  () => {
    const t = conDosEnRojo()
    terminar(t, 'T7', AJENO)
    const n = Number(urgentes(t)[0]?.number)
    const m = `T${String(n)}`
    t.orq('espejo')
    t.ponerEst(m, 'estado', 'corriendo')

    expect(
      t.funciones(SIN_CAMBIOS(m, `RESULTADO: SIN_CAMBIOS — ${EVIDENCIA}`))
        .estado,
    ).toBe(0)
    expect(t.est(m, 'estado')).toBe('omitida')
    expect(t.est(m, 'trabada.md')).toBe('')
    const issue = t.gh().issues[n]
    expect(issue?.state).toBe('closed')
    expect(issue?.state_reason).toBe('not_planned')
    expect(issue?.comentarios.map((c) => c.body).join('\n')).toContain(
      EVIDENCIA,
    )

    // Quien la esperaba la ve omitida: se pone al día con main (sin worktree limpio, la sesión de arreglo trae main; nunca update-branch).
    t.orq('vigilar')
    expect(t.est('T7', 'espera_a')).toBe('')
    expect(t.log()).toContain(
      `T7: ${m} integrada pero no pude poner al día el PR #70 sin sesión`,
    )
    expect(
      t.llamadas().some((l) => l.args.some((a) => a.includes('update-branch'))),
    ).toBe(false)
  },
  TIEMPO,
)

it(
  'ajeno › SIN_CAMBIOS sin evidencia, o en una tarea que no es de verificar, se trata como trabada',
  () => {
    const t = conDosEnRojo()
    terminar(t, 'T7', AJENO)
    const m = `T${String(urgentes(t)[0]?.number)}`
    t.orq('espejo')
    t.ponerEst(m, 'estado', 'corriendo')

    t.funciones(SIN_CAMBIOS(m, 'RESULTADO: SIN_CAMBIOS'))
    expect(t.est(m, 'estado')).toBe('trabada')
    expect(t.est(m, 'trabada.md')).toContain('sin evidencia')

    // T8 es una tarea común (sin `cierre: verificar`): no hay urgente de main que omitir.
    t.funciones(SIN_CAMBIOS('T8', `RESULTADO: SIN_CAMBIOS — ${EVIDENCIA}`))
    expect(t.est('T8', 'estado')).toBe('trabada')
    expect(t.est('T8', 'trabada.md')).toContain('no es de verificar')
  },
  TIEMPO,
)
