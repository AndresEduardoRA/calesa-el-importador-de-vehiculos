/**
 * Sonda de COMPORTAMIENTO de los roles adicionales en el flujo de vehículos
 * (A7 de docs/repuestos-y-flujos.md §4.2, §12). Hermana de
 * `state-transition-matrix-probe.ts`, que fija lo que NO cambia; ésta ejercita
 * lo nuevo con las RPC reales. Corre dentro de un `BEGIN … ROLLBACK` desde
 * `pnpm gen:sql-snapshot`, y al snapshot llegan SQLSTATE, mensajes y conteos
 * (nombres fijos de fixture, nunca uuids), así que `snapshot-freshness` la
 * puede regenerar y comparar byte a byte.
 *
 * QUÉ FABRICA (como `postgres`, para que la fixture no dependa de las RPC que
 * NO están bajo prueba): tres fases propias —«Sonda A7 origen», «Sonda A7
 * con lista» (la transición de entrada trae {owner,admin}) y «Sonda A7 sin
 * lista» (la transición hereda; la fase es '{}')—, un vehículo parado en el
 * origen, y tres roles aditivos: «Sonda A7 concedido» (sin permisos,
 * asignado al primer asesor), «Sonda A7 no dominado» (con `rbac.role.read`,
 * que el admin del seed no tiene) y «Sonda A7 borrable» (sin nadie asignado).
 *
 * QUÉ MIDE, en orden (cada concesión, con la RPC real como el dueño):
 *
 *   noGrant                      asesor+rol, sin concesiones → rechazo de siempre
 *   phaseGrantIgnoredWithOwnList concedido en la FASE «con lista» → sigue el
 *                                rechazo: la transición tiene lista propia
 *   grantedTransition            concedido en la TRANSICIÓN → mueve
 *   otherAdvisorWithoutRole      otro asesor, sin el rol → rechazo
 *   inheritsDenied / Granted     transición sin lista: usa la fase ('{}' →
 *                                rechazo; concedido en la fase → mueve)
 *   rowsWithoutOwnList           filas en una transición sin lista → 22023
 *   nonDominatedGrant / Removal  el admin no domina «no dominado» → 42501 al
 *                                darlo y al quitarlo, sin escribir nada
 *   systemRoleViaRpc / DirectInsert un rol de sistema → 23514, también con un
 *                                INSERT directo como postgres: es el TRIGGER
 *   deleteRole*                  rbac_delete_role con concesiones → mensaje
 *                                claro (P0001), no el 23503 de la FK; sin
 *                                concesiones, borra
 *   advisorCannotGrant           sin logistics.state_config.write → 42501
 *   directWriteDenied            INSERT directo como authenticated → 42501
 *   audit* / idempotentNoAudit   qué queda en audit_logs, y que repetir no audita
 *   resetToPhaseRule             «usar la regla de la fase» = NULL y sin filas
 */

export interface ProbeOutcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
}

export interface VehicleTransitionRolesProbeSnapshot {
  noGrant: ProbeOutcome
  phaseGrantIgnoredWithOwnList: ProbeOutcome
  grantedTransition: ProbeOutcome
  otherAdvisorWithoutRole: ProbeOutcome
  inheritsDenied: ProbeOutcome
  inheritsGranted: ProbeOutcome
  rowsWithoutOwnList: ProbeOutcome
  nonDominatedGrant: ProbeOutcome
  /** Tras el 42501, la transición conserva exactamente su única concesión. */
  nonDominatedGrantWroteNothing: boolean
  nonDominatedRemoval: ProbeOutcome
  systemRoleViaRpc: ProbeOutcome
  systemRoleDirectInsert: ProbeOutcome
  /** El nombre con que la base conoce a los roles de sistema que el trigger nombra en su mensaje. */
  systemRoleNames: { advisor: string; admin: string }
  deleteRoleWithGrants: ProbeOutcome
  /** Lo que habría salido sin la precuenta: el DELETE crudo como postgres. */
  deleteRoleRawFk: ProbeOutcome
  deleteRoleAfterRemovingGrants: ProbeOutcome
  advisorCannotGrant: ProbeOutcome
  directWriteDenied: ProbeOutcome
  auditTransition: {
    oldAllowedRoles: string[] | null
    newAllowedRoles: string[] | null
    oldExtraRoles: string[]
    newExtraRoles: string[]
  }
  auditState: { oldExtraRoles: string[]; newExtraRoles: string[] }
  /** Repetir la misma regla no agrega ninguna fila de auditoría. */
  idempotentNoAudit: boolean
  resetToPhaseRule: { allowedRolesNull: boolean; bridgeRows: number }
  /** Tras volver a la regla de la fase, el asesor SIN el rol mueve por el
   *  enum de la fase «con lista» ({owner,admin,advisor}). */
  afterResetInheritsPhase: ProbeOutcome
}

/**
 * El script entero. Se corre con `psql -v ON_ERROR_STOP=1 -qAt`: la única
 * línea de salida es el JSON. Cualquier error de fixture aborta la sonda.
 */
export function vehicleTransitionRolesProbeSql(): string {
  return `
begin;

create temp table _sonda_a7 (payload jsonb) on commit drop;

-- Corre p_sql como p_uid (authenticated). p_keep = false: mide y deshace
-- (RB000); p_keep = true: los efectos quedan. Devuelve {sqlstate, message}.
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

-- Lo mismo, pero una fixture que falla aborta la sonda entera.
create function pg_temp.must(p_uid uuid, p_sql text) returns void
language plpgsql as $f$
declare
  v_res jsonb := pg_temp.as_user(p_uid, p_sql, true);
begin
  if v_res->>'sqlstate' is not null then
    raise exception 'Fixture de la sonda A7 falló (%): % — %', p_sql, v_res->>'sqlstate', v_res->>'message';
  end if;
end
$f$;

do $sonda$
declare
  v_tag        constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 10);
  v_owner      uuid;
  v_admin      uuid;
  v_advisor    uuid;
  v_advisor2   uuid;
  v_sys_adv    uuid;
  v_sys_admin  uuid;
  v_r_ok       uuid;
  v_r_nodom    uuid;
  v_r_del      uuid;
  v_from       uuid;
  v_own        uuid;
  v_inh        uuid;
  v_tr_own     uuid;
  v_tr_inh     uuid;
  v_vehicle    uuid;
  v_move_own   text;
  v_move_inh   text;
  v_out        jsonb := '{}'::jsonb;
  v_res        jsonb;
  v_n          bigint;
  v_n2         bigint;
  v_audit      record;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and not is_blocked order by id limit 1;
  select id into v_admin from public.profiles
   where role = 'admin' and not is_blocked order by id limit 1;
  select id into v_advisor from public.profiles
   where role = 'advisor' and not is_blocked order by id limit 1;
  select id into v_advisor2 from public.profiles
   where role = 'advisor' and not is_blocked and id <> v_advisor order by id limit 1;
  if v_owner is null or v_admin is null or v_advisor2 is null then
    raise exception 'La sonda A7 necesita un owner, un admin y dos asesores no bloqueados en el seed.';
  end if;
  select id into v_sys_adv   from public.roles where key = 'advisor';
  select id into v_sys_admin from public.roles where key = 'admin';

  -- ── Fixture ──────────────────────────────────────────────────────────
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_a7_ok_' || v_tag, 'Sonda A7 concedido', false, 900) returning id into v_r_ok;
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_a7_nodom_' || v_tag, 'Sonda A7 no dominado', false, 901) returning id into v_r_nodom;
  insert into public.role_permissions (role_id, permission_key) values (v_r_nodom, 'rbac.role.read');
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_a7_del_' || v_tag, 'Sonda A7 borrable', false, 902) returning id into v_r_del;
  insert into public.user_roles (user_id, role_id, is_primary) values (v_advisor, v_r_ok, false);

  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda A7 origen', '{owner,admin}', v_owner, 9990) returning id into v_from;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda A7 con lista', '{owner,admin,advisor}', v_owner, 9991) returning id into v_own;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda A7 sin lista', '{}', v_owner, 9992) returning id into v_inh;
  insert into public.vehicle_state_transitions (from_state_id, to_state_id, allowed_roles, created_by)
  values (v_from, v_own, '{owner,admin}', v_owner) returning id into v_tr_own;
  insert into public.vehicle_state_transitions (from_state_id, to_state_id, allowed_roles, created_by)
  values (v_from, v_inh, null, v_owner) returning id into v_tr_inh;

  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAA7' || v_tag, 'Sonda A7', 'X', 'Y', v_owner, v_owner, v_from)
  returning id into v_vehicle;

  v_move_own := format('select public.change_vehicle_state(%L::uuid, %L::uuid, %L)', v_vehicle, v_own, 'sonda A7');
  v_move_inh := format('select public.change_vehicle_state(%L::uuid, %L::uuid, %L)', v_vehicle, v_inh, 'sonda A7');

  -- ── Transición con lista propia ──────────────────────────────────────
  v_out := v_out || jsonb_build_object('noGrant', pg_temp.as_user(v_advisor, v_move_own, false));

  perform pg_temp.must(v_owner, format(
    'select public.set_vehicle_state_allowed_roles(%L::uuid, array[%L::uuid])', v_own, v_r_ok));
  v_out := v_out || jsonb_build_object('phaseGrantIgnoredWithOwnList',
    pg_temp.as_user(v_advisor, v_move_own, false));

  perform pg_temp.must(v_owner, format(
    'select public.set_vehicle_transition_roles(%L::uuid, %L::user_role[], array[%L::uuid])',
    v_tr_own, '{owner,admin}', v_r_ok));
  v_out := v_out || jsonb_build_object(
    'grantedTransition',       pg_temp.as_user(v_advisor,  v_move_own, false),
    'otherAdvisorWithoutRole', pg_temp.as_user(v_advisor2, v_move_own, false));

  -- ── Transición sin lista propia: manda la fase ───────────────────────
  v_out := v_out || jsonb_build_object('inheritsDenied', pg_temp.as_user(v_advisor, v_move_inh, false));
  perform pg_temp.must(v_owner, format(
    'select public.set_vehicle_state_allowed_roles(%L::uuid, array[%L::uuid])', v_inh, v_r_ok));
  v_out := v_out || jsonb_build_object('inheritsGranted', pg_temp.as_user(v_advisor, v_move_inh, false));

  v_out := v_out || jsonb_build_object('rowsWithoutOwnList', pg_temp.as_user(v_owner, format(
    'select public.set_vehicle_transition_roles(%L::uuid, null, array[%L::uuid])', v_tr_inh, v_r_ok), false));

  -- ── Dominancia ───────────────────────────────────────────────────────
  v_out := v_out || jsonb_build_object('nonDominatedGrant', pg_temp.as_user(v_admin, format(
    'select public.set_vehicle_transition_roles(%L::uuid, %L::user_role[], array[%L::uuid, %L::uuid])',
    v_tr_own, '{owner,admin}', v_r_ok, v_r_nodom), false));
  select count(*) into v_n from public.vehicle_state_transition_allowed_roles where transition_id = v_tr_own;
  select count(*) into v_n2 from public.vehicle_state_transition_allowed_roles
   where transition_id = v_tr_own and role_id = v_r_ok;
  v_out := v_out || jsonb_build_object('nonDominatedGrantWroteNothing', v_n = 1 and v_n2 = 1);

  perform pg_temp.must(v_owner, format(
    'select public.set_vehicle_state_allowed_roles(%L::uuid, array[%L::uuid, %L::uuid])', v_inh, v_r_ok, v_r_nodom));
  v_out := v_out || jsonb_build_object('nonDominatedRemoval', pg_temp.as_user(v_admin, format(
    'select public.set_vehicle_state_allowed_roles(%L::uuid, array[%L::uuid])', v_inh, v_r_ok), false));

  -- ── Roles de sistema: el trigger ─────────────────────────────────────
  v_out := v_out || jsonb_build_object('systemRoleViaRpc', pg_temp.as_user(v_owner, format(
    'select public.set_vehicle_state_allowed_roles(%L::uuid, array[%L::uuid, %L::uuid, %L::uuid])',
    v_inh, v_r_ok, v_r_nodom, v_sys_adv), false));
  begin
    insert into public.vehicle_state_transition_allowed_roles (transition_id, role_id)
    values (v_tr_own, v_sys_admin);
    v_res := jsonb_build_object('sqlstate', null, 'message', null);
  exception when others then
    v_res := jsonb_build_object('sqlstate', sqlstate, 'message', sqlerrm);
  end;
  v_out := v_out || jsonb_build_object('systemRoleDirectInsert', v_res);
  v_out := v_out || jsonb_build_object('systemRoleNames', jsonb_build_object(
    'advisor', (select name from public.roles where key = 'advisor'),
    'admin',   (select name from public.roles where key = 'admin')));

  -- ── Borrar un rol con concesiones ────────────────────────────────────
  perform pg_temp.must(v_owner, format(
    'select public.set_vehicle_transition_roles(%L::uuid, %L::user_role[], array[%L::uuid, %L::uuid])',
    v_tr_own, '{owner,admin}', v_r_ok, v_r_del));
  v_out := v_out || jsonb_build_object('deleteRoleWithGrants', pg_temp.as_user(v_owner, format(
    'select public.rbac_delete_role(%L::uuid)', v_r_del), false));
  begin
    delete from public.roles where id = v_r_del;
    raise exception 'sonda rollback' using errcode = 'RB000';
  exception
    when sqlstate 'RB000' then v_res := jsonb_build_object('sqlstate', null, 'message', null);
    when others then v_res := jsonb_build_object('sqlstate', sqlstate, 'message', null);
  end;
  v_out := v_out || jsonb_build_object('deleteRoleRawFk', v_res);
  perform pg_temp.must(v_owner, format(
    'select public.set_vehicle_transition_roles(%L::uuid, %L::user_role[], array[%L::uuid])',
    v_tr_own, '{owner,admin}', v_r_ok));
  v_out := v_out || jsonb_build_object('deleteRoleAfterRemovingGrants', pg_temp.as_user(v_owner, format(
    'select public.rbac_delete_role(%L::uuid)', v_r_del), false));

  -- ── Gate de la clave y escritura directa ─────────────────────────────
  v_out := v_out || jsonb_build_object(
    'advisorCannotGrant', pg_temp.as_user(v_advisor, format(
      'select public.set_vehicle_state_allowed_roles(%L::uuid, array[]::uuid[])', v_inh), false),
    'directWriteDenied', pg_temp.as_user(v_owner, format(
      'insert into public.vehicle_state_allowed_roles (state_id, role_id) values (%L::uuid, %L::uuid)',
      v_from, v_r_ok), false));

  -- ── Auditoría ────────────────────────────────────────────────────────
  -- La PRIMERA fila de cada objetivo: la concesión inicial.
  select a.old_data, a.new_data into v_audit
    from public.audit_logs a
   where a.action = 'transition_updated' and a.target_id = v_tr_own
   order by a.id limit 1;
  v_out := v_out || jsonb_build_object('auditTransition', jsonb_build_object(
    'oldAllowedRoles', v_audit.old_data->'allowed_roles',
    'newAllowedRoles', v_audit.new_data->'allowed_roles',
    'oldExtraRoles',   v_audit.old_data->'extra_roles',
    'newExtraRoles',   v_audit.new_data->'extra_roles'));
  select a.old_data, a.new_data into v_audit
    from public.audit_logs a
   where a.action = 'state_updated' and a.target_id = v_own
   order by a.id limit 1;
  v_out := v_out || jsonb_build_object('auditState', jsonb_build_object(
    'oldExtraRoles', v_audit.old_data->'extra_roles',
    'newExtraRoles', v_audit.new_data->'extra_roles'));

  select count(*) into v_n from public.audit_logs
   where action = 'transition_updated' and target_id = v_tr_own;
  perform pg_temp.must(v_owner, format(
    'select public.set_vehicle_transition_roles(%L::uuid, %L::user_role[], array[%L::uuid])',
    v_tr_own, '{admin,owner,admin}', v_r_ok));
  select count(*) into v_n2 from public.audit_logs
   where action = 'transition_updated' and target_id = v_tr_own;
  v_out := v_out || jsonb_build_object('idempotentNoAudit', v_n = v_n2);

  -- ── Volver a «usar la regla de la fase» ──────────────────────────────
  perform pg_temp.must(v_owner, format(
    'select public.set_vehicle_transition_roles(%L::uuid, null, array[]::uuid[])', v_tr_own));
  v_out := v_out || jsonb_build_object(
    'resetToPhaseRule', jsonb_build_object(
      'allowedRolesNull', (select allowed_roles is null from public.vehicle_state_transitions where id = v_tr_own),
      'bridgeRows', (select count(*) from public.vehicle_state_transition_allowed_roles where transition_id = v_tr_own)),
    'afterResetInheritsPhase', pg_temp.as_user(v_advisor2, v_move_own, false));

  insert into _sonda_a7 (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_a7;

rollback;
`
}

export function parseVehicleTransitionRolesProbe(
  raw: string,
): VehicleTransitionRolesProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de roles adicionales (A7) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as VehicleTransitionRolesProbeSnapshot
}
