import { describe, expect, it } from 'vitest'

import {
  sqlFunction,
  vehicleTrashLookupProbe,
} from '../../../../test/sql-parity/catalog'

/**
 * P4 (docs/DECISIONES.md, 2026-10-31): el cotizador USA detecta que el lote o la URL
 * pegada es un vehículo en la papelera (`vehicle_trash_lookup`, migración
 * `20261031120000`) y ofrece restaurarlo sólo a quien `trash_restore` va a dejar.
 * Todo sale de la sonda (`test/sql-parity/vehicle-trash-lookup-probe.ts`), que corre
 * la función y la vista previa de verdad dentro de un ROLLBACK.
 *
 * No necesita una base levantada: ver la cabecera de `test/sql-parity/catalog.ts`.
 */

const probe = vehicleTrashLookupProbe()
const fn = sqlFunction('vehicle_trash_lookup')
/** El cuerpo sin comentarios de línea (uno explica por qué NO llama assert_not_blocked). */
const code = fn.src
  .split('\n')
  .filter((l) => !l.trim().startsWith('--'))
  .join('\n')

const ONLY_EXISTS = {
  match_count: null,
  can_restore: false,
  batch: null,
  vehicle: null,
  name: null,
  lot: null,
}

describe('quién ve qué', () => {
  it('admin y dueño reciben el lote y el vehículo para restaurar', () => {
    for (const call of [probe.who.admin, probe.who.owner]) {
      expect(call.sqlstate).toBeNull()
      expect(call.rows).toEqual([
        {
          match_count: 1,
          can_restore: true,
          batch: 'lote-del-dueno',
          vehicle: 'X5',
          name: 'SondaPapelera X5',
          lot: '91990005',
        },
      ])
    }
  })

  it('el asesor que creó el lote de la papelera también (la puerta de trash_restore)', () => {
    expect(probe.who.batchCreator.rows).toEqual([
      expect.objectContaining({
        can_restore: true,
        batch: 'lote-del-asesor',
        vehicle: 'X1',
      }),
    ])
  })

  it('otro asesor recibe sólo que existe: ni lote, ni vehículo, ni nombre, ni cuántos', () => {
    expect(probe.who.otherAdvisor).toEqual({
      sqlstate: null,
      rows: [ONLY_EXISTS],
    })
  })

  it('el creador del vehículo que mandó a la papelera el dueño no puede restaurarlo', () => {
    expect(probe.who.vehicleCreatorTrashedByOwner.rows).toEqual([ONLY_EXISTS])
  })

  it('una cuenta bloqueada no puede restaurar ni su propio lote, y no recibe un error', () => {
    expect(probe.who.blocked).toEqual({ sqlstate: null, rows: [ONLY_EXISTS] })
  })

  it('anon no la ejecuta', () => {
    expect(probe.who.anon.sqlstate).toBe('42501')
    expect(probe.acl).toEqual({
      anonExecute: false,
      authenticatedExecute: true,
    })
  })
})

describe('cómo encuentra', () => {
  it('por (plataforma, lote), por la fila sin plataforma y por lote suelto', () => {
    expect(probe.how.byPlatformLot.rows.map((r) => r.vehicle)).toEqual(['X5'])
    expect(probe.how.platformNullRow.rows.map((r) => r.vehicle)).toEqual(['X3'])
    expect(probe.how.looseLot.rows.map((r) => r.vehicle)).toEqual(['X3'])
  })

  it('un vivo no cuenta, y sin clave ni lote no busca', () => {
    expect(probe.how.liveOnly).toEqual({ sqlstate: null, rows: [] })
    expect(probe.how.empty).toEqual({ sqlstate: null, rows: [] })
  })

  it('dos del mismo listado: dice cuántos y elige el más antiguo', () => {
    expect(probe.how.twoCandidates.rows).toEqual([
      expect.objectContaining({ match_count: 2, vehicle: 'X1' }),
    ])
  })

  it('las ramas por clave y por lote salen por los índices parciales de la papelera', () => {
    expect(probe.plan).toEqual({ key: true, lot: true })
    expect(probe.indexes).toEqual({
      idx_vehicles_trashed_source_key:
        'CREATE INDEX idx_vehicles_trashed_source_key ON public.vehicles USING btree (source_key) WHERE ((deleted_at IS NOT NULL) AND (source_key IS NOT NULL))',
      idx_vehicles_trashed_lot:
        'CREATE INDEX idx_vehicles_trashed_lot ON public.vehicles USING btree (lot, platform) WHERE (deleted_at IS NOT NULL)',
    })
  })

  it('es DEFINER, de sólo lectura (STABLE), y no pide assert_not_blocked (un bloqueado recibe «existe»)', () => {
    expect(fn.securityDefiner).toBe(true)
    expect(code).not.toMatch(/\b(insert|update|delete)\b/i)
    expect(code).toContain('assert_authenticated')
    expect(code).not.toContain('assert_not_blocked')
  })
})

describe('la vista previa de restaurar', () => {
  it('el mismo listado ya vivo bloquea esa raíz, con su motivo', () => {
    expect(probe.preview.sameListingConflict).toEqual({
      blocking: true,
      reason:
        'Ya hay otro vehículo vivo del mismo listado (el mismo enlace de la subasta). Este no se puede restaurar; el resto del lote sí.',
    })
    expect(probe.restore.skippedSameListing).toBe(true)
  })

  it('dice qué vuelve: cotizaciones de este lote y de otro, documentos y pagos vivos, la web', () => {
    expect(probe.preview.returnsPublished).toEqual({
      quotes: 1,
      quotes_elsewhere: 1,
      documents: 1,
      payments: 1,
      web: true,
    })
    expect(probe.preview.lotPublished).toBe('91990005')
    expect(probe.preview.returnsNoState).toEqual({
      quotes: 0,
      quotes_elsewhere: 0,
      documents: 0,
      payments: 0,
      web: false,
    })
  })

  it('«vuelve a la web» y la vista pública dicen lo mismo', () => {
    expect(probe.restore).toEqual(
      expect.objectContaining({
        publishedInWebBefore: false,
        publishedInWebAfter: true,
      }),
    )
  })
})
