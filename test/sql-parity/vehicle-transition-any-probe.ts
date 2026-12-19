/**
 * Sonda de COMPORTAMIENTO de `logistics.state.transition.any` (R2 de
 * `docs/DECISIONES.md` › «Flujos por origen»; migración 20261003180000). Hermana de
 * `vehicle-transition-roles-probe.ts` (A7). Corre dentro de un `BEGIN … ROLLBACK`
 * desde `pnpm gen:sql-snapshot`; al snapshot llegan SQLSTATE, mensajes y conteos
 * (nombres fijos de fixture, nunca uuids).
 *
 * QUÉ FABRICA (como `postgres`): un origen «Sonda R2 origen» con un vehículo
 * parado en él; cuatro destinos con una transición desde el origen —
 * «restringida» (la FASE es sólo owner/admin y la transición no trae lista),
 * «con lista» (la transición trae {owner,admin}), «con dato» (un requisito
 * bloqueante de dato: Naviera) y «con documento» (un requisito bloqueante de un
 * tipo de documento propio)—, uno SIN transición desde el origen y uno inactivo
 * (con transición). Y dos roles aditivos asignados a dos asesores: «Sonda R2 con
 * clave» (sólo `logistics.state.transition.any`) y «Sonda R2 sin clave» (nada).
 *
 * QUÉ MIDE
 *
 *   keyHolders              qué roles de sistema traen la clave sembrada
 *   withoutKey*             el asesor con el rol SIN clave: rechazo de siempre
 *   withKey*                el asesor con el rol CON clave mueve a la fase
 *                           restringida y a la de lista propia (la lista no cuenta)
 *   withKeyWroteHistory     el movimiento deja historial y auditoría, como siempre
 *   withKeyNoTransition     sin transición configurada: se rechaza igual
 *   withKeyInactiveDest     destino inactivo: se rechaza igual
 *   withKeyMissingData /    un requisito bloqueante frena igual, con su mensaje
 *   withKeyMissingDocument
 *   ownerAdminStillMove     dueño y admin siguen exentos (por rol, y por la clave)
 *   ownerAdminWithoutKey    dueño sin la clave: sigue exento por get_my_role()
 *   withKeyBeforeRemoval /  la misma transición pasa con la clave y, quitada del rol,
 *   keyRemoved              el asesor vuelve a ser rechazado
 *   a7GrantStillMoves       sin la clave, una concesión por fase de A7 sigue
 *                           moviendo igual (la rama no tocó a A7)
 */

export interface ProbeOutcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
}

export interface VehicleTransitionAnyProbeSnapshot {
  /** Claves de los roles de sistema que traen la clave sembrada. */
  keyHolders: string[]
  /** Filas de la clave en `permissions` (módulo, punto de enforcement). */
  catalogRow: { module: string; enforcedAt: string } | null
  withoutKeyRestricted: ProbeOutcome
  withoutKeyOwnList: ProbeOutcome
  withKeyRestricted: ProbeOutcome
  withKeyOwnList: ProbeOutcome
  /** Tras mover con la clave: filas de historial y de auditoría del movimiento. */
  withKeyWroteHistory: { history: number; audit: number }
  withKeyNoTransition: ProbeOutcome
  withKeyInactiveDest: ProbeOutcome
  withKeyMissingData: ProbeOutcome
  withKeyMissingDocument: ProbeOutcome
  ownerStillMoves: ProbeOutcome
  adminStillMoves: ProbeOutcome
  /** Con la clave quitada a dueño y admin, la exención por rol sigue. */
  ownerAdminWithoutKey: { owner: ProbeOutcome; admin: ProbeOutcome }
  /** La misma transición, antes y después de quitarle la clave al rol. */
  withKeyBeforeRemoval: ProbeOutcome
  keyRemoved: ProbeOutcome
  /** Sin la clave pero con una concesión de A7 en la fase: mueve (A7 intacta). */
  a7GrantStillMoves: ProbeOutcome
}

/**
 * El script entero. Se corre con `psql -v ON_ERROR_STOP=1 -qAt`: la única
 * línea de salida es el JSON. Cualquier error de fixture aborta la sonda.
 */
export function vehicleTransitionAnyProbeSql(): string {
  return `
begin;

create temp table _sonda_r2 (payload jsonb) on commit drop;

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

do $sonda$
declare
  v_tag        constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 10);
  v_key        constant text := 'logistics.state.transition.any';
  v_owner      uuid;
  v_admin      uuid;
  v_adv_key    uuid;
  v_adv_nokey  uuid;
  v_r_key      uuid;
  v_r_nokey    uuid;
  v_from       uuid;
  v_restricted uuid;
  v_own_list   uuid;
  v_with_data  uuid;
  v_with_doc   uuid;
  v_no_edge    uuid;
  v_inactive   uuid;
  v_doc_type   uuid;
  v_vehicle    uuid;
  v_out        jsonb := '{}'::jsonb;
  v_hist       bigint;
  v_audit      bigint;
  v_res        jsonb;
  v_move       text;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and not is_blocked order by id limit 1;
  select id into v_admin from public.profiles
   where role = 'admin' and not is_blocked order by id limit 1;
  select id into v_adv_key from public.profiles
   where role = 'advisor' and not is_blocked order by id limit 1;
  select id into v_adv_nokey from public.profiles
   where role = 'advisor' and not is_blocked and id <> v_adv_key order by id limit 1;
  if v_owner is null or v_admin is null or v_adv_nokey is null then
    raise exception 'La sonda R2 necesita un owner, un admin y dos asesores no bloqueados en el seed.';
  end if;

  -- ── Lo sembrado ──────────────────────────────────────────────────────
  v_out := v_out || jsonb_build_object(
    'keyHolders', (select coalesce(jsonb_agg(r.key order by r.key), '[]'::jsonb)
                     from public.role_permissions rp
                     join public.roles r on r.id = rp.role_id
                    where rp.permission_key = v_key),
    'catalogRow', (select jsonb_build_object('module', p.module, 'enforcedAt', p.enforced_at)
                     from public.permissions p where p.key = v_key));

  -- ── Fixture ──────────────────────────────────────────────────────────
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_r2_key_' || v_tag, 'Sonda R2 con clave', false, 900) returning id into v_r_key;
  insert into public.role_permissions (role_id, permission_key) values (v_r_key, v_key);
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_r2_nokey_' || v_tag, 'Sonda R2 sin clave', false, 901) returning id into v_r_nokey;
  insert into public.user_roles (user_id, role_id, is_primary) values (v_adv_key, v_r_key, false);
  insert into public.user_roles (user_id, role_id, is_primary) values (v_adv_nokey, v_r_nokey, false);

  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda R2 origen', '{owner,admin}', v_owner, 9990) returning id into v_from;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda R2 restringida', '{owner,admin}', v_owner, 9991) returning id into v_restricted;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda R2 con lista', '{owner,admin,advisor}', v_owner, 9992) returning id into v_own_list;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda R2 con dato', '{owner,admin}', v_owner, 9993) returning id into v_with_data;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda R2 con documento', '{owner,admin}', v_owner, 9994) returning id into v_with_doc;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda R2 sin transición', '{owner,admin}', v_owner, 9995) returning id into v_no_edge;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_active)
  values ('Sonda R2 inactiva', '{owner,admin}', v_owner, 9996, false) returning id into v_inactive;

  insert into public.vehicle_state_transitions (from_state_id, to_state_id, allowed_roles, created_by)
  values (v_from, v_restricted, null, v_owner),
         (v_from, v_own_list, '{owner,admin}', v_owner),
         (v_from, v_with_data, null, v_owner),
         (v_from, v_with_doc, null, v_owner),
         (v_from, v_inactive, null, v_owner);

  insert into public.document_types (name) values ('Sonda R2 documento') returning id into v_doc_type;
  insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking, created_by)
  values (v_with_data, 'field', 'transport.carrier', true, v_owner);
  insert into public.vehicle_state_requirements (state_id, kind, document_type_id, is_blocking, created_by)
  values (v_with_doc, 'document', v_doc_type, true, v_owner);

  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAR2' || v_tag, 'Sonda R2', 'X', 'Y', v_owner, v_owner, v_from)
  returning id into v_vehicle;

  v_move := 'select public.change_vehicle_state(%L::uuid, %L::uuid, %L)';

  -- ── Sin la clave: el rechazo de siempre ──────────────────────────────
  v_out := v_out || jsonb_build_object(
    'withoutKeyRestricted', pg_temp.as_user(v_adv_nokey, format(v_move, v_vehicle, v_restricted, 'sonda R2'), false),
    'withoutKeyOwnList',    pg_temp.as_user(v_adv_nokey, format(v_move, v_vehicle, v_own_list, 'sonda R2'), false));

  -- ── Con la clave: no cuenta la lista de la fase ni la de la transición ─
  v_out := v_out || jsonb_build_object(
    'withKeyRestricted', pg_temp.as_user(v_adv_key, format(v_move, v_vehicle, v_restricted, 'sonda R2'), false),
    'withKeyOwnList',    pg_temp.as_user(v_adv_key, format(v_move, v_vehicle, v_own_list, 'sonda R2'), false));

  -- ── Pero el grafo y los requisitos valen igual ───────────────────────
  v_out := v_out || jsonb_build_object(
    'withKeyNoTransition',    pg_temp.as_user(v_adv_key, format(v_move, v_vehicle, v_no_edge, 'sonda R2'), false),
    'withKeyInactiveDest',    pg_temp.as_user(v_adv_key, format(v_move, v_vehicle, v_inactive, 'sonda R2'), false),
    'withKeyMissingData',     pg_temp.as_user(v_adv_key, format(v_move, v_vehicle, v_with_data, 'sonda R2'), false),
    'withKeyMissingDocument', pg_temp.as_user(v_adv_key, format(v_move, v_vehicle, v_with_doc, 'sonda R2'), false));

  -- ── Dueño y admin: exentos por rol ───────────────────────────────────
  v_out := v_out || jsonb_build_object(
    'ownerStillMoves', pg_temp.as_user(v_owner, format(v_move, v_vehicle, v_restricted, 'sonda R2'), false),
    'adminStillMoves', pg_temp.as_user(v_admin, format(v_move, v_vehicle, v_restricted, 'sonda R2'), false));

  -- ── A7 intacta: una concesión por fase sigue moviendo SIN la clave ───
  insert into public.vehicle_state_allowed_roles (state_id, role_id) values (v_restricted, v_r_nokey);
  v_out := v_out || jsonb_build_object(
    'a7GrantStillMoves', pg_temp.as_user(v_adv_nokey, format(v_move, v_vehicle, v_restricted, 'sonda R2'), false));
  delete from public.vehicle_state_allowed_roles where state_id = v_restricted and role_id = v_r_nokey;

  -- ── El movimiento con la clave deja historial y auditoría ────────────
  v_res := pg_temp.as_user(v_adv_key, format(v_move, v_vehicle, v_restricted, 'sonda R2 efectivo'), true);
  if v_res->>'sqlstate' is not null then
    raise exception 'Fixture de la sonda R2 falló: % — %', v_res->>'sqlstate', v_res->>'message';
  end if;
  select count(*) into v_hist from public.vehicle_state_history
   where vehicle_id = v_vehicle and to_state_id = v_restricted and note = 'sonda R2 efectivo';
  select count(*) into v_audit from public.audit_logs
   where action = 'vehicle_state_changed' and target_id = v_vehicle;
  v_out := v_out || jsonb_build_object('withKeyWroteHistory',
    jsonb_build_object('history', v_hist, 'audit', v_audit));

  -- ── Quitar la clave del rol: el asesor vuelve a ser rechazado ────────
  -- (el vehículo ya está en «restringida»; se mide el movimiento de vuelta
  -- por una transición de restringida → con lista, sin lista propia)
  insert into public.vehicle_state_transitions (from_state_id, to_state_id, allowed_roles, created_by)
  values (v_restricted, v_own_list, '{owner,admin}', v_owner);
  v_out := v_out || jsonb_build_object('withKeyBeforeRemoval',
    pg_temp.as_user(v_adv_key, format(v_move, v_vehicle, v_own_list, 'sonda R2'), false));
  delete from public.role_permissions where role_id = v_r_key and permission_key = v_key;
  v_out := v_out || jsonb_build_object('keyRemoved',
    pg_temp.as_user(v_adv_key, format(v_move, v_vehicle, v_own_list, 'sonda R2'), false));

  -- ── Dueño y admin sin la clave: siguen exentos por get_my_role() ─────
  delete from public.role_permissions
   where permission_key = v_key
     and role_id in (select id from public.roles where key in ('owner', 'admin'));
  v_out := v_out || jsonb_build_object('ownerAdminWithoutKey', jsonb_build_object(
    'owner', pg_temp.as_user(v_owner, format(v_move, v_vehicle, v_own_list, 'sonda R2'), false),
    'admin', pg_temp.as_user(v_admin, format(v_move, v_vehicle, v_own_list, 'sonda R2'), false)));

  insert into _sonda_r2 (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_r2;

rollback;
`
}

export function parseVehicleTransitionAnyProbe(
  raw: string,
): VehicleTransitionAnyProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de la clave de mover en cualquier fase (R2) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as VehicleTransitionAnyProbeSnapshot
}
