/**
 * Sonda de COMPORTAMIENTO de las llegadas reales (paso 1 de «chapería, llegadas y vencimientos»,
 * docs/DECISIONES.md, 2026-10-08): `vehicle_transport.chile_arrived_at` y `.workshop_arrived_at`,
 * el trigger `vehicle_transport_real_dates_guard` y las dos claves nuevas del catálogo de datos.
 * Hermana de `vehicle-notes-probe.ts`: corre dentro de un `BEGIN … ROLLBACK` desde
 * `pnpm gen:sql-snapshot`, llamando como el owner con `set local role authenticated` (lo que hace
 * PostgREST). Al snapshot llegan SQLSTATE, mensajes y booleanos: las fechas de HOY y de MAÑANA y la
 * marca del lote se normalizan (`HOY`, `MAÑANA`, `TAG`) para que el snapshot no cambie de un día a otro.
 *
 * «Hoy» se calcula en La Paz, igual que el trigger: hoy pasa, mañana no. Con la hora del servidor
 * (UTC) los dos casos sólo coincidirían fuera de las 00:00–04:00 UTC; el texto del trigger se fija
 * aparte (`llegadas-reales.sql-parity.test.ts`: `AT TIME ZONE 'America/La_Paz'`, nunca `current_date`).
 *
 * LAS FASES. `sA` (sin requisitos), `sChile` (pide «Llegada a Chile» como dato bloqueante) y `sShop`
 * (pide «Llegada al chapista»). LOS VEHÍCULOS. `v1` (las validaciones), `v2` (el requisito y la
 * permanencia, con fila de transporte), `v3` (sin fila de transporte), `g1`/`g2` (un grupo de
 * embarque, para la edición en grupo).
 */

export interface LlegadasOutcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
}

export interface LlegadasRealesProbeSnapshot {
  // ── Las columnas ─────────────────────────────────────────────────────────
  columns: Record<string, { type: string; nullable: boolean }>
  /** Los vehículos que ya tenían fila de transporte no ganan ninguna llegada. */
  newColumnsStartNull: boolean

  // ── El trigger (alta y edición) ──────────────────────────────────────────
  chileBeforeDeparture: LlegadasOutcome
  chileSameDayAsDeparture: LlegadasOutcome
  workshopBeforeChile: LlegadasOutcome
  workshopSameDayAsChile: LlegadasOutcome
  /** Una llegada a Chile con la salida vacía SE PERMITE. */
  chileWithoutDeparture: LlegadasOutcome
  workshopWithoutChile: LlegadasOutcome
  chileToday: LlegadasOutcome
  chileTomorrow: LlegadasOutcome
  workshopToday: LlegadasOutcome
  workshopTomorrow: LlegadasOutcome
  /** El mismo rechazo por `INSERT … ON CONFLICT DO UPDATE` (lo que hace la tarjeta). */
  upsertChileBeforeDeparture: LlegadasOutcome
  /** Con la llegada a Chile ya cargada, una salida posterior se rechaza. */
  laterDepartureAfterChile: LlegadasOutcome
  /** Y una salida igual o anterior pasa. */
  earlierDepartureAfterChile: LlegadasOutcome
  /** Vaciar una llegada nunca lo rechaza el trigger. */
  clearArrivals: LlegadasOutcome
  /** Tocar otra columna de una fila con llegadas coherentes no se rechaza. */
  unrelatedUpdate: LlegadasOutcome

  // ── La edición en grupo ──────────────────────────────────────────────────
  groupDepartureAfterArrival: LlegadasOutcome
  /** El rechazo es de la sentencia entera: ningún vehículo del grupo cambió. */
  groupDepartureAfterArrivalWroteNothing: boolean
  groupDepartureBeforeArrival: LlegadasOutcome
  /** La lista blanca de la RPC no aprendió las llegadas. */
  groupPatchWithArrival: LlegadasOutcome

  // ── El catálogo y el evaluador ───────────────────────────────────────────
  catalog: Array<{ fieldKey: string; label: string }>
  fieldIsSet: {
    v2Empty: { chile: boolean; workshop: boolean }
    v2Loaded: { chile: boolean; workshop: boolean }
    /** Sin fila de transporte: las dos dan false. */
    noTransportRow: { chile: boolean; workshop: boolean }
    unknownKey: boolean
  }

  // ── Una fase que las pide ────────────────────────────────────────────────
  requirementShape: LlegadasOutcome
  moveBlockedChile: LlegadasOutcome
  moveBlockedWorkshop: LlegadasOutcome
  moveBlockedNoTransportRow: LlegadasOutcome
  /** Con la llegada cargada el cambio de fase pasa. */
  moveAfterLoading: LlegadasOutcome
  /** Con la fase actual pidiéndola, vaciarla lo impide la permanencia (H2), sin código nuevo. */
  clearWhatThePhaseAsks: LlegadasOutcome
  /** Y cambiarla por otra fecha sí se puede. */
  changeWhatThePhaseAsks: LlegadasOutcome
  /** `change_vehicle_state` conserva el cuerpo de antes: el mensaje de siempre. */
  messageStyle: string
}

export function llegadasRealesProbeSql(): string {
  return `
begin;

create temp table _sonda_lr (payload jsonb) on commit drop;

-- Corre p_sql como p_uid (authenticated). Sin p_keep lo deshace. Devuelve {sqlstate, message}.
-- Las fechas dd/mm/aaaa de HOY y la marca del lote se normalizan para que el snapshot sea estable.
create function pg_temp.as_user(p_uid uuid, p_sql text, p_keep boolean default false) returns jsonb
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
    raise exception 'Fixture de la sonda de llegadas reales falló (%): % — %', p_sql, v_res->>'sqlstate', v_res->>'message';
  end if;
end
$f$;

do $sonda$
declare
  v_tag     constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 10);
  v_today   constant date := (now() at time zone 'America/La_Paz')::date;
  v_owner   uuid;
  v_sa      uuid;
  v_schile  uuid;
  v_sshop   uuid;
  v_v1      uuid;
  v_v2      uuid;
  v_v3      uuid;
  v_g1      uuid;
  v_g2      uuid;
  v_ref     constant text := 'SONDALRREF';
  v_exp     text;
  v_out     jsonb := '{}'::jsonb;
  v_res     jsonb;
  v_cols    jsonb;
  v_null_ok boolean;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by id limit 1;
  if v_owner is null then
    raise exception 'La sonda de llegadas reales necesita un owner activo en el seed.';
  end if;

  -- Los vehículos que ya tenían fila de transporte (antes de armar nada) no ganan ninguna llegada.
  v_null_ok := not exists (select 1 from public.vehicle_transport
                            where chile_arrived_at is not null or workshop_arrived_at is not null);

  -- ── Fixture ──────────────────────────────────────────────────────────────
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda LR f0', '{owner,admin,advisor}', v_owner, 9970) returning id into v_sa;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda LR Chile', '{owner,admin,advisor}', v_owner, 9971) returning id into v_schile;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda LR Chaperio', '{owner,admin,advisor}', v_owner, 9972) returning id into v_sshop;
  insert into public.vehicle_state_transitions (from_state_id, to_state_id, allowed_roles, created_by)
  values (v_sa, v_schile, null, v_owner), (v_sa, v_sshop, null, v_owner), (v_schile, v_sshop, null, v_owner);

  v_res := pg_temp.as_user(v_owner, format(
    'insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking, created_by) values (%L, ''field'', ''transport.chile_arrived_at'', true, %L)',
    v_schile, v_owner), true);
  v_out := v_out || jsonb_build_object('requirementShape', v_res);
  perform pg_temp.must(v_owner, format(
    'insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking, created_by) values (%L, ''field'', ''transport.workshop_arrived_at'', true, %L)',
    v_sshop, v_owner));

  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDALR1' || v_tag, 'Sonda LR uno', 'X', 'Y', v_owner, v_owner, v_sa) returning id into v_v1;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDALR2' || v_tag, 'Sonda LR dos', 'X', 'Y', v_owner, v_owner, v_sa) returning id into v_v2;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDALR3' || v_tag, 'Sonda LR tres', 'X', 'Y', v_owner, v_owner, v_sa) returning id into v_v3;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDALRG1' || v_tag, 'Sonda LR grupo uno', 'X', 'Y', v_owner, v_owner, v_sa) returning id into v_g1;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDALRG2' || v_tag, 'Sonda LR grupo dos', 'X', 'Y', v_owner, v_owner, v_sa) returning id into v_g2;

  -- v1 y v2 con fila de transporte (sin llegadas); v3 SIN fila.
  perform pg_temp.must(v_owner, format(
    'insert into public.vehicle_transport (vehicle_id, departed_at) values (%L, %L), (%L, %L)',
    v_v1, '2026-10-05', v_v2, '2026-10-01'));

  -- ── Las columnas ─────────────────────────────────────────────────────────
  select jsonb_object_agg(column_name, jsonb_build_object('type', data_type, 'nullable', is_nullable = 'YES'))
    into v_cols
    from information_schema.columns
   where table_schema = 'public' and table_name = 'vehicle_transport'
     and column_name in ('chile_arrived_at', 'workshop_arrived_at');
  v_out := v_out || jsonb_build_object('columns', v_cols, 'newColumnsStartNull', v_null_ok);

  -- ── El trigger ───────────────────────────────────────────────────────────
  v_out := v_out || jsonb_build_object(
    'chileBeforeDeparture', pg_temp.as_user(v_owner, format(
      'update public.vehicle_transport set chile_arrived_at = %L where vehicle_id = %L', '2026-10-03', v_v1)),
    'chileSameDayAsDeparture', pg_temp.as_user(v_owner, format(
      'update public.vehicle_transport set chile_arrived_at = %L where vehicle_id = %L', '2026-10-05', v_v1)),
    'workshopBeforeChile', pg_temp.as_user(v_owner, format(
      'update public.vehicle_transport set chile_arrived_at = %L, workshop_arrived_at = %L where vehicle_id = %L',
      '2026-10-06', '2026-10-05', v_v1)),
    'workshopSameDayAsChile', pg_temp.as_user(v_owner, format(
      'update public.vehicle_transport set chile_arrived_at = %L, workshop_arrived_at = %L where vehicle_id = %L',
      '2026-10-06', '2026-10-06', v_v1)),
    -- La salida vacía: la llegada a Chile se permite.
    'chileWithoutDeparture', pg_temp.as_user(v_owner, format(
      'update public.vehicle_transport set departed_at = null, chile_arrived_at = %L where vehicle_id = %L',
      '2026-10-03', v_v1)),
    'workshopWithoutChile', pg_temp.as_user(v_owner, format(
      'update public.vehicle_transport set workshop_arrived_at = %L where vehicle_id = %L', '2026-10-03', v_v1)),
    'chileToday', pg_temp.as_user(v_owner, format(
      'update public.vehicle_transport set chile_arrived_at = %L where vehicle_id = %L', v_today, v_v1)),
    'chileTomorrow', pg_temp.as_user(v_owner, format(
      'update public.vehicle_transport set chile_arrived_at = %L where vehicle_id = %L', v_today + 1, v_v1)),
    'workshopToday', pg_temp.as_user(v_owner, format(
      'update public.vehicle_transport set workshop_arrived_at = %L where vehicle_id = %L', v_today, v_v1)),
    'workshopTomorrow', pg_temp.as_user(v_owner, format(
      'update public.vehicle_transport set workshop_arrived_at = %L where vehicle_id = %L', v_today + 1, v_v1)),
    'upsertChileBeforeDeparture', pg_temp.as_user(v_owner, format(
      'insert into public.vehicle_transport (vehicle_id, departed_at, chile_arrived_at) values (%L, %L, %L) on conflict (vehicle_id) do update set departed_at = excluded.departed_at, chile_arrived_at = excluded.chile_arrived_at',
      v_v1, '2026-10-05', '2026-10-03')));

  -- v1: salida 05/10 y llegada a Chile 06/10 ya cargada.
  perform pg_temp.must(v_owner, format(
    'update public.vehicle_transport set chile_arrived_at = %L, workshop_arrived_at = %L where vehicle_id = %L',
    '2026-10-06', '2026-10-07', v_v1));
  v_out := v_out || jsonb_build_object(
    'laterDepartureAfterChile', pg_temp.as_user(v_owner, format(
      'update public.vehicle_transport set departed_at = %L where vehicle_id = %L', '2026-10-07', v_v1)),
    'earlierDepartureAfterChile', pg_temp.as_user(v_owner, format(
      'update public.vehicle_transport set departed_at = %L where vehicle_id = %L', '2026-10-01', v_v1)),
    'clearArrivals', pg_temp.as_user(v_owner, format(
      'update public.vehicle_transport set chile_arrived_at = null, workshop_arrived_at = null where vehicle_id = %L', v_v1)),
    'unrelatedUpdate', pg_temp.as_user(v_owner, format(
      'update public.vehicle_transport set notes = ''x'' where vehicle_id = %L', v_v1)));

  -- ── La edición en grupo ──────────────────────────────────────────────────
  perform pg_temp.must(v_owner, format(
    'insert into public.vehicle_transport (vehicle_id, booking_reference, departed_at, chile_arrived_at) values (%L, %L, %L, %L), (%L, %L, %L, null)',
    v_g1, v_ref, '2026-10-01', '2026-10-03', v_g2, v_ref, '2026-10-01'));
  select max(updated_at)::text into v_exp from public.vehicle_transport where booking_reference = v_ref;
  v_out := v_out || jsonb_build_object(
    'groupDepartureAfterArrival', pg_temp.as_user(v_owner, format(
      'select public.set_vehicle_shipment_transport(%L, %L::jsonb, %L::timestamptz)',
      v_ref, '{"departed_at":"2026-10-05"}', v_exp)),
    'groupDepartureBeforeArrival', pg_temp.as_user(v_owner, format(
      'select public.set_vehicle_shipment_transport(%L, %L::jsonb, %L::timestamptz)',
      v_ref, '{"departed_at":"2026-10-02"}', v_exp)),
    'groupPatchWithArrival', pg_temp.as_user(v_owner, format(
      'select public.set_vehicle_shipment_transport(%L, %L::jsonb, %L::timestamptz)',
      v_ref, '{"chile_arrived_at":"2026-10-03"}', v_exp)));
  -- El intento rechazado es de la sentencia entera: ninguno de los dos cambió (siguen en 01/10).
  v_out := v_out || jsonb_build_object('groupDepartureAfterArrivalWroteNothing',
    (select bool_and(departed_at = date '2026-10-01') from public.vehicle_transport where booking_reference = v_ref));

  -- ── El catálogo y el evaluador ───────────────────────────────────────────
  v_out := v_out || jsonb_build_object('catalog', (
    select coalesce(jsonb_agg(jsonb_build_object('fieldKey', field_key, 'label', label) order by field_key), '[]'::jsonb)
      from public._vehicle_state_requirement_fields() where field_key like 'transport.%arrived_at'));

  perform pg_temp.must(v_owner, format('update public.vehicle_transport set chile_arrived_at = null, workshop_arrived_at = null where vehicle_id = %L', v_v2));
  v_out := v_out || jsonb_build_object('fieldIsSet', jsonb_build_object(
    'v2Empty', jsonb_build_object(
      'chile', public._vehicle_field_is_set(v_v2, 'transport.chile_arrived_at'),
      'workshop', public._vehicle_field_is_set(v_v2, 'transport.workshop_arrived_at')),
    'noTransportRow', jsonb_build_object(
      'chile', public._vehicle_field_is_set(v_v3, 'transport.chile_arrived_at'),
      'workshop', public._vehicle_field_is_set(v_v3, 'transport.workshop_arrived_at')),
    'unknownKey', public._vehicle_field_is_set(v_v2, 'transport.nope')));

  -- ── Una fase que las pide ────────────────────────────────────────────────
  v_out := v_out || jsonb_build_object(
    'moveBlockedChile', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_v2, v_schile)),
    'moveBlockedWorkshop', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_v2, v_sshop)),
    'moveBlockedNoTransportRow', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_v3, v_schile)));

  perform pg_temp.must(v_owner, format('update public.vehicle_transport set chile_arrived_at = %L where vehicle_id = %L', '2026-10-03', v_v2));
  v_out := v_out || jsonb_build_object('moveAfterLoading', pg_temp.as_user(v_owner, format(
    'select public.change_vehicle_state(%L, %L, null)', v_v2, v_schile), true));
  v_out := v_out || jsonb_build_object('fieldIsSet', (v_out->'fieldIsSet') || jsonb_build_object(
    'v2Loaded', jsonb_build_object(
      'chile', public._vehicle_field_is_set(v_v2, 'transport.chile_arrived_at'),
      'workshop', public._vehicle_field_is_set(v_v2, 'transport.workshop_arrived_at'))));

  -- v2 ya está en la fase que la pide: vaciarla lo impide la permanencia (H2); cambiarla, no.
  v_out := v_out || jsonb_build_object(
    'clearWhatThePhaseAsks', pg_temp.as_user(v_owner, format(
      'update public.vehicle_transport set chile_arrived_at = null where vehicle_id = %L', v_v2)),
    'changeWhatThePhaseAsks', pg_temp.as_user(v_owner, format(
      'update public.vehicle_transport set chile_arrived_at = %L where vehicle_id = %L', '2026-10-04', v_v2)));

  -- Normalización: la fecha de hoy y la marca del lote no entran al snapshot.
  v_out := (
    select jsonb_object_agg(k, case
             when jsonb_typeof(val) = 'object' and val ? 'message' and val->>'message' is not null then
               jsonb_set(val, '{message}', to_jsonb(replace(
                 replace(replace(val->>'message', to_char(v_today, 'DD/MM/YYYY'), 'HOY'),
                         to_char(v_today + 1, 'DD/MM/YYYY'), 'MAÑANA'), v_tag, 'TAG')))
             else val end)
      from jsonb_each(v_out) as t(k, val));
  v_out := v_out || jsonb_build_object('messageStyle', 'Faltan datos obligatorios para "<fase>": <etiqueta>');

  insert into _sonda_lr (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_lr;

rollback;
`
}

export function parseLlegadasRealesProbe(
  raw: string,
): LlegadasRealesProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de llegadas reales no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as LlegadasRealesProbeSnapshot
}
