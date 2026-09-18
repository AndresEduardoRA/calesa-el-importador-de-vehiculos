import { describe, expect, it } from 'vitest'

import { sqlPolicy, tablePolicies, trashProbe } from './catalog'

/**
 * Red 3 de la papelera (docs/papelera-vehiculos.md §1.6): las políticas,
 * fijadas por nombre sobre el texto canónico de `pg_policies` — y, del lado
 * del comportamiento, lo que la sonda midió leyendo como un admin.
 *
 * Dos sentidos a la vez:
 *   - La RESTRICTIVE de cada raíz. Tiene que ser RESTRICTIVE: China y Oficina
 *     tienen una `FOR ALL` de admin que se suma con OR a la de lectura, así
 *     que un filtro puesto en la de lectura no le escondería nada a un admin.
 *   - Las SELECT de las imágenes, que TIENEN que seguir en `USING (true)`: el
 *     refcount de storage (§4) cuenta las filas de un vehículo en la papelera.
 *     Si alguien las "unifica" con el resto, esto es rojo antes de que se
 *     borre una foto compartida.
 *
 * Las RESTRICTIVE de padre de los hijos (etapa 3b) todavía no existen: cuando
 * lleguen, se fijan acá.
 *
 * No necesita una base levantada: ver la cabecera de `catalog.ts`.
 */

const ROOTS = [
  'vehicles',
  'catalog_vehicles',
  'office_vehicles',
  'quotes',
] as const

const IMAGE_TABLES = [
  'catalog_vehicle_images',
  'office_vehicle_images',
] as const

describe('Red 3 — la RESTRICTIVE de cada raíz', () => {
  it.each(ROOTS)(
    '%s: «fuera de la papelera» es RESTRICTIVE, FOR SELECT, (deleted_at IS NULL), para todo rol',
    (table) => {
      expect(sqlPolicy(`${table}: fuera de la papelera`)).toEqual({
        table,
        command: 'SELECT',
        roles: ['public'],
        permissive: 'RESTRICTIVE',
        using: '(deleted_at IS NULL)',
        withCheck: null,
      })
    },
  )

  it('un admin ve cada raíz antes de la papelera y deja de verla después (sonda)', () => {
    // El texto de arriba no alcanza por sí solo: esto mide que la combinación
    // con las permisivas que existen de verdad (la FOR ALL de admin incluida)
    // esconde la fila.
    expect(trashProbe().rls).toEqual({
      usa: { before: true, after: false },
      china: { before: true, after: false },
      oficina: { before: true, after: false },
      cotizacion: { before: true, after: false },
    })
  })
})

describe('Red 3 — las imágenes quedan abiertas para el refcount (§4)', () => {
  it.each(IMAGE_TABLES)('%s: su SELECT sigue en USING (true)', (table) => {
    expect(sqlPolicy(`${table}: leer autenticado`)).toMatchObject({
      table,
      command: 'SELECT',
      permissive: 'PERMISSIVE',
      using: 'true',
    })
  })

  it.each(IMAGE_TABLES)(
    '%s: no tiene ninguna política RESTRICTIVE, con ningún nombre',
    (table) => {
      const restrictive = tablePolicies(table).filter(
        (p) => p.permissive === 'RESTRICTIVE',
      )
      expect(
        restrictive,
        `Una RESTRICTIVE sobre ${table} esconde las filas de un vehículo en la papelera al refcount de cleanupOrphan*: contaría 0 y borraría una foto que otro vehículo, o el restaurar, necesita.`,
      ).toEqual([])
    },
  )
})
