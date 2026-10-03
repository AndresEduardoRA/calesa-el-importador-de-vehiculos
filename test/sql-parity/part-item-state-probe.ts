/**
 * Sonda de COMPORTAMIENTO del cambio de fase de un repuesto (B3b de
 * docs/repuestos-y-flujos.md §2.2, §2.3, §4.3, §6.8, §12). Hermana de
 * `part-projects-probe.ts` (B3a) y de `part-flow-config-probe.ts` (B2a): corre
 * dentro de un `BEGIN … ROLLBACK` desde `pnpm gen:sql-snapshot`, y al snapshot
 * llegan SQLSTATE, mensajes, nombres y conteos (fixtures de nombre fijo, nunca
 * uuids ni marcas de tiempo), así que `snapshot-freshness` la puede regenerar y
 * comparar byte a byte.
 *
 * POR QUÉ COMPORTAMIENTO. «Sin parts.item.advance, 42501», «los roles de la fase
 * no tienen exención por dueño», «el lote mueve los demás» o «cada ítem es
 * atómico» no son cosas que un regex sobre el cuerpo de una función pueda
 * probar: se ejercitan con los actores reales (`authenticated` con los claims de
 * un usuario del seed) y se mide el resultado.
 *
 * LO QUE NO PUEDE MEDIR. Dos movimientos SIMULTÁNEOS del mismo ítem necesitan
 * dos conexiones de verdad, y esta sonda es una sola transacción. Eso lo prueba
 * `e2e/repuestos-movimiento.spec.ts` con dos sesiones psql concurrentes. Acá sí
 * se mide lo que sale de un `p_expected_state_id` viejo: el PT409 y que no se
 * escriba nada.
 *
 * ACTORES. El owner y el admin del seed, y tres asesores a los que se les da un
 * rol ADITIVO temporal con exactamente las claves del caso:
 *   advisorNoAdvance   parts.project.read + parts.project.write: lee y escribe,
 *                      pero no mueve
 *   advisorMove        parts.item.advance
 *   advisorEncargado   parts.item.advance, y es el rol que concede la fase
 *                      «restringida»
 *
 * LAS GEMELAS (`twins` y `divergences`). Los mismos casos contra
 * `change_vehicle_state` y `change_part_item_state`, con fases de el mismo
 * nombre en los dos flujos, para que la comparación sea del texto entero. `twins`
 * son los que tienen que dar IGUAL (destino inexistente, inactivo, transición
 * inexistente, requisito de documento y de dato, y el orden en que se evalúan);
 * `divergences`, los que difieren A PROPÓSITO (el ítem se llama repuesto). Hasta
 * B5 el requisito de documento era una divergencia («(0 de m)»: no había dónde
 * subir archivos); B6 creó part_item_documents y pasó a ser una gemela más.
 */

export interface Outcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
}

export interface TwinOutcome {
  vehicles: Outcome
  parts: Outcome
}

export interface BatchRowOutcome {
  /** La descripción del repuesto (`(no existe)` si el id no existe). */
  item: string
  ok: boolean
  errorCode: string | null
  reason: string | null
}

export interface PartItemStateProbeSnapshot {
  twins: Record<string, TwinOutcome>
  divergences: Record<string, TwinOutcome>
  permission: {
    /** Lee y escribe repuestos, pero no tiene parts.item.advance. */
    noAdvance: {
      single: Outcome
      batch: Outcome
      /** El ítem sigue donde estaba. */
      stateAfter: string
    }
    /** Tiene SÓLO parts.item.advance (sin leer repuestos): mueve igual. */
    advanceOnly: { single: Outcome }
    /** Control positivo con las dos RPC: owner y admin del seed. */
    ownerAndAdmin: { owner: Outcome; admin: Outcome }
  }
  roles: {
    /** La fase destino sólo la conceden los que tienen el rol aditivo. */
    restricted: {
      owner: Outcome
      admin: Outcome
      keyWithoutRole: Outcome
      keyWithRole: Outcome
    }
    /** La fase destino la concede el rol de SISTEMA `owner`. */
    systemOwnerRole: { owner: Outcome; admin: Outcome }
    /** Sin filas en part_state_allowed_roles: cualquiera con la clave. */
    unrestricted: { advisorWithKey: Outcome }
    /** El rol se mira ANTES que los requisitos. */
    roleBeforeRequirements: { keyWithoutRole: Outcome; keyWithRole: Outcome }
  }
  requirements: {
    document: {
      blocking: Outcome
      twoFilesAndOrder: Outcome
      nonBlocking: Outcome
    }
    field: { missing: Outcome; set: Outcome; softOnly: Outcome }
    both: Outcome
    /** Un texto en blanco (o sólo espacios) no cuenta como dato cargado. */
    blankText: Outcome
  }
  effects: {
    success: {
      outcome: Outcome
      stateAfter: string
      /** `[from, to, note, changedBy es quien movió]` */
      history: [string | null, string, string | null, boolean][]
      /** `[action, target_table, old.state_name, new.state_name, new.note, actor, project_id]` */
      audit: [string, string, string, string, string | null, boolean, boolean][]
    }
    blankNote: {
      history: [string | null, string, string | null, boolean][]
    }
    /** Un movimiento que falla no deja ni historial ni auditoría ni cambio. */
    failure: {
      outcome: Outcome
      stateAfter: string
      historyRows: number
      auditRows: number
    }
  }
  optimistic: {
    stale: Outcome
    staleLeavesNothing: {
      stateAfter: string
      historyRows: number
      auditRows: number
    }
    matching: Outcome
    /** Con la fase esperada vieja Y un destino inexistente: gana el PT409. */
    staleBeforeDestination: Outcome
    /** Un ítem que no existe, aun con fase esperada. */
    itemNotFound: Outcome
  }
  batch: {
    /** Dos se mueven, uno falta un dato, uno no tiene transición, uno no existe. */
    mixed: {
      rows: BatchRowOutcome[]
      /** Fase en la que quedó cada ítem, por descripción. */
      statesAfter: Record<string, string>
      /** Filas de historial y de auditoría por ítem. */
      historyByItem: Record<string, number>
      auditByItem: Record<string, number>
    }
    /** La fase esperada de cada ítem es PARALELA a la lista. */
    expectedPerItem: {
      rows: BatchRowOutcome[]
      statesAfter: Record<string, string>
    }
    /** Una auditoría que revienta deshace SÓLO a ese ítem. */
    atomic: {
      rows: BatchRowOutcome[]
      statesAfter: Record<string, string>
      historyByItem: Record<string, number>
      auditByItem: Record<string, number>
    }
    duplicateId: BatchRowOutcome[]
    wrongExpectedLength: Outcome
    emptyList: number
    destinationMissing: BatchRowOutcome[]
  }
  trash: {
    /** El vehículo vinculado, ya en la papelera. */
    vehicleVisibleToOwner: boolean
    projectVisibleToOwner: boolean
    move: Outcome
    stateAfter: string
    historyRows: number
  }
  catalog: [string, string][]
  /** Por clave del catálogo: ¿la ve cargada un ítem completo / uno vacío? */
  fieldBranches: {
    key: string
    setOnFull: boolean
    setOnBare: boolean
  }[]
  fieldEdge: {
    unknownKey: boolean
    missingItem: boolean
    zeroPriceCounts: boolean
    blankTrackingCounts: boolean
    /** La empresa borrada (ON DELETE SET NULL) deja el dato sin cargar. */
    afterCompanyDeleted: boolean
  }
  /** authenticated no ejecuta ni el evaluador ni el catálogo. */
  helperExecute: { evaluator: Outcome; catalog: Outcome }
  keys: { key: string; module: string; enforcedAt: string }[]
  holders: string[]
}

/**
 * El script entero. Se corre con `psql -v ON_ERROR_STOP=1 -qAt`: la única
 * línea de salida es el JSON. Cualquier error de fixture aborta la sonda.
 */
export function partItemStateProbeSql(): string {
  return `
begin;

create temp table _sonda_b3b (payload jsonb) on commit drop;
create temp table _pares (key text primary key, divergence boolean, vehicles jsonb, parts jsonb) on commit drop;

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
      v_msg   := sqlerrm;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return jsonb_build_object('sqlstate', v_state, 'message', v_msg);
end
$f$;

-- Una fixture que falla aborta la sonda entera.
create function pg_temp.must(p_uid uuid, p_sql text) returns void
language plpgsql as $f$
declare
  v_res jsonb := pg_temp.as_user(p_uid, p_sql, true);
begin
  if v_res->>'sqlstate' is not null then
    raise exception 'Fixture de la sonda B3b falló (%): % — %', p_sql, v_res->>'sqlstate', v_res->>'message';
  end if;
end
$f$;

-- Un jsonb como p_uid (authenticated), CONSERVANDO los efectos. Si falla:
-- {"error": sqlstate, "message": ...}.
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
    v_json := jsonb_build_object('error', sqlstate, 'message', sqlerrm);
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return v_json;
end
$f$;

-- Corre el mismo caso contra la RPC de vehículos y la de repuestos.
create function pg_temp.pair(p_key text, p_divergence boolean, p_uid uuid, p_vsql text, p_psql text) returns void
language plpgsql as $f$
begin
  insert into _pares (key, divergence, vehicles, parts)
  values (p_key, p_divergence, pg_temp.as_user(p_uid, p_vsql, false), pg_temp.as_user(p_uid, p_psql, false));
end
$f$;

-- La fase de un repuesto, por nombre.
create function pg_temp.state_of(p_item uuid) returns text
language sql as $f$
  select s.name from public.part_items i join public.part_states s on s.id = i.current_state_id where i.id = p_item
$f$;

create function pg_temp.hist_n(p_item uuid) returns bigint
language sql as $f$
  select count(*) from public.part_item_state_history where item_id = p_item
$f$;

create function pg_temp.audit_n(p_item uuid, p_mark bigint) returns bigint
language sql as $f$
  select count(*) from public.audit_logs where id > p_mark and target_id = p_item and action = 'part_item_state_changed'
$f$;

-- El resultado de change_part_items_state como una lista de {item, ok, errorCode, reason}.
create function pg_temp.batch_json(p_uid uuid, p_ids uuid[], p_to uuid, p_note text, p_expected uuid[]) returns jsonb
language plpgsql as $f$
declare
  v_res jsonb;
begin
  v_res := pg_temp.json_as(p_uid, format(
    'select coalesce(jsonb_agg(jsonb_build_object(''item'', coalesce(i.description, ''(no existe)''), ''ok'', r.ok, ''errorCode'', r.error_code, ''reason'', r.reason) order by r.ord), ''[]''::jsonb) from public.change_part_items_state(%L::uuid[], %L::uuid, %L, %L::uuid[]) with ordinality as r(item_id, ok, error_code, reason, ord) left join public.part_items i on i.id = r.item_id',
    p_ids, p_to, p_note, p_expected));
  return v_res;
end
$f$;

do $sonda$
declare
  v_nil        constant text := '00000000-0000-0000-0000-00000000ffff';
  v_tag        constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 10);
  v_owner      uuid;
  v_admin      uuid;
  v_advisors   uuid[];
  v_adv_noadv  uuid;
  v_adv_move   uuid;
  v_adv_enc    uuid;
  v_role_owner uuid;
  v_r_rw       uuid;
  v_r_move     uuid;
  v_r_enc      uuid;
  v_mark       bigint;
  v_res        jsonb;
  v_json       jsonb;
  v_n          bigint;
  -- Fases de vehículos (los gemelos)
  v_vs_init    uuid;
  v_vs_ok      uuid;
  v_vs_off     uuid;
  v_vs_free    uuid;
  v_vs_offnt   uuid;
  v_vs_freereq uuid;
  v_vs_field   uuid;
  v_vs_doc     uuid;
  v_vs_both    uuid;
  v_vs_soft    uuid;
  v_vdt        uuid;
  v_veh        uuid;
  v_veh_trash  uuid;
  -- Fases de repuestos
  v_ps_init    uuid;
  v_ps_ok      uuid;
  v_ps_off     uuid;
  v_ps_free    uuid;
  v_ps_offnt   uuid;
  v_ps_freereq uuid;
  v_ps_field   uuid;
  v_ps_doc     uuid;
  v_ps_doc2    uuid;
  v_ps_both    uuid;
  v_ps_soft    uuid;
  v_ps_enc     uuid;
  v_ps_own     uuid;
  v_ps_encreq  uuid;
  v_ps_track   uuid;
  v_ps_next    uuid;
  v_pdt        uuid;
  v_pdt2       uuid;
  -- Datos de los ítems
  v_co         uuid;
  v_co_gone    uuid;
  v_port_a     uuid;
  v_port_b     uuid;
  v_mode       uuid;
  v_proj       uuid;
  v_proj_trash uuid;
  v_item       uuid;
  v_item_full  uuid;
  v_item_fx    uuid;
  v_item_fx2   uuid;
  v_item_fx3   uuid;
  v_item_opt   uuid;
  v_item_opt2  uuid;
  v_item_blank uuid;
  v_item_set   uuid;
  v_item_gone  uuid;
  v_item_trash uuid;
  v_b1         uuid;
  v_b2         uuid;
  v_b3         uuid;
  v_b4         uuid;
  v_e1         uuid;
  v_e2         uuid;
  v_a1         uuid;
  v_a2         uuid;
  v_a3         uuid;
  v_d1         uuid;
  v_batch      uuid;
  v_out        jsonb := '{}'::jsonb;
  v_twins      jsonb;
  v_div        jsonb;
  v_perm       jsonb;
  v_roles      jsonb;
  v_reqs       jsonb;
  v_fx         jsonb;
  v_opt        jsonb;
  v_bt         jsonb;
  v_tr         jsonb;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by email limit 1;
  select id into v_admin from public.profiles
   where role = 'admin' and is_active and not is_blocked order by email limit 1;
  select array_agg(id order by email) into v_advisors from (
    select id, email from public.profiles
     where role = 'advisor' and is_active and not is_blocked order by email limit 3) a;
  if v_owner is null or v_admin is null or coalesce(cardinality(v_advisors), 0) < 3 then
    raise exception 'La sonda B3b necesita un owner, un admin y tres asesores activos en el seed.';
  end if;
  v_adv_noadv := v_advisors[1];
  v_adv_move  := v_advisors[2];
  v_adv_enc   := v_advisors[3];
  select id into v_role_owner from public.roles where key = 'owner';

  -- ── Fixture: tres roles aditivos ─────────────────────────────────────
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_b3b_rw_' || v_tag, 'Sonda B3b leer y escribir', false, 900) returning id into v_r_rw;
  insert into public.role_permissions (role_id, permission_key) values
    (v_r_rw, 'parts.project.read'), (v_r_rw, 'parts.project.write');
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_b3b_move_' || v_tag, 'Sonda B3b mover', false, 901) returning id into v_r_move;
  insert into public.role_permissions (role_id, permission_key) values (v_r_move, 'parts.item.advance');
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_b3b_enc_' || v_tag, 'Sonda B3b encargado', false, 902) returning id into v_r_enc;
  insert into public.role_permissions (role_id, permission_key) values (v_r_enc, 'parts.item.advance');
  insert into public.user_roles (user_id, role_id, is_primary) values
    (v_adv_noadv, v_r_rw, false), (v_adv_move, v_r_move, false), (v_adv_enc, v_r_enc, false);

  -- ── Fixture: los dos catálogos, con los MISMOS nombres de fase ───────
  insert into public.document_types (name, created_by) values ('Sonda B3b Factura', v_owner) returning id into v_vdt;
  insert into public.part_document_types (name, created_by) values ('Sonda B3b Factura', v_owner) returning id into v_pdt;
  insert into public.part_document_types (name, created_by) values ('Sonda B3b Fotos', v_owner) returning id into v_pdt2;

  -- Vehículos
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_initial)
  values ('Sonda B3b inicial', '{owner,admin}', v_owner, 9970, true) returning id into v_vs_init;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda B3b destino', '{owner,admin}', v_owner, 9971) returning id into v_vs_ok;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_active)
  values ('Sonda B3b inactiva', '{owner,admin}', v_owner, 9972, false) returning id into v_vs_off;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda B3b sin transición', '{owner,admin}', v_owner, 9973) returning id into v_vs_free;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_active)
  values ('Sonda B3b inactiva sin transición', '{owner,admin}', v_owner, 9974, false) returning id into v_vs_offnt;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda B3b sin transición y pide dato', '{owner,admin}', v_owner, 9975) returning id into v_vs_freereq;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda B3b pide dato', '{owner,admin}', v_owner, 9976) returning id into v_vs_field;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda B3b pide documento', '{owner,admin}', v_owner, 9977) returning id into v_vs_doc;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda B3b pide ambos', '{owner,admin}', v_owner, 9978) returning id into v_vs_both;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda B3b sólo avisa', '{owner,admin}', v_owner, 9979) returning id into v_vs_soft;
  insert into public.vehicle_state_transitions (from_state_id, to_state_id, allowed_roles, created_by)
  select v_vs_init, t, null, v_owner
    from unnest(array[v_vs_ok, v_vs_off, v_vs_field, v_vs_doc, v_vs_both, v_vs_soft]) as t;
  insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking, created_by) values
    (v_vs_field, 'field', 'transport.carrier', true, v_owner),
    (v_vs_freereq, 'field', 'transport.carrier', true, v_owner),
    (v_vs_both, 'field', 'transport.carrier', true, v_owner),
    (v_vs_soft, 'field', 'transport.carrier', false, v_owner);
  insert into public.vehicle_state_requirements (state_id, kind, document_type_id, is_blocking, created_by) values
    (v_vs_doc, 'document', v_vdt, true, v_owner),
    (v_vs_both, 'document', v_vdt, true, v_owner),
    (v_vs_soft, 'document', v_vdt, false, v_owner);
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAB3B' || v_tag, 'Sonda B3b vehículo', 'X', 'Y', v_owner, v_owner, v_vs_init)
  returning id into v_veh;

  -- Repuestos
  insert into public.part_states (name, created_by, sort_order, is_initial)
  values ('Sonda B3b inicial', v_owner, 9970, true) returning id into v_ps_init;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda B3b destino', v_owner, 9971) returning id into v_ps_ok;
  insert into public.part_states (name, created_by, sort_order, is_active)
  values ('Sonda B3b inactiva', v_owner, 9972, false) returning id into v_ps_off;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda B3b sin transición', v_owner, 9973) returning id into v_ps_free;
  insert into public.part_states (name, created_by, sort_order, is_active)
  values ('Sonda B3b inactiva sin transición', v_owner, 9974, false) returning id into v_ps_offnt;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda B3b sin transición y pide dato', v_owner, 9975) returning id into v_ps_freereq;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda B3b pide dato', v_owner, 9976) returning id into v_ps_field;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda B3b pide documento', v_owner, 9977) returning id into v_ps_doc;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda B3b pide ambos', v_owner, 9978) returning id into v_ps_both;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda B3b sólo avisa', v_owner, 9979) returning id into v_ps_soft;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda B3b pide dos documentos', v_owner, 9980) returning id into v_ps_doc2;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda B3b restringida', v_owner, 9981) returning id into v_ps_enc;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda B3b sólo dueño', v_owner, 9982) returning id into v_ps_own;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda B3b restringida y pide dato', v_owner, 9983) returning id into v_ps_encreq;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda B3b pide tracking', v_owner, 9984) returning id into v_ps_track;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda B3b siguiente', v_owner, 9985) returning id into v_ps_next;
  insert into public.part_state_transitions (from_state_id, to_state_id, created_by)
  select v_ps_init, t, v_owner
    from unnest(array[v_ps_ok, v_ps_off, v_ps_field, v_ps_doc, v_ps_both, v_ps_soft, v_ps_doc2,
                      v_ps_enc, v_ps_own, v_ps_encreq, v_ps_track, v_ps_next]) as t;
  insert into public.part_state_requirements (state_id, kind, field_key, is_blocking, created_by) values
    (v_ps_field, 'field', 'item.carrier', true, v_owner),
    (v_ps_freereq, 'field', 'item.carrier', true, v_owner),
    (v_ps_both, 'field', 'item.carrier', true, v_owner),
    (v_ps_soft, 'field', 'item.carrier', false, v_owner),
    (v_ps_encreq, 'field', 'item.carrier', true, v_owner),
    (v_ps_track, 'field', 'item.tracking_number', true, v_owner);
  insert into public.part_state_requirements (state_id, kind, document_type_id, min_files, is_blocking, created_by) values
    (v_ps_doc, 'document', v_pdt, 1, true, v_owner),
    (v_ps_both, 'document', v_pdt, 1, true, v_owner),
    (v_ps_soft, 'document', v_pdt, 1, false, v_owner),
    (v_ps_doc2, 'document', v_pdt, 1, true, v_owner),
    (v_ps_doc2, 'document', v_pdt2, 2, true, v_owner);
  insert into public.part_state_allowed_roles (state_id, role_id, created_by) values
    (v_ps_enc, v_r_enc, v_owner), (v_ps_encreq, v_r_enc, v_owner), (v_ps_own, v_role_owner, v_owner);

  -- Datos de los repuestos
  insert into public.contact_companies (name, relation, city, address, phone, email, notes, visibility, owner_id)
  values ('Sonda B3b Empresa', 'company', 'Santa Cruz', 'Calle Sonda', '555-0000', 'a@sonda-b3b.invalid', 'nota', 'shared', v_owner)
  returning id into v_co;
  insert into public.contact_companies (name, relation, city, address, phone, email, notes, visibility, owner_id)
  values ('Sonda B3b Empresa que se borra', 'company', 'Santa Cruz', 'Calle Sonda', '555-0000', 'b@sonda-b3b.invalid', 'nota', 'shared', v_owner)
  returning id into v_co_gone;
  insert into public.ports (name, latitude, longitude, created_by) values ('Sonda B3b Puerto A', 0, 0, v_owner) returning id into v_port_a;
  insert into public.ports (name, latitude, longitude, created_by) values ('Sonda B3b Puerto B', 0, 0, v_owner) returning id into v_port_b;
  insert into public.part_transport_modes (name, created_by) values ('Sonda B3b Vía', v_owner) returning id into v_mode;

  insert into public.part_projects (vehicle_label, client_name, created_by)
  values ('Sonda B3b proyecto', 'Cliente B3b', v_owner) returning id into v_proj;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  select v_proj, d, v_ps_init, v_owner
    from unnest(array['Sonda B3b ítem']) as d;
  select id into v_item from public.part_items where description = 'Sonda B3b ítem';

  -- Uno con TODO cargado (el precio en 0: cero cuenta como cargado).
  insert into public.part_items (project_id, description, current_state_id, price, supplier_company_id,
    courier_company_id, carrier_company_id, workshop_company_id, us_warehouse_company_id,
    tracking_number, container_number, transport_mode_id, origin_port_id, destination_port_id,
    departed_at, eta, workshop_arrived_at, created_by)
  values (v_proj, 'Sonda B3b ítem completo', v_ps_init, 0, v_co, v_co, v_co, v_co, v_co,
    'TRK-1', 'CONT-1', v_mode, v_port_a, v_port_b, current_date, current_date, current_date, v_owner)
  returning id into v_item_full;
  -- Uno con la naviera y el tracking en blanco.
  insert into public.part_items (project_id, description, current_state_id, tracking_number, container_number, created_by)
  values (v_proj, 'Sonda B3b ítem con textos en blanco', v_ps_init, '   ', '', v_owner)
  returning id into v_item_blank;
  -- Uno con la naviera (para «el dato está cargado, entra»).
  insert into public.part_items (project_id, description, current_state_id, carrier_company_id, created_by)
  values (v_proj, 'Sonda B3b ítem con naviera', v_ps_init, v_co, v_owner)
  returning id into v_item_set;
  -- Uno con una empresa que se va a borrar (ON DELETE SET NULL).
  insert into public.part_items (project_id, description, current_state_id, carrier_company_id, created_by)
  values (v_proj, 'Sonda B3b ítem con empresa que se borra', v_ps_init, v_co_gone, v_owner)
  returning id into v_item_gone;
  -- Uno por cada escenario que cambia de verdad.
  insert into public.part_items (project_id, description, current_state_id, created_by)
  select v_proj, d, v_ps_init, v_owner
    from unnest(array['Sonda B3b efecto', 'Sonda B3b efecto nota en blanco', 'Sonda B3b efecto que falla',
                      'Sonda B3b optimista viejo', 'Sonda B3b optimista vigente']) as d;
  select id into v_item_fx from public.part_items where description = 'Sonda B3b efecto';
  select id into v_item_fx2 from public.part_items where description = 'Sonda B3b efecto nota en blanco';
  select id into v_item_fx3 from public.part_items where description = 'Sonda B3b efecto que falla';
  select id into v_item_opt from public.part_items where description = 'Sonda B3b optimista viejo';
  select id into v_item_opt2 from public.part_items where description = 'Sonda B3b optimista vigente';

  -- ═══════════════════════════════════════════════════════════════════
  -- LAS GEMELAS: los mismos casos contra change_vehicle_state y
  -- change_part_item_state. Actor: el owner (los dos flujos lo dejan pasar
  -- por rol: el de vehículos lo exime, el de repuestos no tiene filas).
  -- ═══════════════════════════════════════════════════════════════════
  perform pg_temp.pair('destNotFound', false, v_owner,
    format('select public.change_vehicle_state(%L::uuid, %L::uuid, null)', v_veh, v_nil),
    format('select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item, v_nil));
  perform pg_temp.pair('destInactive', false, v_owner,
    format('select public.change_vehicle_state(%L::uuid, %L::uuid, null)', v_veh, v_vs_off),
    format('select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item, v_ps_off));
  perform pg_temp.pair('noTransition', false, v_owner,
    format('select public.change_vehicle_state(%L::uuid, %L::uuid, null)', v_veh, v_vs_free),
    format('select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item, v_ps_free));
  perform pg_temp.pair('inactiveBeforeTransition', false, v_owner,
    format('select public.change_vehicle_state(%L::uuid, %L::uuid, null)', v_veh, v_vs_offnt),
    format('select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item, v_ps_offnt));
  perform pg_temp.pair('transitionBeforeRequirements', false, v_owner,
    format('select public.change_vehicle_state(%L::uuid, %L::uuid, null)', v_veh, v_vs_freereq),
    format('select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item, v_ps_freereq));
  perform pg_temp.pair('requirementField', false, v_owner,
    format('select public.change_vehicle_state(%L::uuid, %L::uuid, null)', v_veh, v_vs_field),
    format('select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item, v_ps_field));
  perform pg_temp.pair('requirementsOnlyWarn', false, v_owner,
    format('select public.change_vehicle_state(%L::uuid, %L::uuid, null)', v_veh, v_vs_soft),
    format('select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item, v_ps_soft));
  perform pg_temp.pair('plainMove', false, v_owner,
    format('select public.change_vehicle_state(%L::uuid, %L::uuid, null)', v_veh, v_vs_ok),
    format('select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item, v_ps_ok));
  -- B6: el requisito de documento dejó de ser una divergencia; sin documentos en
  -- ninguno de los dos lados dicen lo mismo, byte a byte.
  perform pg_temp.pair('requirementDocument', false, v_owner,
    format('select public.change_vehicle_state(%L::uuid, %L::uuid, null)', v_veh, v_vs_doc),
    format('select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item, v_ps_doc));
  perform pg_temp.pair('requirementDocumentAndField', false, v_owner,
    format('select public.change_vehicle_state(%L::uuid, %L::uuid, null)', v_veh, v_vs_both),
    format('select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item, v_ps_both));
  -- Lo que difiere A PROPÓSITO.
  perform pg_temp.pair('entityNotFound', true, v_owner,
    format('select public.change_vehicle_state(%L::uuid, %L::uuid, null)', v_nil, v_vs_ok),
    format('select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_nil, v_ps_ok));

  select coalesce(jsonb_object_agg(key, jsonb_build_object('vehicles', vehicles, 'parts', parts)) filter (where not divergence), '{}'::jsonb),
         coalesce(jsonb_object_agg(key, jsonb_build_object('vehicles', vehicles, 'parts', parts)) filter (where divergence), '{}'::jsonb)
    into v_twins, v_div
    from _pares;
  v_out := v_out || jsonb_build_object('twins', v_twins, 'divergences', v_div);

  -- ═══════════════════════════════════════════════════════════════════
  -- PERMISO: parts.item.advance
  -- ═══════════════════════════════════════════════════════════════════
  v_perm := jsonb_build_object(
    'noAdvance', jsonb_build_object(
      'single', pg_temp.as_user(v_adv_noadv, format(
        'select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item, v_ps_ok), true),
      'batch', pg_temp.as_user(v_adv_noadv, format(
        'select count(*) from public.change_part_items_state(array[%L::uuid], %L::uuid)', v_item, v_ps_ok), true),
      'stateAfter', pg_temp.state_of(v_item)),
    'advanceOnly', jsonb_build_object(
      'single', pg_temp.as_user(v_adv_move, format(
        'select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item, v_ps_ok), false)),
    'ownerAndAdmin', jsonb_build_object(
      'owner', pg_temp.as_user(v_owner, format(
        'select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item, v_ps_ok), false),
      'admin', pg_temp.as_user(v_admin, format(
        'select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item, v_ps_ok), false)));
  v_out := v_out || jsonb_build_object('permission', v_perm);

  -- ═══════════════════════════════════════════════════════════════════
  -- ROLES DE LA FASE destino (§4.3): sin exención por dueño ni admin
  -- ═══════════════════════════════════════════════════════════════════
  v_roles := jsonb_build_object(
    'restricted', jsonb_build_object(
      'owner', pg_temp.as_user(v_owner, format(
        'select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item, v_ps_enc), false),
      'admin', pg_temp.as_user(v_admin, format(
        'select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item, v_ps_enc), false),
      'keyWithoutRole', pg_temp.as_user(v_adv_move, format(
        'select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item, v_ps_enc), false),
      'keyWithRole', pg_temp.as_user(v_adv_enc, format(
        'select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item, v_ps_enc), false)),
    'systemOwnerRole', jsonb_build_object(
      'owner', pg_temp.as_user(v_owner, format(
        'select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item, v_ps_own), false),
      'admin', pg_temp.as_user(v_admin, format(
        'select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item, v_ps_own), false)),
    'unrestricted', jsonb_build_object(
      'advisorWithKey', pg_temp.as_user(v_adv_move, format(
        'select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item, v_ps_ok), false)),
    'roleBeforeRequirements', jsonb_build_object(
      'keyWithoutRole', pg_temp.as_user(v_adv_move, format(
        'select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item, v_ps_encreq), false),
      'keyWithRole', pg_temp.as_user(v_adv_enc, format(
        'select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item, v_ps_encreq), false)));
  v_out := v_out || jsonb_build_object('roles', v_roles);

  -- ═══════════════════════════════════════════════════════════════════
  -- REQUISITOS: documento y dato bloquean
  -- ═══════════════════════════════════════════════════════════════════
  v_reqs := jsonb_build_object(
    'document', jsonb_build_object(
      'blocking', pg_temp.as_user(v_owner, format(
        'select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item, v_ps_doc), false),
      'twoFilesAndOrder', pg_temp.as_user(v_owner, format(
        'select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item, v_ps_doc2), false),
      'nonBlocking', pg_temp.as_user(v_owner, format(
        'select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item, v_ps_soft), false)),
    'field', jsonb_build_object(
      'missing', pg_temp.as_user(v_owner, format(
        'select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item, v_ps_field), false),
      'set', pg_temp.as_user(v_owner, format(
        'select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item_set, v_ps_field), false),
      'softOnly', pg_temp.as_user(v_owner, format(
        'select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item, v_ps_soft), false)),
    'both', pg_temp.as_user(v_owner, format(
      'select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item, v_ps_both), false),
    'blankText', pg_temp.as_user(v_owner, format(
      'select public.change_part_item_state(%L::uuid, %L::uuid, null)', v_item_blank, v_ps_track), false));
  v_out := v_out || jsonb_build_object('requirements', v_reqs);

  -- ═══════════════════════════════════════════════════════════════════
  -- EFECTOS: historial con la nota y auditoría, en la misma transacción
  -- ═══════════════════════════════════════════════════════════════════
  select coalesce(max(id), 0) into v_mark from public.audit_logs;
  v_res := pg_temp.as_user(v_adv_move, format(
    'select public.change_part_item_state(%L::uuid, %L::uuid, %L)', v_item_fx, v_ps_ok, '  nota de la sonda  '), true);
  v_fx := jsonb_build_object('success', jsonb_build_object(
    'outcome', v_res,
    'stateAfter', pg_temp.state_of(v_item_fx),
    'history', (select coalesce(jsonb_agg(jsonb_build_array(f.name, t.name, h.note, h.changed_by = v_adv_move) order by h.changed_at), '[]'::jsonb)
                  from public.part_item_state_history h
                  left join public.part_states f on f.id = h.from_state_id
                  join public.part_states t on t.id = h.to_state_id
                 where h.item_id = v_item_fx),
    'audit', (select coalesce(jsonb_agg(jsonb_build_array(a.action::text, a.target_table, a.old_data ->> 'state_name',
                                                           a.new_data ->> 'state_name', a.new_data ->> 'note',
                                                           a.actor_id = v_adv_move,
                                                           (a.new_data ->> 'project_id')::uuid = v_proj) order by a.id), '[]'::jsonb)
                from public.audit_logs a
               where a.id > v_mark and a.target_id = v_item_fx)));
  perform pg_temp.must(v_owner, format(
    'select public.change_part_item_state(%L::uuid, %L::uuid, %L)', v_item_fx2, v_ps_ok, '   '));
  v_fx := v_fx || jsonb_build_object('blankNote', jsonb_build_object(
    'history', (select coalesce(jsonb_agg(jsonb_build_array(f.name, t.name, h.note, h.changed_by = v_owner) order by h.changed_at), '[]'::jsonb)
                  from public.part_item_state_history h
                  left join public.part_states f on f.id = h.from_state_id
                  join public.part_states t on t.id = h.to_state_id
                 where h.item_id = v_item_fx2)));
  select coalesce(max(id), 0) into v_mark from public.audit_logs;
  v_res := pg_temp.as_user(v_owner, format(
    'select public.change_part_item_state(%L::uuid, %L::uuid, %L)', v_item_fx3, v_ps_field, 'no tiene que quedar'), true);
  v_fx := v_fx || jsonb_build_object('failure', jsonb_build_object(
    'outcome', v_res,
    'stateAfter', pg_temp.state_of(v_item_fx3),
    'historyRows', pg_temp.hist_n(v_item_fx3),
    'auditRows', pg_temp.audit_n(v_item_fx3, v_mark)));
  v_out := v_out || jsonb_build_object('effects', v_fx);

  -- ═══════════════════════════════════════════════════════════════════
  -- OPTIMISTA: p_expected_state_id
  -- ═══════════════════════════════════════════════════════════════════
  select coalesce(max(id), 0) into v_mark from public.audit_logs;
  v_opt := jsonb_build_object(
    'stale', pg_temp.as_user(v_owner, format(
      'select public.change_part_item_state(%L::uuid, %L::uuid, null, %L::uuid)', v_item_opt, v_ps_ok, v_ps_next), true));
  v_opt := v_opt || jsonb_build_object('staleLeavesNothing', jsonb_build_object(
    'stateAfter', pg_temp.state_of(v_item_opt),
    'historyRows', pg_temp.hist_n(v_item_opt),
    'auditRows', pg_temp.audit_n(v_item_opt, v_mark)));
  v_opt := v_opt || jsonb_build_object(
    'matching', pg_temp.as_user(v_owner, format(
      'select public.change_part_item_state(%L::uuid, %L::uuid, null, %L::uuid)', v_item_opt2, v_ps_ok, v_ps_init), true),
    'staleBeforeDestination', pg_temp.as_user(v_owner, format(
      'select public.change_part_item_state(%L::uuid, %L::uuid, null, %L::uuid)', v_item, v_nil, v_ps_next), false),
    'itemNotFound', pg_temp.as_user(v_owner, format(
      'select public.change_part_item_state(%L::uuid, %L::uuid, null, %L::uuid)', v_nil, v_ps_ok, v_ps_init), false));
  v_out := v_out || jsonb_build_object('optimistic', v_opt);

  -- ═══════════════════════════════════════════════════════════════════
  -- EL LOTE
  -- ═══════════════════════════════════════════════════════════════════
  -- Cuatro ítems hacia «pide dato» (item.carrier): dos con naviera se mueven,
  -- uno sin naviera falta un dato, y uno parado en una fase sin transición hacia
  -- ahí no tiene camino. Más un id que no existe.
  insert into public.part_items (project_id, description, current_state_id, carrier_company_id, created_by)
  values (v_proj, 'Sonda B3b lote 1 con naviera', v_ps_init, v_co, v_owner) returning id into v_b1;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_proj, 'Sonda B3b lote 2 sin naviera', v_ps_init, v_owner) returning id into v_b2;
  insert into public.part_items (project_id, description, current_state_id, carrier_company_id, created_by)
  values (v_proj, 'Sonda B3b lote 3 con naviera', v_ps_init, v_co, v_owner) returning id into v_b3;
  insert into public.part_items (project_id, description, current_state_id, carrier_company_id, created_by)
  values (v_proj, 'Sonda B3b lote 4 sin camino', v_ps_free, v_co, v_owner) returning id into v_b4;
  select coalesce(max(id), 0) into v_mark from public.audit_logs;
  v_bt := jsonb_build_object('mixed', jsonb_build_object(
    'rows', pg_temp.batch_json(v_owner, array[v_b1, v_b2, v_b4, v_nil::uuid, v_b3], v_ps_field, 'lote de la sonda', null)));
  v_bt := jsonb_set(v_bt, '{mixed}', (v_bt -> 'mixed') || jsonb_build_object(
    'statesAfter', (select jsonb_object_agg(i.description, pg_temp.state_of(i.id))
                      from public.part_items i where i.id in (v_b1, v_b2, v_b3, v_b4)),
    'historyByItem', (select jsonb_object_agg(i.description, pg_temp.hist_n(i.id))
                        from public.part_items i where i.id in (v_b1, v_b2, v_b3, v_b4)),
    'auditByItem', (select jsonb_object_agg(i.description, pg_temp.audit_n(i.id, v_mark))
                      from public.part_items i where i.id in (v_b1, v_b2, v_b3, v_b4))));

  -- La fase esperada es PARALELA: el segundo ítem trae una vieja.
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_proj, 'Sonda B3b esperado 1 vigente', v_ps_init, v_owner) returning id into v_e1;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_proj, 'Sonda B3b esperado 2 viejo', v_ps_init, v_owner) returning id into v_e2;
  v_bt := v_bt || jsonb_build_object('expectedPerItem', jsonb_build_object(
    'rows', pg_temp.batch_json(v_owner, array[v_e1, v_e2], v_ps_ok, null, array[v_ps_init, v_ps_next]),
    'statesAfter', (select jsonb_object_agg(i.description, pg_temp.state_of(i.id))
                      from public.part_items i where i.id in (v_e1, v_e2))));

  -- Atomicidad por ítem: la auditoría del segundo revienta DESPUÉS de su UPDATE
  -- y de su historial; sólo ese ítem se deshace.
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_proj, 'Sonda B3b atómico 1', v_ps_init, v_owner) returning id into v_a1;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_proj, 'Sonda B3b atómico 2 (auditoría rota)', v_ps_init, v_owner) returning id into v_a2;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_proj, 'Sonda B3b atómico 3', v_ps_init, v_owner) returning id into v_a3;
  execute 'create function public._sonda_b3b_boom() returns trigger language plpgsql as $t$
    begin
      if new.action = ''part_item_state_changed'' and new.target_id = current_setting(''sonda_b3b.boom'')::uuid then
        raise exception ''sonda B3b: la auditoría de este ítem falla'';
      end if;
      return new;
    end
    $t$';
  execute 'create trigger sonda_b3b_boom before insert on public.audit_logs for each row execute function public._sonda_b3b_boom()';
  perform set_config('sonda_b3b.boom', v_a2::text, true);
  select coalesce(max(id), 0) into v_mark from public.audit_logs;
  v_bt := v_bt || jsonb_build_object('atomic', jsonb_build_object(
    'rows', pg_temp.batch_json(v_owner, array[v_a1, v_a2, v_a3], v_ps_ok, null, null),
    'statesAfter', (select jsonb_object_agg(i.description, pg_temp.state_of(i.id))
                      from public.part_items i where i.id in (v_a1, v_a2, v_a3)),
    'historyByItem', (select jsonb_object_agg(i.description, pg_temp.hist_n(i.id))
                        from public.part_items i where i.id in (v_a1, v_a2, v_a3)),
    'auditByItem', (select jsonb_object_agg(i.description, pg_temp.audit_n(i.id, v_mark))
                      from public.part_items i where i.id in (v_a1, v_a2, v_a3))));
  execute 'drop trigger sonda_b3b_boom on public.audit_logs';
  execute 'drop function public._sonda_b3b_boom()';

  -- El mismo id dos veces: la segunda ve la fase nueva.
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_proj, 'Sonda B3b repetido', v_ps_init, v_owner) returning id into v_d1;
  v_bt := v_bt || jsonb_build_object(
    'duplicateId', pg_temp.batch_json(v_owner, array[v_d1, v_d1], v_ps_ok, null, null),
    'wrongExpectedLength', pg_temp.as_user(v_owner, format(
      'select count(*) from public.change_part_items_state(array[%L::uuid, %L::uuid], %L::uuid, null, array[%L::uuid])',
      v_item, v_item_full, v_ps_ok, v_ps_init), false),
    'emptyList', (pg_temp.json_as(v_owner,
      format('select jsonb_build_object(''n'', count(*)) from public.change_part_items_state(array[]::uuid[], %L::uuid)', v_ps_ok)) ->> 'n')::int,
    'destinationMissing', pg_temp.batch_json(v_owner, array[v_item, v_item_full], v_nil::uuid, null, null));
  v_out := v_out || jsonb_build_object('batch', v_bt);

  -- ═══════════════════════════════════════════════════════════════════
  -- PAPELERA: el vehículo vinculado se va, el proyecto y sus ítems se quedan
  -- ═══════════════════════════════════════════════════════════════════
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAB3BT' || v_tag, 'Sonda B3b vehículo a la papelera', 'X', 'Y', v_owner, v_owner, v_vs_init)
  returning id into v_veh_trash;
  insert into public.part_projects (vehicle_id, vehicle_label, vin, client_name, created_by)
  values (v_veh_trash, 'Sonda B3b proyecto vinculado', 'SONDAB3BVIN000001', 'Cliente B3b', v_owner)
  returning id into v_proj_trash;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_proj_trash, 'Sonda B3b ítem del vehículo en la papelera', v_ps_init, v_owner)
  returning id into v_item_trash;
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.trash_vehicles(
    jsonb_build_array(jsonb_build_object('origin', 'usa', 'id', v_veh_trash)),
    'single', 'sonda de test/sql-parity/part-item-state-probe.ts', true, null);
  reset role;
  perform set_config('request.jwt.claims', '', true);
  v_batch := (v_res ->> 'batch_id')::uuid;
  v_tr := jsonb_build_object(
    'vehicleVisibleToOwner', (pg_temp.json_as(v_owner, format(
      'select jsonb_build_object(''n'', count(*)) from public.vehicles where id = %L', v_veh_trash)) ->> 'n')::int = 1,
    'projectVisibleToOwner', (pg_temp.json_as(v_owner, format(
      'select jsonb_build_object(''n'', count(*)) from public.part_projects where id = %L', v_proj_trash)) ->> 'n')::int = 1,
    'move', pg_temp.as_user(v_owner, format(
      'select public.change_part_item_state(%L::uuid, %L::uuid, %L)', v_item_trash, v_ps_ok, 'con el vehículo en la papelera'), true),
    'stateAfter', pg_temp.state_of(v_item_trash),
    'historyRows', pg_temp.hist_n(v_item_trash));
  v_out := v_out || jsonb_build_object('trash', v_tr);

  -- ═══════════════════════════════════════════════════════════════════
  -- EL CATÁLOGO Y EL EVALUADOR
  -- ═══════════════════════════════════════════════════════════════════
  v_out := v_out || jsonb_build_object(
    'catalog', (select coalesce(jsonb_agg(jsonb_build_array(f.field_key, f.label)), '[]'::jsonb)
                  from public._part_state_requirement_fields() f),
    'fieldBranches', (select coalesce(jsonb_agg(jsonb_build_object(
                        'key', f.field_key,
                        'setOnFull', public._part_item_field_is_set(v_item_full, f.field_key),
                        'setOnBare', public._part_item_field_is_set(v_item, f.field_key))), '[]'::jsonb)
                        from public._part_state_requirement_fields() f
                       -- Las project.* no dependen de la fila del ítem sino de la llegada del
                       -- vehículo: las mide la sonda de B5 (part-vehicle-arrival-probe.ts).
                       where f.field_key like 'item.%'),
    'fieldEdge', jsonb_build_object(
      'unknownKey', public._part_item_field_is_set(v_item_full, 'item.no_existe'),
      'missingItem', public._part_item_field_is_set(v_nil::uuid, 'item.price'),
      'zeroPriceCounts', public._part_item_field_is_set(v_item_full, 'item.price'),
      'blankTrackingCounts', public._part_item_field_is_set(v_item_blank, 'item.tracking_number')
                             or public._part_item_field_is_set(v_item_blank, 'item.container_number')));
  delete from public.contact_companies where id = v_co_gone;
  v_out := jsonb_set(v_out, '{fieldEdge}', (v_out -> 'fieldEdge') || jsonb_build_object(
    'afterCompanyDeleted', public._part_item_field_is_set(v_item_gone, 'item.carrier')));
  v_out := v_out || jsonb_build_object('helperExecute', jsonb_build_object(
    'evaluator', pg_temp.as_user(v_adv_move, format(
      'select public._part_item_field_is_set(%L::uuid, %L)', v_item_full, 'item.price'), false),
    'catalog', pg_temp.as_user(v_adv_move, 'select count(*) from public._part_state_requirement_fields()', false)));

  -- ── Las claves ───────────────────────────────────────────────────────
  v_out := v_out || jsonb_build_object(
    'keys', (select coalesce(jsonb_agg(jsonb_build_object('key', p.key, 'module', p.module, 'enforcedAt', p.enforced_at) order by p.key), '[]'::jsonb)
               from public.permissions p where p.key = 'parts.item.advance'),
    'holders', (select coalesce(jsonb_agg(r.key order by r.key), '[]'::jsonb)
                  from public.role_permissions rp join public.roles r on r.id = rp.role_id
                 where rp.permission_key = 'parts.item.advance' and r.is_system));

  insert into _sonda_b3b (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_b3b;

rollback;
`
}

export function parsePartItemStateProbe(
  raw: string,
): PartItemStateProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda del cambio de fase de repuestos (B3b) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as PartItemStateProbeSnapshot
}
