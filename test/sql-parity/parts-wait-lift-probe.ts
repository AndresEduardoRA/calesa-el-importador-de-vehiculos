/**
 * Sonda de COMPORTAMIENTO de H10 (docs/auditoria-coherencia.md; migración 20261005180000): una espera que
 * se apaga desde el otro flujo. Hermana de `china-parts-probe.ts` (C6) y `flow-waits-evaluation-probe.ts`
 * (E2): corre dentro de un `BEGIN … ROLLBACK` desde `pnpm gen:sql-snapshot`, y al snapshot llegan SQLSTATE,
 * mensajes, nombres y conteos de fixtures de nombre fijo, nunca uuids ni `now()`, así que
 * `snapshot-freshness` la puede regenerar y comparar byte a byte.
 *
 * ACTORES. El owner del seed y cuatro asesores a los que se les da un rol ADITIVO temporal:
 *   a_write   parts.project.read + parts.project.write   cierra proyectos y pasa repuestos a stock
 *   a_read    parts.project.read                         mira, no escribe
 *   a_none    (nada)                                     no ve repuestos ni logística
 *   a_china   china.unit.read                            ve China, no ve repuestos
 *
 * QUÉ MIDE (en `facts` y `cases`; `cases` guarda {sqlstate, message}, con null = sin error)
 *
 *   preview*           `part_wait_lift_preview`: qué dejaría sin frenar CERRAR el proyecto o pasar a stock un
 *                      repuesto; con y sin un repuesto de por medio; sus gates (parts.project.read, anon) y
 *                      el repuesto de otro proyecto
 *   usaClose*,         CERRAR el proyecto de un vehículo / de una unidad que espera: la fila de la bitácora
 *   chinaClose*        (quién, causa, la fase que la llevaba, la esperada y los números de ANTES), que el
 *                      historial de fases NO cambia (es el reloj de la fase) y que la espera sigue sin
 *                      cambiar de veredicto: antes del cierre la RPC de cambio de fase rechaza, después pasa
 *   usaStock*,         PASAR A STOCK: sólo el repuesto que faltaba ÚNICAMENTE levanta la espera y se
 *   chinaStock*        registra; uno que ya llegó, o uno de varios pendientes, no
 *   noRow*             lo que NO escribe fila: una fase final, una espera que sólo avisa, reabrir
 *   status*            `vehicle_wait_status` / `china_unit_wait_status`: frena, no aplica con su motivo
 *                      (cerrado, todo a stock, sin proyecto, sin repuestos) y quién y cuándo, y d7
 *   trash*             el atajo en el otro sentido: mandar el vehículo a la papelera, su vista previa, su fila
 *   gates              quién lee qué, y que anon no ejecuta nada
 *   functions,         el ACL de cada función y los tres triggers
 *   triggers
 */

export interface Outcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
}

export interface PartsWaitLiftProbeSnapshot {
  cases: Record<string, Outcome>
  facts: Record<string, unknown>
}

export function partsWaitLiftProbeSql(): string {
  return `
begin;

create temp table _sonda_h10 (payload jsonb) on commit drop;
create temp table _ctx (k text primary key, v text) on commit drop;
insert into _sonda_h10 (payload) values ('{"cases": {}, "facts": {}}'::jsonb);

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

-- Lo mismo con un rol de la base sin claims (anon).
create function pg_temp.as_role(p_role text, p_sql text) returns jsonb
language plpgsql as $f$
declare
  v_state text;
  v_msg   text;
begin
  begin
    execute format('set local role %I', p_role);
    execute p_sql;
    raise exception 'sonda rollback' using errcode = 'RB000';
  exception
    when sqlstate 'RB000' then null;
    when others then
      v_state := sqlstate;
      v_msg   := sqlerrm;
  end;
  execute 'reset role';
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
    raise exception 'Fixture de la sonda H10 falló (%): % — %', p_sql, v_res->>'sqlstate', v_res->>'message';
  end if;
end
$f$;

-- Las filas de un select como p_uid, como arreglo jsonb ORDENADO por su texto (o {error, message}).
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

create function pg_temp.setid(p_k text, p_v uuid) returns uuid
language plpgsql as $f$
begin
  insert into _ctx (k, v) values (p_k, p_v::text) on conflict (k) do update set v = excluded.v;
  return p_v;
end
$f$;

create function pg_temp.id(p_k text) returns uuid
language plpgsql as $f$
declare
  v_v text;
begin
  select v into v_v from _ctx where k = p_k;
  if v_v is null then
    raise exception 'La sonda H10 no tiene guardado el id «%»', p_k;
  end if;
  return v_v::uuid;
end
$f$;

create function pg_temp.put_case(p_key text, p_outcome jsonb) returns void
language sql as $f$
  update _sonda_h10 set payload = jsonb_set(payload, array['cases', p_key], p_outcome, true)
$f$;

create function pg_temp.put_fact(p_key text, p_val jsonb) returns void
language sql as $f$
  update _sonda_h10 set payload = jsonb_set(payload, array['facts', p_key], coalesce(p_val, 'null'::jsonb), true)
$f$;

-- Una unidad China, un vehículo, un proyecto y un repuesto (como postgres), con nombres fijos.
create function pg_temp.mk_unit(p_label text, p_state uuid, p_actor uuid) returns uuid
language plpgsql as $f$
declare v_id uuid;
begin
  insert into public.china_units (model_label, client_name, current_state_id, created_by)
  values (p_label, 'Cliente H10', p_state, p_actor) returning id into v_id;
  return v_id;
end
$f$;

create function pg_temp.mk_vehicle(p_label text, p_state uuid, p_actor uuid) returns uuid
language plpgsql as $f$
declare v_id uuid;
begin
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('H10-' || p_label, 'Sonda H10 ' || p_label, 'X', 'Y', p_actor, p_actor, p_state)
  returning id into v_id;
  return v_id;
end
$f$;

create function pg_temp.mk_project(p_label text, p_vehicle uuid, p_unit uuid, p_actor uuid) returns uuid
language plpgsql as $f$
declare v_id uuid;
begin
  insert into public.part_projects (vehicle_label, client_name, vehicle_id, china_unit_id, created_by)
  values (p_label, 'Cliente H10', p_vehicle, p_unit, p_actor) returning id into v_id;
  return v_id;
end
$f$;

create function pg_temp.mk_item(p_label text, p_project uuid, p_state uuid, p_actor uuid) returns uuid
language plpgsql as $f$
declare v_id uuid;
begin
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (p_project, p_label, p_state, p_actor) returning id into v_id;
  return v_id;
end
$f$;

-- Las filas de bitácora de una entidad, ya reducidas a lo que se compara (sin ids, sin fechas).
create function pg_temp.lift_rows(p_target uuid) returns jsonb
language sql as $f$
  select coalesce(jsonb_agg(jsonb_build_object(
           'table', a.target_table,
           'cause', a.new_data ->> 'cause',
           'label', a.new_data ->> 'label',
           'waits', a.new_data -> 'waits',
           'actor', a.actor_id is not null,
           'actorIs', (select p.full_name from public.profiles p where p.id = a.actor_id),
           'note', a.new_data ->> 'note',
           'hasItem', a.new_data ? 'item_id',
           'hasClosedAt', a.new_data ? 'closed_at',
           'projectOk', (a.new_data ->> 'project_id') is not null) order by a.id), '[]'::jsonb)
    from public.audit_logs a
   where a.action = 'flow_wait_lifted' and a.target_id = p_target
$f$;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- Los actores
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
do $sonda$
declare
  v_owner    uuid;
  v_advisors uuid[];
  v_r uuid;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by email limit 1;
  select array_agg(id order by email) into v_advisors from (
    select id, email from public.profiles
     where role = 'advisor' and is_active and not is_blocked order by email limit 4) a;
  if v_owner is null or coalesce(cardinality(v_advisors), 0) < 4 then
    raise exception 'La sonda H10 necesita un owner y cuatro asesores activos en el seed.';
  end if;
  perform pg_temp.setid('owner', v_owner);

  insert into public.roles (key, name, is_system, sort_order) values ('sonda_h10_write', 'Sonda H10 escribir', false, 940) returning id into v_r;
  insert into public.role_permissions (role_id, permission_key) values (v_r, 'parts.project.read'), (v_r, 'parts.project.write');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_advisors[1], v_r, false);

  insert into public.roles (key, name, is_system, sort_order) values ('sonda_h10_read', 'Sonda H10 leer', false, 941) returning id into v_r;
  insert into public.role_permissions (role_id, permission_key) values (v_r, 'parts.project.read');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_advisors[2], v_r, false);

  insert into public.roles (key, name, is_system, sort_order) values ('sonda_h10_china', 'Sonda H10 China', false, 942) returning id into v_r;
  insert into public.role_permissions (role_id, permission_key) values (v_r, 'china.unit.read');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_advisors[4], v_r, false);

  perform pg_temp.setid('a_write', v_advisors[1]);
  perform pg_temp.setid('a_read',  v_advisors[2]);
  perform pg_temp.setid('a_none',  v_advisors[3]);
  perform pg_temp.setid('a_china', v_advisors[4]);
  perform pg_temp.put_fact('actorNames', jsonb_build_object(
    'a_write', (select full_name from public.profiles where id = v_advisors[1])));
end
$sonda$;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- Los tres flujos y sus esperas
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
do $sonda$
declare
  v_owner uuid := pg_temp.id('owner');
  v_id uuid;
begin
  -- USA: antes (A) < Instalado-espera (Q) < aviso (N) ; final (F).
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_initial)
  values ('Sonda H10 V antes', '{owner,admin}', v_owner, 9800, true) returning id into v_id;
  perform pg_temp.setid('v_a', v_id);
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda H10 Chapería finalizada', '{owner,admin}', v_owner, 9801) returning id into v_id;
  perform pg_temp.setid('v_q', v_id);
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda H10 V avisa', '{owner,admin}', v_owner, 9802) returning id into v_id;
  perform pg_temp.setid('v_n', v_id);
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_final)
  values ('Sonda H10 V final', '{owner,admin}', v_owner, 9803, true) returning id into v_id;
  perform pg_temp.setid('v_f', v_id);
  insert into public.vehicle_state_transitions (from_state_id, to_state_id, allowed_roles, created_by) values
    (pg_temp.id('v_a'), pg_temp.id('v_q'), null, v_owner),
    (pg_temp.id('v_a'), pg_temp.id('v_n'), null, v_owner);

  -- China.
  insert into public.china_unit_states (name, created_by, sort_order, is_initial)
  values ('Sonda H10 C antes', v_owner, 9800, true) returning id into v_id;
  perform pg_temp.setid('c_a', v_id);
  insert into public.china_unit_states (name, created_by, sort_order)
  values ('Sonda H10 Nacionalización', v_owner, 9801) returning id into v_id;
  perform pg_temp.setid('c_q', v_id);
  insert into public.china_unit_states (name, created_by, sort_order, is_final)
  values ('Sonda H10 C final', v_owner, 9803, true) returning id into v_id;
  perform pg_temp.setid('c_f', v_id);
  insert into public.china_unit_state_transitions (from_state_id, to_state_id, created_by) values
    (pg_temp.id('c_a'), pg_temp.id('c_q'), v_owner);

  -- Repuestos: antes (P antes) < Instalado ; «Listo» espera al vehículo en Chapería.
  insert into public.part_states (name, created_by, sort_order, is_initial)
  values ('Sonda H10 P antes', v_owner, 9800, true) returning id into v_id;
  perform pg_temp.setid('p_a', v_id);
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda H10 Instalado', v_owner, 9801) returning id into v_id;
  perform pg_temp.setid('p_q', v_id);
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda H10 Listo', v_owner, 9810) returning id into v_id;
  perform pg_temp.setid('p_w', v_id);
  insert into public.part_state_transitions (from_state_id, to_state_id, created_by) values
    (pg_temp.id('p_a'), pg_temp.id('p_q'), v_owner),
    (pg_temp.id('p_a'), pg_temp.id('p_w'), v_owner);

  -- Las esperas: «Chapería finalizada» (USA) y «Nacionalización» (China) esperan, bloqueando, a «Instalado»;
  -- «V avisa» espera sin bloquear; el repuesto «Listo» espera, bloqueando, al vehículo en «Chapería».
  insert into public.vehicle_state_requirements (state_id, kind, wait_part_state_id, is_blocking, created_by) values
    (pg_temp.id('v_q'), 'wait', pg_temp.id('p_q'), true, v_owner),
    (pg_temp.id('v_n'), 'wait', pg_temp.id('p_q'), false, v_owner);
  insert into public.china_unit_state_requirements (state_id, kind, wait_part_state_id, is_blocking, created_by) values
    (pg_temp.id('c_q'), 'wait', pg_temp.id('p_q'), true, v_owner);
  insert into public.part_state_requirements (state_id, kind, wait_vehicle_state_id, is_blocking, created_by) values
    (pg_temp.id('p_w'), 'wait', pg_temp.id('v_q'), true, v_owner);
end
$sonda$;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- Las entidades y sus proyectos
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
do $sonda$
declare
  v_owner uuid := pg_temp.id('owner');
  v_u uuid; v_p uuid;
begin
  -- usa1: cierre. Dos repuestos pendientes.
  v_u := pg_temp.setid('usa1', pg_temp.mk_vehicle('usa1', pg_temp.id('v_a'), v_owner));
  v_p := pg_temp.setid('pj1', pg_temp.mk_project('Sonda H10 usa1', v_u, null, v_owner));
  perform pg_temp.setid('i1a', pg_temp.mk_item('i1a', v_p, pg_temp.id('p_a'), v_owner));
  perform pg_temp.setid('i1b', pg_temp.mk_item('i1b', v_p, pg_temp.id('p_a'), v_owner));
  -- usa2: pasar a stock de a uno.
  v_u := pg_temp.setid('usa2', pg_temp.mk_vehicle('usa2', pg_temp.id('v_a'), v_owner));
  v_p := pg_temp.setid('pj2', pg_temp.mk_project('Sonda H10 usa2', v_u, null, v_owner));
  perform pg_temp.setid('i2a', pg_temp.mk_item('i2a', v_p, pg_temp.id('p_a'), v_owner));
  perform pg_temp.setid('i2b', pg_temp.mk_item('i2b', v_p, pg_temp.id('p_a'), v_owner));
  -- usa3: un repuesto que ya llegó y uno que no; pasar a stock el que llegó no levanta nada.
  v_u := pg_temp.setid('usa3', pg_temp.mk_vehicle('usa3', pg_temp.id('v_a'), v_owner));
  v_p := pg_temp.setid('pj3', pg_temp.mk_project('Sonda H10 usa3', v_u, null, v_owner));
  perform pg_temp.setid('i3a', pg_temp.mk_item('i3a', v_p, pg_temp.id('p_q'), v_owner));
  perform pg_temp.setid('i3b', pg_temp.mk_item('i3b', v_p, pg_temp.id('p_a'), v_owner));
  -- usa4: en una fase FINAL; cerrar su proyecto no destraba a nadie.
  v_u := pg_temp.setid('usa4', pg_temp.mk_vehicle('usa4', pg_temp.id('v_f'), v_owner));
  v_p := pg_temp.setid('pj4', pg_temp.mk_project('Sonda H10 usa4', v_u, null, v_owner));
  perform pg_temp.setid('i4a', pg_temp.mk_item('i4a', v_p, pg_temp.id('p_a'), v_owner));
  -- usa6: YA está en «Chapería finalizada» (d7) y hoy tiene un repuesto pendiente.
  v_u := pg_temp.setid('usa6', pg_temp.mk_vehicle('usa6', pg_temp.id('v_q'), v_owner));
  v_p := pg_temp.setid('pj6', pg_temp.mk_project('Sonda H10 usa6', v_u, null, v_owner));
  perform pg_temp.setid('i6a', pg_temp.mk_item('i6a', v_p, pg_temp.id('p_a'), v_owner));
  -- usa7: sin proyecto. usa8: proyecto sin repuestos.
  perform pg_temp.setid('usa7', pg_temp.mk_vehicle('usa7', pg_temp.id('v_a'), v_owner));
  v_u := pg_temp.setid('usa8', pg_temp.mk_vehicle('usa8', pg_temp.id('v_a'), v_owner));
  perform pg_temp.setid('pj8', pg_temp.mk_project('Sonda H10 usa8', v_u, null, v_owner));
  -- usa9: el atajo en el otro sentido: su repuesto espera al vehículo en «Chapería finalizada».
  v_u := pg_temp.setid('usa9', pg_temp.mk_vehicle('usa9', pg_temp.id('v_a'), v_owner));
  v_p := pg_temp.setid('pj9', pg_temp.mk_project('Sonda H10 usa9', v_u, null, v_owner));
  perform pg_temp.setid('i9a', pg_temp.mk_item('i9a', v_p, pg_temp.id('p_a'), v_owner));
  -- usa10: un repuesto sin espera al vehículo: mandarlo a la papelera no apaga nada.
  v_u := pg_temp.setid('usa10', pg_temp.mk_vehicle('usa10', pg_temp.id('v_q'), v_owner));
  v_p := pg_temp.setid('pj10', pg_temp.mk_project('Sonda H10 usa10', v_u, null, v_owner));
  perform pg_temp.setid('i10a', pg_temp.mk_item('i10a', v_p, pg_temp.id('p_q'), v_owner));

  -- China: cn1 cierre; cn2 stock; cn6 d7 (ya está en la fase).
  v_u := pg_temp.setid('cn1', pg_temp.mk_unit('Sonda H10 cn1', pg_temp.id('c_a'), v_owner));
  v_p := pg_temp.setid('pjc1', pg_temp.mk_project('Sonda H10 cn1', null, v_u, v_owner));
  perform pg_temp.setid('c1a', pg_temp.mk_item('c1a', v_p, pg_temp.id('p_a'), v_owner));
  perform pg_temp.setid('c1b', pg_temp.mk_item('c1b', v_p, pg_temp.id('p_a'), v_owner));
  v_u := pg_temp.setid('cn2', pg_temp.mk_unit('Sonda H10 cn2', pg_temp.id('c_a'), v_owner));
  v_p := pg_temp.setid('pjc2', pg_temp.mk_project('Sonda H10 cn2', null, v_u, v_owner));
  perform pg_temp.setid('c2a', pg_temp.mk_item('c2a', v_p, pg_temp.id('p_a'), v_owner));
  perform pg_temp.setid('c2b', pg_temp.mk_item('c2b', v_p, pg_temp.id('p_a'), v_owner));
  v_u := pg_temp.setid('cn6', pg_temp.mk_unit('Sonda H10 cn6', pg_temp.id('c_q'), v_owner));
  v_p := pg_temp.setid('pjc6', pg_temp.mk_project('Sonda H10 cn6', null, v_u, v_owner));
  perform pg_temp.setid('c6a', pg_temp.mk_item('c6a', v_p, pg_temp.id('p_a'), v_owner));
  perform pg_temp.setid('cn7', pg_temp.mk_unit('Sonda H10 cn7', pg_temp.id('c_a'), v_owner));
end
$sonda$;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- La vista previa de Repuestos
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
do $sonda$
declare
  v_w uuid := pg_temp.id('a_write');
  v_r uuid := pg_temp.id('a_read');
  v_n uuid := pg_temp.id('a_none');
begin
  perform pg_temp.put_fact('previewCloseUsa', pg_temp.rows_as(v_w, format(
    'select entity_kind, entity_label, state_name, wait_state_name, total, arrived, pending, label from public.part_wait_lift_preview(%L::uuid)', pg_temp.id('pj1'))));
  perform pg_temp.put_fact('previewCloseChina', pg_temp.rows_as(v_w, format(
    'select entity_kind, entity_label, state_name, wait_state_name, total, arrived, pending, label from public.part_wait_lift_preview(%L::uuid)', pg_temp.id('pjc1'))));
  perform pg_temp.put_fact('previewCloseAsRead', pg_temp.rows_as(v_r, format(
    'select entity_kind, pending from public.part_wait_lift_preview(%L::uuid)', pg_temp.id('pj1'))));
  perform pg_temp.put_case('previewAsNone', pg_temp.as_user(v_n, format(
    'select entity_kind, entity_label, state_name, wait_state_name, total, arrived, pending, label from public.part_wait_lift_preview(%L::uuid)', pg_temp.id('pj1')), false));
  perform pg_temp.put_case('previewAsAnon', pg_temp.as_role('anon', format(
    'select entity_kind, entity_label, state_name, wait_state_name, total, arrived, pending, label from public.part_wait_lift_preview(%L::uuid)', pg_temp.id('pj1'))));
  -- Un repuesto de otro proyecto.
  perform pg_temp.put_case('previewItemOfOtherProject', pg_temp.as_user(v_w, format(
    'select entity_kind, entity_label, state_name, wait_state_name, total, arrived, pending, label from public.part_wait_lift_preview(%L::uuid, %L::uuid)', pg_temp.id('pj1'), pg_temp.id('i2a')), false));
  -- Dos pendientes: pasar a stock uno solo no levanta nada.
  perform pg_temp.put_fact('previewStockOneOfTwo', pg_temp.rows_as(v_w, format(
    'select entity_kind, entity_label, state_name, wait_state_name, total, arrived, pending, label from public.part_wait_lift_preview(%L::uuid, %L::uuid)', pg_temp.id('pj2'), pg_temp.id('i2a'))));
  -- Uno ya llegó y otro no: pasar a stock el que llegó tampoco.
  perform pg_temp.put_fact('previewStockArrived', pg_temp.rows_as(v_w, format(
    'select entity_kind, entity_label, state_name, wait_state_name, total, arrived, pending, label from public.part_wait_lift_preview(%L::uuid, %L::uuid)', pg_temp.id('pj3'), pg_temp.id('i3a'))));
  -- Una fase final no se destraba: no está en curso.
  perform pg_temp.put_fact('previewCloseFinalVehicle', pg_temp.rows_as(v_w, format(
    'select entity_kind, entity_label, state_name, wait_state_name, total, arrived, pending, label from public.part_wait_lift_preview(%L::uuid)', pg_temp.id('pj4'))));
  -- El vehículo que ya está adentro de la fase no se destraba: la espera no le importa.
  perform pg_temp.put_fact('previewCloseAlreadyInside', pg_temp.rows_as(v_w, format(
    'select entity_kind, entity_label, state_name, wait_state_name, total, arrived, pending, label from public.part_wait_lift_preview(%L::uuid)', pg_temp.id('pj6'))));
end
$sonda$;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- CERRAR el proyecto de un vehículo que espera
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
do $sonda$
declare
  v_owner uuid := pg_temp.id('owner');
  v_w uuid := pg_temp.id('a_write');
  v_hist_before bigint;
  v_state_before uuid;
begin
  -- Una entrada de historial con fecha fija: es el reloj de la fase (state_entered_at, los días en la fase).
  insert into public.vehicle_state_history (vehicle_id, from_state_id, to_state_id, changed_by, changed_at)
  values (pg_temp.id('usa1'), null, pg_temp.id('v_a'), v_owner, '2026-01-02 03:04:05+00');
  select count(*) into v_hist_before from public.vehicle_state_history where vehicle_id = pg_temp.id('usa1');
  select current_state_id into v_state_before from public.vehicles where id = pg_temp.id('usa1');

  -- ANTES: la RPC de cambio de fase rechaza (la espera frena).
  perform pg_temp.put_case('usaMoveBeforeClose', pg_temp.as_user(v_owner, format(
    'select public.change_vehicle_state(%L::uuid, %L::uuid)', pg_temp.id('usa1'), pg_temp.id('v_q')), false));

  -- Cierra quien sólo tiene parts.project.write, por el mismo PATCH que usa la pantalla.
  perform pg_temp.put_case('usaClose', pg_temp.as_user(v_w, format(
    'update public.part_projects set closed_at = now() where id = %L', pg_temp.id('pj1')), true));

  perform pg_temp.put_fact('usaCloseRows', pg_temp.lift_rows(pg_temp.id('usa1')));
  perform pg_temp.put_fact('usaCloseClock', jsonb_build_object(
    'historyBefore', v_hist_before,
    'historyAfter', (select count(*) from public.vehicle_state_history where vehicle_id = pg_temp.id('usa1')),
    'lastEntry', (select max(changed_at) = '2026-01-02 03:04:05+00'::timestamptz
                    from public.vehicle_state_history
                   where vehicle_id = pg_temp.id('usa1') and to_state_id = pg_temp.id('v_a')),
    'sameState', (select current_state_id = v_state_before from public.vehicles where id = pg_temp.id('usa1'))));
  -- La fila cuelga del vehículo: ninguna otra entidad recibió una.
  perform pg_temp.put_fact('usaCloseOthers', to_jsonb((select count(*) from public.audit_logs where action = 'flow_wait_lifted'
                                               and target_id <> pg_temp.id('usa1'))));

  -- DESPUÉS: la misma RPC pasa. Ninguna espera cambió de veredicto: «no aplica» ya era diseño.
  perform pg_temp.put_case('usaMoveAfterClose', pg_temp.as_user(v_owner, format(
    'select public.change_vehicle_state(%L::uuid, %L::uuid)', pg_temp.id('usa1'), pg_temp.id('v_q')), false));

  -- El panel de la ficha: no aplica porque el proyecto se cerró, y quién.
  perform pg_temp.put_fact('usaClosedStatus', pg_temp.rows_as(v_owner, format(
    'select state_name, wait_state_name, is_blocking, reached, applies, reason, total, pending,
            closed_at is not null as has_closed_at, closed_by_name, label
       from public.vehicle_wait_status(array[%L::uuid])', pg_temp.id('usa1'))));

  -- Reabrir no escribe nada, y la espera vuelve a aplicar.
  perform pg_temp.must(v_w, format('update public.part_projects set closed_at = null where id = %L', pg_temp.id('pj1')));
  perform pg_temp.put_fact('usaReopenRows', to_jsonb((select count(*) from public.audit_logs where action = 'flow_wait_lifted' and target_id = pg_temp.id('usa1'))));
  perform pg_temp.put_fact('usaReopenStatus', pg_temp.rows_as(v_owner, format(
    'select state_name, is_blocking, reached, applies, reason, total, arrived, pending, label
       from public.vehicle_wait_status(array[%L::uuid])', pg_temp.id('usa1'))));
  perform pg_temp.put_case('usaMoveAfterReopen', pg_temp.as_user(v_owner, format(
    'select public.change_vehicle_state(%L::uuid, %L::uuid)', pg_temp.id('usa1'), pg_temp.id('v_q')), false));
end
$sonda$;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- CERRAR el proyecto de una unidad China que espera
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
do $sonda$
declare
  v_owner uuid := pg_temp.id('owner');
  v_w uuid := pg_temp.id('a_write');
  v_hist_before bigint;
begin
  insert into public.china_unit_state_history (unit_id, from_state_id, to_state_id, changed_by, changed_at)
  values (pg_temp.id('cn1'), null, pg_temp.id('c_a'), v_owner, '2026-01-02 03:04:05+00');
  select count(*) into v_hist_before from public.china_unit_state_history where unit_id = pg_temp.id('cn1');

  perform pg_temp.put_case('chinaMoveBeforeClose', pg_temp.as_user(v_owner, format(
    'select public.change_china_unit_state(%L::uuid, %L::uuid, null, null)', pg_temp.id('cn1'), pg_temp.id('c_q')), false));
  perform pg_temp.put_case('chinaClose', pg_temp.as_user(v_w, format(
    'update public.part_projects set closed_at = now() where id = %L', pg_temp.id('pjc1')), true));
  perform pg_temp.put_fact('chinaCloseRows', pg_temp.lift_rows(pg_temp.id('cn1')));
  perform pg_temp.put_fact('chinaCloseClock', jsonb_build_object(
    'historyBefore', v_hist_before,
    'historyAfter', (select count(*) from public.china_unit_state_history where unit_id = pg_temp.id('cn1')),
    'lastEntry', (select max(changed_at) = '2026-01-02 03:04:05+00'::timestamptz
                    from public.china_unit_state_history
                   where unit_id = pg_temp.id('cn1') and to_state_id = pg_temp.id('c_a'))));
  perform pg_temp.put_case('chinaMoveAfterClose', pg_temp.as_user(v_owner, format(
    'select public.change_china_unit_state(%L::uuid, %L::uuid, null, null)', pg_temp.id('cn1'), pg_temp.id('c_q')), false));
  perform pg_temp.put_fact('chinaClosedStatus', pg_temp.rows_as(v_owner, format(
    'select state_name, wait_state_name, is_blocking, reached, applies, reason, total, pending,
            closed_at is not null as has_closed_at, closed_by_name
       from public.china_unit_wait_status(array[%L::uuid])', pg_temp.id('cn1'))));
end
$sonda$;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- PASAR A STOCK: sólo el repuesto que faltaba ÚNICAMENTE levanta la espera
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
do $sonda$
declare
  v_w uuid := pg_temp.id('a_write');
  v_owner uuid := pg_temp.id('owner');
begin
  -- usa2: dos pendientes. El primero no levanta nada; el segundo (el último) sí.
  perform pg_temp.must(v_w, format('select public.mark_part_item_surplus(%L::uuid, %L)', pg_temp.id('i2a'), 'sobra uno'));
  perform pg_temp.put_fact('usaStockFirst', pg_temp.lift_rows(pg_temp.id('usa2')));
  perform pg_temp.put_fact('previewStockLast', pg_temp.rows_as(v_w, format(
    'select entity_kind, state_name, wait_state_name, total, arrived, pending, label
       from public.part_wait_lift_preview(%L::uuid, %L::uuid)', pg_temp.id('pj2'), pg_temp.id('i2b'))));
  perform pg_temp.must(v_w, format('select public.mark_part_item_surplus(%L::uuid, %L)', pg_temp.id('i2b'), 'sobra el último'));
  perform pg_temp.put_fact('usaStockLast', pg_temp.lift_rows(pg_temp.id('usa2')));
  perform pg_temp.put_fact('usaStockLastItemIsTheSecond', to_jsonb((
    select (a.new_data ->> 'item_id') = pg_temp.id('i2b')::text
      from public.audit_logs a where a.action = 'flow_wait_lifted' and a.target_id = pg_temp.id('usa2'))));
  -- Todo a stock: el panel dice que no aplica y por qué, con el último repuesto y quién.
  perform pg_temp.put_fact('usaStockStatus', pg_temp.rows_as(v_owner, format(
    'select state_name, applies, reason, total, stock_count, event_at is not null as has_event_at, event_by_name, closed_at
       from public.vehicle_wait_status(array[%L::uuid])', pg_temp.id('usa2'))));

  -- usa3: pasar a stock el que ya llegó no levanta nada.
  perform pg_temp.must(v_w, format('select public.mark_part_item_surplus(%L::uuid, %L)', pg_temp.id('i3a'), 'sobra el instalado'));
  perform pg_temp.put_fact('usaStockArrived', pg_temp.lift_rows(pg_temp.id('usa3')));

  -- usa4 (fase final): cerrar su proyecto no escribe nada.
  perform pg_temp.must(v_w, format('update public.part_projects set closed_at = now() where id = %L', pg_temp.id('pj4')));
  perform pg_temp.put_fact('usaFinalClose', pg_temp.lift_rows(pg_temp.id('usa4')));
  perform pg_temp.put_fact('usaFinalStatus', pg_temp.rows_as(v_owner, format(
    'select * from public.vehicle_wait_status(array[%L::uuid])', pg_temp.id('usa4'))));

  -- cn2: dos pendientes en China. El primero no; el segundo sí.
  perform pg_temp.must(v_w, format('select public.mark_part_item_surplus(%L::uuid, %L)', pg_temp.id('c2a'), 'sobra uno'));
  perform pg_temp.put_fact('chinaStockFirst', pg_temp.lift_rows(pg_temp.id('cn2')));
  perform pg_temp.must(v_w, format('select public.mark_part_item_surplus(%L::uuid, %L)', pg_temp.id('c2b'), 'sobra el último'));
  perform pg_temp.put_fact('chinaStockLast', pg_temp.lift_rows(pg_temp.id('cn2')));
  perform pg_temp.put_fact('chinaStockStatus', pg_temp.rows_as(v_owner, format(
    'select state_name, applies, reason, total, stock_count, event_by_name
       from public.china_unit_wait_status(array[%L::uuid])', pg_temp.id('cn2'))));
end
$sonda$;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- El panel de la ficha: sin proyecto, sin repuestos, d7 y quién lo ve
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
do $sonda$
declare
  v_owner uuid := pg_temp.id('owner');
begin
  perform pg_temp.put_fact('statusNoProject', pg_temp.rows_as(v_owner, format(
    'select state_name, applies, reason, total from public.vehicle_wait_status(array[%L::uuid])', pg_temp.id('usa7'))));
  perform pg_temp.put_fact('statusNoParts', pg_temp.rows_as(v_owner, format(
    'select state_name, applies, reason, total from public.vehicle_wait_status(array[%L::uuid])', pg_temp.id('usa8'))));
  -- d7: ya está en la fase, la espera era de entrada, y hoy hay un repuesto que no llegó.
  perform pg_temp.put_fact('statusLatePending', pg_temp.rows_as(v_owner, format(
    'select state_name, wait_state_name, is_blocking, reached, applies, reason, total, arrived, pending, label
       from public.vehicle_wait_status(array[%L::uuid])', pg_temp.id('usa6'))));
  perform pg_temp.put_fact('statusLatePendingChina', pg_temp.rows_as(v_owner, format(
    'select state_name, reached, applies, total, pending from public.china_unit_wait_status(array[%L::uuid])', pg_temp.id('cn6'))));
  perform pg_temp.put_fact('statusChinaNoProject', pg_temp.rows_as(v_owner, format(
    'select state_name, applies, reason from public.china_unit_wait_status(array[%L::uuid])', pg_temp.id('cn7'))));
  -- usa1 (abierto): la espera bloqueante frena y la que sólo avisa se muestra sin frenar.
  perform pg_temp.put_fact('statusOpenBothKinds', pg_temp.rows_as(v_owner, format(
    'select state_name, is_blocking, applies, total, pending from public.vehicle_wait_status(array[%L::uuid])', pg_temp.id('usa1'))));
  -- Quién lo ve: sin acceso a la logística del vehículo, ninguna fila; sin china.unit.read, ninguna.
  perform pg_temp.put_fact('statusGateNoLogistics', pg_temp.rows_as(pg_temp.id('a_write'), format(
    'select count(*) as n from public.vehicle_wait_status(array[%L::uuid])', pg_temp.id('usa1'))));
  perform pg_temp.put_fact('statusGateNoChina', pg_temp.rows_as(pg_temp.id('a_write'), format(
    'select count(*) as n from public.china_unit_wait_status(array[%L::uuid])', pg_temp.id('cn6'))));
  perform pg_temp.put_fact('statusGateChina', pg_temp.rows_as(pg_temp.id('a_china'), format(
    'select count(*) as n from public.china_unit_wait_status(array[%L::uuid])', pg_temp.id('cn6'))));
  perform pg_temp.put_case('statusAsAnon', pg_temp.as_role('anon', format(
    'select * from public.vehicle_wait_status(array[%L::uuid])', pg_temp.id('usa1'))));
  perform pg_temp.put_case('statusChinaAsAnon', pg_temp.as_role('anon', format(
    'select * from public.china_unit_wait_status(array[%L::uuid])', pg_temp.id('cn6'))));
end
$sonda$;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- El atajo en el otro sentido: mandar el vehículo a la papelera
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
do $sonda$
declare
  v_owner uuid := pg_temp.id('owner');
  v_none uuid := pg_temp.id('a_none');
  v_w uuid := pg_temp.id('a_write');
  v_roots9 text := format('[{"origin":"usa","id":"%s"}]', pg_temp.id('usa9'));
  v_roots10 text := format('[{"origin":"usa","id":"%s"}]', pg_temp.id('usa10'));
begin
  perform pg_temp.put_fact('trashPreview', pg_temp.rows_as(v_owner, format(
    'select state_name, wait_state_name, items from public.vehicle_trash_wait_preview(array[%L::uuid, %L::uuid])',
    pg_temp.id('usa9'), pg_temp.id('usa10'))));
  perform pg_temp.put_fact('trashPreviewReadsOnly', pg_temp.rows_as(v_w, format(
    'select count(*) as n from public.vehicle_trash_wait_preview(array[%L::uuid])', pg_temp.id('usa9'))));
  perform pg_temp.put_fact('trashPreviewNoPartsRead', pg_temp.rows_as(v_none, format(
    'select count(*) as n from public.vehicle_trash_wait_preview(array[%L::uuid])', pg_temp.id('usa9'))));
  perform pg_temp.put_case('trashPreviewAsAnon', pg_temp.as_role('anon', format(
    'select * from public.vehicle_trash_wait_preview(array[%L::uuid])', pg_temp.id('usa9'))));

  perform pg_temp.put_case('trashUsa9', pg_temp.as_user(v_owner, format(
    'select public.trash_vehicles(%L::jsonb, ''single'', null, true, null)', v_roots9), true));
  perform pg_temp.put_fact('trashRows', pg_temp.lift_rows(pg_temp.id('usa9')));
  perform pg_temp.put_fact('trashPreviewAfter', pg_temp.rows_as(v_owner, format(
    'select count(*) as n from public.vehicle_trash_wait_preview(array[%L::uuid])', pg_temp.id('usa9'))));
  perform pg_temp.put_fact('trashStatusAfter', pg_temp.rows_as(v_owner, format(
    'select count(*) as n from public.vehicle_wait_status(array[%L::uuid])', pg_temp.id('usa9'))));

  -- Sin una espera de repuestos al vehículo, la papelera no escribe nada.
  perform pg_temp.put_case('trashUsa10', pg_temp.as_user(v_owner, format(
    'select public.trash_vehicles(%L::jsonb, ''single'', null, true, null)', v_roots10), true));
  perform pg_temp.put_fact('trashNoWaitRows', pg_temp.lift_rows(pg_temp.id('usa10')));
end
$sonda$;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- La estructura: ACL y triggers
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
do $sonda$
begin
  perform pg_temp.put_fact('functions', (
    select coalesce(jsonb_object_agg(p.proname, jsonb_build_object(
             'securityDefiner', p.prosecdef,
             'volatility', p.provolatile,
             'anon', has_function_privilege('anon', p.oid, 'execute'),
             'authenticated', has_function_privilege('authenticated', p.oid, 'execute'),
             'searchPath', (select split_part(c, '=', 2) from unnest(p.proconfig) c where c like 'search_path=%'))), '{}'::jsonb)
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('_parts_wait_lift_rows', '_log_parts_wait_lift', 'trg_part_projects_wait_lift',
                         'trg_part_items_wait_lift', 'part_wait_lift_preview', 'vehicle_wait_status',
                         'china_unit_wait_status', '_vehicle_trash_wait_lift_rows', 'trg_vehicles_trash_wait_lift',
                         'vehicle_trash_wait_preview')));
  perform pg_temp.put_fact('triggers', (
    select coalesce(jsonb_object_agg(t.tgname, pg_get_triggerdef(t.oid)), '{}'::jsonb)
      from pg_trigger t
     where not t.tgisinternal
       and t.tgname in ('trg_part_projects_wait_lift', 'trg_part_items_wait_lift', 'trg_vehicles_trash_wait_lift')));
  perform pg_temp.put_fact('logAction', (
    select to_jsonb(count(*)) from pg_enum e join pg_type ty on ty.oid = e.enumtypid
     where ty.typname = 'log_action' and e.enumlabel = 'flow_wait_lifted'));
end
$sonda$;

select payload::text from _sonda_h10;

rollback;
`
}

export function parsePartsWaitLiftProbe(
  raw: string,
): PartsWaitLiftProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de H10 (una espera que se apaga desde el otro flujo) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as PartsWaitLiftProbeSnapshot
}
