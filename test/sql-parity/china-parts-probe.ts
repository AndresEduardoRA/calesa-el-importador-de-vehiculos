/**
 * Sonda de COMPORTAMIENTO de «China y Repuestos» (C6 de docs/flujos-por-origen.md §2.3, §3.1–§3.6,
 * §5.4, §10.5, §12; migración 20261004140000). Hermana de `china-units-probe.ts` (C2),
 * `flow-waits-evaluation-probe.ts` (E2) y `part-item-transport-probe.ts` (T2): corre dentro de un
 * `BEGIN … ROLLBACK` desde `pnpm gen:sql-snapshot`, y al snapshot llegan SQLSTATE, mensajes, nombres,
 * fechas fijas y conteos de fixtures de nombre fijo, nunca uuids ni `now()`, así que
 * `snapshot-freshness` la puede regenerar y comparar byte a byte.
 *
 * ACTORES. El owner del seed, y cuatro asesores a los que se les da un rol ADITIVO temporal:
 *   a_read    parts.project.read                                         «sólo repuestos, sólo leer»
 *   a_write   parts.project.read + parts.project.write                   escribe proyectos, NO ve China
 *   a_both    parts.project.read + parts.project.write + china.unit.read vincula una unidad
 *   a_china   china.unit.read                                            ve China, no ve repuestos
 *
 * QUÉ MIDE (en `facts` y `cases`; `cases` guarda {sqlstate, message}, con null = sin error)
 *
 *   structure, functions, signatures, statusColumns, viewColumns   las piezas nuevas y el ACL de cada función
 *   mark*, other*                  la fase de llegada de China: una sola, marcar otra desmarca la anterior
 *                                  (con su auditoría), el índice único como respaldo, 42501 y PT409
 *   reached                        la tabla de «llegó» de E2 (§3.3) corrida sobre `_china_unit_reached_state`
 *   arrival*                       `part_projects_vehicle_status`: una unidad China por caso, un vehículo
 *                                  USA, un externo con y sin fecha manual, una venta suelta; con y sin
 *                                  fase de llegada de China marcada; y con `flow`
 *   link*, edit*, relink*, unlink  vincular una unidad: una por proyecto, excluyente con el vehículo y con
 *                                  la venta suelta, y sólo si quien escribe la VE
 *   read*, writes, anonReads,      LO QUE LEE QUIEN SÓLO TIENE parts.project.read: la unidad vinculada y
 *   policies                       ninguna otra; y que las tres políticas aditivas no escriben
 *   delete*                        una unidad con proyecto no se borra (mensaje y FK)
 *   partMoves, arrivedField, ...   un repuesto espera a SU unidad (y el dato project.vehicle_arrived)
 *   unitMoves, unitWaits, ...      una unidad espera a SUS repuestos (los números, el «PERDIDO», el proyecto
 *                                  cerrado, el stock) y china_unit_waits con sus gates
 *   add*, check*, waitAudit,       la configuración: la espera a China por add_part_state_wait, el CHECK
 *   deleteAwaited*                 «exactamente una columna», la bitácora con nombre y la fase esperada
 *   travel*, effective, ...        viajar juntos con una unidad: el transporte efectivo, la llegada
 *                                  estimada que sigue a la de la unidad, separarlo, el contenedor en las
 *                                  dos hojas y la cuenta de repuestos de `china_container_groups`
 */

export interface Outcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
}

export interface ChinaPartsProbeSnapshot {
  cases: Record<string, Outcome>
  facts: Record<string, unknown>
}

export function chinaPartsProbeSql(): string {
  return `
begin;

create temp table _sonda_c6 (payload jsonb) on commit drop;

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

-- Lo mismo con un rol de la base sin claims (service_role, anon).
create function pg_temp.as_role(p_role text, p_sql text, p_keep boolean) returns jsonb
language plpgsql as $f$
declare
  v_state text;
  v_msg   text;
begin
  begin
    execute format('set local role %I', p_role);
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
    raise exception 'Fixture de la sonda C6 falló (%): % — %', p_sql, v_res->>'sqlstate', v_res->>'message';
  end if;
end
$f$;

-- Un jsonb como p_uid (authenticated), CONSERVANDO los efectos. Si falla: {"error": sqlstate, "message": ...}.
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

-- Agrega un caso al objeto de casos.
create function pg_temp.rec(p_cases jsonb, p_key text, p_outcome jsonb) returns jsonb
language sql as $f$
  select p_cases || jsonb_build_object(p_key, p_outcome)
$f$;

-- Cuántas filas/un número devuelve una consulta para ese usuario (null si falló).
create function pg_temp.n_as(p_uid uuid, p_sql text) returns bigint
language plpgsql as $f$
declare
  v_json jsonb;
begin
  v_json := pg_temp.json_as(p_uid, 'select jsonb_build_object(''n'', (' || p_sql || '))');
  return (v_json ->> 'n')::bigint;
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

-- La primera fila de un select como p_uid, como jsonb; null si no hay.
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

-- Una unidad China (como postgres), con nombre de modelo fijo.
create function pg_temp.mk_unit(p_label text, p_state uuid, p_actor uuid) returns uuid
language plpgsql as $f$
declare
  v_id uuid;
begin
  insert into public.china_units (model_label, client_name, current_state_id, created_by)
  values (p_label, 'Cliente C6', p_state, p_actor) returning id into v_id;
  return v_id;
end
$f$;

-- Un proyecto de repuestos de una unidad (como postgres), con la foto de la unidad.
create function pg_temp.mk_project(p_label text, p_unit uuid, p_actor uuid) returns uuid
language plpgsql as $f$
declare
  v_id uuid;
begin
  insert into public.part_projects (vehicle_label, client_name, china_unit_id, created_by)
  values (p_label, 'Cliente C6', p_unit, p_actor) returning id into v_id;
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

-- ── El estado compartido entre bloques ──────────────────────────────────────────────────────────
create temp table _ctx (k text primary key, v text) on commit drop;
insert into _sonda_c6 (payload) values ('{"cases": {}, "facts": {}}'::jsonb);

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
    raise exception 'La sonda C6 no tiene guardado el id «%»', p_k;
  end if;
  return v_v::uuid;
end
$f$;

-- Un caso ({sqlstate, message}) y un hecho (cualquier jsonb) al payload.
create function pg_temp.put_case(p_key text, p_outcome jsonb) returns void
language sql as $f$
  update _sonda_c6 set payload = jsonb_set(payload, array['cases', p_key], p_outcome, true)
$f$;

create function pg_temp.put_fact(p_key text, p_val jsonb) returns void
language sql as $f$
  update _sonda_c6 set payload = jsonb_set(payload, array['facts', p_key], coalesce(p_val, 'null'::jsonb), true)
$f$;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- Los actores y los dos flujos
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
do $sonda$
declare
  v_owner    uuid;
  v_admin    uuid;
  v_advisors uuid[];
  v_r uuid;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by email limit 1;
  select id into v_admin from public.profiles
   where role = 'admin' and is_active and not is_blocked order by email limit 1;
  select array_agg(id order by email) into v_advisors from (
    select id, email from public.profiles
     where role = 'advisor' and is_active and not is_blocked order by email limit 4) a;
  if v_owner is null or v_admin is null or coalesce(cardinality(v_advisors), 0) < 4 then
    raise exception 'La sonda C6 necesita un owner, un admin y cuatro asesores activos en el seed.';
  end if;
  perform pg_temp.setid('owner', v_owner);
  perform pg_temp.setid('admin', v_admin);

  -- Cuatro roles ADITIVOS temporales, uno por asesor. Ninguno mueve nada: sólo leen o escriben.
  --   a_read    parts.project.read                                   «sólo repuestos, sólo leer»
  --   a_write   parts.project.read + parts.project.write             escribe proyectos, NO ve China
  --   a_both    parts.project.read + parts.project.write + china.unit.read   vincula una unidad
  --   a_china   china.unit.read                                      ve China, no ve repuestos
  insert into public.roles (key, name, is_system, sort_order) values ('sonda_c6_read', 'Sonda C6 leer', false, 930) returning id into v_r;
  insert into public.role_permissions (role_id, permission_key) values (v_r, 'parts.project.read');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_advisors[1], v_r, false);

  insert into public.roles (key, name, is_system, sort_order) values ('sonda_c6_write', 'Sonda C6 escribir', false, 931) returning id into v_r;
  insert into public.role_permissions (role_id, permission_key) values (v_r, 'parts.project.read'), (v_r, 'parts.project.write');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_advisors[2], v_r, false);

  insert into public.roles (key, name, is_system, sort_order) values ('sonda_c6_both', 'Sonda C6 ambas', false, 932) returning id into v_r;
  insert into public.role_permissions (role_id, permission_key) values (v_r, 'parts.project.read'), (v_r, 'parts.project.write'), (v_r, 'china.unit.read');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_advisors[3], v_r, false);

  insert into public.roles (key, name, is_system, sort_order) values ('sonda_c6_china', 'Sonda C6 China', false, 933) returning id into v_r;
  insert into public.role_permissions (role_id, permission_key) values (v_r, 'china.unit.read');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_advisors[4], v_r, false);

  perform pg_temp.setid('a_read',  v_advisors[1]);
  perform pg_temp.setid('a_write', v_advisors[2]);
  perform pg_temp.setid('a_both',  v_advisors[3]);
  perform pg_temp.setid('a_china', v_advisors[4]);
end
$sonda$;

do $sonda$
declare
  v_owner uuid := pg_temp.id('owner');
  v_id uuid;
begin
  -- ── Fases de China: A < Q (llegada) < C ; finales F (antes) y E (después) ; D con una espera ──
  insert into public.china_unit_states (name, created_by, sort_order, is_initial) values ('Sonda C6 C antes', v_owner, 9800, true) returning id into v_id;
  perform pg_temp.setid('c_a', v_id);
  insert into public.china_unit_states (name, created_by, sort_order) values ('Sonda C6 Llegada', v_owner, 9801) returning id into v_id;
  perform pg_temp.setid('c_q', v_id);
  insert into public.china_unit_states (name, created_by, sort_order) values ('Sonda C6 C después', v_owner, 9802) returning id into v_id;
  perform pg_temp.setid('c_c', v_id);
  insert into public.china_unit_states (name, created_by, sort_order, is_final) values ('Sonda C6 C final después', v_owner, 9803, true) returning id into v_id;
  perform pg_temp.setid('c_e', v_id);
  insert into public.china_unit_states (name, created_by, sort_order, is_final) values ('Sonda C6 C final antes', v_owner, 9799, true) returning id into v_id;
  perform pg_temp.setid('c_f', v_id);
  insert into public.china_unit_states (name, created_by, sort_order) values ('Sonda C6 Entregada', v_owner, 9804) returning id into v_id;
  perform pg_temp.setid('c_d', v_id);
  insert into public.china_unit_state_transitions (from_state_id, to_state_id, created_by) values
    (pg_temp.id('c_a'), pg_temp.id('c_q'), v_owner),
    (pg_temp.id('c_q'), pg_temp.id('c_c'), v_owner),
    (pg_temp.id('c_a'), pg_temp.id('c_d'), v_owner),
    (pg_temp.id('c_q'), pg_temp.id('c_d'), v_owner),
    (pg_temp.id('c_a'), pg_temp.id('c_e'), v_owner);

  -- ── Fases de Repuestos ─────────────────────────────────────────────────────────────────────
  insert into public.part_states (name, created_by, sort_order, is_initial) values ('Sonda C6 P antes', v_owner, 9800, true) returning id into v_id;
  perform pg_temp.setid('p_a', v_id);
  insert into public.part_states (name, created_by, sort_order) values ('Sonda C6 Instalado', v_owner, 9801) returning id into v_id;
  perform pg_temp.setid('p_q', v_id);
  insert into public.part_states (name, created_by, sort_order) values ('Sonda C6 P después', v_owner, 9802) returning id into v_id;
  perform pg_temp.setid('p_c', v_id);
  insert into public.part_states (name, created_by, sort_order, is_final) values ('Sonda C6 PERDIDO', v_owner, 9803, true) returning id into v_id;
  perform pg_temp.setid('p_e', v_id);
  insert into public.part_states (name, created_by, sort_order) values ('Sonda C6 Listo', v_owner, 9810) returning id into v_id;
  perform pg_temp.setid('p_w', v_id);
  insert into public.part_states (name, created_by, sort_order) values ('Sonda C6 Listo avisa', v_owner, 9811) returning id into v_id;
  perform pg_temp.setid('p_wn', v_id);
  insert into public.part_states (name, created_by, sort_order) values ('Sonda C6 Pide llegada', v_owner, 9812) returning id into v_id;
  perform pg_temp.setid('p_ar', v_id);
  insert into public.part_state_transitions (from_state_id, to_state_id, created_by) values
    (pg_temp.id('p_a'), pg_temp.id('p_q'), v_owner),
    (pg_temp.id('p_a'), pg_temp.id('p_e'), v_owner),
    (pg_temp.id('p_a'), pg_temp.id('p_w'), v_owner),
    (pg_temp.id('p_a'), pg_temp.id('p_wn'), v_owner),
    (pg_temp.id('p_a'), pg_temp.id('p_ar'), v_owner);

  -- Las tres reglas: «Listo» espera (bloquea) a «Llegada» de China; «Listo avisa» espera sin bloquear;
  -- «Pide llegada» pide el dato project.vehicle_arrived. Y «Entregada» de China espera (bloquea) a que
  -- sus repuestos hayan llegado a «Instalado».
  insert into public.part_state_requirements (state_id, kind, wait_china_state_id, is_blocking, created_by)
  values (pg_temp.id('p_w'), 'wait', pg_temp.id('c_q'), true, v_owner),
         (pg_temp.id('p_wn'), 'wait', pg_temp.id('c_q'), false, v_owner);
  insert into public.part_state_requirements (state_id, kind, field_key, is_blocking, created_by)
  values (pg_temp.id('p_ar'), 'field', 'project.vehicle_arrived', true, v_owner);
  insert into public.china_unit_state_requirements (state_id, kind, wait_part_state_id, is_blocking, created_by)
  values (pg_temp.id('c_d'), 'wait', pg_temp.id('p_q'), true, v_owner);
end
$sonda$;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- La estructura: columna, índice único, FK y CHECK
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
do $sonda$
begin
  perform pg_temp.put_fact('structure', jsonb_build_object(
    'arrivalColumn', (select jsonb_build_object('type', data_type, 'nullable', is_nullable = 'YES', 'default', column_default)
                        from information_schema.columns
                       where table_schema = 'public' and table_name = 'china_unit_states' and column_name = 'counts_as_parts_arrival'),
    'arrivalIndex', (select indexdef from pg_indexes where schemaname = 'public' and indexname = 'china_unit_states_parts_arrival_uq'),
    'projectColumn', (select jsonb_build_object('type', data_type, 'nullable', is_nullable = 'YES', 'default', column_default)
                        from information_schema.columns
                       where table_schema = 'public' and table_name = 'part_projects' and column_name = 'china_unit_id'),
    'projectIndex', (select indexdef from pg_indexes where schemaname = 'public' and indexname = 'part_projects_china_unit_id_key'),
    'waitColumn', (select jsonb_build_object('type', data_type, 'nullable', is_nullable = 'YES', 'default', column_default)
                     from information_schema.columns
                    where table_schema = 'public' and table_name = 'part_state_requirements' and column_name = 'wait_china_state_id'),
    'waitIndex', (select indexdef from pg_indexes where schemaname = 'public' and indexname = 'part_state_requirements_state_wait_china_key'),
    'foreignKeys', (select coalesce(jsonb_object_agg(c.conname, case c.confdeltype when 'a' then 'NO ACTION' when 'r' then 'RESTRICT'
                                                       when 'c' then 'CASCADE' when 'n' then 'SET NULL' end), '{}'::jsonb)
                      from pg_constraint c
                     where c.conname in ('part_projects_china_unit_id_fkey', 'part_state_requirements_wait_china_state_id_fkey')),
    'checks', (select coalesce(jsonb_object_agg(c.conname, pg_get_constraintdef(c.oid)), '{}'::jsonb)
                 from pg_constraint c
                where c.conname in ('part_projects_vehicle_or_china_unit_chk', 'part_projects_china_unit_kind_chk')),
    'trigger', (select jsonb_build_object('name', t.tgname, 'def', pg_get_triggerdef(t.oid))
                  from pg_trigger t where t.tgname = 'trg_part_projects_china_unit' and not t.tgisinternal)));
end
$sonda$;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- Marcar la fase de llegada de China: una sola, y marcar otra desmarca la anterior
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
do $sonda$
declare
  v_owner uuid := pg_temp.id('owner');
  v_a_read uuid := pg_temp.id('a_read');
  v_marked jsonb := '{}'::jsonb;
  v_stale timestamptz;
  v_audit jsonb;
begin
  perform pg_temp.put_fact('mark', jsonb_build_object(
    'seedMarked', (select count(*) from public.china_unit_states where counts_as_parts_arrival)));

  -- Marca «Llegada».
  perform pg_temp.put_case('markFirst', pg_temp.as_user(v_owner, format(
    'select public.update_china_unit_state(%L::uuid, %L::jsonb)', pg_temp.id('c_q'), '{"counts_as_parts_arrival": true}'), true));
  perform pg_temp.put_fact('markAfterFirst', (select coalesce(jsonb_agg(name order by name), '[]'::jsonb) from public.china_unit_states where counts_as_parts_arrival));

  -- Marca otra: desmarca la anterior en la misma llamada.
  perform pg_temp.put_case('markSecond', pg_temp.as_user(v_owner, format(
    'select public.update_china_unit_state(%L::uuid, %L::jsonb)', pg_temp.id('c_c'), '{"counts_as_parts_arrival": true}'), true));
  perform pg_temp.put_fact('markAfterSecond', (select coalesce(jsonb_agg(name order by name), '[]'::jsonb) from public.china_unit_states where counts_as_parts_arrival));

  -- La auditoría: la fase marcada y la que dejó de contar, con el juego completo de claves.
  perform pg_temp.put_fact('markAudit', jsonb_build_object(
    'first', (select coalesce(jsonb_agg(jsonb_build_object(
                'old', (a.old_data ->> 'counts_as_parts_arrival')::boolean,
                'new', (a.new_data ->> 'counts_as_parts_arrival')::boolean,
                'actor', a.actor_id = v_owner,
                'sameKeys', (select array_agg(k order by k) from jsonb_object_keys(a.old_data) k)
                         = (select array_agg(k order by k) from jsonb_object_keys(a.new_data) k)) order by a.created_at, a.id), '[]'::jsonb)
                from public.audit_logs a
               where a.action = 'state_updated' and a.target_table = 'china_unit_states' and a.target_id = pg_temp.id('c_q')),
    'second', (select coalesce(jsonb_agg(jsonb_build_object(
                'old', (a.old_data ->> 'counts_as_parts_arrival')::boolean,
                'new', (a.new_data ->> 'counts_as_parts_arrival')::boolean,
                'actor', a.actor_id = v_owner,
                'sameKeys', (select array_agg(k order by k) from jsonb_object_keys(a.old_data) k)
                         = (select array_agg(k order by k) from jsonb_object_keys(a.new_data) k)) order by a.created_at, a.id), '[]'::jsonb)
                from public.audit_logs a
               where a.action = 'state_updated' and a.target_table = 'china_unit_states' and a.target_id = pg_temp.id('c_c')),
    'keys', (select array_agg(k order by k) from jsonb_object_keys((
               select a.new_data from public.audit_logs a
                where a.action = 'state_updated' and a.target_table = 'china_unit_states' and a.target_id = pg_temp.id('c_c')
                order by a.created_at desc, a.id desc limit 1)) k)));

  -- Repetir la marca no escribe nada (no hay cambio, no hay auditoría).
  perform pg_temp.put_case('markRepeat', pg_temp.as_user(v_owner, format(
    'select public.update_china_unit_state(%L::uuid, %L::jsonb)', pg_temp.id('c_c'), '{"counts_as_parts_arrival": true}'), true));
  perform pg_temp.put_fact('markRepeatAuditRows', to_jsonb((select count(*) from public.audit_logs a
     where a.action = 'state_updated' and a.target_table = 'china_unit_states' and a.target_id = pg_temp.id('c_c'))));

  -- El índice único es el respaldo: por SQL directo, dos marcadas dan 23505.
  perform pg_temp.put_case('markIndexBackstop', pg_temp.as_role('postgres', format(
    'update public.china_unit_states set counts_as_parts_arrival = true where id = %L::uuid', pg_temp.id('c_q')), false));

  -- Sin flows.china.write no se marca; con una versión vieja da PT409; nada cambia.
  perform pg_temp.put_case('markNoPermission', pg_temp.as_user(v_a_read, format(
    'select public.update_china_unit_state(%L::uuid, %L::jsonb)', pg_temp.id('c_q'), '{"counts_as_parts_arrival": true}'), false));
  select updated_at - interval '1 hour' into v_stale from public.china_unit_states where id = pg_temp.id('c_q');
  perform pg_temp.put_case('markStale', pg_temp.as_user(v_owner, format(
    'select public.update_china_unit_state(%L::uuid, %L::jsonb, %L::timestamptz)', pg_temp.id('c_q'), '{"counts_as_parts_arrival": true}', v_stale), false));
  perform pg_temp.put_fact('markAfterRejected', (select coalesce(jsonb_agg(name order by name), '[]'::jsonb) from public.china_unit_states where counts_as_parts_arrival));

  -- Lo demás de update_china_unit_state sigue igual: otro campo, clave desconocida y nombre vacío.
  perform pg_temp.put_case('otherColor', pg_temp.as_user(v_owner, format(
    'select public.update_china_unit_state(%L::uuid, %L::jsonb)', pg_temp.id('c_a'), '{"color": "#112233"}'), true));
  perform pg_temp.put_fact('otherColorAudit', (select jsonb_build_object(
        'old', a.old_data -> 'counts_as_parts_arrival', 'new', a.new_data -> 'counts_as_parts_arrival')
      from public.audit_logs a
     where a.action = 'state_updated' and a.target_table = 'china_unit_states' and a.target_id = pg_temp.id('c_a')
     order by a.created_at desc, a.id desc limit 1));
  perform pg_temp.put_case('otherUnknownKey', pg_temp.as_user(v_owner, format(
    'select public.update_china_unit_state(%L::uuid, %L::jsonb)', pg_temp.id('c_a'), '{"bogus": 1}'), false));
  perform pg_temp.put_case('otherBlankName', pg_temp.as_user(v_owner, format(
    'select public.update_china_unit_state(%L::uuid, %L::jsonb)', pg_temp.id('c_a'), '{"name": "  "}'), false));

  -- Deja marcada «Llegada» (la fase que usan los casos de abajo).
  perform pg_temp.must(v_owner, format(
    'select public.update_china_unit_state(%L::uuid, %L::jsonb)', pg_temp.id('c_q'), '{"counts_as_parts_arrival": true}'));
  perform pg_temp.put_fact('markFinal', (select coalesce(jsonb_agg(name order by name), '[]'::jsonb) from public.china_unit_states where counts_as_parts_arrival));
end
$sonda$;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- «Llegó» para una unidad: la MISMA tabla de casos de E2 (§3.3). 2026-03-10 02:00 UTC es el 9 de marzo
-- a las 22:00 en Bolivia.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
do $sonda$
declare
  v_owner uuid := pg_temp.id('owner');
  v_a uuid := pg_temp.id('c_a');
  v_q uuid := pg_temp.id('c_q');
  v_c uuid := pg_temp.id('c_c');
  v_e uuid := pg_temp.id('c_e');
  v_f uuid := pg_temp.id('c_f');
  v_nil constant uuid := '00000000-0000-0000-0000-00000000c6ff';
  v_u jsonb;
  v_label text;
  v_rows jsonb := '{}'::jsonb;
begin
  v_u := jsonb_build_object(
    'llegó (en la fase, con historial)',  pg_temp.mk_unit('C6 r1', v_q, v_owner),
    'llegó (la primera entrada de dos)',  pg_temp.mk_unit('C6 r2', v_q, v_owner),
    'llegó y después terminó',            pg_temp.mk_unit('C6 r3', v_e, v_owner),
    'pasó (en la fase, sin historial)',   pg_temp.mk_unit('C6 r4', v_q, v_owner),
    'pasó (más adelante, no final)',      pg_temp.mk_unit('C6 r5', v_c, v_owner),
    'terminó sin llegar (final después)', pg_temp.mk_unit('C6 r6', v_e, v_owner),
    'terminó sin llegar (final antes)',   pg_temp.mk_unit('C6 r7', v_f, v_owner),
    'pendiente',                          pg_temp.mk_unit('C6 r8', v_a, v_owner));
  insert into public.china_unit_state_history (unit_id, from_state_id, to_state_id, changed_by, changed_at) values
    ((v_u ->> 'llegó (en la fase, con historial)')::uuid, null, v_a, v_owner, '2026-03-08 12:00:00+00'),
    ((v_u ->> 'llegó (en la fase, con historial)')::uuid, v_a, v_q, v_owner, '2026-03-10 02:00:00+00'),
    ((v_u ->> 'llegó (la primera entrada de dos)')::uuid, null, v_a, v_owner, '2026-03-08 12:00:00+00'),
    ((v_u ->> 'llegó (la primera entrada de dos)')::uuid, v_a, v_q, v_owner, '2026-03-10 02:00:00+00'),
    ((v_u ->> 'llegó (la primera entrada de dos)')::uuid, v_q, v_c, v_owner, '2026-03-12 12:00:00+00'),
    ((v_u ->> 'llegó (la primera entrada de dos)')::uuid, v_c, v_q, v_owner, '2026-03-20 12:00:00+00'),
    ((v_u ->> 'llegó y después terminó')::uuid, null, v_a, v_owner, '2026-03-08 12:00:00+00'),
    ((v_u ->> 'llegó y después terminó')::uuid, v_a, v_q, v_owner, '2026-03-10 02:00:00+00'),
    ((v_u ->> 'llegó y después terminó')::uuid, v_q, v_e, v_owner, '2026-03-15 12:00:00+00'),
    ((v_u ->> 'pasó (más adelante, no final)')::uuid, null, v_a, v_owner, '2026-03-08 12:00:00+00'),
    ((v_u ->> 'pasó (más adelante, no final)')::uuid, v_a, v_c, v_owner, '2026-03-09 12:00:00+00'),
    ((v_u ->> 'terminó sin llegar (final después)')::uuid, null, v_a, v_owner, '2026-03-08 12:00:00+00'),
    ((v_u ->> 'terminó sin llegar (final después)')::uuid, v_a, v_e, v_owner, '2026-03-09 12:00:00+00'),
    ((v_u ->> 'terminó sin llegar (final antes)')::uuid, null, v_a, v_owner, '2026-03-08 12:00:00+00'),
    ((v_u ->> 'terminó sin llegar (final antes)')::uuid, v_a, v_f, v_owner, '2026-03-09 12:00:00+00'),
    ((v_u ->> 'pendiente')::uuid, null, v_a, v_owner, '2026-03-08 12:00:00+00');
  -- Guarda el id de cada unidad por etiqueta para las secciones siguientes.
  for v_label in select jsonb_object_keys(v_u) loop
    perform pg_temp.setid('unit:' || v_label, (v_u ->> v_label)::uuid);
    v_rows := v_rows || jsonb_build_object(v_label, pg_temp.reached_json(v_owner, format(
      'select * from public._china_unit_reached_state(%L::uuid, %L::uuid)', v_u ->> v_label, v_q)));
  end loop;
  v_rows := v_rows || jsonb_build_object(
    'no existe', pg_temp.reached_json(v_owner, format(
      'select * from public._china_unit_reached_state(%L::uuid, %L::uuid)', v_nil, v_q)),
    'la fase no existe', pg_temp.reached_json(v_owner, format(
      'select * from public._china_unit_reached_state(%L::uuid, %L::uuid)', v_u ->> 'pendiente', v_nil)),
    'sin unidad (null)', pg_temp.reached_json(v_owner,
      'select * from public._china_unit_reached_state(null, null)'));
  perform pg_temp.put_fact('reached', v_rows);
end
$sonda$;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- La llegada de cada proyecto (part_projects_vehicle_status): una unidad China por caso, un vehículo USA,
-- un externo con y sin fecha manual, y una venta suelta.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
do $sonda$
declare
  v_owner uuid := pg_temp.id('owner');
  v_label text;
  v_ids uuid[] := '{}'::uuid[];
  v_pid uuid;
  v_vstate uuid;
  v_veh uuid;
  v_ext uuid;
begin
  -- Un proyecto por unidad de la tabla de «llegó».
  for v_label in
    select substr(k, 1) from (values
      ('llegó (en la fase, con historial)'), ('llegó (la primera entrada de dos)'), ('llegó y después terminó'),
      ('pasó (en la fase, sin historial)'), ('pasó (más adelante, no final)'),
      ('terminó sin llegar (final después)'), ('terminó sin llegar (final antes)'), ('pendiente')) t(k)
  loop
    v_pid := pg_temp.mk_project(v_label, pg_temp.id('unit:' || v_label), v_owner);
    perform pg_temp.setid('project:' || v_label, v_pid);
    v_ids := v_ids || v_pid;
  end loop;

  -- El transporte de una de ellas: la llegada estimada sale de china_unit_transport.
  insert into public.china_unit_transport (unit_id, container_number, eta, departed_at)
  values (pg_temp.id('unit:llegó (en la fase, con historial)'), 'SONDAC6-ETA', date '2026-12-01', date '2026-10-15');

  -- USA: una fase marcada como llegada, un vehículo que entró a ella, su proyecto.
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_initial)
  values ('Sonda C6 V antes', '{owner,admin}', v_owner, 9900, true) returning id into v_vstate;
  perform pg_temp.setid('v_a', v_vstate);
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda C6 V llegada', '{owner,admin}', v_owner, 9901) returning id into v_vstate;
  perform pg_temp.setid('v_q', v_vstate);
  perform pg_temp.must(v_owner, format(
    'select public.update_vehicle_state(%L::uuid, %L::jsonb)', v_vstate, '{"counts_as_parts_arrival": true}'));
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SC6USA0001', 'Sonda C6 USA', 'X', 'Y', v_owner, v_owner, v_vstate) returning id into v_veh;
  perform pg_temp.setid('vehicle', v_veh);
  insert into public.vehicle_state_history (vehicle_id, from_state_id, to_state_id, changed_by, changed_at) values
    (v_veh, null, pg_temp.id('v_a'), v_owner, '2026-03-08 12:00:00+00'),
    (v_veh, pg_temp.id('v_a'), v_vstate, v_owner, '2026-03-10 02:00:00+00');
  insert into public.vehicle_transport (vehicle_id, eta) values (v_veh, date '2026-12-09');
  insert into public.part_projects (vehicle_id, vehicle_label, client_name, created_by)
  values (v_veh, 'USA vinculado', 'Cliente C6', v_owner) returning id into v_pid;
  perform pg_temp.setid('project:usa', v_pid);
  v_ids := v_ids || v_pid;

  -- Externo con fecha manual, externo sin fecha, y una venta suelta.
  insert into public.part_projects (vehicle_label, client_name, vehicle_arrived_on, created_by)
  values ('externo con fecha', 'Cliente C6', date '2026-04-02', v_owner) returning id into v_pid;
  v_ids := v_ids || v_pid;
  insert into public.part_projects (vehicle_label, client_name, created_by)
  values ('externo sin fecha', 'Cliente C6', v_owner) returning id into v_pid;
  v_ids := v_ids || v_pid;
  insert into public.part_projects (vehicle_label, client_name, kind, created_by)
  values ('Venta suelta', 'Cliente C6', 'loose_sale', v_owner) returning id into v_pid;
  v_ids := v_ids || v_pid;

  perform pg_temp.put_fact('arrival', (
    select coalesce(jsonb_object_agg(p.vehicle_label, jsonb_build_object(
             'status', s.status, 'basis', s.basis, 'arrivedOn', s.arrived_on, 'eta', s.eta,
             'phase', s.phase_name, 'endedIn', s.ended_in, 'flow', s.flow)), '{}'::jsonb)
      from public.part_projects_vehicle_status(v_ids) s
      join public.part_projects p on p.id = s.project_id));

  -- Sin ninguna fase de China marcada: «sin fase de llegada» para el flujo de la unidad (y nada
  -- cambia para USA ni para el externo).
  perform pg_temp.must(v_owner, format(
    'select public.update_china_unit_state(%L::uuid, %L::jsonb)', pg_temp.id('c_q'), '{"counts_as_parts_arrival": false}'));
  perform pg_temp.put_fact('arrivalUnconfigured', (
    select coalesce(jsonb_object_agg(p.vehicle_label, jsonb_build_object(
             'status', s.status, 'basis', s.basis, 'arrivedOn', s.arrived_on, 'phase', s.phase_name, 'flow', s.flow)), '{}'::jsonb)
      from public.part_projects_vehicle_status(v_ids) s
      join public.part_projects p on p.id = s.project_id
     where p.vehicle_label in ('pendiente', 'llegó (en la fase, con historial)', 'USA vinculado', 'externo con fecha')));
  perform pg_temp.must(v_owner, format(
    'select public.update_china_unit_state(%L::uuid, %L::jsonb)', pg_temp.id('c_q'), '{"counts_as_parts_arrival": true}'));

  -- Los bordes del arreglo: nulo, vacío, un subconjunto.
  perform pg_temp.put_fact('arrivalEdges', jsonb_build_object(
    'null', (select count(*) from public.part_projects_vehicle_status(null)),
    'empty', (select count(*) from public.part_projects_vehicle_status(array[]::uuid[])),
    'subset', (select count(*) from public.part_projects_vehicle_status(array[pg_temp.id('project:usa')]))));

  -- Quien sólo lee repuestos ve lo mismo que el dueño (la RLS aditiva le deja leer la unidad y su historial).
  perform pg_temp.put_fact('arrivalAsReadOnly', pg_temp.rows_as(pg_temp.id('a_read'), format(
    'select p.vehicle_label, s.status, s.arrived_on, s.eta, s.flow from public.part_projects_vehicle_status(%L::uuid[]) s join public.part_projects p on p.id = s.project_id where p.vehicle_label in (''llegó (en la fase, con historial)'', ''pendiente'', ''pasó (en la fase, sin historial)'')', v_ids)));
end
$sonda$;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- Vincular una unidad a un proyecto: una por proyecto, excluyente con el vehículo, sólo si se la ve.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
do $sonda$
declare
  v_owner uuid := pg_temp.id('owner');
  v_a_read uuid := pg_temp.id('a_read');
  v_a_write uuid := pg_temp.id('a_write');
  v_a_both uuid := pg_temp.id('a_both');
  v_s uuid := pg_temp.id('c_a');
  v_l1 uuid; v_l2 uuid; v_l3 uuid; v_l4 uuid;
  v_nil constant uuid := '00000000-0000-0000-0000-00000000c6fe';
  v_res jsonb;
  v_pid uuid;
  v_veh2 uuid;
begin
  v_l1 := pg_temp.mk_unit('Sonda C6 L1', v_s, v_owner);
  v_l2 := pg_temp.mk_unit('Sonda C6 L2', v_s, v_owner);
  v_l3 := pg_temp.mk_unit('Sonda C6 L3', v_s, v_owner);
  v_l4 := pg_temp.mk_unit('Sonda C6 L4 nunca vinculada', v_s, v_owner);
  perform pg_temp.setid('l1', v_l1); perform pg_temp.setid('l2', v_l2);
  perform pg_temp.setid('l3', v_l3); perform pg_temp.setid('l4', v_l4);
  update public.china_units set vin = 'VINC6L1', notes = 'nota L1' where id = v_l1;

  -- Transporte e historial de las cuatro (para medir las tres tablas).
  insert into public.china_unit_transport (unit_id, container_number, eta)
  values (v_l1, 'SONDAC6-L1', date '2026-12-20'), (v_l2, 'SONDAC6-L2', date '2026-12-21'),
         (v_l3, 'SONDAC6-L3', date '2026-12-22'), (v_l4, 'SONDAC6-L4', date '2026-12-23');
  insert into public.china_unit_state_history (unit_id, from_state_id, to_state_id, changed_by) values
    (v_l1, null, v_s, v_owner), (v_l2, null, v_s, v_owner), (v_l3, null, v_s, v_owner), (v_l4, null, v_s, v_owner);

  -- Quien sólo tiene parts.project.read y NINGÚN proyecto vincula una de las cuatro: no lee ninguna.
  perform pg_temp.put_fact('readBefore', jsonb_build_object(
    'units', pg_temp.rows_as(v_a_read, 'select model_label from public.china_units where model_label like ''Sonda C6 L%'''),
    'transport', pg_temp.rows_as(v_a_read, 'select container_number from public.china_unit_transport where container_number like ''SONDAC6-L%'''),
    'history', pg_temp.n_as(v_a_read, format('select count(*) from public.china_unit_state_history where unit_id in (%L::uuid, %L::uuid, %L::uuid, %L::uuid)', v_l1, v_l2, v_l3, v_l4))));

  -- El dueño crea el proyecto de L1 (la política de INSERT pide parts.project.write; el trigger, ver la unidad).
  perform pg_temp.put_case('linkOwner', pg_temp.as_user(v_owner, format(
    'insert into public.part_projects (vehicle_label, client_name, china_unit_id, created_by) values (''Sonda C6 proyecto L1'', ''Cliente C6'', %L::uuid, %L::uuid)', v_l1, v_owner), true));
  select id into v_pid from public.part_projects where vehicle_label = 'Sonda C6 proyecto L1';
  perform pg_temp.setid('project:l1', v_pid);

  -- La misma unidad, otro proyecto: un mensaje legible (y el índice único es el respaldo).
  perform pg_temp.put_case('linkTwice', pg_temp.as_user(v_owner, format(
    'insert into public.part_projects (vehicle_label, client_name, china_unit_id, created_by) values (''Sonda C6 otra vez'', ''Cliente C6'', %L::uuid, %L::uuid)', v_l1, v_owner), false));
  perform pg_temp.put_case('linkTwiceIndex', pg_temp.as_role('postgres', format(
    'alter table public.part_projects disable trigger trg_part_projects_china_unit; insert into public.part_projects (vehicle_label, client_name, china_unit_id, created_by) values (''Sonda C6 índice'', ''Cliente C6'', %L::uuid, %L::uuid)', v_l1, v_owner), false));

  -- Excluyente con un vehículo USA y con la venta suelta (CHECK).
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SC6USA0002', 'Sonda C6 USA sin proyecto', 'X', 'Y', v_owner, v_owner, pg_temp.id('v_a')) returning id into v_veh2;
  perform pg_temp.put_case('linkWithVehicle', pg_temp.as_role('postgres', format(
    'insert into public.part_projects (vehicle_id, vehicle_label, client_name, china_unit_id, created_by) values (%L::uuid, ''Sonda C6 ambos'', ''Cliente C6'', %L::uuid, %L::uuid)', v_veh2, v_l2, v_owner), false));
  perform pg_temp.put_case('linkLooseSale', pg_temp.as_role('postgres', format(
    'insert into public.part_projects (kind, vehicle_label, client_name, china_unit_id, created_by) values (''loose_sale'', ''Venta suelta'', ''Cliente C6'', %L::uuid, %L::uuid)', v_l2, v_owner), false));

  -- Quien escribe proyectos pero NO ve China (a_write) no vincula: «no existe» y «no la ves» dan lo mismo.
  perform pg_temp.put_case('linkCannotSee', pg_temp.as_user(v_a_write, format(
    'insert into public.part_projects (vehicle_label, client_name, china_unit_id, created_by) values (''Sonda C6 a ciegas'', ''Cliente C6'', %L::uuid, %L::uuid)', v_l2, v_a_write), false));
  perform pg_temp.put_case('linkNonexistent', pg_temp.as_user(v_a_write, format(
    'insert into public.part_projects (vehicle_label, client_name, china_unit_id, created_by) values (''Sonda C6 inexistente'', ''Cliente C6'', %L::uuid, %L::uuid)', v_nil, v_a_write), false));
  -- Una unidad que un proyecto YA vincula la ve cualquiera que lea repuestos (la política aditiva): a_write
  -- sí la ve, así que el rechazo es el legible de «ya tiene un proyecto», sin revelar nada nuevo.
  perform pg_temp.put_case('linkAlreadyLinked', pg_temp.as_user(v_a_write, format(
    'insert into public.part_projects (vehicle_label, client_name, china_unit_id, created_by) values (''Sonda C6 ya vinculada'', ''Cliente C6'', %L::uuid, %L::uuid)', v_l1, v_a_write), false));

  -- Quien escribe y ve China (a_both) sí vincula.
  perform pg_temp.put_case('linkBoth', pg_temp.as_user(v_a_both, format(
    'insert into public.part_projects (vehicle_label, client_name, china_unit_id, created_by) values (''Sonda C6 proyecto L2'', ''Cliente C6'', %L::uuid, %L::uuid)', v_l2, v_a_both), true));
  select id into v_pid from public.part_projects where vehicle_label = 'Sonda C6 proyecto L2';
  perform pg_temp.setid('project:l2', v_pid);

  -- Editar otra cosa de un proyecto cuya unidad uno no ve NO se rechaza (el guardia sólo mira al vincular).
  perform pg_temp.put_case('editOtherField', pg_temp.as_user(v_a_write, format(
    'update public.part_projects set notes = ''nota'' where id = %L::uuid', v_pid), false));
  -- Pero re-vincular a otra unidad que no ve, sí.
  perform pg_temp.put_case('relinkCannotSee', pg_temp.as_user(v_a_write, format(
    'update public.part_projects set china_unit_id = %L::uuid where id = %L::uuid', v_l3, v_pid), false));
  -- Y quitar el vínculo siempre se puede.
  perform pg_temp.put_case('unlink', pg_temp.as_user(v_a_write, format(
    'update public.part_projects set china_unit_id = null where id = %L::uuid', v_pid), false));
end
$sonda$;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- LO QUE LEE QUIEN SÓLO TIENE parts.project.read: la unidad vinculada, y ninguna otra.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
do $sonda$
declare
  v_owner uuid := pg_temp.id('owner');
  v_a_read uuid := pg_temp.id('a_read');
  v_a_china uuid := pg_temp.id('a_china');
  v_l1 uuid := pg_temp.id('l1');
  v_l2 uuid := pg_temp.id('l2');
  v_l3 uuid := pg_temp.id('l3');
  v_l4 uuid := pg_temp.id('l4');
  v_s uuid := pg_temp.id('c_a');
begin
  -- L1 está vinculada (proyecto del dueño); L2 también (proyecto de a_both, pero con el vínculo QUITADO
  -- por el caso 'unlink' de arriba, que no persistió: sigue vinculada); L3 y L4 no.
  perform pg_temp.put_fact('readLinked', jsonb_build_object(
    'units', pg_temp.rows_as(v_a_read, 'select model_label, vin, client_name from public.china_units where model_label like ''Sonda C6 L%'''),
    'transport', pg_temp.rows_as(v_a_read, 'select container_number from public.china_unit_transport where container_number like ''SONDAC6-L%'''),
    'history', pg_temp.n_as(v_a_read, format('select count(*) from public.china_unit_state_history where unit_id in (%L::uuid, %L::uuid, %L::uuid, %L::uuid)', v_l1, v_l2, v_l3, v_l4))));

  -- Se vincula una más (L3, por el dueño) y la lista crece exactamente en esa.
  perform pg_temp.must(v_owner, format(
    'insert into public.part_projects (vehicle_label, client_name, china_unit_id, created_by) values (''Sonda C6 proyecto L3'', ''Cliente C6'', %L::uuid, %L::uuid)', v_l3, v_owner));
  perform pg_temp.put_fact('readLinkedMore', jsonb_build_object(
    'units', pg_temp.rows_as(v_a_read, 'select model_label from public.china_units where model_label like ''Sonda C6 L%'''),
    'transport', pg_temp.rows_as(v_a_read, 'select container_number from public.china_unit_transport where container_number like ''SONDAC6-L%''')));

  -- Quien lee China (china.unit.read) las ve todas, vinculadas o no: la política de siempre.
  perform pg_temp.put_fact('readChina', pg_temp.rows_as(v_a_china, 'select model_label from public.china_units where model_label like ''Sonda C6 L%'''));
  -- El dueño también.
  perform pg_temp.put_fact('readOwner', pg_temp.rows_as(v_owner, 'select model_label from public.china_units where model_label like ''Sonda C6 L%'''));

  -- La política aditiva NO escribe: ni UPDATE (0 filas) ni INSERT (42501) ni DELETE (42501).
  perform pg_temp.put_fact('writes', jsonb_build_object(
    'updateUnit', pg_temp.json_as(v_a_read, format('with u as (update public.china_units set notes = ''x'' where id = %L::uuid returning 1) select to_jsonb((select count(*) from u))', v_l1)),
    'updateTransport', pg_temp.json_as(v_a_read, format('with u as (update public.china_unit_transport set eta = date ''2030-01-01'' where unit_id = %L::uuid returning 1) select to_jsonb((select count(*) from u))', v_l1)),
    'insertTransport', pg_temp.as_user(v_a_read, format('insert into public.china_unit_transport (unit_id) values (%L::uuid)', v_l4), false),
    'insertHistory', pg_temp.as_user(v_a_read, format('insert into public.china_unit_state_history (unit_id, to_state_id) values (%L::uuid, %L::uuid)', v_l1, v_s), false),
    'deleteUnit', pg_temp.as_user(v_a_read, format('delete from public.china_units where id = %L::uuid', v_l1), false)));
  -- anon no lee nada de las tres tablas.
  perform pg_temp.put_fact('anonReads', jsonb_build_object(
    'units', pg_temp.as_role('anon', 'select * from public.china_units', false),
    'transport', pg_temp.as_role('anon', 'select * from public.china_unit_transport', false),
    'history', pg_temp.as_role('anon', 'select * from public.china_unit_state_history', false)));

  -- Las tres políticas aditivas: PERMISIVAS, SELECT, sólo authenticated, con la clave y el vínculo.
  perform pg_temp.put_fact('policies', (
    select coalesce(jsonb_agg(jsonb_build_object(
             'name', policyname, 'table', tablename, 'permissive', permissive, 'cmd', cmd, 'roles', roles,
             'hasKey', qual like '%has_permission(''parts.project.read''%',
             'hasLink', qual like '%part_projects%china_unit_id%',
             'withCheck', with_check) order by tablename), '[]'::jsonb)
      from pg_policies where schemaname = 'public' and policyname like '%: leer desde repuestos' and tablename like 'china_%'));
end
$sonda$;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- Una unidad con proyecto no se borra.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
do $sonda$
declare
  v_owner uuid := pg_temp.id('owner');
  v_l1 uuid := pg_temp.id('l1');
  v_l4 uuid := pg_temp.id('l4');
begin
  perform pg_temp.put_case('deleteWithProject', pg_temp.as_user(v_owner, format('select public.delete_china_unit(%L::uuid)', v_l1), false));
  perform pg_temp.put_case('deleteWithProjectDirect', pg_temp.as_role('postgres', format('delete from public.china_units where id = %L::uuid', v_l1), false));
  -- Una sin proyecto sí (su historial es el de su alta).
  perform pg_temp.put_case('deleteWithoutProject', pg_temp.as_user(v_owner, format('select public.delete_china_unit(%L::uuid)', v_l4), false));
  perform pg_temp.put_fact('deleteL1StillThere', to_jsonb(exists (select 1 from public.china_units where id = v_l1)));
end
$sonda$;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- Un repuesto espera a SU unidad (§3.3): «Listo» espera a «Llegada» de China.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
do $sonda$
declare
  v_owner uuid := pg_temp.id('owner');
  v_pa uuid := pg_temp.id('p_a');
  v_pw uuid := pg_temp.id('p_w');
  v_pwn uuid := pg_temp.id('p_wn');
  v_par uuid := pg_temp.id('p_ar');
  v_label text;
  v_item uuid;
  v_items jsonb := '{}'::jsonb;
  v_ext uuid;
  v_loose uuid;
  v_arr uuid[];
  v_move jsonb := '{}'::jsonb;
  v_arrived jsonb := '{}'::jsonb;
  v_bulk jsonb;
begin
  -- Un repuesto en la fase inicial de cada proyecto de la tabla (la unidad de cada caso).
  for v_label in
    select k from (values
      ('llegó (en la fase, con historial)'), ('pasó (en la fase, sin historial)'),
      ('terminó sin llegar (final después)'), ('pendiente')) t(k)
  loop
    v_item := pg_temp.mk_item('C6 ' || v_label, pg_temp.id('project:' || v_label), v_pa, v_owner);
    v_items := v_items || jsonb_build_object(v_label, v_item);
    perform pg_temp.setid('item:' || v_label, v_item);
  end loop;
  -- Un externo, una venta suelta y el proyecto de un vehículo USA: ninguna espera a China les aplica.
  insert into public.part_projects (vehicle_label, client_name, created_by) values ('Sonda C6 espera externo', 'Cliente C6', v_owner) returning id into v_ext;
  insert into public.part_projects (vehicle_label, client_name, kind, created_by) values ('Venta suelta', 'Cliente C6', 'loose_sale', v_owner) returning id into v_loose;
  v_items := v_items || jsonb_build_object(
    'externo', pg_temp.mk_item('C6 externo', v_ext, v_pa, v_owner),
    'venta suelta', pg_temp.mk_item('C6 suelta', v_loose, v_pa, v_owner),
    'vehículo USA', pg_temp.mk_item('C6 usa', pg_temp.id('project:usa'), v_pa, v_owner));

  -- «Listo» (espera bloqueante a «Llegada» de China) con cada caso: entra o no, y dice por qué.
  for v_label in select jsonb_object_keys(v_items) loop
    v_move := v_move || jsonb_build_object(v_label, pg_temp.as_user(v_owner, format(
      'select public.change_part_item_state(%L::uuid, %L::uuid)', v_items ->> v_label, v_pw), false));
  end loop;
  perform pg_temp.put_fact('partMoves', v_move);

  -- Una espera que SÓLO AVISA no frena, ni a la unidad pendiente.
  perform pg_temp.put_case('partWaitNonBlocking', pg_temp.as_user(v_owner, format(
    'select public.change_part_item_state(%L::uuid, %L::uuid)', v_items ->> 'pendiente', v_pwn), false));

  -- El dato project.vehicle_arrived (B5): se cumple con la fase de llegada de China.
  for v_label in
    select k from (values ('llegó (en la fase, con historial)'), ('pasó (en la fase, sin historial)'),
                          ('terminó sin llegar (final después)'), ('pendiente'), ('vehículo USA'), ('venta suelta'), ('externo')) t(k)
  loop
    v_arrived := v_arrived || jsonb_build_object(v_label, pg_temp.as_user(v_owner, format(
      'select public.change_part_item_state(%L::uuid, %L::uuid)', v_items ->> v_label, v_par), false));
  end loop;
  perform pg_temp.put_fact('arrivedField', v_arrived);

  -- El lote da un resultado por repuesto y mueve sólo a los que cumplen.
  v_arr := array[(v_items ->> 'pendiente')::uuid, (v_items ->> 'pasó (en la fase, sin historial)')::uuid, (v_items ->> 'externo')::uuid];
  perform pg_temp.put_fact('partBulk', pg_temp.json_as(v_owner, format(
    'select coalesce(jsonb_agg(jsonb_build_array(d.description, r.ok, r.error_code, r.reason) order by d.description), ''[]''::jsonb) from public.change_part_items_state(%L::uuid[], %L::uuid, null, null) r join public.part_items d on d.id = r.item_id', v_arr, v_pw)));
  perform pg_temp.put_fact('partBulkStates', (
    select coalesce(jsonb_object_agg(i.description, s.name), '{}'::jsonb)
      from public.part_items i join public.part_states s on s.id = i.current_state_id
     where i.id = any (v_arr)));

  -- La unidad llega DESPUÉS (pasa a «Llegada»): el mismo repuesto entra, y el movimiento deja la fila.
  update public.china_units set current_state_id = pg_temp.id('c_q') where id = pg_temp.id('unit:pendiente');
  insert into public.china_unit_state_history (unit_id, from_state_id, to_state_id, changed_by)
  values (pg_temp.id('unit:pendiente'), pg_temp.id('c_a'), pg_temp.id('c_q'), v_owner);
  perform pg_temp.put_case('partAfterArrival', pg_temp.as_user(v_owner, format(
    'select public.change_part_item_state(%L::uuid, %L::uuid)', v_items ->> 'pendiente', v_pw), false));
  perform pg_temp.put_fact('partMoveStateAfterBlocked', to_jsonb((
    select s.name from public.part_items i join public.part_states s on s.id = i.current_state_id
     where i.id = (v_items ->> 'terminó sin llegar (final después)')::uuid)));
  -- Vuelve a dejarla pendiente para que las secciones siguientes lean lo mismo.
  update public.china_units set current_state_id = pg_temp.id('c_a') where id = pg_temp.id('unit:pendiente');
  delete from public.china_unit_state_history
   where unit_id = pg_temp.id('unit:pendiente') and to_state_id = pg_temp.id('c_q');
end
$sonda$;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- Una unidad espera a SUS repuestos (§3.4): «Entregada» espera a «Instalado» de Repuestos.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
do $sonda$
declare
  v_owner uuid := pg_temp.id('owner');
  v_a_read uuid := pg_temp.id('a_read');
  v_a_china uuid := pg_temp.id('a_china');
  v_a uuid := pg_temp.id('c_a');
  v_d uuid := pg_temp.id('c_d');
  v_pa uuid := pg_temp.id('p_a');
  v_pq uuid := pg_temp.id('p_q');
  v_pe uuid := pg_temp.id('p_e');
  v_u jsonb := '{}'::jsonb;
  v_p jsonb := '{}'::jsonb;
  v_label text;
  v_i uuid;
  v_moves jsonb := '{}'::jsonb;
  v_ids uuid[] := '{}'::uuid[];
begin
  v_u := jsonb_build_object(
    'sin repuestos llegados', pg_temp.mk_unit('C6 w1', v_a, v_owner),
    'dos de tres',            pg_temp.mk_unit('C6 w2', v_a, v_owner),
    'un PERDIDO',             pg_temp.mk_unit('C6 w3', v_a, v_owner),
    'proyecto cerrado',       pg_temp.mk_unit('C6 w4', v_a, v_owner),
    'sin proyecto',           pg_temp.mk_unit('C6 w5', v_a, v_owner),
    'sólo sobrantes',         pg_temp.mk_unit('C6 w6', v_a, v_owner),
    'todos llegaron',         pg_temp.mk_unit('C6 w7', v_a, v_owner));
  for v_label in select jsonb_object_keys(v_u) loop
    perform pg_temp.setid('wunit:' || v_label, (v_u ->> v_label)::uuid);
    v_ids := v_ids || (v_u ->> v_label)::uuid;
    if v_label <> 'sin proyecto' then
      v_p := v_p || jsonb_build_object(v_label, pg_temp.mk_project('Sonda C6 w ' || v_label, (v_u ->> v_label)::uuid, v_owner));
    end if;
  end loop;

  -- w1: tres en la fase inicial (pendientes).
  perform pg_temp.mk_item('w1 a', (v_p ->> 'sin repuestos llegados')::uuid, v_pa, v_owner);
  perform pg_temp.mk_item('w1 b', (v_p ->> 'sin repuestos llegados')::uuid, v_pa, v_owner);
  perform pg_temp.mk_item('w1 c', (v_p ->> 'sin repuestos llegados')::uuid, v_pa, v_owner);
  -- w2: dos en «Instalado» (llegaron), uno pendiente.
  perform pg_temp.mk_item('w2 a', (v_p ->> 'dos de tres')::uuid, v_pq, v_owner);
  perform pg_temp.mk_item('w2 b', (v_p ->> 'dos de tres')::uuid, v_pq, v_owner);
  perform pg_temp.mk_item('w2 c', (v_p ->> 'dos de tres')::uuid, v_pa, v_owner);
  -- w3: dos llegaron y uno terminó en PERDIDO sin llegar: no frena.
  perform pg_temp.mk_item('w3 a', (v_p ->> 'un PERDIDO')::uuid, v_pq, v_owner);
  perform pg_temp.mk_item('w3 b', (v_p ->> 'un PERDIDO')::uuid, v_pq, v_owner);
  perform pg_temp.mk_item('w3 c', (v_p ->> 'un PERDIDO')::uuid, v_pe, v_owner);
  -- w4: un pendiente pero el proyecto está CERRADO: la espera no aplica.
  perform pg_temp.mk_item('w4 a', (v_p ->> 'proyecto cerrado')::uuid, v_pa, v_owner);
  update public.part_projects set closed_at = now() where id = (v_p ->> 'proyecto cerrado')::uuid;
  -- w6: sólo un sobrante (stock): no cuenta para la unidad.
  v_i := pg_temp.mk_item('w6 stock', (v_p ->> 'sólo sobrantes')::uuid, v_pa, v_owner);
  update public.part_items set surplus_at = now(), surplus_note = 'sobrante de la sonda' where id = v_i;
  -- w7: todos llegaron.
  perform pg_temp.mk_item('w7 a', (v_p ->> 'todos llegaron')::uuid, v_pq, v_owner);
  perform pg_temp.mk_item('w7 b', (v_p ->> 'todos llegaron')::uuid, v_pq, v_owner);

  -- «Entregada» pide que no quede ningún repuesto en curso sin llegar a «Instalado».
  for v_label in select jsonb_object_keys(v_u) loop
    v_moves := v_moves || jsonb_build_object(v_label, pg_temp.as_user(v_owner, format(
      'select public.change_china_unit_state(%L::uuid, %L::uuid)', v_u ->> v_label, v_d), false));
  end loop;
  perform pg_temp.put_fact('unitMoves', v_moves);

  -- Un rechazo no mueve a nadie.
  perform pg_temp.put_fact('unitStateAfterBlocked', to_jsonb((
    select s.name from public.china_units u join public.china_unit_states s on s.id = u.current_state_id
     where u.id = (v_u ->> 'sin repuestos llegados')::uuid)));

  -- El lote: mueve sólo a los que cumplen.
  perform pg_temp.put_fact('unitBulk', pg_temp.json_as(v_owner, format(
    'select coalesce(jsonb_agg(jsonb_build_array(u.model_label, r.ok, r.error_code, r.reason) order by u.model_label), ''[]''::jsonb) from public.change_china_units_state(%L::uuid[], %L::uuid, null, null) r join public.china_units u on u.id = r.unit_id', v_ids, v_d)));

  -- china_unit_waits: sólo números, sólo con china.unit.read, y una espera que no aplica no devuelve fila.
  perform pg_temp.put_fact('unitWaits', jsonb_build_object(
    'owner', pg_temp.rows_as(v_owner, format('select u.model_label, w.wait_state_name, w.is_blocking, w.total, w.arrived, w.ended, w.pending, w.label from public.china_unit_waits(%L::uuid[]) w join public.china_units u on u.id = w.unit_id', v_ids)),
    'readsChina', pg_temp.n_as(v_a_china, format('select count(*) from public.china_unit_waits(%L::uuid[])', v_ids)),
    'readsPartsOnly', pg_temp.n_as(v_a_read, format('select count(*) from public.china_unit_waits(%L::uuid[])', v_ids)),
    'keys', (select to_jsonb(array_agg(k order by k)) from jsonb_object_keys(
              pg_temp.first_as(v_owner, format('select * from public.china_unit_waits(%L::uuid[])', v_ids))) k)));
end
$sonda$;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- La configuración: una fase de Repuestos espera a una fase de China (o de USA) por la misma RPC; la
-- bitácora la nombra; el CHECK pide EXACTAMENTE UNA columna; y la fase esperada no se borra.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
do $sonda$
declare
  v_owner uuid := pg_temp.id('owner');
  v_a_read uuid := pg_temp.id('a_read');
  v_nil constant uuid := '00000000-0000-0000-0000-00000000c6fd';
  v_new uuid;
  v_req_china uuid;
  v_req_usa uuid;
  v_cq uuid := pg_temp.id('c_q');
  v_vq uuid := pg_temp.id('v_q');
  v_audit jsonb;
  v_free uuid;
  v_awaited uuid;
begin
  insert into public.part_states (name, created_by, sort_order) values ('Sonda C6 Nueva', v_owner, 9820) returning id into v_new;
  perform pg_temp.setid('p_new', v_new);

  -- Una espera a China por add_part_state_wait: la RPC resuelve a qué flujo pertenece el id.
  perform pg_temp.put_case('addChinaWait', pg_temp.as_user(v_owner, format(
    'select public.add_part_state_wait(%L::uuid, %L::uuid, true)', v_new, v_cq), true));
  select id into v_req_china from public.part_state_requirements where state_id = v_new and wait_china_state_id = v_cq;
  perform pg_temp.put_case('addChinaWaitTwice', pg_temp.as_user(v_owner, format(
    'select public.add_part_state_wait(%L::uuid, %L::uuid, true)', v_new, v_cq), false));
  -- Y a USA, por la misma RPC: la columna de siempre.
  perform pg_temp.put_case('addUsaWait', pg_temp.as_user(v_owner, format(
    'select public.add_part_state_wait(%L::uuid, %L::uuid, false)', v_new, v_vq), true));
  select id into v_req_usa from public.part_state_requirements where state_id = v_new and wait_vehicle_state_id = v_vq;
  perform pg_temp.put_case('addUsaWaitTwice', pg_temp.as_user(v_owner, format(
    'select public.add_part_state_wait(%L::uuid, %L::uuid, false)', v_new, v_vq), false));
  -- Un id que no existe en ninguno de los dos flujos: el mismo rechazo de siempre.
  perform pg_temp.put_case('addUnknownWait', pg_temp.as_user(v_owner, format(
    'select public.add_part_state_wait(%L::uuid, %L::uuid, false)', v_new, v_nil), false));
  perform pg_temp.put_case('addWaitNoPermission', pg_temp.as_user(v_a_read, format(
    'select public.add_part_state_wait(%L::uuid, %L::uuid, false)', v_new, v_cq), false));
  perform pg_temp.put_fact('waitRows', (
    select jsonb_agg(jsonb_build_object('kind', kind, 'china', wait_china_state_id is not null, 'usa', wait_vehicle_state_id is not null,
                                         'blocking', is_blocking) order by is_blocking desc)
      from public.part_state_requirements where state_id = v_new));

  -- La bitácora nombra la espera a China (y a USA como siempre).
  perform pg_temp.must(v_owner, format('select public.set_part_state_requirement_blocking(%L::uuid, false)', v_req_china));
  perform pg_temp.must(v_owner, format('select public.remove_part_state_requirement(%L::uuid)', v_req_china));
  perform pg_temp.must(v_owner, format('select public.set_part_state_requirement_blocking(%L::uuid, true)', v_req_usa));
  perform pg_temp.put_fact('waitAudit', (
    select coalesce(jsonb_agg(jsonb_build_array(a.action, coalesce(a.new_data ->> 'name', a.old_data ->> 'name'), a.new_data ->> 'wait_flow') order by a.created_at, a.id), '[]'::jsonb)
      from public.audit_logs a
     where a.target_table = 'part_state_requirements' and a.target_id in (v_req_china, v_req_usa)));

  -- El CHECK: exactamente UNA columna wait_*.
  perform pg_temp.put_case('checkBoth', pg_temp.as_role('postgres', format(
    'insert into public.part_state_requirements (state_id, kind, wait_vehicle_state_id, wait_china_state_id) values (%L::uuid, ''wait'', %L::uuid, %L::uuid)', pg_temp.id('p_c'), v_vq, v_cq), false));
  perform pg_temp.put_case('checkNone', pg_temp.as_role('postgres', format(
    'insert into public.part_state_requirements (state_id, kind) values (%L::uuid, ''wait'')', pg_temp.id('p_c')), false));
  perform pg_temp.put_case('checkFieldWithChina', pg_temp.as_role('postgres', format(
    'insert into public.part_state_requirements (state_id, kind, field_key, wait_china_state_id) values (%L::uuid, ''field'', ''item.eta'', %L::uuid)', pg_temp.id('p_c'), v_cq), false));
  perform pg_temp.put_case('checkWaitWithQuantity', pg_temp.as_role('postgres', format(
    'insert into public.part_state_requirements (state_id, kind, wait_china_state_id, min_files) values (%L::uuid, ''wait'', %L::uuid, 2)', pg_temp.id('p_c'), v_cq), false));
  -- Una fase no espera dos veces a la misma de China: el índice único parcial.
  perform pg_temp.put_case('uniqueChinaWait', pg_temp.as_role('postgres', format(
    'insert into public.part_state_requirements (state_id, kind, wait_china_state_id) values (%L::uuid, ''wait'', %L::uuid)', pg_temp.id('p_w'), v_cq), false));

  -- La fase esperada no se borra: el mensaje dice cuáles la esperan, y la FK es la red. (Con unidades en
  -- la fase manda el mensaje de siempre, el de C2: «están en esta fase ahora mismo».)
  perform pg_temp.put_case('deleteStateWithUnits', pg_temp.as_user(v_owner, format('select public.delete_china_unit_state(%L::uuid)', v_cq), false));
  insert into public.china_unit_states (name, created_by, sort_order) values ('Sonda C6 C esperada', v_owner, 9891) returning id into v_awaited;
  insert into public.part_state_requirements (state_id, kind, wait_china_state_id, created_by)
  values (pg_temp.id('p_c'), 'wait', v_awaited, v_owner);
  perform pg_temp.put_case('deleteAwaitedByOne', pg_temp.as_user(v_owner, format('select public.delete_china_unit_state(%L::uuid)', v_awaited), false));
  insert into public.part_state_requirements (state_id, kind, wait_china_state_id, created_by)
  values (pg_temp.id('p_e'), 'wait', v_awaited, v_owner);
  perform pg_temp.put_case('deleteAwaitedByTwo', pg_temp.as_user(v_owner, format('select public.delete_china_unit_state(%L::uuid)', v_awaited), false));
  perform pg_temp.put_case('deleteAwaitedFk', pg_temp.as_role('postgres', format('delete from public.china_unit_states where id = %L::uuid', v_awaited), false));
  -- Una fase de China que nadie espera, sin unidades, se borra como siempre (C2).
  insert into public.china_unit_states (name, created_by, sort_order) values ('Sonda C6 C libre', v_owner, 9890) returning id into v_free;
  perform pg_temp.put_case('deleteFreeChinaState', pg_temp.as_user(v_owner, format(
    'select public.delete_china_unit_state(%L::uuid)', v_free), false));
end
$sonda$;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- Viajar juntos con una unidad (§5.4): el transporte efectivo, el contenedor y la cuenta de repuestos.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
do $sonda$
declare
  v_owner uuid := pg_temp.id('owner');
  v_a_read uuid := pg_temp.id('a_read');
  v_a_china uuid := pg_temp.id('a_china');
  v_s uuid := pg_temp.id('c_a');
  v_pa uuid := pg_temp.id('p_a');
  v_co uuid;
  v_co_own uuid;
  v_port_o uuid;
  v_port_d uuid;
  v_unit uuid;
  v_unit2 uuid;
  v_prj uuid;
  v_prj2 uuid;
  v_ext uuid;
  v_i_travel uuid;
  v_i_travel2 uuid;
  v_i_own uuid;
  v_i_stock uuid;
  v_i_usa uuid;
  v_i_ext uuid;
  v_veh_prj uuid := pg_temp.id('project:usa');
  v_all uuid[];
  v_live uuid[];
begin
  insert into public.contact_companies (name, relation, city, address, phone, email, notes, visibility, owner_id)
  values ('Sonda C6 Naviera', 'company', 'Santa Cruz', 'Calle Sonda', '555-0000', 'a@sonda-c6.invalid', 'nota', 'shared', v_owner) returning id into v_co;
  insert into public.contact_companies (name, relation, city, address, phone, email, notes, visibility, owner_id)
  values ('Sonda C6 Naviera propia', 'company', 'Santa Cruz', 'Calle Sonda', '555-0000', 'b@sonda-c6.invalid', 'nota', 'shared', v_owner) returning id into v_co_own;
  insert into public.ports (name, latitude, longitude, created_by) values ('Sonda C6 Puerto O', 1, 1, v_owner) returning id into v_port_o;
  insert into public.ports (name, latitude, longitude, created_by) values ('Sonda C6 Puerto D', 2, 2, v_owner) returning id into v_port_d;

  v_unit := pg_temp.mk_unit('Sonda C6 viaja', v_s, v_owner);
  v_unit2 := pg_temp.mk_unit('Sonda C6 otra del contenedor', v_s, v_owner);
  insert into public.china_unit_transport (unit_id, carrier_company_id, origin_port_id, destination_port_id, container_number, departed_at, eta)
  values (v_unit, v_co, v_port_o, v_port_d, 'SONDAC6-777', date '2026-10-01', date '2026-11-20'),
         (v_unit2, v_co, v_port_o, v_port_d, ' sondac6-777 ', date '2026-10-02', date '2026-11-22');
  v_prj := pg_temp.mk_project('Sonda C6 proyecto que viaja', v_unit, v_owner);
  v_prj2 := pg_temp.mk_project('Sonda C6 proyecto de la otra', v_unit2, v_owner);
  insert into public.part_projects (vehicle_label, client_name, created_by) values ('Sonda C6 externo que viaja', 'Cliente C6', v_owner) returning id into v_ext;

  v_i_travel := pg_temp.mk_item('C6 viaja 1', v_prj, v_pa, v_owner);
  v_i_travel2 := pg_temp.mk_item('C6 viaja 2', v_prj, v_pa, v_owner);
  v_i_own := pg_temp.mk_item('C6 propio', v_prj, v_pa, v_owner);
  v_i_stock := pg_temp.mk_item('C6 viaja pero es stock', v_prj, v_pa, v_owner);
  v_i_ext := pg_temp.mk_item('C6 del externo', v_ext, v_pa, v_owner);
  v_i_usa := pg_temp.mk_item('C6 viaja con el USA', v_veh_prj, v_pa, v_owner);
  perform pg_temp.mk_item('C6 de la otra viaja', v_prj2, v_pa, v_owner);
  update public.part_items set container_number = 'SONDAC6-777', eta = date '2026-11-30' where id = v_i_own;
  perform pg_temp.setid('t:viaja1', v_i_travel); perform pg_temp.setid('t:viaja2', v_i_travel2);
  perform pg_temp.setid('t:propio', v_i_own);    perform pg_temp.setid('t:stock', v_i_stock);
  perform pg_temp.setid('t:externo', v_i_ext);   perform pg_temp.setid('t:usa', v_i_usa);
  perform pg_temp.setid('t:unit', v_unit);       perform pg_temp.setid('t:unit2', v_unit2);
  perform pg_temp.setid('t:carrier', v_co);

  -- Marcar «viaja con el vehículo» (con la unidad): el trigger vacía las seis columnas propias.
  perform pg_temp.put_case('travelOn', pg_temp.as_user(v_owner, format(
    'update public.part_items set transport_follows = ''vehicle'' where id in (%L::uuid, %L::uuid, %L::uuid)', v_i_travel, v_i_travel2, v_i_stock), true));
  -- Un externo no tiene unidad ni vehículo con quien viajar.
  perform pg_temp.put_case('travelExternal', pg_temp.as_user(v_owner, format(
    'update public.part_items set transport_follows = ''vehicle'' where id = %L::uuid', v_i_ext), false));
  -- Un repuesto del proyecto de un VEHÍCULO USA viaja como siempre (regresión).
  perform pg_temp.put_case('travelUsa', pg_temp.as_user(v_owner, format(
    'update public.part_items set transport_follows = ''vehicle'' where id = %L::uuid', v_i_usa), true));
  update public.part_items set surplus_at = now(), surplus_note = 'sobrante de la sonda' where id = v_i_stock;

  perform pg_temp.put_fact('effective', (
    select coalesce(jsonb_object_agg(i.description, jsonb_build_object(
             'source', t.source, 'container', t.container_number, 'eta', t.eta, 'departed', t.departed_at,
             'carrier', c.name, 'origin', po.name, 'destination', pd.name)), '{}'::jsonb)
      from public.part_item_transport t
      join public.part_items i on i.id = t.item_id
      left join public.contact_companies c on c.id = t.carrier_company_id
      left join public.ports po on po.id = t.origin_port_id
      left join public.ports pd on pd.id = t.destination_port_id
     where i.description like 'C6 %' and i.description in ('C6 viaja 1', 'C6 propio', 'C6 viaja con el USA', 'C6 del externo')));
  perform pg_temp.put_fact('ownColumnsEmpty', (
    select jsonb_object_agg(i.description, i.container_number is null and i.eta is null and i.carrier_company_id is null)
      from public.part_items i where i.id in (v_i_travel, v_i_own)));

  -- La llegada estimada del repuesto SIGUE a la de la unidad (se lee, no se copia).
  update public.china_unit_transport set eta = date '2026-12-24' where unit_id = v_unit;
  perform pg_temp.put_fact('etaFollows', (select to_jsonb(eta) from public.part_item_transport where item_id = v_i_travel));

  -- La hoja de contenedores de Repuestos: los que viajan con la unidad figuran en su contenedor (junto a
  -- los que lo escribieron a mano), y la hoja de China cuenta los que viajan.
  v_all := array[pg_temp.id('p_a'), pg_temp.id('p_q'), pg_temp.id('p_c'), pg_temp.id('p_e')];
  v_live := array[v_s, pg_temp.id('c_q')];
  perform pg_temp.put_fact('partContainers', pg_temp.rows_as(v_owner, format(
    'select container, item_count, first_eta, last_eta from public.part_container_groups(%L::uuid[], ''%%SONDAC6-777%%'', 25, 0) g', v_all)));
  perform pg_temp.put_fact('chinaContainers', jsonb_build_object(
    'owner', pg_temp.rows_as(v_owner, format(
      'select container, unit_count, part_count from public.china_container_groups(%L::uuid[], ''%%SONDAC6-777%%'', 25, 0) g', v_live)),
    'partsOnly', pg_temp.as_user(v_a_read, format(
      'select * from public.china_container_groups(%L::uuid[], ''%%SONDAC6-777%%'', 25, 0)', v_live), false),
    'chinaOnly', pg_temp.rows_as(v_a_china, format(
      'select container, unit_count, part_count from public.china_container_groups(%L::uuid[], ''%%SONDAC6-777%%'', 25, 0) g', v_live)),
    -- Un contenedor sin repuestos que viajen cuenta 0 (no NULL) para quien los puede leer.
    'zero', pg_temp.rows_as(v_owner, format(
      'select container, unit_count, part_count from public.china_container_groups(%L::uuid[], ''%%SONDAC6-L%%'', 25, 0) g', v_live))));

  -- El evaluador de requisitos de dato lee el transporte efectivo: el contenedor de la unidad cumple
  -- item.container_number (el evaluador no tiene EXECUTE para authenticated: se llama como postgres).
  perform pg_temp.put_fact('evaluator', jsonb_build_object(
    'travelContainer', public._part_item_field_is_set(v_i_travel, 'item.container_number'),
    'travelEta', public._part_item_field_is_set(v_i_travel, 'item.eta'),
    'externalContainer', public._part_item_field_is_set(v_i_ext, 'item.container_number')));

  -- Los nombres de empresa: la naviera que un repuesto hereda de su unidad se nombra para quien lee repuestos.
  perform pg_temp.put_fact('carrierName', pg_temp.rows_as(v_a_read, format(
    'select id is not null as has_id, name from public.parts_contact_names(array[%L::uuid])', v_co)));
  perform pg_temp.put_fact('carrierNameUnrelated', pg_temp.rows_as(v_a_read, format(
    'select name from public.parts_contact_names(array[%L::uuid])', v_co_own)));

  -- Separarlo: vuelve a "own" y parte de una COPIA del transporte vigente de la unidad.
  perform pg_temp.put_case('separate', pg_temp.as_user(v_owner, format(
    'update public.part_items set transport_follows = ''own'' where id = %L::uuid', v_i_travel), true));
  perform pg_temp.put_fact('afterSeparate', (
    select jsonb_build_object('follows', i.transport_follows, 'container', i.container_number, 'eta', i.eta,
                              'carrier', c.name, 'origin', po.name)
      from public.part_items i
      left join public.contact_companies c on c.id = i.carrier_company_id
      left join public.ports po on po.id = i.origin_port_id
     where i.id = v_i_travel));
  update public.china_unit_transport set eta = date '2027-01-31' where unit_id = v_unit;
  perform pg_temp.put_fact('afterSeparateUnitChanges', (select to_jsonb(eta) from public.part_item_transport where item_id = v_i_travel));

  -- Pasar a otro proyecto lo separa (cada unidad tiene UN proyecto): se lleva el transporte que tenía.
  perform pg_temp.must(v_owner, format('update public.part_items set transport_follows = ''vehicle'' where id = %L::uuid', v_i_travel2));
  -- (project_id no se escribe por la API: lo cambia move_part_item_to_project, que es DEFINER. Acá, como postgres.)
  update public.part_items set project_id = v_ext where id = v_i_travel2;
  perform pg_temp.put_fact('afterMove', (
    select jsonb_build_object('follows', i.transport_follows, 'container', i.container_number, 'eta', i.eta, 'carrier', c.name)
      from public.part_items i left join public.contact_companies c on c.id = i.carrier_company_id where i.id = v_i_travel2));
end
$sonda$;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- El ACL y la naturaleza de cada función, la columna nueva de la llegada, y el metadato de la clave.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
do $sonda$
begin
  perform pg_temp.put_fact('functions', (
    select coalesce(jsonb_object_agg(p.proname, jsonb_build_object(
             'anonExecute', has_function_privilege('anon', p.oid, 'execute'),
             'authenticatedExecute', has_function_privilege('authenticated', p.oid, 'execute'),
             'securityDefiner', p.prosecdef,
             'searchPath', (select split_part(c, '=', 2) from unnest(p.proconfig) c where c like 'search_path=%'))), '{}'::jsonb)
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('_china_unit_reached_state', '_project_china_wait', '_china_unit_parts_wait_facts',
                         'part_projects_vehicle_status', 'part_project_waits', 'china_container_groups',
                         'china_unit_waits', 'enforce_part_project_china_unit', 'update_china_unit_state',
                         'add_part_state_wait', 'change_part_item_state', 'delete_china_unit', 'delete_china_unit_state',
                         'enforce_part_item_transport_follows', 'parts_contact_names')));
  -- Una sola firma de cada una (el DROP de la anterior no deja dos candidatas).
  perform pg_temp.put_fact('signatures', (
    select coalesce(jsonb_object_agg(p.proname, c), '{}'::jsonb) from (
      select p.proname, count(*) as c from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'
         and p.proname in ('part_projects_vehicle_status', 'china_container_groups', 'part_project_waits', 'add_part_state_wait')
       group by p.proname) p));
  perform pg_temp.put_fact('statusColumns', (
    select to_jsonb(p.proargnames) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'part_projects_vehicle_status'));
  perform pg_temp.put_fact('viewColumns', (
    select to_jsonb(array_agg(column_name::text order by ordinal_position)) from information_schema.columns
     where table_schema = 'public' and table_name = 'part_item_transport'));
  perform pg_temp.put_fact('viewAcl', jsonb_build_object(
    'anon', has_table_privilege('anon', 'public.part_item_transport', 'select'),
    'authenticated', has_table_privilege('authenticated', 'public.part_item_transport', 'select')));
  perform pg_temp.put_fact('partsReadEnforcedAt', (select to_jsonb(enforced_at) from public.permissions where key = 'parts.project.read'));
  -- Ninguna clave nueva: las que existían son exactamente las que hay.
  perform pg_temp.put_fact('chinaAndPartsKeys', (
    select to_jsonb(array_agg(key order by key)) from public.permissions
     where key like 'china.%' or key like 'parts.%' or key like 'flows.%'));
end
$sonda$;

select payload::text from _sonda_c6;

rollback;
`
}

export function parseChinaPartsProbe(raw: string): ChinaPartsProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de China y Repuestos (C6) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as ChinaPartsProbeSnapshot
}
