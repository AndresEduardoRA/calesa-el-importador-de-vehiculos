/**
 * Sonda de COMPORTAMIENTO de las esperas entre flujos (E1 de
 * `docs/DECISIONES.md` › «Flujos por origen»; migración 20261003190000). Hermana de
 * `vehicle-transition-any-probe.ts` (R2). Corre dentro de un `BEGIN … ROLLBACK`
 * desde `pnpm gen:sql-snapshot`; al snapshot llegan SQLSTATE, mensajes, booleanos
 * y conteos de fixtures de nombre fijo, nunca uuids ni fechas.
 *
 * QUÉ FABRICA (como `postgres`): dos fases de USA (origen → destino, con una
 * transición y un vehículo parado en el origen) y dos de Repuestos (inicial →
 * destino, con una transición y un repuesto parado en la inicial); más lo que cada
 * caso necesita (fases sueltas para borrar, una fase con dos esperas…).
 *
 * QUÉ MIDE
 *
 *   readers.*            «una espera insertada a mano no cambia ningún número»: la
 *                        salida entera de cada lector SQL de requisitos —la cadena,
 *                        la cobertura documental, la bandeja, las tareas de
 *                        documento—, corrida como dueño ANTES y DESPUÉS de insertar
 *                        a mano una espera bloqueante en la fase destino, es
 *                        idéntica. También cuántos vehículos dice «trabados» la
 *                        cadena (cero antes y después).
 *   moves.*              una espera BLOQUEANTE no frena a nadie en E1: el vehículo
 *                        entra a la fase que la lleva y el repuesto también (la
 *                        espera la evalúa E2). Y se pasa el requisito de siempre
 *                        (un documento bloqueante sigue frenando con su mensaje,
 *                        aunque haya una espera al lado).
 *   shape.*              lo que el trigger y los CHECK rechazan al insertar directo
 *                        (cantidad, formato, `wait` sin fase, `document` con fase,
 *                        duplicado) y que una espera de cada tabla nace bien.
 *   add.*                add_vehicle_state_wait y add_part_state_wait: lo que
 *                        hacen, lo que rechazan, lo que auditan, y que sin la clave
 *                        no se puede.
 *   audit.*              el nombre legible de una espera al cambiar su bloqueo y
 *                        al quitarla, en los dos flujos.
 *   delete.*             borrar una fase que otro flujo espera (23514 con el
 *                        mensaje legible, uno o varios; el chequeo de siempre gana
 *                        cuando hay vehículos; la FK RESTRICT frena el DELETE
 *                        directo; quitada la espera, se borra).
 *   shapeRpc             set_state_requirement_shape sobre una espera: 22023 (el
 *                        texto dice «dato», decidido en E1).
 */

export interface ProbeOutcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
}

export interface FlowWaitsProbeSnapshot {
  readers: {
    /** Salida entera de cada lector, antes y después de la espera: ¿idéntica? */
    chainSummary: {
      same: boolean
      blockedBefore: number
      blockedAfter: number
      /** Control positivo: con un documento bloqueante en el destino, la cadena sí lo cuenta. */
      blockedWithDocument: number
    }
    documentCoverage: { same: boolean }
    inboxFacts: { same: boolean }
    documentTaskFacts: { same: boolean }
    /** Los lectores no estaban vacíos: la comparación tiene qué comparar. */
    nonEmpty: {
      chainSummary: boolean
      inboxFacts: boolean
      documentCoverage: boolean
    }
  }
  moves: {
    /** Un vehículo entra a una fase que lleva una espera bloqueante. */
    vehicleIntoBlockingWait: ProbeOutcome
    vehicleStateAfter: string
    /** Un repuesto entra a una fase que lleva una espera bloqueante. */
    partIntoBlockingWait: ProbeOutcome
    partStateAfter: string
    /** Una espera + un documento bloqueante: frena el documento, con su mensaje de siempre. */
    vehicleWaitAndDocument: ProbeOutcome
    partWaitAndDocument: ProbeOutcome
  }
  shape: {
    vehicleWaitBorn: { kind: string; minFiles: number; isBlocking: boolean }
    partWaitBorn: { kind: string; minFiles: number; isBlocking: boolean }
    vehicleMinFiles: ProbeOutcome
    vehicleMaxFiles: ProbeOutcome
    vehicleMimeTypes: ProbeOutcome
    partMinFiles: ProbeOutcome
    partMaxFiles: ProbeOutcome
    partMimeTypes: ProbeOutcome
    vehicleWaitWithoutPhase: ProbeOutcome
    partWaitWithoutPhase: ProbeOutcome
    vehicleDocumentWithPhase: ProbeOutcome
    partDocumentWithPhase: ProbeOutcome
    vehicleDuplicate: ProbeOutcome
    partDuplicate: ProbeOutcome
    /** Una fila `wait` y la misma fase como `field`/`document` conviven. */
    vehicleCoexists: ProbeOutcome
  }
  add: {
    vehicleOk: {
      outcome: ProbeOutcome
      row: { kind: string; isBlocking: boolean; notes: string | null } | null
      audit: { action: string; targetTable: string; newData: unknown } | null
    }
    partOk: {
      outcome: ProbeOutcome
      row: { kind: string; isBlocking: boolean; notes: string | null } | null
      audit: { action: string; targetTable: string; newData: unknown } | null
    }
    vehicleBlocking: { outcome: ProbeOutcome; isBlocking: boolean | null }
    partBlocking: { outcome: ProbeOutcome; isBlocking: boolean | null }
    vehicleDuplicate: ProbeOutcome
    partDuplicate: ProbeOutcome
    vehicleNoPermission: ProbeOutcome
    partNoPermission: ProbeOutcome
    vehicleMissingOwnState: ProbeOutcome
    partMissingOwnState: ProbeOutcome
    vehicleMissingWaitState: ProbeOutcome
    partMissingWaitState: ProbeOutcome
    /** Sin cambiar de sesión ni de actor: un bloqueado tampoco. */
    vehicleBlockedUser: ProbeOutcome
  }
  audit: {
    vehicleSetBlocking: unknown
    partSetBlocking: unknown
    vehicleRemove: unknown
    partRemove: unknown
    /** Sin cambio real de bloqueo: ni escribe ni audita. */
    vehicleSetBlockingNoChange: { outcome: ProbeOutcome; auditRows: number }
  }
  delete: {
    vehicleOneWaiter: ProbeOutcome
    vehicleSeveralWaiters: ProbeOutcome
    partOneWaiter: ProbeOutcome
    partSeveralWaiters: ProbeOutcome
    /** La fase tiene un vehículo Y una espera: el chequeo de siempre va primero. */
    vehicleWithVehicleAndWaiter: ProbeOutcome
    partWithItemAndWaiter: ProbeOutcome
    rawVehicleDelete: ProbeOutcome
    rawPartDelete: ProbeOutcome
    vehicleAfterRemoval: ProbeOutcome
    partAfterRemoval: ProbeOutcome
    /** Una fase que ESPERA (no la esperada) se borra con su espera, en cascada. */
    waitingPhaseCascades: { outcome: ProbeOutcome; remainingWaits: number }
    /** Sin ninguna espera que la nombre, borrar una fase da lo de siempre. */
    vehicleWithVehicleOnly: ProbeOutcome
    partWithItemOnly: ProbeOutcome
    vehiclePlain: ProbeOutcome
    partPlain: ProbeOutcome
  }
  shapeRpc: { vehicle: ProbeOutcome; part: ProbeOutcome }
}

/**
 * El script entero. Se corre con `psql -v ON_ERROR_STOP=1 -qAt`: la única línea de
 * salida es el JSON. Cualquier error de fixture aborta la sonda.
 */
export function flowWaitsProbeSql(): string {
  return `
begin;

create temp table _sonda_e1 (payload jsonb) on commit drop;

-- Corre p_sql como p_uid (rol authenticated). Con p_keep = false deshace lo que
-- hizo (savepoint implícito); devuelve {sqlstate, message}.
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

-- La salida entera de un lector (select ...) como jsonb, sin depender del orden.
create function pg_temp.rows_as(p_uid uuid, p_sql text) returns jsonb
language plpgsql as $f$
declare
  v_out jsonb;
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  execute format(
    'select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text), ''[]''::jsonb) from (%s) t', p_sql)
    into v_out;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return v_out;
end
$f$;

-- Un insert directo como postgres (la política «gestionar» deja a quien configura
-- insertar por la API; el trigger y los CHECK son lo que no se saltea).
create function pg_temp.direct(p_sql text) returns jsonb
language plpgsql as $f$
declare
  v_state text;
  v_msg   text;
begin
  begin
    execute p_sql;
    raise exception 'sonda rollback' using errcode = 'RB000';
  exception
    when sqlstate 'RB000' then null;
    when others then
      v_state := sqlstate;
      v_msg   := sqlerrm;
  end;
  return jsonb_build_object('sqlstate', v_state, 'message', v_msg);
end
$f$;

do $sonda$
declare
  v_tag      constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 10);
  v_owner    uuid;
  v_admin    uuid;
  v_advisor  uuid;
  v_blocked  uuid;
  -- USA
  v_v_origin uuid;
  v_v_dest   uuid;
  v_v_dest2  uuid;
  v_v_doc    uuid;
  v_v_a      uuid;
  v_v_b      uuid;
  v_v_c      uuid;
  v_v_free   uuid;
  v_v_plain  uuid;
  v_p_plain  uuid;
  v_v_used   uuid;
  v_vehicle  uuid;
  v_doc_type uuid;
  -- Repuestos
  v_p_init   uuid;
  v_p_dest   uuid;
  v_p_doc    uuid;
  v_p_a      uuid;
  v_p_b      uuid;
  v_p_c      uuid;
  v_p_free   uuid;
  v_p_used   uuid;
  v_p_doctype uuid;
  v_project  uuid;
  v_item     uuid;
  v_item2    uuid;
  -- ids de requisitos
  v_req      uuid;
  v_req2     uuid;
  v_out      jsonb := '{}'::jsonb;
  v_before   jsonb;
  v_after    jsonb;
  v_readers  jsonb := '{}'::jsonb;
  v_moves    jsonb := '{}'::jsonb;
  v_shape    jsonb := '{}'::jsonb;
  v_add      jsonb := '{}'::jsonb;
  v_audit    jsonb := '{}'::jsonb;
  v_del      jsonb := '{}'::jsonb;
  v_res      jsonb;
  v_n        bigint;
  v_blocked_b bigint;
  v_blocked_a bigint;
  v_blocked_c bigint;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and not is_blocked order by id limit 1;
  select id into v_admin from public.profiles
   where role = 'admin' and not is_blocked order by id limit 1;
  select id into v_advisor from public.profiles
   where role = 'advisor' and not is_blocked order by id limit 1;
  select id into v_blocked from public.profiles
   where role = 'advisor' and not is_blocked and id <> v_advisor order by id limit 1;
  if v_owner is null or v_admin is null or v_advisor is null or v_blocked is null then
    raise exception 'La sonda E1 necesita un owner, un admin y dos asesores no bloqueados en el seed.';
  end if;

  -- ── Fixture: USA ─────────────────────────────────────────────────────
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase)
  values ('Sonda E1 origen', '{owner,admin}', v_owner, 9980, true) returning id into v_v_origin;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase)
  values ('Sonda E1 destino', '{owner,admin}', v_owner, 9981, true) returning id into v_v_dest;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase)
  values ('Sonda E1 destino con documento', '{owner,admin}', v_owner, 9982, true) returning id into v_v_dest2;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda E1 V esperada', '{owner,admin}', v_owner, 9983) returning id into v_v_a;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda E1 V esperada también', '{owner,admin}', v_owner, 9984) returning id into v_v_b;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda E1 V con vehículo', '{owner,admin}', v_owner, 9985) returning id into v_v_used;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda E1 V libre', '{owner,admin}', v_owner, 9986) returning id into v_v_free;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda E1 V espera y se va', '{owner,admin}', v_owner, 9987) returning id into v_v_c;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda E1 V plana', '{owner,admin}', v_owner, 9988) returning id into v_v_plain;
  insert into public.vehicle_state_transitions (from_state_id, to_state_id, allowed_roles, created_by)
  values (v_v_origin, v_v_dest, null, v_owner),
         (v_v_origin, v_v_dest2, null, v_owner);

  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAE1' || v_tag, 'Sonda E1', 'X', 'Y', v_owner, v_owner, v_v_origin)
  returning id into v_vehicle;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAE1U' || v_tag, 'Sonda E1 en V con vehículo', 'X', 'Y', v_owner, v_owner, v_v_used);

  insert into public.document_types (name) values ('Sonda E1 documento') returning id into v_doc_type;
  insert into public.vehicle_state_requirements (state_id, kind, document_type_id, is_blocking, created_by)
  values (v_v_dest2, 'document', v_doc_type, true, v_owner);

  -- ── Fixture: Repuestos ───────────────────────────────────────────────
  insert into public.part_states (name, created_by, sort_order, is_initial)
  values ('Sonda E1 P inicial', v_owner, 9980, true) returning id into v_p_init;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda E1 P destino', v_owner, 9981) returning id into v_p_dest;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda E1 P destino con documento', v_owner, 9982) returning id into v_p_doc;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda E1 P esperada', v_owner, 9983) returning id into v_p_a;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda E1 P esperada también', v_owner, 9984) returning id into v_p_b;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda E1 P con repuesto', v_owner, 9985) returning id into v_p_used;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda E1 P libre', v_owner, 9986) returning id into v_p_free;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda E1 P espera y se va', v_owner, 9987) returning id into v_p_c;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda E1 P plana', v_owner, 9988) returning id into v_p_plain;
  insert into public.part_state_transitions (from_state_id, to_state_id, created_by)
  values (v_p_init, v_p_dest, v_owner), (v_p_init, v_p_doc, v_owner);

  insert into public.part_document_types (name) values ('Sonda E1 documento de repuesto')
  returning id into v_p_doctype;
  insert into public.part_state_requirements (state_id, kind, document_type_id, is_blocking, created_by)
  values (v_p_doc, 'document', v_p_doctype, true, v_owner);

  insert into public.part_projects (vehicle_label, client_name, created_by)
  values ('Sonda E1 proyecto', 'Cliente E1', v_owner) returning id into v_project;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_project, 'Sonda E1 repuesto', v_p_init, v_owner) returning id into v_item;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_project, 'Sonda E1 repuesto en P con repuesto', v_p_used, v_owner) returning id into v_item2;

  -- ═══ readers: antes y después de una espera a mano ══════════════════════
  -- ANTES
  v_before := jsonb_build_object(
    'chain',    pg_temp.rows_as(v_owner, 'select * from public.logistics_chain_summary(false)'),
    'coverage', pg_temp.rows_as(v_owner, 'select * from public.logistics_document_coverage(false)'),
    'inbox',    pg_temp.rows_as(v_owner, 'select * from public.logistics_inbox_facts(false, current_date, 3)'),
    'tasks',    pg_temp.rows_as(v_owner, 'select * from public.logistics_document_task_facts(false)'));
  select coalesce((select blocked_count from public.logistics_chain_summary(false) where state_id = v_v_origin), 0)
    into v_blocked_b;

  -- La espera, insertada A MANO (no por la RPC): bloqueante, en la fase destino de
  -- USA (a una fase de Repuestos) y en la destino de Repuestos (a una fase de USA).
  insert into public.vehicle_state_requirements (state_id, kind, wait_part_state_id, is_blocking, created_by)
  values (v_v_dest, 'wait', v_p_a, true, v_owner);
  insert into public.part_state_requirements (state_id, kind, wait_vehicle_state_id, is_blocking, created_by)
  values (v_p_dest, 'wait', v_v_a, true, v_owner);
  -- Y una en cada fase «con documento»: para que el requisito de siempre conviva.
  insert into public.vehicle_state_requirements (state_id, kind, wait_part_state_id, is_blocking, created_by)
  values (v_v_dest2, 'wait', v_p_a, true, v_owner);
  insert into public.part_state_requirements (state_id, kind, wait_vehicle_state_id, is_blocking, created_by)
  values (v_p_doc, 'wait', v_v_a, true, v_owner);

  -- DESPUÉS
  v_after := jsonb_build_object(
    'chain',    pg_temp.rows_as(v_owner, 'select * from public.logistics_chain_summary(false)'),
    'coverage', pg_temp.rows_as(v_owner, 'select * from public.logistics_document_coverage(false)'),
    'inbox',    pg_temp.rows_as(v_owner, 'select * from public.logistics_inbox_facts(false, current_date, 3)'),
    'tasks',    pg_temp.rows_as(v_owner, 'select * from public.logistics_document_task_facts(false)'));
  select coalesce((select blocked_count from public.logistics_chain_summary(false) where state_id = v_v_origin), 0)
    into v_blocked_a;

  -- Control positivo: el mismo lector SÍ se entera cuando lo que se agrega es un
  -- documento bloqueante (si no, «idéntico» no probaría nada).
  insert into public.vehicle_state_requirements (state_id, kind, document_type_id, is_blocking, created_by)
  values (v_v_dest, 'document', v_doc_type, true, v_owner) returning id into v_req;
  select coalesce((select blocked_count from public.logistics_chain_summary(false) where state_id = v_v_origin), 0)
    into v_blocked_c;
  delete from public.vehicle_state_requirements where id = v_req;

  v_readers := jsonb_build_object(
    'chainSummary', jsonb_build_object('same', v_before->'chain' = v_after->'chain',
                                       'blockedBefore', v_blocked_b, 'blockedAfter', v_blocked_a,
                                       'blockedWithDocument', v_blocked_c),
    'documentCoverage', jsonb_build_object('same', v_before->'coverage' = v_after->'coverage'),
    'inboxFacts', jsonb_build_object('same', v_before->'inbox' = v_after->'inbox'),
    'documentTaskFacts', jsonb_build_object('same', v_before->'tasks' = v_after->'tasks'),
    'nonEmpty', jsonb_build_object(
      'chainSummary', jsonb_array_length(v_before->'chain') > 0,
      'inboxFacts', jsonb_array_length(v_before->'inbox') > 0,
      'documentCoverage', jsonb_array_length(v_before->'coverage') > 0));

  -- ═══ moves: la espera bloqueante no frena a nadie (E2 la evalúa) ═══════
  v_moves := v_moves || jsonb_build_object(
    'vehicleWaitAndDocument', pg_temp.as_user(v_owner,
      format('select public.change_vehicle_state(%L::uuid, %L::uuid, %L)', v_vehicle, v_v_dest2, 'sonda E1'), false),
    'partWaitAndDocument', pg_temp.as_user(v_owner,
      format('select public.change_part_item_state(%L::uuid, %L::uuid, %L, null)', v_item, v_p_doc, 'sonda E1'), false));
  v_res := pg_temp.as_user(v_owner,
    format('select public.change_vehicle_state(%L::uuid, %L::uuid, %L)', v_vehicle, v_v_dest, 'sonda E1'), true);
  v_moves := v_moves || jsonb_build_object('vehicleIntoBlockingWait', v_res,
    'vehicleStateAfter', (select vs.name from public.vehicles v join public.vehicle_states vs on vs.id = v.current_state_id
                           where v.id = v_vehicle));
  v_res := pg_temp.as_user(v_owner,
    format('select public.change_part_item_state(%L::uuid, %L::uuid, %L, null)', v_item, v_p_dest, 'sonda E1'), true);
  v_moves := v_moves || jsonb_build_object('partIntoBlockingWait', v_res,
    'partStateAfter', (select ps.name from public.part_items i join public.part_states ps on ps.id = i.current_state_id
                        where i.id = v_item));
  -- El fixture vuelve a su sitio para lo que sigue.
  update public.vehicles set current_state_id = v_v_origin where id = v_vehicle;
  update public.part_items set current_state_id = v_p_init where id = v_item;
  delete from public.vehicle_state_requirements where kind = 'wait';
  delete from public.part_state_requirements where kind = 'wait';

  -- ═══ shape: lo que se rechaza al insertar directo ═══════════════════════
  insert into public.vehicle_state_requirements (state_id, kind, wait_part_state_id, is_blocking, created_by)
  values (v_v_dest, 'wait', v_p_a, false, v_owner) returning id into v_req;
  insert into public.part_state_requirements (state_id, kind, wait_vehicle_state_id, is_blocking, created_by)
  values (v_p_dest, 'wait', v_v_a, false, v_owner) returning id into v_req2;
  v_shape := jsonb_build_object(
    'vehicleWaitBorn', (select jsonb_build_object('kind', kind, 'minFiles', min_files, 'isBlocking', is_blocking)
                          from public.vehicle_state_requirements where id = v_req),
    'partWaitBorn', (select jsonb_build_object('kind', kind, 'minFiles', min_files, 'isBlocking', is_blocking)
                          from public.part_state_requirements where id = v_req2),
    'vehicleMinFiles', pg_temp.direct(format(
      'insert into public.vehicle_state_requirements (state_id, kind, wait_part_state_id, min_files, created_by) values (%L, ''wait'', %L, 2, %L)', v_v_free, v_p_b, v_owner)),
    'vehicleMaxFiles', pg_temp.direct(format(
      'insert into public.vehicle_state_requirements (state_id, kind, wait_part_state_id, max_files, created_by) values (%L, ''wait'', %L, 3, %L)', v_v_free, v_p_b, v_owner)),
    'vehicleMimeTypes', pg_temp.direct(format(
      'insert into public.vehicle_state_requirements (state_id, kind, wait_part_state_id, allowed_mime_types, created_by) values (%L, ''wait'', %L, array[''application/pdf''], %L)', v_v_free, v_p_b, v_owner)),
    'partMinFiles', pg_temp.direct(format(
      'insert into public.part_state_requirements (state_id, kind, wait_vehicle_state_id, min_files, created_by) values (%L, ''wait'', %L, 2, %L)', v_p_free, v_v_b, v_owner)),
    'partMaxFiles', pg_temp.direct(format(
      'insert into public.part_state_requirements (state_id, kind, wait_vehicle_state_id, max_files, created_by) values (%L, ''wait'', %L, 3, %L)', v_p_free, v_v_b, v_owner)),
    'partMimeTypes', pg_temp.direct(format(
      'insert into public.part_state_requirements (state_id, kind, wait_vehicle_state_id, allowed_mime_types, created_by) values (%L, ''wait'', %L, array[''application/pdf''], %L)', v_p_free, v_v_b, v_owner)),
    'vehicleWaitWithoutPhase', pg_temp.direct(format(
      'insert into public.vehicle_state_requirements (state_id, kind, created_by) values (%L, ''wait'', %L)', v_v_free, v_owner)),
    'partWaitWithoutPhase', pg_temp.direct(format(
      'insert into public.part_state_requirements (state_id, kind, created_by) values (%L, ''wait'', %L)', v_p_free, v_owner)),
    'vehicleDocumentWithPhase', pg_temp.direct(format(
      'insert into public.vehicle_state_requirements (state_id, kind, document_type_id, wait_part_state_id, created_by) values (%L, ''document'', %L, %L, %L)', v_v_free, v_doc_type, v_p_b, v_owner)),
    'partDocumentWithPhase', pg_temp.direct(format(
      'insert into public.part_state_requirements (state_id, kind, document_type_id, wait_vehicle_state_id, created_by) values (%L, ''document'', %L, %L, %L)', v_p_free, v_p_doctype, v_v_b, v_owner)),
    'vehicleDuplicate', pg_temp.direct(format(
      'insert into public.vehicle_state_requirements (state_id, kind, wait_part_state_id, created_by) values (%L, ''wait'', %L, %L)', v_v_dest, v_p_a, v_owner)),
    'partDuplicate', pg_temp.direct(format(
      'insert into public.part_state_requirements (state_id, kind, wait_vehicle_state_id, created_by) values (%L, ''wait'', %L, %L)', v_p_dest, v_v_a, v_owner)),
    'vehicleCoexists', pg_temp.direct(format(
      'insert into public.vehicle_state_requirements (state_id, kind, field_key, created_by) values (%L, ''field'', ''transport.carrier'', %L)', v_v_dest, v_owner)));
  delete from public.vehicle_state_requirements where id = v_req;
  delete from public.part_state_requirements where id = v_req2;

  -- ═══ add: las dos RPC ═══════════════════════════════════════════════════
  v_res := pg_temp.as_user(v_owner,
    format('select public.add_vehicle_state_wait(%L::uuid, %L::uuid, false, %L)', v_v_dest, v_p_a, '  una nota  '), true);
  v_add := v_add || jsonb_build_object('vehicleOk', jsonb_build_object(
    'outcome', v_res,
    'row', (select jsonb_build_object('kind', kind, 'isBlocking', is_blocking, 'notes', notes)
              from public.vehicle_state_requirements where state_id = v_v_dest and wait_part_state_id = v_p_a),
    'audit', (select jsonb_build_object('action', action, 'targetTable', target_table, 'newData', new_data - 'state_id' - 'wait_state_id')
                from public.audit_logs
               where action = 'state_requirement_created' and target_table = 'vehicle_state_requirements'
                 and new_data->>'kind' = 'wait' and new_data->>'state_name' = 'Sonda E1 destino'
               order by created_at desc limit 1)));
  v_res := pg_temp.as_user(v_owner,
    format('select public.add_part_state_wait(%L::uuid, %L::uuid, false, %L)', v_p_dest, v_v_a, '  una nota  '), true);
  v_add := v_add || jsonb_build_object('partOk', jsonb_build_object(
    'outcome', v_res,
    'row', (select jsonb_build_object('kind', kind, 'isBlocking', is_blocking, 'notes', notes)
              from public.part_state_requirements where state_id = v_p_dest and wait_vehicle_state_id = v_v_a),
    'audit', (select jsonb_build_object('action', action, 'targetTable', target_table, 'newData', new_data - 'state_id' - 'wait_state_id')
                from public.audit_logs
               where action = 'state_requirement_created' and target_table = 'part_state_requirements'
                 and new_data->>'kind' = 'wait' and new_data->>'state_name' = 'Sonda E1 P destino'
               order by created_at desc limit 1)));

  -- Bloqueante cuando se pide: la primera espera se quitó y se vuelve a crear.
  v_res := pg_temp.as_user(v_admin,
    format('select public.add_vehicle_state_wait(%L::uuid, %L::uuid, true)', v_v_dest2, v_p_b), true);
  v_add := v_add || jsonb_build_object('vehicleBlocking', jsonb_build_object('outcome', v_res,
    'isBlocking', (select is_blocking from public.vehicle_state_requirements
                    where state_id = v_v_dest2 and wait_part_state_id = v_p_b)));
  v_res := pg_temp.as_user(v_admin,
    format('select public.add_part_state_wait(%L::uuid, %L::uuid, true)', v_p_doc, v_v_b), true);
  v_add := v_add || jsonb_build_object('partBlocking', jsonb_build_object('outcome', v_res,
    'isBlocking', (select is_blocking from public.part_state_requirements
                    where state_id = v_p_doc and wait_vehicle_state_id = v_v_b)));

  v_add := v_add || jsonb_build_object(
    'vehicleDuplicate', pg_temp.as_user(v_owner,
      format('select public.add_vehicle_state_wait(%L::uuid, %L::uuid)', v_v_dest, v_p_a), false),
    'partDuplicate', pg_temp.as_user(v_owner,
      format('select public.add_part_state_wait(%L::uuid, %L::uuid)', v_p_dest, v_v_a), false),
    'vehicleNoPermission', pg_temp.as_user(v_advisor,
      format('select public.add_vehicle_state_wait(%L::uuid, %L::uuid)', v_v_free, v_p_b), false),
    'partNoPermission', pg_temp.as_user(v_advisor,
      format('select public.add_part_state_wait(%L::uuid, %L::uuid)', v_p_free, v_v_b), false),
    'vehicleMissingOwnState', pg_temp.as_user(v_owner,
      format('select public.add_vehicle_state_wait(%L::uuid, %L::uuid)', '00000000-0000-0000-0000-00000000e101'::uuid, v_p_b), false),
    'partMissingOwnState', pg_temp.as_user(v_owner,
      format('select public.add_part_state_wait(%L::uuid, %L::uuid)', '00000000-0000-0000-0000-00000000e101'::uuid, v_v_b), false),
    'vehicleMissingWaitState', pg_temp.as_user(v_owner,
      format('select public.add_vehicle_state_wait(%L::uuid, %L::uuid)', v_v_free, '00000000-0000-0000-0000-00000000e101'::uuid), false),
    'partMissingWaitState', pg_temp.as_user(v_owner,
      format('select public.add_part_state_wait(%L::uuid, %L::uuid)', v_p_free, '00000000-0000-0000-0000-00000000e101'::uuid), false));
  update public.profiles set is_blocked = true where id = v_blocked;
  v_add := v_add || jsonb_build_object('vehicleBlockedUser', pg_temp.as_user(v_blocked,
      format('select public.add_vehicle_state_wait(%L::uuid, %L::uuid)', v_v_free, v_p_b), false));
  update public.profiles set is_blocked = false where id = v_blocked;

  -- ═══ audit: el nombre de una espera ═════════════════════════════════════
  select id into v_req from public.vehicle_state_requirements
   where state_id = v_v_dest and wait_part_state_id = v_p_a;
  select id into v_req2 from public.part_state_requirements
   where state_id = v_p_dest and wait_vehicle_state_id = v_v_a;
  perform pg_temp.as_user(v_owner, format('select public.set_state_requirement_blocking(%L::uuid, true)', v_req), true);
  perform pg_temp.as_user(v_owner, format('select public.set_part_state_requirement_blocking(%L::uuid, true)', v_req2), true);
  v_audit := jsonb_build_object(
    'vehicleSetBlocking', (select jsonb_build_object('old', old_data, 'new', new_data) from public.audit_logs
                            where action = 'state_requirement_updated' and target_id = v_req
                            order by created_at desc limit 1),
    'partSetBlocking', (select jsonb_build_object('old', old_data, 'new', new_data) from public.audit_logs
                         where action = 'state_requirement_updated' and target_id = v_req2
                         order by created_at desc limit 1));
  select count(*) into v_n from public.audit_logs where target_id = v_req;
  v_res := pg_temp.as_user(v_owner, format('select public.set_state_requirement_blocking(%L::uuid, true)', v_req), true);
  v_audit := v_audit || jsonb_build_object('vehicleSetBlockingNoChange', jsonb_build_object(
    'outcome', v_res,
    'auditRows', (select count(*) from public.audit_logs where target_id = v_req) - v_n));
  -- La forma de una espera no se edita: 22023 (decidido en E1).
  v_out := v_out || jsonb_build_object('shapeRpc', jsonb_build_object(
    'vehicle', pg_temp.as_user(v_owner, format('select public.set_state_requirement_shape(%L::uuid, 1, null, null)', v_req), false),
    'part', pg_temp.as_user(v_owner, format('select public.set_part_state_requirement_shape(%L::uuid, 1, null, null)', v_req2), false)));
  perform pg_temp.as_user(v_owner, format('select public.remove_state_requirement(%L::uuid)', v_req), true);
  perform pg_temp.as_user(v_owner, format('select public.remove_part_state_requirement(%L::uuid)', v_req2), true);
  v_audit := v_audit || jsonb_build_object(
    'vehicleRemove', (select old_data - 'state_id' - 'document_type_id' from public.audit_logs
                       where action = 'state_requirement_deleted' and target_id = v_req
                       order by created_at desc limit 1),
    'partRemove', (select old_data - 'state_id' - 'document_type_id' from public.audit_logs
                    where action = 'state_requirement_deleted' and target_id = v_req2
                    order by created_at desc limit 1));

  -- ═══ delete: borrar una fase que otro flujo espera ══════════════════════
  delete from public.vehicle_state_requirements where kind = 'wait';
  delete from public.part_state_requirements where kind = 'wait';
  -- Una fase de Repuestos esperada por UNA fase de USA, y otra por DOS.
  insert into public.vehicle_state_requirements (state_id, kind, wait_part_state_id, created_by)
  values (v_v_dest, 'wait', v_p_a, v_owner), (v_v_dest, 'wait', v_p_b, v_owner),
         (v_v_dest2, 'wait', v_p_b, v_owner);
  -- Y una de USA esperada por una y por dos de Repuestos.
  insert into public.part_state_requirements (state_id, kind, wait_vehicle_state_id, created_by)
  values (v_p_dest, 'wait', v_v_a, v_owner), (v_p_dest, 'wait', v_v_b, v_owner),
         (v_p_doc, 'wait', v_v_b, v_owner);
  -- Una fase que ESPERA y se va: la espera se va con ella.
  insert into public.vehicle_state_requirements (state_id, kind, wait_part_state_id, created_by)
  values (v_v_c, 'wait', v_p_free, v_owner);
  insert into public.part_state_requirements (state_id, kind, wait_vehicle_state_id, created_by)
  values (v_p_c, 'wait', v_v_free, v_owner);

  v_del := jsonb_build_object(
    'vehicleOneWaiter', pg_temp.as_user(v_owner, format('select public.delete_vehicle_state(%L::uuid)', v_v_a), false),
    'vehicleSeveralWaiters', pg_temp.as_user(v_owner, format('select public.delete_vehicle_state(%L::uuid)', v_v_b), false),
    'partOneWaiter', pg_temp.as_user(v_owner, format('select public.delete_part_state(%L::uuid)', v_p_a), false),
    'partSeveralWaiters', pg_temp.as_user(v_owner, format('select public.delete_part_state(%L::uuid)', v_p_b), false),
    'rawVehicleDelete', pg_temp.direct(format('delete from public.vehicle_states where id = %L', v_v_a)),
    'rawPartDelete', pg_temp.direct(format('delete from public.part_states where id = %L', v_p_a)));

  -- La fase tiene un vehículo (o un repuesto) Y una espera que la nombra: el
  -- chequeo de siempre va primero.
  insert into public.part_state_requirements (state_id, kind, wait_vehicle_state_id, created_by)
  values (v_p_free, 'wait', v_v_used, v_owner);
  insert into public.vehicle_state_requirements (state_id, kind, wait_part_state_id, created_by)
  values (v_v_free, 'wait', v_p_used, v_owner);
  v_del := v_del || jsonb_build_object(
    'vehicleWithVehicleAndWaiter', pg_temp.as_user(v_owner, format('select public.delete_vehicle_state(%L::uuid)', v_v_used), false),
    'partWithItemAndWaiter', pg_temp.as_user(v_owner, format('select public.delete_part_state(%L::uuid)', v_p_used), false));

  -- Una fase que ESPERA se borra, y su espera con ella.
  v_res := pg_temp.as_user(v_owner, format('select public.delete_vehicle_state(%L::uuid)', v_v_c), true);
  v_del := v_del || jsonb_build_object('waitingPhaseCascades', jsonb_build_object(
    'outcome', v_res,
    'remainingWaits', (select count(*) from public.vehicle_state_requirements where state_id = v_v_c)));

  -- Quitadas las esperas que la nombran, se borra.
  perform pg_temp.as_user(v_owner, format(
    'delete from public.part_state_requirements where kind = ''wait'' and wait_vehicle_state_id = %L', v_v_a), true);
  perform pg_temp.as_user(v_owner, format(
    'delete from public.vehicle_state_requirements where kind = ''wait'' and wait_part_state_id = %L', v_p_a), true);
  v_del := v_del || jsonb_build_object(
    'vehicleAfterRemoval', pg_temp.as_user(v_owner, format('select public.delete_vehicle_state(%L::uuid)', v_v_a), false),
    'partAfterRemoval', pg_temp.as_user(v_owner, format('select public.delete_part_state(%L::uuid)', v_p_a), false));

  -- Sin ninguna espera que la nombre: lo de siempre. Una fase con un vehículo (o un
  -- repuesto) da el mensaje de hoy, tal cual; una plana se borra.
  v_del := v_del || jsonb_build_object(
    'vehicleWithVehicleOnly', pg_temp.as_user(v_owner, format('select public.delete_vehicle_state(%L::uuid)', v_v_origin), false),
    'partWithItemOnly', pg_temp.as_user(v_owner, format('select public.delete_part_state(%L::uuid)', v_p_init), false),
    'vehiclePlain', pg_temp.as_user(v_owner, format('select public.delete_vehicle_state(%L::uuid)', v_v_plain), false),
    'partPlain', pg_temp.as_user(v_owner, format('select public.delete_part_state(%L::uuid)', v_p_plain), false));

  v_out := v_out || jsonb_build_object(
    'readers', v_readers, 'moves', v_moves, 'shape', v_shape,
    'add', v_add, 'audit', v_audit, 'delete', v_del);
  insert into _sonda_e1 (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_e1;

rollback;
`
}

export function parseFlowWaitsProbe(raw: string): FlowWaitsProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de las esperas entre flujos (E1) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as FlowWaitsProbeSnapshot
}
