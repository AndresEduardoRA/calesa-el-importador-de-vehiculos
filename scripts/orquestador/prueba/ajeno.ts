import { cuerpo, escenario } from './escenario'

// Lo que comparten las pruebas de ajeno-de-main: dos tareas con su PR en rojo y la sesión de arreglo que termina en AJENO.
export const LISTO_ROJO = {
  __typename: 'CheckRun',
  name: 'Listo · todo en verde',
  conclusion: 'FAILURE',
  detailsUrl: '',
}

export type T = ReturnType<typeof escenario>

/** Dos tareas con su PR en rojo: T7 y T8 (el espejo las trae de sus issues). */
export function conDosEnRojo(conOrigen = false): T {
  const t = escenario('', { conOrigen })
  t.issue(7, cuerpo('feat/siete'))
  t.issue(8, cuerpo('feat/ocho'))
  t.orq('espejo')
  t.cambiarGh((g) => {
    g.prs['Cuenta/tienda-app'] = [
      {
        number: 70,
        rama: 'feat/siete',
        estado: 'OPEN',
        sha: 'aaa',
        checks: [LISTO_ROJO],
      },
      {
        number: 80,
        rama: 'feat/ocho',
        estado: 'OPEN',
        sha: 'bbb',
        checks: [LISTO_ROJO],
      },
    ]
  })
  for (const [id, pr] of [
    ['T7', '70'],
    ['T8', '80'],
  ] as const) {
    t.ponerEst(id, 'estado', 'corriendo')
    t.ponerEst(id, 'previo', 'por_arreglar')
    t.ponerEst(id, 'pr', pr)
    t.ponerEst(id, 'arreglos', '1')
  }
  return t
}

/** Lo que pasa al terminar una sesión de arreglo de `id` con esa última línea. */
export const terminar = (t: T, id: string, linea: string) =>
  t.funciones(
    `ID=${id}; PREVIO=por_arreglar; RAMA=x; WT=/no-existe; RESULTADO_TEXTO=$(printf 'listo\\n%s\\n' "$LINEA"); token_gh; despues_de_la_sesion`.replace(
      '"$LINEA"',
      JSON.stringify(linea),
    ),
  )

export const urgentes = (t: T) =>
  Object.values(t.gh().issues).filter((i) => i.labels.includes('cola:urgente'))
