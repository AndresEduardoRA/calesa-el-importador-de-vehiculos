/**
 * Sonda de COMPORTAMIENTO de la demora en China (D1 de `docs/DECISIONES.md` › «Flujos por origen», migración
 * 20261004160000): `china_unit_states.stale_after_days`, `update_china_unit_state` con la clave
 * nueva, `_flow_supports('china', 'stale_alert')`, `flow_stale_threshold('china', …)` y el cron
 * `notify_stalled_china_units`. Hermana de `flow-rules-probe.ts` (F1, la de USA, que NO cambia):
 * corre dentro de un `BEGIN … ROLLBACK` desde `pnpm gen:sql-snapshot`, y al snapshot llegan
 * SQLSTATE, mensajes y rótulos de los actores (nunca uuids ni marcas de tiempo).
 *
 * QUÉ FIJA
 *
 *   · EL UMBRAL EFECTIVO DE CHINA sobre la misma tabla de casos que la de USA (regla encendida o
 *     apagada × valor por defecto × umbral propio nulo, 0 y 7): `effectiveStaleThreshold` de
 *     TypeScript tiene que dar lo mismo.
 *   · A QUIÉN AVISA EL CRON. Doce unidades en doce fases distintas, cada una con su topología de
 *     salidas y su lista de roles, y siete actores reales. Se mide, por unidad, el conjunto de
 *     destinatarios: «puede mover la unidad desde su fase actual» es china.unit.advance Y al menos
 *     una transición saliente hacia una fase ACTIVA con la lista vacía o con uno de sus roles
 *     (como acepta change_china_unit_state, SIN exención por dueño ni admin). Una cuenta sin la
 *     clave, bloqueada o inactiva no recibe nada; una fase sin salida, o que sólo sale a una fase
 *     jubilada, no avisa a nadie.
 *   · LO QUE EL CRON NO TOMA. Con la regla apagada (como nace) ninguna unidad, aunque haya
 *     candidatas de sobra; una fase final o inactiva; el opt-out (0); el umbral propio alto; los
 *     días justos (15 de 15 no; 16 de 15 sí); una unidad sin historial cuenta desde que nació.
 *   · LA VENTANA DE 72 H. Correrlo de nuevo no avisa otra vez; con el aviso de hace 71 h tampoco; con
 *     el de hace 73 h, sí. El valor por defecto de app_settings se hereda (no se copia).
 *   · EL TEXTO y el destino del aviso (ref_table china_units, la unidad); que el cron de China no
 *     crea avisos de USA.
 *   · `update_china_unit_state` con `stale_after_days`: se escribe, se limpia con null, se audita,
 *     −1 da 23514, sin flows.china.write 42501, y una clave de vehículos sigue dando 22023.
 *   · `set_flow_rule('china', 'stale_alert', …)`: el dueño y el admin la encienden y apagan, un
 *     asesor 42501, y las otras tres reglas siguen no soportadas (22023).
 *   · El job de pg_cron y la ACL: ni anon ni authenticated ejecutan el cron.
 */

export interface ChinaStaleOutcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
  /** Lo que se leyó de vuelta, como postgres, antes de deshacer. */
  read: Record<string, unknown> | null
}

export interface ChinaStaleThresholdCase {
  /** `stale_alert` del flujo China: encendida o apagada. */
  enabled: boolean
  /** `app_settings.logistics_stale_days_default`. */
  appDefault: number
  /** `china_unit_states.stale_after_days` de la fase. */
  own: number | null
  threshold: number
}

export interface ChinaStaleProbeSnapshot {
  thresholds: ChinaStaleThresholdCase[]
  /** Con la regla apagada: candidatas que sí lo serían con la regla encendida, y cuántas avisó el cron. */
  ruleOff: { candidatesIfOn: number; notified: number }
  /** Rótulo de unidad → rótulos de los actores que recibieron el aviso (ordenados). */
  recipients: Record<string, string[]>
  /** Rótulo de cada actor → qué es (para leer el resultado sin los uuid). */
  actors: Record<string, string>
  window: {
    /** Avisos al correr el cron por primera vez con la regla encendida. */
    first: number
    /** Avisos nuevos al volver a correrlo enseguida. */
    rerun: number
    /** Avisos nuevos con los anteriores de hace 71 h. */
    after71h: number
    /** Avisos nuevos con los anteriores de hace 73 h (igual a `first`). */
    after73h: number
  }
  /** Con el valor por defecto de app_settings en 30: sólo la fase de umbral propio 3 sigue avisando. */
  appDefault30: Record<string, string[]>
  /** Con la regla apagada de nuevo después de haber estado encendida. */
  ruleOffAgain: number
  sample: {
    type: string
    title: string
    body: string
    refTable: string
    refIsTheUnit: boolean
  } | null
  /** Avisos de USA (`vehicle_stalled`) que creó el cron de China. */
  usaTouched: number
  patch: Record<string, ChinaStaleOutcome>
  setRule: Record<string, ChinaStaleOutcome>
  cronJob: { jobname: string; schedule: string; active: boolean } | null
  acl: {
    anonExecute: string[]
    authenticatedExecute: string[]
  }
}

export function chinaStaleProbeSql(): string {
  return `
begin;

create temp table _sonda_d1 (payload jsonb) on commit drop;
create temp table _d1_labels (id uuid primary key, label text not null) on commit drop;
create temp table _d1_units (id uuid primary key, label text not null) on commit drop;
create temp table _d1_spec (label text, state_id uuid, days int, with_history boolean) on commit drop;

-- Corre p_sql como p_uid (authenticated); después, como postgres, evalúa p_read (un select que
-- devuelve UN jsonb) y deshace todo. Devuelve {sqlstate, message, read}.
create function pg_temp.run_as(p_uid uuid, p_sql text, p_read text default null) returns jsonb
language plpgsql as $f$
declare
  v_state text;
  v_msg   text;
  v_read  jsonb;
begin
  begin
    perform set_config('request.jwt.claims',
      jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    execute p_sql;
    execute 'reset role';
    if p_read is not null then
      execute p_read into v_read;
    end if;
    raise exception 'sonda rollback' using errcode = 'RB000';
  exception
    when sqlstate 'RB000' then null;
    when others then
      v_state := sqlstate;
      v_msg   := sqlerrm;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return jsonb_build_object('sqlstate', v_state, 'message', v_msg, 'read', v_read);
end
$f$;

-- Lo mismo, pero SIN deshacer lo que escribe p_sql: para encadenar pasos.
create function pg_temp.keep_as(p_uid uuid, p_sql text, p_read text default null) returns jsonb
language plpgsql as $f$
declare
  v_state text;
  v_msg   text;
  v_read  jsonb;
begin
  begin
    perform set_config('request.jwt.claims',
      jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    execute p_sql;
    execute 'reset role';
    if p_read is not null then
      execute p_read into v_read;
    end if;
  exception
    when others then
      v_state := sqlstate;
      v_msg   := sqlerrm;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return jsonb_build_object('sqlstate', v_state, 'message', v_msg, 'read', v_read);
end
$f$;

-- Quién recibió el aviso de cada unidad de la sonda: { rótulo de unidad: [rótulos de actor, ordenados] }.
create function pg_temp.recipients() returns jsonb
language sql as $f$
  select coalesce(jsonb_object_agg(x.unit, x.who), '{}'::jsonb)
    from (
      select u.label as unit, jsonb_agg(l.label order by l.label) as who
        from public.notifications n
        join _d1_units u on u.id = n.ref_id
        join _d1_labels l on l.id = n.recipient_id
       where n.type = 'china_unit_stalled'
       group by u.label
    ) x
$f$;

create function pg_temp.notified() returns integer
language sql as $f$
  select count(*)::int from public.notifications n
   where n.type = 'china_unit_stalled' and n.ref_id in (select id from _d1_units)
$f$;

do $sonda$
declare
  v_owner     uuid;
  v_admin     uuid;
  v_advisors  uuid[];
  v_a_read    uuid;
  v_a_adv     uuid;
  v_a_x       uuid;
  v_a_list    uuid;
  v_blocked   uuid;
  v_inactive  uuid;
  v_r_read    uuid;
  v_r_adv     uuid;
  v_r_x       uuid;
  v_r_list    uuid;
  v_default   int;
  v_en        boolean;
  v_app       int;
  v_own       int;
  v_thr       jsonb := '[]'::jsonb;
  v_out       jsonb := '{}'::jsonb;
  v_patch     jsonb := '{}'::jsonb;
  v_set       jsonb := '{}'::jsonb;
  v_first     int;
  v_n         int;
  v_usa_before bigint;
  v_candidates int;
  s_open      uuid; s_dest uuid; s_res uuid; s_dest_res uuid; s_two uuid; s_ret uuid; s_gone uuid;
  s_dead      uuid; s_final uuid; s_off uuid; s_own uuid; s_big uuid; s_inact uuid;
  v_u         uuid;
  r           record;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by email limit 1;
  select id into v_admin from public.profiles
   where role = 'admin' and is_active and not is_blocked order by email limit 1;
  select array_agg(id order by email) into v_advisors from (
    select id, email from public.profiles
     where role = 'advisor' and is_active and not is_blocked order by email limit 4) a;
  select id into v_blocked from public.profiles
   where role = 'advisor' and is_blocked order by email limit 1;
  select id into v_inactive from public.profiles
   where role = 'advisor' and not is_active and not is_blocked order by email limit 1;
  if v_owner is null or v_admin is null or coalesce(cardinality(v_advisors), 0) < 4
     or v_blocked is null or v_inactive is null then
    raise exception 'La sonda D1 necesita un owner, un admin, cuatro asesores activos, uno bloqueado y uno inactivo en el seed.';
  end if;
  v_a_read := v_advisors[1];
  v_a_adv  := v_advisors[2];
  v_a_x    := v_advisors[3];
  v_a_list := v_advisors[4];
  select logistics_stale_days_default into v_default from public.app_settings where id = 1;
  select count(*) into v_usa_before from public.notifications where type = 'vehicle_stalled';
  -- La sonda parte de «China sin regla guardada»: lo que hubiera de una base con historia no cuenta.
  delete from public.flow_settings where flow_key = 'china';
  delete from public.notifications where type = 'china_unit_stalled';

  -- ── Los actores: roles ADITIVOS temporales con exactamente las claves del caso ─────────────────
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_d1_read', 'Sonda D1 sólo leer', false, 900) returning id into v_r_read;
  insert into public.role_permissions (role_id, permission_key) values (v_r_read, 'china.unit.read');
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_d1_adv', 'Sonda D1 mover', false, 901) returning id into v_r_adv;
  insert into public.role_permissions (role_id, permission_key) values (v_r_adv, 'china.unit.advance');
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_d1_x', 'Sonda D1 mover y en la lista', false, 902) returning id into v_r_x;
  insert into public.role_permissions (role_id, permission_key) values (v_r_x, 'china.unit.advance');
  -- En la lista de la fase restringida pero SIN la clave de mover.
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_d1_list', 'Sonda D1 sólo en la lista', false, 903) returning id into v_r_list;
  insert into public.role_permissions (role_id, permission_key) values (v_r_list, 'china.unit.read');
  insert into public.user_roles (user_id, role_id, is_primary) values
    (v_a_read, v_r_read, false), (v_a_adv, v_r_adv, false), (v_a_x, v_r_x, false),
    (v_a_list, v_r_list, false), (v_blocked, v_r_adv, false), (v_inactive, v_r_adv, false);
  insert into _d1_labels (id, label) values
    (v_owner, 'owner'), (v_admin, 'admin'), (v_a_read, 'a_read'), (v_a_adv, 'a_adv'),
    (v_a_x, 'a_x'), (v_a_list, 'a_list'), (v_blocked, 'a_blocked'), (v_inactive, 'a_inactive');
  -- Cualquier otra cuenta del seed (el segundo admin) se rotula por su rol: si recibiera un aviso, tiene
  -- que verse en el resultado y no quedar fuera por falta de rótulo.
  insert into _d1_labels (id, label)
  select p.id, 'otro_' || p.role::text from public.profiles p where p.id not in (select id from _d1_labels);
  v_out := v_out || jsonb_build_object('actors', jsonb_build_object(
    'owner', 'dueño (por rol de sistema: tiene la clave, pero no el rol de la lista)',
    'admin', 'admin (ídem)',
    'a_read', 'asesor con sólo china.unit.read',
    'a_adv', 'asesor con china.unit.advance',
    'a_x', 'asesor con china.unit.advance y el rol de la lista',
    'a_list', 'asesor con el rol de la lista pero sin china.unit.advance',
    'a_blocked', 'asesor bloqueado con china.unit.advance',
    'a_inactive', 'asesor inactivo con china.unit.advance'));

  -- ── Las fases: una por topología ───────────────────────────────────────────────────────────────
  insert into public.china_unit_states (name, sort_order, is_initial) values ('Sonda D1 abierta', 8001, true) returning id into s_open;
  insert into public.china_unit_states (name, sort_order) values ('Sonda D1 destino libre', 8002) returning id into s_dest;
  insert into public.china_unit_states (name, sort_order) values ('Sonda D1 restringida', 8003) returning id into s_res;
  insert into public.china_unit_states (name, sort_order) values ('Sonda D1 destino restringido', 8004) returning id into s_dest_res;
  insert into public.china_unit_states (name, sort_order) values ('Sonda D1 dos salidas', 8005) returning id into s_two;
  insert into public.china_unit_states (name, sort_order) values ('Sonda D1 sale a una jubilada', 8006) returning id into s_ret;
  insert into public.china_unit_states (name, sort_order, is_active) values ('Sonda D1 jubilada', 8007, false) returning id into s_gone;
  insert into public.china_unit_states (name, sort_order) values ('Sonda D1 sin salida', 8008) returning id into s_dead;
  insert into public.china_unit_states (name, sort_order, is_final) values ('Sonda D1 final', 8009, true) returning id into s_final;
  insert into public.china_unit_states (name, sort_order, stale_after_days) values ('Sonda D1 sin alerta', 8010, 0) returning id into s_off;
  insert into public.china_unit_states (name, sort_order, stale_after_days) values ('Sonda D1 umbral propio', 8011, 3) returning id into s_own;
  insert into public.china_unit_states (name, sort_order, stale_after_days) values ('Sonda D1 umbral alto', 8012, 1000) returning id into s_big;
  insert into public.china_unit_states (name, sort_order, is_active) values ('Sonda D1 inactiva con unidad', 8013, false) returning id into s_inact;

  -- Las transiciones. Todas las fases con salida pasan a «destino libre» (lista vacía), salvo las que
  -- se miden con otra: «restringida» sólo a «destino restringido» (lista: a_x y a_list), «dos
  -- salidas» a las dos, y «sale a una jubilada» sólo a la jubilada.
  insert into public.china_unit_state_transitions (from_state_id, to_state_id) values
    (s_open, s_dest), (s_res, s_dest_res), (s_two, s_dest_res), (s_two, s_dest), (s_ret, s_gone),
    (s_off, s_dest), (s_own, s_dest), (s_big, s_dest), (s_inact, s_dest);
  insert into public.china_unit_state_allowed_roles (state_id, role_id) values
    (s_dest_res, v_r_x), (s_dest_res, v_r_list);

  -- Las unidades: cada una en su fase y con los días de la que se mide. now() es el de la transacción,
  -- el mismo que ve el cron: los días son exactos.
  insert into _d1_spec values
    ('abierta 20 días', s_open, 20, true),
    ('abierta 16 días', s_open, 16, true),
    ('abierta 15 días', s_open, 15, true),
    ('abierta 2 días', s_open, 2, true),
    ('abierta sin historial 20 días', s_open, 20, false),
    ('restringida 20 días', s_res, 20, true),
    ('dos salidas 20 días', s_two, 20, true),
    ('sale a una jubilada 20 días', s_ret, 20, true),
    ('sin salida 20 días', s_dead, 20, true),
    ('final 20 días', s_final, 20, true),
    ('sin alerta 20 días', s_off, 20, true),
    ('umbral propio 5 días', s_own, 5, true),
    ('umbral alto 20 días', s_big, 20, true),
    ('fase inactiva 20 días', s_inact, 20, true);
  for r in select * from _d1_spec loop
    insert into public.china_units (model_label, client_name, current_state_id, created_at)
    values ('Sonda D1 ' || r.label, 'Sonda D1 cliente', r.state_id, now() - make_interval(days => r.days))
    returning id into v_u;
    insert into _d1_units (id, label) values (v_u, r.label);
    if r.with_history then
      insert into public.china_unit_state_history (unit_id, from_state_id, to_state_id, changed_at)
      values (v_u, null, r.state_id, now() - make_interval(days => r.days));
    end if;
  end loop;

  -- ── El umbral efectivo de China, sobre la tabla de casos ──────────────────────────────────────
  foreach v_en in array array[true, false] loop
    if v_en then
      delete from public.flow_settings where flow_key = 'china';
      insert into public.flow_settings (flow_key, logistics, stale_alert, public_showcase, client_portal)
      values ('china', false, true, false, false);
    else
      delete from public.flow_settings where flow_key = 'china';
    end if;
    foreach v_app in array array[15, 30] loop
      update public.app_settings set logistics_stale_days_default = v_app where id = 1;
      foreach v_own in array array[null, 0, 7] loop
        v_thr := v_thr || jsonb_build_array(jsonb_build_object(
          'enabled', v_en, 'appDefault', v_app, 'own', v_own,
          'threshold', public.flow_stale_threshold('china', v_own)));
      end loop;
    end loop;
  end loop;
  delete from public.flow_settings where flow_key = 'china';
  update public.app_settings set logistics_stale_days_default = v_default where id = 1;
  v_out := v_out || jsonb_build_object('thresholds', v_thr);

  -- ── Con la regla apagada (como nace) el cron no avisa a nadie ─────────────────────────────────
  update public.app_settings set logistics_stale_days_default = 15 where id = 1;
  select count(*)::int into v_candidates
    from public.china_units u
    join public.china_unit_states cs on cs.id = u.current_state_id
    join _d1_units du on du.id = u.id
   where cs.is_active and not cs.is_final
     and coalesce(cs.stale_after_days, 15) > 0
     and extract(day from now() - coalesce(
           (select max(h.changed_at) from public.china_unit_state_history h
             where h.unit_id = u.id and h.to_state_id = u.current_state_id), u.created_at))::int
         > coalesce(cs.stale_after_days, 15);
  perform public.notify_stalled_china_units();
  v_out := v_out || jsonb_build_object('ruleOff', jsonb_build_object(
    'candidatesIfOn', v_candidates, 'notified', pg_temp.notified()));

  -- ── Encendida: a quién avisa, por unidad ──────────────────────────────────────────────────────
  perform pg_temp.keep_as(v_owner, $q$select public.set_flow_rule('china', 'stale_alert', true)$q$);
  perform public.notify_stalled_china_units();
  v_out := v_out || jsonb_build_object('recipients', pg_temp.recipients());
  v_first := pg_temp.notified();

  -- ── La ventana de 72 h ────────────────────────────────────────────────────────────────────────
  perform public.notify_stalled_china_units();
  v_n := pg_temp.notified();
  v_out := v_out || jsonb_build_object('window', jsonb_build_object('first', v_first, 'rerun', v_n - v_first));
  update public.notifications set created_at = now() - interval '71 hours'
   where type = 'china_unit_stalled' and ref_id in (select id from _d1_units);
  perform public.notify_stalled_china_units();
  v_out := jsonb_set(v_out, '{window,after71h}', to_jsonb(pg_temp.notified() - v_first));
  update public.notifications set created_at = now() - interval '73 hours'
   where type = 'china_unit_stalled' and ref_id in (select id from _d1_units);
  perform public.notify_stalled_china_units();
  v_out := jsonb_set(v_out, '{window,after73h}', to_jsonb(pg_temp.notified() - v_first));

  -- ── El texto y el destino del aviso ───────────────────────────────────────────────────────────
  v_out := v_out || jsonb_build_object('sample', (
    select jsonb_build_object('type', n.type::text, 'title', n.title, 'body', n.body,
                              'refTable', n.ref_table, 'refIsTheUnit', n.ref_id = u.id)
      from public.notifications n
      join _d1_units u on u.id = n.ref_id
     where n.type = 'china_unit_stalled' and u.label = 'abierta 20 días'
     order by n.recipient_id limit 1));

  -- ── El valor por defecto de app_settings se hereda: con 30 sólo avisa la de umbral propio 3 ──
  delete from public.notifications where type = 'china_unit_stalled';
  update public.app_settings set logistics_stale_days_default = 30 where id = 1;
  perform public.notify_stalled_china_units();
  v_out := v_out || jsonb_build_object('appDefault30', pg_temp.recipients());
  update public.app_settings set logistics_stale_days_default = v_default where id = 1;

  -- ── Apagada de nuevo: calla ───────────────────────────────────────────────────────────────────
  delete from public.notifications where type = 'china_unit_stalled';
  perform pg_temp.keep_as(v_admin, $q$select public.set_flow_rule('china', 'stale_alert', false)$q$);
  perform public.notify_stalled_china_units();
  v_out := v_out || jsonb_build_object('ruleOffAgain', pg_temp.notified());
  v_out := v_out || jsonb_build_object('usaTouched',
    (select count(*) from public.notifications where type = 'vehicle_stalled') - v_usa_before);

  -- ── update_china_unit_state con stale_after_days ──────────────────────────────────────────────
  v_patch := jsonb_build_object(
    'set', pg_temp.run_as(v_owner,
      format($q$select public.update_china_unit_state(%L::uuid, '{"stale_after_days": 7}'::jsonb)$q$, s_open),
      format($q$select jsonb_build_object(
          'stale', (select stale_after_days from public.china_unit_states where id = %L),
          'audit', (select jsonb_build_object('old', old_data -> 'stale_after_days', 'new', new_data -> 'stale_after_days')
                      from public.audit_logs where action = 'state_updated' and target_table = 'china_unit_states'
                       and target_id = %L order by id desc limit 1))$q$, s_open, s_open)),
    'zero', pg_temp.run_as(v_owner,
      format($q$select public.update_china_unit_state(%L::uuid, '{"stale_after_days": 0}'::jsonb)$q$, s_open),
      format($q$select jsonb_build_object('stale', (select stale_after_days from public.china_unit_states where id = %L))$q$, s_open)),
    'clear', pg_temp.run_as(v_owner,
      format($q$select public.update_china_unit_state(%L::uuid, '{"stale_after_days": null}'::jsonb)$q$, s_own),
      format($q$select jsonb_build_object('stale', (select stale_after_days from public.china_unit_states where id = %L))$q$, s_own)),
    'negative', pg_temp.run_as(v_owner,
      format($q$select public.update_china_unit_state(%L::uuid, '{"stale_after_days": -1}'::jsonb)$q$, s_open)),
    'noKey', pg_temp.run_as(v_a_read,
      format($q$select public.update_china_unit_state(%L::uuid, '{"stale_after_days": 7}'::jsonb)$q$, s_open)),
    -- Sin cambio real: no escribe ni audita.
    'unchanged', pg_temp.run_as(v_owner,
      format($q$select public.update_china_unit_state(%L::uuid, '{"stale_after_days": 1000}'::jsonb)$q$, s_big),
      format($q$select jsonb_build_object('audits', (select count(*) from public.audit_logs
          where action = 'state_updated' and target_table = 'china_unit_states' and target_id = %L))$q$, s_big)),
    -- Las claves de vehículos siguen sin ser editables en una fase de China.
    'vehicleKey', pg_temp.run_as(v_owner,
      format($q$select public.update_china_unit_state(%L::uuid, '{"is_logistics_phase": true}'::jsonb)$q$, s_open)));
  v_out := v_out || jsonb_build_object('patch', v_patch);

  -- ── set_flow_rule para China ──────────────────────────────────────────────────────────────────
  v_set := jsonb_build_object(
    'ownerEnables', pg_temp.run_as(v_owner, $q$select public.set_flow_rule('china', 'stale_alert', true)$q$,
      $q$select jsonb_build_object('enabled', public.flow_rule_enabled('china', 'stale_alert'),
           'threshold', public.flow_stale_threshold('china', null),
           'audit', (select jsonb_build_object('action', action, 'targetTable', target_table, 'old', old_data, 'new', new_data)
                       from public.audit_logs where action = 'flow_settings_updated' order by id desc limit 1))$q$),
    'adminEnables', pg_temp.run_as(v_admin, $q$select public.set_flow_rule('china', 'stale_alert', true)$q$,
      $q$select jsonb_build_object('enabled', public.flow_rule_enabled('china', 'stale_alert'))$q$),
    'advisorNoKey', pg_temp.run_as(v_a_adv, $q$select public.set_flow_rule('china', 'stale_alert', true)$q$),
    'logisticsUnsupported', pg_temp.run_as(v_owner, $q$select public.set_flow_rule('china', 'logistics', true)$q$),
    'showcaseUnsupported', pg_temp.run_as(v_owner, $q$select public.set_flow_rule('china', 'public_showcase', true)$q$),
    'portalUnsupported', pg_temp.run_as(v_owner, $q$select public.set_flow_rule('china', 'client_portal', true)$q$),
    -- Repuestos sigue sin demora (decisión del dueño, §13).
    'partsStillUnsupported', pg_temp.run_as(v_owner, $q$select public.set_flow_rule('parts', 'stale_alert', true)$q$));
  v_out := v_out || jsonb_build_object('setRule', v_set);

  -- ── El job y la ACL ───────────────────────────────────────────────────────────────────────────
  v_out := v_out || jsonb_build_object('cronJob', (
    select jsonb_build_object('jobname', jobname, 'schedule', schedule, 'active', active)
      from cron.job where jobname = 'china-stalled-units'));
  v_out := v_out || jsonb_build_object('acl', jsonb_build_object(
    'anonExecute', (select coalesce(jsonb_agg(f order by f), '[]'::jsonb) from unnest(array[
        'public.notify_stalled_china_units()'
      ]) f where has_function_privilege('anon', f, 'execute')),
    'authenticatedExecute', (select coalesce(jsonb_agg(f order by f), '[]'::jsonb) from unnest(array[
        'public.notify_stalled_china_units()'
      ]) f where has_function_privilege('authenticated', f, 'execute'))));

  insert into _sonda_d1 (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_d1;

rollback;
`
}

export function parseChinaStaleProbe(raw: string): ChinaStaleProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de la demora en China no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as ChinaStaleProbeSnapshot
}
