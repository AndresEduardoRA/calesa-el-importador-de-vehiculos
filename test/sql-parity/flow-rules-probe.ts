import { demoPhaseGraphSql } from './demo-phase-graph'

/**
 * Sonda de COMPORTAMIENTO de las reglas de un flujo (F1 de
 * `docs/DECISIONES.md` › «Flujos por origen», migración 20261003140000): `flow_settings`,
 * `_flow_supports`, `_flow_rule_default`, `flow_rule_enabled`,
 * `flow_stale_threshold`, `set_flow_rule`, el trigger de `vehicle_states` y el
 * cron `notify_stalled_logistics_vehicles`. Corre dentro de un `BEGIN … ROLLBACK`
 * desde `pnpm gen:sql-snapshot`; al snapshot llegan SQLSTATE, mensajes y lo que se
 * lee de vuelta (nunca uuids ni marcas de tiempo).
 *
 * QUÉ FIJA
 *
 *   · LAS TRES TABLAS DE VERDAD. Qué reglas soporta cada flujo (`support`), con
 *     qué valor nacen (`defaults`) y cuáles valen sin fila (`enabledNoRow`): el
 *     espejo de TypeScript (`FLOW_SUPPORT`, `FLOW_RULE_DEFAULTS`,
 *     `resolveFlowRules`) tiene que dar lo mismo.
 *   · EL UMBRAL DE DEMORA EFECTIVO. `flow_stale_threshold` sobre la tabla de casos
 *     (regla encendida/apagada × valor por defecto × umbral propio nulo, 0 y 7):
 *     `effectiveStaleThreshold` tiene que dar lo mismo con la misma tabla.
 *   · EL CRON NO CAMBIÓ DE CONDUCTA. Con `flow_settings` vacía, el cron toma
 *     EXACTAMENTE los vehículos que tomaba antes de F1 (el `coalesce` viejo,
 *     reescrito acá), con el valor por defecto de la semilla, uno muy bajo y
 *     umbrales propios (uno en 0, uno alto). Con la demora apagada no notifica a
 *     nadie.
 *   · `set_flow_rule`: sin la clave 42501 (también China: un asesor sin
 *     flows.china.write), regla o flujo inexistente 22023, regla no soportada 22023,
 *     idempotente (no escribe ni audita), apagar con marcas 23514 nombrándolas,
 *     PT409 con un `updated_at` viejo, y lo que se escribe y se audita.
 *   · EL TRIGGER. Con la vitrina apagada, marcar una fase por la API directa da
 *     23514; con la regla encendida, no. La tabla no se escribe directo.
 *   · ACL. `anon` no ejecuta ninguna función nueva; `authenticated` sólo
 *     `set_flow_rule`.
 */

export interface FlowRulesOutcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
  hint: string | null
  /** Lo que se leyó de vuelta, como postgres, antes de deshacer. */
  read: Record<string, unknown> | null
}

export type FlowRulesMatrix = Record<string, Record<string, boolean>>

export interface FlowStaleThresholdCase {
  /** `stale_alert` del flujo USA: encendida o apagada. */
  enabled: boolean
  /** `app_settings.logistics_stale_days_default`. */
  appDefault: number
  /** `vehicle_states.stale_after_days` de la fase. */
  own: number | null
  threshold: number
}

export interface FlowCronScenario {
  /** Vehículos que cumplen la condición, con el umbral VIEJO (pre-F1). */
  oldStalled: number
  /** Los mismos, con `flow_stale_threshold`. */
  newStalled: number
  /** Los dos conjuntos (vehículo + umbral) son idénticos. */
  candidatesMatch: boolean
  /** Vehículos distintos a los que el cron notificó. */
  notified: number
  /** El cron notificó exactamente los candidatos del umbral viejo. */
  notifiedMatchesOld: boolean
}

export interface FlowRulesProbeSnapshot {
  support: FlowRulesMatrix
  defaults: FlowRulesMatrix
  enabledNoRow: FlowRulesMatrix
  thresholds: FlowStaleThresholdCase[]
  cron: Record<string, FlowCronScenario>
  setRule: Record<string, FlowRulesOutcome>
  acl: {
    anonExecute: string[]
    authenticatedExecute: string[]
  }
}

export function flowRulesProbeSql(): string {
  return `
begin;

create temp table _sonda_reglas (payload jsonb) on commit drop;

-- La sonda nombra fases del demo («En patio», «Reservado»…) y el seed ya no las trae.
${demoPhaseGraphSql()}

-- Corre p_sql como p_uid (authenticated); después, como postgres, evalúa p_read
-- (un select que devuelve UN jsonb) y deshace todo. Devuelve {sqlstate, message, hint, read}.
create function pg_temp.run_as(p_uid uuid, p_sql text, p_read text default null) returns jsonb
language plpgsql as $f$
declare
  v_state text;
  v_msg   text;
  v_hint  text;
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
      get stacked diagnostics v_hint = pg_exception_hint;
      v_state := sqlstate;
      v_msg   := sqlerrm;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return jsonb_build_object('sqlstate', v_state, 'message', v_msg, 'hint', v_hint, 'read', v_read);
end
$f$;

-- Lo mismo, pero SIN deshacer lo que escribe p_sql: para encadenar pasos. Un
-- error se informa igual y deja todo como estaba.
create function pg_temp.keep_as(p_uid uuid, p_sql text, p_read text default null) returns jsonb
language plpgsql as $f$
declare
  v_state text;
  v_msg   text;
  v_hint  text;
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
      get stacked diagnostics v_hint = pg_exception_hint;
      v_state := sqlstate;
      v_msg   := sqlerrm;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return jsonb_build_object('sqlstate', v_state, 'message', v_msg, 'hint', v_hint, 'read', v_read);
end
$f$;

-- Los vehículos que el cron toma, con el umbral que cada versión calcula.
-- p_new = false: el cálculo de ANTES de F1 (coalesce propio, con el valor por
-- defecto de app_settings y su 15); true: flow_stale_threshold.
create function pg_temp.stalled(p_new boolean) returns text
language plpgsql as $f$
declare
  v_default int;
  v_out text;
begin
  select logistics_stale_days_default into v_default from public.app_settings where id = 1;
  v_default := coalesce(v_default, 15);
  select coalesce(string_agg(x.id::text || ':' || x.threshold::text, ',' order by x.id), '')
    into v_out
    from (
      select v.id,
             case when p_new then public.flow_stale_threshold('usa', vs.stale_after_days)
                  else coalesce(vs.stale_after_days, v_default) end as threshold,
             extract(day from now() - coalesce(
               (select max(h.changed_at) from public.vehicle_state_history h
                 where h.vehicle_id = v.id and h.to_state_id = v.current_state_id),
               v.created_at))::int as days_in_state
        from public.vehicles v
        join public.vehicle_states vs on vs.id = v.current_state_id
       where v.deleted_at is null and vs.is_logistics_phase and vs.is_active and not vs.is_final
         and case when p_new then public.flow_stale_threshold('usa', vs.stale_after_days)
                  else coalesce(vs.stale_after_days, v_default) end > 0
    ) x
   where x.days_in_state > x.threshold;
  return v_out;
end
$f$;

create function pg_temp.cron_case() returns jsonb
language plpgsql as $f$
declare
  v_old text;
  v_new text;
  v_notified text;
begin
  v_old := pg_temp.stalled(false);
  v_new := pg_temp.stalled(true);
  delete from public.notifications where type = 'vehicle_stalled';
  perform public.notify_stalled_logistics_vehicles();
  select coalesce(string_agg(distinct n.ref_id::text, ',' order by n.ref_id::text), '')
    into v_notified from public.notifications n where n.type = 'vehicle_stalled';
  return jsonb_build_object(
    'oldStalled', case when v_old = '' then 0 else cardinality(string_to_array(v_old, ',')) end,
    'newStalled', case when v_new = '' then 0 else cardinality(string_to_array(v_new, ',')) end,
    'candidatesMatch', v_old = v_new,
    'notified', case when v_notified = '' then 0 else cardinality(string_to_array(v_notified, ',')) end,
    -- Los candidatos viejos traen "id:umbral"; lo notificado, sólo los ids.
    'notifiedMatchesOld', v_notified = coalesce((
      select string_agg(split_part(e, ':', 1), ',' order by split_part(e, ':', 1))
        from unnest(string_to_array(nullif(v_old, ''), ',')) e), ''));
end
$f$;

do $sonda$
declare
  v_owner    uuid;
  v_admin    uuid;
  v_adv      uuid;
  v_flow     text;
  v_rule     text;
  v_row      record;
  v_out      jsonb := '{}'::jsonb;
  v_support  jsonb := '{}'::jsonb;
  v_defaults jsonb := '{}'::jsonb;
  v_nofila   jsonb := '{}'::jsonb;
  v_thr      jsonb := '[]'::jsonb;
  v_cron     jsonb := '{}'::jsonb;
  v_set      jsonb := '{}'::jsonb;
  v_default_orig int;
  v_en       boolean;
  v_app      int;
  v_own      int;
  v_ts       timestamptz;
  v_state_a  uuid;
  -- Lo que una base con historia (un e2e anterior) ya tenía: se mide lo que ESTA sonda agrega.
  v_audits_before bigint;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by email limit 1;
  select id into v_admin from public.profiles
   where role = 'admin' and is_active and not is_blocked order by email limit 1;
  select id into v_adv from public.profiles
   where role = 'advisor' and is_active and not is_blocked order by email limit 1;
  if v_owner is null or v_admin is null or v_adv is null then
    raise exception 'La sonda de reglas de flujo necesita un owner, un admin y un asesor activos en el seed.';
  end if;
  select logistics_stale_days_default into v_default_orig from public.app_settings where id = 1;
  select count(*) into v_audits_before from public.audit_logs where action = 'flow_settings_updated';
  -- Y las filas que ya hubiera: la sonda parte de «flow_settings vacía».
  delete from public.flow_settings;

  -- ── Las tres tablas de verdad ───────────────────────────────────────────────
  foreach v_flow in array array['usa', 'china', 'parts'] loop
    v_support  := v_support  || jsonb_build_object(v_flow, '{}'::jsonb);
    v_defaults := v_defaults || jsonb_build_object(v_flow, '{}'::jsonb);
    v_nofila   := v_nofila   || jsonb_build_object(v_flow, '{}'::jsonb);
    foreach v_rule in array array['logistics', 'stale_alert', 'public_showcase', 'client_portal'] loop
      v_support  := jsonb_set(v_support,  array[v_flow, v_rule], to_jsonb(public._flow_supports(v_flow, v_rule)));
      v_defaults := jsonb_set(v_defaults, array[v_flow, v_rule], to_jsonb(public._flow_rule_default(v_flow, v_rule)));
      v_nofila   := jsonb_set(v_nofila,   array[v_flow, v_rule], to_jsonb(public.flow_rule_enabled(v_flow, v_rule)));
    end loop;
  end loop;
  v_out := v_out || jsonb_build_object('support', v_support, 'defaults', v_defaults, 'enabledNoRow', v_nofila);

  -- ── El umbral efectivo, sobre la tabla de casos ─────────────────────────────
  foreach v_en in array array[true, false] loop
    if v_en then
      delete from public.flow_settings where flow_key = 'usa';
    else
      insert into public.flow_settings (flow_key, logistics, stale_alert, public_showcase, client_portal)
      values ('usa', true, false, true, true)
      on conflict (flow_key) do update set stale_alert = false;
    end if;
    foreach v_app in array array[15, 30] loop
      update public.app_settings set logistics_stale_days_default = v_app where id = 1;
      foreach v_own in array array[null, 0, 7] loop
        v_thr := v_thr || jsonb_build_array(jsonb_build_object(
          'enabled', v_en, 'appDefault', v_app, 'own', v_own,
          'threshold', public.flow_stale_threshold('usa', v_own)));
      end loop;
    end loop;
  end loop;
  delete from public.flow_settings where flow_key = 'usa';
  update public.app_settings set logistics_stale_days_default = v_default_orig where id = 1;
  v_out := v_out || jsonb_build_object('thresholds', v_thr);

  -- ── El cron: la misma conducta que antes, y callado con la demora apagada ──
  -- El seed no trae vehículos: se fabrican dos por fase (uno reciente, de 3 días, y uno
  -- viejo, de 25) en cuatro fases activas de logística, con su historial, para que el cron
  -- tenga a quién tomar y la comparación no sea vacía.
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  select 'SONDACRON' || row_number() over (order by s.sort_order, g.n), 'SondaCron ' || s.name || ' ' || g.n,
         'Sonda', 'Cron', v_owner, v_owner, s.id
    from public.vehicle_states s cross join generate_series(1, 2) g(n)
   where s.name in ('En patio', 'En patio/warehouse USA', 'Embarcado (naviera)', 'En chapería (Chile)');
  delete from public.vehicle_state_history
   where vehicle_id in (select id from public.vehicles where lot like 'SONDACRON%');
  insert into public.vehicle_state_history (vehicle_id, to_state_id, changed_by, changed_at)
  select v.id, v.current_state_id, v_owner,
         now() - (case when right(v.lot, 1)::int % 2 = 0 then 25 else 3 end) * interval '1 day'
    from public.vehicles v where v.lot like 'SONDACRON%';
  v_cron := v_cron || jsonb_build_object('seedDefault', pg_temp.cron_case());

  update public.app_settings set logistics_stale_days_default = 1 where id = 1;
  v_cron := v_cron || jsonb_build_object('defaultOne', pg_temp.cron_case());

  -- Umbrales propios: «En patio» sin alerta (0) y «En aduana» muy alto.
  update public.vehicle_states set stale_after_days = 0 where name = 'En patio';
  update public.vehicle_states set stale_after_days = 1000 where name = 'En aduana';
  v_cron := v_cron || jsonb_build_object('ownThresholds', pg_temp.cron_case());

  insert into public.flow_settings (flow_key, logistics, stale_alert, public_showcase, client_portal)
  values ('usa', true, false, true, true);
  v_cron := v_cron || jsonb_build_object('alertOff', pg_temp.cron_case());
  delete from public.flow_settings where flow_key = 'usa';
  update public.vehicle_states set stale_after_days = null where name in ('En patio', 'En aduana');
  update public.app_settings set logistics_stale_days_default = v_default_orig where id = 1;
  delete from public.notifications where type = 'vehicle_stalled';
  v_out := v_out || jsonb_build_object('cron', v_cron);

  -- ── set_flow_rule ───────────────────────────────────────────────────────────
  v_set := jsonb_build_object(
    'advisorNoKey', pg_temp.run_as(v_adv, $q$select public.set_flow_rule('usa', 'stale_alert', false)$q$),
    'chinaNoKey',   pg_temp.run_as(v_adv, $q$select public.set_flow_rule('china', 'stale_alert', true)$q$),
    -- C1 (#5 de §14): el dueño y el admin ya tienen flows.china.write y cruzan la puerta. Desde D1 la
    -- demora de China es una regla soportada y la encienden sin error (antes chocaban con el 22023 de
    -- «ese flujo no tiene dónde leerla»); lo que D1 hace con ella lo mide china-stale-probe.ts.
    'chinaOwnerCrosses', pg_temp.run_as(v_owner, $q$select public.set_flow_rule('china', 'stale_alert', true)$q$),
    'chinaAdminCrosses', pg_temp.run_as(v_admin, $q$select public.set_flow_rule('china', 'stale_alert', true)$q$),
    'partsUnsupported', pg_temp.run_as(v_owner, $q$select public.set_flow_rule('parts', 'logistics', true)$q$),
    'partsStaleUnsupported', pg_temp.run_as(v_owner, $q$select public.set_flow_rule('parts', 'stale_alert', true)$q$),
    'unknownFlow',  pg_temp.run_as(v_owner, $q$select public.set_flow_rule('motos', 'stale_alert', true)$q$),
    'nullFlow',     pg_temp.run_as(v_owner, $q$select public.set_flow_rule(null, 'stale_alert', true)$q$),
    'unknownRule',  pg_temp.run_as(v_owner, $q$select public.set_flow_rule('usa', 'vuelo', true)$q$),
    'nullEnabled',  pg_temp.run_as(v_owner, $q$select public.set_flow_rule('usa', 'stale_alert', null)$q$),
    -- Ya vale (sin fila, la demora de USA nace encendida): no escribe ni audita.
    'idempotent', pg_temp.run_as(v_owner, $q$select public.set_flow_rule('usa', 'stale_alert', true)$q$,
      format($q$select jsonb_build_object('rows', (select count(*) from public.flow_settings),
                                    'audits', (select count(*) from public.audit_logs where action = 'flow_settings_updated') - %s)$q$, v_audits_before)),
    -- Apagar una regla de marca con fases marcadas se rechaza nombrándolas.
    'marksRejected', pg_temp.run_as(v_owner, $q$select public.set_flow_rule('usa', 'public_showcase', false)$q$,
      $q$select jsonb_build_object('rows', (select count(*) from public.flow_settings))$q$),
    -- La demora no tiene marca: se apaga, se escribe la fila entera y se audita.
    'staleOff', pg_temp.run_as(v_admin, $q$select public.set_flow_rule('usa', 'stale_alert', false)$q$,
      $q$select jsonb_build_object(
           'row', (select to_jsonb(s) - 'updated_at' - 'updated_by' from public.flow_settings s where flow_key = 'usa'),
           'updatedByIsActor', (select updated_by from public.flow_settings where flow_key = 'usa') is not null,
           'enabled', public.flow_rule_enabled('usa', 'stale_alert'),
           'threshold', public.flow_stale_threshold('usa', null),
           'thresholdOwn', public.flow_stale_threshold('usa', 7),
           'audit', (select jsonb_build_object('action', action, 'targetTable', target_table, 'old', old_data, 'new', new_data)
                       from public.audit_logs where action = 'flow_settings_updated' order by id desc limit 1))$q$));
  v_out := v_out || jsonb_build_object('setRule', v_set);

  -- ── El resto, encadenado (se deshace todo al final) ─────────────────────────
  perform pg_temp.keep_as(v_owner, $q$select public.set_flow_rule('usa', 'stale_alert', false)$q$);
  select updated_at into v_ts from public.flow_settings where flow_key = 'usa';
  v_set := v_set || jsonb_build_object(
    -- Un updated_at viejo es el conflicto de edición concurrente.
    'conflict', pg_temp.run_as(v_owner,
      format($q$select public.set_flow_rule('usa', 'stale_alert', true, %L)$q$, v_ts - interval '1 hour'),
      $q$select jsonb_build_object('enabled', public.flow_rule_enabled('usa', 'stale_alert'))$q$),
    -- Uno al día, no.
    'noConflict', pg_temp.run_as(v_owner,
      format($q$select public.set_flow_rule('usa', 'stale_alert', true, %L)$q$, v_ts),
      $q$select jsonb_build_object('enabled', public.flow_rule_enabled('usa', 'stale_alert'))$q$));

  -- Se desmarca la vitrina de toda fase y recién entonces se puede apagar.
  update public.vehicle_states set is_public_listing = false where is_public_listing;
  v_set := v_set || jsonb_build_object(
    'showcaseOff', pg_temp.keep_as(v_owner, $q$select public.set_flow_rule('usa', 'public_showcase', false)$q$,
      $q$select jsonb_build_object('enabled', public.flow_rule_enabled('usa', 'public_showcase'))$q$));
  select id into v_state_a from public.vehicle_states where name = 'En patio';
  -- El trigger: con la vitrina apagada, marcar una fase por la API directa se rechaza…
  v_set := v_set || jsonb_build_object(
    'markWhileOff', pg_temp.run_as(v_owner,
      format($q$update public.vehicle_states set is_public_listing = true where id = %L$q$, v_state_a),
      format($q$select jsonb_build_object('marked', (select is_public_listing from public.vehicle_states where id = %L))$q$, v_state_a)),
    -- …y una edición cualquiera de la misma fase, no.
    'editWhileOff', pg_temp.run_as(v_owner,
      format($q$update public.vehicle_states set description = 'x' where id = %L$q$, v_state_a)),
    'insertMarkedWhileOff', pg_temp.run_as(v_owner,
      format($q$insert into public.vehicle_states (name, created_by, is_public_listing) values ('Fase de prueba', %L, true)$q$, v_owner)),
    -- La logística sigue encendida: marcar esa sí se puede.
    'markLogisticsWhileOn', pg_temp.run_as(v_owner,
      $q$update public.vehicle_states set is_logistics_phase = true where name = 'Reservado'$q$,
      $q$select jsonb_build_object('marked', (select is_logistics_phase from public.vehicle_states where name = 'Reservado'))$q$));
  -- Encendida de nuevo, marcar la vitrina vuelve a andar.
  perform pg_temp.keep_as(v_owner, $q$select public.set_flow_rule('usa', 'public_showcase', true)$q$);
  v_set := v_set || jsonb_build_object(
    'markWhileOn', pg_temp.run_as(v_owner,
      format($q$update public.vehicle_states set is_public_listing = true where id = %L$q$, v_state_a),
      format($q$select jsonb_build_object('marked', (select is_public_listing from public.vehicle_states where id = %L))$q$, v_state_a)));

  -- La tabla no se escribe directo, ni siquiera quien configura el flujo.
  v_set := v_set || jsonb_build_object(
    'directInsert', pg_temp.run_as(v_owner, $q$insert into public.flow_settings (flow_key, logistics, stale_alert, public_showcase, client_portal) values ('china', false, false, false, false)$q$),
    'directUpdate', pg_temp.run_as(v_owner, $q$update public.flow_settings set stale_alert = true where flow_key = 'usa'$q$),
    'directDelete', pg_temp.run_as(v_owner, $q$delete from public.flow_settings where flow_key = 'usa'$q$));

  update public.profiles set is_blocked = true where id = v_owner;
  v_set := v_set || jsonb_build_object('blocked', pg_temp.run_as(v_owner,
    $q$select public.set_flow_rule('usa', 'stale_alert', true)$q$));
  update public.profiles set is_blocked = false where id = v_owner;
  v_out := jsonb_set(v_out, '{setRule}', v_set);

  -- ── ACL ─────────────────────────────────────────────────────────────────────
  v_out := v_out || jsonb_build_object('acl', jsonb_build_object(
    'anonExecute', (select coalesce(jsonb_agg(f order by f), '[]'::jsonb) from unnest(array[
        'public._flow_supports(text, text)',
        'public._flow_rule_default(text, text)',
        'public.flow_rule_enabled(text, text)',
        'public.flow_stale_threshold(text, integer)',
        'public.set_flow_rule(text, text, boolean, timestamp with time zone)',
        'public.enforce_vehicle_state_rule_marks()',
        'public.notify_stalled_logistics_vehicles()'
      ]) f where has_function_privilege('anon', f, 'execute')),
    'authenticatedExecute', (select coalesce(jsonb_agg(f order by f), '[]'::jsonb) from unnest(array[
        'public._flow_supports(text, text)',
        'public._flow_rule_default(text, text)',
        'public.flow_rule_enabled(text, text)',
        'public.flow_stale_threshold(text, integer)',
        'public.set_flow_rule(text, text, boolean, timestamp with time zone)',
        'public.enforce_vehicle_state_rule_marks()',
        'public.notify_stalled_logistics_vehicles()'
      ]) f where has_function_privilege('authenticated', f, 'execute'))));

  insert into _sonda_reglas (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_reglas;

rollback;
`
}

export function parseFlowRulesProbe(raw: string): FlowRulesProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de las reglas de un flujo no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as FlowRulesProbeSnapshot
}
