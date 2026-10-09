/**
 * Sonda de COMPORTAMIENTO de la confirmación de un pago de vehículo
 * (20261008190000_pagos_confirmacion.sql; docs/DECISIONES.md, 2026-10-08). Corre
 * dentro de un `BEGIN … ROLLBACK` desde `pnpm gen:sql-snapshot`; al snapshot llegan
 * SQLSTATE, cantidad de filas y el sello de la fila (quién y cuándo, nunca uuids ni
 * marcas de tiempo).
 *
 * LA REGLA. `confirmed_by` y `confirmed_at` los decide `trg_vehicle_payments_confirmation`:
 * con sesión, un pago que queda confirmado lleva auth.uid() y now() vengan lo que
 * vengan; sin confirmar, NULL; true→false los limpia; un UPDATE que no cambia
 * `is_confirmed` los conserva. Quién puede confirmar sigue siendo la RLS de
 * 20261008180000 (owner y admin no bloqueado).
 *
 * Cada caso corre como el actor (`set local role authenticated` + `sub`, lo que hace
 * PostgREST) y se deshace solo. `by` es quién figura en `confirmed_by` (owner / admin
 * / otro / null) y `at` es `confirmed_at`: `now` (la hora de la transacción), `null`,
 * `other` (otra fecha) o `absent` (la fila no existe: el alta fue rechazada).
 *
 *   insertConfirmed   alta a su nombre, «Confirmado»
 *   insertPending     alta a su nombre, sin confirmar
 *   insertForged      alta confirmada con confirmed_by de otro y una fecha de 2001
 *   confirmPending    UPDATE is_confirmed = true sobre un pendiente
 *   confirmForged     lo mismo con confirmed_by de otro y fecha de 2001 en el mismo UPDATE
 *   forgeUnconfirmed  UPDATE confirmed_by / confirmed_at de un pendiente, sin confirmarlo
 *   forgeConfirmed    UPDATE confirmed_by de un pago confirmado por el owner
 *   reconfirm         UPDATE is_confirmed = true sobre uno ya confirmado (el sello no se mueve)
 *   unconfirm         UPDATE is_confirmed = false sobre uno confirmado
 *   legacyReconfirm   lo mismo que reconfirm, sobre un pago viejo confirmado SIN autor (NULL)
 */

export interface ConfirmOutcome {
  /** `null` = la sentencia terminó sin error. */
  sqlstate: string | null
  /** Filas tocadas; `null` si hubo error. */
  rows: number | null
  /** `confirmed_by` de la fila después, por rol; `null` = NULL (o la fila no existe). */
  by: string | null
  at: 'now' | 'null' | 'other' | 'absent'
}

export interface ConfirmCases {
  insertConfirmed: ConfirmOutcome
  insertPending: ConfirmOutcome
  insertForged: ConfirmOutcome
  confirmPending: ConfirmOutcome
  confirmForged: ConfirmOutcome
  forgeUnconfirmed: ConfirmOutcome
  forgeConfirmed: ConfirmOutcome
  reconfirm: ConfirmOutcome
  unconfirm: ConfirmOutcome
  legacyReconfirm: ConfirmOutcome
}

export interface PagosConfirmacionProbeSnapshot {
  premise: {
    advisorSeesPayment: boolean
    blockedAdminIsBlocked: boolean
    blockedAdvisorIsBlocked: boolean
    /** El pago «viejo» de la sonda está confirmado y sin autor (se armó sin el trigger). */
    legacyHasNoAuthor: boolean
  }
  owner: ConfirmCases
  admin: ConfirmCases
  blockedAdmin: ConfirmCases
  advisor: ConfirmCases
  blockedAdvisor: ConfirmCases
  anon: ConfirmCases
  /** Sin sesión (service_role, psql, el seed): sólo se completan los nulos y no se pisa lo escrito. */
  noSession: {
    insertWithoutAuthor: { by: string | null; at: string }
    insertWithAuthor: { by: string | null; at: string }
    insertPendingWithStamp: { by: string | null; at: string }
    unconfirmClears: { by: string | null; at: string }
  }
  /** Confirmar dos veces (el segundo UPDATE lleva `AND is_confirmed = false`, como la action). */
  twice: {
    firstRows: number
    secondRows: number
    stampAfter: { by: string | null; at: string }
    /** Cuántas filas `vehicle_payment_updated` dejó ese pago en audit_logs. */
    updatedAudits: number
  }
  /** La auditoría de la confirmación del admin. */
  audit: {
    actor: string | null
    oldIsConfirmed: string | null
    newIsConfirmed: string | null
    /** confirmed_by dentro de new_data: el que estampó el trigger. */
    newConfirmedBy: string | null
  }
  /** El % pagado de la chapería (presupuesto USD 1.000) antes y después de confirmar un pago de USD 300. */
  bodywork: {
    paidPctBefore: number | null
    paidPctAfter: number | null
  }
  /** Quién ejecuta la función del trigger. */
  functionExecute: {
    anon: boolean
    authenticated: boolean
    serviceRole: boolean
  }
}

export function pagosConfirmacionProbeSql(): string {
  return `
begin;

create temp table _sonda_pagos_conf (payload jsonb) on commit drop;
create temp table _who (id uuid, label text) on commit drop;

-- El sello de la fila que cumple p_where, como {by, at}; at = 'absent' si no hay fila.
create function pg_temp.stamp(p_where text) returns jsonb
language plpgsql as $f$
declare
  v_out jsonb;
begin
  execute format($q$
    select jsonb_build_object(
      'by', coalesce((select w.label from _who w where w.id = vp.confirmed_by),
                     case when vp.confirmed_by is null then null else 'otro' end),
      'at', case when vp.confirmed_at is null then 'null'
                 when vp.confirmed_at = now() then 'now'
                 else 'other' end)
      from public.vehicle_payments vp where %s$q$, p_where) into v_out;
  return coalesce(v_out, jsonb_build_object('by', null, 'at', 'absent'));
end
$f$;

-- Corre p_sql como p_uid (o como anon si es null), lee el sello de la fila p_where y lo deshace.
create function pg_temp.as_user(p_uid uuid, p_sql text, p_where text) returns jsonb
language plpgsql as $f$
declare
  v_state text;
  v_rows  bigint;
  v_seen  jsonb;
begin
  begin
    if p_uid is null then
      perform set_config('request.jwt.claims', jsonb_build_object('role', 'anon')::text, true);
      execute 'set local role anon';
    else
      perform set_config('request.jwt.claims',
        jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
      execute 'set local role authenticated';
    end if;
    execute p_sql;
    get diagnostics v_rows = row_count;
    execute 'reset role';
    v_seen := pg_temp.stamp(p_where);
    raise exception 'sonda rollback' using errcode = 'RB000';
  exception
    when sqlstate 'RB000' then null;
    when others then
      v_state := sqlstate;
      v_rows  := null;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  if v_seen is null then
    v_seen := pg_temp.stamp(p_where);
  end if;
  return jsonb_build_object('sqlstate', v_state, 'rows', v_rows) || v_seen;
end
$f$;

-- Lo mismo, pero sin deshacer.
create function pg_temp.keep_as(p_uid uuid, p_sql text) returns bigint
language plpgsql as $f$
declare
  v_rows bigint;
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  execute p_sql;
  get diagnostics v_rows = row_count;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return v_rows;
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

-- Los diez casos de un actor. p_pend: pendiente; p_conf: confirmado por el owner; p_legacy:
-- confirmado sin autor. p_other: el uuid de «otro» (para falsear).
create function pg_temp.cases(p_uid uuid, p_veh uuid, p_lead uuid, p_pend uuid, p_conf uuid, p_legacy uuid, p_other uuid) returns jsonb
language plpgsql as $f$
declare
  v_me    text := coalesce(quote_literal(p_uid::text) || '::uuid', 'null');
  v_forge text := format('confirmed_by = %L, confirmed_at = %L', p_other, '2001-01-01 00:00:00+00');
begin
  return jsonb_build_object(
    'insertConfirmed', pg_temp.as_user(p_uid, format(
      'insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by)
       values (%L, %L, %L, 100, true, %s)', p_veh, p_lead, 'Sonda conf alta', v_me),
      format('concept = %L', 'Sonda conf alta')),
    'insertPending', pg_temp.as_user(p_uid, format(
      'insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by)
       values (%L, %L, %L, 100, false, %s)', p_veh, p_lead, 'Sonda conf alta', v_me),
      format('concept = %L', 'Sonda conf alta')),
    'insertForged', pg_temp.as_user(p_uid, format(
      'insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, confirmed_by, confirmed_at, created_by)
       values (%L, %L, %L, 100, true, %L, %L, %s)', p_veh, p_lead, 'Sonda conf alta', p_other, '2001-01-01 00:00:00+00', v_me),
      format('concept = %L', 'Sonda conf alta')),
    'confirmPending', pg_temp.as_user(p_uid, format(
      'update public.vehicle_payments set is_confirmed = true where id = %L', p_pend),
      format('id = %L', p_pend)),
    'confirmForged', pg_temp.as_user(p_uid, format(
      'update public.vehicle_payments set is_confirmed = true, %s where id = %L', v_forge, p_pend),
      format('id = %L', p_pend)),
    'forgeUnconfirmed', pg_temp.as_user(p_uid, format(
      'update public.vehicle_payments set %s where id = %L', v_forge, p_pend),
      format('id = %L', p_pend)),
    'forgeConfirmed', pg_temp.as_user(p_uid, format(
      'update public.vehicle_payments set confirmed_by = %L where id = %L', p_other, p_conf),
      format('id = %L', p_conf)),
    'reconfirm', pg_temp.as_user(p_uid, format(
      'update public.vehicle_payments set is_confirmed = true where id = %L', p_conf),
      format('id = %L', p_conf)),
    'unconfirm', pg_temp.as_user(p_uid, format(
      'update public.vehicle_payments set is_confirmed = false where id = %L', p_conf),
      format('id = %L', p_conf)),
    'legacyReconfirm', pg_temp.as_user(p_uid, format(
      'update public.vehicle_payments set is_confirmed = true where id = %L', p_legacy),
      format('id = %L', p_legacy)));
end
$f$;

do $sonda$
declare
  v_owner     uuid;
  v_admin     uuid;
  v_admin_blk uuid;
  v_adv       uuid;
  v_adv_blk   uuid;
  v_lead      uuid;
  v_veh       uuid;
  v_pend      uuid;
  v_conf      uuid;
  v_legacy    uuid;
  v_bw        uuid;
  v_twice     uuid;
  v_noses     uuid;
  v_nopend    uuid;
  v_nos_a     jsonb;
  v_nos_b     jsonb;
  v_nos_c     jsonb;
  v_before    numeric;
  v_first     bigint;
  v_second    bigint;
  v_out       jsonb := '{}'::jsonb;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by email limit 1;
  select id into v_admin from public.profiles
   where role = 'admin' and is_active and not is_blocked order by email limit 1;
  select id into v_admin_blk from public.profiles
   where role = 'admin' and is_active and not is_blocked and id <> v_admin order by email limit 1;
  select id into v_adv from public.profiles
   where role = 'advisor' and is_active and not is_blocked order by email limit 1;
  select id into v_adv_blk from public.profiles
   where role = 'advisor' and is_blocked order by email limit 1;
  if v_owner is null or v_admin is null or v_admin_blk is null or v_adv is null or v_adv_blk is null then
    raise exception 'La sonda de confirmación de pagos necesita en el seed un owner, dos admins, un asesor activo y uno bloqueado.';
  end if;

  insert into _who values (v_owner, 'owner'), (v_admin, 'admin');

  update public.profiles set is_blocked = true, blocked_at = now(), blocked_by = v_owner
   where id = v_admin_blk;

  insert into public.leads (full_name, primary_phone, created_by)
  values ('Sonda confirmación cliente', '+59170000072', v_adv) returning id into v_lead;
  insert into public.vehicles (lot, name, created_by, current_lead_id)
  values ('SONDA-CONF', 'Sonda confirmación', v_owner, v_lead) returning id into v_veh;

  -- Sin sesión (superusuario): el pendiente, uno confirmado por el owner con su fecha de 2000, y un
  -- pago «viejo» confirmado SIN autor, armado con el trigger apagado (así eran los de antes).
  insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by)
  values (v_veh, v_lead, 'Sonda conf pendiente', 200, false, v_owner) returning id into v_pend;
  insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, confirmed_by, confirmed_at, created_by)
  values (v_veh, v_lead, 'Sonda conf confirmado', 50, true, v_owner, '2000-06-01 00:00:00+00', v_owner) returning id into v_conf;
  alter table public.vehicle_payments disable trigger trg_vehicle_payments_confirmation;
  insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by)
  values (v_veh, v_lead, 'Sonda conf viejo', 70, true, v_owner) returning id into v_legacy;
  alter table public.vehicle_payments enable trigger trg_vehicle_payments_confirmation;

  v_out := v_out || jsonb_build_object('premise', jsonb_build_object(
    'advisorSeesPayment', pg_temp.n_as(v_adv, format(
      'select count(*) from public.vehicle_payments where id = %L', v_pend)) = 1,
    'blockedAdminIsBlocked', (select is_blocked from public.profiles where id = v_admin_blk),
    'blockedAdvisorIsBlocked', (select is_blocked from public.profiles where id = v_adv_blk),
    'legacyHasNoAuthor', (select is_confirmed and confirmed_by is null and confirmed_at is null
                            from public.vehicle_payments where id = v_legacy)));

  v_out := v_out || jsonb_build_object(
    'owner',          pg_temp.cases(v_owner,     v_veh, v_lead, v_pend, v_conf, v_legacy, v_admin),
    'admin',          pg_temp.cases(v_admin,     v_veh, v_lead, v_pend, v_conf, v_legacy, v_owner),
    'blockedAdmin',   pg_temp.cases(v_admin_blk, v_veh, v_lead, v_pend, v_conf, v_legacy, v_owner),
    'advisor',        pg_temp.cases(v_adv,       v_veh, v_lead, v_pend, v_conf, v_legacy, v_owner),
    'blockedAdvisor', pg_temp.cases(v_adv_blk,   v_veh, v_lead, v_pend, v_conf, v_legacy, v_owner),
    'anon',           pg_temp.cases(null,        v_veh, v_lead, v_pend, v_conf, v_legacy, v_owner));

  -- Sin sesión: lo escrito se respeta y sólo se completan los nulos.
  insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by)
  values (v_veh, v_lead, 'Sonda conf sin sesión', 10, true, v_owner) returning id into v_noses;
  insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, confirmed_by, confirmed_at, created_by)
  values (v_veh, v_lead, 'Sonda conf pendiente con sello', 10, false, v_owner, now(), v_owner) returning id into v_nopend;
  v_nos_a := pg_temp.stamp(format('id = %L', v_noses));
  v_nos_b := pg_temp.stamp(format('id = %L', v_conf));
  v_nos_c := pg_temp.stamp(format('id = %L', v_nopend));
  update public.vehicle_payments set is_confirmed = false where id = v_conf;
  v_out := v_out || jsonb_build_object('noSession', jsonb_build_object(
    'insertWithoutAuthor', v_nos_a,
    'insertWithAuthor', v_nos_b,
    'insertPendingWithStamp', v_nos_c,
    'unconfirmClears', pg_temp.stamp(format('id = %L', v_conf))));

  -- Confirmar dos veces, como lo hace la action: el segundo UPDATE no toca nada y no audita.
  insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by)
  values (v_veh, v_lead, 'Sonda conf dos veces', 30, false, v_owner) returning id into v_twice;
  v_first := pg_temp.keep_as(v_admin, format(
    'update public.vehicle_payments set is_confirmed = true where id = %L and is_confirmed = false', v_twice));
  v_second := pg_temp.keep_as(v_owner, format(
    'update public.vehicle_payments set is_confirmed = true where id = %L and is_confirmed = false', v_twice));
  v_out := v_out || jsonb_build_object('twice', jsonb_build_object(
    'firstRows', v_first,
    'secondRows', v_second,
    'stampAfter', pg_temp.stamp(format('id = %L', v_twice)),
    'updatedAudits', (select count(*) from public.audit_logs
                       where target_id = v_twice and action = 'vehicle_payment_updated')));

  -- La auditoría de esa confirmación (la del admin) y la chapería: presupuesto USD 1.000, un pago de
  -- chapería de USD 300 que el admin confirma.
  insert into public.vehicle_bodywork (vehicle_id, budget_amount, budget_currency)
  values (v_veh, 1000, 'USD');
  insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by, purpose)
  values (v_veh, v_lead, 'Sonda conf chapería', 300, false, v_owner, 'bodywork') returning id into v_bw;
  select paid_pct into v_before from public._vehicle_bodywork_truth(v_veh);
  perform pg_temp.keep_as(v_admin, format(
    'update public.vehicle_payments set is_confirmed = true where id = %L', v_bw));

  v_out := v_out || jsonb_build_object(
    'audit', (select jsonb_build_object(
        'actor', (select w.label from _who w where w.id = a.actor_id),
        'oldIsConfirmed', a.old_data->>'is_confirmed',
        'newIsConfirmed', a.new_data->>'is_confirmed',
        'newConfirmedBy', (select w.label from _who w where w.id = (a.new_data->>'confirmed_by')::uuid))
       from public.audit_logs a
      where a.target_id = v_bw and a.action = 'vehicle_payment_updated'),
    'bodywork', jsonb_build_object(
      'paidPctBefore', v_before,
      'paidPctAfter', (select paid_pct from public._vehicle_bodywork_truth(v_veh))),
    'functionExecute', jsonb_build_object(
      'anon', has_function_privilege('anon', 'public.stamp_vehicle_payment_confirmation()', 'EXECUTE'),
      'authenticated', has_function_privilege('authenticated', 'public.stamp_vehicle_payment_confirmation()', 'EXECUTE'),
      'serviceRole', has_function_privilege('service_role', 'public.stamp_vehicle_payment_confirmation()', 'EXECUTE')));

  insert into _sonda_pagos_conf (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_pagos_conf;

rollback;
`
}

export function parsePagosConfirmacionProbe(
  raw: string,
): PagosConfirmacionProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de confirmación de pagos (20261008190000) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as PagosConfirmacionProbeSnapshot
}
