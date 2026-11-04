import { describe, expect, it } from 'vitest'

import {
  readMigration,
  historyFiles,
  sqlFunction,
} from '../../../../test/sql-parity/catalog'

/**
 * C5 (docs/flujos-por-origen.md §9, §10.2, §10.3): **qué conserva y qué cambia cada objeto que C5
 * redefine** (`supabase/migrations/20261004130000_china_documents.sql`).
 *
 *  1. **Las funciones de China que C1 y C2 definieron** (`add_china_unit_state_requirement`,
 *     `set_…_blocking`, `set_…_shape`, `remove_…`, el trigger de forma, `change_china_unit_state` y
 *     `delete_china_unit`) se redefinen desde su cuerpo vigente en `main`. No están en producción
 *     (la tanda de flujos tampoco), pero la forma de garantizar que su comportamiento previo no
 *     cambió es la de C1 y C2: cada línea de código vigente sobrevive entera y en orden salvo las
 *     que se QUITAN, y las que se AGREGAN son una lista literal. Los comentarios sí cambian (el de
 *     C1 anunciaba lo que este paso hace) y se ignoran, igual que los espacios de alineación.
 *     Lo que las inserciones HACEN lo miden las sondas de `china-documents.sql-parity.test.ts` y de
 *     `china-flow-config.sql-parity.test.ts`.
 *  2. **`storage_object_refcount` y las tres políticas de logística de `storage.objects` SÍ están
 *     en producción** (§10.3): se tocan sólo con inserciones. El refcount gana UNA línea y cada
 *     política una condición, y nada de lo que decían se reescribe: quitando lo agregado queda,
 *     carácter por carácter, el cuerpo vigente de 20261002290000. Que logística siga haciendo lo
 *     mismo con un documento de USA lo mide `china-storage.sql-parity.test.ts`.
 */

const CURRENT = '20261004130000_china_documents.sql'

function read(file: string): string {
  return readMigration(file)
}

/** El cuerpo (entre `AS $$` y `$$;`) de la definición de `name` en `file`. */
function bodyOf(file: string, name: string): string {
  const sql = read(file)
  const head = `CREATE OR REPLACE FUNCTION "public"."${name}"`
  const start = sql.indexOf(head)
  expect(start, `${file} no define ${name}`).toBeGreaterThanOrEqual(0)
  const open = sql.indexOf('AS $$', start)
  const end = sql.indexOf('\n$$;', open)
  return sql.slice(open + 'AS $$'.length, end)
}

/** Las líneas de código: sin comentarios de línea, sin líneas en blanco y con una sola forma de espacios. */
function codeLines(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l !== '' && !l.startsWith('--'))
}

/** Qué se quita y qué se agrega de `before` a `after` (subsecuencia común más larga). */
function diff(before: string[], after: string[]) {
  const n = before.length
  const m = after.length
  const lcs: number[][] = Array.from({ length: n + 1 }, () =>
    new Array<number>(m + 1).fill(0),
  )
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i]![j] =
        before[i] === after[j]
          ? lcs[i + 1]![j + 1]! + 1
          : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!)
    }
  }
  const removed: string[] = []
  const added: string[] = []
  let i = 0
  let j = 0
  while (i < n || j < m) {
    if (i < n && j < m && before[i] === after[j]) {
      i++
      j++
    } else if (j >= m || (i < n && lcs[i + 1]![j]! >= lcs[i]![j + 1]!)) {
      removed.push(before[i]!)
      i++
    } else {
      added.push(after[j]!)
      j++
    }
  }
  return { removed, added }
}

interface BodyChange {
  /** La migración que definía el cuerpo vigente hasta C4. */
  previous: string
  /** Las líneas de código vigentes que C5 quita (o reescribe: entran de nuevo en `added`). */
  removed: string[]
  /** Las líneas de código que C5 agrega. */
  added: string[]
  /**
   * La migración POSTERIOR que vuelve a redefinir el objeto, si la hay (C6 con `delete_china_unit`):
   * C5 deja de ser la última definición pero sigue siendo el cuerpo de partida de esa redefinición,
   * cuyo cambio fija `china-parts-bodies.test.ts`.
   */
  redefinedBy?: string
}

const CHANGES: Record<string, BodyChange> = {
  change_china_unit_state: {
    previous: '20261003230000_china_units.sql',
    removed: [
      'if v_missing_fields is not null then',
      'if v_missing_fields is not null then',
    ],
    added: [
      'v_missing_docs text;',
      'with doc_reqs as (',
      'select req.id, req.min_files, req.max_files, req.allowed_mime_types,',
      'dt.name as doc_name,',
      'count(pd.id) filter (',
      `where pd.status = 'approved' and pd.deleted_at is null`,
      'and (req.allowed_mime_types is null',
      'or pd.mime_type is null',
      'or pd.mime_type = any(req.allowed_mime_types))',
      ') as n_matching',
      'from public.china_unit_state_requirements req',
      'join public.china_document_types dt on dt.id = req.document_type_id',
      'left join public.china_unit_documents pd',
      'on pd.unit_id = p_unit_id',
      'and pd.document_type_id = req.document_type_id',
      'where req.state_id = p_to_state_id',
      'and req.is_blocking',
      `and req.kind = 'document'`,
      'group by req.id, req.min_files, req.max_files, req.allowed_mime_types, dt.name',
      ')',
      'select string_agg(',
      'doc_name || case',
      'when max_files is not null and n_matching > max_files',
      `then format(' (hay %s, máx. %s)', n_matching, max_files)`,
      'when allowed_mime_types is not null',
      `then format(' (sólo %s)', array_to_string(allowed_mime_types, '/'))`,
      'when min_files > 1',
      `then format(' (%s de %s)', n_matching, min_files)`,
      `else ''`,
      'end,',
      `', ' order by doc_name`,
      ')',
      'into v_missing_docs',
      'from doc_reqs',
      'where n_matching < min_files or (max_files is not null and n_matching > max_files);',
      'if v_missing_docs is not null and v_missing_fields is not null then',
      `raise exception 'Faltan documentos obligatorios para "%": %. Faltan datos obligatorios: %. Faltan esperas obligatorias: %', v_dest.name, v_missing_docs, v_missing_fields, v_missing_waits;`,
      'elsif v_missing_docs is not null then',
      `raise exception 'Faltan documentos obligatorios para "%": %. Faltan esperas obligatorias: %', v_dest.name, v_missing_docs, v_missing_waits;`,
      'elsif v_missing_fields is not null then',
      'if v_missing_docs is not null and v_missing_fields is not null then',
      `raise exception 'Faltan documentos obligatorios para "%": %. Faltan datos obligatorios: %', v_dest.name, v_missing_docs, v_missing_fields;`,
      'elsif v_missing_docs is not null then',
      `raise exception 'Faltan documentos obligatorios para "%": %', v_dest.name, v_missing_docs;`,
      'elsif v_missing_fields is not null then',
    ],
  },
  delete_china_unit: {
    previous: '20261003230000_china_units.sql',
    redefinedBy: '20261004140000_china_parts.sql',
    removed: [],
    added: [
      'v_documents integer;',
      'select count(*) into v_documents',
      'from public.china_unit_documents d',
      'where d.unit_id = p_id;',
      'if v_documents > 0 then',
      `raise exception 'No se puede borrar la unidad «%»: tiene % %. Los documentos son respaldo y se conservan; seguí su flujo hasta una fase final.',`,
      'v_old.model_label, v_documents,',
      `case when v_documents = 1 then 'documento' else 'documentos' end`,
      `using errcode = '23514';`,
      'end if;',
    ],
  },
  add_china_unit_state_requirement: {
    previous: '20261003210000_china_flow_config.sql',
    // El umbral por requisito (paso 3a de chapería) le suma el parámetro de su gemela de USA, que rechaza:
    // umbral-por-requisito.sql-parity.test.ts fija qué agrega.
    redefinedBy: '20261008130000_umbral_por_requisito.sql',
    removed: [
      'v_label text;',
      `raise exception 'Una fase de China todavía no puede pedir un documento: los documentos de las unidades China no existen aún. Pedí un dato o una espera a una fase de otro flujo.'`,
      `using errcode = '22023';`,
      'select label into v_label from public._china_unit_state_requirement_fields()',
      `raise exception '«%» ya es requisito de «%».', v_label, v_state_name`,
      '(state_id, kind, field_key, is_blocking, notes, created_by)',
      '(p_state_id, p_kind, v_field_key, coalesce(p_is_blocking, false), v_notes, auth.uid())',
      `'name', v_label || ' → ' || v_state_name,`,
      `'field_label', v_label,`,
      `'notes', v_notes));`,
    ],
    added: [
      'v_doc_name text; -- nombre de documento O etiqueta de dato, según kind',
      'v_doc_id uuid;',
      'v_min_files integer := coalesce(p_min_files, 1);',
      'v_max_files integer := p_max_files;',
      'v_mimes text[] := p_allowed_mime_types;',
      'v_doc_id := p_document_type_id;',
      'v_field_key := null;',
      'if v_doc_id is null then',
      `raise exception 'Elegí qué documento pide este requisito.'`,
      `using errcode = '23502';`,
      'select name into v_doc_name from public.china_document_types where id = v_doc_id;',
      'if not found then',
      `raise exception 'El tipo de documento % no existe.', v_doc_id`,
      `using errcode = '23503';`,
      'end if;',
      'if v_min_files < 1 then',
      `raise exception 'El mínimo tiene que ser 1 o más.' using errcode = '23514';`,
      'end if;',
      'if v_max_files is not null and v_max_files < v_min_files then',
      `raise exception 'El máximo no puede ser menor que el mínimo.'`,
      `using errcode = '23514';`,
      'end if;',
      'if v_mimes is not null and cardinality(v_mimes) = 0 then',
      `raise exception 'Elegí al menos un formato, o ninguno para aceptar los que admite el sistema.'`,
      `using errcode = '23514';`,
      'end if;',
      'if exists (select 1 from public.china_unit_state_requirements',
      'where state_id = p_state_id and document_type_id = v_doc_id) then',
      `raise exception '«%» ya es requisito de «%».', v_doc_name, v_state_name`,
      `using errcode = '23505';`,
      'end if;',
      'else',
      'v_doc_id := null;',
      'select label into v_doc_name from public._china_unit_state_requirement_fields()',
      `raise exception '«%» ya es requisito de «%».', v_doc_name, v_state_name`,
      'v_min_files := 1;',
      'v_max_files := null;',
      'v_mimes := null;',
      'end if;',
      '(state_id, kind, document_type_id, field_key, is_blocking, notes,',
      'min_files, max_files, allowed_mime_types, created_by)',
      '(p_state_id, p_kind, v_doc_id, v_field_key, coalesce(p_is_blocking, false), v_notes,',
      'v_min_files, v_max_files, v_mimes, auth.uid())',
      `'name', v_doc_name || ' → ' || v_state_name,`,
      `'document_type_id', v_doc_id,`,
      `'document_type_name', case when p_kind = 'document' then v_doc_name end,`,
      `'field_label', case when p_kind = 'field' then v_doc_name end,`,
      `'notes', v_notes,`,
      `'min_files', v_min_files, 'max_files', v_max_files,`,
      `'allowed_mime_types', v_mimes));`,
    ],
  },
  set_china_unit_state_requirement_blocking: {
    previous: '20261003210000_china_flow_config.sql',
    removed: [],
    added: [
      `elsif v_old.kind = 'document' then`,
      'select name into v_doc_name from public.china_document_types where id = v_old.document_type_id;',
    ],
  },
  set_china_unit_state_requirement_shape: {
    previous: '20261003210000_china_flow_config.sql',
    removed: [
      'if not exists (select 1 from public.china_unit_state_requirements where id = p_id) then',
    ],
    added: [
      'declare',
      'v_old record;',
      'v_state_name text;',
      'v_doc_name text;',
      'v_min_files integer := coalesce(p_min_files, 1);',
      'select * into v_old from public.china_unit_state_requirements where id = p_id;',
      'if not found then',
      `if v_old.kind <> 'document' then`,
      'end if;',
      'if v_min_files < 1 then',
      `raise exception 'El mínimo tiene que ser 1 o más.' using errcode = '23514';`,
      'end if;',
      'if p_max_files is not null and p_max_files < v_min_files then',
      `raise exception 'El máximo no puede ser menor que el mínimo.' using errcode = '23514';`,
      'end if;',
      'if p_allowed_mime_types is not null and cardinality(p_allowed_mime_types) = 0 then',
      `raise exception 'Elegí al menos un formato, o ninguno para aceptar los que admite el sistema.'`,
      `using errcode = '23514';`,
      'end if;',
      'if v_old.min_files = v_min_files',
      'and v_old.max_files is not distinct from p_max_files',
      'and v_old.allowed_mime_types is not distinct from p_allowed_mime_types then',
      'return; -- sin cambio real ⇒ sin fila',
      'end if;',
      'select name into v_state_name from public.china_unit_states where id = v_old.state_id;',
      'select name into v_doc_name from public.china_document_types where id = v_old.document_type_id;',
      'update public.china_unit_state_requirements',
      'set min_files = v_min_files,',
      'max_files = p_max_files,',
      'allowed_mime_types = p_allowed_mime_types',
      'where id = p_id;',
      'insert into public.audit_logs',
      '(action, actor_id, target_table, target_id, old_data, new_data)',
      'values',
      `('state_requirement_updated', auth.uid(), 'china_unit_state_requirements', p_id,`,
      'jsonb_build_object(',
      `'name', coalesce(v_doc_name, '?') || ' → ' || coalesce(v_state_name, '?'),`,
      `'min_files', v_old.min_files, 'max_files', v_old.max_files,`,
      `'allowed_mime_types', v_old.allowed_mime_types),`,
      'jsonb_build_object(',
      `'name', coalesce(v_doc_name, '?') || ' → ' || coalesce(v_state_name, '?'),`,
      `'min_files', v_min_files, 'max_files', p_max_files,`,
      `'allowed_mime_types', p_allowed_mime_types));`,
    ],
  },
  remove_china_unit_state_requirement: {
    previous: '20261003210000_china_flow_config.sql',
    removed: [`'document_type_id', null, 'document_type_name', v_doc_name,`],
    added: [
      `elsif v_old.kind = 'document' then`,
      'select name into v_doc_name from public.china_document_types where id = v_old.document_type_id;',
      `'document_type_id', v_old.document_type_id, 'document_type_name', v_doc_name,`,
    ],
  },
  enforce_china_unit_state_requirement_shape: {
    previous: '20261003210000_china_flow_config.sql',
    removed: [],
    added: [
      'DECLARE',
      'v_bucket_mimes text[];',
      `IF NEW.kind = 'wait' AND (`,
      'NEW.min_files <> 1 OR NEW.max_files IS NOT NULL OR NEW.allowed_mime_types IS NOT NULL',
      ') THEN',
      `RAISE EXCEPTION 'Una espera no tiene cantidad ni formato: sólo nombra la fase del otro flujo que hay que esperar.'`,
      `USING ERRCODE = '23514';`,
      'END IF;',
      'IF NEW.allowed_mime_types IS NOT NULL THEN',
      'SELECT b.allowed_mime_types INTO v_bucket_mimes',
      `FROM storage.buckets b WHERE b.id = 'vehicle-files';`,
      'IF v_bucket_mimes IS NOT NULL AND NOT (NEW.allowed_mime_types <@ v_bucket_mimes) THEN',
      `RAISE EXCEPTION 'Los formatos admitidos tienen que ser un subconjunto de los del bucket vehicle-files.'`,
      `USING ERRCODE = '23514';`,
      'END IF;',
      'END IF;',
    ],
  },
}

describe.each(Object.entries(CHANGES))(
  '%s: el cuerpo de antes sobrevive salvo lo que C5 quita, y lo agregado es esto',
  (name, change) => {
    it('C5 es su última definición y la anterior es la que se dice (nada la redefine en el medio)', () => {
      const definers = historyFiles().filter((f) =>
        read(f).includes(`CREATE OR REPLACE FUNCTION "public"."${name}"`),
      )
      const tail = change.redefinedBy
        ? [CURRENT, change.redefinedBy]
        : [CURRENT]
      expect(definers.slice(-(tail.length + 1))).toEqual([
        change.previous,
        ...tail,
      ])
    })

    it('cada línea de código vigente sobrevive entera y en orden, salvo las quitadas; las agregadas son una lista literal', () => {
      const { removed, added } = diff(
        codeLines(bodyOf(change.previous, name)),
        codeLines(bodyOf(CURRENT, name)),
      )
      expect(removed).toEqual(change.removed)
      expect(added).toEqual(change.added)
    })

    it('el cuerpo vigente de la base es el de C5 (o el de la migración que lo redefine después)', () => {
      expect(codeLines(sqlFunction(name).src)).toEqual(
        codeLines(bodyOf(change.redefinedBy ?? CURRENT, name)),
      )
    })
  },
)

describe('lo que C5 NO borra de lo que ya funcionaba', () => {
  it('change_china_unit_state conserva los gates y la secuencia: sólo se le quitan las dos líneas del armado de mensajes', () => {
    expect(CHANGES['change_china_unit_state']!.removed).toEqual([
      'if v_missing_fields is not null then',
      'if v_missing_fields is not null then',
    ])
    const src = sqlFunction('change_china_unit_state').src
    for (const kept of [
      "has_permission('china.unit.advance')",
      "errcode = 'PT409'",
      'for update',
      'china_unit_state_allowed_roles',
      "'china_unit_state_changed'",
    ]) {
      expect(src, kept).toContain(kept)
    }
  })

  it('delete_china_unit conserva su rechazo por historial y sólo suma el de documentos (sin quitar ninguna línea)', () => {
    // Sólo se suman líneas: no se quita ninguna (la alineación de las declaraciones no cuenta).
    expect(CHANGES['delete_china_unit']!.removed).toEqual([])
    const src = sqlFunction('delete_china_unit').src
    expect(src).toContain('ya se movió de fase')
    expect(src).toContain('tiene % %')
  })

  it('el trigger de forma sólo suma validaciones: no se quita ninguna línea', () => {
    expect(
      CHANGES['enforce_china_unit_state_requirement_shape']!.removed,
    ).toEqual([])
    expect(
      CHANGES['set_china_unit_state_requirement_blocking']!.removed,
    ).toEqual([])
  })
})

describe('storage_object_refcount (en producción): UNA línea más, nada reescrito', () => {
  const PREVIOUS = '20261002290000_part_item_documents.sql'
  /** La migración del catálogo dealer (D1): redefine el refcount con una rama `'dealer'`. */
  const DEALER_CATALOG = '20261105120000_catalogo_dealer.sql'
  const NEW_LINE =
    '+ (select count(*) from public.china_unit_documents where storage_path = p_path)'

  it('la del catálogo dealer (D1) es su última definición, la de C5 la anterior y la de B6 la anterior a esa', () => {
    const definers = historyFiles().filter((f) =>
      read(f).includes(
        'CREATE OR REPLACE FUNCTION "public"."storage_object_refcount"',
      ),
    )
    expect(definers.at(-1)).toBe(DEALER_CATALOG)
    expect(definers.at(-2)).toBe(CURRENT)
    expect(definers.at(-3)).toBe(PREVIOUS)
  })

  it('el cuerpo de B6 sobrevive entero y en orden; lo único agregado es la cuenta de china_unit_documents, y no se quita nada', () => {
    const { removed, added } = diff(
      codeLines(bodyOf(PREVIOUS, 'storage_object_refcount')),
      codeLines(bodyOf(CURRENT, 'storage_object_refcount')),
    )
    expect(removed).toEqual([])
    expect(added).toEqual([NEW_LINE])
  })

  it('quitando esa línea queda, carácter por carácter, el cuerpo de B6', () => {
    const before = bodyOf(PREVIOUS, 'storage_object_refcount')
    const after = bodyOf(CURRENT, 'storage_object_refcount')
    const withoutNew = after
      .split('\n')
      .filter((l) => l.replace(/\s+/g, ' ').trim() !== NEW_LINE)
      .join('\n')
    expect(withoutNew.trim()).toBe(before.trim())
  })

  it('el catálogo dealer (D1) sólo inserta su rama: el cuerpo de C5 sobrevive entero y en orden, y no se quita nada', () => {
    const { removed, added } = diff(
      codeLines(bodyOf(CURRENT, 'storage_object_refcount')),
      codeLines(bodyOf(DEALER_CATALOG, 'storage_object_refcount')),
    )
    expect(removed).toEqual([])
    expect(added).toEqual([
      "when 'dealer' then",
      'select count(*) into v_n from public.dealer_vehicle_images',
      "where public.storage_path_from_public_url('dealer', url) = p_path;",
    ])
  })
})

describe('las tres políticas de logística de storage.objects (en producción): se INSERTA una condición', () => {
  const PREVIOUS = '20261002290000_part_item_documents.sql'
  const NOT_CHINA = ` AND (NOT COALESCE("starts_with"("name", 'china/'::"text"), false))`

  /** `ALTER POLICY "name" ON "storage"."objects" …;` completo, hasta el `;`. */
  function alterPolicy(file: string, name: string): string {
    const sql = read(file)
    const start = sql.indexOf(`ALTER POLICY "${name}" ON "storage"."objects"`)
    expect(start, `${file} no altera ${name}`).toBeGreaterThanOrEqual(0)
    return sql.slice(start, sql.indexOf(';', start) + 1)
  }

  it.each([
    'vehicle_files_insert_logistics',
    'vehicle_files_update_logistics',
    'vehicle_files_delete_logistics',
  ])(
    '%s: quitando la condición de china/ queda, carácter por carácter, la expresión de B6',
    (name) => {
      const before = alterPolicy(PREVIOUS, name)
      const after = alterPolicy(CURRENT, name)
      expect(after).not.toBe(before)
      expect(after.split(NOT_CHINA).join('')).toBe(before)
    },
  )

  it('la condición se inserta en cada expresión de la política (dos en UPDATE: el nombre viejo y el nuevo) y va después de la de parts/', () => {
    const count = (s: string) => s.split(NOT_CHINA).length - 1
    expect(count(alterPolicy(CURRENT, 'vehicle_files_insert_logistics'))).toBe(
      1,
    )
    expect(count(alterPolicy(CURRENT, 'vehicle_files_update_logistics'))).toBe(
      2,
    )
    expect(count(alterPolicy(CURRENT, 'vehicle_files_delete_logistics'))).toBe(
      1,
    )
    const notParts = `(NOT COALESCE("starts_with"("name", 'parts/'::"text"), false))`
    for (const name of [
      'vehicle_files_insert_logistics',
      'vehicle_files_update_logistics',
      'vehicle_files_delete_logistics',
    ]) {
      const text = alterPolicy(CURRENT, name)
      expect(text.indexOf(notParts), name).toBeLessThan(text.indexOf('china/'))
    }
  })

  it('son ALTER y no DROP + CREATE: no hay un instante sin política ni un nombre que cambie', () => {
    const sql = read(CURRENT)
    expect(sql).not.toMatch(/DROP POLICY[^;]*vehicle_files_[a-z]+_logistics/)
    expect(sql).not.toMatch(/CREATE POLICY "vehicle_files_[a-z]+_logistics"/)
  })
})
