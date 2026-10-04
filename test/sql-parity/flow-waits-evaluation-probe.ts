/**
 * Sonda de COMPORTAMIENTO de la evaluación de las esperas (E2 de
 * docs/flujos-por-origen.md §3.2–§3.6, §9, §12; migración 20261003200000). Hermana de
 * `flow-waits-probe.ts` (E1) y de `part-vehicle-arrival-probe.ts` (B5). Corre dentro de un
 * `BEGIN … ROLLBACK` desde `pnpm gen:sql-snapshot`; al snapshot llegan SQLSTATE, mensajes,
 * estados, fechas fijas y conteos de fixtures de nombre fijo, nunca uuids ni `now()`.
 *
 * QUÉ FABRICA (como `postgres`): cinco fases de USA (antes, la ESPERADA «En patio», después, y dos
 * finales: una antes y otra después en el orden) y las mismas cinco de Repuestos; vehículos y
 * repuestos en cada situación frente a la fase esperada; proyectos (vinculados, externo, venta
 * suelta, cerrado, con la papelera); y las fases «Entregado»/«Listo» que llevan una espera
 * BLOQUEANTE, solas y junto a un documento y a un dato.
 *
 * QUÉ MIDE
 *
 *   reached.*        la tabla de casos de «llegó» (§3.3) corrida sobre las DOS funciones
 *                    —`_vehicle_reached_state` y `_part_item_reached_state`— con los mismos
 *                    casos: la fecha es la PRIMERA entrada en el día de Bolivia, «llegó y
 *                    después terminó», «pasó sin historial», terminó en una final de antes y
 *                    de después, pendiente, y el «no aplica» (no existe, papelera, fase
 *                    inexistente).
 *   partMoves.*      un repuesto con una espera a una fase de USA: entra si su vehículo
 *                    llegó o pasó; no entra si falta (con el nombre de la fase) ni si terminó
 *                    sin llegar; entra si el proyecto es externo, de venta suelta o su
 *                    vehículo está en la papelera. El lote de repuestos. Una espera que sólo
 *                    avisa. Y el mensaje combinado con un documento y un dato.
 *   vehicleMoves.*   un vehículo con una espera a «Instalado»: no entra mientras un repuesto en
 *                    curso no llegó (con los números); entra si el que falta es un «PERDIDO»,
 *                    si no tiene proyecto, si el proyecto está cerrado o si sólo tiene
 *                    sobrantes; dueño y admin (que traen la clave de R2) frenan igual. El
 *                    mensaje combinado con documentos y datos.
 *   noWaits.*        SIN esperas los tres mensajes de siempre son byte a byte los de hoy, en
 *                    los dos flujos.
 *   readers.*        la cadena y la bandeja la cuentan como bloqueo; `vehicle_waits` y
 *                    `part_project_waits`, para el dueño, para un admin SIN parts.project.read
 *                    (que sólo ve los números) y para quien no tiene acceso.
 *   structure.*      el ACL de cada función (anon, authenticated) y que las INVOKER lo son.
 */

export interface ProbeOutcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
}

export interface ReachedRow {
  status: string
  reachedOn: string | null
  endedIn: string | null
}

export interface FlowWaitsEvaluationProbeSnapshot {
  reached: {
    vehicle: Record<string, ReachedRow | null>
    part: Record<string, ReachedRow | null>
  }
  partMoves: {
    /** El resultado de mover el repuesto de cada proyecto a la fase que espera a «En patio». */
    byCase: Record<string, ProbeOutcome>
    /** La fase donde sigue cada repuesto después del chequeo (nada se movió). */
    itemStatesAfter: Record<string, string>
    combos: Record<string, ProbeOutcome>
    nonBlocking: ProbeOutcome
    bulk: { rows: unknown; statesAfter: Record<string, string> }
    /** El vehículo llegó DESPUÉS: el mismo repuesto entra. */
    afterVehicleArrives: ProbeOutcome
  }
  vehicleMoves: {
    byCase: Record<string, ProbeOutcome>
    stateAfterBlocked: string
    historyRowsAfterBlocked: number
    combos: Record<string, ProbeOutcome>
    admin: ProbeOutcome
    owner: ProbeOutcome
    advisorRoleGate: ProbeOutcome
    nonBlocking: ProbeOutcome
    afterPartsArrive: ProbeOutcome
  }
  /** `preview_vehicle_state_changes`: lo que la base dice ANTES de mover, contra lo que dice al mover. */
  preview: {
    cases: Record<string, { real: ProbeOutcome; preview: string | null }>
    /** Varias fases en una sola llamada: un mensaje por fase, en el orden pedido. */
    batch: { toName: string; message: string | null }[]
    /** Nada se escribió y la transacción volvió a su modo (un UPDATE posterior anduvo). */
    noWrites: {
      auditRows: number
      historyRows: number
      vehicleState: string
      transactionReadOnly: string
      writeAfterwards: boolean
    }
    nullArray: number
    structure: {
      anonExecute: boolean
      authenticatedExecute: boolean
      invoker: boolean
    }
  }
  noWaits: {
    vehicle: Record<string, ProbeOutcome>
    part: Record<string, ProbeOutcome>
  }
  readers: {
    chainBlocked: { withWait: number; nonBlocking: number; afterArrive: number }
    inbox: Record<string, { isBlocked: boolean; missing: string[] }>
    chainBlockedAdminWithoutPartsRead: {
      adminReadsItems: number
      blocked: number
    }
    vehicleWaits: {
      owner: unknown
      adminWithoutPartsRead: unknown
      gate: unknown
      nonBlockingFlag: unknown
      emptyArray: number
      nullArray: number
      subset: string[]
    }
    partProjectWaits: {
      owner: unknown
      advisorWithPartsRead: unknown
      advisorWithoutKey: number
      subset: string[]
      nullArray: number
    }
  }
  structure: Record<
    string,
    {
      anonExecute: boolean
      authenticatedExecute: boolean
      securityDefiner: boolean
    }
  >
}

export function flowWaitsEvaluationProbeSql(): string {
  return `
begin;

create temp table _sonda_e2 (payload jsonb) on commit drop;

-- Corre p_sql como p_uid (authenticated). p_keep = false: mide y deshace (RB000);
-- p_keep = true: los efectos quedan. Devuelve {sqlstate, message}.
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

-- La primera fila de un select como p_uid (authenticated), como jsonb; null si no hay.
create function pg_temp.first_as(p_uid uuid, p_sql text) returns jsonb
language plpgsql as $f$
declare
  v jsonb;
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    execute format('select to_jsonb(t) from (%s) t limit 1', p_sql) into v;
  exception when others then
    v := jsonb_build_object('error', sqlstate, 'message', sqlerrm);
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return v;
end
$f$;

-- Todas las filas de un select como p_uid (authenticated), como jsonb ordenado.
create function pg_temp.rows_as(p_uid uuid, p_sql text) returns jsonb
language plpgsql as $f$
declare
  v jsonb;
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    execute format(
      'select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text), ''[]''::jsonb) from (%s) t', p_sql)
      into v;
  exception when others then
    v := jsonb_build_object('error', sqlstate, 'message', sqlerrm);
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return v;
end
$f$;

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

-- Un vehículo en una fase, con nombre y lote fijos (por etiqueta).
create function pg_temp.mk_vehicle(p_label text, p_state uuid, p_actor uuid, p_tag text) returns uuid
language plpgsql as $f$
declare
  v_id uuid;
begin
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SE2' || substr(md5(p_label || p_tag), 1, 12), p_label, 'X', 'Y', p_actor, p_actor, p_state)
  returning id into v_id;
  return v_id;
end
$f$;

-- Un repuesto en una fase de un proyecto.
create function pg_temp.mk_item(p_label text, p_project uuid, p_state uuid, p_actor uuid) returns uuid
language plpgsql as $f$
declare
  v_id uuid;
begin
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (p_project, p_label, p_state, p_actor) returning id into v_id;
  return v_id;
end
$f$;

-- Un caso del preview: lo que la base dice al INTENTAR el movimiento (change_vehicle_state de
-- verdad, deshecho) y lo que dice preview_vehicle_state_changes sin mover nada.
create function pg_temp.preview_case(p_uid uuid, p_vehicle uuid, p_to uuid) returns jsonb
language plpgsql as $f$
declare
  v_real jsonb;
  v_preview text;
  v_json jsonb;
begin
  v_real := pg_temp.as_user(p_uid, format(
    'select public.change_vehicle_state(%L::uuid, %L::uuid)', p_vehicle, p_to), false);
  v_json := pg_temp.first_as(p_uid, format(
    'select message from public.preview_vehicle_state_changes(%L::uuid, array[%L]::uuid[])', p_vehicle, p_to));
  v_preview := v_json ->> 'message';
  return jsonb_build_object('real', v_real, 'preview', to_jsonb(v_preview));
end
$f$;

-- Un resultado de reached como {status, reachedOn, endedIn}, o null si no devolvió fila.
create function pg_temp.reached_json(p_uid uuid, p_sql text) returns jsonb
language plpgsql as $f$
declare
  r jsonb := pg_temp.first_as(p_uid, p_sql);
begin
  if r is null then
    return null;
  end if;
  if r ? 'error' then
    return r;
  end if;
  return jsonb_build_object('status', r -> 'status', 'reachedOn', r -> 'reached_on', 'endedIn', r -> 'ended_in');
end
$f$;

do $sonda$
declare
  v_nil      constant uuid := '00000000-0000-0000-0000-00000000e2ff';
  v_tag      constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 10);
  v_owner    uuid;
  v_admin    uuid;
  v_advisors uuid[];
  v_adv_read uuid;
  v_adv_none uuid;
  v_role_read uuid;
  v_admin_role uuid;
  -- Fases de USA: A < Q < C ; finales F (antes de Q) y E (después de Q)
  v_va uuid; v_vq uuid; v_vc uuid; v_ve uuid; v_vf uuid;
  -- Fases de Repuestos, las mismas cinco
  v_pa uuid; v_pq uuid; v_pc uuid; v_pe uuid; v_pf uuid;
  -- USA: origen y destinos con una espera a «Instalado» (pq)
  v_v_origin uuid; v_v_dest uuid; v_v_dest_doc uuid; v_v_dest_field uuid; v_v_dest_both uuid;
  v_v_plain_doc uuid; v_v_plain_field uuid; v_v_plain_both uuid;
  -- Repuestos: origen y destinos con una espera a «En patio» (vq)
  v_p_origin uuid; v_p_dest uuid; v_p_dest_doc uuid; v_p_dest_field uuid; v_p_dest_both uuid;
  v_p_plain_doc uuid; v_p_plain_field uuid; v_p_plain_both uuid;
  v_doc_type uuid; v_p_doc_type uuid;
  v_req_v uuid; v_req_p uuid;
  -- Vehículos y repuestos de la tabla de «llegó»
  v_r jsonb := '{}'::jsonb;
  v_rv jsonb := '{}'::jsonb;
  v_rp jsonb := '{}'::jsonb;
  v_vh jsonb := '{}'::jsonb;    -- por etiqueta: id del vehículo
  v_vid uuid;
  v_it uuid;
  v_prj uuid;
  v_label text;
  v_pm jsonb := '{}'::jsonb;
  v_pm_states jsonb := '{}'::jsonb;
  v_pm_combos jsonb := '{}'::jsonb;
  v_vm jsonb := '{}'::jsonb;
  v_vm_states jsonb := '{}'::jsonb;
  v_vm_combos jsonb := '{}'::jsonb;
  v_nw_v jsonb := '{}'::jsonb;
  v_nw_p jsonb := '{}'::jsonb;
  v_rd jsonb := '{}'::jsonb;
  v_out jsonb := '{}'::jsonb;
  v_res jsonb;
  v_n bigint;
  v_n2 bigint;
  v_hist_before bigint;
  v_arr uuid[];
  -- Escenarios de vehículo → repuestos
  v_w0 uuid; v_w1 uuid; v_w2 uuid; v_w3 uuid; v_w4 uuid; v_w5 uuid; v_w6 uuid; v_w7 uuid;
  v_pw1 uuid; v_pw2 uuid; v_pw3 uuid; v_pw4 uuid; v_pw5 uuid; v_pw6 uuid; v_pw7 uuid;
  v_pext uuid; v_ploose uuid;
  v_ie uuid; v_il uuid;
  v_i3_pending uuid;
  v_i4_pending uuid;
  v_b_items uuid[];
  v_bulk jsonb;
  v_pv jsonb;
  v_pv_batch jsonb;
  v_pv_audit bigint;
  v_pv_hist bigint;
  v_pv_ok boolean;
  v_waits_sql text;
  v_pw_sql text;
  v_vw_owner jsonb;
  v_vw_admin jsonb;
  v_gate jsonb;
  v_nb jsonb;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by email limit 1;
  select id into v_admin from public.profiles
   where role = 'admin' and is_active and not is_blocked order by email limit 1;
  select array_agg(id order by email) into v_advisors from (
    select id, email from public.profiles
     where role = 'advisor' and is_active and not is_blocked order by email limit 2) a;
  if v_owner is null or v_admin is null or coalesce(cardinality(v_advisors), 0) < 2 then
    raise exception 'La sonda E2 necesita un owner, un admin y dos asesores activos en el seed.';
  end if;
  v_adv_read := v_advisors[1];
  v_adv_none := v_advisors[2];

  -- Un rol aditivo temporal: SÓLO leer repuestos.
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_e2_read_' || v_tag, 'Sonda E2 leer', false, 900) returning id into v_role_read;
  insert into public.role_permissions (role_id, permission_key) values (v_role_read, 'parts.project.read');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_adv_read, v_role_read, false);

  -- ── Fases de USA ────────────────────────────────────────────────────────
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_initial)
  values ('Sonda E2 V antes', '{owner,admin}', v_owner, 9900, true) returning id into v_va;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda E2 En patio', '{owner,admin}', v_owner, 9901) returning id into v_vq;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda E2 V después', '{owner,admin}', v_owner, 9902) returning id into v_vc;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_final)
  values ('Sonda E2 V final después', '{owner,admin}', v_owner, 9903, true) returning id into v_ve;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_final)
  values ('Sonda E2 V final antes', '{owner,admin}', v_owner, 9899, true) returning id into v_vf;

  -- ── Fases de Repuestos ──────────────────────────────────────────────────
  insert into public.part_states (name, created_by, sort_order, is_initial)
  values ('Sonda E2 P antes', v_owner, 9900, true) returning id into v_pa;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda E2 Instalado', v_owner, 9901) returning id into v_pq;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda E2 P después', v_owner, 9902) returning id into v_pc;
  insert into public.part_states (name, created_by, sort_order, is_final)
  values ('Sonda E2 PERDIDO', v_owner, 9903, true) returning id into v_pe;
  insert into public.part_states (name, created_by, sort_order, is_final)
  values ('Sonda E2 P final antes', v_owner, 9899, true) returning id into v_pf;

  -- ═══════════════════════════════════════════════════════════════════════
  -- reached: la MISMA tabla de casos sobre las dos funciones (§3.3)
  -- 2026-03-10 02:00 UTC es el 9 de marzo a las 22:00 en Bolivia.
  -- ═══════════════════════════════════════════════════════════════════════
  -- USA
  v_vh := jsonb_build_object(
    'llegó (en la fase, con historial)',  pg_temp.mk_vehicle('E2 r1', v_vq, v_owner, v_tag),
    'llegó (la primera entrada de dos)',  pg_temp.mk_vehicle('E2 r2', v_vq, v_owner, v_tag),
    'llegó y después terminó',            pg_temp.mk_vehicle('E2 r3', v_ve, v_owner, v_tag),
    'pasó (en la fase, sin historial)',   pg_temp.mk_vehicle('E2 r4', v_vq, v_owner, v_tag),
    'pasó (más adelante, no final)',      pg_temp.mk_vehicle('E2 r5', v_vc, v_owner, v_tag),
    'terminó sin llegar (final después)', pg_temp.mk_vehicle('E2 r6', v_ve, v_owner, v_tag),
    'terminó sin llegar (final antes)',   pg_temp.mk_vehicle('E2 r7', v_vf, v_owner, v_tag),
    'pendiente',                          pg_temp.mk_vehicle('E2 r8', v_va, v_owner, v_tag),
    'en la papelera',                     pg_temp.mk_vehicle('E2 r9', v_vq, v_owner, v_tag));
  insert into public.vehicle_state_history (vehicle_id, from_state_id, to_state_id, changed_by, changed_at) values
    ((v_vh ->> 'llegó (en la fase, con historial)')::uuid, null, v_va, v_owner, '2026-03-08 12:00:00+00'),
    ((v_vh ->> 'llegó (en la fase, con historial)')::uuid, v_va, v_vq, v_owner, '2026-03-10 02:00:00+00'),
    ((v_vh ->> 'llegó (la primera entrada de dos)')::uuid, null, v_va, v_owner, '2026-03-08 12:00:00+00'),
    ((v_vh ->> 'llegó (la primera entrada de dos)')::uuid, v_va, v_vq, v_owner, '2026-03-10 02:00:00+00'),
    ((v_vh ->> 'llegó (la primera entrada de dos)')::uuid, v_vq, v_vc, v_owner, '2026-03-12 12:00:00+00'),
    ((v_vh ->> 'llegó (la primera entrada de dos)')::uuid, v_vc, v_vq, v_owner, '2026-03-20 12:00:00+00'),
    ((v_vh ->> 'llegó y después terminó')::uuid, null, v_va, v_owner, '2026-03-08 12:00:00+00'),
    ((v_vh ->> 'llegó y después terminó')::uuid, v_va, v_vq, v_owner, '2026-03-10 02:00:00+00'),
    ((v_vh ->> 'llegó y después terminó')::uuid, v_vq, v_ve, v_owner, '2026-03-15 12:00:00+00'),
    ((v_vh ->> 'pasó (más adelante, no final)')::uuid, null, v_va, v_owner, '2026-03-08 12:00:00+00'),
    ((v_vh ->> 'pasó (más adelante, no final)')::uuid, v_va, v_vc, v_owner, '2026-03-09 12:00:00+00'),
    ((v_vh ->> 'terminó sin llegar (final después)')::uuid, null, v_va, v_owner, '2026-03-08 12:00:00+00'),
    ((v_vh ->> 'terminó sin llegar (final después)')::uuid, v_va, v_ve, v_owner, '2026-03-09 12:00:00+00'),
    ((v_vh ->> 'terminó sin llegar (final antes)')::uuid, null, v_va, v_owner, '2026-03-08 12:00:00+00'),
    ((v_vh ->> 'terminó sin llegar (final antes)')::uuid, v_va, v_vf, v_owner, '2026-03-09 12:00:00+00'),
    ((v_vh ->> 'pendiente')::uuid, null, v_va, v_owner, '2026-03-08 12:00:00+00');

  -- La papelera, como la UI (trash_vehicles, como admin).
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.trash_vehicles(
    jsonb_build_array(jsonb_build_object('origin', 'usa', 'id', (v_vh ->> 'en la papelera')::uuid)),
    'single', 'sonda de test/sql-parity/flow-waits-evaluation-probe.ts', true, null);
  reset role;
  perform set_config('request.jwt.claims', '', true);

  for v_label in select jsonb_object_keys(v_vh) loop
    v_rv := v_rv || jsonb_build_object(v_label, pg_temp.reached_json(v_owner, format(
      'select * from public._vehicle_reached_state(%L::uuid, %L::uuid)', v_vh ->> v_label, v_vq)));
  end loop;
  v_rv := v_rv || jsonb_build_object(
    'no existe', pg_temp.reached_json(v_owner, format(
      'select * from public._vehicle_reached_state(%L::uuid, %L::uuid)', v_nil, v_vq)),
    'la fase no existe', pg_temp.reached_json(v_owner, format(
      'select * from public._vehicle_reached_state(%L::uuid, %L::uuid)', v_vh ->> 'pendiente', v_nil)),
    'sin vehículo (null)', pg_temp.reached_json(v_owner,
      'select * from public._vehicle_reached_state(null, null)'));

  -- Repuestos: un proyecto externo con un repuesto por caso.
  insert into public.part_projects (vehicle_label, client_name, created_by)
  values ('Sonda E2 proyecto de la tabla', 'Cliente E2', v_owner) returning id into v_prj;
  v_vh := jsonb_build_object(
    'llegó (en la fase, con historial)',  pg_temp.mk_item('E2 r1', v_prj, v_pq, v_owner),
    'llegó (la primera entrada de dos)',  pg_temp.mk_item('E2 r2', v_prj, v_pq, v_owner),
    'llegó y después terminó',            pg_temp.mk_item('E2 r3', v_prj, v_pe, v_owner),
    'pasó (en la fase, sin historial)',   pg_temp.mk_item('E2 r4', v_prj, v_pq, v_owner),
    'pasó (más adelante, no final)',      pg_temp.mk_item('E2 r5', v_prj, v_pc, v_owner),
    'terminó sin llegar (final después)', pg_temp.mk_item('E2 r6', v_prj, v_pe, v_owner),
    'terminó sin llegar (final antes)',   pg_temp.mk_item('E2 r7', v_prj, v_pf, v_owner),
    'pendiente',                          pg_temp.mk_item('E2 r8', v_prj, v_pa, v_owner));
  insert into public.part_item_state_history (item_id, from_state_id, to_state_id, changed_by, changed_at) values
    ((v_vh ->> 'llegó (en la fase, con historial)')::uuid, null, v_pa, v_owner, '2026-03-08 12:00:00+00'),
    ((v_vh ->> 'llegó (en la fase, con historial)')::uuid, v_pa, v_pq, v_owner, '2026-03-10 02:00:00+00'),
    ((v_vh ->> 'llegó (la primera entrada de dos)')::uuid, null, v_pa, v_owner, '2026-03-08 12:00:00+00'),
    ((v_vh ->> 'llegó (la primera entrada de dos)')::uuid, v_pa, v_pq, v_owner, '2026-03-10 02:00:00+00'),
    ((v_vh ->> 'llegó (la primera entrada de dos)')::uuid, v_pq, v_pc, v_owner, '2026-03-12 12:00:00+00'),
    ((v_vh ->> 'llegó (la primera entrada de dos)')::uuid, v_pc, v_pq, v_owner, '2026-03-20 12:00:00+00'),
    ((v_vh ->> 'llegó y después terminó')::uuid, null, v_pa, v_owner, '2026-03-08 12:00:00+00'),
    ((v_vh ->> 'llegó y después terminó')::uuid, v_pa, v_pq, v_owner, '2026-03-10 02:00:00+00'),
    ((v_vh ->> 'llegó y después terminó')::uuid, v_pq, v_pe, v_owner, '2026-03-15 12:00:00+00'),
    ((v_vh ->> 'pasó (más adelante, no final)')::uuid, null, v_pa, v_owner, '2026-03-08 12:00:00+00'),
    ((v_vh ->> 'pasó (más adelante, no final)')::uuid, v_pa, v_pc, v_owner, '2026-03-09 12:00:00+00'),
    ((v_vh ->> 'terminó sin llegar (final después)')::uuid, null, v_pa, v_owner, '2026-03-08 12:00:00+00'),
    ((v_vh ->> 'terminó sin llegar (final después)')::uuid, v_pa, v_pe, v_owner, '2026-03-09 12:00:00+00'),
    ((v_vh ->> 'terminó sin llegar (final antes)')::uuid, null, v_pa, v_owner, '2026-03-08 12:00:00+00'),
    ((v_vh ->> 'terminó sin llegar (final antes)')::uuid, v_pa, v_pf, v_owner, '2026-03-09 12:00:00+00'),
    ((v_vh ->> 'pendiente')::uuid, null, v_pa, v_owner, '2026-03-08 12:00:00+00');
  for v_label in select jsonb_object_keys(v_vh) loop
    v_rp := v_rp || jsonb_build_object(v_label, pg_temp.reached_json(v_owner, format(
      'select * from public._part_item_reached_state(%L::uuid, %L::uuid)', v_vh ->> v_label, v_pq)));
  end loop;
  v_rp := v_rp || jsonb_build_object(
    'no existe', pg_temp.reached_json(v_owner, format(
      'select * from public._part_item_reached_state(%L::uuid, %L::uuid)', v_nil, v_pq)),
    'la fase no existe', pg_temp.reached_json(v_owner, format(
      'select * from public._part_item_reached_state(%L::uuid, %L::uuid)', v_vh ->> 'pendiente', v_nil)));
  v_out := v_out || jsonb_build_object('reached', jsonb_build_object('vehicle', v_rv, 'part', v_rp));

  -- ═══════════════════════════════════════════════════════════════════════
  -- Fases con una espera BLOQUEANTE, solas y con un documento y un dato
  -- ═══════════════════════════════════════════════════════════════════════
  insert into public.document_types (name) values ('Sonda E2 documento') returning id into v_doc_type;
  insert into public.part_document_types (name) values ('Sonda E2 documento de repuesto') returning id into v_p_doc_type;

  -- USA: el origen es una fase de cadena; los destinos son «Entregado» en cinco versiones.
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase, is_initial)
  values ('Sonda E2 V origen', '{owner,admin}', v_owner, 9910, true, true) returning id into v_v_origin;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase)
  values ('Sonda E2 V entregado', '{owner,admin}', v_owner, 9911, true) returning id into v_v_dest;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase)
  values ('Sonda E2 V entregado con documento', '{owner,admin}', v_owner, 9912, true) returning id into v_v_dest_doc;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase)
  values ('Sonda E2 V entregado con dato', '{owner,admin}', v_owner, 9913, true) returning id into v_v_dest_field;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase)
  values ('Sonda E2 V entregado con ambos', '{owner,admin}', v_owner, 9914, true) returning id into v_v_dest_both;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda E2 V plana con documento', '{owner,admin}', v_owner, 9915) returning id into v_v_plain_doc;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda E2 V plana con dato', '{owner,admin}', v_owner, 9916) returning id into v_v_plain_field;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda E2 V plana con ambos', '{owner,admin}', v_owner, 9917) returning id into v_v_plain_both;
  insert into public.vehicle_state_transitions (from_state_id, to_state_id, allowed_roles, created_by)
  select v_v_origin, t, null, v_owner
    from unnest(array[v_v_dest, v_v_dest_doc, v_v_dest_field, v_v_dest_both,
                      v_v_plain_doc, v_v_plain_field, v_v_plain_both]) t;
  -- Las esperas (bloqueantes) a «Instalado», más el documento y el dato donde toca.
  insert into public.vehicle_state_requirements (state_id, kind, wait_part_state_id, is_blocking, created_by)
  select s, 'wait', v_pq, true, v_owner
    from unnest(array[v_v_dest, v_v_dest_doc, v_v_dest_field, v_v_dest_both]) s;
  select id into v_req_v from public.vehicle_state_requirements where state_id = v_v_dest and kind = 'wait';
  insert into public.vehicle_state_requirements (state_id, kind, document_type_id, is_blocking, created_by)
  select s, 'document', v_doc_type, true, v_owner
    from unnest(array[v_v_dest_doc, v_v_dest_both, v_v_plain_doc, v_v_plain_both]) s;
  insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking, created_by)
  select s, 'field', 'vehicle.vin', true, v_owner
    from unnest(array[v_v_dest_field, v_v_dest_both, v_v_plain_field, v_v_plain_both]) s;

  -- Repuestos: lo mismo, esperando a «En patio».
  insert into public.part_states (name, created_by, sort_order, is_initial)
  values ('Sonda E2 P origen', v_owner, 9910, true) returning id into v_p_origin;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda E2 P listo', v_owner, 9911) returning id into v_p_dest;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda E2 P listo con documento', v_owner, 9912) returning id into v_p_dest_doc;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda E2 P listo con dato', v_owner, 9913) returning id into v_p_dest_field;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda E2 P listo con ambos', v_owner, 9914) returning id into v_p_dest_both;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda E2 P plana con documento', v_owner, 9915) returning id into v_p_plain_doc;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda E2 P plana con dato', v_owner, 9916) returning id into v_p_plain_field;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda E2 P plana con ambos', v_owner, 9917) returning id into v_p_plain_both;
  insert into public.part_state_transitions (from_state_id, to_state_id, created_by)
  select v_p_origin, t, v_owner
    from unnest(array[v_p_dest, v_p_dest_doc, v_p_dest_field, v_p_dest_both,
                      v_p_plain_doc, v_p_plain_field, v_p_plain_both]) t;
  insert into public.part_state_requirements (state_id, kind, wait_vehicle_state_id, is_blocking, created_by)
  select s, 'wait', v_vq, true, v_owner
    from unnest(array[v_p_dest, v_p_dest_doc, v_p_dest_field, v_p_dest_both]) s;
  select id into v_req_p from public.part_state_requirements where state_id = v_p_dest and kind = 'wait';
  insert into public.part_state_requirements (state_id, kind, document_type_id, is_blocking, created_by)
  select s, 'document', v_p_doc_type, true, v_owner
    from unnest(array[v_p_dest_doc, v_p_dest_both, v_p_plain_doc, v_p_plain_both]) s;
  insert into public.part_state_requirements (state_id, kind, field_key, is_blocking, created_by)
  select s, 'field', 'item.supplier', true, v_owner
    from unnest(array[v_p_dest_field, v_p_dest_both, v_p_plain_field, v_p_plain_both]) s;

  -- ═══════════════════════════════════════════════════════════════════════
  -- partMoves: un repuesto espera a SU vehículo
  -- Un proyecto vinculado por cada caso de «llegó» (los vehículos de la tabla de arriba,
  -- re-creados acá porque la tabla de arriba usó las claves para los repuestos).
  -- ═══════════════════════════════════════════════════════════════════════
  v_vh := jsonb_build_object(
    'llegó (con historial)',      pg_temp.mk_vehicle('E2 m1', v_vq, v_owner, v_tag),
    'pasó (en la fase)',          pg_temp.mk_vehicle('E2 m2', v_vq, v_owner, v_tag),
    'pasó (más adelante)',        pg_temp.mk_vehicle('E2 m3', v_vc, v_owner, v_tag),
    'pendiente',                  pg_temp.mk_vehicle('E2 m4', v_va, v_owner, v_tag),
    'terminó sin llegar (después)', pg_temp.mk_vehicle('E2 m5', v_ve, v_owner, v_tag),
    'terminó sin llegar (antes)', pg_temp.mk_vehicle('E2 m6', v_vf, v_owner, v_tag),
    'vehículo en la papelera',    pg_temp.mk_vehicle('E2 m7', v_va, v_owner, v_tag),
    'llegó y terminó',            pg_temp.mk_vehicle('E2 m8', v_ve, v_owner, v_tag));
  insert into public.vehicle_state_history (vehicle_id, from_state_id, to_state_id, changed_by, changed_at) values
    ((v_vh ->> 'llegó (con historial)')::uuid, null, v_va, v_owner, '2026-03-08 12:00:00+00'),
    ((v_vh ->> 'llegó (con historial)')::uuid, v_va, v_vq, v_owner, '2026-03-10 02:00:00+00'),
    ((v_vh ->> 'terminó sin llegar (después)')::uuid, null, v_va, v_owner, '2026-03-08 12:00:00+00'),
    ((v_vh ->> 'terminó sin llegar (después)')::uuid, v_va, v_ve, v_owner, '2026-03-09 12:00:00+00'),
    ((v_vh ->> 'llegó y terminó')::uuid, null, v_va, v_owner, '2026-03-08 12:00:00+00'),
    ((v_vh ->> 'llegó y terminó')::uuid, v_va, v_vq, v_owner, '2026-03-10 02:00:00+00'),
    ((v_vh ->> 'llegó y terminó')::uuid, v_vq, v_ve, v_owner, '2026-03-15 12:00:00+00');
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.trash_vehicles(
    jsonb_build_array(jsonb_build_object('origin', 'usa', 'id', (v_vh ->> 'vehículo en la papelera')::uuid)),
    'single', 'sonda de test/sql-parity/flow-waits-evaluation-probe.ts', true, null);
  reset role;
  perform set_config('request.jwt.claims', '', true);

  -- Un proyecto y un repuesto en el origen por vehículo; más el externo y la venta suelta.
  v_b_items := array[]::uuid[];
  for v_label in select jsonb_object_keys(v_vh) loop
    insert into public.part_projects (vehicle_id, vehicle_label, client_name, created_by)
    values ((v_vh ->> v_label)::uuid, 'Sonda E2 proyecto ' || v_label, 'Cliente E2', v_owner)
    returning id into v_prj;
    v_it := pg_temp.mk_item('E2 repuesto ' || v_label, v_prj, v_p_origin, v_owner);
    v_pm_states := v_pm_states || jsonb_build_object(v_label, v_it);
    v_b_items := v_b_items || v_it;
  end loop;
  insert into public.part_projects (vehicle_label, client_name, created_by)
  values ('Sonda E2 proyecto externo', 'Cliente E2', v_owner) returning id into v_pext;
  v_it := pg_temp.mk_item('E2 repuesto externo', v_pext, v_p_origin, v_owner);
  v_pm_states := v_pm_states || jsonb_build_object('proyecto externo', v_it);
  insert into public.part_projects (kind, vehicle_label, client_name, created_by)
  values ('loose_sale', 'Venta suelta', 'Cliente E2', v_owner) returning id into v_ploose;
  v_it := pg_temp.mk_item('E2 repuesto de venta suelta', v_ploose, v_p_origin, v_owner);
  v_pm_states := v_pm_states || jsonb_build_object('venta suelta', v_it);

  -- Cada repuesto intenta entrar a «P listo» (espera a «En patio», bloqueante).
  for v_label in select jsonb_object_keys(v_pm_states) loop
    v_pm := v_pm || jsonb_build_object(v_label, pg_temp.as_user(v_owner, format(
      'select public.change_part_item_state(%L::uuid, %L::uuid, %L)', v_pm_states ->> v_label, v_p_dest, 'sonda E2'), false));
  end loop;
  -- Nada se movió: cada repuesto sigue en su fase.
  v_pm_states := (
    select coalesce(jsonb_object_agg(k.key, (select ps.name from public.part_items i
                                              join public.part_states ps on ps.id = i.current_state_id
                                             where i.id = (k.value #>> '{}')::uuid)), '{}'::jsonb)
      from jsonb_each(v_pm_states) k);

  -- Los combinados: el repuesto del proyecto cuyo vehículo está PENDIENTE (frena la espera).
  v_it := (select i.id from public.part_items i where i.description = 'E2 repuesto pendiente');
  v_pm_combos := jsonb_build_object(
    'espera sola', pg_temp.as_user(v_owner, format(
      'select public.change_part_item_state(%L::uuid, %L::uuid)', v_it, v_p_dest), false),
    'espera y documento', pg_temp.as_user(v_owner, format(
      'select public.change_part_item_state(%L::uuid, %L::uuid)', v_it, v_p_dest_doc), false),
    'espera y dato', pg_temp.as_user(v_owner, format(
      'select public.change_part_item_state(%L::uuid, %L::uuid)', v_it, v_p_dest_field), false),
    'espera, documento y dato', pg_temp.as_user(v_owner, format(
      'select public.change_part_item_state(%L::uuid, %L::uuid)', v_it, v_p_dest_both), false),
    -- El repuesto cuyo vehículo SÍ llegó: sólo frenan el documento y el dato de siempre.
    'espera cumplida y documento', pg_temp.as_user(v_owner, format(
      'select public.change_part_item_state(%L::uuid, %L::uuid)',
      (select i.id from public.part_items i where i.description = 'E2 repuesto llegó (con historial)'), v_p_dest_doc), false),
    'espera cumplida, documento y dato', pg_temp.as_user(v_owner, format(
      'select public.change_part_item_state(%L::uuid, %L::uuid)',
      (select i.id from public.part_items i where i.description = 'E2 repuesto llegó (con historial)'), v_p_dest_both), false));

  -- Sin ninguna espera: los tres mensajes de siempre, byte a byte (partes).
  v_nw_p := jsonb_build_object(
    'documento', pg_temp.as_user(v_owner, format(
      'select public.change_part_item_state(%L::uuid, %L::uuid)', v_it, v_p_plain_doc), false),
    'dato', pg_temp.as_user(v_owner, format(
      'select public.change_part_item_state(%L::uuid, %L::uuid)', v_it, v_p_plain_field), false),
    'documento y dato', pg_temp.as_user(v_owner, format(
      'select public.change_part_item_state(%L::uuid, %L::uuid)', v_it, v_p_plain_both), false));

  -- Una espera que sólo avisa no frena.
  update public.part_state_requirements set is_blocking = false where id = v_req_p;
  v_res := pg_temp.as_user(v_owner, format(
    'select public.change_part_item_state(%L::uuid, %L::uuid)', v_it, v_p_dest), false);
  update public.part_state_requirements set is_blocking = true where id = v_req_p;

  -- El lote: un repuesto que llegó y otro pendiente, cada uno con su resultado.
  v_arr := array[
    (select i.id from public.part_items i where i.description = 'E2 repuesto llegó (con historial)'),
    v_it,
    (select i.id from public.part_items i where i.description = 'E2 repuesto externo')];
  v_bulk := pg_temp.rows_as(v_owner, format(
    'select (select i.description from public.part_items i where i.id = r.item_id) as item, r.ok, r.error_code, r.reason from public.change_part_items_state(%L::uuid[], %L::uuid, %L) r',
    v_arr, v_p_dest, 'sonda E2'));

  -- Después de que el vehículo llega, el mismo repuesto entra.
  insert into public.vehicle_state_history (vehicle_id, from_state_id, to_state_id, changed_by, changed_at)
  values ((v_vh ->> 'pendiente')::uuid, v_va, v_vq, v_owner, '2026-04-01 12:00:00+00');
  update public.vehicles set current_state_id = v_vq where id = (v_vh ->> 'pendiente')::uuid;
  v_out := v_out || jsonb_build_object('partMoves', jsonb_build_object(
    'byCase', v_pm,
    'itemStatesAfter', v_pm_states,
    'combos', v_pm_combos,
    'nonBlocking', v_res,
    'bulk', jsonb_build_object('rows', v_bulk, 'statesAfter', (
      select coalesce(jsonb_object_agg(i.description, ps.name), '{}'::jsonb)
        from public.part_items i join public.part_states ps on ps.id = i.current_state_id
       where i.id = any (v_arr))),
    'afterVehicleArrives', pg_temp.as_user(v_owner, format(
      'select public.change_part_item_state(%L::uuid, %L::uuid)', v_it, v_p_dest), false)));
  -- El vehículo vuelve a su sitio para lo que sigue.
  delete from public.vehicle_state_history
   where vehicle_id = (v_vh ->> 'pendiente')::uuid and changed_at = '2026-04-01 12:00:00+00';
  update public.vehicles set current_state_id = v_va where id = (v_vh ->> 'pendiente')::uuid;

  -- ═══════════════════════════════════════════════════════════════════════
  -- vehicleMoves: un vehículo espera a SUS repuestos (§3.4)
  -- ═══════════════════════════════════════════════════════════════════════
  v_w0 := pg_temp.mk_vehicle('E2 w0', v_v_origin, v_owner, v_tag);   -- sin proyecto
  v_w1 := pg_temp.mk_vehicle('E2 w1', v_v_origin, v_owner, v_tag);   -- proyecto cerrado
  v_w2 := pg_temp.mk_vehicle('E2 w2', v_v_origin, v_owner, v_tag);   -- sólo sobrantes
  v_w3 := pg_temp.mk_vehicle('E2 w3', v_v_origin, v_owner, v_tag);   -- llegó, pasó, pendiente
  v_w4 := pg_temp.mk_vehicle('E2 w4', v_v_origin, v_owner, v_tag);   -- llegó, pendiente, perdido
  v_w5 := pg_temp.mk_vehicle('E2 w5', v_v_origin, v_owner, v_tag);   -- llegó y perdido (nada pendiente)
  v_w6 := pg_temp.mk_vehicle('E2 w6', v_v_origin, v_owner, v_tag);   -- proyecto sin repuestos
  v_w7 := pg_temp.mk_vehicle('E2 w7', v_v_origin, v_owner, v_tag);   -- todos llegaron
  insert into public.part_projects (vehicle_id, vehicle_label, client_name, closed_at, created_by)
  values (v_w1, 'Sonda E2 pw1', 'Cliente E2', '2026-03-30 12:00:00+00', v_owner) returning id into v_pw1;
  insert into public.part_projects (vehicle_id, vehicle_label, client_name, created_by)
  values (v_w2, 'Sonda E2 pw2', 'Cliente E2', v_owner) returning id into v_pw2;
  insert into public.part_projects (vehicle_id, vehicle_label, client_name, created_by)
  values (v_w3, 'Sonda E2 pw3', 'Cliente E2', v_owner) returning id into v_pw3;
  insert into public.part_projects (vehicle_id, vehicle_label, client_name, created_by)
  values (v_w4, 'Sonda E2 pw4', 'Cliente E2', v_owner) returning id into v_pw4;
  insert into public.part_projects (vehicle_id, vehicle_label, client_name, created_by)
  values (v_w5, 'Sonda E2 pw5', 'Cliente E2', v_owner) returning id into v_pw5;
  insert into public.part_projects (vehicle_id, vehicle_label, client_name, created_by)
  values (v_w6, 'Sonda E2 pw6', 'Cliente E2', v_owner) returning id into v_pw6;
  insert into public.part_projects (vehicle_id, vehicle_label, client_name, created_by)
  values (v_w7, 'Sonda E2 pw7', 'Cliente E2', v_owner) returning id into v_pw7;

  -- pw1: cerrado, con un repuesto pendiente (no cuenta).
  perform pg_temp.mk_item('E2 w1 pendiente', v_pw1, v_pa, v_owner);
  -- pw2: un repuesto pendiente pero SOBRANTE (stock: no cuenta). La marca se escribe directo;
  -- el CHECK exige una nota.
  v_it := pg_temp.mk_item('E2 w2 sobrante', v_pw2, v_pa, v_owner);
  update public.part_items set surplus_at = '2026-03-25 12:00:00+00', surplus_note = 'sonda' where id = v_it;
  -- pw3: llegó (historial), pasó (más adelante, sin historial), pendiente.
  v_it := pg_temp.mk_item('E2 w3 llegó', v_pw3, v_pc, v_owner);
  insert into public.part_item_state_history (item_id, from_state_id, to_state_id, changed_by, changed_at) values
    (v_it, v_pa, v_pq, v_owner, '2026-03-10 02:00:00+00'), (v_it, v_pq, v_pc, v_owner, '2026-03-12 12:00:00+00');
  perform pg_temp.mk_item('E2 w3 pasó', v_pw3, v_pc, v_owner);
  v_i3_pending := pg_temp.mk_item('E2 w3 pendiente', v_pw3, v_pa, v_owner);
  -- pw4: llegó, pendiente, perdido (terminó en una final sin pasar por «Instalado»).
  v_it := pg_temp.mk_item('E2 w4 llegó', v_pw4, v_pq, v_owner);
  insert into public.part_item_state_history (item_id, from_state_id, to_state_id, changed_by, changed_at)
  values (v_it, v_pa, v_pq, v_owner, '2026-03-10 02:00:00+00');
  perform pg_temp.mk_item('E2 w4 pendiente', v_pw4, v_pa, v_owner);
  v_it := pg_temp.mk_item('E2 w4 perdido', v_pw4, v_pe, v_owner);
  insert into public.part_item_state_history (item_id, from_state_id, to_state_id, changed_by, changed_at)
  values (v_it, v_pa, v_pe, v_owner, '2026-03-09 12:00:00+00');
  -- pw5: llegó y perdido: nada pendiente.
  v_it := pg_temp.mk_item('E2 w5 llegó', v_pw5, v_pq, v_owner);
  insert into public.part_item_state_history (item_id, from_state_id, to_state_id, changed_by, changed_at)
  values (v_it, v_pa, v_pq, v_owner, '2026-03-10 02:00:00+00');
  v_it := pg_temp.mk_item('E2 w5 perdido', v_pw5, v_pe, v_owner);
  insert into public.part_item_state_history (item_id, from_state_id, to_state_id, changed_by, changed_at)
  values (v_it, v_pa, v_pe, v_owner, '2026-03-09 12:00:00+00');
  -- pw7: todos llegaron (uno con historial, uno pasó).
  v_it := pg_temp.mk_item('E2 w7 llegó', v_pw7, v_pq, v_owner);
  insert into public.part_item_state_history (item_id, from_state_id, to_state_id, changed_by, changed_at)
  values (v_it, v_pa, v_pq, v_owner, '2026-03-10 02:00:00+00');
  perform pg_temp.mk_item('E2 w7 pasó', v_pw7, v_pc, v_owner);

  v_vh := jsonb_build_object(
    'sin proyecto', v_w0, 'proyecto cerrado', v_w1, 'sólo sobrantes', v_w2,
    'llegó, pasó, pendiente', v_w3, 'llegó, pendiente, perdido', v_w4,
    'llegó y perdido', v_w5, 'proyecto sin repuestos', v_w6, 'todos llegaron', v_w7);
  v_hist_before := (select count(*) from public.vehicle_state_history where vehicle_id = v_w3);
  for v_label in select jsonb_object_keys(v_vh) loop
    v_vm := v_vm || jsonb_build_object(v_label, pg_temp.as_user(v_owner, format(
      'select public.change_vehicle_state(%L::uuid, %L::uuid, %L)', v_vh ->> v_label, v_v_dest, 'sonda E2'), false));
  end loop;

  v_vm_combos := jsonb_build_object(
    'espera y documento', pg_temp.as_user(v_owner, format(
      'select public.change_vehicle_state(%L::uuid, %L::uuid)', v_w3, v_v_dest_doc), false),
    'espera y dato', pg_temp.as_user(v_owner, format(
      'select public.change_vehicle_state(%L::uuid, %L::uuid)', v_w3, v_v_dest_field), false),
    'espera, documento y dato', pg_temp.as_user(v_owner, format(
      'select public.change_vehicle_state(%L::uuid, %L::uuid)', v_w3, v_v_dest_both), false),
    -- Con la espera cumplida frenan sólo el documento y el dato de siempre.
    'espera cumplida y documento', pg_temp.as_user(v_owner, format(
      'select public.change_vehicle_state(%L::uuid, %L::uuid)', v_w7, v_v_dest_doc), false),
    'espera cumplida, documento y dato', pg_temp.as_user(v_owner, format(
      'select public.change_vehicle_state(%L::uuid, %L::uuid)', v_w7, v_v_dest_both), false));

  v_out := v_out || jsonb_build_object('vehicleMoves', jsonb_build_object(
    'byCase', v_vm,
    'stateAfterBlocked', (select vs.name from public.vehicles v
                            join public.vehicle_states vs on vs.id = v.current_state_id where v.id = v_w3),
    'historyRowsAfterBlocked', (select count(*) from public.vehicle_state_history where vehicle_id = v_w3) - v_hist_before,
    'combos', v_vm_combos,
    -- Dueño y admin traen la clave de R2 (logistics.state.transition.any): frenan igual.
    'admin', pg_temp.as_user(v_admin, format(
      'select public.change_vehicle_state(%L::uuid, %L::uuid)', v_w3, v_v_dest), false),
    'owner', pg_temp.as_user(v_owner, format(
      'select public.change_vehicle_state(%L::uuid, %L::uuid)', v_w3, v_v_dest), false),
    -- Un asesor choca antes con el gate de rol: la espera no se mira.
    'advisorRoleGate', pg_temp.as_user(v_adv_none, format(
      'select public.change_vehicle_state(%L::uuid, %L::uuid)', v_w3, v_v_dest), false)));

  -- Una espera que sólo avisa no frena; y cuando llegan los repuestos, entra.
  update public.vehicle_state_requirements set is_blocking = false where id = v_req_v;
  v_out := jsonb_set(v_out, '{vehicleMoves,nonBlocking}', pg_temp.as_user(v_owner, format(
    'select public.change_vehicle_state(%L::uuid, %L::uuid)', v_w3, v_v_dest), false));
  update public.vehicle_state_requirements set is_blocking = true where id = v_req_v;
  insert into public.part_item_state_history (item_id, from_state_id, to_state_id, changed_by, changed_at)
  values (v_i3_pending, v_pa, v_pq, v_owner, '2026-04-01 12:00:00+00');
  update public.part_items set current_state_id = v_pq where id = v_i3_pending;
  v_out := jsonb_set(v_out, '{vehicleMoves,afterPartsArrive}', pg_temp.as_user(v_owner, format(
    'select public.change_vehicle_state(%L::uuid, %L::uuid)', v_w3, v_v_dest), false));
  v_n := pg_temp.n_as(v_owner, format(
    'select coalesce(max(blocked_count), 0) from public.logistics_chain_summary(false) where state_id = %L', v_v_origin));
  delete from public.part_item_state_history where item_id = v_i3_pending and changed_at = '2026-04-01 12:00:00+00';
  update public.part_items set current_state_id = v_pa where id = v_i3_pending;

  -- ═══════════════════════════════════════════════════════════════════════
  -- preview: lo que la base dice ANTES de mover (el selector de fase de la ficha USA)
  -- ═══════════════════════════════════════════════════════════════════════
  v_pv_audit := (select count(*) from public.audit_logs);
  v_pv_hist := (select count(*) from public.vehicle_state_history);
  v_pv := jsonb_build_object(
    'espera', pg_temp.preview_case(v_owner, v_w3, v_v_dest),
    'espera y documento', pg_temp.preview_case(v_owner, v_w3, v_v_dest_doc),
    'espera y dato', pg_temp.preview_case(v_owner, v_w3, v_v_dest_field),
    'espera, documento y dato', pg_temp.preview_case(v_owner, v_w3, v_v_dest_both),
    'espera cumplida y documento', pg_temp.preview_case(v_owner, v_w7, v_v_dest_doc),
    'espera cumplida, documento y dato', pg_temp.preview_case(v_owner, v_w7, v_v_dest_both),
    'sin esperas: documento', pg_temp.preview_case(v_owner, v_w3, v_v_plain_doc),
    'sin esperas: dato', pg_temp.preview_case(v_owner, v_w3, v_v_plain_field),
    'sin esperas: documento y dato', pg_temp.preview_case(v_owner, v_w3, v_v_plain_both),
    'con la espera cumplida (no aplica): habría pasado', pg_temp.preview_case(v_owner, v_w0, v_v_dest),
    'sin transición', pg_temp.preview_case(v_owner, v_w3, v_vq),
    'la fase no existe', pg_temp.preview_case(v_owner, v_w3, v_nil),
    'el vehículo no existe', pg_temp.preview_case(v_owner, v_nil, v_v_dest),
    'admin (con la clave de R2)', pg_temp.preview_case(v_admin, v_w3, v_v_dest),
    -- Un asesor sin permiso de rol: el gate manda y no se entera de lo que frena.
    'asesor sin el rol', pg_temp.preview_case(v_adv_none, v_w3, v_v_dest));
  -- Varias fases en una llamada: un mensaje por fase, en el orden pedido.
  v_pv_batch := (
    select coalesce(jsonb_agg(jsonb_build_object('toName', vs.name, 'message', to_jsonb(r.message))
                              order by array_position(array[v_v_dest, v_v_dest_doc, v_v_plain_doc, v_vq], r.to_state_id)),
                    '[]'::jsonb)
      from jsonb_array_elements(pg_temp.rows_as(v_owner, format(
        'select to_state_id, message from public.preview_vehicle_state_changes(%L::uuid, array[%L, %L, %L, %L]::uuid[])',
        v_w3, v_v_dest, v_v_dest_doc, v_v_plain_doc, v_vq))) x
      cross join lateral (select (x ->> 'to_state_id')::uuid as to_state_id, x ->> 'message' as message) r
      join public.vehicle_states vs on vs.id = r.to_state_id);
  -- Nada se escribió: ni auditoría ni historial, el vehículo sigue donde estaba, y la
  -- transacción volvió a su modo (un UPDATE posterior anda).
  v_pv_audit := (select count(*) from public.audit_logs) - v_pv_audit;
  v_pv_hist := (select count(*) from public.vehicle_state_history) - v_pv_hist;
  v_pv_ok := false;
  begin
    update public.vehicles set updated_by = v_owner where id = v_w0;
    v_pv_ok := true;
  exception when others then
    v_pv_ok := false;
  end;
  v_out := v_out || jsonb_build_object('preview', jsonb_build_object(
    'cases', v_pv,
    'batch', v_pv_batch,
    'noWrites', jsonb_build_object(
      'auditRows', v_pv_audit,
      'historyRows', v_pv_hist,
      'vehicleState', (select vs.name from public.vehicles v join public.vehicle_states vs on vs.id = v.current_state_id where v.id = v_w0),
      'transactionReadOnly', current_setting('transaction_read_only'),
      'writeAfterwards', v_pv_ok),
    'nullArray', jsonb_array_length(pg_temp.rows_as(v_owner, format(
      'select * from public.preview_vehicle_state_changes(%L::uuid, null)', v_w3))),
    'structure', jsonb_build_object(
      'anonExecute', has_function_privilege('anon', 'public.preview_vehicle_state_changes(uuid, uuid[])', 'execute'),
      'authenticatedExecute', has_function_privilege('authenticated', 'public.preview_vehicle_state_changes(uuid, uuid[])', 'execute'),
      'invoker', (select not p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                   where n.nspname = 'public' and p.proname = 'preview_vehicle_state_changes'))));

  -- ═══════════════════════════════════════════════════════════════════════
  -- noWaits: SIN esperas los mensajes de siempre, byte a byte (USA)
  -- ═══════════════════════════════════════════════════════════════════════
  v_nw_v := jsonb_build_object(
    'documento', pg_temp.as_user(v_owner, format(
      'select public.change_vehicle_state(%L::uuid, %L::uuid)', v_w3, v_v_plain_doc), false),
    'dato', pg_temp.as_user(v_owner, format(
      'select public.change_vehicle_state(%L::uuid, %L::uuid)', v_w3, v_v_plain_field), false),
    'documento y dato', pg_temp.as_user(v_owner, format(
      'select public.change_vehicle_state(%L::uuid, %L::uuid)', v_w3, v_v_plain_both), false));
  v_out := v_out || jsonb_build_object('noWaits', jsonb_build_object('vehicle', v_nw_v, 'part', v_nw_p));

  -- ═══════════════════════════════════════════════════════════════════════
  -- readers: la cadena, la bandeja, vehicle_waits y part_project_waits
  -- ═══════════════════════════════════════════════════════════════════════
  -- La cadena: los vehículos de «V origen» con una espera sin cumplir son w3 y w4.
  v_n2 := pg_temp.n_as(v_owner, format(
    'select coalesce(max(blocked_count), 0) from public.logistics_chain_summary(false) where state_id = %L', v_v_origin));
  update public.vehicle_state_requirements set is_blocking = false where id = v_req_v;
  v_rd := jsonb_build_object('chainBlocked', jsonb_build_object(
    'withWait', v_n2,
    'nonBlocking', pg_temp.n_as(v_owner, format(
    'select coalesce(max(blocked_count), 0) from public.logistics_chain_summary(false) where state_id = %L', v_v_origin)),
    -- Cuando llegaron los repuestos de w3 (medido arriba), w3 deja de estar bloqueado.
    'afterArrive', v_n));
  update public.vehicle_state_requirements set is_blocking = true where id = v_req_v;

  -- La bandeja: lo que dice cada vehículo del origen.
  v_rd := v_rd || jsonb_build_object('inbox', (
    select coalesce(jsonb_object_agg(x ->> 'name', jsonb_build_object(
             'isBlocked', x -> 'is_blocked', 'missing', x -> 'missing')), '{}'::jsonb)
      from jsonb_array_elements(pg_temp.rows_as(v_owner, format(
        'select f.name, f.is_blocked, to_jsonb(f.missing_blocking_docs) as missing from public.logistics_inbox_facts(false, current_date, 3) f where f.state_id = %L and f.name like ''E2 w%%''',
        v_v_origin))) x));

  -- vehicle_waits, como el dueño: por vehículo, lo que devuelve.
  v_arr := array[v_w0, v_w1, v_w2, v_w3, v_w4, v_w5, v_w6, v_w7];
  v_waits_sql := format(
    'select v.name as vehicle, vs.name as phase, w.wait_state_name, w.is_blocking, w.total, w.arrived, w.ended, w.pending, w.label from public.vehicle_waits(%L::uuid[]) w join public.vehicles v on v.id = w.vehicle_id join public.vehicle_states vs on vs.id = w.state_id where w.state_id = %L',
    v_arr, v_v_dest);
  v_vw_owner := pg_temp.rows_as(v_owner, v_waits_sql);

  -- Un asesor sin acceso al vehículo: ninguna fila. Y el gate de la cuenta sin gate adentro.
  v_gate := jsonb_build_object(
    'advisorWithoutAccess', jsonb_array_length(pg_temp.rows_as(v_adv_none, v_waits_sql)),
    'countAsOwner', pg_temp.rows_as(v_owner, format(
      'select applies, total, arrived, ended, pending from public._vehicle_parts_wait(%L::uuid, %L::uuid)', v_w3, v_pq)),
    'countAsAdvisorWithoutAccess', pg_temp.rows_as(v_adv_none, format(
      'select applies from public._vehicle_parts_wait(%L::uuid, %L::uuid)', v_w3, v_pq)),
    'factsAuthenticatedExecute', has_function_privilege('authenticated',
      'public._vehicle_parts_wait_facts(uuid, uuid)', 'execute'));

  -- Un admin SIN parts.project.read: no lee repuestos, y aun así la cadena cuenta la espera y
  -- vehicle_waits le da los números (y nada más: ningún nombre ni descripción de repuesto).
  select r.id into v_admin_role from public.roles r where r.key = 'admin';
  delete from public.role_permissions where role_id = v_admin_role and permission_key = 'parts.project.read';
  v_rd := v_rd || jsonb_build_object(
    'chainBlockedAdminWithoutPartsRead', jsonb_build_object(
      'adminReadsItems', pg_temp.n_as(v_admin, 'select count(*) from public.part_items'),
      'blocked', pg_temp.n_as(v_admin, format(
        'select coalesce(max(blocked_count), 0) from public.logistics_chain_summary(false) where state_id = %L', v_v_origin))));
  v_vw_admin := pg_temp.rows_as(v_admin, v_waits_sql);
  insert into public.role_permissions (role_id, permission_key) values (v_admin_role, 'parts.project.read');

  -- La bandera de bloqueo se ve, y los bordes del arreglo.
  update public.vehicle_state_requirements set is_blocking = false where id = v_req_v;
  v_nb := pg_temp.rows_as(v_owner, format(
    'select v.name as vehicle, w.is_blocking from public.vehicle_waits(%L::uuid[]) w join public.vehicles v on v.id = w.vehicle_id where w.state_id = %L', array[v_w3], v_v_dest));
  update public.vehicle_state_requirements set is_blocking = true where id = v_req_v;
  v_rd := v_rd || jsonb_build_object('vehicleWaits', jsonb_build_object(
    'owner', v_vw_owner,
    'adminWithoutPartsRead', v_vw_admin,
    'gate', v_gate,
    'nonBlockingFlag', v_nb,
    'emptyArray', jsonb_array_length(pg_temp.rows_as(v_owner, 'select * from public.vehicle_waits(array[]::uuid[])')),
    'nullArray', jsonb_array_length(pg_temp.rows_as(v_owner, 'select * from public.vehicle_waits(null)')),
    'subset', (select coalesce(jsonb_agg(x ->> 'vehicle' order by x ->> 'vehicle'), '[]'::jsonb)
                 from jsonb_array_elements(pg_temp.rows_as(v_owner, format(
                   'select v.name as vehicle from public.vehicle_waits(%L::uuid[]) w join public.vehicles v on v.id = w.vehicle_id where w.state_id = %L', array[v_w3, v_w7], v_v_dest))) x)));

  -- part_project_waits: los proyectos de las esperas de un repuesto a su vehículo.
  v_pw_sql := format(
    'select p.vehicle_label as project, w.wait_state_name, w.is_blocking, w.status, w.ended_in, w.label from public.part_project_waits(%L::uuid[]) w join public.part_projects p on p.id = w.project_id where w.state_id = %L',
    (select array_agg(p.id) from public.part_projects p
      where p.vehicle_label like 'Sonda E2 proyecto %' and p.vehicle_label <> 'Sonda E2 proyecto de la tabla'),
    v_p_dest);
  v_rd := v_rd || jsonb_build_object('partProjectWaits', jsonb_build_object(
    'owner', pg_temp.rows_as(v_owner, v_pw_sql),
    'advisorWithPartsRead', pg_temp.rows_as(v_adv_read, v_pw_sql),
    'advisorWithoutKey', jsonb_array_length(pg_temp.rows_as(v_adv_none, v_pw_sql)),
    'subset', (select coalesce(jsonb_agg(x ->> 'project' order by x ->> 'project'), '[]'::jsonb)
                 from jsonb_array_elements(pg_temp.rows_as(v_owner, format(
                   'select p.vehicle_label as project from public.part_project_waits(%L::uuid[]) w join public.part_projects p on p.id = w.project_id where w.state_id = %L',
                   (select array_agg(p.id) from public.part_projects p
                     where p.vehicle_label in ('Sonda E2 proyecto pendiente', 'Sonda E2 proyecto externo')),
                   v_p_dest))) x),
    'nullArray', jsonb_array_length(pg_temp.rows_as(v_owner, 'select * from public.part_project_waits(null)'))));

  v_out := v_out || jsonb_build_object('readers', v_rd);

  -- ═══════════════════════════════════════════════════════════════════════
  -- estructura: el ACL de cada función
  -- ═══════════════════════════════════════════════════════════════════════
  v_out := v_out || jsonb_build_object('structure', (
    select jsonb_object_agg(f.name, jsonb_build_object(
             'anonExecute', has_function_privilege('anon', f.oid, 'execute'),
             'authenticatedExecute', has_function_privilege('authenticated', f.oid, 'execute'),
             'securityDefiner', f.prosecdef))
      from (
        select p.proname as name, p.oid, p.prosecdef
          from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public'
           and p.proname in ('_vehicle_reached_state', '_part_item_reached_state', '_project_vehicle_wait',
                             '_vehicle_parts_wait_facts', '_vehicle_parts_wait', 'vehicle_waits',
                             'part_project_waits', '_parts_wait_label', '_vehicle_wait_label',
                             'preview_vehicle_state_changes')
      ) f));

  insert into _sonda_e2 (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_e2;

rollback;
`
}

export function parseFlowWaitsEvaluationProbe(
  raw: string,
): FlowWaitsEvaluationProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de la evaluación de las esperas (E2) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as FlowWaitsEvaluationProbeSnapshot
}
