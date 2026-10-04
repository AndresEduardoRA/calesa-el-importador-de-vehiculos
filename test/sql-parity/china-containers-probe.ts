/**
 * Sonda de COMPORTAMIENTO de los contenedores de China (C4, docs/flujos-por-origen.md §2.3, §12):
 * `china_container_groups` y `set_china_container_transport`, más el «Marcar llegó» sobre
 * `change_china_units_state`. Corre dentro de un `BEGIN … ROLLBACK` desde `pnpm gen:sql-snapshot`
 * y al snapshot llegan SQLSTATE, mensajes, nombres y conteos (nunca uuids ni marcas de tiempo),
 * así que `snapshot-freshness` la puede regenerar y comparar byte a byte.
 *
 * ACTORES. El owner del seed (recibe las tres claves de unidades en la migración de C2) y cuatro
 * asesores a los que se les da un rol ADITIVO temporal de UNA clave:
 *   a1  china.unit.read      lee las unidades, no escribe
 *   a2  china.unit.write     escribe, pero NO lee (el caso que el cuerpo cierra)
 *   a3  china.unit.advance   mueve, pero no lee ni escribe
 *   a4  (nada)               ninguna clave de China
 *
 * EL TIEMPO. Dentro de una transacción `now()` es una constante, y `set_updated_at` escribe
 * `now()`: «alguien tocó una unidad mientras tanto» no se puede simular con otro UPDATE normal.
 * Las filas de transporte nacen con un `updated_at` de hace una hora (el trigger sólo dispara en
 * UPDATE), así que una edición real sube el máximo del grupo, y el cambio ajeno se simula con el
 * disparador APAGADO (dentro de la transacción: el rollback lo devuelve) escribiendo
 * `clock_timestamp()`. La prueba con dos sesiones reales de verdad es la e2e.
 *
 * `cases` guarda {sqlstate, message} por caso (null = la llamada terminó sin error); `facts`, lo
 * que se mide de otra forma (conteos, nombres, listas).
 */

export interface Outcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
}

export interface ChinaContainersProbeSnapshot {
  cases: Record<string, Outcome>
  facts: Record<string, unknown>
}

export function chinaContainersProbeSql(): string {
  return `
begin;

create temp table _sonda_c4 (payload jsonb) on commit drop;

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

create function pg_temp.rec(p_cases jsonb, p_key text, p_outcome jsonb) returns jsonb
language sql as $f$
  select p_cases || jsonb_build_object(p_key, p_outcome)
$f$;

create function pg_temp.audit_n(p_mark bigint, p_action text) returns bigint
language sql as $f$
  select count(*) from public.audit_logs where id > p_mark and action::text = p_action
$f$;

-- Los contenedores que la hoja muestra para esos patrones y fases, sin los timestamps:
-- [[contenedor, unidades que muestra, unidades que escribe, primera llegada, última llegada]].
create function pg_temp.groups_of(p_uid uuid, p_states uuid[], p_pattern text, p_limit integer, p_offset integer) returns jsonb
language plpgsql as $f$
begin
  return pg_temp.json_as(p_uid, format(
    'select coalesce(jsonb_agg(jsonb_build_array(g.container, g.unit_count, g.editable_count, g.first_eta, g.last_eta) order by g.first_eta nulls last, g.container), ''[]''::jsonb) from public.china_container_groups(%L::uuid[], %L, %L::integer, %L::integer) g',
    p_states, p_pattern, p_limit, p_offset));
end
$f$;

-- El mayor updated_at del transporte de las unidades en curso de un contenedor, tal como lo ve
-- china_container_groups: el p_expected_updated_at de la edición.
create function pg_temp.token_of(p_uid uuid, p_states uuid[], p_pattern text) returns timestamptz
language plpgsql as $f$
declare
  v text;
begin
  v := pg_temp.json_as(p_uid, format(
    'select to_jsonb(g.last_updated_at) from public.china_container_groups(%L::uuid[], %L, 25, 0) g limit 1',
    p_states, p_pattern)) #>> '{}';
  return v::timestamptz;
end
$f$;

-- set_china_container_transport como caso (mide y deshace).
create function pg_temp.set_case(p_uid uuid, p_container text, p_patch text, p_token timestamptz) returns jsonb
language plpgsql as $f$
begin
  return pg_temp.as_user(p_uid, format(
    'select public.set_china_container_transport(%L, %L::jsonb, %L::timestamptz)',
    p_container, p_patch, p_token), false);
end
$f$;

-- Lo mismo CONSERVANDO los efectos: cuántas unidades escribió, o {error, message}.
create function pg_temp.set_as(p_uid uuid, p_container text, p_patch text, p_token timestamptz) returns jsonb
language plpgsql as $f$
begin
  return pg_temp.json_as(p_uid, format(
    'select to_jsonb(public.set_china_container_transport(%L, %L::jsonb, %L::timestamptz))',
    p_container, p_patch, p_token));
end
$f$;

-- El transporte de las unidades, por modelo: {modelo: [naviera, origen, destino, booking, salida, llegada, contenedor]}.
create function pg_temp.transport_of() returns jsonb
language sql as $f$
  select coalesce(jsonb_object_agg(u.model_label, jsonb_build_array(
           (select c.name from public.contact_companies c where c.id = t.carrier_company_id),
           (select p.name from public.ports p where p.id = t.origin_port_id),
           (select p.name from public.ports p where p.id = t.destination_port_id),
           t.booking_reference, t.departed_at, t.eta, t.container_number)), '{}'::jsonb)
    from public.china_units u
    join public.china_unit_transport t on t.unit_id = u.id
   where u.model_label like 'Sonda C4 %'
$f$;

do $sonda$
declare
  v_owner      uuid;
  v_advisors   uuid[];
  v_a1         uuid;
  v_a2         uuid;
  v_a3         uuid;
  v_a4         uuid;
  v_r_read     uuid;
  v_r_write    uuid;
  v_r_adv      uuid;
  v_s_init     uuid;
  v_s_mid      uuid;
  v_s_final    uuid;
  v_co_a       uuid;
  v_co_b       uuid;
  v_p_a        uuid;
  v_p_b        uuid;
  v_all        uuid[];
  v_live       uuid[];
  v_tok        timestamptz;
  v_tok_old    timestamptz;
  v_j          jsonb;
  v_mark       bigint;
  v_old        timestamptz := now() - interval '1 hour';
  v_c          jsonb := '{}'::jsonb;
  v_f          jsonb := '{}'::jsonb;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by email limit 1;
  select array_agg(id order by email) into v_advisors from (
    select id, email from public.profiles
     where role = 'advisor' and is_active and not is_blocked order by email limit 4) a;
  if v_owner is null or coalesce(cardinality(v_advisors), 0) < 4 then
    raise exception 'La sonda C4 necesita un owner y cuatro asesores activos en el seed.';
  end if;
  v_a1 := v_advisors[1];
  v_a2 := v_advisors[2];
  v_a3 := v_advisors[3];
  v_a4 := v_advisors[4];

  -- ── Fixture: tres roles aditivos de una sola clave ───────────────────
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_c4_read', 'Sonda C4 leer', false, 920) returning id into v_r_read;
  insert into public.role_permissions (role_id, permission_key) values (v_r_read, 'china.unit.read');
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_c4_write', 'Sonda C4 escribir', false, 921) returning id into v_r_write;
  insert into public.role_permissions (role_id, permission_key) values (v_r_write, 'china.unit.write');
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_c4_adv', 'Sonda C4 mover', false, 922) returning id into v_r_adv;
  insert into public.role_permissions (role_id, permission_key) values (v_r_adv, 'china.unit.advance');
  insert into public.user_roles (user_id, role_id, is_primary) values
    (v_a1, v_r_read, false), (v_a2, v_r_write, false), (v_a3, v_r_adv, false);

  -- ── Fixture: el flujo China (inicial → en tránsito → entregada, y inicial → entregada) ──
  update public.china_unit_states set is_initial = false;
  insert into public.china_unit_states (name, created_by, sort_order, is_initial)
  values ('Sonda C4 inicial', v_owner, 9980, true) returning id into v_s_init;
  insert into public.china_unit_states (name, created_by, sort_order)
  values ('Sonda C4 en tránsito', v_owner, 9981) returning id into v_s_mid;
  insert into public.china_unit_states (name, created_by, sort_order, is_final)
  values ('Sonda C4 entregada', v_owner, 9982, true) returning id into v_s_final;
  insert into public.china_unit_state_transitions (from_state_id, to_state_id, created_by) values
    (v_s_init, v_s_mid, v_owner), (v_s_mid, v_s_final, v_owner), (v_s_init, v_s_final, v_owner);
  -- «En tránsito» pide el VIN: «Marcar llegó» a esa fase rechaza a la unidad que no lo tiene.
  insert into public.china_unit_state_requirements (state_id, kind, field_key, is_blocking, created_by)
  values (v_s_mid, 'field', 'unit.vin', true, v_owner);
  v_all  := array[v_s_init, v_s_mid, v_s_final];
  v_live := array[v_s_init, v_s_mid];

  -- ── Fixture: dos navieras y dos puertos ──────────────────────────────
  insert into public.contact_companies (name, relation, city, address, phone, email, notes, visibility, owner_id)
  values ('Sonda C4 Naviera A', 'company', 'Santa Cruz', 'Calle Sonda', '555-0000', 'a@sonda-c4.invalid', 'nota', 'shared', v_owner)
  returning id into v_co_a;
  insert into public.contact_companies (name, relation, city, address, phone, email, notes, visibility, owner_id)
  values ('Sonda C4 Naviera B', 'company', 'Santa Cruz', 'Calle Sonda', '555-0000', 'b@sonda-c4.invalid', 'nota', 'shared', v_owner)
  returning id into v_co_b;
  insert into public.ports (name, latitude, longitude, created_by) values ('Sonda C4 Puerto A', 1, 1, v_owner) returning id into v_p_a;
  insert into public.ports (name, latitude, longitude, created_by) values ('Sonda C4 Puerto B', 2, 2, v_owner) returning id into v_p_b;

  -- ── Fixture: las unidades. Ids fijos: el orden de unit_id es el orden del bucle de la RPC ──
  -- 100 (tres escrituras del mismo número): u1 inicial sin VIN, u2 en tránsito con VIN, u3 inicial
  --     con VIN, y u4 ENTREGADA con el mismo número (un contenedor que se reusó: no se escribe).
  -- 200: u5 inicial (sola, con fechas) y u6 en tránsito. 300: sólo u7, entregada. 400: u8 inicial.
  -- u9 tiene una fila de transporte SIN número de contenedor y u10 no tiene fila: no son de ninguno.
  insert into public.china_units (id, model_label, vin, client_name, current_state_id) values
    ('c4c40000-0000-0000-0000-000000000001', 'Sonda C4 U1', null,    'Cliente C4', v_s_init),
    ('c4c40000-0000-0000-0000-000000000002', 'Sonda C4 U2', 'VINC42', 'Cliente C4', v_s_mid),
    ('c4c40000-0000-0000-0000-000000000003', 'Sonda C4 U3', 'VINC43', 'Cliente C4', v_s_init),
    ('c4c40000-0000-0000-0000-000000000004', 'Sonda C4 U4', 'VINC44', 'Cliente C4', v_s_final),
    ('c4c40000-0000-0000-0000-000000000005', 'Sonda C4 U5', null,    'Cliente C4', v_s_init),
    ('c4c40000-0000-0000-0000-000000000006', 'Sonda C4 U6', null,    'Cliente C4', v_s_mid),
    ('c4c40000-0000-0000-0000-000000000007', 'Sonda C4 U7', null,    'Cliente C4', v_s_final),
    ('c4c40000-0000-0000-0000-000000000008', 'Sonda C4 U8', 'VINC48', 'Cliente C4', v_s_init),
    ('c4c40000-0000-0000-0000-000000000009', 'Sonda C4 U9', null,    'Cliente C4', v_s_init),
    ('c4c40000-0000-0000-0000-00000000000a', 'Sonda C4 U10', null,   'Cliente C4', v_s_init);
  insert into public.china_unit_transport
    (unit_id, carrier_company_id, origin_port_id, destination_port_id, container_number, booking_reference, departed_at, eta, updated_at)
  values
    ('c4c40000-0000-0000-0000-000000000001', v_co_a, v_p_a, v_p_b, 'SONDAC4-100',   'BK-1', date '2026-10-01', date '2026-11-10', v_old),
    ('c4c40000-0000-0000-0000-000000000002', v_co_a, v_p_a, v_p_b, ' sondac4-100 ', 'BK-1', date '2026-10-02', date '2026-11-12', v_old),
    ('c4c40000-0000-0000-0000-000000000003', null,   null,  null,  'SondaC4-100',   null,   null,            null,             v_old),
    ('c4c40000-0000-0000-0000-000000000004', v_co_b, v_p_b, v_p_a, 'SONDAC4-100',   'BK-OLD', date '2026-01-01', date '2026-02-01', v_old),
    ('c4c40000-0000-0000-0000-000000000005', v_co_b, v_p_b, v_p_a, 'SONDAC4-200',   'BK-5', date '2026-10-05', date '2026-12-01', v_old),
    ('c4c40000-0000-0000-0000-000000000006', v_co_b, null,  null,  'SONDAC4-200',   null,   null,            date '2026-12-05', v_old),
    ('c4c40000-0000-0000-0000-000000000007', v_co_b, null,  null,  'SONDAC4-300',   'BK-7', null,            date '2026-03-01', v_old),
    ('c4c40000-0000-0000-0000-000000000008', null,   null,  null,  'SONDAC4-400',   null,   null,            null,             v_old),
    ('c4c40000-0000-0000-0000-000000000009', null,   null,  null,  '   ',            null,   null,            null,             v_old);

  -- ═══════════════════════════════════════════════════════════════════════
  -- china_container_groups
  -- ═══════════════════════════════════════════════════════════════════════
  v_f := v_f || jsonb_build_object('groups', jsonb_build_object(
    'columns', (select to_jsonb(p.proargnames) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                 where n.nspname = 'public' and p.proname = 'china_container_groups'),
    'invoker', (select not p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                 where n.nspname = 'public' and p.proname = 'china_container_groups'),
    -- Las fases que no son finales: 100 muestra tres unidades (u1, u2, u3; u4 está entregada y
    -- no se muestra) y escribe las mismas tres; 200 muestra dos; 300 y 400: 300 no aparece.
    'live', pg_temp.groups_of(v_owner, v_live, '%SONDAC4%', 25, 0),
    -- Con las finales a la vista, 100 muestra cuatro pero sigue ESCRIBIENDO tres; 300 aparece
    -- con una unidad y cero que se escriban.
    'withFinal', pg_temp.groups_of(v_owner, v_all, '%SONDAC4%', 25, 0),
    -- Una fase puntual: muestra menos de lo que escribe.
    'onlyMid', pg_temp.groups_of(v_owner, array[v_s_mid], '%SONDAC4%', 25, 0),
    'noStates', pg_temp.groups_of(v_owner, array[]::uuid[], '%SONDAC4%', 25, 0),
    'nullStates', pg_temp.json_as(v_owner, 'select to_jsonb((select count(*) from public.china_container_groups(null, ''%SONDAC4%'', 25, 0)))'),
    'pattern', pg_temp.groups_of(v_owner, v_all, '%-200%', 25, 0),
    'patternNoMatch', pg_temp.groups_of(v_owner, v_all, '%no-existe%', 25, 0),
    -- Paginada por contenedor, con el total aparte.
    'page1', pg_temp.groups_of(v_owner, v_all, '%SONDAC4%', 2, 0),
    'page2', pg_temp.groups_of(v_owner, v_all, '%SONDAC4%', 2, 2),
    'pageTotal', pg_temp.json_as(v_owner, format('select to_jsonb(g.total_count) from public.china_container_groups(%L::uuid[], ''%%SONDAC4%%'', 2, 0) g limit 1', v_all)),
    'limitClamped', pg_temp.json_as(v_owner, format('select to_jsonb((select count(*) from public.china_container_groups(%L::uuid[], ''%%SONDAC4%%'', 0, 0)))', v_all)),
    'negativeOffset', pg_temp.json_as(v_owner, format('select to_jsonb((select count(*) from public.china_container_groups(%L::uuid[], ''%%SONDAC4%%'', 25, -5)))', v_all)),
    -- Las escrituras reales del número, para pedir las unidades con ellas.
    'numbers100', pg_temp.json_as(v_owner, format('select to_jsonb(g.numbers) from public.china_container_groups(%L::uuid[], ''%%-100%%'', 25, 0) g limit 1', v_all)),
    -- La clave de cada edición: el mayor updated_at de las unidades EN CURSO (u4, entregada, no cuenta).
    'tokenIsMaxOfLive', pg_temp.json_as(v_owner, format(
      'select to_jsonb(g.last_updated_at = (select max(t.updated_at) from public.china_unit_transport t join public.china_units u on u.id = t.unit_id join public.china_unit_states s on s.id = u.current_state_id where lower(btrim(t.container_number)) = ''sondac4-100'' and not s.is_final)) from public.china_container_groups(%L::uuid[], ''%%-100%%'', 25, 0) g limit 1', v_all)),
    'tokenOfOnlyFinal', pg_temp.json_as(v_owner, format('select to_jsonb(g.last_updated_at) from public.china_container_groups(%L::uuid[], ''%%-300%%'', 25, 0) g limit 1', v_all)),
    -- Quien sólo lee ve lo mismo que el owner; quien no lee, no.
    'readOnly', pg_temp.groups_of(v_a1, v_live, '%SONDAC4%', 25, 0)));
  v_c := pg_temp.rec(v_c, 'groupsNoKey', pg_temp.as_user(v_a4, format('select * from public.china_container_groups(%L::uuid[], null, 25, 0)', v_live), false));
  v_c := pg_temp.rec(v_c, 'groupsWriteKeyOnly', pg_temp.as_user(v_a2, format('select * from public.china_container_groups(%L::uuid[], null, 25, 0)', v_live), false));
  v_c := pg_temp.rec(v_c, 'groupsAdvanceKeyOnly', pg_temp.as_user(v_a3, format('select * from public.china_container_groups(%L::uuid[], null, 25, 0)', v_live), false));
  v_c := pg_temp.rec(v_c, 'groupsAnon', pg_temp.as_role('anon', format('select * from public.china_container_groups(%L::uuid[], null, 25, 0)', v_live)));

  -- ═══════════════════════════════════════════════════════════════════════
  -- set_china_container_transport: lo que se rechaza (cada caso mide y deshace)
  -- ═══════════════════════════════════════════════════════════════════════
  v_tok := pg_temp.token_of(v_owner, v_all, '%-100%');
  v_f := v_f || jsonb_build_object('before', pg_temp.transport_of());

  v_c := pg_temp.rec(v_c, 'setNoKey', pg_temp.set_case(v_a4, 'SONDAC4-100', '{"booking_reference":"X"}', v_tok));
  -- Escribir sin leer: la clave de escribir sola NO alcanza (cierra la edición a ciegas por número).
  v_c := pg_temp.rec(v_c, 'setWriteKeyOnly', pg_temp.set_case(v_a2, 'SONDAC4-100', '{"booking_reference":"X"}', v_tok));
  v_c := pg_temp.rec(v_c, 'setReadKeyOnly', pg_temp.set_case(v_a1, 'SONDAC4-100', '{"booking_reference":"X"}', v_tok));
  v_c := pg_temp.rec(v_c, 'setAdvanceKeyOnly', pg_temp.set_case(v_a3, 'SONDAC4-100', '{"booking_reference":"X"}', v_tok));
  v_c := pg_temp.rec(v_c, 'setAnon', pg_temp.as_role('anon', format(
    'select public.set_china_container_transport(%L, %L::jsonb, %L::timestamptz)', 'SONDAC4-100', '{"booking_reference":"X"}', v_tok)));
  v_c := pg_temp.rec(v_c, 'setBlankContainer', pg_temp.set_case(v_owner, '   ', '{"booking_reference":"X"}', v_tok));
  v_c := pg_temp.rec(v_c, 'setNoToken', pg_temp.as_user(v_owner,
    'select public.set_china_container_transport(''SONDAC4-100'', ''{"booking_reference":"X"}''::jsonb, null)', false));
  v_c := pg_temp.rec(v_c, 'setEmptyPatch', pg_temp.set_case(v_owner, 'SONDAC4-100', '{}', v_tok));
  v_c := pg_temp.rec(v_c, 'setNullPatch', pg_temp.as_user(v_owner,
    format('select public.set_china_container_transport(''SONDAC4-100'', null, %L::timestamptz)', v_tok), false));
  v_c := pg_temp.rec(v_c, 'setArrayPatch', pg_temp.set_case(v_owner, 'SONDAC4-100', '[]', v_tok));
  -- Lo que NO se cambia por contenedor: el número y las notas.
  v_c := pg_temp.rec(v_c, 'setContainerNumberKey', pg_temp.set_case(v_owner, 'SONDAC4-100', '{"container_number":"OTRO"}', v_tok));
  v_c := pg_temp.rec(v_c, 'setNotesKey', pg_temp.set_case(v_owner, 'SONDAC4-100', '{"notes":"x"}', v_tok));
  v_c := pg_temp.rec(v_c, 'setUnitIdKey', pg_temp.set_case(v_owner, 'SONDAC4-100', '{"unit_id":"c4c40000-0000-0000-0000-000000000001"}', v_tok));
  v_c := pg_temp.rec(v_c, 'setBadUuid', pg_temp.set_case(v_owner, 'SONDAC4-100', '{"carrier_company_id":"no-es-un-uuid"}', v_tok));
  v_c := pg_temp.rec(v_c, 'setBadDate', pg_temp.set_case(v_owner, 'SONDAC4-100', '{"eta":"mañana"}', v_tok));
  v_c := pg_temp.rec(v_c, 'setNumberForDate', pg_temp.set_case(v_owner, 'SONDAC4-100', '{"eta":{"a":1}}', v_tok));
  v_c := pg_temp.rec(v_c, 'setMissingCarrier', pg_temp.set_case(v_owner, 'SONDAC4-100', '{"carrier_company_id":"c4c40000-0000-0000-0000-0000000000ff"}', v_tok));
  v_c := pg_temp.rec(v_c, 'setMissingOriginPort', pg_temp.set_case(v_owner, 'SONDAC4-100', '{"origin_port_id":"c4c40000-0000-0000-0000-0000000000ff"}', v_tok));
  v_c := pg_temp.rec(v_c, 'setMissingDestinationPort', pg_temp.set_case(v_owner, 'SONDAC4-100', '{"destination_port_id":"c4c40000-0000-0000-0000-0000000000ff"}', v_tok));
  -- Fechas al revés EN ALGUNA unidad: u2 sale el 2/10; una llegada del 1/10 queda antes. Nada se escribe.
  v_c := pg_temp.rec(v_c, 'setEtaBeforeDeparture', pg_temp.set_case(v_owner, 'SONDAC4-100', '{"eta":"2026-10-01"}', v_tok));
  -- Una salida posterior a la llegada de una unidad (u1 llega el 10/11).
  v_c := pg_temp.rec(v_c, 'setDepartureAfterEta', pg_temp.set_case(v_owner, 'SONDAC4-100', '{"departed_at":"2026-11-30"}', v_tok));
  -- Un contenedor que no existe, o que sólo tiene unidades entregadas, no tiene nada que editar.
  v_c := pg_temp.rec(v_c, 'setNoSuchContainer', pg_temp.set_case(v_owner, 'NO-EXISTE', '{"booking_reference":"X"}', v_tok));
  v_c := pg_temp.rec(v_c, 'setOnlyFinalContainer', pg_temp.set_case(v_owner, 'SONDAC4-300', '{"booking_reference":"X"}', v_tok));
  -- La clave vieja (una hora atrás): PT409 aunque nadie haya tocado nada desde la lectura.
  v_c := pg_temp.rec(v_c, 'setStaleToken', pg_temp.set_case(v_owner, 'SONDAC4-100', '{"booking_reference":"X"}', v_tok - interval '1 minute'));
  v_f := v_f || jsonb_build_object('afterRejections', pg_temp.transport_of() = (v_f -> 'before'));

  -- ═══════════════════════════════════════════════════════════════════════
  -- Alguien cambió una unidad MIENTRAS TANTO: PT409 y no se escribe NINGUNA
  -- ═══════════════════════════════════════════════════════════════════════
  alter table public.china_unit_transport disable trigger trg_china_unit_transport_upd;
  update public.china_unit_transport set booking_reference = 'BK-OTRA-PERSONA', updated_at = clock_timestamp()
   where unit_id = 'c4c40000-0000-0000-0000-000000000003';
  alter table public.china_unit_transport enable trigger trg_china_unit_transport_upd;
  v_mark := coalesce((select max(id) from public.audit_logs), 0);
  v_c := pg_temp.rec(v_c, 'setAfterConcurrentChange', pg_temp.set_case(v_owner, 'SONDAC4-100',
    format('{"carrier_company_id":"%s","booking_reference":"BK-NUEVO"}', v_co_b), v_tok));
  v_f := v_f || jsonb_build_object('concurrent', jsonb_build_object(
    -- La clave que lee ahora la pantalla es OTRA (la de la unidad que cambió).
    'tokenMoved', pg_temp.token_of(v_owner, v_all, '%-100%') > v_tok,
    'bookingsAfterFailure', (select jsonb_agg(t.booking_reference order by t.unit_id)
       from public.china_unit_transport t where t.container_number ilike '%sondac4-100%'),
    'audit', pg_temp.audit_n(v_mark, 'china_container_transport_updated')));
  -- Devuelve la fila a lo que era (el disparador apagado: no sube el updated_at).
  alter table public.china_unit_transport disable trigger trg_china_unit_transport_upd;
  update public.china_unit_transport set booking_reference = null, updated_at = v_old
   where unit_id = 'c4c40000-0000-0000-0000-000000000003';
  alter table public.china_unit_transport enable trigger trg_china_unit_transport_upd;
  v_tok := pg_temp.token_of(v_owner, v_all, '%-100%');

  -- ═══════════════════════════════════════════════════════════════════════
  -- La edición: naviera + booking + fechas a TODAS las unidades en curso del contenedor
  -- ═══════════════════════════════════════════════════════════════════════
  v_mark := coalesce((select max(id) from public.audit_logs), 0);
  -- Se escribe con otra capitalización y espacios: es el mismo contenedor. La escritura va en su
  -- propia sentencia: una subconsulta de la MISMA sentencia no vería lo que la función escribió.
  v_j := pg_temp.set_as(v_owner, '  sondac4-100',
    format('{"carrier_company_id":"%s","booking_reference":"  BK-NUEVO  ","eta":"2026-11-20"}', v_co_b), v_tok);
  v_f := v_f || jsonb_build_object('edit', jsonb_build_object(
    'written', v_j,
    'after', pg_temp.transport_of(),
    'auditRows', pg_temp.audit_n(v_mark, 'china_container_transport_updated'),
    -- Una fila por unidad que cambió, con el contenedor y sólo lo que cambió, con nombres.
    'auditSample', (select jsonb_agg(jsonb_build_array(a.target_table, a.old_data, a.new_data) order by a.target_id)
       from public.audit_logs a
      where a.id > v_mark and a.action::text = 'china_container_transport_updated'),
    'auditActor', (select count(*) from public.audit_logs where id > v_mark and action::text = 'china_container_transport_updated' and actor_id = v_owner),
    'auditTargets', (select jsonb_agg(m.model_label order by m.model_label)
       from public.audit_logs a join public.china_units m on m.id = a.target_id
      where a.id > v_mark and a.action::text = 'china_container_transport_updated'),
    'updatedBy', (select count(*) from public.china_unit_transport where updated_by = v_owner),
    -- La edición SUBE la clave: la que se leyó antes ya no sirve.
    'tokenMoved', pg_temp.token_of(v_owner, v_all, '%-100%') > v_tok));
  v_tok_old := v_tok;
  v_c := pg_temp.rec(v_c, 'setReplayOldToken', pg_temp.set_case(v_owner, 'SONDAC4-100', '{"booking_reference":"OTRA-VEZ"}', v_tok_old));
  -- La misma edición con la clave nueva no tiene nada que escribir: 0 y sin auditoría.
  v_tok := pg_temp.token_of(v_owner, v_all, '%-100%');
  v_mark := coalesce((select max(id) from public.audit_logs), 0);
  v_j := pg_temp.set_as(v_owner, 'SONDAC4-100',
    format('{"carrier_company_id":"%s","booking_reference":"BK-NUEVO","eta":"2026-11-20"}', v_co_b), v_tok);
  v_f := v_f || jsonb_build_object('repeat', jsonb_build_object(
    'written', v_j,
    'audit', pg_temp.audit_n(v_mark, 'china_container_transport_updated'),
    'tokenSame', pg_temp.token_of(v_owner, v_all, '%-100%') = v_tok));

  -- Una clave presente con null LIMPIA en todas; las ausentes no se tocan.
  v_mark := coalesce((select max(id) from public.audit_logs), 0);
  v_j := pg_temp.set_as(v_owner, 'SONDAC4-100', '{"booking_reference":null,"origin_port_id":null}', v_tok);
  v_f := v_f || jsonb_build_object('clear', jsonb_build_object(
    'written', v_j,
    'after', pg_temp.transport_of(),
    'auditSample', (select jsonb_agg(jsonb_build_array(a.old_data, a.new_data) order by a.target_id)
       from public.audit_logs a where a.id > v_mark and a.action::text = 'china_container_transport_updated')));

  -- Una cadena vacía también limpia (una naviera o un puerto en blanco es «sin especificar»).
  v_tok := pg_temp.token_of(v_owner, v_all, '%-100%');
  v_j := pg_temp.set_as(v_owner, 'SONDAC4-100', '{"carrier_company_id":"","eta":""}', v_tok);
  v_f := v_f || jsonb_build_object('blankClears', jsonb_build_object(
    'written', v_j,
    'after', pg_temp.transport_of()));

  -- Una unidad ENTREGADA con el mismo número no se toca (u4 sigue como estaba).
  v_f := v_f || jsonb_build_object('finalUntouched', (select jsonb_build_array(
      (select c.name from public.contact_companies c where c.id = t.carrier_company_id),
      t.booking_reference, t.eta, t.updated_at = v_old)
    from public.china_unit_transport t where t.unit_id = 'c4c40000-0000-0000-0000-000000000004'));

  -- Escribir las dos fechas de una vez no las compara con lo viejo: se valida con el resultado.
  v_tok := pg_temp.token_of(v_owner, v_all, '%-200%');
  v_j := pg_temp.set_as(v_owner, 'SONDAC4-200', '{"departed_at":"2027-01-01","eta":"2027-02-01"}', v_tok);
  v_f := v_f || jsonb_build_object('bothDates', jsonb_build_object(
    'written', v_j,
    'after', pg_temp.transport_of()));

  -- Una unidad con las fechas YA al revés no frena un cambio que no las toca.
  v_tok := pg_temp.token_of(v_owner, v_all, '%-100%');
  alter table public.china_unit_transport disable trigger trg_china_unit_transport_upd;
  update public.china_unit_transport set departed_at = date '2026-12-01', eta = date '2026-11-01', updated_at = v_old
   where unit_id = 'c4c40000-0000-0000-0000-000000000001';
  alter table public.china_unit_transport enable trigger trg_china_unit_transport_upd;
  v_tok := pg_temp.token_of(v_owner, v_all, '%-100%');
  v_f := v_f || jsonb_build_object('invertedAlready', jsonb_build_object(
    'bookingOnly', pg_temp.set_as(v_owner, 'SONDAC4-100', '{"booking_reference":"BK-SIN-FECHAS"}', v_tok)));
  v_c := pg_temp.rec(v_c, 'setTouchingDatesOnInverted', pg_temp.set_case(v_owner, 'SONDAC4-100', '{"eta":"2026-11-02"}',
    pg_temp.token_of(v_owner, v_all, '%-100%')));

  -- ═══════════════════════════════════════════════════════════════════════
  -- «Marcar llegó»: mover por lote las unidades del contenedor (change_china_units_state)
  -- ═══════════════════════════════════════════════════════════════════════
  -- u1 (inicial, sin VIN) → «en tránsito» pide VIN: rechaza. u2 ya está ahí: no hay transición
  -- de «en tránsito» a sí misma. u3 (inicial, con VIN) pasa. Cada una dice su motivo.
  v_mark := coalesce((select max(id) from public.audit_logs), 0);
  v_j := pg_temp.json_as(v_owner, format(
    'select coalesce(jsonb_agg(jsonb_build_array((select m.model_label from public.china_units m where m.id = r.unit_id), r.ok, r.error_code, r.reason) order by r.unit_id), ''[]''::jsonb) from public.change_china_units_state(array[''c4c40000-0000-0000-0000-000000000001'', ''c4c40000-0000-0000-0000-000000000002'', ''c4c40000-0000-0000-0000-000000000003'']::uuid[], %L::uuid, ''Llegó en contenedor SONDAC4-100'', array[%L, %L, %L]::uuid[]) r',
    v_s_mid, v_s_init, v_s_mid, v_s_init));
  v_f := v_f || jsonb_build_object('arrival', jsonb_build_object(
    'rows', v_j,
    'states', (select jsonb_object_agg(u.model_label, s.name) from public.china_units u join public.china_unit_states s on s.id = u.current_state_id where u.model_label in ('Sonda C4 U1', 'Sonda C4 U2', 'Sonda C4 U3')),
    'historyNotes', (select jsonb_agg(h.note) from public.china_unit_state_history h where h.unit_id = 'c4c40000-0000-0000-0000-000000000003' and h.note is not null),
    'audit', pg_temp.audit_n(v_mark, 'china_unit_state_changed')));
  -- Una unidad movida por otra persona antes: PT409 sólo en ésa; las demás se mueven.
  v_f := v_f || jsonb_build_object('arrivalStale', pg_temp.json_as(v_owner, format(
    'select coalesce(jsonb_agg(jsonb_build_array((select m.model_label from public.china_units m where m.id = r.unit_id), r.ok, r.error_code) order by r.unit_id), ''[]''::jsonb) from public.change_china_units_state(array[''c4c40000-0000-0000-0000-000000000005'', ''c4c40000-0000-0000-0000-000000000008'']::uuid[], %L::uuid, null, array[%L, %L]::uuid[]) r',
    v_s_final, v_s_mid, v_s_init)));
  -- Sin china.unit.advance, la llamada entera falla (y nada se mueve).
  v_c := pg_temp.rec(v_c, 'arrivalNoAdvanceKey', pg_temp.as_user(v_a1,
    format('select * from public.change_china_units_state(array[''c4c40000-0000-0000-0000-000000000008'']::uuid[], %L::uuid)', v_s_final), false));
  -- Quien mueve pero no lee: la RPC es DEFINER, mueve (el lote no devuelve datos de la unidad).
  v_f := v_f || jsonb_build_object('arrivalAdvanceOnly', pg_temp.json_as(v_a3, format(
    'select coalesce(jsonb_agg(jsonb_build_array(r.ok, r.error_code)), ''[]''::jsonb) from public.change_china_units_state(array[''c4c40000-0000-0000-0000-000000000009'']::uuid[], %L::uuid) r', v_s_final)));

  insert into _sonda_c4 (payload) values (jsonb_build_object('cases', v_c, 'facts', v_f));
end
$sonda$;

select payload::text from _sonda_c4;

rollback;
`
}

export function parseChinaContainersProbe(
  raw: string,
): ChinaContainersProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de los contenedores de China (C4) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as ChinaContainersProbeSnapshot
}
