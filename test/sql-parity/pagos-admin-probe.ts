/**
 * Sonda de COMPORTAMIENTO de quién escribe pagos de vehículo
 * (20261008180000_pagos_admin.sql; docs/DECISIONES.md, 2026-10-08: decisión del
 * dueño). Corre dentro de un `BEGIN … ROLLBACK` desde `pnpm gen:sql-snapshot` y
 * al snapshot llegan SQLSTATE y cantidad de filas (fixtures de nombre fijo, nunca
 * uuids ni marcas de tiempo).
 *
 * LA REGLA. Registran y editan pagos el owner y el admin no bloqueado; eliminar
 * (DELETE, o dejar `deleted_at` puesto con un UPDATE) sólo el owner. Nadie
 * registra un pago a nombre de otro. El resto de los roles, el bloqueado y anon,
 * como antes: nada.
 *
 * ACTORES. owner, admin, `blockedAdmin` (el segundo admin del seed, bloqueado acá
 * adentro), `advisor` (un asesor que VE el pago: es el asesor del lead; así un
 * UPDATE/DELETE en 0 filas significa «no lo deja la política de escribir», no
 * «no lo ve»), `blockedAdvisor` (el bloqueado del seed) y anon.
 *
 * Cada caso corre como el actor (`set local role authenticated` + `sub`, lo que
 * hace PostgREST) y se deshace solo; `rows` es la cantidad de filas que tocó.
 *
 *   insert          alta a su nombre, de chapería y confirmada
 *   insertAsOther   alta con created_by del owner (o del admin, si es el owner)
 *   updatePurpose   marcar como chapería un pago que ya existía
 *   updateConfirm   confirmarlo (is_confirmed, confirmed_by, confirmed_at)
 *   softDelete      UPDATE … SET deleted_at = now() WHERE id = …: lo frena «leer» (la fila nueva
 *                   tiene que seguir visible), para todos, desde antes de 20261008180000
 *   softDeleteAll   el mismo UPDATE SIN WHERE (un PATCH sin filtro): no lee, así que sólo
 *                   mira la política de UPDATE. Es el caso que cierra la guarda `deleted_at IS
 *                   NULL` de la rama del admin. `touched` en vez de `rows`: cuántas toca depende
 *                   de cuántos pagos trae el seed
 *   delete          DELETE
 *
 *   reads           cuántos pagos vivos del vehículo lee cada uno (el admin, todos)
 *   audit           el autor de log_payment_changes en el alta y en la edición del admin
 *   bodywork        el % pagado de la chapería antes y después del pago del admin
 */

export interface PaymentWriteOutcome {
  /** `null` = la sentencia terminó sin error. */
  sqlstate: string | null
  /** Filas tocadas; `null` si hubo error. */
  rows: number | null
}

export interface PaymentWriteCases {
  insert: PaymentWriteOutcome
  insertAsOther: PaymentWriteOutcome
  updatePurpose: PaymentWriteOutcome
  updateConfirm: PaymentWriteOutcome
  softDelete: PaymentWriteOutcome
  /** `touched` = tocó al menos una fila (sin error y sin que USING las escondiera todas). */
  softDeleteAll: { sqlstate: string | null; touched: boolean }
  delete: PaymentWriteOutcome
}

export interface PagosAdminProbeSnapshot {
  /** Las premisas: el asesor ve el pago (sus 0 filas son de escribir, no de leer); los bloqueados lo están. */
  premise: {
    advisorSeesPayment: boolean
    blockedAdminIsAdmin: boolean
    blockedAdminIsBlocked: boolean
    blockedAdvisorIsBlocked: boolean
  }
  owner: PaymentWriteCases
  admin: PaymentWriteCases
  blockedAdmin: PaymentWriteCases
  advisor: PaymentWriteCases
  blockedAdvisor: PaymentWriteCases
  anon: PaymentWriteCases
  /** Pagos vivos del vehículo de la sonda (hay 2) que lee cada actor. */
  reads: {
    total: number
    owner: number
    admin: number
    advisor: number
  }
  /** Quién figura como autor en audit_logs cuando el admin registra y edita. */
  audit: {
    createdActor: string | null
    updatedActor: string | null
  }
  /** `_vehicle_bodywork_truth` con presupuesto USD 1.000, antes y después del pago de chapería del admin. */
  bodywork: {
    paidPctBefore: number | null
    paidPctAfter: number | null
  }
}

export function pagosAdminProbeSql(): string {
  return `
begin;

create temp table _sonda_pagos_admin (payload jsonb) on commit drop;

-- Corre p_sql como p_uid (o como anon si p_uid es null) y lo deshace. Devuelve {sqlstate, rows}.
create function pg_temp.as_user(p_uid uuid, p_sql text) returns jsonb
language plpgsql as $f$
declare
  v_state text;
  v_rows  bigint;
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
    raise exception 'sonda rollback' using errcode = 'RB000';
  exception
    when sqlstate 'RB000' then null;
    when others then
      v_state := sqlstate;
      v_rows  := null;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return jsonb_build_object('sqlstate', v_state, 'rows', v_rows);
end
$f$;

-- Lo mismo, pero sin deshacer (para mirar la auditoría y la chapería después).
create function pg_temp.keep_as(p_uid uuid, p_sql text) returns void
language plpgsql as $f$
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  execute p_sql;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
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

-- Los seis casos de escritura de un actor sobre el pago p_pay del vehículo p_veh. p_other es el
-- created_by ajeno del alta «a nombre de otro».
create function pg_temp.cases(p_uid uuid, p_veh uuid, p_lead uuid, p_pay uuid, p_other uuid) returns jsonb
language plpgsql as $f$
declare
  v_me text := coalesce(quote_literal(p_uid::text) || '::uuid', 'null');
begin
  return jsonb_build_object(
    'insert', pg_temp.as_user(p_uid, format(
      'insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by, purpose)
       values (%L, %L, %L, 100, true, %s, %L)', p_veh, p_lead, 'Sonda pagos alta', v_me, 'bodywork')),
    'insertAsOther', pg_temp.as_user(p_uid, format(
      'insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by)
       values (%L, %L, %L, 100, true, %L)', p_veh, p_lead, 'Sonda pagos ajeno', p_other)),
    'updatePurpose', pg_temp.as_user(p_uid, format(
      'update public.vehicle_payments set purpose = %L where id = %L', 'bodywork', p_pay)),
    'updateConfirm', pg_temp.as_user(p_uid, format(
      'update public.vehicle_payments set is_confirmed = true, confirmed_by = %s, confirmed_at = now() where id = %L',
      v_me, p_pay)),
    'softDelete', pg_temp.as_user(p_uid, format(
      'update public.vehicle_payments set deleted_at = now() where id = %L', p_pay)),
    'softDeleteAll', (select jsonb_build_object(
        'sqlstate', r->'sqlstate', 'touched', coalesce((r->>'rows')::bigint > 0, false))
      from (select pg_temp.as_user(p_uid, 'update public.vehicle_payments set deleted_at = now()') as r) x),
    'delete', pg_temp.as_user(p_uid, format(
      'delete from public.vehicle_payments where id = %L', p_pay)));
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
  v_pay       uuid;
  v_new       uuid;
  v_before    numeric;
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
    raise exception 'La sonda de pagos necesita en el seed un owner, dos admins, un asesor activo y uno bloqueado.';
  end if;

  -- El segundo admin, bloqueado (sólo dentro de esta transacción).
  update public.profiles set is_blocked = true, blocked_at = now(), blocked_by = v_owner
   where id = v_admin_blk;

  -- Un lead del asesor (el trigger lo deja como su asesor: ve los pagos de ese lead), un vehículo y
  -- un pago del vehículo cargado por el owner, sin confirmar y no de chapería.
  insert into public.leads (full_name, primary_phone, created_by)
  values ('Sonda pagos cliente', '+59170000071', v_adv) returning id into v_lead;
  insert into public.vehicles (lot, name, created_by, current_lead_id)
  values ('SONDA-PAGOS', 'Sonda pagos', v_owner, v_lead) returning id into v_veh;
  insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by)
  values (v_veh, v_lead, 'Sonda pagos de antes', 200, false, v_owner) returning id into v_pay;
  insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by)
  values (v_veh, v_lead, 'Sonda pagos otro', 50, true, v_owner);

  v_out := v_out || jsonb_build_object('premise', jsonb_build_object(
    'advisorSeesPayment', pg_temp.n_as(v_adv, format(
      'select count(*) from public.vehicle_payments where id = %L', v_pay)) = 1,
    'blockedAdminIsAdmin', (select role = 'admin' from public.profiles where id = v_admin_blk),
    'blockedAdminIsBlocked', (select is_blocked from public.profiles where id = v_admin_blk),
    'blockedAdvisorIsBlocked', (select is_blocked from public.profiles where id = v_adv_blk)));

  v_out := v_out || jsonb_build_object(
    'owner',          pg_temp.cases(v_owner,     v_veh, v_lead, v_pay, v_admin),
    'admin',          pg_temp.cases(v_admin,     v_veh, v_lead, v_pay, v_owner),
    'blockedAdmin',   pg_temp.cases(v_admin_blk, v_veh, v_lead, v_pay, v_owner),
    'advisor',        pg_temp.cases(v_adv,       v_veh, v_lead, v_pay, v_owner),
    'blockedAdvisor', pg_temp.cases(v_adv_blk,   v_veh, v_lead, v_pay, v_owner),
    'anon',           pg_temp.cases(null,        v_veh, v_lead, v_pay, v_owner));

  v_out := v_out || jsonb_build_object('reads', jsonb_build_object(
    'total',   (select count(*) from public.vehicle_payments where vehicle_id = v_veh and deleted_at is null),
    'owner',   pg_temp.n_as(v_owner, format('select count(*) from public.vehicle_payments where vehicle_id = %L', v_veh)),
    'admin',   pg_temp.n_as(v_admin, format('select count(*) from public.vehicle_payments where vehicle_id = %L', v_veh)),
    'advisor', pg_temp.n_as(v_adv,   format('select count(*) from public.vehicle_payments where vehicle_id = %L', v_veh))));

  -- La chapería: presupuesto USD 1.000; el admin registra USD 300 de chapería confirmados y marca
  -- (y confirma) el pago de antes. Las dos escrituras quedan, para leer la auditoría y el %.
  insert into public.vehicle_bodywork (vehicle_id, budget_amount, budget_currency)
  values (v_veh, 1000, 'USD');
  select paid_pct into v_before from public._vehicle_bodywork_truth(v_veh);

  perform pg_temp.keep_as(v_admin, format(
    'insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by, purpose)
     values (%L, %L, %L, 300, true, %L, %L)', v_veh, v_lead, 'Sonda pagos chapería', v_admin, 'bodywork'));
  select id into v_new from public.vehicle_payments where vehicle_id = v_veh and concept = 'Sonda pagos chapería';
  perform pg_temp.keep_as(v_admin, format(
    'update public.vehicle_payments set purpose = %L, is_confirmed = true where id = %L', 'bodywork', v_pay));

  v_out := v_out || jsonb_build_object(
    'audit', jsonb_build_object(
      'createdActor', (select case a.actor_id when v_admin then 'admin' when v_owner then 'owner' else 'otro' end
                         from public.audit_logs a
                        where a.target_id = v_new and a.action = 'vehicle_payment_created'),
      'updatedActor', (select case a.actor_id when v_admin then 'admin' when v_owner then 'owner' else 'otro' end
                         from public.audit_logs a
                        where a.target_id = v_pay and a.action = 'vehicle_payment_updated')),
    'bodywork', jsonb_build_object(
      'paidPctBefore', v_before,
      'paidPctAfter', (select paid_pct from public._vehicle_bodywork_truth(v_veh))));

  insert into _sonda_pagos_admin (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_pagos_admin;

rollback;
`
}

export function parsePagosAdminProbe(raw: string): PagosAdminProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de pagos del admin (20261008180000) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as PagosAdminProbeSnapshot
}
