import { describe, expect, it } from 'vitest'

import { partStorageProbe } from '../../../../test/sql-parity/catalog'
import type {
  StorageOp,
  StorageVerdict,
} from '../../../../test/sql-parity/part-storage-probe'

/**
 * B6 de `docs/repuestos-y-flujos.md` (§5.1, §6.4, §12): las políticas de
 * `storage.objects` del bucket `vehicle-files` por prefijo. Las de logística están
 * EN PRODUCCIÓN y la gente sube documentos todos los días; B6 las acota a «no
 * `parts/`» y suma las de repuestos. Cada celda sale de la sonda de comportamiento
 * (`test/sql-parity/part-storage-probe.ts`): un actor real, una operación real
 * sobre `storage.objects`, dentro de un `BEGIN … ROLLBACK`.
 *
 * Dos redes distintas:
 *
 *  1. **Lo que logística podía hacer, lo sigue haciendo** (`TODAY`). Los valores no
 *     salen de mirar el SQL nuevo: se midieron con la MISMA sonda sobre las
 *     políticas VIEJAS (antes de la migración 20261002290000) y dieron 105 celdas
 *     fuera de `parts/` idénticas a las de después. Si una celda de acá cambia, es
 *     una regresión en producción, no un ajuste del test.
 *  2. **El criterio de B6**: con sólo `logistics.document.write` no se sube ni se
 *     borra en `parts/`, y con sólo `parts.document.write` no se toca nada fuera.
 *
 * No necesita una base levantada: ver la cabecera de `test/sql-parity/catalog.ts`.
 */

const probe = partStorageProbe()
const m = probe.matrix

const OWNER = '1 owner'
const ADMIN = '2 admin'
const NONE = '3 sin claves'
const LOGISTICS = '4 sólo logística'
const PARTS = '5 sólo repuestos'
const BOTH = '6 ambas'
const ANON = '7 anon'

/** Nombres que NO empiezan con `parts/` exacto, aunque se le parezcan. */
const OUTSIDE = [
  'veh',
  'anidado',
  'parts-guion',
  'partsx',
  'Parts',
  'nulo',
] as const
const INSIDE = 'parts'
const WRITES = ['insert', 'update', 'delete'] as const satisfies StorageOp[]

function verdict(actor: string, kind: string, op: StorageOp): StorageVerdict {
  const cell = m[actor]?.[kind]?.[op]
  if (!cell) {
    throw new Error(`La sonda no midió ${actor} / ${kind} / ${op}`)
  }
  return cell.verdict
}

/**
 * LO QUE SE PODÍA HACER ANTES DE B6 fuera de `parts/`, por actor: leer (cualquier
 * autenticado, por bucket) y escribir (quien tiene logistics.document.write). Medido
 * sobre las políticas viejas.
 */
const TODAY: Record<string, { read: boolean; write: boolean }> = {
  [OWNER]: { read: true, write: true },
  [ADMIN]: { read: true, write: true },
  [NONE]: { read: true, write: false },
  [LOGISTICS]: { read: true, write: true },
  [ANON]: { read: false, write: false },
}

describe('lo que logística podía hacer fuera de parts/ sigue pudiéndose, con los mismos roles', () => {
  const actors = Object.keys(TODAY)

  it.each(actors)(
    '%s: leer, subir, modificar y borrar, con cada nombre de afuera',
    (actor) => {
      const expected = TODAY[actor]!
      for (const kind of OUTSIDE) {
        const ops: StorageOp[] =
          kind === 'nulo'
            ? ['insert']
            : ['select', 'insert', 'update', 'delete']
        for (const op of ops) {
          expect(verdict(actor, kind, op), `${actor} / ${kind} / ${op}`).toBe(
            (op === 'select' ? expected.read : expected.write)
              ? 'allow'
              : 'deny',
          )
        }
      }
    },
  )

  it('incluido un objeto SIN nombre (storage.objects.name es nullable): subirlo se podía y se puede', () => {
    for (const actor of [OWNER, ADMIN, LOGISTICS]) {
      expect(verdict(actor, 'nulo', 'insert')).toBe('allow')
    }
  })

  it('y moverlo de lugar mientras siga afuera de parts/ (renombrar dentro de la carpeta de un vehículo)', () => {
    // La sonda mueve a `parts/…` (move-in) y desde `parts/` (move-out); el
    // renombrado dentro de afuera es un UPDATE más, ya cubierto por `update`.
    for (const kind of OUTSIDE.filter((k) => k !== 'nulo')) {
      expect(verdict(LOGISTICS, kind, 'update')).toBe('allow')
    }
  })

  it('la lectura no cambió: cualquier autenticado lee todo el bucket, también parts/ (URL firmada)', () => {
    for (const actor of [OWNER, ADMIN, NONE, LOGISTICS, PARTS, BOTH]) {
      for (const kind of [...OUTSIDE.filter((k) => k !== 'nulo'), INSIDE]) {
        expect(verdict(actor, kind, 'select'), `${actor} / ${kind}`).toBe(
          'allow',
        )
      }
    }
    expect(verdict(ANON, INSIDE, 'select')).toBe('deny')
  })
})

describe('el criterio de B6: cada clave toca lo suyo y nada más', () => {
  it('con sólo logistics.document.write NO se sube, no se modifica y no se borra en parts/', () => {
    for (const op of WRITES) {
      expect(verdict(LOGISTICS, INSIDE, op), `logística / parts / ${op}`).toBe(
        'deny',
      )
    }
    // Ni se escapa moviendo: ni hacia parts/ ni desde parts/.
    expect(verdict(LOGISTICS, 'veh', 'move-in')).toBe('deny')
    expect(verdict(LOGISTICS, 'anidado', 'move-in')).toBe('deny')
    expect(verdict(LOGISTICS, 'partsx', 'move-in')).toBe('deny')
    expect(verdict(LOGISTICS, INSIDE, 'move-out')).toBe('deny')
  })

  it('con sólo parts.document.write NO se toca nada fuera de parts/ (ni subir, ni modificar, ni borrar), con ningún nombre', () => {
    for (const kind of OUTSIDE) {
      for (const op of WRITES) {
        if (kind === 'nulo' && op !== 'insert') {
          continue
        }
        expect(verdict(PARTS, kind, op), `repuestos / ${kind} / ${op}`).toBe(
          'deny',
        )
      }
    }
    expect(verdict(PARTS, 'veh', 'move-in')).toBe('deny')
    expect(verdict(PARTS, INSIDE, 'move-out')).toBe('deny')
  })

  it('con sólo parts.document.write SÍ se sube, se modifica y se borra en parts/', () => {
    for (const op of WRITES) {
      expect(verdict(PARTS, INSIDE, op), `repuestos / parts / ${op}`).toBe(
        'allow',
      )
    }
  })

  it('quien tiene las dos claves, el dueño y un admin hacen todo, y quien no tiene ninguna sólo lee', () => {
    for (const actor of [OWNER, ADMIN, BOTH]) {
      for (const op of WRITES) {
        expect(verdict(actor, INSIDE, op), `${actor} / parts / ${op}`).toBe(
          'allow',
        )
      }
      expect(verdict(actor, 'veh', 'move-in')).toBe('allow')
      expect(verdict(actor, INSIDE, 'move-out')).toBe('allow')
    }
    for (const op of WRITES) {
      expect(verdict(NONE, INSIDE, op)).toBe('deny')
      expect(verdict(ANON, INSIDE, op)).toBe('deny')
    }
  })

  it('el prefijo es EXACTO: parts/ con la barra y en minúsculas; lo que sólo se le parece es de logística', () => {
    for (const kind of ['parts-guion', 'partsx', 'Parts'] as const) {
      expect(verdict(LOGISTICS, kind, 'insert'), kind).toBe('allow')
      expect(verdict(PARTS, kind, 'insert'), kind).toBe('deny')
    }
  })

  it('las denegaciones por RLS dicen 42501 al subir (y las de UPDATE/DELETE no tocan filas sin error)', () => {
    expect(m[LOGISTICS]?.[INSIDE]?.insert).toEqual({
      verdict: 'deny',
      sqlstate: '42501',
    })
    expect(m[PARTS]?.['veh']?.insert).toEqual({
      verdict: 'deny',
      sqlstate: '42501',
    })
    expect(m[LOGISTICS]?.[INSIDE]?.delete).toEqual({
      verdict: 'deny',
      sqlstate: null,
    })
  })
})

describe('las políticas, tal como las deparsea Postgres', () => {
  const p = probe.policies

  it('son diez: la de lectura de siempre, las tres de logística, las tres de repuestos y —desde C5— las tres de China', () => {
    expect(Object.keys(p).sort()).toEqual([
      'vehicle_files_delete_china',
      'vehicle_files_delete_logistics',
      'vehicle_files_delete_parts',
      'vehicle_files_insert_china',
      'vehicle_files_insert_logistics',
      'vehicle_files_insert_parts',
      'vehicle_files_select_auth',
      'vehicle_files_update_china',
      'vehicle_files_update_logistics',
      'vehicle_files_update_parts',
    ])
  })

  it('todas PERMISIVAS y para authenticated (nunca anon ni public)', () => {
    for (const [name, row] of Object.entries(p)) {
      expect(row.permissive, name).toBe(true)
      expect(row.roles, name).toEqual(['authenticated'])
    }
  })

  it('la lectura sigue abierta por bucket, sin mirar el prefijo', () => {
    expect(p['vehicle_files_select_auth']).toMatchObject({
      cmd: 'SELECT',
      using: "(bucket_id = 'vehicle-files'::text)",
      withCheck: null,
    })
  })

  it('las de logística siguen exigiendo logistics.document.write y suman «no parts/», nulo incluido', () => {
    const notParts = "NOT COALESCE(starts_with(name, 'parts/'::text), false)"
    for (const name of [
      'vehicle_files_insert_logistics',
      'vehicle_files_update_logistics',
      'vehicle_files_delete_logistics',
    ]) {
      const row = p[name]!
      const text = [row.using, row.withCheck].filter(Boolean).join('\n')
      expect(text, name).toContain("bucket_id = 'vehicle-files'::text")
      expect(text, name).toContain(notParts)
      expect(text, name).toContain(
        "has_permission('logistics.document.write'::text)",
      )
      expect(text, name).not.toContain('parts.document.write')
    }
    // UPDATE acota el nombre viejo Y el nuevo.
    expect(p['vehicle_files_update_logistics']?.using).toContain(notParts)
    expect(p['vehicle_files_update_logistics']?.withCheck).toContain(notParts)
  })

  it('las de repuestos exigen parts.document.write y el prefijo, y nada de logística', () => {
    for (const name of [
      'vehicle_files_insert_parts',
      'vehicle_files_update_parts',
      'vehicle_files_delete_parts',
    ]) {
      const row = p[name]!
      const text = [row.using, row.withCheck].filter(Boolean).join('\n')
      expect(text, name).toContain("bucket_id = 'vehicle-files'::text")
      expect(text, name).toContain("starts_with(name, 'parts/'::text)")
      expect(text, name).not.toContain('NOT COALESCE')
      expect(text, name).toContain(
        "has_permission('parts.document.write'::text)",
      )
      expect(text, name).not.toContain('logistics.document.write')
    }
    expect(p['vehicle_files_update_parts']?.using).toBeTruthy()
    expect(p['vehicle_files_update_parts']?.withCheck).toBeTruthy()
  })
})
