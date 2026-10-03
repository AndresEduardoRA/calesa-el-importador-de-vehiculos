/**
 * Sonda de COMPORTAMIENTO de los documentos de repuestos (B6 de
 * docs/repuestos-y-flujos.md §2.2, §5.1, §6.4, §12). Hermana de
 * `part-vehicle-arrival-probe.ts` (B5): corre dentro de un `BEGIN … ROLLBACK`
 * desde `pnpm gen:sql-snapshot`, y al snapshot llegan SQLSTATE, mensajes,
 * nombres y cuentas (fixtures de nombre fijo, nunca uuids ni `now()`), así que
 * `snapshot-freshness` la puede regenerar y comparar byte a byte.
 *
 * Las políticas de `storage.objects` las mide la otra sonda
 * (`part-storage-probe.ts`): acá van la tabla, la RPC, el refcount y el evaluador.
 *
 * LO QUE MIDE
 *   evaluator   LA PARIDAD. Los mismos casos (cantidad mínima y máxima, formatos,
 *               mime_type NULL, estado, borrados, otro tipo, otro sujeto…) pasan
 *               por `change_vehicle_state` (con `vehicle_documents`) y por
 *               `change_part_item_state` (con `part_item_documents`), con el
 *               mismo nombre de fase y de tipo, y se guarda lo que devolvió cada
 *               uno. El test exige que sean IDÉNTICOS (mensaje byte a byte) y que
 *               coincidan con lo esperado; el espejo TS replica los mismos casos.
 *   batch       `change_part_items_state` usa la misma cuenta, ítem por ítem.
 *   table       RLS, los GRANT por columna, los CHECK de forma, quién queda como
 *               subió/revisó (el cliente no lo escribe) y el borrado suave.
 *   references  un repuesto o un tipo con documentos no se borra, con mensaje.
 *   refcount    `storage_object_refcount` cuenta los objetos de `parts/`, también
 *               los de una fila borrada suave y los compartidos.
 *   key         la clave `parts.document.write`: quién la tiene.
 *
 * ACTORES. El owner (todas las claves) y tres asesores con un rol ADITIVO
 * temporal: `docs` (parts.project.read + parts.document.write), `read` (sólo
 * parts.project.read) y `none` (sin ninguna).
 */

export interface Outcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
}

export type DocType = 'uno' | 'dos'

export interface EvaluatorCaseRequirement {
  type: DocType
  min: number
  /** `null` = sin tope. */
  max: number | null
  /** `null` = lo que acepte el bucket. */
  mimes: string[] | null
  /** Por defecto `true`. */
  blocking?: boolean
}

export interface EvaluatorCaseDoc {
  type: DocType
  status: 'pending' | 'uploaded' | 'approved' | 'rejected'
  /** `null` = documento viejo sin mime_type. */
  mime: string | null
  /** Borrado suave. */
  deleted?: boolean
  /** Pertenece a OTRO vehículo / repuesto: no tiene que contar. */
  elsewhere?: boolean
}

export interface EvaluatorCase {
  name: string
  requirements: EvaluatorCaseRequirement[]
  docs: EvaluatorCaseDoc[]
  /** Los tipos de documento que se esperan faltando (por nombre corto), o `[]` si pasa. */
  unmet: DocType[]
}

const PDF = 'application/pdf'
const JPG = 'image/jpeg'
const PNG = 'image/png'
const IMAGES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]

const approved = (
  type: DocType,
  mime: string | null = PDF,
): EvaluatorCaseDoc => ({
  type,
  status: 'approved',
  mime,
})
const req = (
  type: DocType,
  min = 1,
  max: number | null = null,
  mimes: string[] | null = null,
  blocking = true,
): EvaluatorCaseRequirement => ({ type, min, max, mimes, blocking })

/**
 * Los casos de la paridad. Es DATO compartido: la sonda los mete en SQL
 * (`JSON.stringify`) y el test del espejo TS los vuelve a correr contra
 * `isRequirementMet`. `unmet` es lo esperado.
 */
export const EVALUATOR_CASES: EvaluatorCase[] = [
  {
    name: 'sin documentos',
    requirements: [req('uno')],
    docs: [],
    unmet: ['uno'],
  },
  {
    name: 'uno aprobado',
    requirements: [req('uno')],
    docs: [approved('uno')],
    unmet: [],
  },
  {
    name: 'subido sin aprobar no cuenta',
    requirements: [req('uno')],
    docs: [{ type: 'uno', status: 'uploaded', mime: PDF }],
    unmet: ['uno'],
  },
  {
    name: 'rechazado no cuenta',
    requirements: [req('uno')],
    docs: [{ type: 'uno', status: 'rejected', mime: PDF }],
    unmet: ['uno'],
  },
  {
    name: 'pendiente sin archivo no cuenta',
    requirements: [req('uno')],
    docs: [{ type: 'uno', status: 'pending', mime: null }],
    unmet: ['uno'],
  },
  {
    name: 'aprobado pero borrado no cuenta',
    requirements: [req('uno')],
    docs: [{ type: 'uno', status: 'approved', mime: PDF, deleted: true }],
    unmet: ['uno'],
  },
  {
    name: 'mínimo 2 con 1',
    requirements: [req('uno', 2)],
    docs: [approved('uno')],
    unmet: ['uno'],
  },
  {
    name: 'mínimo 2 con 2',
    requirements: [req('uno', 2)],
    docs: [approved('uno'), approved('uno')],
    unmet: [],
  },
  {
    name: 'tope excedido',
    requirements: [req('uno', 1, 2)],
    docs: [approved('uno'), approved('uno'), approved('uno')],
    unmet: ['uno'],
  },
  {
    name: 'tope justo',
    requirements: [req('uno', 1, 2)],
    docs: [approved('uno'), approved('uno')],
    unmet: [],
  },
  {
    name: 'los sin aprobar no cuentan para el tope',
    requirements: [req('uno', 1, 2)],
    docs: [
      approved('uno'),
      ...Array.from({ length: 5 }, () => ({
        type: 'uno' as const,
        status: 'uploaded' as const,
        mime: PDF,
      })),
    ],
    unmet: [],
  },
  {
    name: 'sólo PDF con una imagen',
    requirements: [req('uno', 1, null, [PDF])],
    docs: [approved('uno', JPG)],
    unmet: ['uno'],
  },
  {
    name: 'sólo PDF con un PDF',
    requirements: [req('uno', 1, null, [PDF])],
    docs: [approved('uno', PDF)],
    unmet: [],
  },
  {
    name: 'un mime_type nulo cuenta para cualquier lista',
    requirements: [req('uno', 1, null, [PDF])],
    docs: [approved('uno', null)],
    unmet: [],
  },
  {
    name: 'una imagen y un nulo con mínimo 2 en PDF',
    requirements: [req('uno', 2, null, [PDF])],
    docs: [approved('uno', JPG), approved('uno', null)],
    unmet: ['uno'],
  },
  {
    name: 'dos imágenes de una lista de imágenes',
    requirements: [req('uno', 2, 4, IMAGES)],
    docs: [approved('uno', JPG), approved('uno', PNG)],
    unmet: [],
  },
  {
    name: 'no bloqueante no frena',
    requirements: [req('uno', 1, null, null, false)],
    docs: [],
    unmet: [],
  },
  {
    name: 'un documento de otro tipo no cuenta',
    requirements: [req('uno')],
    docs: [approved('dos')],
    unmet: ['uno'],
  },
  {
    name: 'un documento de otro sujeto no cuenta',
    requirements: [req('uno')],
    docs: [{ ...approved('uno'), elsewhere: true }],
    unmet: ['uno'],
  },
  {
    name: 'dos tipos y falta uno',
    requirements: [req('uno'), req('dos')],
    docs: [approved('uno')],
    unmet: ['dos'],
  },
  {
    name: 'dos tipos y faltan los dos',
    requirements: [req('uno', 2), req('dos', 1, 3, [PDF])],
    docs: [approved('uno')],
    unmet: ['dos', 'uno'],
  },
]

export interface CaseOutcomes {
  vehicle: Outcome
  part: Outcome
}

export interface PartItemDocumentsProbeSnapshot {
  evaluator: {
    cases: Record<string, CaseOutcomes>
    /** `change_part_items_state` con el requisito de «tipo uno» y un solo ítem con su documento. */
    batch: {
      item: string
      ok: boolean
      code: string | null
      reason: string | null
    }[]
  }
  table: {
    structure: {
      rls: boolean
      /** columna → regla de borrado de su FK (`r` RESTRICT, `n` SET NULL…). */
      foreignKeys: Record<string, string>
      anon: {
        select: boolean
        insert: boolean
        update: boolean
        delete: boolean
      }
      authenticatedTable: {
        select: boolean
        insert: boolean
        update: boolean
        delete: boolean
      }
      columnInsert: string[]
      columnUpdate: string[]
      triggers: string[]
      indexes: string[]
    }
    insert: {
      docs: Outcome
      stamped: { uploadedByIsActor: boolean; status: string }
      read: Outcome
      none: Outcome
      spoofUploadedBy: Outcome
      outsideParts: Outcome
      otherItemFolder: Outcome
      approvedWithoutFile: Outcome
      pendingWithoutFile: Outcome
    }
    read: { docs: number; read: number; none: number }
    review: {
      approve: Outcome
      approved: { reviewedByIsActor: boolean; reviewedAtSet: boolean }
      revert: Outcome
      reverted: { reviewedBy: boolean; reviewedAt: boolean }
      readOnlyRows: number
      spoofReviewedBy: Outcome
      spoofDeletedAt: Outcome
    }
    delete: {
      direct: Outcome
      readOnly: Outcome
      docs: Outcome
      visibleAfter: number
      rowsAfterAsOwner: number
      twice: Outcome
    }
  }
  references: {
    /** Un repuesto SIN historial ni notas, pero con un documento: lo frena la FK. */
    deleteItem: Outcome
    /** El mismo borrado sin documentos: pasa (control positivo). */
    deleteItemWithoutDocs: Outcome
    deleteType: Outcome
  }
  refcount: {
    one: number
    shared: number
    softDeleted: number
    unknown: number
    unknownBucket: Outcome
  }
  key: {
    row: { module: string; resource: string; action: string } | null
    enforcedAt: string | null
    holders: Record<string, boolean>
  }
}

export function partItemDocumentsProbeSql(): string {
  const cases = JSON.stringify(EVALUATOR_CASES)
  return `
begin;

create temp table _sonda_b6 (payload jsonb) on commit drop;

-- Corre p_sql como p_uid (authenticated). p_keep = false: mide y deshace
-- (RB000); p_keep = true: los efectos quedan. Devuelve {sqlstate, message}.
create function pg_temp.as_user(p_uid uuid, p_sql text, p_keep boolean) returns jsonb
language plpgsql as $f$
declare
  v_state text;
  v_msg   text;
begin
  begin
    perform set_config('request.jwt.claims',
      jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    execute p_sql;
    if not p_keep then
      raise exception 'sonda rollback' using errcode = 'RB000';
    end if;
  exception
    when sqlstate 'RB000' then null;
    when others then
      v_state := sqlstate;
      v_msg   := regexp_replace(sqlerrm, '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', '<uuid>', 'g');
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return jsonb_build_object('sqlstate', v_state, 'message', v_msg);
end
$f$;

-- Un número como p_uid (authenticated), conservando los efectos.
create function pg_temp.n_as(p_uid uuid, p_sql text) returns bigint
language plpgsql as $f$
declare
  v_n bigint;
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  execute p_sql into v_n;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return v_n;
end
$f$;

-- Un jsonb como p_uid (authenticated), conservando los efectos.
create function pg_temp.json_as(p_uid uuid, p_sql text) returns jsonb
language plpgsql as $f$
declare
  v_json jsonb;
begin
  begin
    perform set_config('request.jwt.claims',
      jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    execute p_sql into v_json;
  exception when others then
    v_json := jsonb_build_object('error', sqlstate,
      'message', regexp_replace(sqlerrm, '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', '<uuid>', 'g'));
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return v_json;
end
$f$;

-- Un número como postgres (sin RLS), atrapando el error de la consulta.
create function pg_temp.outcome_of(p_sql text) returns jsonb
language plpgsql as $f$
begin
  execute p_sql;
  return jsonb_build_object('sqlstate', null, 'message', null);
exception when others then
  return jsonb_build_object('sqlstate', sqlstate,
    'message', regexp_replace(sqlerrm, '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', '<uuid>', 'g'));
end
$f$;

do $sonda$
declare
  v_tag      constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 10);
  v_owner    uuid;
  v_advisors uuid[];
  v_docs     uuid;
  v_read     uuid;
  v_none     uuid;
  v_r_docs   uuid;
  v_r_read   uuid;
  -- Flujo de VEHÍCULOS
  v_vs_a uuid; v_vs_b uuid; v_veh uuid; v_veh2 uuid; v_vdt1 uuid; v_vdt2 uuid;
  -- Flujo de REPUESTOS
  v_ps_a uuid; v_ps_b uuid; v_proj uuid; v_item uuid; v_item2 uuid; v_item3 uuid; v_pdt1 uuid; v_pdt2 uuid;
  c record; r record; d record;
  v_cases    jsonb := '{}'::jsonb;
  v_ev       jsonb;
  v_batch    jsonb;
  v_doc1     uuid;
  v_doc2     uuid;
  v_path1    text;
  v_path2    text;
  v_tbl      jsonb;
  v_ins      jsonb;
  v_rev      jsonb;
  v_del      jsonb;
  v_refs     jsonb;
  v_out      jsonb := '{}'::jsonb;
  v_row      record;
  v_n        bigint;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by email limit 1;
  select array_agg(id order by email) into v_advisors from (
    select id, email from public.profiles
     where role = 'advisor' and is_active and not is_blocked order by email limit 3) a;
  if v_owner is null or coalesce(cardinality(v_advisors), 0) < 3 then
    raise exception 'La sonda B6 necesita un owner y tres asesores activos en el seed.';
  end if;
  v_docs := v_advisors[1]; v_read := v_advisors[2]; v_none := v_advisors[3];

  -- Dos roles aditivos temporales.
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_b6_docs_' || v_tag, 'Sonda B6 documentos', false, 900) returning id into v_r_docs;
  insert into public.role_permissions (role_id, permission_key) values
    (v_r_docs, 'parts.project.read'), (v_r_docs, 'parts.document.write');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_docs, v_r_docs, false);
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_b6_read_' || v_tag, 'Sonda B6 leer', false, 901) returning id into v_r_read;
  insert into public.role_permissions (role_id, permission_key) values (v_r_read, 'parts.project.read');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_read, v_r_read, false);

  -- ═══════════════════════════════════════════════════════════════════
  -- FIXTURES: el mismo escenario en los dos flujos, con los MISMOS nombres
  -- (de fase y de tipo) para que el mensaje del evaluador sea comparable
  -- byte a byte.
  -- ═══════════════════════════════════════════════════════════════════
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_initial)
  values ('Sonda B6 inicial', '{owner,admin}', v_owner, 9800, true) returning id into v_vs_a;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda B6 destino', '{owner,admin}', v_owner, 9801) returning id into v_vs_b;
  insert into public.vehicle_state_transitions (from_state_id, to_state_id, allowed_roles, created_by)
  values (v_vs_a, v_vs_b, null, v_owner);
  insert into public.document_types (name, created_by) values ('Sonda B6 tipo uno', v_owner) returning id into v_vdt1;
  insert into public.document_types (name, created_by) values ('Sonda B6 tipo dos', v_owner) returning id into v_vdt2;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAB6A' || v_tag, 'Sonda B6 V1', 'X', 'Y', v_owner, v_owner, v_vs_a) returning id into v_veh;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAB6B' || v_tag, 'Sonda B6 V2', 'X', 'Y', v_owner, v_owner, v_vs_a) returning id into v_veh2;

  insert into public.part_states (name, created_by, sort_order, is_initial)
  values ('Sonda B6 inicial', v_owner, 9800, true) returning id into v_ps_a;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda B6 destino', v_owner, 9801) returning id into v_ps_b;
  insert into public.part_state_transitions (from_state_id, to_state_id, created_by)
  values (v_ps_a, v_ps_b, v_owner);
  insert into public.part_document_types (name, created_by) values ('Sonda B6 tipo uno', v_owner) returning id into v_pdt1;
  insert into public.part_document_types (name, created_by) values ('Sonda B6 tipo dos', v_owner) returning id into v_pdt2;
  insert into public.part_projects (vehicle_label, client_name, created_by)
  values ('Sonda B6 proyecto', 'Cliente B6', v_owner) returning id into v_proj;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_proj, 'Sonda B6 i1', v_ps_a, v_owner) returning id into v_item;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_proj, 'Sonda B6 i2', v_ps_a, v_owner) returning id into v_item2;
  -- El 3 nunca se mueve ni se anota: borrarlo sólo lo frenan sus documentos.
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_proj, 'Sonda B6 i3', v_ps_a, v_owner) returning id into v_item3;

  -- ═══════════════════════════════════════════════════════════════════
  -- EVALUADOR: LOS MISMOS CASOS EN LOS DOS FLUJOS
  -- ═══════════════════════════════════════════════════════════════════
  for c in select e.value as def from jsonb_array_elements($cases$${cases}$cases$::jsonb) e
  loop
    delete from public.vehicle_state_requirements where state_id = v_vs_b;
    delete from public.part_state_requirements where state_id = v_ps_b;
    delete from public.vehicle_documents where vehicle_id in (v_veh, v_veh2);
    delete from public.part_item_documents where item_id in (v_item, v_item2);

    for r in select e.value as def from jsonb_array_elements(c.def -> 'requirements') e
    loop
      insert into public.vehicle_state_requirements
        (state_id, kind, document_type_id, is_blocking, min_files, max_files, allowed_mime_types, created_by)
      values (v_vs_b, 'document',
              case r.def ->> 'type' when 'uno' then v_vdt1 else v_vdt2 end,
              coalesce((r.def ->> 'blocking')::boolean, true),
              (r.def ->> 'min')::int,
              nullif(r.def ->> 'max', '')::int,
              case when jsonb_typeof(r.def -> 'mimes') = 'array'
                   then array(select jsonb_array_elements_text(r.def -> 'mimes')) end,
              v_owner);
      insert into public.part_state_requirements
        (state_id, kind, document_type_id, is_blocking, min_files, max_files, allowed_mime_types, created_by)
      values (v_ps_b, 'document',
              case r.def ->> 'type' when 'uno' then v_pdt1 else v_pdt2 end,
              coalesce((r.def ->> 'blocking')::boolean, true),
              (r.def ->> 'min')::int,
              nullif(r.def ->> 'max', '')::int,
              case when jsonb_typeof(r.def -> 'mimes') = 'array'
                   then array(select jsonb_array_elements_text(r.def -> 'mimes')) end,
              v_owner);
    end loop;

    for d in
      select e.value as def, e.ordinality as n
        from jsonb_array_elements(c.def -> 'docs') with ordinality e(value, ordinality)
    loop
      insert into public.vehicle_documents
        (vehicle_id, document_type_id, status, mime_type, deleted_at)
      values (case when coalesce((d.def ->> 'elsewhere')::boolean, false) then v_veh2 else v_veh end,
              case d.def ->> 'type' when 'uno' then v_vdt1 else v_vdt2 end,
              d.def ->> 'status',
              d.def ->> 'mime',
              case when coalesce((d.def ->> 'deleted')::boolean, false) then now() end);
      insert into public.part_item_documents
        (item_id, document_type_id, status, storage_path, mime_type, deleted_at)
      values (case when coalesce((d.def ->> 'elsewhere')::boolean, false) then v_item2 else v_item end,
              case d.def ->> 'type' when 'uno' then v_pdt1 else v_pdt2 end,
              d.def ->> 'status',
              case when d.def ->> 'status' = 'pending' then null
                   else format('parts/%s/%s/doc-%s.bin', v_proj,
                          case when coalesce((d.def ->> 'elsewhere')::boolean, false) then v_item2 else v_item end,
                          d.n) end,
              d.def ->> 'mime',
              case when coalesce((d.def ->> 'deleted')::boolean, false) then now() end);
    end loop;

    v_cases := v_cases || jsonb_build_object(c.def ->> 'name', jsonb_build_object(
      'vehicle', pg_temp.as_user(v_owner, format(
        'select public.change_vehicle_state(%L::uuid, %L::uuid)', v_veh, v_vs_b), false),
      'part', pg_temp.as_user(v_owner, format(
        'select public.change_part_item_state(%L::uuid, %L::uuid)', v_item, v_ps_b), false)));
  end loop;

  -- Lote: el ítem 1 con su documento aprobado, el 2 sin nada.
  delete from public.part_state_requirements where state_id = v_ps_b;
  delete from public.part_item_documents where item_id in (v_item, v_item2);
  insert into public.part_state_requirements (state_id, kind, document_type_id, is_blocking, min_files, created_by)
  values (v_ps_b, 'document', v_pdt1, true, 1, v_owner);
  insert into public.part_item_documents (item_id, document_type_id, status, storage_path, mime_type)
  values (v_item, v_pdt1, 'approved', format('parts/%s/%s/lote.pdf', v_proj, v_item), 'application/pdf');
  v_batch := pg_temp.json_as(v_owner, format(
    'select jsonb_agg(jsonb_build_object(''item'', i.description, ''ok'', r.ok, ''code'', r.error_code, ''reason'', r.reason) order by i.description) from public.change_part_items_state(array[%L::uuid, %L::uuid], %L::uuid) r join public.part_items i on i.id = r.item_id',
    v_item, v_item2, v_ps_b));
  delete from public.part_item_documents where item_id in (v_item, v_item2);
  delete from public.part_state_requirements where state_id = v_ps_b;

  v_out := v_out || jsonb_build_object('evaluator', jsonb_build_object('cases', v_cases, 'batch', v_batch));

  -- ═══════════════════════════════════════════════════════════════════
  -- LA TABLA
  -- ═══════════════════════════════════════════════════════════════════
  v_path1 := format('parts/%s/%s/a.pdf', v_proj, v_item);
  v_path2 := format('parts/%s/%s/b.pdf', v_proj, v_item);

  v_ins := jsonb_build_object(
    'docs', pg_temp.as_user(v_docs, format(
      'insert into public.part_item_documents (item_id, document_type_id, status, storage_path, filename, mime_type, size_bytes) values (%L, %L, ''uploaded'', %L, ''a.pdf'', ''application/pdf'', 100)',
      v_item, v_pdt1, v_path1), true));
  select * into v_row from public.part_item_documents where storage_path = v_path1;
  v_doc1 := v_row.id;
  v_ins := v_ins || jsonb_build_object(
    'stamped', jsonb_build_object('uploadedByIsActor', v_row.uploaded_by = v_docs, 'status', v_row.status),
    'read', pg_temp.as_user(v_read, format(
      'insert into public.part_item_documents (item_id, document_type_id, status, storage_path) values (%L, %L, ''uploaded'', %L)',
      v_item, v_pdt1, v_path2), false),
    'none', pg_temp.as_user(v_none, format(
      'insert into public.part_item_documents (item_id, document_type_id, status, storage_path) values (%L, %L, ''uploaded'', %L)',
      v_item, v_pdt1, v_path2), false),
    'spoofUploadedBy', pg_temp.as_user(v_docs, format(
      'insert into public.part_item_documents (item_id, document_type_id, status, storage_path, uploaded_by) values (%L, %L, ''uploaded'', %L, %L)',
      v_item, v_pdt1, v_path2, v_owner), false),
    'outsideParts', pg_temp.as_user(v_docs, format(
      'insert into public.part_item_documents (item_id, document_type_id, status, storage_path) values (%L, %L, ''uploaded'', ''sonda/b.pdf'')',
      v_item, v_pdt1), false),
    'otherItemFolder', pg_temp.as_user(v_docs, format(
      'insert into public.part_item_documents (item_id, document_type_id, status, storage_path) values (%L, %L, ''uploaded'', %L)',
      v_item, v_pdt1, format('parts/%s/%s/b.pdf', v_proj, v_item2)), false),
    'approvedWithoutFile', pg_temp.as_user(v_docs, format(
      'insert into public.part_item_documents (item_id, document_type_id, status) values (%L, %L, ''approved'')',
      v_item, v_pdt1), false),
    'pendingWithoutFile', pg_temp.as_user(v_docs, format(
      'insert into public.part_item_documents (item_id, document_type_id, status) values (%L, %L, ''pending'')',
      v_item, v_pdt1), false));

  v_rev := jsonb_build_object(
    'approve', pg_temp.as_user(v_docs, format(
      'update public.part_item_documents set status = ''approved'' where id = %L', v_doc1), true));
  select * into v_row from public.part_item_documents where id = v_doc1;
  v_rev := v_rev || jsonb_build_object(
    'approved', jsonb_build_object(
      'reviewedByIsActor', v_row.reviewed_by = v_docs,
      'reviewedAtSet', v_row.reviewed_at is not null),
    'revert', pg_temp.as_user(v_docs, format(
      'update public.part_item_documents set status = ''uploaded'' where id = %L', v_doc1), true));
  select * into v_row from public.part_item_documents where id = v_doc1;
  v_rev := v_rev || jsonb_build_object(
    'reverted', jsonb_build_object(
      'reviewedBy', v_row.reviewed_by is not null,
      'reviewedAt', v_row.reviewed_at is not null),
    'readOnlyRows', pg_temp.n_as(v_read, format(
      'with u as (update public.part_item_documents set status = ''approved'' where id = %L returning 1) select count(*) from u', v_doc1)),
    'spoofReviewedBy', pg_temp.as_user(v_docs, format(
      'update public.part_item_documents set reviewed_by = %L where id = %L', v_owner, v_doc1), false),
    'spoofDeletedAt', pg_temp.as_user(v_docs, format(
      'update public.part_item_documents set deleted_at = now() where id = %L', v_doc1), false));

  v_tbl := jsonb_build_object(
    'insert', v_ins,
    'review', v_rev,
    'read', jsonb_build_object(
      'docs', pg_temp.n_as(v_docs, format('select count(*) from public.part_item_documents where item_id = %L', v_item)),
      'read', pg_temp.n_as(v_read, format('select count(*) from public.part_item_documents where item_id = %L', v_item)),
      'none', pg_temp.n_as(v_none, format('select count(*) from public.part_item_documents where item_id = %L', v_item))));

  -- Borrar: sólo por la RPC, y suave.
  v_del := jsonb_build_object(
    'direct', pg_temp.as_user(v_owner, format('delete from public.part_item_documents where id = %L', v_doc1), false),
    'readOnly', pg_temp.as_user(v_read, format('select public.delete_part_item_document(%L)', v_doc1), false),
    'docs', pg_temp.as_user(v_docs, format('select public.delete_part_item_document(%L)', v_doc1), true),
    'visibleAfter', pg_temp.n_as(v_read, format('select count(*) from public.part_item_documents where id = %L', v_doc1)));
  select count(*) into v_n from public.part_item_documents where id = v_doc1 and deleted_at is not null and deleted_by = v_docs;
  v_del := v_del || jsonb_build_object(
    'rowsAfterAsOwner', v_n,
    'twice', pg_temp.as_user(v_docs, format('select public.delete_part_item_document(%L)', v_doc1), false));
  v_tbl := v_tbl || jsonb_build_object('delete', v_del);

  v_tbl := v_tbl || jsonb_build_object('structure', jsonb_build_object(
    'rls', (select pc.relrowsecurity from pg_class pc where pc.oid = 'public.part_item_documents'::regclass),
    'foreignKeys', (select coalesce(jsonb_object_agg(a.attname, k.confdeltype::text), '{}'::jsonb)
                      from pg_constraint k
                      join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
                     where k.conrelid = 'public.part_item_documents'::regclass and k.contype = 'f'),
    'anon', jsonb_build_object(
      'select', has_table_privilege('anon', 'public.part_item_documents', 'select') or has_any_column_privilege('anon', 'public.part_item_documents', 'select'),
      'insert', has_table_privilege('anon', 'public.part_item_documents', 'insert') or has_any_column_privilege('anon', 'public.part_item_documents', 'insert'),
      'update', has_table_privilege('anon', 'public.part_item_documents', 'update') or has_any_column_privilege('anon', 'public.part_item_documents', 'update'),
      'delete', has_table_privilege('anon', 'public.part_item_documents', 'delete')),
    'authenticatedTable', jsonb_build_object(
      'select', has_table_privilege('authenticated', 'public.part_item_documents', 'select'),
      'insert', has_table_privilege('authenticated', 'public.part_item_documents', 'insert'),
      'update', has_table_privilege('authenticated', 'public.part_item_documents', 'update'),
      'delete', has_table_privilege('authenticated', 'public.part_item_documents', 'delete')),
    'columnInsert', (select coalesce(jsonb_agg(a.attname order by a.attname), '[]'::jsonb)
                       from pg_attribute a
                      where a.attrelid = 'public.part_item_documents'::regclass and a.attnum > 0 and not a.attisdropped
                        and has_column_privilege('authenticated', 'public.part_item_documents', a.attname, 'insert')),
    'columnUpdate', (select coalesce(jsonb_agg(a.attname order by a.attname), '[]'::jsonb)
                       from pg_attribute a
                      where a.attrelid = 'public.part_item_documents'::regclass and a.attnum > 0 and not a.attisdropped
                        and has_column_privilege('authenticated', 'public.part_item_documents', a.attname, 'update')),
    'triggers', (select coalesce(jsonb_agg(t.tgname order by t.tgname), '[]'::jsonb)
                   from pg_trigger t where t.tgrelid = 'public.part_item_documents'::regclass and not t.tgisinternal),
    'indexes', (select coalesce(jsonb_agg(i.indexname order by i.indexname), '[]'::jsonb)
                  from pg_indexes i where i.schemaname = 'public' and i.tablename = 'part_item_documents')));
  v_out := v_out || jsonb_build_object('table', v_tbl);

  -- ═══════════════════════════════════════════════════════════════════
  -- REFERENCIAS: un repuesto o un tipo con documentos no se borra
  -- ═══════════════════════════════════════════════════════════════════
  insert into public.part_item_documents (item_id, document_type_id, status, storage_path)
  values (v_item3, v_pdt2, 'uploaded', format('parts/%s/%s/c.pdf', v_proj, v_item3));
  v_out := v_out || jsonb_build_object('references', jsonb_build_object(
    'deleteItem', pg_temp.as_user(v_owner, format('select public.delete_part_item(%L)', v_item3), false),
    'deleteItemWithoutDocs', pg_temp.as_user(v_owner, format('select public.delete_part_item(%L)', v_item2), false),
    'deleteType', pg_temp.as_user(v_owner, format('select public.delete_parts_catalog_entry(''document_types'', %L)', v_pdt1), false)));

  -- ═══════════════════════════════════════════════════════════════════
  -- REFCOUNT: los objetos de parts/
  -- ═══════════════════════════════════════════════════════════════════
  -- v_doc1 (borrado suave) sigue referenciando v_path1: cuenta. Un segundo documento
  -- comparte el mismo objeto.
  insert into public.part_item_documents (item_id, document_type_id, status, storage_path)
  values (v_item, v_pdt1, 'uploaded', v_path1);
  insert into public.part_item_documents (item_id, document_type_id, status, storage_path)
  values (v_item, v_pdt2, 'uploaded', v_path2);
  v_refs := jsonb_build_object(
    'one', public.storage_object_refcount('vehicle-files', v_path2),
    'shared', public.storage_object_refcount('vehicle-files', v_path1),
    'softDeleted', (select count(*) from public.part_item_documents where storage_path = v_path1 and deleted_at is not null),
    'unknown', public.storage_object_refcount('vehicle-files', format('parts/%s/%s/nunca.pdf', v_proj, v_item)),
    'unknownBucket', pg_temp.outcome_of($q$select public.storage_object_refcount('bucket-que-no-existe', 'x')$q$));
  v_out := v_out || jsonb_build_object('refcount', v_refs);

  -- ═══════════════════════════════════════════════════════════════════
  -- LA CLAVE
  -- ═══════════════════════════════════════════════════════════════════
  v_out := v_out || jsonb_build_object('key', jsonb_build_object(
    'row', (select jsonb_build_object('module', p.module, 'resource', p.resource, 'action', p.action)
              from public.permissions p where p.key = 'parts.document.write'),
    'enforcedAt', (select p.enforced_at from public.permissions p where p.key = 'parts.document.write'),
    'holders', (select coalesce(jsonb_object_agg(ro.key, true), '{}'::jsonb)
                  from public.role_permissions rp join public.roles ro on ro.id = rp.role_id
                 where rp.permission_key = 'parts.document.write' and ro.is_system)));

  insert into _sonda_b6 (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_b6;

rollback;
`
}

export function parsePartItemDocumentsProbe(
  raw: string,
): PartItemDocumentsProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de documentos de repuestos (B6) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as PartItemDocumentsProbeSnapshot
}
