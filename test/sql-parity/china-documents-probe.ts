/**
 * Sonda de COMPORTAMIENTO de los documentos de la unidad China (C5 de
 * docs/flujos-por-origen.md §2.6, §6.3, §7.3, §12). Hermana de
 * `part-item-documents-probe.ts` (B6): corre dentro de un `BEGIN … ROLLBACK` desde
 * `pnpm gen:sql-snapshot`, y al snapshot llegan SQLSTATE, mensajes, nombres y cuentas
 * (fixtures de nombre fijo, nunca uuids ni `now()`), así que `snapshot-freshness` la puede
 * regenerar y comparar byte a byte.
 *
 * Las políticas de `storage.objects` las mide la otra sonda (`china-storage-probe.ts`): acá van
 * la tabla, las RPC, el refcount, el catálogo y el evaluador.
 *
 * LO QUE MIDE
 *   evaluator   LA PARIDAD. Los MISMOS casos que usó B6 (`EVALUATOR_CASES`: cantidad mínima y
 *               máxima, formatos, mime_type NULL, estado, borrados, otro tipo, otro sujeto…) pasan
 *               por `change_part_item_state` (con `part_item_documents`) y por
 *               `change_china_unit_state` (con `china_unit_documents`), con el mismo nombre de
 *               fase y de tipo, y se guarda lo que devolvió cada uno. El test exige que sean
 *               IDÉNTICOS (mensaje byte a byte); con el trío de B6 (vehículos ↔ repuestos) el de
 *               las tres funciones queda cerrado.
 *   batch       `change_china_units_state` usa la misma cuenta, unidad por unidad.
 *   bl          el criterio de C5: un requisito «BL (sólo PDF)» bloquea hasta que se aprueba un
 *               PDF — sin documento, con uno subido sin revisar y con una imagen aprobada sigue
 *               bloqueando; con el PDF aprobado, la unidad se mueve.
 *   table       RLS, los GRANT por columna, los CHECK de forma, quién queda como subió/revisó
 *               (el cliente no lo escribe) y el borrado suave.
 *   references  una unidad o un tipo con documentos no se borra, con mensaje.
 *   refcount    `storage_object_refcount` cuenta los objetos de `china/`, también los de una fila
 *               borrada suave y los compartidos.
 *   catalog     el catálogo propio de tipos de documento (§2.6): las seis RPC, la RLS directa, el
 *               borrado seguro y la auditoría.
 *   keys        las claves `china.document.write` y `china.catalog.write`: quién las tiene.
 *
 * ACTORES. El owner (todas las claves) y tres asesores con un rol ADITIVO temporal: `docs`
 * (china.unit.read + china.document.write), `read` (sólo china.unit.read) y `none` (sin ninguna).
 * `docs` tampoco tiene china.catalog.write: sirve para medir que subir archivos no edita el
 * catálogo.
 */

import { EVALUATOR_CASES } from './part-item-documents-probe'

export { EVALUATOR_CASES }

export interface Outcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
}

export interface CaseOutcomes {
  part: Outcome
  china: Outcome
}

export interface ChinaDocumentsProbeSnapshot {
  evaluator: {
    cases: Record<string, CaseOutcomes>
    /** `change_china_units_state` con el requisito de «tipo uno» y una sola unidad con su documento. */
    batch: {
      unit: string
      ok: boolean
      code: string | null
      reason: string | null
    }[]
  }
  bl: {
    noDocument: Outcome
    uploadedPdf: Outcome
    approvedImage: Outcome
    approvedPdf: Outcome
    /** La fase en que quedó la unidad después de cada intento, por nombre. */
    stateAfterEach: string[]
    /** Con un tope de 1: dos PDF aprobados también bloquean. */
    overCap: Outcome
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
      outsideChina: Outcome
      partsPrefix: Outcome
      otherUnitFolder: Outcome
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
    /** Una unidad SIN historial pero con un documento: lo frena `delete_china_unit`, con mensaje. */
    deleteUnit: Outcome
    /** La misma unidad con el documento ya borrado suave: sigue frenando (la fila y el archivo se conservan). */
    deleteUnitSoftDeleted: Outcome
    /** La misma sin documentos: pasa (control positivo). */
    deleteUnitWithoutDocs: Outcome
    /** La FK cruda, sin la RPC: RESTRICT. */
    deleteUnitRawFk: Outcome
  }
  refcount: {
    one: number
    shared: number
    softDeleted: number
    unknown: number
    unknownBucket: Outcome
    /** Un objeto de repuestos con el mismo nombre de archivo se cuenta aparte (una fila suya, no de China). */
    otherPrefix: number
  }
  catalog: {
    create: {
      owner: Outcome
      duplicate: Outcome
      duplicateCaseAndSpaces: Outcome
      empty: Outcome
      docs: Outcome
      none: Outcome
      /** Un alta directa por la API: la RLS de china.catalog.write. */
      directOwner: Outcome
      directDocs: Outcome
    }
    read: { docs: number; read: number; none: number; owner: number }
    update: {
      ok: Outcome
      unchanged: Outcome
      duplicate: Outcome
      notFound: Outcome
      empty: Outcome
      docs: Outcome
    }
    setActive: {
      off: Outcome
      isActiveAfter: boolean
      sameValue: Outcome
      notFound: Outcome
      docs: Outcome
    }
    swap: {
      ok: Outcome
      sortOrderAfter: number[]
      sameId: Outcome
      notFound: Outcome
      docs: Outcome
    }
    referenceCounts: {
      owner: { name: string; count: number }[]
      docs: Outcome
    }
    delete: {
      free: Outcome
      inUseByDocument: Outcome
      inUseByRequirement: Outcome
      notFound: Outcome
      docs: Outcome
    }
    /** `[action, target_table, name]` de cada fila de audit_logs del catálogo, en orden. */
    audit: [string, string, string][]
  }
  keys: {
    rows: Record<
      string,
      { module: string; resource: string; action: string } | null
    >
    enforcedAt: Record<string, string | null>
    /** Quiénes las tienen entre los roles de sistema. */
    holders: Record<string, string[]>
    /** `china.unit.read` suma las dos tablas nuevas a su enforced_at. */
    unitReadEnforcedAt: string | null
  }
}

export function chinaDocumentsProbeSql(): string {
  const cases = JSON.stringify(EVALUATOR_CASES)
  return `
begin;

create temp table _sonda_c5 (payload jsonb) on commit drop;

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

-- Una sentencia como postgres (sin RLS), atrapando el error.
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
  v_nil      constant text := '00000000-0000-0000-0000-00000000ffff';
  v_owner    uuid;
  v_advisors uuid[];
  v_docs     uuid;
  v_read     uuid;
  v_none     uuid;
  v_r_docs   uuid;
  v_r_read   uuid;
  -- Flujo de REPUESTOS
  v_ps_a uuid; v_ps_b uuid; v_proj uuid; v_item uuid; v_item2 uuid; v_pdt1 uuid; v_pdt2 uuid;
  -- Flujo CHINA
  v_cs_a uuid; v_cs_b uuid; v_cdt1 uuid; v_cdt2 uuid; v_unit uuid; v_unit2 uuid; v_unit3 uuid; v_unit4 uuid;
  c record; r record; d record;
  v_cases    jsonb := '{}'::jsonb;
  v_batch    jsonb;
  v_doc1     uuid;
  v_path1    text;
  v_path2    text;
  v_tbl      jsonb;
  v_ins      jsonb;
  v_rev      jsonb;
  v_del      jsonb;
  v_refs     jsonb;
  v_bl       jsonb;
  v_bl_doc   uuid;
  v_states   jsonb := '[]'::jsonb;
  v_cat      jsonb;
  v_ct_new   uuid;
  v_ct_req   uuid;
  v_ct_a     uuid;
  v_ct_b     uuid;
  v_mark     bigint;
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
    raise exception 'La sonda C5 necesita un owner y tres asesores activos en el seed.';
  end if;
  v_docs := v_advisors[1]; v_read := v_advisors[2]; v_none := v_advisors[3];

  -- Dos roles aditivos temporales.
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_c5_docs_' || v_tag, 'Sonda C5 documentos', false, 900) returning id into v_r_docs;
  insert into public.role_permissions (role_id, permission_key) values
    (v_r_docs, 'china.unit.read'), (v_r_docs, 'china.document.write');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_docs, v_r_docs, false);
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_c5_read_' || v_tag, 'Sonda C5 leer', false, 901) returning id into v_r_read;
  insert into public.role_permissions (role_id, permission_key) values (v_r_read, 'china.unit.read');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_read, v_r_read, false);

  -- ═══════════════════════════════════════════════════════════════════
  -- FIXTURES: el mismo escenario en los dos flujos, con los MISMOS nombres
  -- (de fase y de tipo) para que el mensaje del evaluador sea comparable
  -- byte a byte.
  -- ═══════════════════════════════════════════════════════════════════
  insert into public.part_states (name, created_by, sort_order, is_initial)
  values ('Sonda C5 inicial', v_owner, 9800, true) returning id into v_ps_a;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda C5 destino', v_owner, 9801) returning id into v_ps_b;
  insert into public.part_state_transitions (from_state_id, to_state_id, created_by)
  values (v_ps_a, v_ps_b, v_owner);
  insert into public.part_document_types (name, created_by) values ('Sonda C5 tipo uno', v_owner) returning id into v_pdt1;
  insert into public.part_document_types (name, created_by) values ('Sonda C5 tipo dos', v_owner) returning id into v_pdt2;
  insert into public.part_projects (vehicle_label, client_name, created_by)
  values ('Sonda C5 proyecto', 'Cliente C5', v_owner) returning id into v_proj;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_proj, 'Sonda C5 i1', v_ps_a, v_owner) returning id into v_item;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_proj, 'Sonda C5 i2', v_ps_a, v_owner) returning id into v_item2;

  insert into public.china_unit_states (name, created_by, sort_order, is_initial)
  values ('Sonda C5 inicial', v_owner, 9800, true) returning id into v_cs_a;
  insert into public.china_unit_states (name, created_by, sort_order)
  values ('Sonda C5 destino', v_owner, 9801) returning id into v_cs_b;
  insert into public.china_unit_state_transitions (from_state_id, to_state_id, created_by)
  values (v_cs_a, v_cs_b, v_owner);
  -- sort_order distintos a propósito: el swap del catálogo no probaría nada con dos iguales.
  insert into public.china_document_types (name, sort_order, created_by) values ('Sonda C5 tipo uno', 9810, v_owner) returning id into v_cdt1;
  insert into public.china_document_types (name, sort_order, created_by) values ('Sonda C5 tipo dos', 9820, v_owner) returning id into v_cdt2;
  insert into public.china_units (model_label, client_name, current_state_id, created_by)
  values ('Sonda C5 U1', 'Cliente C5', v_cs_a, v_owner) returning id into v_unit;
  insert into public.china_units (model_label, client_name, current_state_id, created_by)
  values ('Sonda C5 U2', 'Cliente C5', v_cs_a, v_owner) returning id into v_unit2;
  -- La 3 nunca se mueve ni se anota: borrarla sólo la frenan sus documentos.
  insert into public.china_units (model_label, client_name, current_state_id, created_by)
  values ('Sonda C5 U3', 'Cliente C5', v_cs_a, v_owner) returning id into v_unit3;
  insert into public.china_units (model_label, client_name, current_state_id, created_by)
  values ('Sonda C5 U4', 'Cliente C5', v_cs_a, v_owner) returning id into v_unit4;

  -- ═══════════════════════════════════════════════════════════════════
  -- EVALUADOR: LOS MISMOS CASOS EN LOS DOS FLUJOS
  -- ═══════════════════════════════════════════════════════════════════
  for c in select e.value as def from jsonb_array_elements($cases$${cases}$cases$::jsonb) e
  loop
    delete from public.part_state_requirements where state_id = v_ps_b;
    delete from public.china_unit_state_requirements where state_id = v_cs_b;
    delete from public.part_item_documents where item_id in (v_item, v_item2);
    delete from public.china_unit_documents where unit_id in (v_unit, v_unit2);

    for r in select e.value as def from jsonb_array_elements(c.def -> 'requirements') e
    loop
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
      insert into public.china_unit_state_requirements
        (state_id, kind, document_type_id, is_blocking, min_files, max_files, allowed_mime_types, created_by)
      values (v_cs_b, 'document',
              case r.def ->> 'type' when 'uno' then v_cdt1 else v_cdt2 end,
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
      insert into public.china_unit_documents
        (unit_id, document_type_id, status, storage_path, mime_type, deleted_at)
      values (case when coalesce((d.def ->> 'elsewhere')::boolean, false) then v_unit2 else v_unit end,
              case d.def ->> 'type' when 'uno' then v_cdt1 else v_cdt2 end,
              d.def ->> 'status',
              case when d.def ->> 'status' = 'pending' then null
                   else format('china/%s/doc-%s.bin',
                          case when coalesce((d.def ->> 'elsewhere')::boolean, false) then v_unit2 else v_unit end,
                          d.n) end,
              d.def ->> 'mime',
              case when coalesce((d.def ->> 'deleted')::boolean, false) then now() end);
    end loop;

    v_cases := v_cases || jsonb_build_object(c.def ->> 'name', jsonb_build_object(
      'part', pg_temp.as_user(v_owner, format(
        'select public.change_part_item_state(%L::uuid, %L::uuid)', v_item, v_ps_b), false),
      'china', pg_temp.as_user(v_owner, format(
        'select public.change_china_unit_state(%L::uuid, %L::uuid)', v_unit, v_cs_b), false)));
  end loop;

  -- Lote: la unidad 1 con su documento aprobado, la 2 sin nada.
  delete from public.china_unit_state_requirements where state_id = v_cs_b;
  delete from public.china_unit_documents where unit_id in (v_unit, v_unit2);
  insert into public.china_unit_state_requirements (state_id, kind, document_type_id, is_blocking, min_files, created_by)
  values (v_cs_b, 'document', v_cdt1, true, 1, v_owner);
  insert into public.china_unit_documents (unit_id, document_type_id, status, storage_path, mime_type)
  values (v_unit, v_cdt1, 'approved', format('china/%s/lote.pdf', v_unit), 'application/pdf');
  v_batch := pg_temp.json_as(v_owner, format(
    'select jsonb_agg(jsonb_build_object(''unit'', u.model_label, ''ok'', r.ok, ''code'', r.error_code, ''reason'', r.reason) order by u.model_label) from public.change_china_units_state(array[%L::uuid, %L::uuid], %L::uuid) r join public.china_units u on u.id = r.unit_id',
    v_unit, v_unit2, v_cs_b));
  -- El lote movió la unidad 1: se la devuelve a la fase inicial para lo que sigue.
  update public.china_units set current_state_id = v_cs_a where id in (v_unit, v_unit2);
  delete from public.china_unit_documents where unit_id in (v_unit, v_unit2);
  delete from public.china_unit_state_requirements where state_id = v_cs_b;
  delete from public.china_unit_state_history where unit_id in (v_unit, v_unit2);

  v_out := v_out || jsonb_build_object('evaluator', jsonb_build_object('cases', v_cases, 'batch', v_batch));

  -- ═══════════════════════════════════════════════════════════════════
  -- «BL (SÓLO PDF)» BLOQUEA HASTA QUE SE APRUEBA UN PDF
  -- ═══════════════════════════════════════════════════════════════════
  insert into public.china_document_types (name, created_by) values ('BL', v_owner) returning id into v_ct_new;
  insert into public.china_unit_state_requirements
    (state_id, kind, document_type_id, is_blocking, min_files, allowed_mime_types, created_by)
  values (v_cs_b, 'document', v_ct_new, true, 1, array['application/pdf'], v_owner);

  v_bl := jsonb_build_object('noDocument', pg_temp.as_user(v_owner, format(
    'select public.change_china_unit_state(%L::uuid, %L::uuid)', v_unit, v_cs_b), false));
  select count(*) into v_n from public.china_units where id = v_unit and current_state_id = v_cs_a;
  v_states := v_states || to_jsonb((select name from public.china_unit_states s join public.china_units u on u.current_state_id = s.id where u.id = v_unit));

  -- Un PDF subido, sin revisar: todavía no cuenta.
  insert into public.china_unit_documents (unit_id, document_type_id, status, storage_path, filename, mime_type)
  values (v_unit, v_ct_new, 'uploaded', format('china/%s/bl.pdf', v_unit), 'bl.pdf', 'application/pdf')
  returning id into v_bl_doc;
  v_bl := v_bl || jsonb_build_object('uploadedPdf', pg_temp.as_user(v_owner, format(
    'select public.change_china_unit_state(%L::uuid, %L::uuid)', v_unit, v_cs_b), false));
  v_states := v_states || to_jsonb((select name from public.china_unit_states s join public.china_units u on u.current_state_id = s.id where u.id = v_unit));

  -- Una IMAGEN aprobada: es del tipo pero no del formato.
  insert into public.china_unit_documents (unit_id, document_type_id, status, storage_path, filename, mime_type)
  values (v_unit, v_ct_new, 'approved', format('china/%s/bl.jpg', v_unit), 'bl.jpg', 'image/jpeg');
  v_bl := v_bl || jsonb_build_object('approvedImage', pg_temp.as_user(v_owner, format(
    'select public.change_china_unit_state(%L::uuid, %L::uuid)', v_unit, v_cs_b), false));
  v_states := v_states || to_jsonb((select name from public.china_unit_states s join public.china_units u on u.current_state_id = s.id where u.id = v_unit));

  -- Con un tope de 1: dos PDF aprobados también bloquean.
  update public.china_unit_state_requirements set max_files = 1 where state_id = v_cs_b and document_type_id = v_ct_new;
  update public.china_unit_documents set status = 'approved' where id = v_bl_doc;
  insert into public.china_unit_documents (unit_id, document_type_id, status, storage_path, filename, mime_type)
  values (v_unit, v_ct_new, 'approved', format('china/%s/bl2.pdf', v_unit), 'bl2.pdf', 'application/pdf');
  v_bl := v_bl || jsonb_build_object('overCap', pg_temp.as_user(v_owner, format(
    'select public.change_china_unit_state(%L::uuid, %L::uuid)', v_unit, v_cs_b), false));
  update public.china_unit_state_requirements set max_files = null where state_id = v_cs_b and document_type_id = v_ct_new;
  delete from public.china_unit_documents where storage_path = format('china/%s/bl2.pdf', v_unit);
  delete from public.china_unit_documents where storage_path = format('china/%s/bl.jpg', v_unit);

  -- El PDF aprobado y nada más: la unidad se mueve de verdad.
  v_bl := v_bl || jsonb_build_object('approvedPdf', pg_temp.as_user(v_owner, format(
    'select public.change_china_unit_state(%L::uuid, %L::uuid)', v_unit, v_cs_b), true));
  v_states := v_states || to_jsonb((select name from public.china_unit_states s join public.china_units u on u.current_state_id = s.id where u.id = v_unit));
  v_out := v_out || jsonb_build_object('bl', v_bl || jsonb_build_object('stateAfterEach', v_states));

  -- Se limpia lo que dejó el escenario del BL para lo que sigue.
  delete from public.china_unit_state_history where unit_id = v_unit;
  update public.china_units set current_state_id = v_cs_a where id = v_unit;
  delete from public.china_unit_documents where unit_id = v_unit;
  delete from public.china_unit_state_requirements where state_id = v_cs_b;
  delete from public.china_document_types where id = v_ct_new;

  -- ═══════════════════════════════════════════════════════════════════
  -- LA TABLA
  -- ═══════════════════════════════════════════════════════════════════
  v_path1 := format('china/%s/a.pdf', v_unit);
  v_path2 := format('china/%s/b.pdf', v_unit);

  v_ins := jsonb_build_object(
    'docs', pg_temp.as_user(v_docs, format(
      'insert into public.china_unit_documents (unit_id, document_type_id, status, storage_path, filename, mime_type, size_bytes) values (%L, %L, ''uploaded'', %L, ''a.pdf'', ''application/pdf'', 100)',
      v_unit, v_cdt1, v_path1), true));
  select * into v_row from public.china_unit_documents where storage_path = v_path1;
  v_doc1 := v_row.id;
  v_ins := v_ins || jsonb_build_object(
    'stamped', jsonb_build_object('uploadedByIsActor', v_row.uploaded_by = v_docs, 'status', v_row.status),
    'read', pg_temp.as_user(v_read, format(
      'insert into public.china_unit_documents (unit_id, document_type_id, status, storage_path) values (%L, %L, ''uploaded'', %L)',
      v_unit, v_cdt1, v_path2), false),
    'none', pg_temp.as_user(v_none, format(
      'insert into public.china_unit_documents (unit_id, document_type_id, status, storage_path) values (%L, %L, ''uploaded'', %L)',
      v_unit, v_cdt1, v_path2), false),
    'spoofUploadedBy', pg_temp.as_user(v_docs, format(
      'insert into public.china_unit_documents (unit_id, document_type_id, status, storage_path, uploaded_by) values (%L, %L, ''uploaded'', %L, %L)',
      v_unit, v_cdt1, v_path2, v_owner), false),
    'outsideChina', pg_temp.as_user(v_docs, format(
      'insert into public.china_unit_documents (unit_id, document_type_id, status, storage_path) values (%L, %L, ''uploaded'', ''sonda/b.pdf'')',
      v_unit, v_cdt1), false),
    'partsPrefix', pg_temp.as_user(v_docs, format(
      'insert into public.china_unit_documents (unit_id, document_type_id, status, storage_path) values (%L, %L, ''uploaded'', %L)',
      v_unit, v_cdt1, format('parts/%s/%s/b.pdf', v_proj, v_item)), false),
    'otherUnitFolder', pg_temp.as_user(v_docs, format(
      'insert into public.china_unit_documents (unit_id, document_type_id, status, storage_path) values (%L, %L, ''uploaded'', %L)',
      v_unit, v_cdt1, format('china/%s/b.pdf', v_unit2)), false),
    'approvedWithoutFile', pg_temp.as_user(v_docs, format(
      'insert into public.china_unit_documents (unit_id, document_type_id, status) values (%L, %L, ''approved'')',
      v_unit, v_cdt1), false),
    'pendingWithoutFile', pg_temp.as_user(v_docs, format(
      'insert into public.china_unit_documents (unit_id, document_type_id, status) values (%L, %L, ''pending'')',
      v_unit, v_cdt1), false));

  v_rev := jsonb_build_object(
    'approve', pg_temp.as_user(v_docs, format(
      'update public.china_unit_documents set status = ''approved'' where id = %L', v_doc1), true));
  select * into v_row from public.china_unit_documents where id = v_doc1;
  v_rev := v_rev || jsonb_build_object(
    'approved', jsonb_build_object(
      'reviewedByIsActor', v_row.reviewed_by = v_docs,
      'reviewedAtSet', v_row.reviewed_at is not null),
    'revert', pg_temp.as_user(v_docs, format(
      'update public.china_unit_documents set status = ''uploaded'' where id = %L', v_doc1), true));
  select * into v_row from public.china_unit_documents where id = v_doc1;
  v_rev := v_rev || jsonb_build_object(
    'reverted', jsonb_build_object(
      'reviewedBy', v_row.reviewed_by is not null,
      'reviewedAt', v_row.reviewed_at is not null),
    'readOnlyRows', pg_temp.n_as(v_read, format(
      'with u as (update public.china_unit_documents set status = ''approved'' where id = %L returning 1) select count(*) from u', v_doc1)),
    'spoofReviewedBy', pg_temp.as_user(v_docs, format(
      'update public.china_unit_documents set reviewed_by = %L where id = %L', v_owner, v_doc1), false),
    'spoofDeletedAt', pg_temp.as_user(v_docs, format(
      'update public.china_unit_documents set deleted_at = now() where id = %L', v_doc1), false));

  v_tbl := jsonb_build_object(
    'insert', v_ins,
    'review', v_rev,
    'read', jsonb_build_object(
      'docs', pg_temp.n_as(v_docs, format('select count(*) from public.china_unit_documents where unit_id = %L', v_unit)),
      'read', pg_temp.n_as(v_read, format('select count(*) from public.china_unit_documents where unit_id = %L', v_unit)),
      'none', pg_temp.n_as(v_none, format('select count(*) from public.china_unit_documents where unit_id = %L', v_unit))));

  -- Borrar: sólo por la RPC, y suave.
  v_del := jsonb_build_object(
    'direct', pg_temp.as_user(v_owner, format('delete from public.china_unit_documents where id = %L', v_doc1), false),
    'readOnly', pg_temp.as_user(v_read, format('select public.delete_china_unit_document(%L)', v_doc1), false),
    'docs', pg_temp.as_user(v_docs, format('select public.delete_china_unit_document(%L)', v_doc1), true),
    'visibleAfter', pg_temp.n_as(v_read, format('select count(*) from public.china_unit_documents where id = %L', v_doc1)));
  select count(*) into v_n from public.china_unit_documents where id = v_doc1 and deleted_at is not null and deleted_by = v_docs;
  v_del := v_del || jsonb_build_object(
    'rowsAfterAsOwner', v_n,
    'twice', pg_temp.as_user(v_docs, format('select public.delete_china_unit_document(%L)', v_doc1), false));
  v_tbl := v_tbl || jsonb_build_object('delete', v_del);

  v_tbl := v_tbl || jsonb_build_object('structure', jsonb_build_object(
    'rls', (select pc.relrowsecurity from pg_class pc where pc.oid = 'public.china_unit_documents'::regclass),
    'foreignKeys', (select coalesce(jsonb_object_agg(a.attname, k.confdeltype::text), '{}'::jsonb)
                      from pg_constraint k
                      join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
                     where k.conrelid = 'public.china_unit_documents'::regclass and k.contype = 'f'),
    'anon', jsonb_build_object(
      'select', has_table_privilege('anon', 'public.china_unit_documents', 'select') or has_any_column_privilege('anon', 'public.china_unit_documents', 'select'),
      'insert', has_table_privilege('anon', 'public.china_unit_documents', 'insert') or has_any_column_privilege('anon', 'public.china_unit_documents', 'insert'),
      'update', has_table_privilege('anon', 'public.china_unit_documents', 'update') or has_any_column_privilege('anon', 'public.china_unit_documents', 'update'),
      'delete', has_table_privilege('anon', 'public.china_unit_documents', 'delete')),
    'authenticatedTable', jsonb_build_object(
      'select', has_table_privilege('authenticated', 'public.china_unit_documents', 'select'),
      'insert', has_table_privilege('authenticated', 'public.china_unit_documents', 'insert'),
      'update', has_table_privilege('authenticated', 'public.china_unit_documents', 'update'),
      'delete', has_table_privilege('authenticated', 'public.china_unit_documents', 'delete')),
    'columnInsert', (select coalesce(jsonb_agg(a.attname order by a.attname), '[]'::jsonb)
                       from pg_attribute a
                      where a.attrelid = 'public.china_unit_documents'::regclass and a.attnum > 0 and not a.attisdropped
                        and has_column_privilege('authenticated', 'public.china_unit_documents', a.attname, 'insert')),
    'columnUpdate', (select coalesce(jsonb_agg(a.attname order by a.attname), '[]'::jsonb)
                       from pg_attribute a
                      where a.attrelid = 'public.china_unit_documents'::regclass and a.attnum > 0 and not a.attisdropped
                        and has_column_privilege('authenticated', 'public.china_unit_documents', a.attname, 'update')),
    'triggers', (select coalesce(jsonb_agg(t.tgname order by t.tgname), '[]'::jsonb)
                   from pg_trigger t where t.tgrelid = 'public.china_unit_documents'::regclass and not t.tgisinternal),
    'indexes', (select coalesce(jsonb_agg(i.indexname order by i.indexname), '[]'::jsonb)
                  from pg_indexes i where i.schemaname = 'public' and i.tablename = 'china_unit_documents')));
  v_out := v_out || jsonb_build_object('table', v_tbl);

  -- ═══════════════════════════════════════════════════════════════════
  -- REFERENCIAS: una unidad con documentos no se borra
  -- ═══════════════════════════════════════════════════════════════════
  insert into public.china_unit_documents (unit_id, document_type_id, status, storage_path)
  values (v_unit3, v_cdt2, 'uploaded', format('china/%s/c.pdf', v_unit3));
  v_out := v_out || jsonb_build_object('references', jsonb_build_object(
    'deleteUnit', pg_temp.as_user(v_owner, format('select public.delete_china_unit(%L)', v_unit3), false),
    'deleteUnitRawFk', pg_temp.outcome_of(format(
      'with d as (delete from public.china_units where id = %L returning 1) select count(*) from d', v_unit3)),
    'deleteUnitWithoutDocs', pg_temp.as_user(v_owner, format('select public.delete_china_unit(%L)', v_unit4), false)));
  -- Con el documento borrado suave: la fila y el archivo se conservan, así que sigue frenando.
  update public.china_unit_documents set deleted_at = now(), deleted_by = v_owner where unit_id = v_unit3;
  v_out := jsonb_set(v_out, '{references,deleteUnitSoftDeleted}',
    pg_temp.as_user(v_owner, format('select public.delete_china_unit(%L)', v_unit3), false));
  update public.china_unit_documents set deleted_at = null, deleted_by = null where unit_id = v_unit3;

  -- ═══════════════════════════════════════════════════════════════════
  -- REFCOUNT: los objetos de china/
  -- ═══════════════════════════════════════════════════════════════════
  -- v_doc1 (borrado suave) sigue referenciando v_path1: cuenta. Un segundo documento
  -- comparte el mismo objeto.
  insert into public.china_unit_documents (unit_id, document_type_id, status, storage_path)
  values (v_unit, v_cdt1, 'uploaded', v_path1);
  insert into public.china_unit_documents (unit_id, document_type_id, status, storage_path)
  values (v_unit, v_cdt2, 'uploaded', v_path2);
  -- Y un objeto de repuestos con el mismo nombre de archivo: no se mezcla con el de China.
  insert into public.part_item_documents (item_id, document_type_id, status, storage_path)
  values (v_item, v_pdt1, 'uploaded', format('parts/%s/%s/a.pdf', v_proj, v_item));
  v_refs := jsonb_build_object(
    'one', public.storage_object_refcount('vehicle-files', v_path2),
    'shared', public.storage_object_refcount('vehicle-files', v_path1),
    'softDeleted', (select count(*) from public.china_unit_documents where storage_path = v_path1 and deleted_at is not null),
    'unknown', public.storage_object_refcount('vehicle-files', format('china/%s/nunca.pdf', v_unit)),
    'unknownBucket', pg_temp.outcome_of($q$select public.storage_object_refcount('bucket-que-no-existe', 'x')$q$),
    'otherPrefix', public.storage_object_refcount('vehicle-files', format('parts/%s/%s/a.pdf', v_proj, v_item)));
  v_out := v_out || jsonb_build_object('refcount', v_refs);

  -- ═══════════════════════════════════════════════════════════════════
  -- EL CATÁLOGO DE TIPOS DE DOCUMENTO
  -- ═══════════════════════════════════════════════════════════════════
  select coalesce(max(id), 0) into v_mark from public.audit_logs;
  v_cat := jsonb_build_object('create', jsonb_build_object(
    'owner', pg_temp.as_user(v_owner, $q$select public.create_china_document_type('Sonda C5 nuevo', 'Un tipo nuevo')$q$, true),
    'duplicate', pg_temp.as_user(v_owner, $q$select public.create_china_document_type('Sonda C5 nuevo')$q$, false),
    'duplicateCaseAndSpaces', pg_temp.as_user(v_owner, $q$select public.create_china_document_type('  sonda c5 NUEVO ')$q$, false),
    'empty', pg_temp.as_user(v_owner, $q$select public.create_china_document_type('   ')$q$, false),
    'docs', pg_temp.as_user(v_docs, $q$select public.create_china_document_type('Sonda C5 docs')$q$, false),
    'none', pg_temp.as_user(v_none, $q$select public.create_china_document_type('Sonda C5 none')$q$, false),
    'directOwner', pg_temp.as_user(v_owner, $q$insert into public.china_document_types (name) values ('Sonda C5 directo')$q$, false),
    'directDocs', pg_temp.as_user(v_docs, $q$insert into public.china_document_types (name) values ('Sonda C5 directo')$q$, false)));
  select id into v_ct_a from public.china_document_types where name = 'Sonda C5 nuevo';
  v_cat := v_cat || jsonb_build_object('read', jsonb_build_object(
    'docs', pg_temp.n_as(v_docs, $q$select count(*) from public.china_document_types where name like 'Sonda C5%'$q$),
    'read', pg_temp.n_as(v_read, $q$select count(*) from public.china_document_types where name like 'Sonda C5%'$q$),
    'none', pg_temp.n_as(v_none, $q$select count(*) from public.china_document_types where name like 'Sonda C5%'$q$),
    'owner', pg_temp.n_as(v_owner, $q$select count(*) from public.china_document_types where name like 'Sonda C5%'$q$)));

  v_cat := v_cat || jsonb_build_object('update', jsonb_build_object(
    'ok', pg_temp.as_user(v_owner, format('select public.update_china_document_type(%L, ''Sonda C5 renombrado'', ''Otra descripción'')', v_ct_a), true),
    'unchanged', pg_temp.as_user(v_owner, format('select public.update_china_document_type(%L, ''Sonda C5 renombrado'', ''Otra descripción'')', v_ct_a), true),
    'duplicate', pg_temp.as_user(v_owner, format('select public.update_china_document_type(%L, ''Sonda C5 tipo uno'')', v_ct_a), false),
    'notFound', pg_temp.as_user(v_owner, format('select public.update_china_document_type(%L, ''Sonda C5 x'')', v_nil), false),
    'empty', pg_temp.as_user(v_owner, format('select public.update_china_document_type(%L, ''  '')', v_ct_a), false),
    'docs', pg_temp.as_user(v_docs, format('select public.update_china_document_type(%L, ''Sonda C5 otro'')', v_ct_a), false)));

  v_cat := v_cat || jsonb_build_object('setActive', jsonb_build_object(
    'off', pg_temp.as_user(v_owner, format('select public.set_china_document_type_active(%L, false)', v_ct_a), true),
    'sameValue', pg_temp.as_user(v_owner, format('select public.set_china_document_type_active(%L, false)', v_ct_a), false),
    'notFound', pg_temp.as_user(v_owner, format('select public.set_china_document_type_active(%L, false)', v_nil), false),
    'docs', pg_temp.as_user(v_docs, format('select public.set_china_document_type_active(%L, true)', v_ct_a), false)));
  -- Lo que quedó se lee en OTRA sentencia: dentro de la misma, el snapshot es el de antes del efecto.
  v_cat := jsonb_set(v_cat, '{setActive,isActiveAfter}',
    to_jsonb((select is_active from public.china_document_types where id = v_ct_a)));

  v_cat := v_cat || jsonb_build_object('swap', jsonb_build_object(
    'ok', pg_temp.as_user(v_owner, format('select public.swap_china_document_type_sort_order(%L, %L)', v_cdt1, v_cdt2), true),
    'sameId', pg_temp.as_user(v_owner, format('select public.swap_china_document_type_sort_order(%L, %L)', v_cdt1, v_cdt1), false),
    'notFound', pg_temp.as_user(v_owner, format('select public.swap_china_document_type_sort_order(%L, %L)', v_cdt1, v_nil), false),
    'docs', pg_temp.as_user(v_docs, format('select public.swap_china_document_type_sort_order(%L, %L)', v_cdt1, v_cdt2), false)));
  v_cat := jsonb_set(v_cat, '{swap,sortOrderAfter}', jsonb_build_array(
    (select sort_order from public.china_document_types where id = v_cdt1),
    (select sort_order from public.china_document_types where id = v_cdt2)));

  -- Un tipo en uso SÓLO por una FASE (requisito) y otros por documentos.
  insert into public.china_document_types (name, created_by) values ('Sonda C5 pedido', v_owner) returning id into v_ct_req;
  insert into public.china_unit_state_requirements (state_id, kind, document_type_id, is_blocking, created_by)
  values (v_cs_b, 'document', v_ct_req, false, v_owner);
  v_cat := v_cat || jsonb_build_object('referenceCounts', jsonb_build_object(
    'owner', pg_temp.json_as(v_owner, $q$select coalesce(jsonb_agg(jsonb_build_object('name', t.name, 'count', r.reference_count) order by t.name), '[]'::jsonb) from public.get_china_document_type_reference_counts() r join public.china_document_types t on t.id = r.entry_id where t.name like 'Sonda C5%'$q$),
    'docs', pg_temp.as_user(v_docs, 'select * from public.get_china_document_type_reference_counts()', false)));

  select id into v_ct_b from public.china_document_types where name = 'Sonda C5 renombrado';
  v_cat := v_cat || jsonb_build_object('delete', jsonb_build_object(
    'free', pg_temp.as_user(v_owner, format('select public.delete_china_document_type(%L)', v_ct_b), true),
    'inUseByDocument', pg_temp.as_user(v_owner, format('select public.delete_china_document_type(%L)', v_cdt1), false),
    'inUseByRequirement', pg_temp.as_user(v_owner, format('select public.delete_china_document_type(%L)', v_ct_req), false),
    'notFound', pg_temp.as_user(v_owner, format('select public.delete_china_document_type(%L)', v_nil), false),
    'docs', pg_temp.as_user(v_docs, format('select public.delete_china_document_type(%L)', v_cdt1), false)));
  v_cat := v_cat || jsonb_build_object('audit', (
    select coalesce(jsonb_agg(jsonb_build_array(a.action::text, a.target_table, coalesce(a.new_data ->> 'name', a.old_data ->> 'name', '?')) order by a.id), '[]'::jsonb)
      from public.audit_logs a
     where a.id > v_mark and a.target_table = 'china_document_types'));
  v_out := v_out || jsonb_build_object('catalog', v_cat);

  -- ═══════════════════════════════════════════════════════════════════
  -- LAS CLAVES
  -- ═══════════════════════════════════════════════════════════════════
  v_out := v_out || jsonb_build_object('keys', jsonb_build_object(
    'rows', (select coalesce(jsonb_object_agg(p.key, jsonb_build_object('module', p.module, 'resource', p.resource, 'action', p.action)), '{}'::jsonb)
               from public.permissions p where p.key in ('china.document.write', 'china.catalog.write')),
    'enforcedAt', (select coalesce(jsonb_object_agg(p.key, p.enforced_at), '{}'::jsonb)
                     from public.permissions p where p.key in ('china.document.write', 'china.catalog.write')),
    'holders', (select coalesce(jsonb_object_agg(k.key, k.roles), '{}'::jsonb)
                  from (select rp.permission_key as key, jsonb_agg(ro.key order by ro.key) as roles
                          from public.role_permissions rp join public.roles ro on ro.id = rp.role_id
                         where rp.permission_key in ('china.document.write', 'china.catalog.write') and ro.is_system
                         group by rp.permission_key) k),
    'unitReadEnforcedAt', (select p.enforced_at from public.permissions p where p.key = 'china.unit.read')));

  insert into _sonda_c5 (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_c5;

rollback;
`
}

export function parseChinaDocumentsProbe(
  raw: string,
): ChinaDocumentsProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de documentos de China (C5) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as ChinaDocumentsProbeSnapshot
}
