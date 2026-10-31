import { describe, expect, it } from 'vitest'

import {
  readMigration,
  sqlFunction,
  vehicleFilterFacetsProbe,
} from '../../../../test/sql-parity/catalog'

/**
 * Las opciones de texto libre del panel de filtros de `/vehiculos`
 * (`getVehicleFilterOptions`) salen de `vehicle_filter_facets()` (migración
 * `20261030170000`): los valores distintos entre los vivos, por saltos sobre
 * un índice parcial por columna, en vez de deducirlos de las 2000 filas más
 * recientes que PostgREST cortaba en 1000. Lo que se puede probar por
 * comportamiento sale de la sonda (`test/sql-parity/vehicle-filter-facets-probe.ts`);
 * que la función recorra cada columna con la MISMA CTE que la sonda mide se
 * fija contra su cuerpo.
 *
 * No necesita una base levantada: ver la cabecera de `test/sql-parity/catalog.ts`.
 */

const probe = vehicleFilterFacetsProbe()
const fn = sqlFunction('vehicle_filter_facets')

const migrationBody = readMigration(
  '20261030170000_facetas_filtro_vehiculos.sql',
)
  .split('\n')
  .filter((l) => !l.trim().startsWith('--'))
  .join('\n')

describe('los valores', () => {
  it('son los distintos de los vivos, crudos (la cadena vacía sale; la query la descarta), sin NULL ni repetidos', () => {
    expect(probe.asAdvisor).not.toBeNull()
    expect([...probe.asAdvisor!.fuel_types].sort()).toEqual(
      ['', 'Diésel', 'Gasolina'].sort(),
    )
    expect([...probe.asAdvisor!.drivetrains].sort()).toEqual(['4x4', 'AWD'])
    expect([...probe.asAdvisor!.title_codes].sort()).toEqual(['CT', 'SV'])
  })

  it('un valor que sólo tiene un vehículo en la papelera no aparece', () => {
    expect(probe.asAdvisor!.fuel_types).not.toContain('Hidrógeno')
    expect(probe.asAdvisor!.drivetrains).not.toContain('Trasera')
    expect(probe.asAdvisor!.title_codes).not.toContain('WD')
  })

  it('el asesor que no creó ningún vehículo ve lo mismo que el dueño', () => {
    expect(probe.sameForOwner).toBe(true)
  })
})

describe('el plan', () => {
  it('el recorrido de una columna sale por su índice parcial y lee una fila por valor distinto, no por vehículo', () => {
    expect(probe.plan.usesIndex).toBe(true)
    // Los seis valores sembrados para el plan más la cadena vacía del inventario de la sonda.
    expect(probe.plan.distinctValues).toBe(7)
    expect(probe.plan.liveRows).toBeGreaterThan(300)
  })

  it('la función recorre cada columna con esa misma CTE (el menor valor mayor que el último, LIMIT 1)', () => {
    for (const col of ['fuel_type', 'drivetrain', 'title_code']) {
      const alias = col[0]!
      expect(fn.src, col).toContain(
        `(select ${col} from public.vehicles\n      where deleted_at is null and ${col} is not null\n      order by ${col} limit 1)`,
      )
      expect(fn.src, col).toContain(
        `where deleted_at is null and ${col} > ${alias}.v\n             order by ${col} limit 1)`,
      )
    }
    expect(fn.src).not.toMatch(/\bdistinct\b/i)
  })

  it.each([
    ['idx_vehicles_live_fuel_type', 'fuel_type'],
    ['idx_vehicles_live_drivetrain', 'drivetrain'],
    ['idx_vehicles_live_title_code', 'title_code'],
  ])('%s: parcial sobre (%s) entre los vivos con valor', (index, col) => {
    expect(probe.indexes[index]).toBe(
      `CREATE INDEX ${index} ON public.vehicles USING btree (${col}) WHERE ((deleted_at IS NULL) AND (${col} IS NOT NULL))`,
    )
  })
})

describe('quién la ejecuta', () => {
  it('es INVOKER: la RLS de vehicles se aplica como en el listado', () => {
    expect(fn.securityDefiner).toBe(false)
  })

  it('anon no (42501); authenticated sí', () => {
    expect(probe.anon.sqlstate).toBe('42501')
    expect(probe.acl).toEqual({
      anonExecute: false,
      authenticatedExecute: true,
    })
  })

  it('la migración no crea, cambia ni borra una política ni un GRANT de tabla', () => {
    expect(migrationBody).not.toMatch(/\b(CREATE|ALTER|DROP)\s+POLICY\b/i)
    expect(migrationBody).not.toMatch(
      /\bGRANT\s+(UPDATE|ALL)[^;]*\bON\s+(TABLE\s+)?"?public"?\."?\w+"?\s+TO\b/i,
    )
  })
})
