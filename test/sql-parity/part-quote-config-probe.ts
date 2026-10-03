/**
 * Sonda de COMPORTAMIENTO de la configuración del cotizador de repuestos (B9 de
 * docs/repuestos-y-flujos.md §9.1, §12): part_quote_settings,
 * part_logistics_brackets y part_type_box_rates. Corre dentro de un
 * `BEGIN … ROLLBACK` desde `pnpm gen:sql-snapshot`; al snapshot llegan SQLSTATE y
 * mensajes (fixtures de nombre fijo, nunca uuids ni marcas de tiempo).
 *
 * QUÉ FIJA
 *
 *   · LOS BORDES DEL TRAMO. El límite superior pertenece al tramo: (0, 100] y
 *     (100, 200] conviven; (0, 100] y (99, 200] no. `adjacent` y `overlap*`.
 *   · EL MENSAJE. Un solape se rechaza con un texto que NOMBRA el tramo en
 *     conflicto (sus límites, su moneda y su monto), con 23P01 y el HINT
 *     'tramo_solapado' — no con el error crudo del EXCLUDE (`overlapInsert`,
 *     `overlapUpdate`, `reactivate`).
 *   · LA MONEDA ES POR FILA. Un tramo de BOB no choca con uno de USD aunque los
 *     rangos coincidan (`otherCurrency`); y un tramo inactivo no cuenta
 *     (`inactive`).
 *   · LA RED. Con el trigger apagado, el EXCLUDE de cada moneda sigue rechazando
 *     el solape (`backstopUsd`, `backstopBob`): la garantía no depende del trigger.
 *   · LOS CHECK y las cajas: rangos vacíos, montos negativos, moneda inválida, una
 *     caja por (tipo, moneda), un tipo con caja no se borra.
 *   · SÓLO SE AGREGA. part_quote_settings no se actualiza ni se borra (ni el
 *     dueño), y `created_by` lo pone la base (`stamped`).
 *   · QUIÉN. owner y admin (la clave se siembra en los dos), un asesor sin nada,
 *     un asesor con SÓLO parts.quote_config.write y uno con SÓLO
 *     parts.project.read: qué inserta y qué lee cada uno, y quién ve los tipos
 *     de pieza.
 *   · SIN VALORES. La migración no trae filas (`seedCounts`, medido antes de que
 *     la sonda inserte nada).
 */

export interface QuoteConfigOutcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
  hint: string | null
}

export type QuoteConfigActor =
  'owner' | 'admin' | 'advisorNone' | 'keyOnly' | 'readerOnly'

export interface QuoteConfigActorOutcome {
  insertSettings: QuoteConfigOutcome
  insertBracket: QuoteConfigOutcome
  insertBox: QuoteConfigOutcome
  readSettings: number
  readBrackets: number
  readBoxes: number
  readPartTypes: number
}

export interface PartQuoteConfigProbeSnapshot {
  /** Filas que dejó la migración (antes de que la sonda inserte nada). */
  seedCounts: { settings: number; brackets: number; boxes: number }
  /** Qué roles de sistema tienen la clave. */
  keyHolders: string[]
  /** (0,100] y (100,200] conviven: el límite superior es del primero. */
  adjacent: QuoteConfigOutcome
  overlapInsert: QuoteConfigOutcome
  /** Un tramo que contiene a otro. */
  overlapContained: QuoteConfigOutcome
  /** Editar el límite superior de un tramo hasta pisar al siguiente. */
  overlapUpdate: QuoteConfigOutcome
  /** Reactivar un tramo desactivado que ahora se solapa. */
  reactivate: QuoteConfigOutcome
  /** Un tramo inactivo no cuenta para los solapes. */
  inactive: QuoteConfigOutcome
  /** El mismo rango en BOB y en USD conviven. */
  otherCurrency: QuoteConfigOutcome
  /** Con el trigger apagado, el EXCLUDE de USD rechaza igual (SQLSTATE y mensaje crudo). */
  backstopUsd: QuoteConfigOutcome
  backstopBob: QuoteConfigOutcome
  emptyRange: QuoteConfigOutcome
  negativeMin: QuoteConfigOutcome
  negativeAmount: QuoteConfigOutcome
  badCurrency: QuoteConfigOutcome
  badFactor: QuoteConfigOutcome
  negativeSurcharge: QuoteConfigOutcome
  boxDuplicate: QuoteConfigOutcome
  boxOtherCurrency: QuoteConfigOutcome
  boxNegative: QuoteConfigOutcome
  boxTypeChange: QuoteConfigOutcome
  boxTypeDelete: QuoteConfigOutcome
  settingsUpdate: QuoteConfigOutcome
  settingsDelete: QuoteConfigOutcome
  stampColumns: QuoteConfigOutcome
  /** El owner inserta una versión y created_by queda en él; la vigente es la última. */
  stamped: { createdByIsActor: boolean; latestIsLastInserted: boolean }
  actors: Record<QuoteConfigActor, QuoteConfigActorOutcome>
}

export function partQuoteConfigProbeSql(): string {
  return `
begin;

create temp table _sonda_b9 (payload jsonb) on commit drop;

-- Corre p_sql como p_uid (authenticated), deshaciéndolo. Devuelve {sqlstate, message, hint}.
create function pg_temp.as_user(p_uid uuid, p_sql text) returns jsonb
language plpgsql as $f$
declare
  v_state text;
  v_msg   text;
  v_hint  text;
begin
  begin
    perform set_config('request.jwt.claims',
      jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    execute p_sql;
    raise exception 'sonda rollback' using errcode = 'RB000';
  exception
    when sqlstate 'RB000' then null;
    when others then
      get stacked diagnostics v_hint = pg_exception_hint;
      v_state := sqlstate;
      v_msg   := sqlerrm;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return jsonb_build_object('sqlstate', v_state, 'message', v_msg, 'hint', v_hint);
end
$f$;

-- Lo mismo como postgres (sin RLS ni GRANT): para armar fixtures y para probar la red.
create function pg_temp.as_owner(p_sql text) returns jsonb
language plpgsql as $f$
declare
  v_state text;
  v_msg   text;
  v_hint  text;
begin
  begin
    execute p_sql;
    raise exception 'sonda rollback' using errcode = 'RB000';
  exception
    when sqlstate 'RB000' then null;
    when others then
      get stacked diagnostics v_hint = pg_exception_hint;
      v_state := sqlstate;
      v_msg   := sqlerrm;
  end;
  return jsonb_build_object('sqlstate', v_state, 'message', v_msg, 'hint', v_hint);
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

do $sonda$
declare
  v_tag     constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 10);
  v_owner   uuid;
  v_admin   uuid;
  v_adv     uuid;
  v_adv2    uuid;
  v_adv3    uuid;
  v_role_k  uuid;
  v_role_r  uuid;
  v_type    uuid;
  v_type2   uuid;
  v_out     jsonb := '{}'::jsonb;
  v_actors  jsonb := '{}'::jsonb;
  v_actor   record;
  v_last    bigint;
  v_who     uuid;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by email limit 1;
  select id into v_admin from public.profiles
   where role = 'admin' and is_active and not is_blocked order by email limit 1;
  -- Tres asesores distintos: uno sin nada, uno con sólo la clave, uno con sólo leer repuestos.
  select id into v_adv from public.profiles
   where role = 'advisor' and is_active and not is_blocked order by email limit 1 offset 0;
  select id into v_adv2 from public.profiles
   where role = 'advisor' and is_active and not is_blocked order by email limit 1 offset 1;
  select id into v_adv3 from public.profiles
   where role = 'advisor' and is_active and not is_blocked order by email limit 1 offset 2;
  if v_owner is null or v_admin is null or v_adv3 is null then
    raise exception 'La sonda B9 necesita un owner, un admin y tres asesores activos en el seed.';
  end if;

  -- LO QUE DEJÓ LA MIGRACIÓN: nada.
  v_out := v_out || jsonb_build_object('seedCounts', jsonb_build_object(
    'settings', (select count(*) from public.part_quote_settings),
    'brackets', (select count(*) from public.part_logistics_brackets),
    'boxes',    (select count(*) from public.part_type_box_rates)));

  v_out := v_out || jsonb_build_object('keyHolders', (
    select coalesce(jsonb_agg(r.key order by r.key), '[]'::jsonb)
      from public.role_permissions rp
      join public.roles r on r.id = rp.role_id
     where rp.permission_key = 'parts.quote_config.write'));

  -- Roles aditivos temporales: sólo la clave / sólo leer repuestos.
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_b9_key_' || v_tag, 'Sonda B9 sólo la clave', false, 900) returning id into v_role_k;
  insert into public.role_permissions (role_id, permission_key) values (v_role_k, 'parts.quote_config.write');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_adv2, v_role_k, false);

  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_b9_read_' || v_tag, 'Sonda B9 sólo leer', false, 901) returning id into v_role_r;
  insert into public.role_permissions (role_id, permission_key) values (v_role_r, 'parts.project.read');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_adv3, v_role_r, false);

  -- Dos tipos de pieza (nombre fijo de la sonda).
  insert into public.part_types (name) values ('Sonda B9 tipo A ' || v_tag) returning id into v_type;
  insert into public.part_types (name) values ('Sonda B9 tipo B ' || v_tag) returning id into v_type2;

  -- ── LOS BORDES Y EL MENSAJE ────────────────────────────────────────────────
  v_out := v_out || jsonb_build_object(
    'adjacent', pg_temp.as_user(v_owner,
      'insert into public.part_logistics_brackets (min_cost, max_cost, amount) values (0, 100, 30);'
      || 'insert into public.part_logistics_brackets (min_cost, max_cost, amount) values (100, 200, 45);'
      || 'insert into public.part_logistics_brackets (min_cost, max_cost, amount) values (200, 300, 60)'),
    'overlapInsert', pg_temp.as_user(v_owner,
      'insert into public.part_logistics_brackets (min_cost, max_cost, amount) values (0, 100, 30);'
      || 'insert into public.part_logistics_brackets (min_cost, max_cost, amount) values (99, 200, 45)'),
    'overlapContained', pg_temp.as_user(v_owner,
      'insert into public.part_logistics_brackets (min_cost, max_cost, amount) values (100, 200, 45);'
      || 'insert into public.part_logistics_brackets (min_cost, max_cost, amount) values (120.5, 150, 50)'),
    'overlapUpdate', pg_temp.as_user(v_owner,
      'insert into public.part_logistics_brackets (min_cost, max_cost, amount) values (0, 100, 30);'
      || 'insert into public.part_logistics_brackets (min_cost, max_cost, amount) values (100, 200, 45);'
      || 'update public.part_logistics_brackets set max_cost = 150 where min_cost = 0'),
    'reactivate', pg_temp.as_user(v_owner,
      'insert into public.part_logistics_brackets (min_cost, max_cost, amount, is_active) values (0, 100, 30, false);'
      || 'insert into public.part_logistics_brackets (min_cost, max_cost, amount) values (50, 150, 40);'
      || 'update public.part_logistics_brackets set is_active = true where min_cost = 0'),
    'inactive', pg_temp.as_user(v_owner,
      'insert into public.part_logistics_brackets (min_cost, max_cost, amount, is_active) values (0, 100, 30, false);'
      || 'insert into public.part_logistics_brackets (min_cost, max_cost, amount) values (50, 150, 40)'),
    'otherCurrency', pg_temp.as_user(v_owner,
      'insert into public.part_logistics_brackets (min_cost, max_cost, amount, currency) values (0, 100, 30, ''USD'');'
      || 'insert into public.part_logistics_brackets (min_cost, max_cost, amount, currency) values (0, 100, 210, ''BOB'')'));

  -- ── LA RED: sin el trigger, el EXCLUDE de cada moneda sigue ahí ────────────
  alter table public.part_logistics_brackets disable trigger trg_part_logistics_brackets_overlap;
  v_out := v_out || jsonb_build_object(
    'backstopUsd', pg_temp.as_owner(
      'insert into public.part_logistics_brackets (min_cost, max_cost, amount, currency) values (0, 100, 30, ''USD'');'
      || 'insert into public.part_logistics_brackets (min_cost, max_cost, amount, currency) values (50, 150, 40, ''USD'')'),
    'backstopBob', pg_temp.as_owner(
      'insert into public.part_logistics_brackets (min_cost, max_cost, amount, currency) values (0, 100, 30, ''BOB'');'
      || 'insert into public.part_logistics_brackets (min_cost, max_cost, amount, currency) values (50, 150, 40, ''BOB'')'));
  alter table public.part_logistics_brackets enable trigger trg_part_logistics_brackets_overlap;

  -- ── LOS CHECK ───────────────────────────────────────────────────────────────
  v_out := v_out || jsonb_build_object(
    'emptyRange', pg_temp.as_user(v_owner,
      'insert into public.part_logistics_brackets (min_cost, max_cost, amount) values (100, 100, 30)'),
    'negativeMin', pg_temp.as_user(v_owner,
      'insert into public.part_logistics_brackets (min_cost, max_cost, amount) values (-1, 100, 30)'),
    'negativeAmount', pg_temp.as_user(v_owner,
      'insert into public.part_logistics_brackets (min_cost, max_cost, amount) values (0, 100, -5)'),
    'badCurrency', pg_temp.as_user(v_owner,
      'insert into public.part_logistics_brackets (min_cost, max_cost, amount, currency) values (0, 100, 30, ''EUR'')'),
    'badFactor', pg_temp.as_user(v_owner,
      'insert into public.part_quote_settings (import_factor, local_surcharge) values (0, 0.04)'),
    'negativeSurcharge', pg_temp.as_user(v_owner,
      'insert into public.part_quote_settings (import_factor, local_surcharge) values (1.15, -0.01)'));

  -- ── LAS CAJAS ───────────────────────────────────────────────────────────────
  v_out := v_out || jsonb_build_object(
    'boxDuplicate', pg_temp.as_user(v_owner, format(
      'insert into public.part_type_box_rates (part_type_id, amount) values (%L, 12);'
      || 'insert into public.part_type_box_rates (part_type_id, amount) values (%L, 15)', v_type, v_type)),
    'boxOtherCurrency', pg_temp.as_user(v_owner, format(
      'insert into public.part_type_box_rates (part_type_id, amount, currency) values (%L, 12, ''USD'');'
      || 'insert into public.part_type_box_rates (part_type_id, amount, currency) values (%L, 84, ''BOB'')', v_type, v_type)),
    'boxNegative', pg_temp.as_user(v_owner, format(
      'insert into public.part_type_box_rates (part_type_id, amount) values (%L, -1)', v_type)),
    'boxTypeChange', pg_temp.as_user(v_owner, format(
      'insert into public.part_type_box_rates (part_type_id, amount) values (%L, 12);'
      || 'update public.part_type_box_rates set part_type_id = %L where part_type_id = %L', v_type, v_type2, v_type)),
    'boxTypeDelete', pg_temp.as_owner(format(
      'insert into public.part_type_box_rates (part_type_id, amount) values (%L, 12);'
      || 'delete from public.part_types where id = %L', v_type, v_type)));

  -- ── SÓLO SE AGREGA ──────────────────────────────────────────────────────────
  insert into public.part_quote_settings (import_factor, local_surcharge) values (1.1, 0.03);
  v_out := v_out || jsonb_build_object(
    'settingsUpdate', pg_temp.as_user(v_owner,
      'update public.part_quote_settings set import_factor = 2'),
    'settingsDelete', pg_temp.as_user(v_owner,
      'delete from public.part_quote_settings'),
    'stampColumns', pg_temp.as_user(v_owner, format(
      'insert into public.part_quote_settings (import_factor, local_surcharge, created_by) values (1.2, 0.05, %L)', v_adv)));

  -- created_by lo pone la base; la vigente es la de id más alto.
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.part_quote_settings (import_factor, local_surcharge) values (1.15, 0.04)
    returning id into v_last;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  select created_by into v_who from public.part_quote_settings where id = v_last;
  v_out := v_out || jsonb_build_object('stamped', jsonb_build_object(
    'createdByIsActor', v_who = v_owner,
    'latestIsLastInserted', (select max(id) from public.part_quote_settings) = v_last));

  -- ── QUIÉN ───────────────────────────────────────────────────────────────────
  -- Fixtures como postgres para que todos lean lo mismo.
  insert into public.part_logistics_brackets (min_cost, max_cost, amount) values (0, 100, 30);
  insert into public.part_type_box_rates (part_type_id, amount) values (v_type, 12);

  for v_actor in
    select * from (values
      ('owner',       v_owner),
      ('admin',       v_admin),
      ('advisorNone', v_adv),
      ('keyOnly',     v_adv2),
      ('readerOnly',  v_adv3)
    ) a(name, uid)
  loop
    v_actors := v_actors || jsonb_build_object(v_actor.name, jsonb_build_object(
      'insertSettings', pg_temp.as_user(v_actor.uid,
        'insert into public.part_quote_settings (import_factor, local_surcharge) values (1.15, 0.04)'),
      'insertBracket', pg_temp.as_user(v_actor.uid,
        'insert into public.part_logistics_brackets (min_cost, max_cost, amount) values (1000, 1100, 90)'),
      'insertBox', pg_temp.as_user(v_actor.uid, format(
        'insert into public.part_type_box_rates (part_type_id, amount) values (%L, 20)', v_type2)),
      'readSettings',  pg_temp.n_as(v_actor.uid, 'select count(*) from public.part_quote_settings'),
      'readBrackets',  pg_temp.n_as(v_actor.uid, 'select count(*) from public.part_logistics_brackets'),
      'readBoxes',     pg_temp.n_as(v_actor.uid, 'select count(*) from public.part_type_box_rates'),
      'readPartTypes', pg_temp.n_as(v_actor.uid, format(
        'select count(*) from public.part_types where id in (%L, %L)', v_type, v_type2))));
  end loop;
  v_out := v_out || jsonb_build_object('actors', v_actors);

  insert into _sonda_b9 (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_b9;

rollback;
`
}

export function parsePartQuoteConfigProbe(
  raw: string,
): PartQuoteConfigProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de la configuración del cotizador de repuestos (B9) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as PartQuoteConfigProbeSnapshot
}
