/**
 * Sonda de COMPORTAMIENTO de las unidades China (C2 de docs/flujos-por-origen.md §2.1–§2.5,
 * §3.2–§3.4, §6.3, §12). Hermana de `part-item-state-probe.ts` (B3b) y de
 * `china-flow-config-probe.ts` (C1): corre dentro de un `BEGIN … ROLLBACK` desde
 * `pnpm gen:sql-snapshot`, y al snapshot llegan SQLSTATE, mensajes, nombres y conteos
 * (fixtures de nombre fijo, nunca uuids ni marcas de tiempo), así que `snapshot-freshness`
 * la puede regenerar y comparar byte a byte.
 *
 * POR QUÉ COMPORTAMIENTO. «Sin china.unit.read no se lee ninguna fila», «dos altas que
 * sumarían más de N» o «purgar la cotización se lleva su fila y deja las unidades» no son cosas
 * que un regex sobre el cuerpo de una función pueda probar: se ejercitan con los actores reales
 * (`authenticated` con los claims de un usuario del seed, y `service_role`) y se mide el
 * resultado.
 *
 * LO QUE NO PUEDE MEDIR. Dos altas SIMULTÁNEAS necesitan dos conexiones de verdad y esta sonda es
 * una sola transacción: eso lo prueba `e2e/china-unidades.spec.ts` con dos sesiones psql
 * concurrentes (la cota, el candado de la cotización y el PT409). Acá sí se mide lo que sale de
 * cada comprobación en secuencia, incluida la del trigger de la cota con `service_role`.
 *
 * ACTORES. El owner y el admin del seed (que reciben las tres claves en la migración), y cuatro
 * asesores a los que se les da un rol ADITIVO temporal con exactamente las claves del caso:
 *   a1  china.unit.read                      lee, no escribe ni mueve
 *   a2  china.unit.write                     crea y anota N, no lee ni mueve. Es además el
 *                                            autor del lead (tiene acceso a su teléfono) y
 *                                            de las cotizaciones de la sonda
 *   a3  china.unit.advance                   mueve, no lee ni escribe
 *   a4  china.unit.advance + concesión       el rol que concede la fase «restringida»
 *
 * LAS ESPERAS. Ninguna unidad puede tener proyecto de repuestos hasta C6, así que
 * `_china_unit_parts_wait_facts` responde «no aplica». La sonda mide eso tal cual y DESPUÉS
 * reemplaza la función DENTRO de su transacción (se deshace con el ROLLBACK) para ejercitar la
 * rama de espera de `change_china_unit_state` y de `china_unit_waits` con números, que es lo
 * que C6 enciende.
 *
 * `cases` guarda {sqlstate, message} por caso (null = la llamada terminó sin error); `facts`,
 * lo que se mide de otra forma (conteos, nombres, listas).
 */

export interface Outcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
}

export interface ChinaUnitsProbeSnapshot {
  cases: Record<string, Outcome>
  facts: Record<string, unknown>
}

export function chinaUnitsProbeSql(): string {
  return `
begin;

create temp table _sonda_c2 (payload jsonb) on commit drop;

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
    raise exception 'Fixture de la sonda C2 falló (%): % — %', p_sql, v_res->>'sqlstate', v_res->>'message';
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

-- Agrega un caso al objeto de casos.
create function pg_temp.rec(p_cases jsonb, p_key text, p_outcome jsonb) returns jsonb
language sql as $f$
  select p_cases || jsonb_build_object(p_key, p_outcome)
$f$;

-- Cuántas filas devuelve una consulta para ese usuario (null si falló).
create function pg_temp.n_as(p_uid uuid, p_sql text) returns bigint
language plpgsql as $f$
declare
  v_json jsonb;
begin
  v_json := pg_temp.json_as(p_uid, 'select jsonb_build_object(''n'', (' || p_sql || '))');
  return (v_json ->> 'n')::bigint;
end
$f$;

-- create_china_units_from_quote como p_uid, CONSERVANDO los efectos: la lista de ids o {error, message}.
create function pg_temp.create_as(p_uid uuid, p_quote uuid, p_count integer, p_state uuid) returns jsonb
language plpgsql as $f$
begin
  return pg_temp.json_as(p_uid, format(
    'select to_jsonb(public.create_china_units_from_quote(%L::uuid, %L::integer, %L::uuid))',
    p_quote, p_count, p_state));
end
$f$;

-- El mismo llamado como caso: mide y deshace.
create function pg_temp.create_case(p_uid uuid, p_quote uuid, p_count integer, p_state uuid) returns jsonb
language plpgsql as $f$
begin
  return pg_temp.as_user(p_uid, format(
    'select public.create_china_units_from_quote(%L::uuid, %L::integer, %L::uuid)',
    p_quote, p_count, p_state), false);
end
$f$;

create function pg_temp.set_case(p_uid uuid, p_quote uuid, p_n integer, p_keep boolean) returns jsonb
language plpgsql as $f$
begin
  return pg_temp.as_user(p_uid, format(
    'select public.set_china_quote_units(%L::uuid, %L::integer)', p_quote, p_n), p_keep);
end
$f$;

create function pg_temp.move_case(p_uid uuid, p_unit uuid, p_to uuid, p_note text, p_expected uuid, p_keep boolean) returns jsonb
language plpgsql as $f$
begin
  return pg_temp.as_user(p_uid, format(
    'select public.change_china_unit_state(%L::uuid, %L::uuid, %L, %L::uuid)',
    p_unit, p_to, p_note, p_expected), p_keep);
end
$f$;

-- El resultado de change_china_units_state como una lista de {unit, ok, errorCode, reason}, con la
-- etiqueta de la unidad (su cliente, que la sonda hace distinto en cada una).
create function pg_temp.batch_json(p_uid uuid, p_ids uuid[], p_to uuid, p_note text, p_expected uuid[]) returns jsonb
language plpgsql as $f$
begin
  return pg_temp.json_as(p_uid, format(
    'select coalesce(jsonb_agg(jsonb_build_object(''unit'', coalesce(u.notes, ''(no existe)''), ''ok'', r.ok, ''errorCode'', r.error_code, ''reason'', r.reason) order by r.ord), ''[]''::jsonb) from public.change_china_units_state(%L::uuid[], %L::uuid, %L, %L::uuid[]) with ordinality as r(unit_id, ok, error_code, reason, ord) left join public.china_units u on u.id = r.unit_id',
    p_ids, p_to, p_note, p_expected));
end
$f$;

-- La fase de una unidad, por nombre.
create function pg_temp.state_of(p_unit uuid) returns text
language sql as $f$
  select s.name from public.china_units u join public.china_unit_states s on s.id = u.current_state_id where u.id = p_unit
$f$;

create function pg_temp.hist_n(p_unit uuid) returns bigint
language sql as $f$
  select count(*) from public.china_unit_state_history where unit_id = p_unit
$f$;

-- El historial de una unidad: [[desde, hasta, nota]], en el orden en que se escribió (todas las
-- filas de una transacción comparten changed_at: se ordena por posición física).
create function pg_temp.hist_of(p_unit uuid) returns jsonb
language sql as $f$
  select coalesce(jsonb_agg(jsonb_build_array(f.name, t.name, h.note) order by h.ctid), '[]'::jsonb)
    from public.china_unit_state_history h
    left join public.china_unit_states f on f.id = h.from_state_id
    join public.china_unit_states t on t.id = h.to_state_id
   where h.unit_id = p_unit
$f$;

create function pg_temp.audit_n(p_mark bigint, p_action text) returns bigint
language sql as $f$
  select count(*) from public.audit_logs where id > p_mark and action::text = p_action
$f$;

-- Manda una raíz a la papelera con la RPC real, como p_admin, y devuelve el lote.
create function pg_temp.trash(p_admin uuid, p_origin text, p_id uuid) returns uuid
language plpgsql as $f$
declare
  v_res jsonb;
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', p_admin, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v_res := public.trash_vehicles(
    jsonb_build_array(jsonb_build_object('origin', p_origin, 'id', p_id)),
    'single', 'sonda de test/sql-parity/china-units-probe.ts', true, null);
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return (v_res ->> 'batch_id')::uuid;
end
$f$;

-- Reemplaza la cuenta de repuestos de una unidad (la que C6 trae de verdad): DENTRO de la
-- transacción de la sonda, que se deshace.
create function pg_temp.override_facts(p_applies boolean, p_total integer, p_arrived integer, p_ended integer, p_pending integer) returns void
language plpgsql as $f$
begin
  execute format($ov$create or replace function public._china_unit_parts_wait_facts(p_unit_id uuid, p_part_state_id uuid)
    returns table (applies boolean, total integer, arrived integer, ended integer, pending integer)
    language sql stable security definer set search_path to 'public'
    as 'select %s, %s, %s, %s, %s'$ov$, p_applies::text, p_total, p_arrived, p_ended, p_pending);
end
$f$;

do $sonda$
declare
  v_nil        constant text := '00000000-0000-0000-0000-00000000ffff';
  v_tag        constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 10);
  v_owner      uuid;
  v_admin      uuid;
  v_advisors   uuid[];
  v_a1         uuid;
  v_a2         uuid;
  v_a3         uuid;
  v_a4         uuid;
  v_r_read     uuid;
  v_r_write    uuid;
  v_r_adv      uuid;
  v_r_enc      uuid;
  v_lead       uuid;
  v_cat        uuid;
  v_cv         uuid;
  v_cv_dead    uuid;
  v_cv_m       uuid;
  v_cv_p       uuid;
  v_cv_t       uuid;
  v_office     uuid;
  -- Cotizaciones
  v_q_a        uuid;
  v_q_b        uuid;
  v_q_d        uuid;
  v_q_c        uuid;
  v_q_e        uuid;
  v_q_f        uuid;
  v_q_usa      uuid;
  v_q_pre      uuid;
  v_q_inv      uuid;
  v_q_rep      uuid;
  v_q_off      uuid;
  v_q_trash    uuid;
  v_q_nolead   uuid;
  v_q_dead     uuid;
  v_q_p        uuid;
  v_q_m        uuid;
  -- Fases
  v_s_init     uuid;
  v_s_initoff  uuid;
  v_s_initb    uuid;
  v_s_dest     uuid;
  v_s_off      uuid;
  v_s_free     uuid;
  v_s_reqf     uuid;
  v_s_reqs     uuid;
  v_s_reqc     uuid;
  v_s_enc      uuid;
  v_s_waitp    uuid;
  v_s_waitb    uuid;
  v_s_waits    uuid;
  v_s_next     uuid;
  v_s_loose    uuid;
  v_s_pass     uuid;
  v_ps_inst    uuid;
  -- Unidades
  v_ids        jsonb;
  v_ua1        uuid;
  v_ua2        uuid;
  v_ua3        uuid;
  v_ub         uuid[];
  v_ud         uuid[];
  v_uf         uuid[];
  v_up         uuid[];
  v_um         uuid[];
  v_ufull      uuid;
  v_ubare      uuid;
  v_ugone      uuid;
  v_co         uuid;
  v_co_gone    uuid;
  v_port_a     uuid;
  v_port_b     uuid;
  v_batch      uuid;
  v_mark       bigint;
  v_res        jsonb;
  v_n          bigint;
  v_i          integer;
  v_c          jsonb := '{}'::jsonb;
  v_f          jsonb := '{}'::jsonb;
  v_b          jsonb := '{}'::jsonb;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by email limit 1;
  select id into v_admin from public.profiles
   where role = 'admin' and is_active and not is_blocked order by email limit 1;
  select array_agg(id order by email) into v_advisors from (
    select id, email from public.profiles
     where role = 'advisor' and is_active and not is_blocked order by email limit 4) a;
  if v_owner is null or v_admin is null or coalesce(cardinality(v_advisors), 0) < 4 then
    raise exception 'La sonda C2 necesita un owner, un admin y cuatro asesores activos en el seed.';
  end if;
  v_a1 := v_advisors[1];
  v_a2 := v_advisors[2];
  v_a3 := v_advisors[3];
  v_a4 := v_advisors[4];

  -- ── Fixture: cuatro roles aditivos ───────────────────────────────────
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_c2_read_' || v_tag, 'Sonda C2 leer', false, 900) returning id into v_r_read;
  insert into public.role_permissions (role_id, permission_key) values (v_r_read, 'china.unit.read');
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_c2_write_' || v_tag, 'Sonda C2 escribir', false, 901) returning id into v_r_write;
  insert into public.role_permissions (role_id, permission_key) values (v_r_write, 'china.unit.write');
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_c2_adv_' || v_tag, 'Sonda C2 mover', false, 902) returning id into v_r_adv;
  insert into public.role_permissions (role_id, permission_key) values (v_r_adv, 'china.unit.advance');
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_c2_enc_' || v_tag, 'Sonda C2 encargado', false, 903) returning id into v_r_enc;
  insert into public.role_permissions (role_id, permission_key) values (v_r_enc, 'china.unit.advance');
  insert into public.user_roles (user_id, role_id, is_primary) values
    (v_a1, v_r_read, false), (v_a2, v_r_write, false), (v_a3, v_r_adv, false), (v_a4, v_r_enc, false);

  -- ── Fixture: el cliente, el modelo y las cotizaciones ────────────────
  -- El lead lo crea a2: el trigger de leads le da acceso activo, así que ve el teléfono entero;
  -- el owner y el admin no.
  insert into public.leads (full_name, primary_phone, created_by)
  values ('Sonda C2 Cliente', '+59170000777', v_a2) returning id into v_lead;

  insert into public.catalog_categories (name, created_by, is_active)
  values ('SondaC2Categoria' || v_tag, v_owner, true) returning id into v_cat;
  insert into public.catalog_vehicles (category_id, description, brand, model, year, created_by)
  values (v_cat, 'Sonda C2 descripción', 'Sonda', 'C2 Modelo', 2025, v_owner) returning id into v_cv;
  insert into public.catalog_vehicles (category_id, description, brand, model, year, created_by)
  values (v_cat, 'Sonda C2 modelo que se va a la papelera', 'Sonda', 'C2 Muerto', 2025, v_owner) returning id into v_cv_dead;
  insert into public.catalog_vehicles (category_id, description, brand, model, year, created_by)
  values (v_cat, 'Sonda C2 modelo que se manda', 'Sonda', 'C2 Mandado', 2025, v_owner) returning id into v_cv_m;
  insert into public.catalog_vehicles (category_id, description, brand, model, year, created_by)
  values (v_cat, 'Sonda C2 modelo purgado', 'Sonda', 'C2 Purgado', 2025, v_owner) returning id into v_cv_p;
  insert into public.catalog_vehicles (category_id, description, brand, model, year, created_by)
  values (v_cat, 'Sonda C2 modelo de la cotización en la papelera', 'Sonda', 'C2 Papelera', 2025, v_owner) returning id into v_cv_t;
  insert into public.office_vehicles (brand, title, model, created_by, status)
  values ('SondaC2' || v_tag, 'SondaC2Oficina' || v_tag, 'X', v_owner, 'available') returning id into v_office;

  -- Eligible: China, final, activa, sin Oficina, con modelo y con lead. Las crea a2 (es quien las lee).
  insert into public.quotes (created_by, import_source, kind, status, catalog_vehicle_id, lead_id, title)
  values (v_a2, 'china', 'final', 'active', v_cv, v_lead, 'Sonda C2 qA') returning id into v_q_a;
  insert into public.quotes (created_by, import_source, kind, status, catalog_vehicle_id, lead_id, title)
  values (v_a2, 'china', 'final', 'active', v_cv, v_lead, 'Sonda C2 qB') returning id into v_q_b;
  insert into public.quotes (created_by, import_source, kind, status, catalog_vehicle_id, lead_id, title)
  values (v_a2, 'china', 'final', 'active', v_cv, v_lead, 'Sonda C2 qD') returning id into v_q_d;
  insert into public.quotes (created_by, import_source, kind, status, catalog_vehicle_id, lead_id, title)
  values (v_a2, 'china', 'final', 'active', v_cv, v_lead, 'Sonda C2 qC') returning id into v_q_c;
  insert into public.quotes (created_by, import_source, kind, status, catalog_vehicle_id, lead_id, title)
  values (v_a2, 'china', 'final', 'active', v_cv, v_lead, 'Sonda C2 qE') returning id into v_q_e;
  insert into public.quotes (created_by, import_source, kind, status, catalog_vehicle_id, lead_id, title)
  values (v_a2, 'china', 'final', 'active', v_cv, v_lead, 'Sonda C2 qF') returning id into v_q_f;
  -- Las que no cumplen, una por motivo.
  insert into public.quotes (created_by, import_source, kind, status, title)
  values (v_owner, 'usa', 'preliminary', 'active', 'Sonda C2 USA') returning id into v_q_usa;
  insert into public.quotes (created_by, import_source, kind, status, catalog_vehicle_id, lead_id, title)
  values (v_owner, 'china', 'preliminary', 'active', v_cv, v_lead, 'Sonda C2 preliminar') returning id into v_q_pre;
  insert into public.quotes (created_by, import_source, kind, status, catalog_vehicle_id, lead_id, title)
  values (v_owner, 'china', 'final', 'invalid', v_cv, v_lead, 'Sonda C2 invalidada') returning id into v_q_inv;
  insert into public.quotes (created_by, import_source, kind, status, catalog_vehicle_id, lead_id, title)
  values (v_owner, 'china', 'final', 'reported', v_cv, v_lead, 'Sonda C2 reportada') returning id into v_q_rep;
  insert into public.quotes (created_by, import_source, kind, status, catalog_vehicle_id, office_vehicle_id, lead_id, title)
  values (v_owner, 'china', 'final', 'active', v_cv, v_office, v_lead, 'Sonda C2 con Oficina') returning id into v_q_off;
  -- Una cotización no entra a la papelera sola: viaja con su modelo (regla de ancla).
  insert into public.quotes (created_by, import_source, kind, status, catalog_vehicle_id, lead_id, title)
  values (v_owner, 'china', 'final', 'active', v_cv_t, v_lead, 'Sonda C2 en la papelera') returning id into v_q_trash;
  perform pg_temp.trash(v_admin, 'china', v_cv_t);
  insert into public.quotes (created_by, import_source, kind, status, catalog_vehicle_id, title)
  values (v_owner, 'china', 'final', 'active', v_cv, 'Sonda C2 sin lead') returning id into v_q_nolead;
  insert into public.quotes (created_by, import_source, kind, status, catalog_vehicle_id, lead_id, title)
  values (v_owner, 'china', 'final', 'active', v_cv_dead, v_lead, 'Sonda C2 modelo muerto') returning id into v_q_dead;
  -- El modelo a la papelera lleva su cotización; se la devuelve a mano para fabricar «modelo en
  -- la papelera y cotización viva», el estado que el borrado por ancla no produce solo.
  perform pg_temp.trash(v_admin, 'china', v_cv_dead);
  update public.quotes set deleted_at = null, trash_batch_id = null where id = v_q_dead;
  insert into public.quotes (created_by, import_source, kind, status, catalog_vehicle_id, lead_id, title)
  values (v_owner, 'china', 'final', 'active', v_cv_p, v_lead, 'Sonda C2 qPurga') returning id into v_q_p;
  insert into public.quotes (created_by, import_source, kind, status, catalog_vehicle_id, lead_id, title)
  values (v_owner, 'china', 'final', 'active', v_cv_m, v_lead, 'Sonda C2 qModelo') returning id into v_q_m;

  -- Empresa y puertos para el transporte de las unidades.
  insert into public.contact_companies (name, relation, city, address, phone, email, notes, visibility, owner_id)
  values ('Sonda C2 Naviera', 'company', 'Santa Cruz', 'Calle Sonda', '555-0000', 'a@sonda-c2.invalid', 'nota', 'shared', v_owner)
  returning id into v_co;
  insert into public.contact_companies (name, relation, city, address, phone, email, notes, visibility, owner_id)
  values ('Sonda C2 Naviera que se borra', 'company', 'Santa Cruz', 'Calle Sonda', '555-0000', 'b@sonda-c2.invalid', 'nota', 'shared', v_owner)
  returning id into v_co_gone;
  insert into public.ports (name, latitude, longitude, created_by) values ('Sonda C2 Puerto A', 0, 0, v_owner) returning id into v_port_a;
  insert into public.ports (name, latitude, longitude, created_by) values ('Sonda C2 Puerto B', 0, 0, v_owner) returning id into v_port_b;

  -- ═══════════════════════════════════════════════════════════════════════
  -- SIN FASE INICIAL: el flujo China arranca vacío. Se baja cualquier inicial que hubiera
  -- (la sonda se deshace) para medir el caso con la base que se espera.
  -- ═══════════════════════════════════════════════════════════════════════
  update public.china_unit_states set is_initial = false;
  v_c := pg_temp.rec(v_c, 'createNoInitialPhase', pg_temp.create_case(v_owner, v_q_a, 1, null));

  -- ── Las fases y lo que pide cada una ─────────────────────────────────
  insert into public.part_states (name, created_by, sort_order) values ('Sonda C2 Instalado', v_owner, 9990) returning id into v_ps_inst;

  insert into public.china_unit_states (name, created_by, sort_order, is_initial) values ('Sonda C2 inicial', v_owner, 9970, true) returning id into v_s_init;
  insert into public.china_unit_states (name, created_by, sort_order, is_initial, is_active) values ('Sonda C2 inicial inactiva', v_owner, 9971, true, false) returning id into v_s_initoff;
  insert into public.china_unit_states (name, created_by, sort_order) values ('Sonda C2 destino', v_owner, 9972) returning id into v_s_dest;
  insert into public.china_unit_states (name, created_by, sort_order, is_active) values ('Sonda C2 inactiva', v_owner, 9973, false) returning id into v_s_off;
  insert into public.china_unit_states (name, created_by, sort_order) values ('Sonda C2 sin transición', v_owner, 9974) returning id into v_s_free;
  insert into public.china_unit_states (name, created_by, sort_order) values ('Sonda C2 pide naviera', v_owner, 9975) returning id into v_s_reqf;
  insert into public.china_unit_states (name, created_by, sort_order) values ('Sonda C2 sólo avisa', v_owner, 9976) returning id into v_s_reqs;
  insert into public.china_unit_states (name, created_by, sort_order) values ('Sonda C2 pide contenedor', v_owner, 9977) returning id into v_s_reqc;
  insert into public.china_unit_states (name, created_by, sort_order) values ('Sonda C2 restringida', v_owner, 9978) returning id into v_s_enc;
  insert into public.china_unit_states (name, created_by, sort_order) values ('Sonda C2 espera repuestos', v_owner, 9979) returning id into v_s_waitp;
  insert into public.china_unit_states (name, created_by, sort_order) values ('Sonda C2 pide naviera y espera', v_owner, 9980) returning id into v_s_waitb;
  insert into public.china_unit_states (name, created_by, sort_order) values ('Sonda C2 espera que sólo avisa', v_owner, 9981) returning id into v_s_waits;
  insert into public.china_unit_states (name, created_by, sort_order) values ('Sonda C2 siguiente', v_owner, 9982) returning id into v_s_next;
  insert into public.china_unit_states (name, created_by, sort_order) values ('Sonda C2 suelta', v_owner, 9983) returning id into v_s_loose;
  insert into public.china_unit_states (name, created_by, sort_order) values ('Sonda C2 de paso', v_owner, 9984) returning id into v_s_pass;
  insert into public.china_unit_state_transitions (from_state_id, to_state_id, created_by)
  select v_s_init, t, v_owner
    from unnest(array[v_s_dest, v_s_off, v_s_reqf, v_s_reqs, v_s_reqc, v_s_enc, v_s_waitp, v_s_waitb, v_s_waits]) as t;
  insert into public.china_unit_state_transitions (from_state_id, to_state_id, created_by) values
    (v_s_dest, v_s_next, v_owner), (v_s_init, v_s_pass, v_owner), (v_s_pass, v_s_next, v_owner);
  insert into public.china_unit_state_requirements (state_id, kind, field_key, is_blocking, created_by) values
    (v_s_reqf, 'field', 'unit.carrier', true, v_owner),
    (v_s_reqs, 'field', 'unit.carrier', false, v_owner),
    (v_s_reqc, 'field', 'unit.container_number', true, v_owner),
    (v_s_waitb, 'field', 'unit.carrier', true, v_owner);
  insert into public.china_unit_state_requirements (state_id, kind, wait_part_state_id, is_blocking, created_by) values
    (v_s_waitp, 'wait', v_ps_inst, true, v_owner),
    (v_s_waitb, 'wait', v_ps_inst, true, v_owner),
    (v_s_waits, 'wait', v_ps_inst, false, v_owner);
  insert into public.china_unit_state_allowed_roles (state_id, role_id, created_by) values (v_s_enc, v_r_enc, v_owner);

  -- ═══════════════════════════════════════════════════════════════════════
  -- CREAR: lo que se rechaza (cada caso mide y deshace)
  -- ═══════════════════════════════════════════════════════════════════════
  v_c := pg_temp.rec(v_c, 'createNoKeyReadOnly', pg_temp.create_case(v_a1, v_q_a, 1, null));
  v_c := pg_temp.rec(v_c, 'createNoKeyAdvanceOnly', pg_temp.create_case(v_a3, v_q_a, 1, null));
  v_c := pg_temp.rec(v_c, 'createAnon', pg_temp.as_role('anon', format(
    'select public.create_china_units_from_quote(%L::uuid, 1, null)', v_q_a), false));
  v_c := pg_temp.rec(v_c, 'createQuoteMissing', pg_temp.create_case(v_owner, v_nil::uuid, 1, null));
  v_c := pg_temp.rec(v_c, 'createUsa', pg_temp.create_case(v_owner, v_q_usa, 1, null));
  v_c := pg_temp.rec(v_c, 'createPreliminary', pg_temp.create_case(v_owner, v_q_pre, 1, null));
  v_c := pg_temp.rec(v_c, 'createInvalid', pg_temp.create_case(v_owner, v_q_inv, 1, null));
  v_c := pg_temp.rec(v_c, 'createReported', pg_temp.create_case(v_owner, v_q_rep, 1, null));
  v_c := pg_temp.rec(v_c, 'createWithOffice', pg_temp.create_case(v_owner, v_q_off, 1, null));
  v_c := pg_temp.rec(v_c, 'createTrashedQuote', pg_temp.create_case(v_owner, v_q_trash, 1, null));
  v_c := pg_temp.rec(v_c, 'createNoLead', pg_temp.create_case(v_owner, v_q_nolead, 1, null));
  v_c := pg_temp.rec(v_c, 'createTrashedModel', pg_temp.create_case(v_owner, v_q_dead, 1, null));
  v_c := pg_temp.rec(v_c, 'createCountZero', pg_temp.create_case(v_owner, v_q_a, 0, null));
  v_c := pg_temp.rec(v_c, 'createCountNull', pg_temp.create_case(v_owner, v_q_a, null, null));
  v_c := pg_temp.rec(v_c, 'createStateMissing', pg_temp.create_case(v_owner, v_q_a, 1, v_nil::uuid));
  v_c := pg_temp.rec(v_c, 'createStateNotInitial', pg_temp.create_case(v_owner, v_q_a, 1, v_s_dest));
  v_c := pg_temp.rec(v_c, 'createStateInactiveInitial', pg_temp.create_case(v_owner, v_q_a, 1, v_s_initoff));
  -- Nada se creó con ninguno de esos rechazos.
  v_f := v_f || jsonb_build_object('afterRejections',
    (select count(*) from public.china_units where model_label like 'Sonda C2%'));

  -- Dos fases iniciales activas: p_state_id es obligatorio.
  insert into public.china_unit_states (name, created_by, sort_order, is_initial) values ('Sonda C2 inicial B', v_owner, 9969, true) returning id into v_s_initb;
  v_c := pg_temp.rec(v_c, 'createTwoInitialsNoState', pg_temp.create_case(v_owner, v_q_a, 1, null));
  v_c := pg_temp.rec(v_c, 'createTwoInitialsWithState', pg_temp.create_case(v_owner, v_q_a, 1, v_s_initb));
  update public.china_unit_states set is_initial = false where id = v_s_initb;

  -- ═══════════════════════════════════════════════════════════════════════
  -- UNA VENTA, UNA UNIDAD (sin fila en china_quote_units, N = 1)
  -- ═══════════════════════════════════════════════════════════════════════
  v_mark := coalesce((select max(id) from public.audit_logs), 0);
  v_ids := pg_temp.create_as(v_owner, v_q_a, 1, null);
  v_ua1 := (v_ids ->> 0)::uuid;
  v_c := pg_temp.rec(v_c, 'createN1SecondCall', pg_temp.create_case(v_owner, v_q_a, 1, null));
  v_f := v_f || jsonb_build_object('n1', jsonb_build_object(
    'created', jsonb_array_length(v_ids),
    'rowsInQuoteUnits', (select count(*) from public.china_quote_units where quote_id = v_q_a),
    'state', pg_temp.state_of(v_ua1),
    'history', pg_temp.hist_of(v_ua1),
    'modelLabel', (select model_label from public.china_units where id = v_ua1),
    'clientName', (select client_name from public.china_units where id = v_ua1),
    -- El owner no tiene acceso al lead: el celular NO viaja.
    'clientPhoneOwnerCreated', (select client_phone from public.china_units where id = v_ua1),
    'leadLinked', (select lead_id = v_lead from public.china_units where id = v_ua1),
    'quoteLinked', (select quote_id = v_q_a from public.china_units where id = v_ua1),
    'modelLinked', (select catalog_vehicle_id = v_cv from public.china_units where id = v_ua1),
    'auditCreated', pg_temp.audit_n(v_mark, 'china_unit_created'),
    'auditNew', (select new_data - 'quote_id' - 'state_id' from public.audit_logs
                  where id > v_mark and action::text = 'china_unit_created' and target_id = v_ua1)));

  -- ═══════════════════════════════════════════════════════════════════════
  -- N = 3 en una venta: a2 (quien crea, sin ser admin ni dueño) la anota y crea; el celular
  -- viaja SÓLO para quien tiene acceso al lead (a2 sí, el owner no)
  -- ═══════════════════════════════════════════════════════════════════════
  v_mark := coalesce((select max(id) from public.audit_logs), 0);
  v_c := pg_temp.rec(v_c, 'setNoKeyReadOnly', pg_temp.set_case(v_a1, v_q_a, 3, false));
  v_c := pg_temp.rec(v_c, 'setNoKeyAdvanceOnly', pg_temp.set_case(v_a3, v_q_a, 3, false));
  v_c := pg_temp.rec(v_c, 'setWriteKeyOnFinalQuote', pg_temp.set_case(v_a2, v_q_a, 3, true));
  v_f := v_f || jsonb_build_object('setByWriter', jsonb_build_object(
    'storedN', (select units_count from public.china_quote_units where quote_id = v_q_a),
    'audit', (select jsonb_build_array(old_data -> 'units_count', new_data -> 'units_count', actor_id = v_a2)
                from public.audit_logs where id > v_mark and action::text = 'china_quote_units_set' and target_id = v_q_a)));
  v_ids := pg_temp.create_as(v_a2, v_q_a, 1, null);
  v_ua2 := (v_ids ->> 0)::uuid;
  v_f := v_f || jsonb_build_object('phone', jsonb_build_object(
    'createdByWriterWithLeadAccess', (select client_phone from public.china_units where id = v_ua2),
    'createdByOwner', (select client_phone from public.china_units where id = v_ua1),
    'createdByWriterError', v_ids ->> 'error'));
  -- 2 de 3: pedir 2 más rechaza con los tres números y no crea ninguna.
  v_c := pg_temp.rec(v_c, 'createMoreThanLeft', pg_temp.create_case(v_owner, v_q_a, 2, null));
  v_f := v_f || jsonb_build_object('afterMoreThanLeft',
    (select count(*) from public.china_units where quote_id = v_q_a));
  v_ids := pg_temp.create_as(v_owner, v_q_a, 1, null);
  v_ua3 := (v_ids ->> 0)::uuid;
  v_c := pg_temp.rec(v_c, 'createWhenComplete', pg_temp.create_case(v_owner, v_q_a, 1, null));

  -- ── Una llamada que crea las tres de una vez (con su historial y su auditoría) ──
  v_mark := coalesce((select max(id) from public.audit_logs), 0);
  perform pg_temp.must(v_owner, format('select public.set_china_quote_units(%L::uuid, 3)', v_q_b));
  v_ids := pg_temp.create_as(v_owner, v_q_b, 3, null);
  v_ub := array(select (jsonb_array_elements_text(v_ids))::uuid);
  v_f := v_f || jsonb_build_object('threeAtOnce', jsonb_build_object(
    'created', coalesce(cardinality(v_ub), 0),
    'historyRows', (select count(*) from public.china_unit_state_history where unit_id = any(v_ub)),
    'historyFirstEntries', (select count(*) from public.china_unit_state_history where unit_id = any(v_ub) and from_state_id is null),
    'auditCreated', pg_temp.audit_n(v_mark, 'china_unit_created'),
    'ordinals', (select jsonb_agg(new_data -> 'ordinal' order by id) from public.audit_logs
                  where id > v_mark and action::text = 'china_unit_created'),
    'unitsCounts', (select jsonb_agg(distinct new_data -> 'units_count') from public.audit_logs
                     where id > v_mark and action::text = 'china_unit_created'),
    'allShareModelClientAndState', (select count(distinct (model_label, client_name, current_state_id)) = 1
                                      from public.china_units where id = any(v_ub))));
  v_c := pg_temp.rec(v_c, 'createAfterThree', pg_temp.create_case(v_owner, v_q_b, 1, null));

  -- ── Dos y luego dos con N = 3: la segunda se rechaza entera ─────────────
  perform pg_temp.must(v_owner, format('select public.set_china_quote_units(%L::uuid, 3)', v_q_d));
  v_ids := pg_temp.create_as(v_owner, v_q_d, 2, null);
  v_ud := array(select (jsonb_array_elements_text(v_ids))::uuid);
  v_c := pg_temp.rec(v_c, 'createTwoThenTwo', pg_temp.create_case(v_owner, v_q_d, 2, null));
  v_f := v_f || jsonb_build_object('twoThenTwo', jsonb_build_object(
    'firstCall', coalesce(cardinality(v_ud), 0),
    'unitsAfterSecond', (select count(*) from public.china_units where quote_id = v_q_d)));

  -- ═══════════════════════════════════════════════════════════════════════
  -- LA COTA SOBREVIVE A LA RPC: service_role no pasa de N
  -- ═══════════════════════════════════════════════════════════════════════
  v_c := pg_temp.rec(v_c, 'serviceRoleInsertOverN', pg_temp.as_role('service_role', format(
    'insert into public.china_units (quote_id, model_label, client_name, current_state_id) values (%L::uuid, ''Sonda C2 de más'', ''Cliente'', %L::uuid)',
    v_q_b, v_s_init), false));
  v_c := pg_temp.rec(v_c, 'serviceRoleInsertWithinN', pg_temp.as_role('service_role', format(
    'insert into public.china_units (quote_id, model_label, client_name, current_state_id) values (%L::uuid, ''Sonda C2 dentro'', ''Cliente'', %L::uuid)',
    v_q_d, v_s_init), false));
  v_c := pg_temp.rec(v_c, 'serviceRoleInsertOnTrashedQuote', pg_temp.as_role('service_role', format(
    'insert into public.china_units (quote_id, model_label, client_name, current_state_id) values (%L::uuid, ''Sonda C2 papelera'', ''Cliente'', %L::uuid)',
    v_q_trash, v_s_init), false));
  v_c := pg_temp.rec(v_c, 'serviceRoleInsertWithoutQuote', pg_temp.as_role('service_role', format(
    'insert into public.china_units (model_label, client_name, current_state_id) values (''Sonda C2 sin venta'', ''Cliente'', %L::uuid)',
    v_s_init), false));

  -- ═══════════════════════════════════════════════════════════════════════
  -- N: el piso, la condición y lo que se audita
  -- ═══════════════════════════════════════════════════════════════════════
  v_c := pg_temp.rec(v_c, 'setMissingQuote', pg_temp.set_case(v_owner, v_nil::uuid, 2, false));
  v_c := pg_temp.rec(v_c, 'setZero', pg_temp.set_case(v_owner, v_q_e, 0, false));
  v_c := pg_temp.rec(v_c, 'setNull', pg_temp.as_user(v_owner, format(
    'select public.set_china_quote_units(%L::uuid, null)', v_q_e), false));
  v_c := pg_temp.rec(v_c, 'setUsaMoreThanOne', pg_temp.set_case(v_owner, v_q_usa, 2, false));
  v_c := pg_temp.rec(v_c, 'setPreliminaryMoreThanOne', pg_temp.set_case(v_owner, v_q_pre, 2, false));
  v_c := pg_temp.rec(v_c, 'setInvalidMoreThanOne', pg_temp.set_case(v_owner, v_q_inv, 2, false));
  v_c := pg_temp.rec(v_c, 'setReportedMoreThanOne', pg_temp.set_case(v_owner, v_q_rep, 2, false));
  v_c := pg_temp.rec(v_c, 'setWithOfficeMoreThanOne', pg_temp.set_case(v_owner, v_q_off, 2, false));
  v_c := pg_temp.rec(v_c, 'setTrashedMoreThanOne', pg_temp.set_case(v_owner, v_q_trash, 2, false));
  v_c := pg_temp.rec(v_c, 'setTrashedOne', pg_temp.set_case(v_owner, v_q_trash, 1, false));
  -- Escribir 1 siempre se puede (sin fila ya vale 1) y no deja ninguna fila.
  v_c := pg_temp.rec(v_c, 'setUsaOne', pg_temp.set_case(v_owner, v_q_usa, 1, true));
  v_f := v_f || jsonb_build_object('setOneLeavesNoRow',
    (select count(*) from public.china_quote_units where quote_id in (v_q_usa, v_q_e)));

  v_mark := coalesce((select max(id) from public.audit_logs), 0);
  v_c := pg_temp.rec(v_c, 'setEligibleTwo', pg_temp.set_case(v_a2, v_q_e, 2, true));
  v_c := pg_temp.rec(v_c, 'setSameValue', pg_temp.set_case(v_a2, v_q_e, 2, true));
  v_c := pg_temp.rec(v_c, 'setEligibleThree', pg_temp.set_case(v_owner, v_q_e, 3, true));
  v_f := v_f || jsonb_build_object('setAudit', jsonb_build_object(
    'rows', pg_temp.audit_n(v_mark, 'china_quote_units_set'),
    'oldNew', (select jsonb_agg(jsonb_build_array(old_data -> 'units_count', new_data -> 'units_count') order by id)
                 from public.audit_logs
                where id > v_mark and action::text = 'china_quote_units_set' and target_id = v_q_e),
    'storedN', (select units_count from public.china_quote_units where quote_id = v_q_e)));

  -- El piso: qB tiene 3 unidades.
  v_c := pg_temp.rec(v_c, 'floorSetTwo', pg_temp.set_case(v_owner, v_q_b, 2, false));
  v_c := pg_temp.rec(v_c, 'floorSetOne', pg_temp.set_case(v_owner, v_q_b, 1, false));
  v_c := pg_temp.rec(v_c, 'floorSetSame', pg_temp.set_case(v_owner, v_q_b, 3, false));
  v_c := pg_temp.rec(v_c, 'floorSetUp', pg_temp.set_case(v_owner, v_q_b, 4, false));
  v_c := pg_temp.rec(v_c, 'floorServiceRoleDeleteRow', pg_temp.as_role('service_role', format(
    'delete from public.china_quote_units where quote_id = %L::uuid', v_q_b), false));
  v_c := pg_temp.rec(v_c, 'floorServiceRoleLower', pg_temp.as_role('service_role', format(
    'update public.china_quote_units set units_count = 1 where quote_id = %L::uuid', v_q_b), false));
  v_c := pg_temp.rec(v_c, 'floorServiceRoleRaise', pg_temp.as_role('service_role', format(
    'update public.china_quote_units set units_count = 9 where quote_id = %L::uuid', v_q_b), false));
  v_f := v_f || jsonb_build_object('floorUnchanged',
    (select units_count from public.china_quote_units where quote_id = v_q_b));
  -- authenticated no escribe la tabla ni directo.
  v_c := pg_temp.rec(v_c, 'directInsertQuoteUnits', pg_temp.as_user(v_owner, format(
    'insert into public.china_quote_units (quote_id, units_count) values (%L::uuid, 2)', v_q_pre), false));
  v_c := pg_temp.rec(v_c, 'directUpdateQuoteUnits', pg_temp.as_user(v_owner, format(
    'update public.china_quote_units set units_count = 9 where quote_id = %L::uuid', v_q_b), false));
  v_c := pg_temp.rec(v_c, 'directDeleteQuoteUnits', pg_temp.as_user(v_owner, format(
    'delete from public.china_quote_units where quote_id = %L::uuid', v_q_b), false));

  -- ── Una fila que dejó de cumplir queda INERTE (qC) ───────────────────
  perform pg_temp.must(v_owner, format('select public.set_china_quote_units(%L::uuid, 3)', v_q_c));
  -- Un admin puede editar una cotización final (es la premisa del caso): la invalida.
  perform pg_temp.must(v_admin, format('update public.quotes set status = ''invalid'' where id = %L::uuid', v_q_c));
  v_c := pg_temp.rec(v_c, 'inertCreate', pg_temp.create_case(v_owner, v_q_c, 1, null));
  v_c := pg_temp.rec(v_c, 'inertRaise', pg_temp.set_case(v_owner, v_q_c, 4, false));
  v_c := pg_temp.rec(v_c, 'inertLowerToOne', pg_temp.set_case(v_owner, v_q_c, 1, true));
  v_f := v_f || jsonb_build_object('inert', jsonb_build_object(
    'unitsCreated', (select count(*) from public.china_units where quote_id = v_q_c),
    'storedAfterLowering', (select units_count from public.china_quote_units where quote_id = v_q_c)));

  -- ═══════════════════════════════════════════════════════════════════════
  -- BORRAR UNA UNIDAD
  -- ═══════════════════════════════════════════════════════════════════════
  v_c := pg_temp.rec(v_c, 'deleteNoKeyReadOnly', pg_temp.as_user(v_a1, format('select public.delete_china_unit(%L::uuid)', v_ub[1]), false));
  v_c := pg_temp.rec(v_c, 'deleteNoKeyAdvanceOnly', pg_temp.as_user(v_a3, format('select public.delete_china_unit(%L::uuid)', v_ub[1]), false));
  v_c := pg_temp.rec(v_c, 'deleteMissing', pg_temp.as_user(v_owner, format('select public.delete_china_unit(%L::uuid)', v_nil), false));
  v_c := pg_temp.rec(v_c, 'directDeleteUnit', pg_temp.as_user(v_owner, format('delete from public.china_units where id = %L::uuid', v_ub[1]), false));
  -- Una unidad con transporte, para ver que se va con ella.
  perform pg_temp.must(v_owner, format(
    'insert into public.china_unit_transport (unit_id, carrier_company_id, container_number) values (%L::uuid, %L::uuid, ''SONDA-1'')', v_ub[3], v_co));
  v_mark := coalesce((select max(id) from public.audit_logs), 0);
  v_c := pg_temp.rec(v_c, 'deleteOk', pg_temp.as_user(v_owner, format('select public.delete_china_unit(%L::uuid)', v_ub[3]), true));
  v_f := v_f || jsonb_build_object('deleted', jsonb_build_object(
    'unitGone', not exists (select 1 from public.china_units where id = v_ub[3]),
    'historyGone', (select count(*) from public.china_unit_state_history where unit_id = v_ub[3]),
    'transportGone', (select count(*) from public.china_unit_transport where unit_id = v_ub[3]),
    'audit', pg_temp.audit_n(v_mark, 'china_unit_deleted'),
    'auditName', (select old_data ->> 'name' from public.audit_logs where id > v_mark and action::text = 'china_unit_deleted')));
  -- Borrar devuelve su lugar a la venta.
  v_ids := pg_temp.create_as(v_owner, v_q_b, 1, null);
  v_ugone := (v_ids ->> 0)::uuid;
  v_f := v_f || jsonb_build_object('slotReturned', jsonb_build_object(
    'createdAgain', jsonb_array_length(v_ids),
    'unitsOfQuote', (select count(*) from public.china_units where quote_id = v_q_b)));
  -- Bajar N a lo creado, tras borrar una: ahora sí.
  perform pg_temp.must(v_owner, format('select public.delete_china_unit(%L::uuid)', v_ugone));
  v_c := pg_temp.rec(v_c, 'lowerToCreatedAfterDelete', pg_temp.set_case(v_owner, v_q_b, 2, true));
  v_c := pg_temp.rec(v_c, 'createAfterLowering', pg_temp.create_case(v_owner, v_q_b, 1, null));

  -- ═══════════════════════════════════════════════════════════════════════
  -- CAMBIAR DE FASE
  -- ═══════════════════════════════════════════════════════════════════════
  -- Dieciséis unidades de una venta con N = 16, cada una con una nota distinta (la usa el lote).
  perform pg_temp.must(v_owner, format('select public.set_china_quote_units(%L::uuid, 16)', v_q_f));
  v_ids := pg_temp.create_as(v_owner, v_q_f, 16, null);
  v_uf := array(select (jsonb_array_elements_text(v_ids))::uuid);
  for v_i in 1 .. 16 loop
    update public.china_units set notes = 'f' || v_i where id = v_uf[v_i];
  end loop;
  v_f := v_f || jsonb_build_object('fixtureF', coalesce(cardinality(v_uf), 0));

  -- ── La clave, el rol y la API ────────────────────────────────────────
  v_c := pg_temp.rec(v_c, 'moveNoKeyReadOnly', pg_temp.move_case(v_a1, v_uf[1], v_s_dest, null, null, false));
  v_c := pg_temp.rec(v_c, 'moveNoKeyWriteOnly', pg_temp.move_case(v_a2, v_uf[1], v_s_dest, null, null, false));
  v_c := pg_temp.rec(v_c, 'batchNoKeyWriteOnly', pg_temp.as_user(v_a2, format(
    'select * from public.change_china_units_state(array[%L::uuid], %L::uuid)', v_uf[1], v_s_dest), false));
  v_c := pg_temp.rec(v_c, 'moveAnon', pg_temp.as_role('anon', format(
    'select public.change_china_unit_state(%L::uuid, %L::uuid)', v_uf[1], v_s_dest), false));
  v_c := pg_temp.rec(v_c, 'directUpdateCurrentState', pg_temp.as_user(v_owner, format(
    'update public.china_units set current_state_id = %L::uuid where id = %L::uuid', v_s_dest, v_uf[1]), false));
  v_c := pg_temp.rec(v_c, 'directUpdateQuoteId', pg_temp.as_user(v_owner, format(
    'update public.china_units set quote_id = null where id = %L::uuid', v_uf[1]), false));
  v_c := pg_temp.rec(v_c, 'directUpdateCatalogVehicle', pg_temp.as_user(v_owner, format(
    'update public.china_units set catalog_vehicle_id = null where id = %L::uuid', v_uf[1]), false));
  v_c := pg_temp.rec(v_c, 'directUpdateModelLabel', pg_temp.as_user(v_owner, format(
    'update public.china_units set model_label = ''otro'' where id = %L::uuid', v_uf[1]), false));
  v_c := pg_temp.rec(v_c, 'directInsertHistory', pg_temp.as_user(v_owner, format(
    'insert into public.china_unit_state_history (unit_id, to_state_id) values (%L::uuid, %L::uuid)', v_uf[1], v_s_dest), false));
  v_c := pg_temp.rec(v_c, 'directInsertUnit', pg_temp.as_user(v_owner, format(
    'insert into public.china_units (model_label, client_name, current_state_id) values (''x'', ''y'', %L::uuid)', v_s_init), false));

  -- Quien mueve sin leer (a3: sólo china.unit.advance) mueve igual, y los efectos son los de la sección «efectos».
  v_mark := coalesce((select max(id) from public.audit_logs), 0);
  v_c := pg_temp.rec(v_c, 'moveAdvanceOnly', pg_temp.move_case(v_a3, v_uf[1], v_s_dest, 'mueve a3', null, true));
  v_f := v_f || jsonb_build_object('effects', jsonb_build_object(
    'stateAfter', pg_temp.state_of(v_uf[1]),
    'history', pg_temp.hist_of(v_uf[1]),
    'changedByActor', (select h.changed_by = v_a3 from public.china_unit_state_history h
                        where h.unit_id = v_uf[1] and h.from_state_id is not null),
    'audit', (select jsonb_build_array(action::text, target_table, old_data ->> 'state_name', new_data ->> 'state_name', new_data ->> 'note', actor_id = v_a3)
                from public.audit_logs where id > v_mark and action::text = 'china_unit_state_changed' and target_id = v_uf[1])));
  -- Una unidad que ya se movió no se borra: su historial es más que el de su alta.
  v_c := pg_temp.rec(v_c, 'deleteMovedOnce', pg_temp.as_user(v_owner, format('select public.delete_china_unit(%L::uuid)', v_uf[1]), false));
  -- Un movimiento que falla no deja ni historial ni auditoría ni cambio.
  v_mark := coalesce((select max(id) from public.audit_logs), 0);
  v_c := pg_temp.rec(v_c, 'moveNoTransition', pg_temp.move_case(v_owner, v_uf[2], v_s_free, null, null, true));
  v_f := v_f || jsonb_build_object('failureLeavesNothing', jsonb_build_object(
    'stateAfter', pg_temp.state_of(v_uf[2]),
    'historyRows', pg_temp.hist_n(v_uf[2]),
    'auditRows', pg_temp.audit_n(v_mark, 'china_unit_state_changed')));
  v_c := pg_temp.rec(v_c, 'moveDestinationMissing', pg_temp.move_case(v_owner, v_uf[2], v_nil::uuid, null, null, false));
  v_c := pg_temp.rec(v_c, 'moveDestinationInactive', pg_temp.move_case(v_owner, v_uf[2], v_s_off, null, null, false));
  v_c := pg_temp.rec(v_c, 'moveUnitMissing', pg_temp.move_case(v_owner, v_nil::uuid, v_s_dest, null, null, false));
  -- Una nota en blanco no se guarda como nota.
  perform pg_temp.must(v_owner, format('select public.change_china_unit_state(%L::uuid, %L::uuid, %L)', v_uf[3], v_s_dest, '   '));
  v_f := v_f || jsonb_build_object('blankNote', pg_temp.hist_of(v_uf[3]));

  -- ── Los roles de la fase: sin exención por dueño ni admin ────────────
  v_c := pg_temp.rec(v_c, 'restrictedOwner', pg_temp.move_case(v_owner, v_uf[4], v_s_enc, null, null, false));
  v_c := pg_temp.rec(v_c, 'restrictedAdmin', pg_temp.move_case(v_admin, v_uf[4], v_s_enc, null, null, false));
  v_c := pg_temp.rec(v_c, 'restrictedKeyWithoutRole', pg_temp.move_case(v_a3, v_uf[4], v_s_enc, null, null, false));
  v_c := pg_temp.rec(v_c, 'restrictedKeyWithRole', pg_temp.move_case(v_a4, v_uf[4], v_s_enc, null, null, false));
  v_c := pg_temp.rec(v_c, 'unrestrictedOwner', pg_temp.move_case(v_owner, v_uf[4], v_s_dest, null, null, false));
  v_c := pg_temp.rec(v_c, 'unrestrictedAdmin', pg_temp.move_case(v_admin, v_uf[4], v_s_dest, null, null, false));
  v_c := pg_temp.rec(v_c, 'unrestrictedKeyOnly', pg_temp.move_case(v_a3, v_uf[4], v_s_dest, null, null, false));
  -- El rol se mira ANTES que los requisitos (la fase restringida de más abajo pide un dato).
  insert into public.china_unit_state_requirements (state_id, kind, field_key, is_blocking, created_by)
  values (v_s_enc, 'field', 'unit.eta', true, v_owner);
  v_c := pg_temp.rec(v_c, 'roleBeforeRequirementsWithoutRole', pg_temp.move_case(v_a3, v_uf[4], v_s_enc, null, null, false));
  v_c := pg_temp.rec(v_c, 'roleBeforeRequirementsWithRole', pg_temp.move_case(v_a4, v_uf[4], v_s_enc, null, null, false));
  delete from public.china_unit_state_requirements where state_id = v_s_enc;

  -- ── El chequeo optimista: PT409 ──────────────────────────────────────
  v_mark := coalesce((select max(id) from public.audit_logs), 0);
  v_c := pg_temp.rec(v_c, 'optimisticStale', pg_temp.move_case(v_owner, v_uf[5], v_s_dest, null, v_s_dest, true));
  v_f := v_f || jsonb_build_object('staleLeavesNothing', jsonb_build_object(
    'stateAfter', pg_temp.state_of(v_uf[5]),
    'historyRows', pg_temp.hist_n(v_uf[5]),
    'auditRows', pg_temp.audit_n(v_mark, 'china_unit_state_changed')));
  v_c := pg_temp.rec(v_c, 'optimisticStaleBeforeDestination', pg_temp.move_case(v_owner, v_uf[5], v_nil::uuid, null, v_s_dest, false));
  v_c := pg_temp.rec(v_c, 'optimisticUnitMissing', pg_temp.move_case(v_owner, v_nil::uuid, v_s_dest, null, v_s_dest, false));
  v_c := pg_temp.rec(v_c, 'optimisticMatching', pg_temp.move_case(v_owner, v_uf[5], v_s_dest, null, v_s_init, true));
  -- El segundo movimiento con la MISMA fase esperada (la que el primero ya cambió) da PT409.
  v_c := pg_temp.rec(v_c, 'optimisticSecondWithSameExpected', pg_temp.move_case(v_admin, v_uf[5], v_s_next, null, v_s_init, true));
  v_f := v_f || jsonb_build_object('afterTwoMoves', jsonb_build_object(
    'stateAfter', pg_temp.state_of(v_uf[5]),
    'historyRows', pg_temp.hist_n(v_uf[5])));

  -- ── Los datos que pide la fase destino ───────────────────────────────
  v_c := pg_temp.rec(v_c, 'fieldMissing', pg_temp.move_case(v_owner, v_uf[6], v_s_reqf, null, null, false));
  v_c := pg_temp.rec(v_c, 'fieldSoftOnly', pg_temp.move_case(v_owner, v_uf[6], v_s_reqs, null, null, false));
  insert into public.china_unit_transport (unit_id, carrier_company_id) values (v_uf[7], v_co);
  v_c := pg_temp.rec(v_c, 'fieldSet', pg_temp.move_case(v_owner, v_uf[7], v_s_reqf, null, null, false));
  -- Un texto en blanco no cuenta como dato cargado.
  insert into public.china_unit_transport (unit_id, container_number) values (v_uf[8], '   ');
  v_c := pg_temp.rec(v_c, 'fieldBlankText', pg_temp.move_case(v_owner, v_uf[8], v_s_reqc, null, null, false));
  update public.china_unit_transport set container_number = 'SONDA-2' where unit_id = v_uf[8];
  v_c := pg_temp.rec(v_c, 'fieldBlankTextFilled', pg_temp.move_case(v_owner, v_uf[8], v_s_reqc, null, null, false));

  -- ── Una espera que NO aplica (hoy ninguna unidad tiene proyecto) se cumple sin mirar nada ──
  v_c := pg_temp.rec(v_c, 'waitDoesNotApplyToday', pg_temp.move_case(v_owner, v_uf[9], v_s_waitp, null, null, false));
  v_f := v_f || jsonb_build_object('waitsToday', jsonb_build_object(
    'rowsForOwner', pg_temp.n_as(v_owner, format('select count(*) from public.china_unit_waits(array[%L::uuid, %L::uuid])', v_uf[9], v_uf[10])),
    'factsToday', (select jsonb_build_array(applies, total, arrived, ended, pending)
                     from public._china_unit_parts_wait_facts(v_uf[9], v_ps_inst))));

  -- ═══════════════════════════════════════════════════════════════════════
  -- EL LOTE
  -- ═══════════════════════════════════════════════════════════════════════
  -- Dos se mueven (tienen la naviera), una falta un dato, una no tiene transición (ya está en
  -- «destino», que no sale a «pide naviera») y una no existe.
  insert into public.china_unit_transport (unit_id, carrier_company_id) values (v_uf[11], v_co), (v_uf[12], v_co);
  perform pg_temp.must(v_owner, format('select public.change_china_unit_state(%L::uuid, %L::uuid)', v_uf[14], v_s_dest));
  v_mark := coalesce((select max(id) from public.audit_logs), 0);
  v_b := jsonb_build_object('mixed', pg_temp.batch_json(v_owner,
      array[v_uf[11], v_uf[12], v_uf[13], v_uf[14], v_nil::uuid], v_s_reqf, 'lote', null));
  v_b := v_b || jsonb_build_object(
    'statesAfter', jsonb_build_object(
      'f11', pg_temp.state_of(v_uf[11]), 'f12', pg_temp.state_of(v_uf[12]),
      'f13', pg_temp.state_of(v_uf[13]), 'f14', pg_temp.state_of(v_uf[14])),
    'historyByUnit', jsonb_build_object(
      'f11', pg_temp.hist_n(v_uf[11]), 'f13', pg_temp.hist_n(v_uf[13])),
    'auditRows', pg_temp.audit_n(v_mark, 'china_unit_state_changed'));
  -- La fase esperada de cada unidad es PARALELA a la lista: una vieja da PT409 sólo en esa fila.
  v_b := v_b || jsonb_build_object('expectedPerUnit', pg_temp.batch_json(v_owner,
      array[v_uf[15], v_uf[16]], v_s_dest, 'esperadas', array[v_s_init, v_s_dest]));
  v_b := v_b || jsonb_build_object('expectedStatesAfter', jsonb_build_object(
      'f15', pg_temp.state_of(v_uf[15]), 'f16', pg_temp.state_of(v_uf[16])));
  v_b := v_b || jsonb_build_object('wrongExpectedLength', pg_temp.as_user(v_owner, format(
      'select * from public.change_china_units_state(array[%L::uuid, %L::uuid], %L::uuid, null, array[%L::uuid])',
      v_uf[15], v_uf[16], v_s_dest, v_s_init), false));
  v_b := v_b || jsonb_build_object('emptyList', pg_temp.n_as(v_owner,
      format('select count(*) from public.change_china_units_state(array[]::uuid[], %L::uuid)', v_s_dest)));
  v_b := v_b || jsonb_build_object('destinationMissing', pg_temp.batch_json(v_owner,
      array[v_uf[16]], v_nil::uuid, null, null));
  -- Un id repetido se evalúa dos veces, por separado: la segunda ve la fase nueva.
  v_b := v_b || jsonb_build_object('duplicateId', pg_temp.batch_json(v_owner,
      array[v_uf[16], v_uf[16]], v_s_dest, 'dos veces', null));
  v_b := v_b || jsonb_build_object('keyless', pg_temp.as_user(v_a1, format(
      'select * from public.change_china_units_state(array[%L::uuid], %L::uuid)', v_uf[10], v_s_dest), false));
  v_f := v_f || jsonb_build_object('batch', v_b);

  -- ═══════════════════════════════════════════════════════════════════════
  -- BORRAR UNA FASE: con unidades, con historial, sin nada
  -- ═══════════════════════════════════════════════════════════════════════
  v_c := pg_temp.rec(v_c, 'deleteStateWithUnits', pg_temp.as_user(v_owner, format('select public.delete_china_unit_state(%L::uuid)', v_s_dest), false));
  v_c := pg_temp.rec(v_c, 'deleteStateInitialWithUnits', pg_temp.as_user(v_owner, format('select public.delete_china_unit_state(%L::uuid)', v_s_init), false));
  -- Sólo con historial: una unidad pasó por «de paso» y ya está en otra fase.
  perform pg_temp.must(v_owner, format('select public.change_china_unit_state(%L::uuid, %L::uuid)', v_uf[10], v_s_pass));
  perform pg_temp.must(v_owner, format('select public.change_china_unit_state(%L::uuid, %L::uuid)', v_uf[10], v_s_next));
  v_c := pg_temp.rec(v_c, 'deleteStateWithHistoryOnly', pg_temp.as_user(v_owner, format('select public.delete_china_unit_state(%L::uuid)', v_s_pass), false));
  v_c := pg_temp.rec(v_c, 'deleteStateLoose', pg_temp.as_user(v_owner, format('select public.delete_china_unit_state(%L::uuid)', v_s_loose), false));

  -- ═══════════════════════════════════════════════════════════════════════
  -- LECTURA: sin china.unit.read no se lee ninguna fila
  -- ═══════════════════════════════════════════════════════════════════════
  v_f := v_f || jsonb_build_object('reads', (
    select jsonb_object_agg(a.who, jsonb_build_object(
      'units', pg_temp.n_as(a.uid, 'select count(*) from public.china_units where model_label like ''Sonda C2%'''),
      'transport', pg_temp.n_as(a.uid, 'select count(*) from public.china_unit_transport t join public.china_units u on u.id = t.unit_id'),
      'history', pg_temp.n_as(a.uid, 'select count(*) from public.china_unit_state_history'),
      'quoteUnits', pg_temp.n_as(a.uid, format('select count(*) from public.china_quote_units where quote_id in (%L::uuid, %L::uuid, %L::uuid)', v_q_a, v_q_b, v_q_d))))
    from (values ('owner', v_owner), ('admin', v_admin), ('readOnly', v_a1), ('writeOnly', v_a2), ('advanceOnly', v_a3)) as a(who, uid)));
  -- La cantidad de una venta la lee también quien lee la cotización (a2 la creó), pero NO las unidades.
  v_f := v_f || jsonb_build_object('quoteReaderSeesCountNotUnits', jsonb_build_object(
    'quoteUnitsRows', pg_temp.n_as(v_a2, format('select count(*) from public.china_quote_units where quote_id = %L::uuid', v_q_a)),
    'unitsRows', pg_temp.n_as(v_a2, 'select count(*) from public.china_units')));

  -- ── La escritura de los datos propios y del transporte ───────────────
  v_c := pg_temp.rec(v_c, 'ownerEditsOwnData', pg_temp.as_user(v_owner, format(
    'update public.china_units set vin = ''VIN-SONDA'', notes = ''nota'', client_phone = ''123'' where id = %L::uuid', v_uf[16]), true));
  v_f := v_f || jsonb_build_object('editRows', jsonb_build_object(
    'owner', (pg_temp.json_as(v_owner, format(
      'with u as (update public.china_units set notes = ''edita el dueño'' where id = %L::uuid returning 1) select jsonb_build_object(''n'', count(*)) from u', v_uf[15])) ->> 'n')::int,
    'readOnly', (pg_temp.json_as(v_a1, format(
      'with u as (update public.china_units set notes = ''no debería'' where id = %L::uuid returning 1) select jsonb_build_object(''n'', count(*)) from u', v_uf[15])) ->> 'n')::int,
    'writeOnlyCannotSeeIt', (pg_temp.json_as(v_a2, format(
      'with u as (update public.china_units set notes = ''lo ve a2 para escribir'' where id = %L::uuid returning 1) select jsonb_build_object(''n'', count(*)) from u', v_uf[15])) ->> 'n')::int));
  v_c := pg_temp.rec(v_c, 'transportInsertReadOnly', pg_temp.as_user(v_a1, format(
    'insert into public.china_unit_transport (unit_id, eta) values (%L::uuid, current_date)', v_uf[10]), false));
  v_c := pg_temp.rec(v_c, 'transportInsertWriter', pg_temp.as_user(v_a2, format(
    'insert into public.china_unit_transport (unit_id, eta) values (%L::uuid, current_date)', v_uf[10]), true));
  v_c := pg_temp.rec(v_c, 'transportDeleteOwner', pg_temp.as_user(v_owner, format(
    'delete from public.china_unit_transport where unit_id = %L::uuid', v_uf[10]), false));
  v_c := pg_temp.rec(v_c, 'transportMoveToOtherUnit', pg_temp.as_user(v_owner, format(
    'update public.china_unit_transport set unit_id = %L::uuid where unit_id = %L::uuid', v_uf[9], v_uf[10]), false));
  -- Un lead que quien escribe no ve (o que no existe: el mismo mensaje) no se vincula; quitarlo siempre se puede.
  v_c := pg_temp.rec(v_c, 'linkInvisibleLead', pg_temp.as_user(v_owner, format(
    'update public.china_units set lead_id = %L::uuid where id = %L::uuid', v_nil, v_uf[16]), false));
  v_c := pg_temp.rec(v_c, 'unlinkLead', pg_temp.as_user(v_owner, format(
    'update public.china_units set lead_id = null where id = %L::uuid', v_uf[16]), true));

  -- ═══════════════════════════════════════════════════════════════════════
  -- EL CATÁLOGO Y EL EVALUADOR
  -- ═══════════════════════════════════════════════════════════════════════
  -- Una unidad con TODO cargado y una pelada (qE: sin unidades todavía).
  perform pg_temp.must(v_owner, format('select public.set_china_quote_units(%L::uuid, 2)', v_q_e));
  v_ids := pg_temp.create_as(v_owner, v_q_e, 2, null);
  v_ufull := (v_ids ->> 0)::uuid;
  v_ubare := (v_ids ->> 1)::uuid;
  update public.china_units set vin = 'VIN-COMPLETA', notes = 'ufull' where id = v_ufull;
  update public.china_units set notes = 'ubare' where id = v_ubare;
  insert into public.china_unit_transport
    (unit_id, carrier_company_id, origin_port_id, destination_port_id, container_number, booking_reference, departed_at, eta)
  values (v_ufull, v_co, v_port_a, v_port_b, 'CONT-1', 'BL-1', current_date, current_date);
  v_f := v_f || jsonb_build_object(
    'catalog', (select coalesce(jsonb_agg(jsonb_build_array(f.field_key, f.label)), '[]'::jsonb)
                  from public._china_unit_state_requirement_fields() f),
    'fieldBranches', (select coalesce(jsonb_agg(jsonb_build_object(
                        'key', f.field_key,
                        'setOnFull', public._china_unit_field_is_set(v_ufull, f.field_key),
                        'setOnBare', public._china_unit_field_is_set(v_ubare, f.field_key))), '[]'::jsonb)
                        from public._china_unit_state_requirement_fields() f),
    'fieldEdge', jsonb_build_object(
      'unknownKey', public._china_unit_field_is_set(v_ufull, 'unit.no_existe'),
      'foreignPrefix', public._china_unit_field_is_set(v_ufull, 'item.carrier'),
      'missingUnit', public._china_unit_field_is_set(v_nil::uuid, 'unit.vin')));
  -- Una unidad con una empresa que se borra (ON DELETE SET NULL) deja el dato sin cargar.
  insert into public.china_unit_transport (unit_id, carrier_company_id) values (v_uf[14], v_co_gone);
  v_f := jsonb_set(v_f, '{fieldEdge,beforeCompanyDeleted}', to_jsonb(public._china_unit_field_is_set(v_uf[14], 'unit.carrier')));
  delete from public.contact_companies where id = v_co_gone;
  v_f := jsonb_set(v_f, '{fieldEdge,afterCompanyDeleted}', to_jsonb(public._china_unit_field_is_set(v_uf[14], 'unit.carrier')));
  -- El trigger de forma acepta las claves del catálogo y rechaza las de otros flujos.
  v_c := pg_temp.rec(v_c, 'shapeAcceptsUnitKey', pg_temp.as_user(v_owner, format(
    'insert into public.china_unit_state_requirements (state_id, kind, field_key) values (%L::uuid, ''field'', ''unit.eta'')', v_s_loose), false));
  v_c := pg_temp.rec(v_c, 'shapeRejectsItemKey', pg_temp.as_user(v_owner, format(
    'insert into public.china_unit_state_requirements (state_id, kind, field_key) values (%L::uuid, ''field'', ''item.carrier'')', v_s_loose), false));
  v_c := pg_temp.rec(v_c, 'shapeRejectsTransportKey', pg_temp.as_user(v_owner, format(
    'insert into public.china_unit_state_requirements (state_id, kind, field_key) values (%L::uuid, ''field'', ''transport.carrier'')', v_s_loose), false));
  -- Lo que authenticated NO ejecuta: los auxiliares y los triggers.
  v_f := v_f || jsonb_build_object('helperExecute', jsonb_build_object(
    'evaluator', pg_temp.as_user(v_a1, format('select public._china_unit_field_is_set(%L::uuid, ''unit.vin'')', v_ufull), false),
    'catalog', pg_temp.as_user(v_a1, 'select count(*) from public._china_unit_state_requirement_fields()', false),
    'facts', pg_temp.as_user(v_a1, format('select * from public._china_unit_parts_wait_facts(%L::uuid, %L::uuid)', v_ufull, v_ps_inst), false),
    'blocker', pg_temp.as_user(v_a1, 'select public._china_quote_units_blocker(''china'', ''final'', ''active'', null)', false),
    'wait', pg_temp.as_role('anon', format('select * from public.china_unit_waits(array[%L::uuid])', v_ufull), false)));

  -- ═══════════════════════════════════════════════════════════════════════
  -- LA PAPELERA: ni el modelo ni la cotización esconden las unidades; purgar la cotización
  -- se lleva su fila de china_quote_units y deja las unidades con su foto
  -- ═══════════════════════════════════════════════════════════════════════
  -- La cotización de la purga: N = 2 con dos unidades.
  perform pg_temp.must(v_owner, format('select public.set_china_quote_units(%L::uuid, 2)', v_q_p));
  v_ids := pg_temp.create_as(v_owner, v_q_p, 2, null);
  v_up := array(select (jsonb_array_elements_text(v_ids))::uuid);
  perform pg_temp.must(v_owner, format('select public.set_china_quote_units(%L::uuid, 2)', v_q_m));
  v_ids := pg_temp.create_as(v_owner, v_q_m, 2, null);
  v_um := array(select (jsonb_array_elements_text(v_ids))::uuid);

  -- El MODELO a la papelera (con su cotización): las unidades de su venta siguen a la vista.
  perform pg_temp.trash(v_admin, 'china', v_cv_m);
  v_f := v_f || jsonb_build_object('trashModel', jsonb_build_object(
    'modelTrashed', (select deleted_at is not null from public.catalog_vehicles where id = v_cv_m),
    'quoteTrashedWithIt', (select deleted_at is not null from public.quotes where id = v_q_m),
    'unitsVisibleToOwner', pg_temp.n_as(v_owner, format('select count(*) from public.china_units where id = any(%L::uuid[])', v_um)),
    'quoteUnitsRowVisibleToOwner', pg_temp.n_as(v_owner, format('select count(*) from public.china_quote_units where quote_id = %L::uuid', v_q_m)),
    'unitsKeepQuote', (select count(*) from public.china_units where id = any(v_um) and quote_id = v_q_m)));

  -- La COTIZACIÓN a la papelera (viaja con su modelo) y su purga real.
  v_batch := pg_temp.trash(v_admin, 'china', v_cv_p);
  v_f := v_f || jsonb_build_object('trashQuote', jsonb_build_object(
    'quoteTrashed', (select deleted_at is not null from public.quotes where id = v_q_p),
    'unitsVisibleToOwner', pg_temp.n_as(v_owner, format('select count(*) from public.china_units where id = any(%L::uuid[])', v_up)),
    'quoteUnitsRowBeforePurge', (select count(*) from public.china_quote_units where quote_id = v_q_p)));
  update public.trash_batches set purge_after = now() - interval '1 day' where id = v_batch;
  perform public._trash_purge_one(v_batch, v_owner);
  v_f := v_f || jsonb_build_object('purgeQuote', jsonb_build_object(
    'quoteGone', not exists (select 1 from public.quotes where id = v_q_p),
    'modelGone', not exists (select 1 from public.catalog_vehicles where id = v_cv_p),
    'quoteUnitsRowAfterPurge', (select count(*) from public.china_quote_units where quote_id = v_q_p),
    'unitsLeft', (select count(*) from public.china_units where id = any(v_up)),
    'unitsWithoutQuote', (select count(*) from public.china_units where id = any(v_up) and quote_id is null),
    'unitsWithoutModel', (select count(*) from public.china_units where id = any(v_up) and catalog_vehicle_id is null),
    'unitsKeepPhoto', (select count(*) from public.china_units where id = any(v_up) and model_label = 'Sonda C2 Purgado 2025' and client_name = 'Sonda C2 Cliente'),
    'unitsVisibleToOwner', pg_temp.n_as(v_owner, format('select count(*) from public.china_units where id = any(%L::uuid[])', v_up))));

  -- ═══════════════════════════════════════════════════════════════════════
  -- LAS ESPERAS CON NÚMEROS (la cuenta de C6, reemplazada dentro de la transacción)
  -- ═══════════════════════════════════════════════════════════════════════
  -- Una unidad fresca (qF ya está completa: se usa una de las de qE: v_ubare).
  perform pg_temp.override_facts(true, 3, 1, 1, 1);
  v_c := pg_temp.rec(v_c, 'waitBlocks', pg_temp.move_case(v_owner, v_ubare, v_s_waitp, null, null, false));
  v_c := pg_temp.rec(v_c, 'waitAndFieldBlock', pg_temp.move_case(v_owner, v_ubare, v_s_waitb, null, null, false));
  v_c := pg_temp.rec(v_c, 'waitOnlyWarns', pg_temp.move_case(v_owner, v_ubare, v_s_waits, null, null, false));
  -- La unidad completa tiene la naviera: sólo la espera frena.
  v_c := pg_temp.rec(v_c, 'waitBlocksWithFieldSet', pg_temp.move_case(v_owner, v_ufull, v_s_waitb, null, null, false));
  v_f := v_f || jsonb_build_object('waitReaders', jsonb_build_object(
    'owner', pg_temp.json_as(v_owner, format(
      'select coalesce(jsonb_agg(jsonb_build_array(w.wait_state_name, w.is_blocking, w.total, w.arrived, w.ended, w.pending, w.label) order by w.is_blocking desc, w.wait_state_name, w.label), ''[]''::jsonb) from public.china_unit_waits(array[%L::uuid]) w', v_ubare)),
    'ownerRows', pg_temp.n_as(v_owner, format('select count(*) from public.china_unit_waits(array[%L::uuid])', v_ubare)),
    'withoutKeyRows', pg_temp.n_as(v_a3, format('select count(*) from public.china_unit_waits(array[%L::uuid])', v_ubare)),
    'twoUnitsRows', pg_temp.n_as(v_owner, format('select count(*) from public.china_unit_waits(array[%L::uuid, %L::uuid])', v_ubare, v_ufull)),
    'nullListRows', pg_temp.n_as(v_owner, 'select count(*) from public.china_unit_waits(null)')));
  -- El «PERDIDO» no frena: ninguno pendiente.
  perform pg_temp.override_facts(true, 3, 2, 1, 0);
  v_c := pg_temp.rec(v_c, 'waitMetWithEnded', pg_temp.move_case(v_owner, v_ubare, v_s_waitp, null, null, false));
  perform pg_temp.override_facts(true, 3, 3, 0, 0);
  v_c := pg_temp.rec(v_c, 'waitMetAllArrived', pg_temp.move_case(v_owner, v_ubare, v_s_waitp, null, null, false));
  -- applies = false: la espera se cumple sin mirar nada, aunque haya pendientes en la cuenta.
  perform pg_temp.override_facts(false, 3, 0, 0, 3);
  v_c := pg_temp.rec(v_c, 'waitNotApplicable', pg_temp.move_case(v_owner, v_ubare, v_s_waitp, null, null, false));
  perform pg_temp.override_facts(true, 1, 0, 0, 1);
  v_c := pg_temp.rec(v_c, 'waitOneOfOneSingular', pg_temp.move_case(v_owner, v_ubare, v_s_waitp, null, null, false));
  -- Con el lote: la misma espera frena a una y deja pasar a la que no la tiene.
  v_f := v_f || jsonb_build_object('waitBatch', pg_temp.batch_json(v_owner,
    array[v_ubare], v_s_waitp, null, null));

  -- ═══════════════════════════════════════════════════════════════════════
  -- LAS CLAVES
  -- ═══════════════════════════════════════════════════════════════════════
  v_f := v_f || jsonb_build_object(
    'keys', (select coalesce(jsonb_agg(jsonb_build_object('key', p.key, 'module', p.module, 'enforcedAt', p.enforced_at) order by p.key), '[]'::jsonb)
               from public.permissions p where p.key like 'china.unit.%'),
    'holders', (select coalesce(jsonb_object_agg(k.key, k.holders), '{}'::jsonb) from (
                  select rp.permission_key as key, jsonb_agg(r.key order by r.key) as holders
                    from public.role_permissions rp join public.roles r on r.id = rp.role_id
                   where rp.permission_key like 'china.unit.%' and r.is_system
                   group by rp.permission_key) k),
    'transportOptions', jsonb_build_object(
      'owner', (select jsonb_build_object('keys', (select jsonb_agg(k order by k) from jsonb_object_keys(o) k))
                  from (select (pg_temp.json_as(v_owner, 'select public.flow_transport_options(''china'')')) as o) x),
      'readOnly', pg_temp.as_user(v_a1, 'select public.flow_transport_options(''china'')', false),
      'writeOnly', pg_temp.as_user(v_a2, 'select public.flow_transport_options(''china'')', false)));

  insert into _sonda_c2 (payload) values (jsonb_build_object('cases', v_c, 'facts', v_f));
end
$sonda$;

select payload::text from _sonda_c2;

rollback;
`
}

export function parseChinaUnitsProbe(raw: string): ChinaUnitsProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de las unidades China (C2) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as ChinaUnitsProbeSnapshot
}
