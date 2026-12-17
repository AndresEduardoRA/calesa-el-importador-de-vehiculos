import { describe, expect, it } from 'vitest'
import {
  enMantenimiento,
  integradas,
  nuevos,
  terminar,
  TRES,
} from './prueba/cierre'
import { TIEMPO } from './prueba/escenario'

// La tarea de main en rojo antes del cierre (cierre-main.sh, plantillas/main-en-rojo.md): la verificación corre los dos proyectos, así
// que la «Verificación» de la tarea nombra el proyecto en que cayó cada spec (caidos.mjs) y una corrida cortada se dice. Con el gh
// falso (prueba/escenario.ts). El disparo y el resto del cierre, en cierre-tanda.test.ts.

const caido = (spec: string, proyecto: string, linea = 12) =>
  `e2e/${spec}.spec.ts:${String(linea)} › E2E abre la ficha (${proyecto})`
const comando = (proyecto: string, ...specs: string[]) =>
  `\`pnpm test:e2e ${specs.map((s) => `e2e/${s}.spec.ts`).join(' ')} --project=${proyecto}\``

/** La verificación de main cae con esos `caidos.txt` (uno por bloque) y esos jobs; devuelve el escenario y la tarea que encoló. */
function enRojo(
  bloques: string[][],
  jobs?: { name: string; conclusion: string }[],
) {
  const t = enMantenimiento()
  integradas(t, TRES)
  terminar(t, 'failure')
  t.cambiarGh((g) => {
    if (bloques.length) {
      g.ci!.artefactos = {
        '9000': Object.fromEntries(
          bloques.map((lineas, i) => [
            `e2e-bloque-${String(i + 1)}-intento-1/e2e-fallos/x/caidos.txt`,
            lineas.map((l) => `${l}\n`).join(''),
          ]),
        ),
      }
    }
    if (jobs) {
      g.corridas = { '9000': jobs }
    }
  })
  t.orq('espejo')
  const [tarea, ...otras] = nuevos(t)
  expect(otras).toEqual([])
  expect(tarea!.body).not.toContain('{{')
  return { t, cuerpo: tarea!.body }
}

describe('main en rojo antes del cierre › la verificación va en el proyecto que cayó', () => {
  it.each([
    ['en movil', [[caido('leads', 'movil')]], comando('movil', 'leads')],
    [
      'en chromium',
      [[caido('leads', 'chromium')]],
      comando('chromium', 'leads'),
    ],
    [
      'en los dos, de dos bloques',
      [
        [caido('leads', 'movil')],
        [caido('leads', 'chromium'), caido('chat', 'movil')],
      ],
      `${comando('chromium', 'leads')} y ${comando('movil', 'chat', 'leads')}`,
    ],
  ])(
    '%s',
    (_caso, bloques, esperado) => {
      const { t, cuerpo } = enRojo(bloques)
      expect(cuerpo).toContain(`## Verificación\n\n${esperado} en verde`)
      for (const linea of bloques.flat()) {
        expect(cuerpo).toContain(`- ${linea}`)
      }
      expect(cuerpo).not.toContain('se cortó sin terminar')
      expect(t.log()).not.toContain('se cortó sin terminar')
    },
    TIEMPO,
  )

  it(
    'con más caídos que el tope de la lista, el comando lleva igual todos los specs',
    () => {
      const muchos = Array.from({ length: 25 }, (_, i) =>
        caido('chat', 'chromium', 100 + i),
      )
      const { cuerpo } = enRojo([[...muchos, caido('web', 'movil')]])
      expect(cuerpo).toContain('- … y 6 más (en los artefactos de la corrida)')
      expect(cuerpo).not.toContain(`- ${caido('web', 'movil')}`)
      expect(cuerpo).toContain(
        `${comando('chromium', 'chat')} y ${comando('movil', 'web')}`,
      )
    },
    TIEMPO,
  )

  it(
    'un bloque cortado por tiempo › lo dicen el aviso y la tarea, junto a los caídos de los otros',
    () => {
      const { t, cuerpo } = enRojo(
        [[caido('leads', 'movil')]],
        [
          { name: 'e2e · bloque 1 de 8', conclusion: 'failure' },
          { name: 'e2e · bloque 3 de 8', conclusion: 'cancelled' },
        ],
      )
      expect(cuerpo).toContain('**La corrida se cortó sin terminar**')
      expect(cuerpo).toContain('en «e2e · bloque 3 de 8»')
      expect(cuerpo).not.toContain('«e2e · bloque 1 de 8»')
      expect(cuerpo).toContain(comando('movil', 'leads'))
      expect(t.log()).toMatch(
        /AVISO · main en rojo: .* se cortó sin terminar en «e2e · bloque 3 de 8» \(¿fuera de tiempo\?\)/,
      )
    },
    TIEMPO,
  )

  it(
    'cortada y sin ningún caidos.txt › los jobs en la lista y la verificación sin un proyecto fijo',
    () => {
      const { cuerpo } = enRojo(
        [],
        [{ name: 'e2e · bloque 3 de 8', conclusion: 'timed_out' }],
      )
      expect(cuerpo).toContain('- job «e2e · bloque 3 de 8»')
      expect(cuerpo).toContain(
        'con los specs y el proyecto de cada línea de `caidos.txt`',
      )
      expect(cuerpo).toContain('**La corrida se cortó sin terminar**')
    },
    TIEMPO,
  )
})
