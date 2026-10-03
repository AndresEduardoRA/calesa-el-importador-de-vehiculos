/**
 * Sonda de COMPORTAMIENTO de la llegada del vehículo (B5 de
 * docs/repuestos-y-flujos.md §2.3, §7, §8, §12). Hermana de
 * `part-item-state-probe.ts` (B3b): corre dentro de un `BEGIN … ROLLBACK` desde
 * `pnpm gen:sql-snapshot`, y al snapshot llegan SQLSTATE, mensajes, nombres y
 * fechas fijas (fixtures de nombre fijo y marcas de tiempo escritas a mano,
 * nunca uuids ni `now()`), así que `snapshot-freshness` la puede regenerar y
 * comparar byte a byte.
 *
 * POR QUÉ COMPORTAMIENTO. «Marcar una segunda fase desmarca la primera», «la
 * fecha es la primera entrada a ESA fase» o «sin proyecto no se lee el
 * transporte» no las prueba un regex sobre un cuerpo: se ejercitan con los
 * actores reales (`authenticated` con los claims de un usuario del seed) y se
 * mide el resultado.
 *
 * LO QUE MIDE
 *   mark       marcar una fase; marcar otra desmarca la anterior y AMBAS se
 *              auditan; repetir no escribe nada; sin logistics.state_config.write
 *              no se puede (42501); el índice único es el respaldo; el resto del
 *              patch de update_vehicle_state sigue igual (otros campos, clave
 *              desconocida 22023, nombre vacío 23514, PT409).
 *   status     part_projects_vehicle_status en cada caso de §8: la fecha es la
 *              PRIMERA entrada a esa fase exacta (en el día de Bolivia, no el de
 *              UTC), «pasó, sin fecha», pendiente con la estimada, la fecha
 *              manual de un externo y la de un vehículo en la papelera (que
 *              IGNORA el historial), una fecha manual que un vehículo legible no
 *              usa, y sin fase marcada.
 *   reorder    reordenar fases no cambia la fecha.
 *   move       mover un vehículo a la fase marcada (change_vehicle_state de
 *              verdad) le da la fecha de hoy en Bolivia.
 *   requirement   un requisito project.vehicle_arrived (change_part_item_state
 *              de verdad, el evaluador corre como DEFINER) bloquea hasta la
 *              llegada y se cumple con fecha, con «pasó» y con fecha manual; un
 *              vehículo en la papelera no cuenta su historial.
 *   transport  la política aditiva de vehicle_transport: con un proyecto sí, sin
 *              proyecto no, sin la clave no, y nunca escribe ni ve la papelera.
 *
 * ACTORES. El owner (todas las claves) y dos asesores a los que se les da un rol
 * ADITIVO temporal: `advRead` con parts.project.read únicamente (no tiene
 * logistics.read.all ni creó los vehículos) y `advNoKey` sin ninguna.
 */

export interface Outcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
}

export interface ArrivalStatusRow {
  status: string
  basis: string
  /** `YYYY-MM-DD` o `null`. */
  arrivedOn: string | null
  eta: string | null
  phase: string | null
  /** La fase final donde terminó, sólo con `status = 'ended'`. */
  endedIn: string | null
}

export interface MarkAudit {
  /** `old_data.counts_as_parts_arrival` / `new_data.…` de cada fila `state_updated`. */
  old: boolean | null
  new: boolean | null
  actor: boolean
  /** old_data y new_data traen las mismas claves (juegos completos). */
  sameKeys: boolean
}

export interface PartVehicleArrivalProbeSnapshot {
  mark: {
    /** Fases marcadas en el seed ANTES de la sonda. */
    seedMarked: number
    first: Outcome
    afterFirst: string[]
    second: Outcome
    afterSecond: string[]
    /** La fase que dejó de contar: dos filas, la de marcarla y la de desmarcarla. */
    auditFirstPhase: MarkAudit[]
    auditSecondPhase: MarkAudit[]
    repeat: { outcome: Outcome; auditRowsOfSecond: number }
    noPermission: { outcome: Outcome; marked: string[] }
    stale: { outcome: Outcome; marked: string[] }
    indexBackstop: Outcome
    otherKeys: {
      color: Outcome
      colorAudit: MarkAudit[]
      /** Las claves de new_data de esa auditoría, ordenadas. */
      auditKeys: string[]
      unknownKey: Outcome
      blankName: Outcome
    }
    unmark: { outcome: Outcome; marked: string[] }
  }
  status: Record<string, ArrivalStatusRow>
  bounds: {
    subset: string[]
    nullArray: number
    emptyArray: number
    unknownId: number
    withoutKey: number
  }
  reorder: {
    before: ArrivalStatusRow
    /** Con la fase marcada movida al final del orden. */
    afterMovedToEnd: ArrivalStatusRow
    /** El único que cambia: «ya está más adelante» sí depende del orden. */
    passedAfterMovedToEnd: string
    /** «Terminó sin llegar» NO depende del orden: la final de antes y la de después siguen igual. */
    endedAfterMovedToEnd: { after: string; before: string }
  }
  move: {
    before: string
    outcome: Outcome
    after: string
    arrivedOnIsBoliviaToday: boolean
  }
  unconfigured: Record<string, ArrivalStatusRow>
  requirement: {
    /** Por proyecto: lo que devuelve change_part_item_state hacia la fase que pide la llegada. */
    byProject: Record<string, Outcome>
    afterMove: Outcome
    unconfigured: Outcome
  }
  transport: {
    premise: { advRead: number; owner: number }
    withProject: { advRead: number; advNoKey: number }
    withoutProject: { advRead: number; owner: number }
    trashedWithProject: { advRead: number; owner: number }
    writes: { updateRows: number; insert: Outcome }
    policy: {
      permissive: boolean
      cmd: string
      roles: string[]
    }
  }
  structure: {
    indexDef: string | null
    invoker: boolean
    anonExecute: boolean
    authenticatedExecute: boolean
    evaluatorAuthenticatedExecute: boolean
    column: { type: string; nullable: boolean; default: string | null } | null
  }
}

export function partVehicleArrivalProbeSql(): string {
  return `
begin;

create temp table _sonda_b5 (payload jsonb) on commit drop;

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

-- Un jsonb como p_uid (authenticated), conservando los efectos. Si falla:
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

-- La llegada de cada proyecto como lo ve p_uid, por etiqueta del proyecto. El
-- join con part_projects pone la etiqueta; la función se llama sola, así que lo
-- que no devuelve (sin la clave) no aparece.
create function pg_temp.status_as(p_uid uuid, p_ids uuid[]) returns jsonb
language plpgsql as $f$
begin
  return pg_temp.json_as(p_uid, format(
    'select coalesce(jsonb_object_agg(p.vehicle_label, jsonb_build_object(''status'', s.status, ''basis'', s.basis, ''arrivedOn'', s.arrived_on, ''eta'', s.eta, ''phase'', s.phase_name, ''endedIn'', s.ended_in)), ''{}''::jsonb) from public.part_projects_vehicle_status(%L::uuid[]) s join public.part_projects p on p.id = s.project_id',
    p_ids));
end
$f$;

-- Las fases marcadas, por nombre.
create function pg_temp.marked() returns jsonb
language sql as $f$
  select coalesce(jsonb_agg(name order by name), '[]'::jsonb)
    from public.vehicle_states where counts_as_parts_arrival
$f$;

-- Las filas state_updated de una fase desde la marca p_mark, en orden.
create function pg_temp.audit_of(p_state uuid, p_mark bigint) returns jsonb
language sql as $f$
  select coalesce(jsonb_agg(jsonb_build_object(
           'old', a.old_data -> 'counts_as_parts_arrival',
           'new', a.new_data -> 'counts_as_parts_arrival',
           'actor', a.actor_id is not null,
           'sameKeys', (select array_agg(k order by k) from jsonb_object_keys(a.old_data) k)
                     = (select array_agg(k order by k) from jsonb_object_keys(a.new_data) k))
         order by a.id), '[]'::jsonb)
    from public.audit_logs a
   where a.id > p_mark and a.target_id = p_state and a.action = 'state_updated'
$f$;

-- Las claves de new_data de la fila state_updated de una fase. Es una función
-- (no una subconsulta) para que lea DESPUÉS de la RPC que la escribió: una
-- subconsulta del mismo jsonb_build_object usa la foto del statement.
create function pg_temp.audit_keys_of(p_state uuid, p_mark bigint) returns jsonb
language sql as $f$
  select coalesce(jsonb_agg(k order by k), '[]'::jsonb)
    from public.audit_logs a, jsonb_object_keys(a.new_data) k
   where a.id > p_mark and a.target_id = p_state and a.action = 'state_updated'
$f$;

do $sonda$
declare
  v_nil       constant text := '00000000-0000-0000-0000-00000000ffff';
  v_tag       constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 10);
  v_owner     uuid;
  v_admin     uuid;
  v_advisors  uuid[];
  v_adv_read  uuid;
  v_adv_nokey uuid;
  v_r_read    uuid;
  v_mark      bigint;
  v_seed      int;
  -- Fases de vehículos
  v_a uuid; v_b uuid; v_c uuid; v_d uuid; v_e uuid; v_f uuid;
  -- Vehículos
  v_v1 uuid; v_v2 uuid; v_v3 uuid; v_v4 uuid; v_v5 uuid; v_v6 uuid; v_v7 uuid; v_v8 uuid; v_v9 uuid; v_v10 uuid;
  -- Proyectos
  v_p1 uuid; v_p2 uuid; v_p3 uuid; v_p4 uuid; v_p5 uuid; v_p6 uuid; v_p7 uuid; v_p8 uuid; v_p9 uuid; v_pe1 uuid; v_pe2 uuid;
  v_all uuid[];
  -- Repuestos
  v_ps_init uuid; v_ps_dest uuid;
  v_i1 uuid; v_i2 uuid; v_i3 uuid; v_i4 uuid; v_i5 uuid; v_i6 uuid; v_i7 uuid; v_i8 uuid; v_i9 uuid; v_ie1 uuid; v_ie2 uuid;
  v_mk jsonb := '{}'::jsonb;
  v_st jsonb;
  v_ro jsonb;
  v_mv jsonb;
  v_rq jsonb := '{}'::jsonb;
  v_tp jsonb;
  v_idx jsonb;
  v_res jsonb;
  v_before jsonb;
  v_date date;
  v_audit_b int;
  v_out jsonb := '{}'::jsonb;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by email limit 1;
  select id into v_admin from public.profiles
   where role = 'admin' and is_active and not is_blocked order by email limit 1;
  select array_agg(id order by email) into v_advisors from (
    select id, email from public.profiles
     where role = 'advisor' and is_active and not is_blocked order by email limit 2) a;
  if v_owner is null or v_admin is null or coalesce(cardinality(v_advisors), 0) < 2 then
    raise exception 'La sonda B5 necesita un owner, un admin y dos asesores activos en el seed.';
  end if;
  v_adv_read  := v_advisors[1];
  v_adv_nokey := v_advisors[2];

  -- Un rol aditivo temporal: SÓLO leer repuestos.
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_b5_read_' || v_tag, 'Sonda B5 leer', false, 900) returning id into v_r_read;
  insert into public.role_permissions (role_id, permission_key) values (v_r_read, 'parts.project.read');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_adv_read, v_r_read, false);

  -- Cuatro fases de vehículos, en este orden: A < B < C < D.
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_initial)
  values ('Sonda B5 A', '{owner,admin}', v_owner, 9900, true) returning id into v_a;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda B5 B', '{owner,admin}', v_owner, 9901) returning id into v_b;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda B5 C', '{owner,admin}', v_owner, 9902) returning id into v_c;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda B5 D', '{owner,admin}', v_owner, 9903) returning id into v_d;
  -- Dos fases FINALES que no son una entrega (Subasta perdida, Cancelado): E
  -- queda DESPUÉS de la marcada por sort_order y F ANTES de ella.
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_final)
  values ('Sonda B5 E', '{owner,admin}', v_owner, 9904, true) returning id into v_e;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_final)
  values ('Sonda B5 F', '{owner,admin}', v_owner, 9899, true) returning id into v_f;
  insert into public.vehicle_state_transitions (from_state_id, to_state_id, allowed_roles, created_by)
  values (v_a, v_b, null, v_owner);

  select coalesce(max(id), 0) into v_mark from public.audit_logs;
  select count(*) into v_seed from public.vehicle_states where counts_as_parts_arrival;

  -- ═══════════════════════════════════════════════════════════════════
  -- MARCAR Y DESMARCAR
  -- ═══════════════════════════════════════════════════════════════════
  v_mk := jsonb_build_object(
    'seedMarked', v_seed,
    'first', pg_temp.as_user(v_owner, format(
      'select public.update_vehicle_state(%L::uuid, %L::jsonb)', v_a, '{"counts_as_parts_arrival": true}'), true));
  -- Si el seed ya trajera una marcada, la RPC la desmarcó: lo que se mide es el
  -- conjunto de las de la sonda.
  v_mk := v_mk || jsonb_build_object('afterFirst', (
    select coalesce(jsonb_agg(name order by name), '[]'::jsonb)
      from public.vehicle_states where counts_as_parts_arrival and id in (v_a, v_b, v_c, v_d)));

  v_mk := v_mk || jsonb_build_object(
    'second', pg_temp.as_user(v_owner, format(
      'select public.update_vehicle_state(%L::uuid, %L::jsonb)', v_b, '{"counts_as_parts_arrival": true}'), true),
    'afterSecond', pg_temp.marked());
  v_mk := v_mk || jsonb_build_object(
    'auditFirstPhase', pg_temp.audit_of(v_a, v_mark),
    'auditSecondPhase', pg_temp.audit_of(v_b, v_mark));

  v_mk := v_mk || jsonb_build_object('repeat', jsonb_build_object(
    'outcome', pg_temp.as_user(v_owner, format(
      'select public.update_vehicle_state(%L::uuid, %L::jsonb)', v_b, '{"counts_as_parts_arrival": true}'), true),
    'auditRowsOfSecond', jsonb_array_length(pg_temp.audit_of(v_b, v_mark))));

  v_mk := v_mk || jsonb_build_object(
    'noPermission', jsonb_build_object(
      'outcome', pg_temp.as_user(v_adv_read, format(
        'select public.update_vehicle_state(%L::uuid, %L::jsonb)', v_c, '{"counts_as_parts_arrival": true}'), true),
      'marked', pg_temp.marked()),
    'stale', jsonb_build_object(
      'outcome', pg_temp.as_user(v_owner, format(
        'select public.update_vehicle_state(%L::uuid, %L::jsonb, %L::timestamptz)', v_c, '{"counts_as_parts_arrival": true}', '2000-01-01T00:00:00Z'), true),
      'marked', pg_temp.marked()));

  -- El índice único es el respaldo: por SQL directo, sin la RPC que desmarca.
  begin
    update public.vehicle_states set counts_as_parts_arrival = true where id = v_c;
    v_idx := jsonb_build_object('sqlstate', null, 'message', null);
  exception when others then
    v_idx := jsonb_build_object('sqlstate', sqlstate, 'message', sqlerrm);
  end;
  v_mk := v_mk || jsonb_build_object('indexBackstop', v_idx);

  -- El resto del patch no cambió: otro campo, clave desconocida, nombre vacío.
  v_mk := v_mk || jsonb_build_object('otherKeys', jsonb_build_object(
    'color', pg_temp.as_user(v_owner, format(
      'select public.update_vehicle_state(%L::uuid, %L::jsonb)', v_c, '{"color": "#abcdef"}'), true),
    'colorAudit', pg_temp.audit_of(v_c, v_mark),
    'auditKeys', pg_temp.audit_keys_of(v_c, v_mark),
    'unknownKey', pg_temp.as_user(v_owner, format(
      'select public.update_vehicle_state(%L::uuid, %L::jsonb)', v_c, '{"bogus": 1}'), true),
    'blankName', pg_temp.as_user(v_owner, format(
      'select public.update_vehicle_state(%L::uuid, %L::jsonb)', v_c, '{"name": "  "}'), true)));

  -- Desmarcar la que cuenta (y volver a marcarla para lo que sigue).
  v_mk := v_mk || jsonb_build_object('unmark', jsonb_build_object(
    'outcome', pg_temp.as_user(v_owner, format(
      'select public.update_vehicle_state(%L::uuid, %L::jsonb)', v_b, '{"counts_as_parts_arrival": false}'), true),
    'marked', pg_temp.marked()));
  perform pg_temp.as_user(v_owner, format(
    'select public.update_vehicle_state(%L::uuid, %L::jsonb)', v_b, '{"counts_as_parts_arrival": true}'), true);
  v_out := v_out || jsonb_build_object('mark', v_mk);

  -- ═══════════════════════════════════════════════════════════════════
  -- VEHÍCULOS, TRANSPORTE Y PROYECTOS
  -- ═══════════════════════════════════════════════════════════════════
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAB5A' || v_tag, 'Sonda B5 V1', 'X', 'Y', v_owner, v_owner, v_c) returning id into v_v1;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAB5B' || v_tag, 'Sonda B5 V2', 'X', 'Y', v_owner, v_owner, v_d) returning id into v_v2;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAB5C' || v_tag, 'Sonda B5 V3', 'X', 'Y', v_owner, v_owner, v_a) returning id into v_v3;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAB5D' || v_tag, 'Sonda B5 V4', 'X', 'Y', v_owner, v_owner, v_a) returning id into v_v4;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAB5E' || v_tag, 'Sonda B5 V5', 'X', 'Y', v_owner, v_owner, v_c) returning id into v_v5;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAB5F' || v_tag, 'Sonda B5 V6', 'X', 'Y', v_owner, v_owner, v_c) returning id into v_v6;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAB5G' || v_tag, 'Sonda B5 V7', 'X', 'Y', v_owner, v_owner, v_a) returning id into v_v7;
  -- V8: terminó en una final DESPUÉS de la marcada sin pasar por ella (la rama que
  -- se leía «pasó»). V9: pasó por la marcada y después terminó en esa misma final
  -- (llegó). V10: terminó en una final ANTES de la marcada.
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAB5H' || v_tag, 'Sonda B5 V8', 'X', 'Y', v_owner, v_owner, v_e) returning id into v_v8;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAB5I' || v_tag, 'Sonda B5 V9', 'X', 'Y', v_owner, v_owner, v_e) returning id into v_v9;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAB5J' || v_tag, 'Sonda B5 V10', 'X', 'Y', v_owner, v_owner, v_f) returning id into v_v10;

  -- Historial: a mano, con marcas fijas. V1 entra a B dos veces (cuenta la primera:
  -- 2026-03-10 02:00 UTC es el 9 de marzo a las 22:00 en Bolivia).
  insert into public.vehicle_state_history (vehicle_id, from_state_id, to_state_id, changed_by, changed_at) values
    (v_v1, null, v_a, v_owner, '2026-03-08 12:00:00+00'),
    (v_v1, v_a,  v_b, v_owner, '2026-03-10 02:00:00+00'),
    (v_v1, v_b,  v_c, v_owner, '2026-03-12 12:00:00+00'),
    (v_v1, v_c,  v_b, v_owner, '2026-03-20 12:00:00+00'),
    (v_v2, null, v_a, v_owner, '2026-03-08 12:00:00+00'),
    (v_v2, v_a,  v_d, v_owner, '2026-03-09 12:00:00+00'),
    (v_v3, null, v_a, v_owner, '2026-03-08 12:00:00+00'),
    (v_v4, null, v_a, v_owner, '2026-03-08 12:00:00+00'),
    (v_v5, null, v_a, v_owner, '2026-03-08 12:00:00+00'),
    (v_v5, v_a,  v_b, v_owner, '2026-03-10 02:00:00+00'),
    (v_v6, null, v_a, v_owner, '2026-03-08 12:00:00+00'),
    (v_v6, v_a,  v_b, v_owner, '2026-03-10 02:00:00+00'),
    (v_v8, null, v_a, v_owner, '2026-03-08 12:00:00+00'),
    (v_v8, v_a,  v_e, v_owner, '2026-03-09 12:00:00+00'),
    (v_v9, null, v_a, v_owner, '2026-03-08 12:00:00+00'),
    (v_v9, v_a,  v_b, v_owner, '2026-03-10 02:00:00+00'),
    (v_v9, v_b,  v_e, v_owner, '2026-03-15 12:00:00+00'),
    (v_v10, null, v_a, v_owner, '2026-03-08 12:00:00+00'),
    (v_v10, v_a,  v_f, v_owner, '2026-03-09 12:00:00+00');

  -- Transporte: V3 (con proyecto), V5 (a la papelera, con proyecto) y V7 (SIN
  -- proyecto). Ninguno lo lee un asesor sin logistics.read.all por otro camino.
  insert into public.vehicle_transport (vehicle_id, eta, updated_by) values
    (v_v3, '2026-05-20', v_owner), (v_v5, '2026-06-01', v_owner), (v_v7, '2026-07-01', v_owner);

  -- La premisa de la política aditiva: SIN proyecto no se lee, ni con la clave.
  v_tp := jsonb_build_object('premise', jsonb_build_object(
    'advRead', pg_temp.n_as(v_adv_read, format('select count(*) from public.vehicle_transport where vehicle_id = %L', v_v3)),
    'owner',   pg_temp.n_as(v_owner,    format('select count(*) from public.vehicle_transport where vehicle_id = %L', v_v3))));

  insert into public.part_projects (vehicle_id, vehicle_label, client_name, vehicle_arrived_on, created_by)
  values (v_v1, 'Sonda B5 H', 'Cliente B5', null, v_owner) returning id into v_p1;
  insert into public.part_projects (vehicle_id, vehicle_label, client_name, created_by)
  values (v_v2, 'Sonda B5 pasó', 'Cliente B5', v_owner) returning id into v_p2;
  -- V3: con una fecha manual que NO se usa (el vehículo es legible).
  insert into public.part_projects (vehicle_id, vehicle_label, client_name, vehicle_arrived_on, created_by)
  values (v_v3, 'Sonda B5 pendiente', 'Cliente B5', '2026-01-01', v_owner) returning id into v_p3;
  insert into public.part_projects (vehicle_id, vehicle_label, client_name, created_by)
  values (v_v4, 'Sonda B5 mover', 'Cliente B5', v_owner) returning id into v_p4;
  insert into public.part_projects (vehicle_id, vehicle_label, client_name, vehicle_arrived_on, created_by)
  values (v_v5, 'Sonda B5 papelera con fecha', 'Cliente B5', '2026-02-02', v_owner) returning id into v_p5;
  insert into public.part_projects (vehicle_id, vehicle_label, client_name, created_by)
  values (v_v6, 'Sonda B5 papelera sin fecha', 'Cliente B5', v_owner) returning id into v_p6;
  insert into public.part_projects (vehicle_id, vehicle_label, client_name, created_by)
  values (v_v8, 'Sonda B5 terminó sin llegar', 'Cliente B5', v_owner) returning id into v_p7;
  insert into public.part_projects (vehicle_id, vehicle_label, client_name, created_by)
  values (v_v9, 'Sonda B5 llegó y terminó', 'Cliente B5', v_owner) returning id into v_p8;
  insert into public.part_projects (vehicle_id, vehicle_label, client_name, created_by)
  values (v_v10, 'Sonda B5 final anterior', 'Cliente B5', v_owner) returning id into v_p9;
  insert into public.part_projects (vehicle_label, client_name, vehicle_arrived_on, created_by)
  values ('Sonda B5 externo con fecha', 'Cliente B5', '2026-02-01', v_owner) returning id into v_pe1;
  insert into public.part_projects (vehicle_label, client_name, created_by)
  values ('Sonda B5 externo sin fecha', 'Cliente B5', v_owner) returning id into v_pe2;
  v_all := array[v_p1, v_p2, v_p3, v_p4, v_p5, v_p6, v_p7, v_p8, v_p9, v_pe1, v_pe2];

  -- V5 y V6 a la papelera, como la UI (trash_vehicles, como admin).
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.trash_vehicles(
    jsonb_build_array(jsonb_build_object('origin', 'usa', 'id', v_v5)),
    'single', 'sonda de test/sql-parity/part-vehicle-arrival-probe.ts', true, null);
  v_res := public.trash_vehicles(
    jsonb_build_array(jsonb_build_object('origin', 'usa', 'id', v_v6)),
    'single', 'sonda de test/sql-parity/part-vehicle-arrival-probe.ts', true, null);
  reset role;
  perform set_config('request.jwt.claims', '', true);

  -- ═══════════════════════════════════════════════════════════════════
  -- LA REGLA DE LA LLEGADA (B marcada)
  -- ═══════════════════════════════════════════════════════════════════
  v_st := pg_temp.status_as(v_adv_read, v_all);
  v_out := v_out || jsonb_build_object('status', v_st);

  v_out := v_out || jsonb_build_object('bounds', jsonb_build_object(
    'subset', (select coalesce(jsonb_agg(k order by k), '[]'::jsonb)
                 from jsonb_object_keys(pg_temp.status_as(v_adv_read, array[v_p1, v_pe1])) k),
    'nullArray', (select count(*) from jsonb_object_keys(pg_temp.status_as(v_adv_read, null))),
    'emptyArray', (select count(*) from jsonb_object_keys(pg_temp.status_as(v_adv_read, array[]::uuid[]))),
    'unknownId', (select count(*) from jsonb_object_keys(pg_temp.status_as(v_adv_read, array[v_nil::uuid]))),
    -- Sin parts.project.read la función devuelve cero filas (la RLS de part_projects).
    'withoutKey', pg_temp.n_as(v_adv_nokey, format(
      'select count(*) from public.part_projects_vehicle_status(%L::uuid[])', v_all))));

  -- Reordenar no cambia la fecha: B pasa al final del orden.
  v_before := v_st -> 'Sonda B5 H';
  update public.vehicle_states set sort_order = 9990 where id = v_b;
  v_ro := pg_temp.status_as(v_adv_read, v_all);
  update public.vehicle_states set sort_order = 9901 where id = v_b;
  v_out := v_out || jsonb_build_object('reorder', jsonb_build_object(
    'before', v_before,
    'afterMovedToEnd', v_ro -> 'Sonda B5 H',
    'passedAfterMovedToEnd', v_ro -> 'Sonda B5 pasó' ->> 'status',
    'endedAfterMovedToEnd', jsonb_build_object(
      'after',  v_ro -> 'Sonda B5 terminó sin llegar' ->> 'status',
      'before', v_ro -> 'Sonda B5 final anterior' ->> 'status')));

  -- ═══════════════════════════════════════════════════════════════════
  -- EL REQUISITO project.vehicle_arrived (change_part_item_state, DEFINER)
  -- ═══════════════════════════════════════════════════════════════════
  insert into public.part_states (name, created_by, sort_order, is_initial)
  values ('Sonda B5 inicial', v_owner, 9900, true) returning id into v_ps_init;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda B5 pide llegada', v_owner, 9901) returning id into v_ps_dest;
  insert into public.part_state_transitions (from_state_id, to_state_id, created_by)
  values (v_ps_init, v_ps_dest, v_owner);
  insert into public.part_state_requirements (state_id, kind, field_key, is_blocking, created_by)
  values (v_ps_dest, 'field', 'project.vehicle_arrived', true, v_owner);

  insert into public.part_items (project_id, description, current_state_id, created_by) values (v_p1,  'Sonda B5 i1',  v_ps_init, v_owner) returning id into v_i1;
  insert into public.part_items (project_id, description, current_state_id, created_by) values (v_p2,  'Sonda B5 i2',  v_ps_init, v_owner) returning id into v_i2;
  insert into public.part_items (project_id, description, current_state_id, created_by) values (v_p3,  'Sonda B5 i3',  v_ps_init, v_owner) returning id into v_i3;
  insert into public.part_items (project_id, description, current_state_id, created_by) values (v_p4,  'Sonda B5 i4',  v_ps_init, v_owner) returning id into v_i4;
  insert into public.part_items (project_id, description, current_state_id, created_by) values (v_p5,  'Sonda B5 i5',  v_ps_init, v_owner) returning id into v_i5;
  insert into public.part_items (project_id, description, current_state_id, created_by) values (v_p6,  'Sonda B5 i6',  v_ps_init, v_owner) returning id into v_i6;
  insert into public.part_items (project_id, description, current_state_id, created_by) values (v_p7,  'Sonda B5 i7',  v_ps_init, v_owner) returning id into v_i7;
  insert into public.part_items (project_id, description, current_state_id, created_by) values (v_p8,  'Sonda B5 i8',  v_ps_init, v_owner) returning id into v_i8;
  insert into public.part_items (project_id, description, current_state_id, created_by) values (v_p9,  'Sonda B5 i9',  v_ps_init, v_owner) returning id into v_i9;
  insert into public.part_items (project_id, description, current_state_id, created_by) values (v_pe1, 'Sonda B5 ie1', v_ps_init, v_owner) returning id into v_ie1;
  insert into public.part_items (project_id, description, current_state_id, created_by) values (v_pe2, 'Sonda B5 ie2', v_ps_init, v_owner) returning id into v_ie2;

  v_rq := jsonb_build_object(
    'Sonda B5 H',                 pg_temp.as_user(v_owner, format('select public.change_part_item_state(%L::uuid, %L::uuid)', v_i1,  v_ps_dest), false),
    'Sonda B5 pasó',              pg_temp.as_user(v_owner, format('select public.change_part_item_state(%L::uuid, %L::uuid)', v_i2,  v_ps_dest), false),
    'Sonda B5 pendiente',         pg_temp.as_user(v_owner, format('select public.change_part_item_state(%L::uuid, %L::uuid)', v_i3,  v_ps_dest), false),
    'Sonda B5 mover',             pg_temp.as_user(v_owner, format('select public.change_part_item_state(%L::uuid, %L::uuid)', v_i4,  v_ps_dest), false),
    'Sonda B5 papelera con fecha', pg_temp.as_user(v_owner, format('select public.change_part_item_state(%L::uuid, %L::uuid)', v_i5,  v_ps_dest), false),
    'Sonda B5 papelera sin fecha', pg_temp.as_user(v_owner, format('select public.change_part_item_state(%L::uuid, %L::uuid)', v_i6,  v_ps_dest), false),
    'Sonda B5 terminó sin llegar', pg_temp.as_user(v_owner, format('select public.change_part_item_state(%L::uuid, %L::uuid)', v_i7,  v_ps_dest), false),
    'Sonda B5 llegó y terminó',   pg_temp.as_user(v_owner, format('select public.change_part_item_state(%L::uuid, %L::uuid)', v_i8,  v_ps_dest), false),
    'Sonda B5 final anterior',    pg_temp.as_user(v_owner, format('select public.change_part_item_state(%L::uuid, %L::uuid)', v_i9,  v_ps_dest), false),
    'Sonda B5 externo con fecha', pg_temp.as_user(v_owner, format('select public.change_part_item_state(%L::uuid, %L::uuid)', v_ie1, v_ps_dest), false),
    'Sonda B5 externo sin fecha', pg_temp.as_user(v_owner, format('select public.change_part_item_state(%L::uuid, %L::uuid)', v_ie2, v_ps_dest), false));

  -- ═══════════════════════════════════════════════════════════════════
  -- MOVER UN VEHÍCULO A LA FASE MARCADA
  -- ═══════════════════════════════════════════════════════════════════
  v_mv := jsonb_build_object(
    'before', pg_temp.status_as(v_adv_read, array[v_p4]) -> 'Sonda B5 mover' ->> 'status',
    'outcome', pg_temp.as_user(v_owner, format(
      'select public.change_vehicle_state(%L::uuid, %L::uuid, %L)', v_v4, v_b, 'sonda B5'), true));
  v_date := (now() at time zone 'America/La_Paz')::date;
  v_mv := v_mv || jsonb_build_object(
    'after', pg_temp.status_as(v_adv_read, array[v_p4]) -> 'Sonda B5 mover' ->> 'status',
    'arrivedOnIsBoliviaToday',
      (pg_temp.status_as(v_adv_read, array[v_p4]) -> 'Sonda B5 mover' ->> 'arrivedOn') = v_date::text);
  v_out := v_out || jsonb_build_object('move', v_mv);
  v_rq := jsonb_build_object('byProject', v_rq,
    'afterMove', pg_temp.as_user(v_owner, format('select public.change_part_item_state(%L::uuid, %L::uuid)', v_i4, v_ps_dest), false));

  -- ═══════════════════════════════════════════════════════════════════
  -- SIN FASE MARCADA
  -- ═══════════════════════════════════════════════════════════════════
  perform pg_temp.as_user(v_owner, format(
    'select public.update_vehicle_state(%L::uuid, %L::jsonb)', v_b, '{"counts_as_parts_arrival": false}'), true);
  v_out := v_out || jsonb_build_object('unconfigured', pg_temp.status_as(v_adv_read, v_all));
  v_rq := v_rq || jsonb_build_object('unconfigured',
    pg_temp.as_user(v_owner, format('select public.change_part_item_state(%L::uuid, %L::uuid)', v_i1, v_ps_dest), false));
  v_out := v_out || jsonb_build_object('requirement', v_rq);
  perform pg_temp.as_user(v_owner, format(
    'select public.update_vehicle_state(%L::uuid, %L::jsonb)', v_b, '{"counts_as_parts_arrival": true}'), true);

  -- ═══════════════════════════════════════════════════════════════════
  -- LA POLÍTICA ADITIVA DE vehicle_transport
  -- ═══════════════════════════════════════════════════════════════════
  v_tp := v_tp || jsonb_build_object(
    'withProject', jsonb_build_object(
      'advRead',  pg_temp.n_as(v_adv_read,  format('select count(*) from public.vehicle_transport where vehicle_id = %L', v_v3)),
      'advNoKey', pg_temp.n_as(v_adv_nokey, format('select count(*) from public.vehicle_transport where vehicle_id = %L', v_v3))),
    'withoutProject', jsonb_build_object(
      'advRead', pg_temp.n_as(v_adv_read, format('select count(*) from public.vehicle_transport where vehicle_id = %L', v_v7)),
      'owner',   pg_temp.n_as(v_owner,    format('select count(*) from public.vehicle_transport where vehicle_id = %L', v_v7))),
    'trashedWithProject', jsonb_build_object(
      'advRead', pg_temp.n_as(v_adv_read, format('select count(*) from public.vehicle_transport where vehicle_id = %L', v_v5)),
      'owner',   pg_temp.n_as(v_owner,    format('select count(*) from public.vehicle_transport where vehicle_id = %L', v_v5))),
    'writes', jsonb_build_object(
      'updateRows', pg_temp.n_as(v_adv_read, format(
        'with u as (update public.vehicle_transport set notes = ''x'' where vehicle_id = %L returning 1) select count(*) from u', v_v3)),
      'insert', pg_temp.as_user(v_adv_read, format(
        'insert into public.vehicle_transport (vehicle_id) values (%L)', v_v4), false)),
    'policy', (select jsonb_build_object('permissive', p.permissive = 'PERMISSIVE', 'cmd', p.cmd, 'roles', to_jsonb(p.roles))
                 from pg_policies p
                where p.schemaname = 'public' and p.tablename = 'vehicle_transport'
                  and p.policyname = 'vehicle_transport: leer desde repuestos'));
  v_out := v_out || jsonb_build_object('transport', v_tp);

  -- ═══════════════════════════════════════════════════════════════════
  -- ESTRUCTURA
  -- ═══════════════════════════════════════════════════════════════════
  v_out := v_out || jsonb_build_object('structure', jsonb_build_object(
    'indexDef', (select indexdef from pg_indexes where schemaname = 'public' and indexname = 'vehicle_states_parts_arrival_uq'),
    'invoker', (select not p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                 where n.nspname = 'public' and p.proname = 'part_projects_vehicle_status'),
    'anonExecute', has_function_privilege('anon', 'public.part_projects_vehicle_status(uuid[])', 'execute'),
    'authenticatedExecute', has_function_privilege('authenticated', 'public.part_projects_vehicle_status(uuid[])', 'execute'),
    'evaluatorAuthenticatedExecute', has_function_privilege('authenticated', 'public._part_item_field_is_set(uuid, text)', 'execute'),
    'column', (select jsonb_build_object('type', c.data_type, 'nullable', c.is_nullable = 'YES', 'default', c.column_default)
                 from information_schema.columns c
                where c.table_schema = 'public' and c.table_name = 'vehicle_states'
                  and c.column_name = 'counts_as_parts_arrival')));

  insert into _sonda_b5 (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_b5;

rollback;
`
}

export function parsePartVehicleArrivalProbe(
  raw: string,
): PartVehicleArrivalProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de la llegada del vehículo (B5) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as PartVehicleArrivalProbeSnapshot
}
