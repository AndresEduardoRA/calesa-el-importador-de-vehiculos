import { describe, expect, it } from 'vitest'

import { chinaStorageProbe } from '../../../../test/sql-parity/catalog'
import type {
  ChinaStorageOp,
  ChinaStorageVerdict,
} from '../../../../test/sql-parity/china-storage-probe'

/**
 * C5 de `docs/flujos-por-origen.md` (§2.6, §6.3, §12): las políticas de `storage.objects` del
 * bucket `vehicle-files` con los TRES prefijos. Las de logística están EN PRODUCCIÓN y la gente
 * sube documentos todos los días; C5 las acota a «ni `parts/` ni `china/`» y suma las de China.
 * Cada celda sale de la sonda de comportamiento (`test/sql-parity/china-storage-probe.ts`): un
 * actor real, una operación real sobre `storage.objects`, dentro de un `BEGIN … ROLLBACK`.
 *
 * Dos redes distintas, como en B6 (`repuestos/lib/part-storage.sql-parity.test.ts`):
 *
 *  1. **Lo que se podía hacer con un documento de USA, se sigue pudiendo, con los mismos roles**
 *     (`TODAY`). Los valores no salen de mirar el SQL nuevo: se midieron con la MISMA sonda
 *     sobre las políticas de antes de la migración 20261004130000 (el estado de C4) y dieron
 *     330 celdas idénticas a las de después; las únicas 12 que cambian son las del actor «sólo
 *     logística» con `china/` de origen o de destino, que es justo lo que C5 cierra. Si una celda
 *     de `TODAY` cambia, es una regresión en producción, no un ajuste del test. La misma medición
 *     se repitió por la API real de Storage (JWT de cada rol: subir, bajar con URL firmada,
 *     mover y borrar un objeto con la forma `{vehicleId}/{ts}-{archivo}`): idéntica antes y
 *     después. Ver `docs/DECISIONES.md`, C5.
 *  2. **El criterio de C5**: con sólo `logistics.document.write` no se sube ni se borra en
 *     `china/`, y con sólo `china.document.write` no se toca nada fuera de `china/`.
 *
 * No necesita una base levantada: ver la cabecera de `test/sql-parity/catalog.ts`.
 */

const probe = chinaStorageProbe()
const m = probe.matrix

const OWNER = '1 owner'
const ADMIN = '2 admin'
const NONE = '3 sin claves'
const LOGISTICS = '4 sólo logística'
const PARTS = '5 sólo repuestos'
const CHINA = '6 sólo China'
const ANON = '7 anon'

/**
 * Nombres que NO empiezan con `parts/` ni con `china/` exactos, aunque se les parezcan. El de un
 * vehículo de USA tiene su forma real (`{uuid}/{ts}-{archivo}`).
 */
const OUTSIDE = [
  'usa',
  'anidado',
  'parts-guion',
  'partsx',
  'china-guion',
  'chinax',
  'China',
  'nulo',
] as const
const WRITES = [
  'insert',
  'update',
  'delete',
] as const satisfies ChinaStorageOp[]

function verdict(
  actor: string,
  kind: string,
  op: ChinaStorageOp,
): ChinaStorageVerdict {
  const cell = m[actor]?.[kind]?.[op]
  if (!cell) {
    throw new Error(`La sonda no midió ${actor} / ${kind} / ${op}`)
  }
  return cell.verdict
}

/**
 * LO QUE SE PODÍA HACER ANTES DE C5 fuera de `parts/` y de `china/`, por actor: leer (cualquier
 * autenticado, por bucket) y escribir (quien tiene logistics.document.write). Medido sobre las
 * políticas de antes de la migración.
 */
const TODAY: Record<string, { read: boolean; write: boolean }> = {
  [OWNER]: { read: true, write: true },
  [ADMIN]: { read: true, write: true },
  [NONE]: { read: true, write: false },
  [LOGISTICS]: { read: true, write: true },
  [ANON]: { read: false, write: false },
}

describe('subir, bajar y borrar un documento de USA da lo mismo que antes de C5, con cada rol', () => {
  const actors = Object.keys(TODAY)

  it.each(actors)(
    '%s: leer, subir, modificar y borrar, con cada nombre de afuera de los dos prefijos',
    (actor) => {
      const expected = TODAY[actor]!
      for (const kind of OUTSIDE) {
        const ops: ChinaStorageOp[] =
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

  it('el objeto de un vehículo de USA con su forma real: dueño, admin y un rol con logistics.document.write lo suben, lo leen, lo modifican y lo borran; un asesor sin claves sólo lo lee', () => {
    for (const actor of [OWNER, ADMIN, LOGISTICS]) {
      for (const op of ['select', ...WRITES] as const) {
        expect(verdict(actor, 'usa', op), `${actor} / usa / ${op}`).toBe(
          'allow',
        )
      }
    }
    expect(verdict(NONE, 'usa', 'select')).toBe('allow')
    for (const op of WRITES) {
      expect(verdict(NONE, 'usa', op), `sin claves / usa / ${op}`).toBe('deny')
    }
  })

  it('incluido un objeto SIN nombre (storage.objects.name es nullable): subirlo se podía y se puede', () => {
    for (const actor of [OWNER, ADMIN, LOGISTICS]) {
      expect(verdict(actor, 'nulo', 'insert')).toBe('allow')
    }
  })

  it('y moverlo de lugar mientras siga afuera de los dos prefijos (renombrar dentro de la carpeta de un vehículo)', () => {
    for (const kind of OUTSIDE.filter((k) => k !== 'nulo')) {
      expect(verdict(LOGISTICS, kind, 'update')).toBe('allow')
    }
  })

  it('la lectura no cambió: cualquier autenticado lee todo el bucket, también parts/ y china/ (URL firmada); anon, nada', () => {
    for (const actor of [OWNER, ADMIN, NONE, LOGISTICS, PARTS, CHINA]) {
      for (const kind of [
        ...OUTSIDE.filter((k) => k !== 'nulo'),
        'parts',
        'china',
      ]) {
        expect(verdict(actor, kind, 'select'), `${actor} / ${kind}`).toBe(
          'allow',
        )
      }
    }
    expect(verdict(ANON, 'china', 'select')).toBe('deny')
    expect(verdict(ANON, 'usa', 'select')).toBe('deny')
  })
})

describe('el criterio de C5: cada clave toca lo suyo y nada más', () => {
  it('con sólo logistics.document.write NO se sube, no se modifica y no se borra en china/', () => {
    for (const op of WRITES) {
      expect(verdict(LOGISTICS, 'china', op), `logística / china / ${op}`).toBe(
        'deny',
      )
    }
    // Ni se escapa moviendo: ni hacia china/ ni desde china/.
    for (const kind of ['usa', 'anidado', 'chinax', 'parts-guion']) {
      expect(verdict(LOGISTICS, kind, 'move-to-china'), kind).toBe('deny')
    }
    expect(verdict(LOGISTICS, 'china', 'move-out')).toBe('deny')
  })

  it('con sólo china.document.write NO se toca nada fuera de china/ (ni subir, ni modificar, ni borrar), con ningún nombre, parts/ incluido', () => {
    for (const kind of [...OUTSIDE, 'parts', 'parts-china'] as const) {
      for (const op of WRITES) {
        if (kind === 'nulo' && op !== 'insert') {
          continue
        }
        expect(verdict(CHINA, kind, op), `China / ${kind} / ${op}`).toBe('deny')
      }
    }
    for (const kind of ['usa', 'anidado', 'chinax', 'parts-guion', 'parts']) {
      expect(verdict(CHINA, kind, 'move-to-china'), kind).toBe('deny')
    }
    expect(verdict(CHINA, 'usa', 'insert')).toBe('deny')
  })

  it('con sólo china.document.write SÍ se sube, se modifica y se borra en china/', () => {
    for (const op of WRITES) {
      expect(verdict(CHINA, 'china', op), `China / china / ${op}`).toBe('allow')
    }
    expect(verdict(CHINA, 'china-parts', 'insert')).toBe('allow')
    // Sacar un objeto de china/ es escribir un nombre de afuera: con sólo esta clave no se puede
    // (la política mira el nombre nuevo), y eso es lo que impide escaparse de la carpeta.
    expect(verdict(CHINA, 'china', 'move-out')).toBe('deny')
  })

  it('repuestos y China no se pisan: parts.document.write no toca china/ y china.document.write no toca parts/', () => {
    for (const op of WRITES) {
      expect(verdict(PARTS, 'china', op), `repuestos / china / ${op}`).toBe(
        'deny',
      )
      expect(verdict(CHINA, 'parts', op), `China / parts / ${op}`).toBe('deny')
      expect(verdict(PARTS, 'parts', op), `repuestos / parts / ${op}`).toBe(
        'allow',
      )
    }
    expect(verdict(PARTS, 'china-parts', 'insert')).toBe('deny')
    expect(verdict(CHINA, 'parts-china', 'insert')).toBe('deny')
  })

  it('manda el PRIMER segmento: parts/china/… es de repuestos y china/parts/… es de China', () => {
    for (const op of WRITES) {
      expect(
        verdict(PARTS, 'parts-china', op),
        `repuestos / parts-china / ${op}`,
      ).toBe('allow')
      expect(
        verdict(LOGISTICS, 'parts-china', op),
        `logística / parts-china / ${op}`,
      ).toBe('deny')
      expect(
        verdict(CHINA, 'china-parts', op),
        `China / china-parts / ${op}`,
      ).toBe('allow')
      expect(
        verdict(LOGISTICS, 'china-parts', op),
        `logística / china-parts / ${op}`,
      ).toBe('deny')
    }
  })

  it('el dueño y un admin hacen todo, también en china/, y mover un objeto hacia y desde china/', () => {
    for (const actor of [OWNER, ADMIN]) {
      for (const op of WRITES) {
        expect(verdict(actor, 'china', op), `${actor} / china / ${op}`).toBe(
          'allow',
        )
      }
      expect(verdict(actor, 'usa', 'move-to-china')).toBe('allow')
      expect(verdict(actor, 'china', 'move-out')).toBe('allow')
    }
  })

  it('quien no tiene ninguna clave sólo lee, y anon no ve nada', () => {
    for (const op of WRITES) {
      expect(verdict(NONE, 'china', op)).toBe('deny')
      expect(verdict(ANON, 'china', op)).toBe('deny')
    }
  })

  it('el prefijo es EXACTO: china/ con la barra y en minúsculas; lo que sólo se le parece es de logística', () => {
    for (const kind of ['china-guion', 'chinax', 'China'] as const) {
      expect(verdict(LOGISTICS, kind, 'insert'), kind).toBe('allow')
      expect(verdict(CHINA, kind, 'insert'), kind).toBe('deny')
    }
  })

  it('las denegaciones por RLS dicen 42501 al subir (y las de UPDATE/DELETE no tocan filas sin error)', () => {
    expect(m[LOGISTICS]?.['china']?.insert).toEqual({
      verdict: 'deny',
      sqlstate: '42501',
    })
    expect(m[CHINA]?.['usa']?.insert).toEqual({
      verdict: 'deny',
      sqlstate: '42501',
    })
    expect(m[LOGISTICS]?.['china']?.delete).toEqual({
      verdict: 'deny',
      sqlstate: null,
    })
  })
})

describe('las políticas, tal como las deparsea Postgres', () => {
  const p = probe.policies
  const notParts = "NOT COALESCE(starts_with(name, 'parts/'::text), false)"
  const notChina = "NOT COALESCE(starts_with(name, 'china/'::text), false)"

  it('son diez: la de lectura de siempre, tres de logística, tres de repuestos y tres de China', () => {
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

  it('las de logística siguen exigiendo logistics.document.write y acotan «ni parts/ ni china/», nulo incluido, SIN reescribir lo que ya decían', () => {
    for (const name of [
      'vehicle_files_insert_logistics',
      'vehicle_files_update_logistics',
      'vehicle_files_delete_logistics',
    ]) {
      const row = p[name]!
      const text = [row.using, row.withCheck].filter(Boolean).join('\n')
      expect(text, name).toContain("bucket_id = 'vehicle-files'::text")
      expect(text, name).toContain(notParts)
      expect(text, name).toContain(notChina)
      expect(text, name).toContain(
        "has_permission('logistics.document.write'::text)",
      )
      expect(text, name).not.toContain('china.document.write')
      expect(text, name).not.toContain('parts.document.write')
      // La condición de china/ se INSERTÓ entre la de parts/ y la de la clave: la expresión de
      // B6 sigue entera y en el mismo orden.
      expect(text.indexOf(notParts), name).toBeLessThan(text.indexOf(notChina))
      expect(text.indexOf(notChina), name).toBeLessThan(
        text.indexOf('has_permission'),
      )
    }
    // UPDATE acota el nombre viejo Y el nuevo.
    for (const side of ['using', 'withCheck'] as const) {
      expect(p['vehicle_files_update_logistics']?.[side]).toContain(notParts)
      expect(p['vehicle_files_update_logistics']?.[side]).toContain(notChina)
    }
  })

  it('las de China exigen china.document.write y el prefijo, y nada de logística ni de repuestos', () => {
    for (const name of [
      'vehicle_files_insert_china',
      'vehicle_files_update_china',
      'vehicle_files_delete_china',
    ]) {
      const row = p[name]!
      const text = [row.using, row.withCheck].filter(Boolean).join('\n')
      expect(text, name).toContain("bucket_id = 'vehicle-files'::text")
      expect(text, name).toContain("starts_with(name, 'china/'::text)")
      expect(text, name).not.toContain('NOT COALESCE')
      expect(text, name).toContain(
        "has_permission('china.document.write'::text)",
      )
      expect(text, name).not.toContain('logistics.document.write')
      expect(text, name).not.toContain('parts.document.write')
    }
    expect(p['vehicle_files_update_china']?.using).toBeTruthy()
    expect(p['vehicle_files_update_china']?.withCheck).toBeTruthy()
  })

  it('las de repuestos no cambiaron: siguen pidiendo parts.document.write y el prefijo parts/', () => {
    for (const name of [
      'vehicle_files_insert_parts',
      'vehicle_files_update_parts',
      'vehicle_files_delete_parts',
    ]) {
      const row = p[name]!
      const text = [row.using, row.withCheck].filter(Boolean).join('\n')
      expect(text, name).toContain("starts_with(name, 'parts/'::text)")
      expect(text, name).toContain(
        "has_permission('parts.document.write'::text)",
      )
      expect(text, name).not.toContain('china')
    }
  })
})
