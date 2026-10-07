/**
 * Sonda de COMPORTAMIENTO del bloque «Embarque» del portal del cliente (H19, migración
 * 20261005210000, docs/DECISIONES.md 2026-10-05). Corre dentro de un `BEGIN … ROLLBACK` desde
 * `pnpm gen:sql-snapshot`, como `postgres`, y al snapshot llegan textos, booleanos y DÍAS RELATIVOS
 * a hoy en Bolivia (nunca uuids ni marcas de tiempo).
 *
 * QUÉ FIJA
 *
 *   · ANTES Y DESPUÉS EN LOS TRES CASOS DE LA AUDITORÍA. «Antes» es la subconsulta de 20260912190000
 *     sobre el embarque congelado, evaluada acá en línea; «después» es `web.portal_snapshot` de hoy.
 *     Cada bloque se reduce a la frase que arma el sitio (`bloque-embarque-aduana.tsx`): `llego`,
 *     `salio_eta`, `eta`, `en_transito`, `preparacion`, o `null` sin bloque.
 *       1. Congelado `in_transit`: `frozenArrived` (ya entró a la fase de llegada) y `frozenEdited`
 *          (su llegada estimada se cambió desde el grupo después del congelamiento).
 *       2. `removedFromGroup`: estaba en el embarque congelado y le vaciaron la referencia.
 *       3. Entrado después: `enteredAfter` (con fechas) y `enteredNoDates` (sólo la referencia).
 *     Y los dos que el dueño decidió esconder: `passed` (está más adelante sin haber pisado la fase de
 *     llegada) y `ended` (terminó en una fase final sin pisarla).
 *   · SIN REGLA. Los mismos vehículos con la regla vacía: nadie «llegó».
 *   · NADA NUEVO. Las claves de cada vehículo y de cada bloque `embarque`, sobre TODOS los leads del
 *     seed y los de la sonda, son exactamente las de antes.
 *   · LA REGLA. `set_flow_client_arrival`: la puerta (clave, flujo, fase activa, PT409, idempotente,
 *     auditoría por nombre) y que jubilar la fase la vacía y lo audita.
 */

/** Un bloque `embarque` reducido a lo que el sitio muestra, en días desde hoy (Bolivia). */
export interface PortalEmbarqueBlock {
  frase: 'llego' | 'salio_eta' | 'eta' | 'en_transito' | 'preparacion'
  estado: string
  zarpe: number | null
  eta: number | null
  arribo: number | null
}

export type PortalEmbarqueCase =
  | 'frozenArrived'
  | 'frozenEdited'
  | 'removedFromGroup'
  | 'enteredAfter'
  | 'enteredNoDates'
  | 'passed'
  | 'ended'

interface RunResult {
  sqlstate: string | null
  message: string | null
  read: Record<string, unknown> | null
}

export interface PortalEmbarqueProbeSnapshot {
  cases: Record<
    PortalEmbarqueCase,
    {
      before: PortalEmbarqueBlock | null
      after: PortalEmbarqueBlock | null
      afterNoRule: PortalEmbarqueBlock | null
    }
  >
  /** Unión de las claves de cada vehículo del portal, antes de la sonda (todo el seed) y con ella. */
  vehicleKeys: string[]
  /** Unión de las claves de cada bloque `embarque` no nulo. */
  embarqueKeys: string[]
  rule: {
    advisorNoKey: RunResult
    china: RunResult
    retiredState: RunResult
    missingState: RunResult
    staleExpected: RunResult
    /** Elegir la misma fase otra vez: sin error y sin otra fila de auditoría. */
    idempotent: RunResult
    /** La fila que dejó `set_flow_client_arrival` al elegir la fase. */
    setAudit: {
      action: string
      oldEmpty: boolean
      newNamesPhase: boolean
    } | null
    /** Jubilar la fase de llegada: la regla queda vacía y se audita. */
    retire: { cleared: boolean; audited: boolean }
    acl: { anon: boolean; authenticated: boolean }
  }
}

export function portalEmbarqueProbeSql(): string {
  return `
begin;

create temp table _sonda_portal (payload jsonb) on commit drop;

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

-- Un bloque del portal (el viejo, con timestamptz; o el nuevo, con fechas) reducido a la frase que
-- arma el sitio y a días relativos a hoy en Bolivia.
create function pg_temp.dia(p jsonb, p_today date) returns integer
language sql immutable as $f$
  select case
           when p is null or p = 'null'::jsonb then null
           when (p #>> '{}') ~ 'T' then (((p #>> '{}')::timestamptz at time zone 'America/La_Paz')::date - p_today)
           else ((p #>> '{}')::date - p_today)
         end
$f$;

create function pg_temp.bloque(p jsonb, p_today date) returns jsonb
language sql immutable as $f$
  select case
           when p is null or p = 'null'::jsonb then null
           else jsonb_build_object(
                  'frase', case
                             when coalesce(p ->> 'arribo', '') <> '' then 'llego'
                             when coalesce(p ->> 'eta', '') <> '' and coalesce(p ->> 'zarpe', '') <> '' then 'salio_eta'
                             when coalesce(p ->> 'eta', '') <> '' then 'eta'
                             when coalesce(p ->> 'zarpe', '') <> '' then 'en_transito'
                             else 'preparacion'
                           end,
                  'estado', p ->> 'estado',
                  'zarpe',  pg_temp.dia(p -> 'zarpe', p_today),
                  'eta',    pg_temp.dia(p -> 'eta', p_today),
                  'arribo', pg_temp.dia(p -> 'arribo', p_today))
         end
$f$;

do $sonda$
declare
  v_tag      constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 8);
  v_today    constant date := (now() at time zone 'America/La_Paz')::date;
  v_owner    uuid;
  v_adv      uuid;
  v_lead     uuid;
  v_initial  uuid;
  v_q        uuid;
  v_q_name   text;
  v_later    uuid;
  v_final    uuid;
  v_retired  uuid;
  v_ship     uuid;
  v_key      text;
  v_state    uuid;
  v_veh      uuid;
  v_vehs     jsonb := '{}'::jsonb;
  v_keys_seed jsonb;
  v_before   jsonb := '{}'::jsonb;
  v_snap     jsonb;
  v_after    jsonb := '{}'::jsonb;
  v_no_rule  jsonb := '{}'::jsonb;
  v_cases    jsonb := '{}'::jsonb;
  v_rule     jsonb;
  v_audits   integer;
  v_set_audit jsonb;
  v_updated  timestamptz;
begin
  select id into v_owner from public.profiles where role = 'owner' and is_active and not is_blocked limit 1;
  select id into v_adv from public.profiles where role = 'advisor' and is_active and not is_blocked order by email limit 1;
  select id into v_initial from public.vehicle_states where is_initial and is_active order by sort_order limit 1;
  -- La fase de llegada: una de logística, activa, no final ni inicial, con fases después.
  select id, name into v_q, v_q_name from public.vehicle_states
   where is_logistics_phase and is_active and not is_final and not is_initial
   order by sort_order, id offset 3 limit 1;
  select id into v_later from public.vehicle_states
   where is_active and not is_final and sort_order > (select sort_order from public.vehicle_states where id = v_q)
   order by sort_order, id limit 1;
  select id into v_final from public.vehicle_states where is_active and is_final order by sort_order desc, id limit 1;
  select id into v_retired from public.vehicle_states where not is_active order by sort_order, id limit 1;
  -- La configuración de producción no tiene ninguna fase jubilada: se fabrica una (la sonda
  -- corre en BEGIN … ROLLBACK).
  if v_retired is null and v_owner is not null then
    insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_active)
    values ('Sonda jubilada ' || v_tag, '{owner,admin}', v_owner, 9990, false) returning id into v_retired;
  end if;
  if v_owner is null or v_adv is null or v_initial is null or v_q is null or v_later is null
     or v_final is null or v_retired is null then
    raise exception 'La sonda del portal necesita un owner, un asesor, una fase inicial, cuatro de logística, una posterior, una final y una jubilada en el seed.';
  end if;

  -- Los vehículos «enteredAfter»/«enteredNoDates» nacen en la fase inicial CON referencia de
  -- embarque. Con la config de producción esa fase no deja asignar contenedor
  -- (vehicle_container_window): se le abre la ventana acá, dentro del ROLLBACK de la sonda.
  update public.vehicle_states set allows_container_assignment = true where id = v_initial;

  -- Las claves del portal en todo el seed, ANTES de sembrar nada.
  select jsonb_build_object(
           'veh', coalesce(jsonb_agg(distinct k.key), '[]'::jsonb),
           'emb', coalesce((select jsonb_agg(distinct e.key)
                              from public.leads l2,
                                   jsonb_array_elements(web.portal_snapshot(l2.id) -> 'vehiculos') v2,
                                   jsonb_object_keys(case when jsonb_typeof(v2 -> 'embarque') = 'object'
                                                          then v2 -> 'embarque' else '{}'::jsonb end) e(key)
                             where l2.deleted_at is null), '[]'::jsonb))
    into v_keys_seed
    from public.leads l,
         jsonb_array_elements(web.portal_snapshot(l.id) -> 'vehiculos') v,
         jsonb_object_keys(v) k(key)
   where l.deleted_at is null;

  insert into public.leads (full_name, primary_phone, created_by)
  values ('Sonda portal ' || v_tag, '+5917' || substr(v_tag, 1, 7), v_owner)
  returning id into v_lead;

  -- El embarque congelado: en tránsito, salió hace 20 días, llegada estimada hace 2, sin arribo.
  insert into public.shipments (reference, status, departure_at, eta, created_by)
  values ('SONDA-PORTAL-' || v_tag, 'in_transit',
          (v_today - 20)::timestamp at time zone 'America/La_Paz',
          (v_today - 2)::timestamp at time zone 'America/La_Paz', v_owner)
  returning id into v_ship;

  foreach v_key in array array['frozenArrived', 'frozenEdited', 'removedFromGroup', 'enteredAfter',
                               'enteredNoDates', 'passed', 'ended'] loop
    v_state := case v_key
                 when 'frozenArrived' then v_later
                 when 'passed'        then v_later
                 when 'ended'         then v_final
                 else v_initial
               end;
    insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id, current_lead_id)
    values ('SONDAPORTAL' || v_tag || v_key, 'SondaPortal ' || v_key, 'Sonda', 'Portal',
            v_owner, v_owner, v_state, v_lead)
    returning id into v_veh;
    v_vehs := v_vehs || jsonb_build_object(v_key, v_veh);

    if v_key in ('frozenArrived', 'frozenEdited', 'removedFromGroup') then
      insert into public.shipment_vehicles (shipment_id, vehicle_id, added_by) values (v_ship, v_veh, v_owner);
    end if;

    -- El transporte del vehículo, como lo deja el modelo nuevo.
    insert into public.vehicle_transport (vehicle_id, booking_reference, departed_at, eta)
    values (v_veh,
            case v_key
              when 'removedFromGroup' then null                       -- lo sacaron del grupo
              when 'enteredAfter'     then 'SONDA-NUEVO-' || v_tag
              when 'enteredNoDates'   then 'SONDA-NUEVO-' || v_tag
              else 'SONDA-PORTAL-' || v_tag
            end,
            case v_key
              when 'enteredAfter'   then v_today + 3
              when 'enteredNoDates' then null
              else v_today - 20
            end,
            case v_key
              when 'frozenEdited'   then v_today + 5                  -- editada desde el grupo
              when 'enteredAfter'   then v_today + 30
              when 'enteredNoDates' then null
              else v_today - 2
            end);

    -- frozenArrived entró a la fase de llegada hace 3 días y a la siguiente ayer.
    if v_key = 'frozenArrived' then
      insert into public.vehicle_state_history (vehicle_id, from_state_id, to_state_id, changed_at)
      values (v_veh, v_initial, v_q, now() - interval '3 days'),
             (v_veh, v_q, v_later, now() - interval '1 day');
    end if;

    -- Antes: la subconsulta de 20260912190000, sobre el embarque congelado.
    v_before := v_before || jsonb_build_object(v_key, pg_temp.bloque((
      select jsonb_build_object(
               'estado', sh.status,
               'zarpe', sh.departure_at, 'eta', sh.eta, 'arribo', sh.arrived_at)
        from public.shipment_vehicles sv
        join public.shipments sh on sh.id = sv.shipment_id
       where sv.vehicle_id = v_veh and sv.removed_at is null
       order by sh.created_at desc limit 1), v_today));
  end loop;

  -- La regla, elegida por el dueño por su única puerta.
  delete from public.flow_settings where flow_key = 'usa';
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.set_flow_client_arrival('usa', v_q);
  reset role;
  perform set_config('request.jwt.claims', '', true);
  select jsonb_build_object(
           'action', a.action::text,
           'oldEmpty', a.old_data ? 'client_arrival' and (a.old_data -> 'client_arrival') = 'null'::jsonb,
           'newNamesPhase', a.new_data ->> 'client_arrival' = v_q_name)
    into v_set_audit
    from public.audit_logs a
   where a.target_table = 'flow_settings' and a.actor_id = v_owner and a.new_data ? 'client_arrival'
   order by a.id desc limit 1;

  v_snap := web.portal_snapshot(v_lead);
  for v_key in select jsonb_object_keys(v_vehs) loop
    v_after := v_after || jsonb_build_object(v_key, pg_temp.bloque((
      select v -> 'embarque' from jsonb_array_elements(v_snap -> 'vehiculos') v
       where v ->> 'id' = v_vehs ->> v_key), v_today));
  end loop;

  -- Las claves con los vehículos de la sonda adentro.
  v_keys_seed := jsonb_build_object(
    'veh', (select jsonb_agg(distinct k) from (
              select jsonb_array_elements_text(v_keys_seed -> 'veh') k
              union select jsonb_object_keys(v) from jsonb_array_elements(v_snap -> 'vehiculos') v) x),
    'emb', (select jsonb_agg(distinct k) from (
              select jsonb_array_elements_text(v_keys_seed -> 'emb') k
              union select jsonb_object_keys(v -> 'embarque') from jsonb_array_elements(v_snap -> 'vehiculos') v
                     where jsonb_typeof(v -> 'embarque') = 'object') x));

  -- La puerta de la regla (cada llamada se deshace sola).
  select count(*) into v_audits from public.audit_logs where target_table = 'flow_settings';
  select updated_at into v_updated from public.flow_settings where flow_key = 'usa';
  v_rule := jsonb_build_object(
    'advisorNoKey', pg_temp.run_as(v_adv, format($q$select public.set_flow_client_arrival('usa', %L)$q$, v_later)),
    'china', pg_temp.run_as(v_owner, format($q$select public.set_flow_client_arrival('china', %L)$q$, v_later)),
    'retiredState', pg_temp.run_as(v_owner, format($q$select public.set_flow_client_arrival('usa', %L)$q$, v_retired)),
    'missingState', pg_temp.run_as(v_owner, $q$select public.set_flow_client_arrival('usa', '00000000-0000-0000-0000-000000000000')$q$),
    'staleExpected', pg_temp.run_as(v_owner, format($q$select public.set_flow_client_arrival('usa', %L, %L)$q$, v_later, v_updated - interval '1 second')),
    'idempotent', pg_temp.run_as(v_owner,
      format($q$select public.set_flow_client_arrival('usa', %L, %L)$q$, v_q, v_updated),
      format($q$select jsonb_build_object('newAudits', (select count(*) from public.audit_logs where target_table = 'flow_settings') - %s)$q$, v_audits)),
    'setAudit', v_set_audit,
    'acl', jsonb_build_object(
      'anon', has_function_privilege('anon', 'public.set_flow_client_arrival(text, uuid, timestamptz)', 'execute'),
      'authenticated', has_function_privilege('authenticated', 'public.set_flow_client_arrival(text, uuid, timestamptz)', 'execute')));

  -- Sin regla: nadie llegó.
  update public.flow_settings set client_arrival_state_id = null where flow_key = 'usa';
  v_snap := web.portal_snapshot(v_lead);
  for v_key in select jsonb_object_keys(v_vehs) loop
    v_no_rule := v_no_rule || jsonb_build_object(v_key, pg_temp.bloque((
      select v -> 'embarque' from jsonb_array_elements(v_snap -> 'vehiculos') v
       where v ->> 'id' = v_vehs ->> v_key), v_today));
  end loop;

  -- Jubilar la fase de llegada vacía la regla y lo audita.
  update public.flow_settings set client_arrival_state_id = v_q where flow_key = 'usa';
  select count(*) into v_audits from public.audit_logs where target_table = 'flow_settings';
  update public.vehicle_states set is_active = false where id = v_q;
  v_rule := v_rule || jsonb_build_object('retire', jsonb_build_object(
    'cleared', (select client_arrival_state_id is null from public.flow_settings where flow_key = 'usa'),
    'audited', (select count(*) from public.audit_logs a
                 where a.target_table = 'flow_settings' and a.new_data ? 'client_arrival'
                   and (a.new_data -> 'client_arrival') = 'null'::jsonb
                   and a.old_data ->> 'client_arrival' = v_q_name) = 1
               and (select count(*) from public.audit_logs where target_table = 'flow_settings') = v_audits + 1));

  for v_key in select jsonb_object_keys(v_vehs) loop
    v_cases := v_cases || jsonb_build_object(v_key, jsonb_build_object(
      'before', v_before -> v_key, 'after', v_after -> v_key, 'afterNoRule', v_no_rule -> v_key));
  end loop;

  insert into _sonda_portal (payload) values (jsonb_build_object(
    'cases', v_cases,
    'vehicleKeys', (select jsonb_agg(k order by k) from jsonb_array_elements_text(v_keys_seed -> 'veh') k),
    'embarqueKeys', (select jsonb_agg(k order by k) from jsonb_array_elements_text(v_keys_seed -> 'emb') k),
    'rule', v_rule));
end
$sonda$;

select payload::text from _sonda_portal;

rollback;
`
}

export function parsePortalEmbarqueProbe(
  raw: string,
): PortalEmbarqueProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda del bloque «Embarque» del portal no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as PortalEmbarqueProbeSnapshot
}
