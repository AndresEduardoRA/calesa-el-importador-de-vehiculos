/**
 * Sonda de COMPORTAMIENTO de lo que C3 le pide a la base (docs/flujos-por-origen.md §2.2, §2.4,
 * §12): el cliente de una venta SIN LEAD y los conteos por fase de la pestaña China. Hermana de
 * `china-units-probe.ts` (C2), que **no se toca**: corre dentro de un `BEGIN … ROLLBACK` desde
 * `pnpm gen:sql-snapshot` y al snapshot llegan SQLSTATE, mensajes, nombres y conteos (nunca uuids
 * ni marcas de tiempo), así que `snapshot-freshness` la puede regenerar y comparar byte a byte.
 *
 * ACTORES. El owner del seed (recibe las tres claves de unidades y la de configurar el flujo en
 * la migración) y cuatro asesores a los que se les da un rol ADITIVO temporal:
 *   a1  china.unit.read      lee las unidades, no escribe
 *   a2  china.unit.write     crea unidades; es el autor del lead (ve su teléfono entero)
 *   a3  flows.china.write    configura el flujo; NO lee unidades (el caso de los conteos)
 *   a4  (nada)               ninguna clave de China
 *
 * `cases` guarda {sqlstate, message} por caso (null = la llamada terminó sin error); `facts`,
 * lo que se mide de otra forma (conteos, nombres, listas).
 */

export interface Outcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
}

export interface ChinaScreensProbeSnapshot {
  cases: Record<string, Outcome>
  facts: Record<string, unknown>
}

export function chinaScreensProbeSql(): string {
  return `
begin;

create temp table _sonda_c3 (payload jsonb) on commit drop;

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

-- create_china_units_from_quote como caso (mide y deshace). p_name = null llama con TRES
-- argumentos, como C2: la firma nueva tiene que contestar igual.
create function pg_temp.create_case(p_uid uuid, p_quote uuid, p_count integer, p_state uuid, p_name text) returns jsonb
language plpgsql as $f$
begin
  if p_name is null then
    return pg_temp.as_user(p_uid, format(
      'select public.create_china_units_from_quote(%L::uuid, %L::integer, %L::uuid)',
      p_quote, p_count, p_state), false);
  end if;
  return pg_temp.as_user(p_uid, format(
    'select public.create_china_units_from_quote(%L::uuid, %L::integer, %L::uuid, %L)',
    p_quote, p_count, p_state, p_name), false);
end
$f$;

-- Lo mismo CONSERVANDO los efectos: la lista de ids o {error, message}.
create function pg_temp.create_as(p_uid uuid, p_quote uuid, p_count integer, p_state uuid, p_name text) returns jsonb
language plpgsql as $f$
begin
  return pg_temp.json_as(p_uid, format(
    'select to_jsonb(public.create_china_units_from_quote(%L::uuid, %L::integer, %L::uuid, %L))',
    p_quote, p_count, p_state, p_name));
end
$f$;

-- Las unidades de una cotización: [[cliente, tieneLead, celular]] en orden de alta.
create function pg_temp.units_of(p_quote uuid) returns jsonb
language sql as $f$
  select coalesce(jsonb_agg(jsonb_build_array(u.client_name, u.lead_id is not null, u.client_phone) order by u.created_at, u.id), '[]'::jsonb)
    from public.china_units u where u.quote_id = p_quote
$f$;

create function pg_temp.audit_n(p_mark bigint, p_action text) returns bigint
language sql as $f$
  select count(*) from public.audit_logs where id > p_mark and action::text = p_action
$f$;

do $sonda$
declare
  v_tag        constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 10);
  v_owner      uuid;
  v_advisors   uuid[];
  v_a1         uuid;
  v_a2         uuid;
  v_a3         uuid;
  v_a4         uuid;
  v_r_read     uuid;
  v_r_write    uuid;
  v_r_flow     uuid;
  v_lead       uuid;
  v_cat        uuid;
  v_cv         uuid;
  v_q_none     uuid;
  v_q_blank    uuid;
  v_q_long     uuid;
  v_q_name     uuid;
  v_q_two      uuid;
  v_q_lead     uuid;
  v_q_leadw    uuid;
  v_q_adv      uuid;
  v_s_init     uuid;
  v_s_dest     uuid;
  v_s_empty    uuid;
  v_co_used    uuid;
  v_co_other   uuid;
  v_ids        jsonb;
  v_u1         uuid;
  v_u2         uuid;
  v_mark       bigint;
  v_c          jsonb := '{}'::jsonb;
  v_f          jsonb := '{}'::jsonb;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by email limit 1;
  select array_agg(id order by email) into v_advisors from (
    select id, email from public.profiles
     where role = 'advisor' and is_active and not is_blocked order by email limit 4) a;
  if v_owner is null or coalesce(cardinality(v_advisors), 0) < 4 then
    raise exception 'La sonda C3 necesita un owner y cuatro asesores activos en el seed.';
  end if;
  v_a1 := v_advisors[1];
  v_a2 := v_advisors[2];
  v_a3 := v_advisors[3];
  v_a4 := v_advisors[4];

  -- ── Fixture: tres roles aditivos ─────────────────────────────────────
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_c3_read_' || v_tag, 'Sonda C3 leer', false, 910) returning id into v_r_read;
  insert into public.role_permissions (role_id, permission_key) values (v_r_read, 'china.unit.read');
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_c3_write_' || v_tag, 'Sonda C3 escribir', false, 911) returning id into v_r_write;
  insert into public.role_permissions (role_id, permission_key) values (v_r_write, 'china.unit.write');
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_c3_flow_' || v_tag, 'Sonda C3 flujo', false, 912) returning id into v_r_flow;
  insert into public.role_permissions (role_id, permission_key) values (v_r_flow, 'flows.china.write');
  insert into public.user_roles (user_id, role_id, is_primary) values
    (v_a1, v_r_read, false), (v_a2, v_r_write, false), (v_a3, v_r_flow, false);

  -- ── Fixture: el modelo, el lead y las cotizaciones ───────────────────
  insert into public.leads (full_name, primary_phone, created_by)
  values ('Sonda C3 Cliente del lead', '+59170000333', v_a2) returning id into v_lead;
  insert into public.catalog_categories (name, created_by, is_active)
  values ('SondaC3Categoria' || v_tag, v_owner, true) returning id into v_cat;
  insert into public.catalog_vehicles (category_id, description, brand, model, year, created_by)
  values (v_cat, 'Sonda C3 descripción', 'Sonda', 'C3 Modelo', 2025, v_owner) returning id into v_cv;

  -- Sin lead (cinco, una por caso) y con lead (dos).
  insert into public.quotes (created_by, import_source, kind, status, catalog_vehicle_id, title)
  values (v_owner, 'china', 'final', 'active', v_cv, 'Sonda C3 sin nombre') returning id into v_q_none;
  insert into public.quotes (created_by, import_source, kind, status, catalog_vehicle_id, title)
  values (v_owner, 'china', 'final', 'active', v_cv, 'Sonda C3 nombre en blanco') returning id into v_q_blank;
  insert into public.quotes (created_by, import_source, kind, status, catalog_vehicle_id, title)
  values (v_owner, 'china', 'final', 'active', v_cv, 'Sonda C3 nombre largo') returning id into v_q_long;
  insert into public.quotes (created_by, import_source, kind, status, catalog_vehicle_id, title)
  values (v_owner, 'china', 'final', 'active', v_cv, 'Sonda C3 con nombre') returning id into v_q_name;
  insert into public.quotes (created_by, import_source, kind, status, catalog_vehicle_id, title)
  values (v_owner, 'china', 'final', 'active', v_cv, 'Sonda C3 dos unidades sin lead') returning id into v_q_two;
  insert into public.quotes (created_by, import_source, kind, status, catalog_vehicle_id, lead_id, title)
  values (v_owner, 'china', 'final', 'active', v_cv, v_lead, 'Sonda C3 con lead') returning id into v_q_lead;
  insert into public.quotes (created_by, import_source, kind, status, catalog_vehicle_id, lead_id, title)
  values (v_a2, 'china', 'final', 'active', v_cv, v_lead, 'Sonda C3 con lead de a2') returning id into v_q_leadw;
  insert into public.quotes (created_by, import_source, kind, status, catalog_vehicle_id, title)
  values (v_owner, 'china', 'final', 'active', v_cv, 'Sonda C3 sin lead de a2') returning id into v_q_adv;

  -- ── Fixture: el flujo China (una inicial, un destino, una fase vacía) ─
  update public.china_unit_states set is_initial = false;
  insert into public.china_unit_states (name, created_by, sort_order, is_initial) values ('Sonda C3 inicial', v_owner, 9970, true) returning id into v_s_init;
  insert into public.china_unit_states (name, created_by, sort_order) values ('Sonda C3 destino', v_owner, 9971) returning id into v_s_dest;
  insert into public.china_unit_states (name, created_by, sort_order) values ('Sonda C3 vacía', v_owner, 9972) returning id into v_s_empty;
  insert into public.china_unit_state_transitions (from_state_id, to_state_id, created_by)
  values (v_s_init, v_s_dest, v_owner), (v_s_dest, v_s_empty, v_owner);

  -- ═══════════════════════════════════════════════════════════════════════
  -- UNA VENTA SIN LEAD: el nombre lo teclea quien crea
  -- ═══════════════════════════════════════════════════════════════════════
  -- Lo que se rechaza (cada caso mide y deshace). El rechazo sin nombre es EL MISMO de C2.
  v_c := pg_temp.rec(v_c, 'noLeadNoName', pg_temp.create_case(v_owner, v_q_none, 1, null, null));
  v_c := pg_temp.rec(v_c, 'noLeadEmptyName', pg_temp.create_case(v_owner, v_q_none, 1, null, ''));
  v_c := pg_temp.rec(v_c, 'noLeadBlankName', pg_temp.create_case(v_owner, v_q_blank, 1, null, E'   \\t  '));
  v_c := pg_temp.rec(v_c, 'noLeadLongName', pg_temp.create_case(v_owner, v_q_long, 1, null, repeat('x', 201)));
  v_c := pg_temp.rec(v_c, 'noLeadNameNoKeyReadOnly', pg_temp.create_case(v_a1, v_q_none, 1, null, 'Nombre'));
  v_c := pg_temp.rec(v_c, 'noLeadNameNoKeyNone', pg_temp.create_case(v_a4, v_q_none, 1, null, 'Nombre'));
  v_f := v_f || jsonb_build_object('afterRejections',
    (select count(*) from public.china_units where model_label like 'Sonda%'));
  -- Un nombre de EXACTAMENTE 200 caracteres pasa.
  v_c := pg_temp.rec(v_c, 'noLeadName200', pg_temp.create_case(v_owner, v_q_long, 1, null, repeat('x', 200)));

  -- Con nombre: la unidad nace con ese cliente, sin lead y sin celular. Lo crea a2 (la clave de
  -- escribir, sin leer): no necesita leer unidades ni el lead.
  v_mark := coalesce((select max(id) from public.audit_logs), 0);
  v_ids := pg_temp.create_as(v_a2, v_q_name, 1, null, E'  Cliente Tecleado  ');
  v_u1 := (v_ids ->> 0)::uuid;
  v_f := v_f || jsonb_build_object('named', jsonb_build_object(
    'created', jsonb_array_length(v_ids),
    'units', pg_temp.units_of(v_q_name),
    'state', (select s.name from public.china_units u join public.china_unit_states s on s.id = u.current_state_id where u.id = v_u1),
    'historyRows', (select count(*) from public.china_unit_state_history where unit_id = v_u1),
    'modelLabel', (select model_label from public.china_units where id = v_u1),
    'quoteLinked', (select quote_id = v_q_name from public.china_units where id = v_u1),
    'auditCreated', pg_temp.audit_n(v_mark, 'china_unit_created')));
  -- La segunda llamada con la venta completa: el mismo rechazo de siempre (no duplica nada).
  v_c := pg_temp.rec(v_c, 'namedSecondCall', pg_temp.create_case(v_owner, v_q_name, 1, null, 'Cliente Tecleado'));

  -- Dos unidades de una venta sin lead: nacen iguales, las dos con el nombre.
  perform pg_temp.as_user(v_owner, format('select public.set_china_quote_units(%L::uuid, 2)', v_q_two), true);
  v_ids := pg_temp.create_as(v_owner, v_q_two, 2, null, 'Cliente de dos');
  v_f := v_f || jsonb_build_object('twoUnits', jsonb_build_object(
    'created', jsonb_array_length(v_ids),
    'units', pg_temp.units_of(v_q_two)));

  -- ═══════════════════════════════════════════════════════════════════════
  -- UNA VENTA CON LEAD: se comporta exactamente igual; el nombre se IGNORA
  -- ═══════════════════════════════════════════════════════════════════════
  v_ids := pg_temp.create_as(v_owner, v_q_lead, 1, null, 'Otro nombre que se ignora');
  v_f := v_f || jsonb_build_object('withLeadIgnoresName', jsonb_build_object(
    'created', jsonb_array_length(v_ids),
    -- El owner no tiene acceso al lead: el celular NO viaja (como en C2).
    'units', pg_temp.units_of(v_q_lead)));
  v_ids := pg_temp.create_as(v_a2, v_q_leadw, 1, null, 'Otro nombre que se ignora');
  v_f := v_f || jsonb_build_object('withLeadWriterSeesPhone', jsonb_build_object(
    'created', jsonb_array_length(v_ids),
    'units', pg_temp.units_of(v_q_leadw)));

  -- ═══════════════════════════════════════════════════════════════════════
  -- UNA SOLA FUNCIÓN: el DROP de la firma vieja no dejó dos candidatas
  -- ═══════════════════════════════════════════════════════════════════════
  v_f := v_f || jsonb_build_object('signatures', (
    select coalesce(jsonb_agg(pg_get_function_identity_arguments(p.oid) order by p.oid), '[]'::jsonb)
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'create_china_units_from_quote'));

  -- ═══════════════════════════════════════════════════════════════════════
  -- china_flow_counts: lo que la pestaña China cuenta por fase
  -- ═══════════════════════════════════════════════════════════════════════
  -- Todas las unidades de arriba entraron por 'Sonda C3 inicial'. Se mueve una a 'destino' y otra
  -- a 'destino' y a 'vacía': cuenta paradas (unit_count) e historial (history_count).
  v_u2 := (select id from public.china_units where quote_id = v_q_two order by created_at, id limit 1);
  perform pg_temp.as_user(v_owner, format('select public.change_china_unit_state(%L::uuid, %L::uuid)', v_u1, v_s_dest), true);
  perform pg_temp.as_user(v_owner, format('select public.change_china_unit_state(%L::uuid, %L::uuid)', v_u2, v_s_dest), true);
  perform pg_temp.as_user(v_owner, format('select public.change_china_unit_state(%L::uuid, %L::uuid)', v_u2, v_s_empty), true);

  v_f := v_f || jsonb_build_object('counts', jsonb_build_object(
    'columns', (select to_jsonb(p.proargnames) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                 where n.nspname = 'public' and p.proname = 'china_flow_counts'),
    'owner', pg_temp.json_as(v_owner, 'select coalesce(jsonb_object_agg(s.name, jsonb_build_array(c.unit_count, c.history_count)), ''{}''::jsonb) from public.china_flow_counts() c join public.china_unit_states s on s.id = c.state_id where s.name like ''Sonda C3%'''),
    -- Quien sólo configura el flujo NO lee unidades, pero ve los mismos números.
    'flowKeyOnly', pg_temp.json_as(v_a3, 'select coalesce(jsonb_object_agg(s.name, jsonb_build_array(c.unit_count, c.history_count)), ''{}''::jsonb) from public.china_flow_counts() c join public.china_unit_states s on s.id = c.state_id where s.name like ''Sonda C3%'''),
    'flowKeyOnlyReadsUnits', pg_temp.json_as(v_a3, 'select to_jsonb((select count(*) from public.china_units))'),
    'readKeyOnly', pg_temp.json_as(v_a1, 'select coalesce(jsonb_object_agg(s.name, jsonb_build_array(c.unit_count, c.history_count)), ''{}''::jsonb) from public.china_flow_counts() c join public.china_unit_states s on s.id = c.state_id where s.name like ''Sonda C3%'''),
    'rows', pg_temp.json_as(v_owner, 'select to_jsonb((select count(*) from public.china_flow_counts()))') = to_jsonb((select count(*) from public.china_unit_states))));
  v_c := pg_temp.rec(v_c, 'countsNoKey', pg_temp.as_user(v_a4, 'select * from public.china_flow_counts()', false));
  v_c := pg_temp.rec(v_c, 'countsWriteKeyOnly', pg_temp.as_user(v_a2, 'select * from public.china_flow_counts()', false));
  v_c := pg_temp.rec(v_c, 'countsAnon', pg_temp.as_role('anon', 'select * from public.china_flow_counts()'));
  -- Los mismos números con los que delete_china_unit_state rechaza.
  v_c := pg_temp.rec(v_c, 'deleteStateWithUnits', pg_temp.as_user(v_owner, format('select public.delete_china_unit_state(%L::uuid)', v_s_init), false));

  -- ═══════════════════════════════════════════════════════════════════════
  -- china_contact_names: la naviera de una unidad, para quien sólo la lee
  -- ═══════════════════════════════════════════════════════════════════════
  insert into public.contact_companies (name, relation, city, address, phone, email, notes, visibility, owner_id)
  values ('Sonda C3 Naviera usada', 'company', 'Santa Cruz', 'Calle Sonda', '555-0000', 'a@sonda-c3.invalid', 'nota', 'shared', v_owner)
  returning id into v_co_used;
  insert into public.contact_companies (name, relation, city, address, phone, email, notes, visibility, owner_id)
  values ('Sonda C3 Empresa sin unidades', 'company', 'Santa Cruz', 'Calle Sonda', '555-0000', 'b@sonda-c3.invalid', 'nota', 'shared', v_owner)
  returning id into v_co_other;
  insert into public.china_unit_transport (unit_id, carrier_company_id) values (v_u1, v_co_used);
  v_f := v_f || jsonb_build_object('contactNames', jsonb_build_object(
    -- a1 NO es dueño ni admin: no lee contact_companies, pero con china.unit.read ve el nombre.
    'readerSeesCompaniesDirectly', pg_temp.json_as(v_a1, 'select to_jsonb((select count(*) from public.contact_companies))'),
    'readerNames', pg_temp.json_as(v_a1, format('select coalesce(jsonb_agg(n.name order by n.name), ''[]''::jsonb) from public.china_contact_names(array[%L::uuid, %L::uuid]) n', v_co_used, v_co_other)),
    -- Sólo las que vienen en p_ids: no vuelca el directorio.
    'noIds', pg_temp.json_as(v_a1, 'select to_jsonb((select count(*) from public.china_contact_names(null)))'),
    'columns', (select to_jsonb(p.proargnames) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                 where n.nspname = 'public' and p.proname = 'china_contact_names'),
    'afterPrivate', null));
  -- Sigue nombrando a una empresa que pasó a privada después de usarse.
  update public.contact_companies set visibility = 'private' where id = v_co_used;
  v_f := jsonb_set(v_f, '{contactNames,afterPrivate}', pg_temp.json_as(v_owner, format(
    'select coalesce(jsonb_agg(n.name), ''[]''::jsonb) from public.china_contact_names(array[%L::uuid]) n', v_co_used)));
  v_c := pg_temp.rec(v_c, 'contactNamesWriteKeyOnly', pg_temp.as_user(v_a2, format('select * from public.china_contact_names(array[%L::uuid])', v_co_used), false));
  v_c := pg_temp.rec(v_c, 'contactNamesNoKey', pg_temp.as_user(v_a4, format('select * from public.china_contact_names(array[%L::uuid])', v_co_used), false));
  v_c := pg_temp.rec(v_c, 'contactNamesAnon', pg_temp.as_role('anon', format('select * from public.china_contact_names(array[%L::uuid])', v_co_used)));

  insert into _sonda_c3 (payload) values (jsonb_build_object('cases', v_c, 'facts', v_f));
end
$sonda$;

select payload::text from _sonda_c3;

rollback;
`
}

export function parseChinaScreensProbe(raw: string): ChinaScreensProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de las pantallas de China (C3) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as ChinaScreensProbeSnapshot
}
