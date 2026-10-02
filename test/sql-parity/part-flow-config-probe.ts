/**
 * Sonda de COMPORTAMIENTO del flujo de repuestos (B2a de
 * docs/repuestos-y-flujos.md §1.1, §4.3, §5.4, §11.4, §12). Hermana de
 * `vehicle-transition-roles-probe.ts` (A7): corre dentro de un
 * `BEGIN … ROLLBACK` desde `pnpm gen:sql-snapshot`, y al snapshot llegan
 * SQLSTATE y mensajes (nombres fijos de fixture, nunca uuids), así que
 * `snapshot-freshness` la puede regenerar y comparar byte a byte.
 *
 * QUÉ MIDE. §1.1 promete que las RPC de configuración de repuestos tienen «la
 * misma firma y los mismos códigos (`40001`, `23505`, `23514`, `42501`)» que las
 * de vehículos. Esa promesa es sobre COMPORTAMIENTO, no sobre texto: un
 * cuerpo puede decir `errcode = '23505'` y no llegar nunca a esa rama. Por eso
 * cada caso se corre contra las dos RPC, con el mismo actor, sobre fixtures
 * gemelos, y se guarda el par `{ vehicles, parts }` (`twins`). El test exige
 * el mismo SQLSTATE en cada par.
 *
 * `divergences` son los pares donde las dos DEBEN diferir, nombrados y con las
 * dos salidas a la vista — para que ninguna diferencia sea accidental. Borrar
 * una fase con transiciones o requisitos YA NO es una de ellas (B2b,
 * 20261002150000: repuestos cascadea como vehículos); es un gemelo más y su
 * resultado —qué queda, qué dice la auditoría— está en `cascade`:
 *
 *   systemRoleAsGrant       vehículos sólo admite roles no-sistema (trigger);
 *                           repuestos admite cualquier rol (§4.3).
 *   allowedRolesInPatch     vehículos edita el enum allowed_roles de la fase;
 *                           repuestos no tiene esa columna (22023).
 *   fieldRequirement        vehículos acepta un requisito de dato de su
 *                           catálogo (transport.*); el de repuestos tiene el
 *                           suyo (item.*, desde B3b) y rechaza esa clave de
 *                           vehículos (23514).
 *
 * `partsOnly` mide lo que no tiene gemelo: el borrado con un solo tipo de
 * dependencia, las escrituras directas por la API, la auditoría de cada verbo, y
 * el guardián de la clave. «Fase con ítems» fue lo último que no tenía gemelo:
 * B3a creó part_items y es un par más (`deleteState/inUse`).
 *
 * FIXTURES (como `postgres`, para que no dependan de las RPC bajo prueba): por
 * flujo, una fase inicial, dos fases A y B con la transición A → B, una fase
 * libre (borrable) y una «en uso» (la que tiene un vehículo, o una transición
 * de entrada); dos tipos de documento y un requisito de documento en A. Más
 * tres roles aditivos: «concedido» (sin permisos), «no dominado» (con
 * `rbac.role.read`, que el admin del seed no tiene) y «borrable».
 */

import type { ProbeOutcome } from './vehicle-transition-roles-probe'

export interface CascadeOutcome {
  deleteOutcome: ProbeOutcome
  stateLeft: number
  transitionsLeft: number
  requirementsLeft: number
  grantsLeft: number
  auditTransitionsRemoved: number
  auditRequirementsRemoved: number
}

export interface TwinOutcome {
  vehicles: ProbeOutcome
  parts: ProbeOutcome
}

export interface PartFlowConfigProbeSnapshot {
  /** Por caso, la salida de la RPC de vehículos y la de su gemela. */
  twins: Record<string, TwinOutcome>
  /** Los casos donde difieren A PROPÓSITO (ver la cabecera). */
  divergences: Record<string, TwinOutcome>
  /**
   * Borrar una fase con dos transiciones, un requisito y un rol concedido, de
   * verdad (los efectos quedan hasta el ROLLBACK de la sonda): qué sobrevive y
   * qué dejó la auditoría. Las dos salidas, lado a lado.
   */
  cascade: {
    vehicles: CascadeOutcome
    parts: CascadeOutcome & { auditExtraRoles: string[] }
  }
  partsOnly: {
    /** Filas de `_part_state_requirement_fields()`: las claves item.* (B3b). */
    catalogRows: number
    /** «sonda b2a p a » (otra capitalización y espacios) es el mismo nombre. */
    duplicateIgnoresCaseAndSpaces: ProbeOutcome
    deleteOnlyTransitions: ProbeOutcome
    deleteOnlyRequirements: ProbeOutcome
    /** Borrar un tipo de documento que un requisito usa: B1 lo cuenta solo. */
    deleteDocTypeInUse: ProbeOutcome
    deleteDocTypeRawFk: ProbeOutcome
    deleteRoleWithGrant: ProbeOutcome
    deleteRoleRawFk: ProbeOutcome
    deleteRoleAfterRemovingGrant: ProbeOutcome
    advisorInsertState: ProbeOutcome
    ownerInsertAllowedRoles: ProbeOutcome
    ownerUpdateTransition: ProbeOutcome
    ownerInsertDocumentRequirement: ProbeOutcome
    ownerInsertFieldRequirement: ProbeOutcome
    ownerInsertBadMimeRequirement: ProbeOutcome
    /** `[action, target_table]` de cada fila de audit_logs, en orden. */
    auditSequence: [string, string][]
    /** `old_data.extra_roles` del `state_deleted`: los roles que se fueron. */
    auditDeletedExtraRoles: string[]
    /** Repetir el mismo conjunto de roles no agrega fila de auditoría. */
    idempotentNoAudit: boolean
    guard: {
      /** Quitar la clave al rol admin: queda el owner → sale bien. */
      removeFromAdmin: ProbeOutcome
      /** Quitarla al último rol que la tiene: la RPC lo anticipa (23514). */
      removeFromLastHolder: ProbeOutcome
      /** Y si se saltea la RPC, el CONSTRAINT TRIGGER lo frena igual. */
      triggerOnLastHolder: ProbeOutcome
      /** Quién conserva la clave después de todo eso. */
      holdersAfter: string[]
    }
  }
}

/**
 * El script entero. Se corre con `psql -v ON_ERROR_STOP=1 -qAt`: la única
 * línea de salida es el JSON. Cualquier error de fixture aborta la sonda.
 */
export function partFlowConfigProbeSql(): string {
  return `
begin;

create temp table _sonda_b2a (payload jsonb) on commit drop;
create temp table _pares (key text primary key, vehicles jsonb, parts jsonb) on commit drop;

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
    raise exception 'Fixture de la sonda B2a falló (%): % — %', p_sql, v_res->>'sqlstate', v_res->>'message';
  end if;
end
$f$;

-- Corre el mismo caso contra la RPC de vehículos y la de repuestos.
create function pg_temp.pair(p_key text, p_uid uuid, p_vsql text, p_psql text) returns void
language plpgsql as $f$
begin
  insert into _pares (key, vehicles, parts)
  values (p_key, pg_temp.as_user(p_uid, p_vsql, false), pg_temp.as_user(p_uid, p_psql, false));
end
$f$;

-- Una sentencia como postgres (sin RLS), midiendo y deshaciendo.
create function pg_temp.as_postgres(p_sql text) returns jsonb
language plpgsql as $f$
declare
  v_state text;
  v_msg   text;
begin
  begin
    execute p_sql;
    raise exception 'sonda rollback' using errcode = 'RB000';
  exception
    when sqlstate 'RB000' then null;
    when others then
      v_state := sqlstate;
      v_msg   := sqlerrm;
  end;
  return jsonb_build_object('sqlstate', v_state, 'message', v_msg);
end
$f$;

do $sonda$
declare
  v_tag        constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 10);
  v_nil        constant text := '00000000-0000-0000-0000-00000000ffff';
  v_stale      constant text := '2000-01-01T00:00:00Z';
  v_owner      uuid;
  v_admin      uuid;
  v_advisor    uuid;
  v_sys_adv    uuid;
  v_role_owner uuid;
  v_role_admin uuid;
  v_r_ok       uuid;
  v_r_nodom    uuid;
  v_r_del      uuid;
  -- Vehículos
  v_vs_init    uuid;
  v_vs_a       uuid;
  v_vs_b       uuid;
  v_vs_free    uuid;
  v_vs_used    uuid;
  v_vs_casc    uuid;
  v_vt         uuid;
  v_vdt        uuid;
  v_vdt2       uuid;
  v_vr         uuid;
  -- Repuestos
  v_ps_init    uuid;
  v_ps_a       uuid;
  v_ps_b       uuid;
  v_ps_free    uuid;
  v_ps_used    uuid;
  v_pp         uuid;
  v_ps_req     uuid;
  v_ps_tr      uuid;
  v_ps_casc    uuid;
  v_ps_audit   uuid;
  v_pt         uuid;
  v_pt_audit   uuid;
  v_pdt        uuid;
  v_pdt2       uuid;
  v_pr         uuid;
  v_pr_audit   uuid;
  v_mark       bigint;
  v_n          bigint;
  v_n2         bigint;
  v_admin_keys text[];
  v_owner_keys text[];
  v_guard      jsonb;
  v_audit      jsonb;
  v_extra      jsonb;
  v_casc_v     jsonb;
  v_casc_p     jsonb;
  v_po         jsonb := '{}'::jsonb;
  v_res        jsonb;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and not is_blocked order by id limit 1;
  select id into v_admin from public.profiles
   where role = 'admin' and not is_blocked order by id limit 1;
  select id into v_advisor from public.profiles
   where role = 'advisor' and not is_blocked order by id limit 1;
  if v_owner is null or v_admin is null or v_advisor is null then
    raise exception 'La sonda B2a necesita un owner, un admin y un asesor no bloqueados en el seed.';
  end if;
  select id into v_sys_adv    from public.roles where key = 'advisor';
  select id into v_role_owner from public.roles where key = 'owner';
  select id into v_role_admin from public.roles where key = 'admin';

  -- ── Fixture: roles ───────────────────────────────────────────────────
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_b2a_ok_' || v_tag, 'Sonda B2a concedido', false, 900) returning id into v_r_ok;
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_b2a_nodom_' || v_tag, 'Sonda B2a no dominado', false, 901) returning id into v_r_nodom;
  insert into public.role_permissions (role_id, permission_key) values (v_r_nodom, 'rbac.role.read');
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_b2a_del_' || v_tag, 'Sonda B2a borrable', false, 902) returning id into v_r_del;

  -- ── Fixture: vehículos ───────────────────────────────────────────────
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_initial)
  values ('Sonda B2a V inicial', '{owner,admin}', v_owner, 9980, true) returning id into v_vs_init;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda B2a V A', '{owner,admin}', v_owner, 9981) returning id into v_vs_a;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda B2a V B', '{owner,admin}', v_owner, 9982) returning id into v_vs_b;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda B2a V libre', '{owner,admin}', v_owner, 9983) returning id into v_vs_free;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda B2a V en uso', '{owner,admin}', v_owner, 9984) returning id into v_vs_used;
  insert into public.vehicle_state_transitions (from_state_id, to_state_id, allowed_roles, created_by)
  values (v_vs_a, v_vs_b, null, v_owner) returning id into v_vt;
  insert into public.vehicle_state_transitions (from_state_id, to_state_id, allowed_roles, created_by)
  values (v_vs_a, v_vs_used, null, v_owner);
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAB2A' || v_tag, 'Sonda B2a', 'X', 'Y', v_owner, v_owner, v_vs_used);
  insert into public.document_types (name, created_by) values ('Sonda B2a V doc', v_owner) returning id into v_vdt;
  insert into public.document_types (name, created_by) values ('Sonda B2a V doc 2', v_owner) returning id into v_vdt2;
  insert into public.vehicle_state_requirements (state_id, kind, document_type_id, is_blocking, created_by)
  values (v_vs_a, 'document', v_vdt, false, v_owner) returning id into v_vr;
  -- La fase de la cascada: una transición de salida, una de entrada, un
  -- requisito y un rol concedido (en los dos flujos, fixtures gemelos).
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda B2a V cascada', '{owner,admin}', v_owner, 9987) returning id into v_vs_casc;
  insert into public.vehicle_state_transitions (from_state_id, to_state_id, allowed_roles, created_by)
  values (v_vs_casc, v_vs_b, null, v_owner);
  insert into public.vehicle_state_transitions (from_state_id, to_state_id, allowed_roles, created_by)
  values (v_vs_b, v_vs_casc, null, v_owner);
  insert into public.vehicle_state_requirements (state_id, kind, document_type_id, is_blocking, created_by)
  values (v_vs_casc, 'document', v_vdt2, false, v_owner);
  insert into public.vehicle_state_allowed_roles (state_id, role_id, created_by)
  values (v_vs_casc, v_r_ok, v_owner);

  -- ── Fixture: repuestos ───────────────────────────────────────────────
  insert into public.part_states (name, created_by, sort_order, is_initial)
  values ('Sonda B2a P inicial', v_owner, 9980, true) returning id into v_ps_init;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda B2a P A', v_owner, 9981) returning id into v_ps_a;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda B2a P B', v_owner, 9982) returning id into v_ps_b;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda B2a P libre', v_owner, 9983) returning id into v_ps_free;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda B2a P en uso', v_owner, 9984) returning id into v_ps_used;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda B2a P con requisito', v_owner, 9985) returning id into v_ps_req;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda B2a P con transición', v_owner, 9986) returning id into v_ps_tr;
  insert into public.part_state_transitions (from_state_id, to_state_id, created_by)
  values (v_ps_a, v_ps_b, v_owner) returning id into v_pt;
  insert into public.part_state_transitions (from_state_id, to_state_id, created_by)
  values (v_ps_a, v_ps_used, v_owner);
  -- El gemelo del vehículo parado en su fase «en uso»: un repuesto parado en la
  -- suya (B3a creó part_items; antes no podía haber ninguno).
  insert into public.part_projects (vehicle_label, client_name, created_by)
  values ('Sonda B2a P proyecto', 'Cliente B2a', v_owner) returning id into v_pp;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_pp, 'Sonda B2a P repuesto', v_ps_used, v_owner);
  insert into public.part_state_transitions (from_state_id, to_state_id, created_by)
  values (v_ps_init, v_ps_tr, v_owner);
  insert into public.part_document_types (name, created_by) values ('Sonda B2a P doc', v_owner) returning id into v_pdt;
  insert into public.part_document_types (name, created_by) values ('Sonda B2a P doc 2', v_owner) returning id into v_pdt2;
  insert into public.part_state_requirements (state_id, kind, document_type_id, is_blocking, created_by)
  values (v_ps_a, 'document', v_pdt, false, v_owner) returning id into v_pr;
  insert into public.part_state_requirements (state_id, kind, document_type_id, is_blocking, created_by)
  values (v_ps_req, 'document', v_pdt2, false, v_owner);
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda B2a P cascada', v_owner, 9987) returning id into v_ps_casc;
  insert into public.part_state_transitions (from_state_id, to_state_id, created_by)
  values (v_ps_casc, v_ps_b, v_owner);
  insert into public.part_state_transitions (from_state_id, to_state_id, created_by)
  values (v_ps_b, v_ps_casc, v_owner);
  insert into public.part_state_requirements (state_id, kind, document_type_id, is_blocking, created_by)
  values (v_ps_casc, 'document', v_pdt2, false, v_owner);
  insert into public.part_state_allowed_roles (state_id, role_id, created_by)
  values (v_ps_casc, v_r_ok, v_owner);

  -- ══ GEMELOS: el mismo caso contra las dos RPC ════════════════════════

  -- ── Alta de fase ─────────────────────────────────────────────────────
  perform pg_temp.pair('createState/ok', v_owner,
    format('select public.create_vehicle_state(%L, null, null, false, false, 9990)', 'Sonda B2a V nueva'),
    format('select public.create_part_state(%L, null, null, false, false, 9990)', 'Sonda B2a P nueva'));
  perform pg_temp.pair('createState/duplicate', v_owner,
    format('select public.create_vehicle_state(%L)', 'Sonda B2a V A'),
    format('select public.create_part_state(%L)', 'Sonda B2a P A'));
  perform pg_temp.pair('createState/emptyName', v_owner,
    format('select public.create_vehicle_state(%L)', '   '),
    format('select public.create_part_state(%L)', '   '));
  perform pg_temp.pair('createState/noPermission', v_advisor,
    format('select public.create_vehicle_state(%L)', 'Sonda B2a V asesor'),
    format('select public.create_part_state(%L)', 'Sonda B2a P asesor'));

  -- ── Edición de fase ──────────────────────────────────────────────────
  perform pg_temp.pair('updateState/ok', v_owner,
    format('select public.update_vehicle_state(%L::uuid, %L::jsonb)', v_vs_a, '{"color":"#112233"}'),
    format('select public.update_part_state(%L::uuid, %L::jsonb)', v_ps_a, '{"color":"#112233"}'));
  perform pg_temp.pair('updateState/duplicate', v_owner,
    format('select public.update_vehicle_state(%L::uuid, %L::jsonb)', v_vs_a, '{"name":"Sonda B2a V B"}'),
    format('select public.update_part_state(%L::uuid, %L::jsonb)', v_ps_a, '{"name":"Sonda B2a P B"}'));
  perform pg_temp.pair('updateState/stale', v_owner,
    format('select public.update_vehicle_state(%L::uuid, %L::jsonb, %L::timestamptz)', v_vs_a, '{"color":"#112233"}', v_stale),
    format('select public.update_part_state(%L::uuid, %L::jsonb, %L::timestamptz)', v_ps_a, '{"color":"#112233"}', v_stale));
  perform pg_temp.pair('updateState/notFound', v_owner,
    format('select public.update_vehicle_state(%L::uuid, %L::jsonb)', v_nil, '{"color":"#112233"}'),
    format('select public.update_part_state(%L::uuid, %L::jsonb)', v_nil, '{"color":"#112233"}'));
  perform pg_temp.pair('updateState/unknownField', v_owner,
    format('select public.update_vehicle_state(%L::uuid, %L::jsonb)', v_vs_a, '{"bogus":1}'),
    format('select public.update_part_state(%L::uuid, %L::jsonb)', v_ps_a, '{"bogus":1}'));
  perform pg_temp.pair('updateState/emptyName', v_owner,
    format('select public.update_vehicle_state(%L::uuid, %L::jsonb)', v_vs_a, '{"name":"  "}'),
    format('select public.update_part_state(%L::uuid, %L::jsonb)', v_ps_a, '{"name":"  "}'));
  perform pg_temp.pair('updateState/noPermission', v_advisor,
    format('select public.update_vehicle_state(%L::uuid, %L::jsonb)', v_vs_a, '{"color":"#112233"}'),
    format('select public.update_part_state(%L::uuid, %L::jsonb)', v_ps_a, '{"color":"#112233"}'));

  -- ── Reordenar ────────────────────────────────────────────────────────
  perform pg_temp.pair('reorder/ok', v_owner,
    format('select public.reorder_vehicle_states(array[%L::uuid, %L::uuid])', v_vs_a, v_vs_b),
    format('select public.reorder_part_states(array[%L::uuid, %L::uuid])', v_ps_a, v_ps_b));
  perform pg_temp.pair('reorder/duplicateIds', v_owner,
    format('select public.reorder_vehicle_states(array[%L::uuid, %L::uuid])', v_vs_a, v_vs_a),
    format('select public.reorder_part_states(array[%L::uuid, %L::uuid])', v_ps_a, v_ps_a));
  perform pg_temp.pair('reorder/missingId', v_owner,
    format('select public.reorder_vehicle_states(array[%L::uuid, %L::uuid])', v_vs_a, v_nil),
    format('select public.reorder_part_states(array[%L::uuid, %L::uuid])', v_ps_a, v_nil));
  perform pg_temp.pair('reorder/stale', v_owner,
    format('select public.reorder_vehicle_states(array[%L::uuid, %L::uuid], %L::timestamptz)', v_vs_a, v_vs_b, v_stale),
    format('select public.reorder_part_states(array[%L::uuid, %L::uuid], %L::timestamptz)', v_ps_a, v_ps_b, v_stale));
  perform pg_temp.pair('reorder/noPermission', v_advisor,
    format('select public.reorder_vehicle_states(array[%L::uuid, %L::uuid])', v_vs_a, v_vs_b),
    format('select public.reorder_part_states(array[%L::uuid, %L::uuid])', v_ps_a, v_ps_b));

  -- ── Borrar fase ──────────────────────────────────────────────────────
  perform pg_temp.pair('deleteState/ok', v_owner,
    format('select public.delete_vehicle_state(%L::uuid)', v_vs_free),
    format('select public.delete_part_state(%L::uuid)', v_ps_free));
  perform pg_temp.pair('deleteState/notFound', v_owner,
    format('select public.delete_vehicle_state(%L::uuid)', v_nil),
    format('select public.delete_part_state(%L::uuid)', v_nil));
  -- Con un vehículo (o un repuesto) parado en la fase: 23514 en las dos.
  perform pg_temp.pair('deleteState/inUse', v_owner,
    format('select public.delete_vehicle_state(%L::uuid)', v_vs_used),
    format('select public.delete_part_state(%L::uuid)', v_ps_used));
  perform pg_temp.pair('deleteState/initial', v_owner,
    format('select public.delete_vehicle_state(%L::uuid)', v_vs_init),
    format('select public.delete_part_state(%L::uuid)', v_ps_init));
  -- Con transiciones (dos) y un requisito: las dos cascadean (B2b). Antes de
  -- 20261002150000 repuestos rechazaba acá con 23514 y era una divergencia.
  perform pg_temp.pair('deleteState/withConfig', v_owner,
    format('select public.delete_vehicle_state(%L::uuid)', v_vs_a),
    format('select public.delete_part_state(%L::uuid)', v_ps_a));
  -- El mismo borrado por la API (DELETE crudo, con la RLS de la clave): las FK
  -- cascadean igual en los dos flujos.
  perform pg_temp.pair('deleteState/rawWithConfig', v_owner,
    format('delete from public.vehicle_states where id = %L::uuid', v_vs_a),
    format('delete from public.part_states where id = %L::uuid', v_ps_a));
  perform pg_temp.pair('deleteState/noPermission', v_advisor,
    format('select public.delete_vehicle_state(%L::uuid)', v_vs_free),
    format('select public.delete_part_state(%L::uuid)', v_ps_free));

  -- ── Transiciones ─────────────────────────────────────────────────────
  perform pg_temp.pair('addTransition/ok', v_owner,
    format('select public.add_vehicle_state_transition(%L::uuid, %L::uuid)', v_vs_a, v_vs_free),
    format('select public.add_part_state_transition(%L::uuid, %L::uuid)', v_ps_a, v_ps_free));
  perform pg_temp.pair('addTransition/duplicate', v_owner,
    format('select public.add_vehicle_state_transition(%L::uuid, %L::uuid)', v_vs_a, v_vs_b),
    format('select public.add_part_state_transition(%L::uuid, %L::uuid)', v_ps_a, v_ps_b));
  perform pg_temp.pair('addTransition/selfLoop', v_owner,
    format('select public.add_vehicle_state_transition(%L::uuid, %L::uuid)', v_vs_a, v_vs_a),
    format('select public.add_part_state_transition(%L::uuid, %L::uuid)', v_ps_a, v_ps_a));
  perform pg_temp.pair('addTransition/missingFrom', v_owner,
    format('select public.add_vehicle_state_transition(%L::uuid, %L::uuid)', v_nil, v_vs_b),
    format('select public.add_part_state_transition(%L::uuid, %L::uuid)', v_nil, v_ps_b));
  perform pg_temp.pair('addTransition/missingTo', v_owner,
    format('select public.add_vehicle_state_transition(%L::uuid, %L::uuid)', v_vs_a, v_nil),
    format('select public.add_part_state_transition(%L::uuid, %L::uuid)', v_ps_a, v_nil));
  perform pg_temp.pair('addTransition/noPermission', v_advisor,
    format('select public.add_vehicle_state_transition(%L::uuid, %L::uuid)', v_vs_a, v_vs_free),
    format('select public.add_part_state_transition(%L::uuid, %L::uuid)', v_ps_a, v_ps_free));
  perform pg_temp.pair('removeTransition/ok', v_owner,
    format('select public.remove_vehicle_state_transition(%L::uuid)', v_vt),
    format('select public.remove_part_state_transition(%L::uuid)', v_pt));
  perform pg_temp.pair('removeTransition/notFound', v_owner,
    format('select public.remove_vehicle_state_transition(%L::uuid)', v_nil),
    format('select public.remove_part_state_transition(%L::uuid)', v_nil));
  perform pg_temp.pair('removeTransition/noPermission', v_advisor,
    format('select public.remove_vehicle_state_transition(%L::uuid)', v_vt),
    format('select public.remove_part_state_transition(%L::uuid)', v_pt));

  -- ── Requisitos ───────────────────────────────────────────────────────
  perform pg_temp.pair('addRequirement/ok', v_owner,
    format('select public.add_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid, p_is_blocking => true)', v_vs_b, v_vdt2),
    format('select public.add_part_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid, p_is_blocking => true)', v_ps_b, v_pdt2));
  perform pg_temp.pair('addRequirement/duplicate', v_owner,
    format('select public.add_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid)', v_vs_a, v_vdt),
    format('select public.add_part_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid)', v_ps_a, v_pdt));
  perform pg_temp.pair('addRequirement/missingDocumentType', v_owner,
    format('select public.add_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid)', v_vs_b, v_nil),
    format('select public.add_part_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid)', v_ps_b, v_nil));
  perform pg_temp.pair('addRequirement/documentWithoutType', v_owner,
    format('select public.add_state_requirement(p_state_id => %L::uuid)', v_vs_b),
    format('select public.add_part_state_requirement(p_state_id => %L::uuid)', v_ps_b));
  perform pg_temp.pair('addRequirement/badKind', v_owner,
    format('select public.add_state_requirement(p_state_id => %L::uuid, p_kind => %L)', v_vs_b, 'bogus'),
    format('select public.add_part_state_requirement(p_state_id => %L::uuid, p_kind => %L)', v_ps_b, 'bogus'));
  perform pg_temp.pair('addRequirement/minGreaterThanMax', v_owner,
    format('select public.add_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid, p_min_files => 3, p_max_files => 2)', v_vs_b, v_vdt2),
    format('select public.add_part_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid, p_min_files => 3, p_max_files => 2)', v_ps_b, v_pdt2));
  perform pg_temp.pair('addRequirement/emptyMimeList', v_owner,
    format('select public.add_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid, p_allowed_mime_types => %L::text[])', v_vs_b, v_vdt2, '{}'),
    format('select public.add_part_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid, p_allowed_mime_types => %L::text[])', v_ps_b, v_pdt2, '{}'));
  perform pg_temp.pair('addRequirement/mimeOutsideBucket', v_owner,
    format('select public.add_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid, p_allowed_mime_types => array[%L])', v_vs_b, v_vdt2, 'text/plain'),
    format('select public.add_part_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid, p_allowed_mime_types => array[%L])', v_ps_b, v_pdt2, 'text/plain'));
  perform pg_temp.pair('addRequirement/unknownField', v_owner,
    format('select public.add_state_requirement(p_state_id => %L::uuid, p_kind => %L, p_field_key => %L)', v_vs_b, 'field', 'bogus.key'),
    format('select public.add_part_state_requirement(p_state_id => %L::uuid, p_kind => %L, p_field_key => %L)', v_ps_b, 'field', 'bogus.key'));
  perform pg_temp.pair('addRequirement/missingState', v_owner,
    format('select public.add_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid)', v_nil, v_vdt2),
    format('select public.add_part_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid)', v_nil, v_pdt2));
  perform pg_temp.pair('addRequirement/noPermission', v_advisor,
    format('select public.add_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid)', v_vs_b, v_vdt2),
    format('select public.add_part_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid)', v_ps_b, v_pdt2));

  perform pg_temp.pair('setBlocking/ok', v_owner,
    format('select public.set_state_requirement_blocking(%L::uuid, true)', v_vr),
    format('select public.set_part_state_requirement_blocking(%L::uuid, true)', v_pr));
  perform pg_temp.pair('setBlocking/notFound', v_owner,
    format('select public.set_state_requirement_blocking(%L::uuid, true)', v_nil),
    format('select public.set_part_state_requirement_blocking(%L::uuid, true)', v_nil));
  perform pg_temp.pair('setBlocking/noPermission', v_advisor,
    format('select public.set_state_requirement_blocking(%L::uuid, true)', v_vr),
    format('select public.set_part_state_requirement_blocking(%L::uuid, true)', v_pr));

  perform pg_temp.pair('setShape/ok', v_owner,
    format('select public.set_state_requirement_shape(%L::uuid, 2, 4, array[%L])', v_vr, 'application/pdf'),
    format('select public.set_part_state_requirement_shape(%L::uuid, 2, 4, array[%L])', v_pr, 'application/pdf'));
  perform pg_temp.pair('setShape/minGreaterThanMax', v_owner,
    format('select public.set_state_requirement_shape(%L::uuid, 3, 2)', v_vr),
    format('select public.set_part_state_requirement_shape(%L::uuid, 3, 2)', v_pr));
  perform pg_temp.pair('setShape/emptyMimeList', v_owner,
    format('select public.set_state_requirement_shape(%L::uuid, 1, null, %L::text[])', v_vr, '{}'),
    format('select public.set_part_state_requirement_shape(%L::uuid, 1, null, %L::text[])', v_pr, '{}'));
  perform pg_temp.pair('setShape/mimeOutsideBucket', v_owner,
    format('select public.set_state_requirement_shape(%L::uuid, 1, null, array[%L])', v_vr, 'text/plain'),
    format('select public.set_part_state_requirement_shape(%L::uuid, 1, null, array[%L])', v_pr, 'text/plain'));
  perform pg_temp.pair('setShape/notFound', v_owner,
    format('select public.set_state_requirement_shape(%L::uuid, 2)', v_nil),
    format('select public.set_part_state_requirement_shape(%L::uuid, 2)', v_nil));
  perform pg_temp.pair('setShape/noPermission', v_advisor,
    format('select public.set_state_requirement_shape(%L::uuid, 2)', v_vr),
    format('select public.set_part_state_requirement_shape(%L::uuid, 2)', v_pr));

  perform pg_temp.pair('removeRequirement/ok', v_owner,
    format('select public.remove_state_requirement(%L::uuid)', v_vr),
    format('select public.remove_part_state_requirement(%L::uuid)', v_pr));
  perform pg_temp.pair('removeRequirement/notFound', v_owner,
    format('select public.remove_state_requirement(%L::uuid)', v_nil),
    format('select public.remove_part_state_requirement(%L::uuid)', v_nil));
  perform pg_temp.pair('removeRequirement/noPermission', v_advisor,
    format('select public.remove_state_requirement(%L::uuid)', v_vr),
    format('select public.remove_part_state_requirement(%L::uuid)', v_pr));

  -- ── Roles concedidos en una fase ─────────────────────────────────────
  perform pg_temp.pair('allowedRoles/ok', v_owner,
    format('select public.set_vehicle_state_allowed_roles(%L::uuid, array[%L::uuid])', v_vs_a, v_r_ok),
    format('select public.set_part_state_allowed_roles(%L::uuid, array[%L::uuid])', v_ps_a, v_r_ok));
  perform pg_temp.pair('allowedRoles/notDominated', v_admin,
    format('select public.set_vehicle_state_allowed_roles(%L::uuid, array[%L::uuid])', v_vs_a, v_r_nodom),
    format('select public.set_part_state_allowed_roles(%L::uuid, array[%L::uuid])', v_ps_a, v_r_nodom));
  perform pg_temp.pair('allowedRoles/missingRole', v_owner,
    format('select public.set_vehicle_state_allowed_roles(%L::uuid, array[%L::uuid])', v_vs_a, v_nil),
    format('select public.set_part_state_allowed_roles(%L::uuid, array[%L::uuid])', v_ps_a, v_nil));
  perform pg_temp.pair('allowedRoles/missingState', v_owner,
    format('select public.set_vehicle_state_allowed_roles(%L::uuid, array[%L::uuid])', v_nil, v_r_ok),
    format('select public.set_part_state_allowed_roles(%L::uuid, array[%L::uuid])', v_nil, v_r_ok));
  perform pg_temp.pair('allowedRoles/noPermission', v_advisor,
    format('select public.set_vehicle_state_allowed_roles(%L::uuid, array[%L::uuid])', v_vs_a, v_r_ok),
    format('select public.set_part_state_allowed_roles(%L::uuid, array[%L::uuid])', v_ps_a, v_r_ok));

  -- ══ DIVERGENCIAS: donde difieren A PROPÓSITO ═════════════════════════
  perform pg_temp.pair('div/systemRoleAsGrant', v_owner,
    format('select public.set_vehicle_state_allowed_roles(%L::uuid, array[%L::uuid])', v_vs_a, v_sys_adv),
    format('select public.set_part_state_allowed_roles(%L::uuid, array[%L::uuid])', v_ps_a, v_sys_adv));
  perform pg_temp.pair('div/allowedRolesInPatch', v_owner,
    format('select public.update_vehicle_state(%L::uuid, %L::jsonb)', v_vs_a, '{"allowed_roles":["owner"]}'),
    format('select public.update_part_state(%L::uuid, %L::jsonb)', v_ps_a, '{"allowed_roles":["owner"]}'));
  perform pg_temp.pair('div/fieldRequirement', v_owner,
    format('select public.add_state_requirement(p_state_id => %L::uuid, p_kind => %L, p_field_key => %L)', v_vs_b, 'field', 'transport.carrier'),
    format('select public.add_part_state_requirement(p_state_id => %L::uuid, p_kind => %L, p_field_key => %L)', v_ps_b, 'field', 'transport.carrier'));

  -- ══ SÓLO REPUESTOS ═══════════════════════════════════════════════════

  select count(*) into v_n from public._part_state_requirement_fields();
  v_po := v_po || jsonb_build_object('catalogRows', v_n);

  v_po := v_po || jsonb_build_object(
    'duplicateIgnoresCaseAndSpaces', pg_temp.as_user(v_owner, format(
      'select public.create_part_state(%L)', '  sonda b2a p a '), false));

  -- Borrar con UN solo tipo de dependencia: el mensaje nombra sólo ésa.
  v_po := v_po || jsonb_build_object(
    'deleteOnlyTransitions', pg_temp.as_user(v_owner, format(
      'select public.delete_part_state(%L::uuid)', v_ps_tr), false),
    'deleteOnlyRequirements', pg_temp.as_user(v_owner, format(
      'select public.delete_part_state(%L::uuid)', v_ps_req), false),
    'deleteDocTypeInUse', pg_temp.as_user(v_owner, format(
      'select public.delete_parts_catalog_entry(%L, %L::uuid)', 'document_types', v_pdt), false),
    'deleteDocTypeRawFk', pg_temp.as_postgres(format(
      'delete from public.part_document_types where id = %L::uuid', v_pdt)));

  -- Escrituras directas por la API (como authenticated).
  v_po := v_po || jsonb_build_object(
    'advisorInsertState', pg_temp.as_user(v_advisor,
      'insert into public.part_states (name) values (''Sonda B2a directa'')', false),
    'ownerInsertAllowedRoles', pg_temp.as_user(v_owner, format(
      'insert into public.part_state_allowed_roles (state_id, role_id) values (%L::uuid, %L::uuid)', v_ps_a, v_r_ok), false),
    'ownerUpdateTransition', pg_temp.as_user(v_owner, format(
      'update public.part_state_transitions set to_state_id = %L::uuid where id = %L::uuid', v_ps_free, v_pt), false),
    'ownerInsertDocumentRequirement', pg_temp.as_user(v_owner, format(
      'insert into public.part_state_requirements (state_id, kind, document_type_id) values (%L::uuid, ''document'', %L::uuid)', v_ps_b, v_pdt2), false),
    'ownerInsertFieldRequirement', pg_temp.as_user(v_owner, format(
      'insert into public.part_state_requirements (state_id, kind, field_key) values (%L::uuid, ''field'', ''transport.carrier'')', v_ps_b), false),
    'ownerInsertBadMimeRequirement', pg_temp.as_user(v_owner, format(
      'insert into public.part_state_requirements (state_id, kind, document_type_id, allowed_mime_types) values (%L::uuid, ''document'', %L::uuid, array[''text/plain''])', v_ps_b, v_pdt2), false));

  -- ── La cascada, de verdad ────────────────────────────────────────────
  -- Borra la fase de la cascada en cada flujo (los efectos quedan hasta el
  -- ROLLBACK de la sonda) y mide qué sobrevive y qué dejó la auditoría.
  select coalesce(max(id), 0) into v_mark from public.audit_logs;
  v_res := pg_temp.as_user(v_owner, format(
    'select public.delete_vehicle_state(%L::uuid)', v_vs_casc), true);
  v_casc_v := jsonb_build_object(
    'deleteOutcome', v_res,
    'stateLeft', (select count(*) from public.vehicle_states where id = v_vs_casc),
    'transitionsLeft', (select count(*) from public.vehicle_state_transitions
                         where from_state_id = v_vs_casc or to_state_id = v_vs_casc),
    'requirementsLeft', (select count(*) from public.vehicle_state_requirements where state_id = v_vs_casc),
    'grantsLeft', (select count(*) from public.vehicle_state_allowed_roles where state_id = v_vs_casc),
    'auditTransitionsRemoved', (select (a.old_data ->> 'transitions_removed')::int
                                  from public.audit_logs a
                                 where a.id > v_mark and a.action = 'state_deleted' and a.target_id = v_vs_casc),
    'auditRequirementsRemoved', (select (a.old_data ->> 'requirements_removed')::int
                                   from public.audit_logs a
                                  where a.id > v_mark and a.action = 'state_deleted' and a.target_id = v_vs_casc));
  select coalesce(max(id), 0) into v_mark from public.audit_logs;
  v_res := pg_temp.as_user(v_owner, format(
    'select public.delete_part_state(%L::uuid)', v_ps_casc), true);
  v_casc_p := jsonb_build_object(
    'deleteOutcome', v_res,
    'stateLeft', (select count(*) from public.part_states where id = v_ps_casc),
    'transitionsLeft', (select count(*) from public.part_state_transitions
                         where from_state_id = v_ps_casc or to_state_id = v_ps_casc),
    'requirementsLeft', (select count(*) from public.part_state_requirements where state_id = v_ps_casc),
    'grantsLeft', (select count(*) from public.part_state_allowed_roles where state_id = v_ps_casc),
    'auditTransitionsRemoved', (select (a.old_data ->> 'transitions_removed')::int
                                  from public.audit_logs a
                                 where a.id > v_mark and a.action = 'state_deleted' and a.target_id = v_ps_casc),
    'auditRequirementsRemoved', (select (a.old_data ->> 'requirements_removed')::int
                                   from public.audit_logs a
                                  where a.id > v_mark and a.action = 'state_deleted' and a.target_id = v_ps_casc),
    'auditExtraRoles', (select coalesce(a.old_data -> 'extra_roles', '[]'::jsonb)
                          from public.audit_logs a
                         where a.id > v_mark and a.action = 'state_deleted' and a.target_id = v_ps_casc));

  -- ── Borrar un rol concedido en una fase de repuestos ─────────────────
  perform pg_temp.must(v_owner, format(
    'select public.set_part_state_allowed_roles(%L::uuid, array[%L::uuid, %L::uuid])', v_ps_a, v_r_ok, v_r_del));
  v_po := v_po || jsonb_build_object(
    'deleteRoleWithGrant', pg_temp.as_user(v_owner, format(
      'select public.rbac_delete_role(%L::uuid)', v_r_del), false),
    'deleteRoleRawFk', pg_temp.as_postgres(format(
      'delete from public.roles where id = %L::uuid', v_r_del)));
  perform pg_temp.must(v_owner, format(
    'select public.set_part_state_allowed_roles(%L::uuid, array[%L::uuid])', v_ps_a, v_r_ok));
  v_po := v_po || jsonb_build_object(
    'deleteRoleAfterRemovingGrant', pg_temp.as_user(v_owner, format(
      'select public.rbac_delete_role(%L::uuid)', v_r_del), false));

  -- ── Auditoría: una fila por verbo, con target_table de repuestos ─────
  select coalesce(max(id), 0) into v_mark from public.audit_logs;
  perform pg_temp.must(v_owner, format(
    'select public.create_part_state(%L, %L, null, false, false, 9990)', 'Sonda B2a P auditada', '#123456'));
  select id into v_ps_audit from public.part_states where name = 'Sonda B2a P auditada';
  perform pg_temp.must(v_owner, format(
    'select public.update_part_state(%L::uuid, %L::jsonb)', v_ps_audit, '{"color":"#654321"}'));
  perform pg_temp.must(v_owner, format(
    'select public.reorder_part_states(array[%L::uuid, %L::uuid])', v_ps_audit, v_ps_b));
  perform pg_temp.must(v_owner, format(
    'select public.add_part_state_transition(%L::uuid, %L::uuid)', v_ps_audit, v_ps_b));
  select id into v_pt_audit from public.part_state_transitions
   where from_state_id = v_ps_audit and to_state_id = v_ps_b;
  perform pg_temp.must(v_owner, format(
    'select public.add_part_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid)', v_ps_audit, v_pdt2));
  select id into v_pr_audit from public.part_state_requirements
   where state_id = v_ps_audit and document_type_id = v_pdt2;
  perform pg_temp.must(v_owner, format(
    'select public.set_part_state_requirement_blocking(%L::uuid, true)', v_pr_audit));
  perform pg_temp.must(v_owner, format(
    'select public.set_part_state_requirement_shape(%L::uuid, 2, 3)', v_pr_audit));
  perform pg_temp.must(v_owner, format(
    'select public.set_part_state_allowed_roles(%L::uuid, array[%L::uuid])', v_ps_audit, v_r_ok));
  select count(*) into v_n from public.audit_logs where id > v_mark;
  perform pg_temp.must(v_owner, format(
    'select public.set_part_state_allowed_roles(%L::uuid, array[%L::uuid])', v_ps_audit, v_r_ok));
  select count(*) into v_n2 from public.audit_logs where id > v_mark;
  v_po := v_po || jsonb_build_object('idempotentNoAudit', v_n = v_n2);
  perform pg_temp.must(v_owner, format(
    'select public.remove_part_state_requirement(%L::uuid)', v_pr_audit));
  perform pg_temp.must(v_owner, format(
    'select public.remove_part_state_transition(%L::uuid)', v_pt_audit));
  perform pg_temp.must(v_owner, format(
    'select public.delete_part_state(%L::uuid)', v_ps_audit));
  select coalesce(jsonb_agg(jsonb_build_array(a.action::text, a.target_table) order by a.id), '[]'::jsonb)
    into v_audit
    from public.audit_logs a
   where a.id > v_mark and a.target_table like 'part\\_%';
  select a.old_data -> 'extra_roles' into v_extra
    from public.audit_logs a
   where a.id > v_mark and a.action = 'state_deleted' and a.target_table = 'part_states'
   order by a.id desc limit 1;
  v_po := v_po || jsonb_build_object(
    'auditSequence', v_audit,
    'auditDeletedExtraRoles', coalesce(v_extra, '[]'::jsonb));

  -- ── El guardián de la clave ──────────────────────────────────────────
  -- 1) Al rol admin se la puede quitar: el owner la conserva.
  select coalesce(array_agg(permission_key order by permission_key), array[]::text[]) into v_admin_keys
    from public.role_permissions
   where role_id = v_role_admin and permission_key <> 'flows.parts.write';
  select coalesce(array_agg(permission_key order by permission_key), array[]::text[]) into v_owner_keys
    from public.role_permissions
   where role_id = v_role_owner and permission_key <> 'flows.parts.write';
  v_guard := jsonb_build_object('removeFromAdmin', pg_temp.as_user(v_owner, format(
    'select public.rbac_set_role_permissions(%L::uuid, %L::text[])', v_role_admin, v_admin_keys), true));
  -- 2) Al owner, que ya es el último, no: la RPC lo anticipa.
  v_guard := v_guard || jsonb_build_object('removeFromLastHolder', pg_temp.as_user(v_owner, format(
    'select public.rbac_set_role_permissions(%L::uuid, %L::text[])', v_role_owner, v_owner_keys), false));
  -- 3) Y si se saltea la RPC (DELETE directo, diferido a inmediato), el
  --    CONSTRAINT TRIGGER lo frena igual.
  begin
    set constraints all immediate;
    delete from public.role_permissions where permission_key = 'flows.parts.write';
    v_res := jsonb_build_object('sqlstate', null, 'message', null);
  exception when others then
    v_res := jsonb_build_object('sqlstate', sqlstate, 'message', sqlerrm);
  end;
  v_guard := v_guard || jsonb_build_object('triggerOnLastHolder', v_res);
  v_guard := v_guard || jsonb_build_object('holdersAfter', (
    select coalesce(jsonb_agg(r.key order by r.key), '[]'::jsonb)
      from public.role_permissions rp join public.roles r on r.id = rp.role_id
     where rp.permission_key = 'flows.parts.write'));
  v_po := v_po || jsonb_build_object('guard', v_guard);

  insert into _sonda_b2a (payload) values (jsonb_build_object(
    'twins', (select coalesce(jsonb_object_agg(key, jsonb_build_object('vehicles', vehicles, 'parts', parts)), '{}'::jsonb)
                from _pares where key not like 'div/%'),
    'divergences', (select coalesce(jsonb_object_agg(substr(key, 5), jsonb_build_object('vehicles', vehicles, 'parts', parts)), '{}'::jsonb)
                from _pares where key like 'div/%'),
    'cascade', jsonb_build_object('vehicles', v_casc_v, 'parts', v_casc_p),
    'partsOnly', v_po));
end
$sonda$;

select payload::text from _sonda_b2a;

rollback;
`
}

export function parsePartFlowConfigProbe(
  raw: string,
): PartFlowConfigProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda del flujo de repuestos (B2a) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as PartFlowConfigProbeSnapshot
}
