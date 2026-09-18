import { describe, expect, it } from 'vitest'

import { trashProbe } from './catalog'
import { TRASH_ORIGINS, TRASH_TABLES, type TrashOrigin } from './manifest'
import { VEHICLE_ORIGINS } from './trash-probe'

/**
 * Red 1 de la papelera (docs/papelera-vehiculos.md §1.6): lo que manda a la
 * papelera no llega a `elimportadordevehiculos.com`. Es la red que importa:
 * la web es la superficie donde el error se ve desde afuera, y la única que
 * se puede medir por comportamiento.
 *
 * Lee el resultado de la sonda (`trash-probe.ts`) congelado en el snapshot.
 * La sonda enumera las vistas de `web` desde `pg_class`: una vista nueva
 * entra acá sola, sin tocar este archivo. Si esa vista lee una raíz y la
 * sonda no logra mostrar el fixture ANTES de mandarlo a la papelera, esto
 * falla pidiendo ajustar el fixture — nunca sacando la vista.
 *
 * No necesita una base levantada: ver la cabecera de `catalog.ts`.
 */

const probe = trashProbe()

/** Los orígenes cuyas tablas lee una vista. */
function originsRead(reads: readonly string[]): TrashOrigin[] {
  return TRASH_ORIGINS.filter((origin) =>
    TRASH_TABLES[origin].some((table) => reads.includes(table)),
  )
}

describe('Red 1 — la sonda es válida', () => {
  it('sembró un fixture por cada origen de la papelera', () => {
    expect(probe.fixtures).toEqual([...TRASH_ORIGINS].sort())
  })

  it('enumeró las vistas de web desde el catálogo', () => {
    // Un piso, no un manifiesto: si la enumeración se rompiera y devolviera
    // cero vistas, todo lo de abajo pasaría en vacío.
    expect(Object.keys(probe.views)).toEqual(
      expect.arrayContaining([
        'vehiculos',
        'vehiculos_usa',
        'vehiculos_china',
        'vehiculos_oficina',
      ]),
    )
  })

  it('web.vehiculos —lo único que lee el sitio— lee los tres orígenes de vehículo', () => {
    // Si el cálculo de dependencias se rompiera, ninguna vista "leería" nada y
    // el control positivo de abajo dejaría de exigirse sin avisar.
    expect(originsRead(probe.views.vehiculos?.reads ?? [])).toEqual(
      expect.arrayContaining([...VEHICLE_ORIGINS]),
    )
  })
})

describe.each(Object.entries(probe.views))('Red 1 — web.%s', (view, result) => {
  const required = originsRead(result.reads)

  it('control positivo: antes de la papelera muestra el fixture de cada origen que lee', () => {
    const problems = required.flatMap((origin) => {
      const cell = result.origins[origin]
      if (cell == null) {
        return [
          `web.${view} lee ${origin} (${result.reads.join(', ')}) y la sonda no siembra un fixture de ${origin}: agregalo en test/sql-parity/trash-probe.ts.`,
        ]
      }
      if (!cell.before) {
        return [
          `web.${view} no mostró el fixture de ${origin} ANTES de mandarlo a la papelera. Ajustá el fixture en test/sql-parity/trash-probe.ts para que esta vista lo muestre (le falta algo que su WHERE exige). No la saques de la sonda: sin control positivo, el «después: ausente» no prueba nada.`,
        ]
      }
      return []
    })
    expect(problems).toEqual([])
  })

  it('después de la papelera no muestra ningún fixture', () => {
    const leaked = Object.entries(result.origins)
      .filter(([, cell]) => cell.after)
      .map(
        ([origin]) =>
          `web.${view} sigue mostrando el fixture de ${origin} después de mandarlo a la papelera: la vista corre sin RLS, así que si ella no filtra deleted_at, nada filtra (§1.1).`,
      )
    expect(leaked).toEqual([])
  })
})

describe('Red 1 — web.solicitar_asesor', () => {
  it.each(VEHICLE_ORIGINS)(
    '%s: antes de la papelera etiqueta el contacto con el vehículo (control positivo)',
    (origin) => {
      expect(probe.solicitarAsesor[origin].before).toEqual({
        labeled: true,
        linked: true,
      })
    },
  )

  it.each(VEHICLE_ORIGINS)(
    '%s: después, el contacto sale genérico — ni el mensaje ni la fila nombran al vehículo',
    (origin) => {
      expect(probe.solicitarAsesor[origin].after).toEqual({
        labeled: false,
        linked: false,
      })
    },
  )
})
