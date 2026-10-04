import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  MIGRATIONS_DIR,
  chinaDocumentsProbe,
  columnUpdateGrants,
  sqlCheckConstraint,
  sqlFunction,
  sqlPolicy,
  sqlStorageBucket,
  sqlTrigger,
  tablePolicies,
} from '../../../../test/sql-parity/catalog'
import { EVALUATOR_CASES } from '../../../../test/sql-parity/china-documents-probe'
import {
  MAX_FILE_BYTES,
  isRequirementMet,
  type DocumentRequirement,
} from '@/features/repuestos/lib/item-documents'
import type { ChinaDocument } from './unit-documents'

/**
 * C5 de `docs/flujos-por-origen.md` (§2.6, §6.3, §7.3, §12): los documentos de la unidad China. Cada
 * caso del criterio de terminado sale de la sonda de comportamiento
 * (`test/sql-parity/china-documents-probe.ts`: actores reales, RPC reales, dentro de un `BEGIN …
 * ROLLBACK`); lo que una sonda no puede probar —que el bloque de documentos sea el de Repuestos y el
 * de vehículos, el encabezado de la migración— se fija contra el texto.
 *
 * Las políticas de `storage.objects` las fija `china-storage.sql-parity.test.ts`; que lo que C5
 * redefine conserve su cuerpo de antes, `china-documents-bodies.test.ts`.
 *
 * No necesita una base levantada: ver la cabecera de `test/sql-parity/catalog.ts`.
 */

const probe = chinaDocumentsProbe()
const OK = { sqlstate: null, message: null }

const MIGRATION = '20261004130000_china_documents.sql'

function migrationText(file: string): string {
  return fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8')
}

describe('el evaluador de documentos: MISMAS reglas que repuestos (B6) y vehículos (A5b), mismos casos', () => {
  const cases = probe.evaluator.cases

  it('la sonda corrió todos los casos', () => {
    expect(Object.keys(cases).sort()).toEqual(
      EVALUATOR_CASES.map((c) => c.name).sort(),
    )
    // Y son bastantes para que «igual» diga algo.
    expect(EVALUATOR_CASES.length).toBeGreaterThanOrEqual(20)
  })

  it.each(EVALUATOR_CASES.map((c) => c.name))(
    '%s: China y repuestos devuelven lo mismo, código y mensaje byte a byte',
    (name) => {
      const c = cases[name]!
      expect(c.china).toEqual(c.part)
    },
  )

  it.each(EVALUATOR_CASES)(
    '$name: pasa o falla como se espera, nombrando lo que falta',
    (c) => {
      const out = cases[c.name]!.china
      if (c.unmet.length === 0) {
        expect(out).toEqual(OK)
        return
      }
      expect(out.sqlstate).toBe('P0001')
      expect(out.message).toMatch(
        /^Faltan documentos obligatorios para "Sonda C5 destino": /,
      )
      const named = (['uno', 'dos'] as const).filter((t) =>
        out.message?.includes(`Sonda C5 tipo ${t}`),
      )
      expect(named.sort()).toEqual([...c.unmet].sort())
    },
  )

  it('el detalle de la falta: tope excedido, formato y cantidad, en ese orden de prioridad', () => {
    expect(cases['tope excedido']!.china.message).toMatch(/\(hay 3, máx\. 2\)$/)
    expect(cases['sólo PDF con una imagen']!.china.message).toMatch(
      /\(sólo application\/pdf\)$/,
    )
    expect(cases['mínimo 2 con 1']!.china.message).toMatch(/\(1 de 2\)$/)
    // Con formato Y cantidad faltando, manda el formato (la causa más probable).
    expect(
      cases['una imagen y un nulo con mínimo 2 en PDF']!.china.message,
    ).toMatch(/\(sólo application\/pdf\)$/)
    // Un requisito con la forma de siempre no agrega detalle.
    expect(cases['sin documentos']!.china.message).toMatch(/tipo uno$/)
  })

  it('un mime_type NULL cuenta; una imagen no cuenta para «sólo PDF»', () => {
    expect(
      cases['un mime_type nulo cuenta para cualquier lista']!.china,
    ).toEqual(OK)
    expect(cases['sólo PDF con una imagen']!.china.sqlstate).toBe('P0001')
  })

  it('el espejo TS (isRequirementMet, con los archivos de una unidad) da el mismo veredicto que la base para cada caso', () => {
    for (const c of EVALUATOR_CASES) {
      const docs: ChinaDocument[] = c.docs
        .filter((d) => d.deleted !== true && d.elsewhere !== true)
        .map((d, i) => ({
          id: `d${i}`,
          unitId: 'u',
          documentTypeId: d.type,
          status: d.status,
          hasFile: d.status !== 'pending',
          filename: null,
          mimeType: d.mime,
          sizeBytes: null,
          notes: null,
          createdAt: '',
          uploadedBy: null,
          reviewedAt: null,
        }))
      const unmetByTs = c.requirements
        .filter((r) => r.blocking !== false)
        .filter((r) => {
          const requirement: DocumentRequirement = {
            stateId: 's',
            documentTypeId: r.type,
            documentTypeName: r.type,
            minFiles: r.min,
            maxFiles: r.max,
            allowedMimeTypes: r.mimes,
            isBlocking: true,
          }
          return !isRequirementMet(requirement, docs)
        })
        .map((r) => r.type)
        .sort()
      expect(unmetByTs, c.name).toEqual([...c.unmet].sort())
    }
  })

  it('el lote usa la misma cuenta, unidad por unidad: la que tiene su documento pasa y la otra dice qué le falta', () => {
    expect(probe.evaluator.batch).toEqual([
      { unit: 'Sonda C5 U1', ok: true, code: null, reason: null },
      {
        unit: 'Sonda C5 U2',
        ok: false,
        code: 'P0001',
        reason:
          'Faltan documentos obligatorios para "Sonda C5 destino": Sonda C5 tipo uno',
      },
    ])
  })
})

describe('el criterio de C5: un requisito «BL (solo PDF)» bloquea hasta que se aprueba un PDF', () => {
  const { bl } = probe
  const BLOCKED = {
    sqlstate: 'P0001',
    message:
      'Faltan documentos obligatorios para "Sonda C5 destino": BL (sólo application/pdf)',
  }

  it('sin documento, con un PDF subido SIN revisar y con una imagen aprobada, la unidad no se mueve y la base dice por qué', () => {
    expect(bl.noDocument).toEqual(BLOCKED)
    expect(bl.uploadedPdf).toEqual(BLOCKED)
    expect(bl.approvedImage).toEqual(BLOCKED)
  })

  it('con un tope de 1, dos PDF aprobados también bloquean', () => {
    expect(bl.overCap).toEqual({
      sqlstate: 'P0001',
      message:
        'Faltan documentos obligatorios para "Sonda C5 destino": BL (hay 2, máx. 1)',
    })
  })

  it('con el PDF aprobado la unidad se mueve de verdad', () => {
    expect(bl.approvedPdf).toEqual(OK)
    expect(bl.stateAfterEach).toEqual([
      'Sonda C5 inicial',
      'Sonda C5 inicial',
      'Sonda C5 inicial',
      'Sonda C5 destino',
    ])
  })
})

describe('change_china_unit_state: el bloque de documentos ES el de change_part_item_state, con los nombres de China', () => {
  /** Del `with doc_reqs` al cierre del `where`, sin comentarios y con una sola forma de espacios. */
  function docBlock(src: string): string {
    const a = src.indexOf('with doc_reqs as (')
    const marker =
      'where n_matching < min_files or (max_files is not null and n_matching > max_files);'
    const b = src.indexOf(marker, a)
    expect(a).toBeGreaterThanOrEqual(0)
    expect(b).toBeGreaterThan(a)
    return src
      .slice(a, b + marker.length)
      .replace(/--[^\n]*/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  }

  it('mismo texto una vez traducidos los nombres de tablas, alias y parámetros', () => {
    const parts = docBlock(sqlFunction('change_part_item_state').src)
    const china = docBlock(sqlFunction('change_china_unit_state').src)
      .replace(/china_unit_state_requirements/g, 'part_state_requirements')
      .replace(/china_document_types/g, 'part_document_types')
      .replace(/china_unit_documents/g, 'part_item_documents')
      .replace(/p_unit_id/g, 'p_item_id')
      .replace(/\bunit_id\b/g, 'item_id')
    expect(china).toBe(parts)
  })

  it('no nombra cotizaciones ni vehículos: el evaluador DEFINER no lee tablas de la papelera', () => {
    const src = sqlFunction('change_china_unit_state').src
    expect(src).not.toMatch(/\bquotes\b/)
    expect(src).not.toMatch(/\bvehicles\b/)
    expect(src).not.toMatch(/catalog_vehicles/)
  })

  it('repite su REVOKE estático a anon con la firma completa (un CREATE OR REPLACE no hereda el de la migración original)', () => {
    const sql = migrationText(MIGRATION)
    const sig =
      '"public"."change_china_unit_state"("p_unit_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid")'
    expect(sql).toContain(`REVOKE ALL ON FUNCTION ${sig} FROM PUBLIC;`)
    expect(sql).toContain(`REVOKE ALL ON FUNCTION ${sig} FROM "anon";`)
  })
})

describe('la tabla china_unit_documents', () => {
  const t = probe.table

  it('RLS prendida, anon sin ningún privilegio y authenticated sin privilegios de tabla de escritura', () => {
    expect(t.structure.rls).toBe(true)
    expect(t.structure.anon).toEqual({
      select: false,
      insert: false,
      update: false,
      delete: false,
    })
    expect(t.structure.authenticatedTable).toEqual({
      select: true,
      insert: false,
      update: false,
      delete: false,
    })
  })

  it('GRANT por columna: el cliente sólo inserta lo del archivo y sólo modifica estado y notas', () => {
    expect(t.structure.columnInsert).toEqual([
      'document_type_id',
      'filename',
      'mime_type',
      'notes',
      'size_bytes',
      'status',
      'storage_path',
      'unit_id',
    ])
    expect(t.structure.columnUpdate).toEqual(['notes', 'status'])
    expect(columnUpdateGrants('china_unit_documents')).toEqual([
      'notes',
      'status',
    ])
  })

  it('las FK de unidad y de tipo son RESTRICT; las de personas, SET NULL', () => {
    expect(t.structure.foreignKeys).toEqual({
      unit_id: 'r',
      document_type_id: 'r',
      uploaded_by: 'n',
      reviewed_by: 'n',
      deleted_by: 'n',
    })
  })

  it('tres políticas y ninguna de DELETE; leer exige china.unit.read y no ver las borradas, escribir exige china.document.write', () => {
    expect(
      tablePolicies('china_unit_documents')
        .map((p) => `${p.name}|${p.command}|${p.permissive}`)
        .sort(),
    ).toEqual([
      'china_unit_documents: editar|UPDATE|PERMISSIVE',
      'china_unit_documents: insertar|INSERT|PERMISSIVE',
      'china_unit_documents: leer|SELECT|PERMISSIVE',
    ])
    const read = sqlPolicy('china_unit_documents: leer')
    expect(read.using).toContain("has_permission('china.unit.read'")
    expect(read.using).toContain('deleted_at IS NULL')
    expect(sqlPolicy('china_unit_documents: insertar').withCheck).toContain(
      "has_permission('china.document.write'",
    )
    const edit = sqlPolicy('china_unit_documents: editar')
    expect(edit.using).toContain("has_permission('china.document.write'")
    expect(edit.withCheck).toContain("has_permission('china.document.write'")
  })

  it('el CHECK de la ruta exige china/ y la carpeta de la propia unidad; los demás completan la forma', () => {
    const d = sqlCheckConstraint(
      'china_unit_documents_storage_path_chk',
    ).definition
    expect(d).toContain("starts_with(storage_path, 'china/'::text)")
    expect(d).toContain(
      "split_part(storage_path, '/'::text, 2) = unit_id::text",
    )
    expect(
      sqlCheckConstraint('china_unit_documents_file_chk').definition,
    ).toContain("status = 'pending'::text")
    expect(
      sqlCheckConstraint('china_unit_documents_status_chk').definition,
    ).toContain(
      "'pending'::text, 'uploaded'::text, 'approved'::text, 'rejected'::text",
    )
  })

  it('índices: los vivos de una unidad, todos los de una unidad (para el borrado) y los aprobados de un (unidad, tipo), más el de la FK al tipo', () => {
    expect(t.structure.indexes).toEqual([
      'china_unit_documents_approved_idx',
      'china_unit_documents_pkey',
      'china_unit_documents_type_idx',
      'china_unit_documents_unit_alive_idx',
      'china_unit_documents_unit_idx',
    ])
  })

  it('quién subió y quién revisó lo pone la base: un trigger INVOKER, y el cliente no puede escribir esas columnas', () => {
    expect(t.structure.triggers).toEqual([
      'trg_china_unit_documents_stamp',
      'trg_china_unit_documents_upd',
    ])
    expect(sqlTrigger('trg_china_unit_documents_stamp').execFunction).toContain(
      'stamp_china_unit_document',
    )
    const fn = sqlFunction('stamp_china_unit_document')
    expect(fn.securityDefiner).toBe(false)
    expect(fn.src).toContain('auth.uid()')
    expect(t.insert.stamped).toEqual({
      uploadedByIsActor: true,
      status: 'uploaded',
    })
    expect(t.insert.spoofUploadedBy.sqlstate).toBe('42501')
    expect(t.review.spoofReviewedBy.sqlstate).toBe('42501')
    expect(t.review.spoofDeletedAt.sqlstate).toBe('42501')
  })

  it('subir: con china.document.write sí; sólo leer o nada, no (RLS, 42501)', () => {
    expect(t.insert.docs).toEqual(OK)
    expect(t.insert.read.sqlstate).toBe('42501')
    expect(t.insert.none.sqlstate).toBe('42501')
  })

  it('la forma: fuera de china/, bajo parts/, en la carpeta de otra unidad y «aprobado» sin archivo se rechazan (23514); «pendiente» sin archivo, no', () => {
    for (const key of [
      'outsideChina',
      'partsPrefix',
      'otherUnitFolder',
    ] as const) {
      expect(t.insert[key].sqlstate, key).toBe('23514')
      expect(t.insert[key].message, key).toContain(
        'china_unit_documents_storage_path_chk',
      )
    }
    expect(t.insert.approvedWithoutFile.sqlstate).toBe('23514')
    expect(t.insert.approvedWithoutFile.message).toContain(
      'china_unit_documents_file_chk',
    )
    expect(t.insert.pendingWithoutFile).toEqual(OK)
  })

  it('leer: con china.unit.read ve los documentos de la unidad; sin ella, ninguno', () => {
    expect(t.read).toEqual({ docs: 1, read: 1, none: 0 })
  })

  it('revisar: aprobar sella quién y cuándo; volver a «subido» lo vacía; sin permiso no toca nada', () => {
    expect(t.review.approve).toEqual(OK)
    expect(t.review.approved).toEqual({
      reviewedByIsActor: true,
      reviewedAtSet: true,
    })
    expect(t.review.revert).toEqual(OK)
    expect(t.review.reverted).toEqual({ reviewedBy: false, reviewedAt: false })
    expect(t.review.readOnlyRows).toBe(0)
  })

  it('borrar: no hay DELETE (42501); la RPC pide la clave, es suave y no se repite', () => {
    expect(t.delete.direct.sqlstate).toBe('42501')
    expect(t.delete.readOnly).toEqual({
      sqlstate: '42501',
      message: 'No tenés permiso para gestionar documentos de unidades China.',
    })
    expect(t.delete.docs).toEqual(OK)
    expect(t.delete.visibleAfter).toBe(0)
    // La fila sigue (borrada suave, con quién la borró).
    expect(t.delete.rowsAfterAsOwner).toBe(1)
    expect(t.delete.twice).toEqual({
      sqlstate: '23503',
      message: 'El documento <uuid> no existe: puede que ya lo hayan borrado.',
    })
  })
})

describe('una unidad o un tipo con documentos no se borra', () => {
  it('delete_china_unit: cuenta los documentos y rechaza con un mensaje legible, también los de borrado suave; sin documentos, pasa', () => {
    const message =
      'No se puede borrar la unidad «Sonda C5 U3»: tiene 1 documento. Los documentos son respaldo y se conservan; seguí su flujo hasta una fase final.'
    expect(probe.references.deleteUnit).toEqual({
      sqlstate: '23514',
      message,
    })
    expect(probe.references.deleteUnitSoftDeleted).toEqual({
      sqlstate: '23514',
      message,
    })
    expect(probe.references.deleteUnitWithoutDocs).toEqual(OK)
  })

  it('la FK es la red de abajo: saltándose la RPC, RESTRICT (23503)', () => {
    expect(probe.references.deleteUnitRawFk.sqlstate).toBe('23503')
    expect(probe.references.deleteUnitRawFk.message).toContain(
      'china_unit_documents_unit_id_fkey',
    )
  })

  it('delete_china_document_type: cuenta las referencias sola (sale de pg_constraint, documentos y requisitos) y rechaza', () => {
    expect(probe.catalog.delete.inUseByDocument).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar «Sonda C5 tipo uno»: está en uso (2 referencia(s)). Podés desactivarlo en su lugar: deja de ofrecerse y no toca lo que ya lo usa.',
    })
    expect(probe.catalog.delete.inUseByRequirement).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar «Sonda C5 pedido»: está en uso (1 referencia(s)). Podés desactivarlo en su lugar: deja de ofrecerse y no toca lo que ya lo usa.',
    })
    expect(probe.catalog.delete.free).toEqual(OK)
  })
})

describe('storage_object_refcount cuenta los objetos de china/', () => {
  it('uno, dos si lo comparten dos filas, también el de una fila borrada suave; un path desconocido, cero', () => {
    expect(probe.refcount).toMatchObject({
      one: 1,
      shared: 2,
      softDeleted: 1,
      unknown: 0,
    })
  })

  it('el objeto de repuestos con el mismo nombre de archivo se cuenta aparte (una fila suya, ninguna de China)', () => {
    expect(probe.refcount.otherPrefix).toBe(1)
  })

  it('un bucket fuera del mapa sigue siendo un error, nunca un cero', () => {
    expect(probe.refcount.unknownBucket.sqlstate).toBe('P0001')
    expect(probe.refcount.unknownBucket.message).toContain('no está en el mapa')
  })

  it('la rama de vehicle-files suma china_unit_documents y conserva a vehicle_documents, vehicle_expenses y part_item_documents', () => {
    const { src } = sqlFunction('storage_object_refcount')
    expect(src).toMatch(
      /from public\.china_unit_documents where storage_path = p_path/,
    )
    expect(src).toMatch(
      /from public\.part_item_documents where storage_path = p_path/,
    )
    expect(src).toMatch(
      /from public\.vehicle_documents where storage_path = p_path/,
    )
    expect(src).toMatch(
      /from public\.vehicle_expenses\s+where receipt_storage_path = p_path/,
    )
  })

  it('repite su REVOKE estático a anon', () => {
    const sql = migrationText(MIGRATION)
    const sig = '"public"."storage_object_refcount"("text", "text")'
    expect(sql).toContain(`REVOKE ALL ON FUNCTION ${sig} FROM PUBLIC;`)
    expect(sql).toContain(`REVOKE ALL ON FUNCTION ${sig} FROM "anon";`)
  })
})

describe('el catálogo propio de tipos de documento (decisión #6)', () => {
  const c = probe.catalog

  it('crear: con china.catalog.write sí; con sólo china.document.write o sin nada, no (42501); vacío 23514; duplicado 23505 sin distinguir mayúsculas ni espacios', () => {
    expect(c.create.owner).toEqual(OK)
    expect(c.create.docs.sqlstate).toBe('42501')
    expect(c.create.none.sqlstate).toBe('42501')
    expect(c.create.empty).toEqual({
      sqlstate: '23514',
      message: 'El nombre no puede estar vacío.',
    })
    expect(c.create.duplicate).toEqual({
      sqlstate: '23505',
      message: 'Ya existe «Sonda C5 nuevo» en los tipos de documento de China.',
    })
    expect(c.create.duplicateCaseAndSpaces.sqlstate).toBe('23505')
  })

  it('por la API cruda manda la RLS de china.catalog.write: el dueño inserta, quien sólo sube documentos no', () => {
    expect(c.create.directOwner).toEqual(OK)
    expect(c.create.directDocs.sqlstate).toBe('42501')
    expect(
      tablePolicies('china_document_types')
        .map((p) => `${p.name}|${p.command}|${p.permissive}`)
        .sort(),
    ).toEqual([
      'china_document_types: editar|UPDATE|PERMISSIVE',
      'china_document_types: eliminar|DELETE|PERMISSIVE',
      'china_document_types: insertar|INSERT|PERMISSIVE',
      'china_document_types: leer|SELECT|PERMISSIVE',
    ])
    expect(sqlPolicy('china_document_types: leer').using).toContain(
      "has_permission('china.unit.read'",
    )
    for (const name of [
      'china_document_types: insertar',
      'china_document_types: editar',
      'china_document_types: eliminar',
    ]) {
      const p = sqlPolicy(name)
      expect([p.using, p.withCheck].filter(Boolean).join('\n'), name).toContain(
        "has_permission('china.catalog.write'",
      )
    }
  })

  it('leer: con china.unit.read se ve el catálogo; sin ella, nada', () => {
    expect(c.read).toEqual({ docs: 3, read: 3, none: 0, owner: 3 })
  })

  it('renombrar: sin cambio real no escribe; nombre repetido 23505, inexistente 23503, vacío 23514, sin la clave 42501', () => {
    expect(c.update.ok).toEqual(OK)
    expect(c.update.unchanged).toEqual(OK)
    expect(c.update.duplicate.sqlstate).toBe('23505')
    expect(c.update.notFound.sqlstate).toBe('23503')
    expect(c.update.empty.sqlstate).toBe('23514')
    expect(c.update.docs.sqlstate).toBe('42501')
  })

  it('desactivar: deja el tipo sin ofrecerse, no chequea referencias y repetirlo no hace nada', () => {
    expect(c.setActive.off).toEqual(OK)
    expect(c.setActive.isActiveAfter).toBe(false)
    expect(c.setActive.sameValue).toEqual(OK)
    expect(c.setActive.notFound.sqlstate).toBe('23503')
    expect(c.setActive.docs.sqlstate).toBe('42501')
  })

  it('reordenar: el swap intercambia los dos lugares; con el mismo id no hace nada; inexistente 23503; sin la clave 42501', () => {
    expect(c.swap.ok).toEqual(OK)
    // «tipo uno» tenía 9810 y «tipo dos» 9820: quedaron cruzados.
    expect(c.swap.sortOrderAfter).toEqual([9820, 9810])
    expect(c.swap.sameId).toEqual(OK)
    expect(c.swap.notFound.sqlstate).toBe('23503')
    expect(c.swap.docs.sqlstate).toBe('42501')
  })

  it('las referencias por tipo cuentan documentos (también de borrado suave) y requisitos; sólo las ve quien edita el catálogo', () => {
    expect(c.referenceCounts.owner).toEqual([
      { name: 'Sonda C5 pedido', count: 1 },
      { name: 'Sonda C5 tipo dos', count: 2 },
      { name: 'Sonda C5 tipo uno', count: 2 },
    ])
    expect(c.referenceCounts.docs.sqlstate).toBe('42501')
  })

  it('borrar: inexistente 23503, sin la clave 42501', () => {
    expect(c.delete.notFound.sqlstate).toBe('23503')
    expect(c.delete.docs).toEqual({
      sqlstate: '42501',
      message: 'No tenés permiso para editar los tipos de documento de China.',
    })
  })

  it('se audita con los verbos de siempre y target_table = china_document_types, con un nombre legible', () => {
    expect(c.audit).toEqual([
      ['document_type_created', 'china_document_types', 'Sonda C5 nuevo'],
      ['document_type_updated', 'china_document_types', 'Sonda C5 renombrado'],
      ['document_type_updated', 'china_document_types', 'Sonda C5 renombrado'],
      ['document_type_updated', 'china_document_types', 'Sonda C5 tipo uno'],
      ['document_type_updated', 'china_document_types', 'Sonda C5 tipo dos'],
      ['document_type_deleted', 'china_document_types', 'Sonda C5 renombrado'],
    ])
  })

  it('las seis RPC son SECURITY DEFINER, con search_path fijo y su clave', () => {
    for (const name of [
      'create_china_document_type',
      'update_china_document_type',
      'set_china_document_type_active',
      'swap_china_document_type_sort_order',
      'get_china_document_type_reference_counts',
      'delete_china_document_type',
    ]) {
      const fn = sqlFunction(name)
      expect(fn.securityDefiner, name).toBe(true)
      expect(fn.config, name).toContain('search_path=public')
      expect(fn.src, name).toContain("has_permission('china.catalog.write')")
      expect(fn.src, name).toContain("errcode = '42501'")
    }
  })

  it('nombra el unique de la tabla: dos con el mismo nombre (sin mayúsculas ni espacios) no conviven', () => {
    const sql = migrationText(MIGRATION)
    expect(sql).toContain(
      'CREATE UNIQUE INDEX "china_document_types_name_key" ON "public"."china_document_types" USING "btree" (("lower"("btrim"("name"))));',
    )
  })
})

describe('la RPC de borrado suave y las claves', () => {
  it('delete_china_unit_document es SECURITY DEFINER, con search_path fijo, y nombra su clave', () => {
    const fn = sqlFunction('delete_china_unit_document')
    expect(fn.securityDefiner).toBe(true)
    expect(fn.config).toContain('search_path=public')
    expect(fn.src).toContain("has_permission('china.document.write')")
    expect(fn.src).toContain("errcode = '42501'")
    // Borrado suave y nada más: no toca Storage ni borra la fila.
    expect(fn.src).toMatch(
      /set deleted_at = now\(\), deleted_by = auth\.uid\(\)/,
    )
    expect(fn.src).not.toMatch(/delete from/i)
    expect(fn.src).not.toMatch(/storage\./)
  })

  it('china.document.write y china.catalog.write: módulo china, las tienen owner y admin (y ningún otro rol de sistema) y su enforced_at nombra lo que protegen', () => {
    expect(probe.keys.rows).toEqual({
      'china.document.write': {
        module: 'china',
        resource: 'document',
        action: 'write',
      },
      'china.catalog.write': {
        module: 'china',
        resource: 'catalog',
        action: 'write',
      },
    })
    expect(probe.keys.holders).toEqual({
      'china.document.write': ['admin', 'owner'],
      'china.catalog.write': ['admin', 'owner'],
    })
    const doc = probe.keys.enforcedAt['china.document.write']
    expect(doc).toContain('rls:china_unit_documents(insert,update)')
    expect(doc).toContain('fn:delete_china_unit_document')
    expect(doc).toContain('storage:vehicle-files(china/')
    const cat = probe.keys.enforcedAt['china.catalog.write']
    expect(cat).toContain('rls:china_document_types(insert,update,delete)')
    for (const fn of [
      'create_china_document_type',
      'update_china_document_type',
      'set_china_document_type_active',
      'swap_china_document_type_sort_order',
      'get_china_document_type_reference_counts',
      'delete_china_document_type',
    ]) {
      expect(cat).toContain(`fn:${fn}`)
    }
  })

  it('china.unit.read suma las dos tablas nuevas a su enforced_at', () => {
    expect(probe.keys.unitReadEnforcedAt).toContain(
      'rls:china_unit_documents(select)',
    )
    expect(probe.keys.unitReadEnforcedAt).toContain(
      'rls:china_document_types(select)',
    )
  })

  it('el tope de tamaño de la UI es el del bucket que comparte con logística y repuestos', () => {
    expect(sqlStorageBucket('vehicle-files').fileSizeLimit).toBe(MAX_FILE_BYTES)
  })
})

describe('el encabezado de la migración', () => {
  const sql = migrationText(MIGRATION)
  // El encabezado son comentarios de línea: se les saca el «-- » para leerlo como texto.
  const header = sql
    .slice(0, sql.indexOf('BEGIN;'))
    .split('\n')
    .map((l) => l.replace(/^-- ?/, ''))
    .join('\n')

  it('avisa que CAMBIA POLÍTICAS DE STORAGE EN PRODUCCIÓN y dice qué se mide y dónde', () => {
    expect(header).toContain(
      'ESTA MIGRACIÓN CAMBIA POLÍTICAS DE STORAGE EN PRODUCCIÓN',
    )
    expect(header).toContain('test/sql-parity/china-storage-probe.ts')
    expect(header).toContain('dueño, admin, asesor sin claves')
  })

  it('trae la consulta de SOLO LECTURA que cuenta los objetos de vehicle-files con prefijo china/ (tiene que dar 0 en producción antes del deploy)', () => {
    expect(header).toContain('ANTES DE DESPLEGAR A PRODUCCIÓN')
    expect(header).toMatch(
      /select count\(\*\) as objetos_con_prefijo_china\s+from storage\.objects\s+where bucket_id = 'vehicle-files'\s+and starts_with\(name, 'china\/'\);/,
    )
    expect(header).toMatch(/Esta consulta tiene que\s+devolver 0/)
  })

  it("la consulta usa el MISMO predicado que las políticas: starts_with(name, 'china/')", () => {
    expect(sql).toContain(
      'NOT COALESCE("starts_with"("name", \'china/\'::"text"), false)',
    )
    expect(sql).toContain('"starts_with"("name", \'china/\'::"text") AND')
  })
})
