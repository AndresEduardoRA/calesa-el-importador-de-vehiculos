import { describe, expect, it } from 'vitest'

import {
  readMigration,
  columnUpdateGrants,
  historyFiles,
  partItemDocumentsProbe,
  sqlCheckConstraint,
  sqlFunction,
  sqlPolicy,
  sqlStorageBucket,
  sqlTrigger,
  tablePoliciesWithoutLock,
} from '../../../../test/sql-parity/catalog'
import { EVALUATOR_CASES } from '../../../../test/sql-parity/part-item-documents-probe'
import {
  MAX_FILE_BYTES,
  isRequirementMet,
  type DocumentRequirement,
  type PartDocument,
} from './item-documents'

/**
 * B6 de `docs/repuestos-y-flujos.md` (§2.2, §5.1, §6.4, §6.7, §12): los documentos
 * de los repuestos. Cada caso del criterio de terminado sale de la sonda de
 * comportamiento (`test/sql-parity/part-item-documents-probe.ts`: actores reales,
 * RPC reales, dentro de un `BEGIN … ROLLBACK`); lo que una sonda no puede probar
 * —que el resto de `change_part_item_state` no cambió, que la rama de documentos
 * sea la de vehículos, el encabezado de la migración— se fija contra el texto.
 *
 * Las políticas de `storage.objects` las fija `part-storage.sql-parity.test.ts`.
 *
 * No necesita una base levantada: ver la cabecera de `test/sql-parity/catalog.ts`.
 */

const probe = partItemDocumentsProbe()
const OK = { sqlstate: null, message: null }

const MIGRATION = '20261002290000_part_item_documents.sql'
const PREVIOUS = '20261002220000_conflict_sqlstate_pt409.sql'

function migrationText(file: string): string {
  return readMigration(file)
}

describe('el evaluador de documentos: MISMAS reglas que vehículos (A5b), mismos casos', () => {
  const cases = probe.evaluator.cases

  it('la sonda corrió todos los casos', () => {
    expect(Object.keys(cases).sort()).toEqual(
      EVALUATOR_CASES.map((c) => c.name).sort(),
    )
    // Y son bastantes para que «igual» diga algo.
    expect(EVALUATOR_CASES.length).toBeGreaterThanOrEqual(20)
  })

  it.each(EVALUATOR_CASES.map((c) => c.name))(
    '%s: repuestos y vehículos devuelven lo mismo, código y mensaje byte a byte',
    (name) => {
      const c = cases[name]!
      expect(c.part).toEqual(c.vehicle)
    },
  )

  it.each(EVALUATOR_CASES)(
    '$name: pasa o falla como se espera, nombrando lo que falta',
    (c) => {
      const out = cases[c.name]!.part
      if (c.unmet.length === 0) {
        expect(out).toEqual(OK)
        return
      }
      expect(out.sqlstate).toBe('P0001')
      expect(out.message).toMatch(
        /^Faltan documentos obligatorios para "Sonda B6 destino": /,
      )
      const named = (['uno', 'dos'] as const).filter((t) =>
        out.message?.includes(`Sonda B6 tipo ${t}`),
      )
      expect(named.sort()).toEqual([...c.unmet].sort())
    },
  )

  it('el detalle de la falta: tope excedido, formato y cantidad, en ese orden de prioridad', () => {
    expect(cases['tope excedido']!.part.message).toMatch(/\(hay 3, máx\. 2\)$/)
    expect(cases['sólo PDF con una imagen']!.part.message).toMatch(
      /\(sólo application\/pdf\)$/,
    )
    expect(cases['mínimo 2 con 1']!.part.message).toMatch(/\(1 de 2\)$/)
    // Con formato Y cantidad faltando, manda el formato (la causa más probable).
    expect(
      cases['una imagen y un nulo con mínimo 2 en PDF']!.part.message,
    ).toMatch(/\(sólo application\/pdf\)$/)
    // Un requisito con la forma de siempre no agrega detalle.
    expect(cases['sin documentos']!.part.message).toMatch(/tipo uno$/)
  })

  it('un mime_type NULL cuenta; una imagen no cuenta para «sólo PDF»', () => {
    expect(
      cases['un mime_type nulo cuenta para cualquier lista']!.part,
    ).toEqual(OK)
    expect(cases['sólo PDF con una imagen']!.part.sqlstate).toBe('P0001')
  })

  it('el espejo TS (isRequirementMet) da el mismo veredicto que la base para cada caso', () => {
    for (const c of EVALUATOR_CASES) {
      const docs: PartDocument[] = c.docs
        .filter((d) => d.deleted !== true && d.elsewhere !== true)
        .map((d, i) => ({
          id: `d${i}`,
          itemId: 'i',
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

  it('el lote usa la misma cuenta, ítem por ítem: el que tiene su documento pasa y el otro dice qué le falta', () => {
    expect(probe.evaluator.batch).toEqual([
      { item: 'Sonda B6 i1', ok: true, code: null, reason: null },
      {
        item: 'Sonda B6 i2',
        ok: false,
        code: 'P0001',
        reason:
          'Faltan documentos obligatorios para "Sonda B6 destino": Sonda B6 tipo uno',
      },
    ])
  })
})

describe('change_part_item_state: la rama de documentos es el ÚNICO cambio', () => {
  const HEAD = 'CREATE OR REPLACE FUNCTION "public"."change_part_item_state"('

  function functionText(file: string): string[] {
    const sql = migrationText(file)
    const start = sql.indexOf(HEAD)
    expect(
      start,
      `${file} no define change_part_item_state`,
    ).toBeGreaterThanOrEqual(0)
    const end = sql.indexOf('\n$$;', start)
    return sql
      .slice(start, end)
      .split('\n')
      .map((l) => l.trim())
  }

  /** Saca las líneas de [desde, hasta] (inclusive) y devuelve lo que queda y lo sacado. */
  function cut(lines: string[], from: string, to: string) {
    const a = lines.findIndex((l) => l.startsWith(from))
    const b = lines.findIndex((l, i) => i >= a && l === to)
    expect(a, `no está «${from}»`).toBeGreaterThanOrEqual(0)
    expect(b, `no está «${to}»`).toBeGreaterThanOrEqual(a)
    return {
      rest: [...lines.slice(0, a), ...lines.slice(b + 1)],
      block: lines.slice(a, b + 1),
    }
  }

  const before = cut(
    functionText(PREVIOUS),
    '-- DOCUMENTOS — part_item_documents nace en B6',
    "and req.kind = 'document';",
  )
  const after = cut(
    functionText(MIGRATION),
    '-- DOCUMENTOS (B6) — la cuenta real',
    'where n_matching < min_files or (max_files is not null and n_matching > max_files);',
  )

  it('todo lo demás —firma, gate parts.item.advance, candado, PT409, destino, transición, roles, datos, historial, auditoría— es idéntico línea por línea', () => {
    expect(after.rest).toEqual(before.rest)
  })

  it('lo reemplazado es la consulta provisoria («nunca se cumple»)', () => {
    expect(before.block.join('\n')).toContain(
      "format(' (0 de %s)', req.min_files)",
    )
    expect(after.block.join('\n')).not.toContain('(0 de')
    expect(after.block.join('\n')).toContain('part_item_documents')
  })

  it('el cuerpo vigente de la base es el de la última migración que la define: C6, que parte de E2, que parte de ésta, las dos con sólo inserciones', () => {
    const definers = historyFiles().filter((f) =>
      migrationText(f).includes(HEAD),
    )
    // E2 (docs/flujos-por-origen.md §3.2) la redefine desde este cuerpo y con sólo
    // inserciones (flow-waits-evaluation-bodies.test.ts lo fija línea por línea), y C6 desde el de
    // E2, también con sólo inserciones (la espera a una fase de China: china-parts-bodies.test.ts).
    // Ninguna otra.
    expect(definers.slice(-3)).toEqual([
      MIGRATION,
      '20261003200000_flow_waits_evaluation.sql',
      '20261004140000_china_parts.sql',
    ])
    const sql = migrationText(definers.at(-1)!)
    const start = sql.indexOf(HEAD)
    const bodyStart = sql.indexOf('AS $$', start) + 'AS $$'.length
    const bodyEnd = sql.indexOf('\n$$;', start)
    expect(sqlFunction('change_part_item_state').src.trim()).toBe(
      sql.slice(bodyStart, bodyEnd).trim(),
    )
  })

  it('repite su REVOKE estático a anon con la firma completa (un CREATE OR REPLACE no hereda el de la migración original)', () => {
    const sql = migrationText(MIGRATION)
    const sig =
      '"public"."change_part_item_state"("p_item_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid")'
    expect(sql).toContain(`REVOKE ALL ON FUNCTION ${sig} FROM PUBLIC;`)
    expect(sql).toContain(`REVOKE ALL ON FUNCTION ${sig} FROM "anon";`)
  })

  it('no nombra vehículos: el evaluador DEFINER no lee tablas de la papelera', () => {
    expect(sqlFunction('change_part_item_state').src).not.toMatch(/vehicles/)
  })
})

/** La línea del vencimiento (paso 4, 20261008150000), con una sola forma de espacios. */
const VEHICLE_EXPIRY_LINE =
  "and (vd.expires_on is null or vd.expires_on >= (now() at time zone 'America/La_Paz')::date)"

describe('el bloque de documentos ES el de change_vehicle_state, con los nombres de repuestos', () => {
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

  it('mismo texto una vez traducidos los nombres de tablas, alias y parámetros (salvo el vencimiento, que es sólo de vehículos)', () => {
    // El paso 4 (20261008150000) agrega a vehículos la línea del vencimiento: es una divergencia
    // DECLARADA, no un descuido (extenderla a repuestos y China es otra decisión, diseño §9). Se quita
    // esa línea, exacta, antes de comparar; el test de abajo fija que existe sólo en vehículos.
    const vehicles = docBlock(sqlFunction('change_vehicle_state').src).replace(
      `${VEHICLE_EXPIRY_LINE} `,
      '',
    )
    expect(vehicles).not.toContain('expires_on')
    const parts = docBlock(sqlFunction('change_part_item_state').src)
      .replace(/part_state_requirements/g, 'vehicle_state_requirements')
      .replace(/part_document_types/g, 'document_types')
      .replace(/part_item_documents/g, 'vehicle_documents')
      .replace(/\bpd\b/g, 'vd')
      .replace(/p_item_id/g, 'p_vehicle_id')
      .replace(/\bitem_id\b/g, 'vehicle_id')
    expect(parts).toBe(vehicles)
  })

  it('la línea del vencimiento existe SÓLO en vehículos: una vez en cada copia de la cuenta, y en ninguna de repuestos ni de China', () => {
    for (const fn of [
      'change_vehicle_state',
      '_vehicle_doc_requirement_counts',
      '_vehicle_doc_matching_count',
    ]) {
      expect(
        sqlFunction(fn).src.split(VEHICLE_EXPIRY_LINE).length - 1,
        fn,
      ).toBe(1)
    }
    for (const fn of [
      'change_part_item_state',
      '_part_item_doc_requirement_counts',
      '_part_item_doc_matching_count',
      'change_china_unit_state',
      '_china_unit_doc_requirement_counts',
      '_china_unit_doc_matching_count',
    ]) {
      expect(sqlFunction(fn).src, fn).not.toMatch(/expires_on/)
    }
  })
})

describe('la tabla part_item_documents', () => {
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
      'item_id',
      'mime_type',
      'notes',
      'size_bytes',
      'status',
      'storage_path',
    ])
    expect(t.structure.columnUpdate).toEqual(['notes', 'status'])
    expect(columnUpdateGrants('part_item_documents')).toEqual([
      'notes',
      'status',
    ])
  })

  it('las FK de repuesto y de tipo son RESTRICT; las de personas, SET NULL', () => {
    expect(t.structure.foreignKeys).toEqual({
      item_id: 'r',
      document_type_id: 'r',
      uploaded_by: 'n',
      reviewed_by: 'n',
      deleted_by: 'n',
    })
  })

  it('tres políticas y ninguna de DELETE; leer exige parts.project.read y no ver las borradas, escribir exige parts.document.write', () => {
    expect(
      tablePoliciesWithoutLock('part_item_documents')
        .map((p) => `${p.name}|${p.command}|${p.permissive}`)
        .sort(),
    ).toEqual([
      'part_item_documents: editar|UPDATE|PERMISSIVE',
      'part_item_documents: insertar|INSERT|PERMISSIVE',
      'part_item_documents: leer|SELECT|PERMISSIVE',
    ])
    const read = sqlPolicy('part_item_documents: leer')
    expect(read.using).toContain("has_permission('parts.project.read'")
    expect(read.using).toContain('deleted_at IS NULL')
    expect(sqlPolicy('part_item_documents: insertar').withCheck).toContain(
      "has_permission('parts.document.write'",
    )
    const edit = sqlPolicy('part_item_documents: editar')
    expect(edit.using).toContain("has_permission('parts.document.write'")
    expect(edit.withCheck).toContain("has_permission('parts.document.write'")
  })

  it('el CHECK de la ruta exige parts/ y la carpeta del propio ítem; los demás completan la forma', () => {
    const d = sqlCheckConstraint(
      'part_item_documents_storage_path_chk',
    ).definition
    expect(d).toContain("starts_with(storage_path, 'parts/'::text)")
    expect(d).toContain(
      "split_part(storage_path, '/'::text, 3) = item_id::text",
    )
    expect(
      sqlCheckConstraint('part_item_documents_file_chk').definition,
    ).toContain("status = 'pending'::text")
    expect(
      sqlCheckConstraint('part_item_documents_status_chk').definition,
    ).toContain(
      "'pending'::text, 'uploaded'::text, 'approved'::text, 'rejected'::text",
    )
  })

  it('índices: los vivos de un ítem y los aprobados de un (ítem, tipo), más el de la FK al tipo', () => {
    expect(t.structure.indexes).toEqual([
      'part_item_documents_approved_idx',
      'part_item_documents_item_alive_idx',
      'part_item_documents_pkey',
      'part_item_documents_type_idx',
    ])
  })

  it('quién subió y quién revisó lo pone la base: un trigger INVOKER, y el cliente no puede escribir esas columnas', () => {
    expect(t.structure.triggers).toEqual([
      'trg_part_item_documents_stamp',
      'trg_part_item_documents_upd',
    ])
    expect(sqlTrigger('trg_part_item_documents_stamp').execFunction).toContain(
      'stamp_part_item_document',
    )
    const fn = sqlFunction('stamp_part_item_document')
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

  it('subir: con parts.document.write sí; sólo leer o nada, no (RLS, 42501)', () => {
    expect(t.insert.docs).toEqual(OK)
    expect(t.insert.read.sqlstate).toBe('42501')
    expect(t.insert.none.sqlstate).toBe('42501')
  })

  it('la forma: fuera de parts/, en la carpeta de otro ítem y «aprobado» sin archivo se rechazan (23514); «pendiente» sin archivo, no', () => {
    expect(t.insert.outsideParts.sqlstate).toBe('23514')
    expect(t.insert.outsideParts.message).toContain(
      'part_item_documents_storage_path_chk',
    )
    expect(t.insert.otherItemFolder.sqlstate).toBe('23514')
    expect(t.insert.otherItemFolder.message).toContain(
      'part_item_documents_storage_path_chk',
    )
    expect(t.insert.approvedWithoutFile.sqlstate).toBe('23514')
    expect(t.insert.approvedWithoutFile.message).toContain(
      'part_item_documents_file_chk',
    )
    expect(t.insert.pendingWithoutFile).toEqual(OK)
  })

  it('leer: con parts.project.read ve los documentos del ítem; sin ella, ninguno', () => {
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
      message: 'No tenés permiso para gestionar documentos de repuestos.',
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

describe('un repuesto o un tipo con documentos no se borra', () => {
  it('delete_part_item: lo frena la FK y lo traduce con un mensaje legible; sin documentos, pasa', () => {
    expect(probe.references.deleteItem).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar el repuesto «Sonda B6 i3»: todavía tiene datos que dependen de él.',
    })
    expect(probe.references.deleteItemWithoutDocs).toEqual(OK)
  })

  it('delete_parts_catalog_entry: cuenta la referencia sola (sale de pg_constraint) y rechaza', () => {
    expect(probe.references.deleteType).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar «Sonda B6 tipo uno»: está en uso (1 referencia(s)). Podés desactivarlo en su lugar: deja de ofrecerse y no toca lo que ya lo usa.',
    })
  })
})

describe('storage_object_refcount cuenta los objetos de parts/', () => {
  it('uno, dos si lo comparten dos filas, también el de una fila borrada suave; un path desconocido, cero', () => {
    expect(probe.refcount).toMatchObject({
      one: 1,
      shared: 2,
      softDeleted: 1,
      unknown: 0,
    })
  })

  it('un bucket fuera del mapa sigue siendo un error, nunca un cero', () => {
    expect(probe.refcount.unknownBucket.sqlstate).toBe('P0001')
    expect(probe.refcount.unknownBucket.message).toContain('no está en el mapa')
  })

  it('la rama de vehicle-files suma part_item_documents y conserva a vehicle_documents y vehicle_expenses', () => {
    const { src } = sqlFunction('storage_object_refcount')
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

describe('la RPC de borrado suave y la clave', () => {
  it('delete_part_item_document es SECURITY DEFINER, con search_path fijo, y nombra su clave', () => {
    const fn = sqlFunction('delete_part_item_document')
    expect(fn.securityDefiner).toBe(true)
    expect(fn.config).toContain('search_path=public')
    expect(fn.src).toContain("has_permission('parts.document.write')")
    expect(fn.src).toContain("errcode = '42501'")
    // Borrado suave y nada más: no toca Storage ni borra la fila.
    expect(fn.src).toMatch(
      /set deleted_at = now\(\), deleted_by = auth\.uid\(\)/,
    )
    expect(fn.src).not.toMatch(/delete from/i)
    expect(fn.src).not.toMatch(/storage\./)
  })

  it('parts.document.write: módulo parts, la tienen owner y admin (y ningún otro rol de sistema) y su enforced_at nombra la tabla, la RPC y el prefijo', () => {
    expect(probe.key.row).toEqual({
      module: 'parts',
      resource: 'document',
      action: 'write',
    })
    expect(probe.key.holders).toEqual({ owner: true, admin: true })
    expect(probe.key.enforcedAt).toContain(
      'rls:part_item_documents(insert,update)',
    )
    expect(probe.key.enforcedAt).toContain('fn:delete_part_item_document')
    expect(probe.key.enforcedAt).toContain('storage:vehicle-files(parts/')
  })

  it('el tope de tamaño de la UI es el del bucket que comparte con logística', () => {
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

  it('trae la consulta de SOLO LECTURA que cuenta los objetos de vehicle-files con prefijo parts/ (tiene que dar 0 en producción antes del deploy)', () => {
    expect(header).toContain('ANTES DE DESPLEGAR A PRODUCCIÓN')
    expect(header).toMatch(
      /select count\(\*\) as objetos_con_prefijo_parts\s+from storage\.objects\s+where bucket_id = 'vehicle-files'\s+and starts_with\(name, 'parts\/'\);/,
    )
    expect(header).toMatch(/Esta consulta tiene que\s+devolver 0/)
  })

  it("la consulta usa el MISMO predicado que las políticas: starts_with(name, 'parts/')", () => {
    expect(sql).toContain(
      'NOT COALESCE("starts_with"("name", \'parts/\'::"text"), false)',
    )
    expect(sql).toContain('"starts_with"("name", \'parts/\'::"text") AND')
  })
})
