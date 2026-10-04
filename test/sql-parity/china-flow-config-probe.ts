/**
 * Sonda de COMPORTAMIENTO del flujo China (C1 de docs/flujos-por-origen.md §1.1, §3.2,
 * §6.3, §6.6, §10.5, §12). Hermana de `part-flow-config-probe.ts` (B2a): corre dentro de un
 * `BEGIN … ROLLBACK` desde `pnpm gen:sql-snapshot`, y al snapshot llegan SQLSTATE y
 * mensajes (nombres fijos de fixture, nunca uuids), así que `snapshot-freshness` la puede
 * regenerar y comparar byte a byte.
 *
 * QUÉ MIDE. §10.5 pasa `flow-config-twins` de pares a **tríos**: las RPC de configuración de
 * China tienen la misma firma y los mismos códigos que las de Repuestos (que la sonda de B2a
 * ya compara contra las de vehículos). Esa promesa es sobre COMPORTAMIENTO: cada caso se corre
 * contra la RPC de Repuestos y contra su gemela de China, con el mismo actor y fixtures
 * gemelos, y se guarda el par `{ parts, china }` (`twins`). El test exige el mismo SQLSTATE en
 * cada par; con el de la sonda de B2a (`parts` ↔ `vehicles`) el trío queda cerrado.
 *
 * `divergences` son los pares donde las dos DEBEN diferir, nombrados y con las dos salidas a la
 * vista. Desde C5 queda una sola: los documentos de China (tipo, cantidad y formatos) se comportan
 * como los de Repuestos —son gemelos y están en `twins`—, y lo único distinto es el catálogo de datos.
 *
 *   fieldRequirement          un dato de ambos catálogos: repuestos acepta uno suyo (item.*);
 *                             China, con su catálogo unit.*, rechaza el de repuestos.
 *
 * `deleteState/inUse` no está: una fase con una unidad parada en ella necesita `china_units`
 * (C2). Lo que no tiene gemelo (las escrituras directas por la API, el borrado de una fase de
 * Repuestos que China espera, el borrado de un rol concedido, la auditoría y el guardián de la
 * clave) está en `chinaOnly`.
 *
 * FIXTURES (como `postgres`, para que no dependan de las RPC bajo prueba): por flujo, una fase
 * inicial, dos fases A y B con la transición A → B, una fase libre (borrable) y una de cascada
 * (dos transiciones, un requisito y un rol concedido); en A, un requisito de documento en cada
 * flujo (C5: su tipo es del catálogo propio de cada uno) y, en China, además una espera; y tres roles aditivos: «concedido» (sin permisos), «no
 * dominado» (con `rbac.role.read`, que el admin del seed no tiene) y «borrable».
 */

import type { ProbeOutcome } from './vehicle-transition-roles-probe'
import type { CascadeOutcome } from './part-flow-config-probe'

export interface ChinaTwinOutcome {
  parts: ProbeOutcome
  china: ProbeOutcome
}

export interface ChinaFlowConfigProbeSnapshot {
  /** Por caso, la salida de la RPC de repuestos y la de su gemela de China. */
  twins: Record<string, ChinaTwinOutcome>
  /** Los casos donde difieren A PROPÓSITO (ver la cabecera). */
  divergences: Record<string, ChinaTwinOutcome>
  /** Borrar una fase con dos transiciones, un requisito y un rol concedido, de verdad. */
  cascade: {
    parts: CascadeOutcome & { auditExtraRoles: string[] }
    china: CascadeOutcome & { auditExtraRoles: string[] }
  }
  chinaOnly: {
    /** Filas de `_china_unit_state_requirement_fields()`: cero hasta C2. */
    catalogRows: number
    /** «sonda c1 c a » (otra capitalización y espacios) es el mismo nombre. */
    duplicateIgnoresCaseAndSpaces: ProbeOutcome
    deleteOnlyTransitions: ProbeOutcome
    deleteOnlyRequirements: ProbeOutcome
    /** Una espera es un requisito más: se agrega y se nombra en la auditoría. */
    waitAudit: { action: string; targetTable: string; name: string } | null
    /**
     * C5: un requisito de DOCUMENTO se audita con su tipo por nombre —alta, edición de cantidad y
     * formatos, cambio de bloqueo y baja—: `[action, name]` en orden, nunca un nombre nulo.
     */
    documentAudit: [string, string][]
    /** Borrar una fase de Repuestos que una fase de China espera: mensaje legible, no el 23503. */
    deletePartStateWaitedByChina: ProbeOutcome
    deletePartStateWaitedByChinaRawFk: ProbeOutcome
    deletePartStateAfterRemovingWait: ProbeOutcome
    deleteRoleWithGrant: ProbeOutcome
    deleteRoleRawFk: ProbeOutcome
    deleteRoleAfterRemovingGrant: ProbeOutcome
    advisorInsertState: ProbeOutcome
    ownerInsertAllowedRoles: ProbeOutcome
    ownerUpdateTransition: ProbeOutcome
    /** C5: un requisito de documento SIN tipo por la API cruda: lo frena el CHECK document_type_id. */
    ownerInsertDocumentRequirement: ProbeOutcome
    /** C5: con tipo, con cantidad y formatos válidos, entra. */
    ownerInsertDocumentWithType: ProbeOutcome
    /** C5: formatos fuera de los del bucket: lo frena el trigger de forma (23514). */
    ownerInsertDocumentBadMime: ProbeOutcome
    /** C5: una espera con cantidad: lo frena el trigger de forma (23514). */
    ownerInsertWaitWithShape: ProbeOutcome
    ownerInsertFieldRequirement: ProbeOutcome
    ownerInsertWaitWithoutTarget: ProbeOutcome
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
      /** Quiénes la tienen de entrada: dueño y admin, el asesor ninguna (§14 #5). */
      holdersAtStart: string[]
    }
  }
}

/**
 * El script entero. Se corre con `psql -v ON_ERROR_STOP=1 -qAt`: la única línea de salida es el
 * JSON. Cualquier error de fixture aborta la sonda.
 */
export function chinaFlowConfigProbeSql(): string {
  return `
begin;

create temp table _sonda_c1 (payload jsonb) on commit drop;
create temp table _pares (key text primary key, parts jsonb, china jsonb) on commit drop;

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
    raise exception 'Fixture de la sonda C1 falló (%): % — %', p_sql, v_res->>'sqlstate', v_res->>'message';
  end if;
end
$f$;

-- Corre el mismo caso contra la RPC de repuestos y la de China.
create function pg_temp.pair(p_key text, p_uid uuid, p_psql text, p_csql text) returns void
language plpgsql as $f$
begin
  insert into _pares (key, parts, china)
  values (p_key, pg_temp.as_user(p_uid, p_psql, false), pg_temp.as_user(p_uid, p_csql, false));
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
  -- Vehículo USA (sólo para que Repuestos tenga a qué esperar)
  v_vs_b       uuid;
  -- Repuestos
  v_ps_init    uuid;
  v_ps_a       uuid;
  v_ps_b       uuid;
  v_ps_c       uuid;
  v_ps_free    uuid;
  v_ps_casc    uuid;
  v_pt         uuid;
  v_pdt        uuid;
  v_pdt2       uuid;
  v_pr         uuid;
  v_pw         uuid;
  -- China
  v_cs_init    uuid;
  v_cs_a       uuid;
  v_cs_b       uuid;
  v_cs_free    uuid;
  v_cs_casc    uuid;
  v_cs_req     uuid;
  v_cs_tr      uuid;
  v_ct         uuid;
  v_cr         uuid;
  v_cdt        uuid;
  v_cdt2       uuid;
  v_cdr        uuid;
  v_cw         uuid;
  v_cs_audit   uuid;
  v_ct_audit   uuid;
  v_cr_audit   uuid;
  v_mark       bigint;
  v_n          bigint;
  v_n2         bigint;
  v_admin_keys text[];
  v_owner_keys text[];
  v_guard      jsonb;
  v_audit      jsonb;
  v_extra      jsonb;
  v_casc_p     jsonb;
  v_casc_c     jsonb;
  v_co         jsonb := '{}'::jsonb;
  v_res        jsonb;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and not is_blocked order by id limit 1;
  select id into v_admin from public.profiles
   where role = 'admin' and not is_blocked order by id limit 1;
  select id into v_advisor from public.profiles
   where role = 'advisor' and not is_blocked order by id limit 1;
  if v_owner is null or v_admin is null or v_advisor is null then
    raise exception 'La sonda C1 necesita un owner, un admin y un asesor no bloqueados en el seed.';
  end if;
  select id into v_sys_adv    from public.roles where key = 'advisor';
  select id into v_role_owner from public.roles where key = 'owner';
  select id into v_role_admin from public.roles where key = 'admin';

  -- ── Fixture: roles ───────────────────────────────────────────────────
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_c1_ok_' || v_tag, 'Sonda C1 concedido', false, 900) returning id into v_r_ok;
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_c1_nodom_' || v_tag, 'Sonda C1 no dominado', false, 901) returning id into v_r_nodom;
  insert into public.role_permissions (role_id, permission_key) values (v_r_nodom, 'rbac.role.read');
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_c1_del_' || v_tag, 'Sonda C1 borrable', false, 902) returning id into v_r_del;

  -- ── Fixture: una fase de USA (el flujo de Repuestos espera a una) ─────
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda C1 V B', '{owner,admin}', v_owner, 9982) returning id into v_vs_b;

  -- ── Fixture: repuestos ───────────────────────────────────────────────
  insert into public.part_states (name, created_by, sort_order, is_initial)
  values ('Sonda C1 P inicial', v_owner, 9980, true) returning id into v_ps_init;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda C1 P A', v_owner, 9981) returning id into v_ps_a;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda C1 P B', v_owner, 9982) returning id into v_ps_b;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda C1 P C', v_owner, 9988) returning id into v_ps_c;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda C1 P libre', v_owner, 9983) returning id into v_ps_free;
  insert into public.part_state_transitions (from_state_id, to_state_id, created_by)
  values (v_ps_a, v_ps_b, v_owner) returning id into v_pt;
  insert into public.part_state_transitions (from_state_id, to_state_id, created_by)
  values (v_ps_a, v_ps_free, v_owner);
  insert into public.part_document_types (name, created_by) values ('Sonda C1 P doc', v_owner) returning id into v_pdt;
  insert into public.part_document_types (name, created_by) values ('Sonda C1 P doc 2', v_owner) returning id into v_pdt2;
  insert into public.part_state_requirements (state_id, kind, document_type_id, is_blocking, created_by)
  values (v_ps_a, 'document', v_pdt, false, v_owner) returning id into v_pr;
  -- El gemelo de la espera de China: una fase de Repuestos que espera a una de USA.
  insert into public.part_state_requirements (state_id, kind, wait_vehicle_state_id, is_blocking, created_by)
  values (v_ps_b, 'wait', v_vs_b, false, v_owner) returning id into v_pw;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda C1 P cascada', v_owner, 9987) returning id into v_ps_casc;
  insert into public.part_state_transitions (from_state_id, to_state_id, created_by)
  values (v_ps_casc, v_ps_b, v_owner);
  insert into public.part_state_transitions (from_state_id, to_state_id, created_by)
  values (v_ps_b, v_ps_casc, v_owner);
  insert into public.part_state_requirements (state_id, kind, document_type_id, is_blocking, created_by)
  values (v_ps_casc, 'document', v_pdt2, false, v_owner);
  insert into public.part_state_allowed_roles (state_id, role_id, created_by)
  values (v_ps_casc, v_r_ok, v_owner);

  -- ── Fixture: China ───────────────────────────────────────────────────
  insert into public.china_unit_states (name, created_by, sort_order, is_initial)
  values ('Sonda C1 C inicial', v_owner, 9980, true) returning id into v_cs_init;
  insert into public.china_unit_states (name, created_by, sort_order)
  values ('Sonda C1 C A', v_owner, 9981) returning id into v_cs_a;
  insert into public.china_unit_states (name, created_by, sort_order)
  values ('Sonda C1 C B', v_owner, 9982) returning id into v_cs_b;
  insert into public.china_unit_states (name, created_by, sort_order)
  values ('Sonda C1 C libre', v_owner, 9983) returning id into v_cs_free;
  insert into public.china_unit_states (name, created_by, sort_order)
  values ('Sonda C1 C con requisito', v_owner, 9985) returning id into v_cs_req;
  insert into public.china_unit_states (name, created_by, sort_order)
  values ('Sonda C1 C con transición', v_owner, 9986) returning id into v_cs_tr;
  insert into public.china_unit_state_transitions (from_state_id, to_state_id, created_by)
  values (v_cs_a, v_cs_b, v_owner) returning id into v_ct;
  insert into public.china_unit_state_transitions (from_state_id, to_state_id, created_by)
  values (v_cs_a, v_cs_free, v_owner);
  insert into public.china_unit_state_transitions (from_state_id, to_state_id, created_by)
  values (v_cs_init, v_cs_tr, v_owner);
  -- C5: el catálogo propio de tipos de documento de China y el requisito de documento de A (el
  -- gemelo del de Repuestos).
  insert into public.china_document_types (name, created_by) values ('Sonda C1 C doc', v_owner) returning id into v_cdt;
  insert into public.china_document_types (name, created_by) values ('Sonda C1 C doc 2', v_owner) returning id into v_cdt2;
  insert into public.china_unit_state_requirements (state_id, kind, document_type_id, is_blocking, created_by)
  values (v_cs_a, 'document', v_cdt, false, v_owner) returning id into v_cdr;
  -- Y una espera a una fase de Repuestos (el gemelo de la de Repuestos hacia USA).
  insert into public.china_unit_state_requirements (state_id, kind, wait_part_state_id, is_blocking, created_by)
  values (v_cs_a, 'wait', v_ps_c, false, v_owner) returning id into v_cr;
  insert into public.china_unit_state_requirements (state_id, kind, wait_part_state_id, is_blocking, created_by)
  values (v_cs_req, 'wait', v_ps_b, false, v_owner);
  insert into public.china_unit_states (name, created_by, sort_order)
  values ('Sonda C1 C cascada', v_owner, 9987) returning id into v_cs_casc;
  insert into public.china_unit_state_transitions (from_state_id, to_state_id, created_by)
  values (v_cs_casc, v_cs_b, v_owner);
  insert into public.china_unit_state_transitions (from_state_id, to_state_id, created_by)
  values (v_cs_b, v_cs_casc, v_owner);
  insert into public.china_unit_state_requirements (state_id, kind, wait_part_state_id, is_blocking, created_by)
  values (v_cs_casc, 'wait', v_ps_b, false, v_owner);
  insert into public.china_unit_state_allowed_roles (state_id, role_id, created_by)
  values (v_cs_casc, v_r_ok, v_owner);

  -- ══ GEMELOS: el mismo caso contra las dos RPC ════════════════════════

  -- ── Alta de fase ─────────────────────────────────────────────────────
  perform pg_temp.pair('createState/ok', v_owner,
    format('select public.create_part_state(%L, null, null, false, false, 9990)', 'Sonda C1 P nueva'),
    format('select public.create_china_unit_state(%L, null, null, false, false, 9990)', 'Sonda C1 C nueva'));
  perform pg_temp.pair('createState/duplicate', v_owner,
    format('select public.create_part_state(%L)', 'Sonda C1 P A'),
    format('select public.create_china_unit_state(%L)', 'Sonda C1 C A'));
  perform pg_temp.pair('createState/emptyName', v_owner,
    format('select public.create_part_state(%L)', '   '),
    format('select public.create_china_unit_state(%L)', '   '));
  perform pg_temp.pair('createState/noPermission', v_advisor,
    format('select public.create_part_state(%L)', 'Sonda C1 P asesor'),
    format('select public.create_china_unit_state(%L)', 'Sonda C1 C asesor'));

  -- ── Edición de fase ──────────────────────────────────────────────────
  perform pg_temp.pair('updateState/ok', v_owner,
    format('select public.update_part_state(%L::uuid, %L::jsonb)', v_ps_a, '{"color":"#112233"}'),
    format('select public.update_china_unit_state(%L::uuid, %L::jsonb)', v_cs_a, '{"color":"#112233"}'));
  perform pg_temp.pair('updateState/duplicate', v_owner,
    format('select public.update_part_state(%L::uuid, %L::jsonb)', v_ps_a, '{"name":"Sonda C1 P B"}'),
    format('select public.update_china_unit_state(%L::uuid, %L::jsonb)', v_cs_a, '{"name":"Sonda C1 C B"}'));
  perform pg_temp.pair('updateState/stale', v_owner,
    format('select public.update_part_state(%L::uuid, %L::jsonb, %L::timestamptz)', v_ps_a, '{"color":"#112233"}', v_stale),
    format('select public.update_china_unit_state(%L::uuid, %L::jsonb, %L::timestamptz)', v_cs_a, '{"color":"#112233"}', v_stale));
  perform pg_temp.pair('updateState/notFound', v_owner,
    format('select public.update_part_state(%L::uuid, %L::jsonb)', v_nil, '{"color":"#112233"}'),
    format('select public.update_china_unit_state(%L::uuid, %L::jsonb)', v_nil, '{"color":"#112233"}'));
  perform pg_temp.pair('updateState/unknownField', v_owner,
    format('select public.update_part_state(%L::uuid, %L::jsonb)', v_ps_a, '{"bogus":1}'),
    format('select public.update_china_unit_state(%L::uuid, %L::jsonb)', v_cs_a, '{"bogus":1}'));
  perform pg_temp.pair('updateState/allowedRolesInPatch', v_owner,
    format('select public.update_part_state(%L::uuid, %L::jsonb)', v_ps_a, '{"allowed_roles":["owner"]}'),
    format('select public.update_china_unit_state(%L::uuid, %L::jsonb)', v_cs_a, '{"allowed_roles":["owner"]}'));
  perform pg_temp.pair('updateState/emptyName', v_owner,
    format('select public.update_part_state(%L::uuid, %L::jsonb)', v_ps_a, '{"name":"  "}'),
    format('select public.update_china_unit_state(%L::uuid, %L::jsonb)', v_cs_a, '{"name":"  "}'));
  perform pg_temp.pair('updateState/noPermission', v_advisor,
    format('select public.update_part_state(%L::uuid, %L::jsonb)', v_ps_a, '{"color":"#112233"}'),
    format('select public.update_china_unit_state(%L::uuid, %L::jsonb)', v_cs_a, '{"color":"#112233"}'));

  -- ── Reordenar ────────────────────────────────────────────────────────
  perform pg_temp.pair('reorder/ok', v_owner,
    format('select public.reorder_part_states(array[%L::uuid, %L::uuid])', v_ps_a, v_ps_b),
    format('select public.reorder_china_unit_states(array[%L::uuid, %L::uuid])', v_cs_a, v_cs_b));
  perform pg_temp.pair('reorder/duplicateIds', v_owner,
    format('select public.reorder_part_states(array[%L::uuid, %L::uuid])', v_ps_a, v_ps_a),
    format('select public.reorder_china_unit_states(array[%L::uuid, %L::uuid])', v_cs_a, v_cs_a));
  perform pg_temp.pair('reorder/missingId', v_owner,
    format('select public.reorder_part_states(array[%L::uuid, %L::uuid])', v_ps_a, v_nil),
    format('select public.reorder_china_unit_states(array[%L::uuid, %L::uuid])', v_cs_a, v_nil));
  perform pg_temp.pair('reorder/stale', v_owner,
    format('select public.reorder_part_states(array[%L::uuid, %L::uuid], %L::timestamptz)', v_ps_a, v_ps_b, v_stale),
    format('select public.reorder_china_unit_states(array[%L::uuid, %L::uuid], %L::timestamptz)', v_cs_a, v_cs_b, v_stale));
  perform pg_temp.pair('reorder/noPermission', v_advisor,
    format('select public.reorder_part_states(array[%L::uuid, %L::uuid])', v_ps_a, v_ps_b),
    format('select public.reorder_china_unit_states(array[%L::uuid, %L::uuid])', v_cs_a, v_cs_b));

  -- ── Borrar fase ──────────────────────────────────────────────────────
  perform pg_temp.pair('deleteState/ok', v_owner,
    format('select public.delete_part_state(%L::uuid)', v_ps_free),
    format('select public.delete_china_unit_state(%L::uuid)', v_cs_free));
  perform pg_temp.pair('deleteState/notFound', v_owner,
    format('select public.delete_part_state(%L::uuid)', v_nil),
    format('select public.delete_china_unit_state(%L::uuid)', v_nil));
  perform pg_temp.pair('deleteState/initial', v_owner,
    format('select public.delete_part_state(%L::uuid)', v_ps_init),
    format('select public.delete_china_unit_state(%L::uuid)', v_cs_init));
  -- Con dos transiciones y un requisito: las dos cascadean.
  perform pg_temp.pair('deleteState/withConfig', v_owner,
    format('select public.delete_part_state(%L::uuid)', v_ps_a),
    format('select public.delete_china_unit_state(%L::uuid)', v_cs_a));
  -- El mismo borrado por la API (DELETE crudo, con la RLS de la clave).
  perform pg_temp.pair('deleteState/rawWithConfig', v_owner,
    format('delete from public.part_states where id = %L::uuid', v_ps_a),
    format('delete from public.china_unit_states where id = %L::uuid', v_cs_a));
  perform pg_temp.pair('deleteState/noPermission', v_advisor,
    format('select public.delete_part_state(%L::uuid)', v_ps_free),
    format('select public.delete_china_unit_state(%L::uuid)', v_cs_free));

  -- ── Transiciones ─────────────────────────────────────────────────────
  perform pg_temp.pair('addTransition/ok', v_owner,
    format('select public.add_part_state_transition(%L::uuid, %L::uuid)', v_ps_a, v_ps_init),
    format('select public.add_china_unit_state_transition(%L::uuid, %L::uuid)', v_cs_a, v_cs_init));
  perform pg_temp.pair('addTransition/duplicate', v_owner,
    format('select public.add_part_state_transition(%L::uuid, %L::uuid)', v_ps_a, v_ps_b),
    format('select public.add_china_unit_state_transition(%L::uuid, %L::uuid)', v_cs_a, v_cs_b));
  perform pg_temp.pair('addTransition/selfLoop', v_owner,
    format('select public.add_part_state_transition(%L::uuid, %L::uuid)', v_ps_a, v_ps_a),
    format('select public.add_china_unit_state_transition(%L::uuid, %L::uuid)', v_cs_a, v_cs_a));
  perform pg_temp.pair('addTransition/missingFrom', v_owner,
    format('select public.add_part_state_transition(%L::uuid, %L::uuid)', v_nil, v_ps_b),
    format('select public.add_china_unit_state_transition(%L::uuid, %L::uuid)', v_nil, v_cs_b));
  perform pg_temp.pair('addTransition/missingTo', v_owner,
    format('select public.add_part_state_transition(%L::uuid, %L::uuid)', v_ps_a, v_nil),
    format('select public.add_china_unit_state_transition(%L::uuid, %L::uuid)', v_cs_a, v_nil));
  perform pg_temp.pair('addTransition/noPermission', v_advisor,
    format('select public.add_part_state_transition(%L::uuid, %L::uuid)', v_ps_a, v_ps_init),
    format('select public.add_china_unit_state_transition(%L::uuid, %L::uuid)', v_cs_a, v_cs_init));
  perform pg_temp.pair('removeTransition/ok', v_owner,
    format('select public.remove_part_state_transition(%L::uuid)', v_pt),
    format('select public.remove_china_unit_state_transition(%L::uuid)', v_ct));
  perform pg_temp.pair('removeTransition/notFound', v_owner,
    format('select public.remove_part_state_transition(%L::uuid)', v_nil),
    format('select public.remove_china_unit_state_transition(%L::uuid)', v_nil));
  perform pg_temp.pair('removeTransition/noPermission', v_advisor,
    format('select public.remove_part_state_transition(%L::uuid)', v_pt),
    format('select public.remove_china_unit_state_transition(%L::uuid)', v_ct));

  -- ── Requisitos ───────────────────────────────────────────────────────
  perform pg_temp.pair('addRequirement/badKind', v_owner,
    format('select public.add_part_state_requirement(p_state_id => %L::uuid, p_kind => %L)', v_ps_b, 'bogus'),
    format('select public.add_china_unit_state_requirement(p_state_id => %L::uuid, p_kind => %L)', v_cs_b, 'bogus'));
  perform pg_temp.pair('addRequirement/unknownField', v_owner,
    format('select public.add_part_state_requirement(p_state_id => %L::uuid, p_kind => %L, p_field_key => %L)', v_ps_b, 'field', 'bogus.key'),
    format('select public.add_china_unit_state_requirement(p_state_id => %L::uuid, p_kind => %L, p_field_key => %L)', v_cs_b, 'field', 'bogus.key'));
  perform pg_temp.pair('addRequirement/fieldWithoutKey', v_owner,
    format('select public.add_part_state_requirement(p_state_id => %L::uuid, p_kind => %L)', v_ps_b, 'field'),
    format('select public.add_china_unit_state_requirement(p_state_id => %L::uuid, p_kind => %L)', v_cs_b, 'field'));
  perform pg_temp.pair('addRequirement/missingState', v_owner,
    format('select public.add_part_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid)', v_nil, v_pdt2),
    format('select public.add_china_unit_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid)', v_nil, v_cdt2));
  perform pg_temp.pair('addRequirement/noPermission', v_advisor,
    format('select public.add_part_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid)', v_ps_b, v_pdt2),
    format('select public.add_china_unit_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid)', v_cs_b, v_cdt2));
  -- C5: el documento, que antes era una divergencia (China no tenía), ahora es gemelo.
  perform pg_temp.pair('addRequirement/document', v_owner,
    format('select public.add_part_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid, p_is_blocking => true)', v_ps_b, v_pdt2),
    format('select public.add_china_unit_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid, p_is_blocking => true)', v_cs_b, v_cdt2));
  perform pg_temp.pair('addRequirement/documentWithShape', v_owner,
    format('select public.add_part_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid, p_min_files => 2, p_max_files => 4, p_allowed_mime_types => array[%L])', v_ps_b, v_pdt2, 'application/pdf'),
    format('select public.add_china_unit_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid, p_min_files => 2, p_max_files => 4, p_allowed_mime_types => array[%L])', v_cs_b, v_cdt2, 'application/pdf'));
  perform pg_temp.pair('addRequirement/documentWithoutType', v_owner,
    format('select public.add_part_state_requirement(p_state_id => %L::uuid)', v_ps_b),
    format('select public.add_china_unit_state_requirement(p_state_id => %L::uuid)', v_cs_b));
  perform pg_temp.pair('addRequirement/documentMissingType', v_owner,
    format('select public.add_part_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid)', v_ps_b, v_nil),
    format('select public.add_china_unit_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid)', v_cs_b, v_nil));
  perform pg_temp.pair('addRequirement/documentDuplicate', v_owner,
    format('select public.add_part_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid)', v_ps_a, v_pdt),
    format('select public.add_china_unit_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid)', v_cs_a, v_cdt));
  perform pg_temp.pair('addRequirement/documentMinZero', v_owner,
    format('select public.add_part_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid, p_min_files => 0)', v_ps_b, v_pdt2),
    format('select public.add_china_unit_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid, p_min_files => 0)', v_cs_b, v_cdt2));
  perform pg_temp.pair('addRequirement/documentMaxBelowMin', v_owner,
    format('select public.add_part_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid, p_min_files => 3, p_max_files => 2)', v_ps_b, v_pdt2),
    format('select public.add_china_unit_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid, p_min_files => 3, p_max_files => 2)', v_cs_b, v_cdt2));
  perform pg_temp.pair('addRequirement/documentEmptyMimes', v_owner,
    format('select public.add_part_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid, p_allowed_mime_types => array[]::text[])', v_ps_b, v_pdt2),
    format('select public.add_china_unit_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid, p_allowed_mime_types => array[]::text[])', v_cs_b, v_cdt2));
  perform pg_temp.pair('addRequirement/documentMimeOutsideBucket', v_owner,
    format('select public.add_part_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid, p_allowed_mime_types => array[%L])', v_ps_b, v_pdt2, 'application/x-sonda'),
    format('select public.add_china_unit_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid, p_allowed_mime_types => array[%L])', v_cs_b, v_cdt2, 'application/x-sonda'));

  perform pg_temp.pair('setBlocking/ok', v_owner,
    format('select public.set_part_state_requirement_blocking(%L::uuid, true)', v_pr),
    format('select public.set_china_unit_state_requirement_blocking(%L::uuid, true)', v_cdr));
  perform pg_temp.pair('setBlocking/unchanged', v_owner,
    format('select public.set_part_state_requirement_blocking(%L::uuid, false)', v_pr),
    format('select public.set_china_unit_state_requirement_blocking(%L::uuid, false)', v_cdr));
  perform pg_temp.pair('setBlocking/notFound', v_owner,
    format('select public.set_part_state_requirement_blocking(%L::uuid, true)', v_nil),
    format('select public.set_china_unit_state_requirement_blocking(%L::uuid, true)', v_nil));
  perform pg_temp.pair('setBlocking/noPermission', v_advisor,
    format('select public.set_part_state_requirement_blocking(%L::uuid, true)', v_pr),
    format('select public.set_china_unit_state_requirement_blocking(%L::uuid, true)', v_cdr));

  perform pg_temp.pair('setShape/notFound', v_owner,
    format('select public.set_part_state_requirement_shape(%L::uuid, 2)', v_nil),
    format('select public.set_china_unit_state_requirement_shape(%L::uuid, 2)', v_nil));
  perform pg_temp.pair('setShape/noPermission', v_advisor,
    format('select public.set_part_state_requirement_shape(%L::uuid, 2)', v_pr),
    format('select public.set_china_unit_state_requirement_shape(%L::uuid, 2)', v_cdr));
  -- C5: la cantidad y los formatos de un requisito de DOCUMENTO, que antes era una divergencia.
  perform pg_temp.pair('setShape/ok', v_owner,
    format('select public.set_part_state_requirement_shape(%L::uuid, 2, 4, array[%L])', v_pr, 'application/pdf'),
    format('select public.set_china_unit_state_requirement_shape(%L::uuid, 2, 4, array[%L])', v_cdr, 'application/pdf'));
  perform pg_temp.pair('setShape/unchanged', v_owner,
    format('select public.set_part_state_requirement_shape(%L::uuid, 1)', v_pr),
    format('select public.set_china_unit_state_requirement_shape(%L::uuid, 1)', v_cdr));
  perform pg_temp.pair('setShape/minZero', v_owner,
    format('select public.set_part_state_requirement_shape(%L::uuid, 0)', v_pr),
    format('select public.set_china_unit_state_requirement_shape(%L::uuid, 0)', v_cdr));
  perform pg_temp.pair('setShape/maxBelowMin', v_owner,
    format('select public.set_part_state_requirement_shape(%L::uuid, 3, 2)', v_pr),
    format('select public.set_china_unit_state_requirement_shape(%L::uuid, 3, 2)', v_cdr));
  perform pg_temp.pair('setShape/emptyMimes', v_owner,
    format('select public.set_part_state_requirement_shape(%L::uuid, 1, null, array[]::text[])', v_pr),
    format('select public.set_china_unit_state_requirement_shape(%L::uuid, 1, null, array[]::text[])', v_cdr));
  perform pg_temp.pair('setShape/mimeOutsideBucket', v_owner,
    format('select public.set_part_state_requirement_shape(%L::uuid, 1, null, array[%L])', v_pr, 'application/x-sonda'),
    format('select public.set_china_unit_state_requirement_shape(%L::uuid, 1, null, array[%L])', v_cdr, 'application/x-sonda'));
  perform pg_temp.pair('setShape/onWait', v_owner,
    format('select public.set_part_state_requirement_shape(%L::uuid, 2)', v_pw),
    format('select public.set_china_unit_state_requirement_shape(%L::uuid, 2)', v_cr));

  perform pg_temp.pair('removeRequirement/ok', v_owner,
    format('select public.remove_part_state_requirement(%L::uuid)', v_pr),
    format('select public.remove_china_unit_state_requirement(%L::uuid)', v_cdr));
  perform pg_temp.pair('removeRequirement/notFound', v_owner,
    format('select public.remove_part_state_requirement(%L::uuid)', v_nil),
    format('select public.remove_china_unit_state_requirement(%L::uuid)', v_nil));
  perform pg_temp.pair('removeRequirement/noPermission', v_advisor,
    format('select public.remove_part_state_requirement(%L::uuid)', v_pr),
    format('select public.remove_china_unit_state_requirement(%L::uuid)', v_cdr));

  -- ── La espera (add_part_state_wait ↔ add_china_unit_state_wait) ──────
  perform pg_temp.pair('addWait/ok', v_owner,
    format('select public.add_part_state_wait(%L::uuid, %L::uuid)', v_ps_init, v_vs_b),
    format('select public.add_china_unit_state_wait(%L::uuid, %L::uuid)', v_cs_init, v_ps_b));
  perform pg_temp.pair('addWait/duplicate', v_owner,
    format('select public.add_part_state_wait(%L::uuid, %L::uuid)', v_ps_b, v_vs_b),
    format('select public.add_china_unit_state_wait(%L::uuid, %L::uuid)', v_cs_a, v_ps_c));
  perform pg_temp.pair('addWait/missingState', v_owner,
    format('select public.add_part_state_wait(%L::uuid, %L::uuid)', v_nil, v_vs_b),
    format('select public.add_china_unit_state_wait(%L::uuid, %L::uuid)', v_nil, v_ps_b));
  perform pg_temp.pair('addWait/missingWaitState', v_owner,
    format('select public.add_part_state_wait(%L::uuid, %L::uuid)', v_ps_init, v_nil),
    format('select public.add_china_unit_state_wait(%L::uuid, %L::uuid)', v_cs_init, v_nil));
  perform pg_temp.pair('addWait/noPermission', v_advisor,
    format('select public.add_part_state_wait(%L::uuid, %L::uuid)', v_ps_init, v_vs_b),
    format('select public.add_china_unit_state_wait(%L::uuid, %L::uuid)', v_cs_init, v_ps_b));

  -- ── Roles concedidos en una fase ─────────────────────────────────────
  perform pg_temp.pair('allowedRoles/ok', v_owner,
    format('select public.set_part_state_allowed_roles(%L::uuid, array[%L::uuid])', v_ps_a, v_r_ok),
    format('select public.set_china_unit_state_allowed_roles(%L::uuid, array[%L::uuid])', v_cs_a, v_r_ok));
  perform pg_temp.pair('allowedRoles/systemRole', v_owner,
    format('select public.set_part_state_allowed_roles(%L::uuid, array[%L::uuid])', v_ps_a, v_sys_adv),
    format('select public.set_china_unit_state_allowed_roles(%L::uuid, array[%L::uuid])', v_cs_a, v_sys_adv));
  perform pg_temp.pair('allowedRoles/notDominated', v_admin,
    format('select public.set_part_state_allowed_roles(%L::uuid, array[%L::uuid])', v_ps_a, v_r_nodom),
    format('select public.set_china_unit_state_allowed_roles(%L::uuid, array[%L::uuid])', v_cs_a, v_r_nodom));
  perform pg_temp.pair('allowedRoles/missingRole', v_owner,
    format('select public.set_part_state_allowed_roles(%L::uuid, array[%L::uuid])', v_ps_a, v_nil),
    format('select public.set_china_unit_state_allowed_roles(%L::uuid, array[%L::uuid])', v_cs_a, v_nil));
  perform pg_temp.pair('allowedRoles/missingState', v_owner,
    format('select public.set_part_state_allowed_roles(%L::uuid, array[%L::uuid])', v_nil, v_r_ok),
    format('select public.set_china_unit_state_allowed_roles(%L::uuid, array[%L::uuid])', v_nil, v_r_ok));
  perform pg_temp.pair('allowedRoles/noPermission', v_advisor,
    format('select public.set_part_state_allowed_roles(%L::uuid, array[%L::uuid])', v_ps_a, v_r_ok),
    format('select public.set_china_unit_state_allowed_roles(%L::uuid, array[%L::uuid])', v_cs_a, v_r_ok));

  -- ══ DIVERGENCIAS: donde difieren A PROPÓSITO (el catálogo de datos de cada flujo) ═════
  perform pg_temp.pair('div/fieldRequirement', v_owner,
    format('select public.add_part_state_requirement(p_state_id => %L::uuid, p_kind => %L, p_field_key => %L)', v_ps_b, 'field', 'item.supplier'),
    format('select public.add_china_unit_state_requirement(p_state_id => %L::uuid, p_kind => %L, p_field_key => %L)', v_cs_b, 'field', 'item.supplier'));

  -- ══ SÓLO CHINA ═══════════════════════════════════════════════════════

  select count(*) into v_n from public._china_unit_state_requirement_fields();
  v_co := v_co || jsonb_build_object('catalogRows', v_n);

  v_co := v_co || jsonb_build_object(
    'duplicateIgnoresCaseAndSpaces', pg_temp.as_user(v_owner, format(
      'select public.create_china_unit_state(%L)', '  sonda c1 c a '), false));

  -- Borrar con UN solo tipo de dependencia: sale bien (las FK cascadean).
  v_co := v_co || jsonb_build_object(
    'deleteOnlyTransitions', pg_temp.as_user(v_owner, format(
      'select public.delete_china_unit_state(%L::uuid)', v_cs_tr), false),
    'deleteOnlyRequirements', pg_temp.as_user(v_owner, format(
      'select public.delete_china_unit_state(%L::uuid)', v_cs_req), false));

  -- La espera de China nombra una fase de Repuestos: borrarla dice quién la espera.
  v_co := v_co || jsonb_build_object(
    'deletePartStateWaitedByChina', pg_temp.as_user(v_owner, format(
      'select public.delete_part_state(%L::uuid)', v_ps_c), false),
    'deletePartStateWaitedByChinaRawFk', pg_temp.as_postgres(format(
      'delete from public.part_states where id = %L::uuid', v_ps_c)));
  perform pg_temp.must(v_owner, format(
    'select public.remove_china_unit_state_requirement(%L::uuid)', v_cr));
  v_co := v_co || jsonb_build_object(
    'deletePartStateAfterRemovingWait', pg_temp.as_user(v_owner, format(
      'select public.delete_part_state(%L::uuid)', v_ps_c), false));

  -- Escrituras directas por la API (como authenticated).
  v_co := v_co || jsonb_build_object(
    'advisorInsertState', pg_temp.as_user(v_advisor,
      'insert into public.china_unit_states (name) values (''Sonda C1 directa'')', false),
    'ownerInsertAllowedRoles', pg_temp.as_user(v_owner, format(
      'insert into public.china_unit_state_allowed_roles (state_id, role_id) values (%L::uuid, %L::uuid)', v_cs_b, v_r_ok), false),
    'ownerUpdateTransition', pg_temp.as_user(v_owner, format(
      'update public.china_unit_state_transitions set to_state_id = %L::uuid where id = %L::uuid', v_cs_free, v_ct), false),
    'ownerInsertDocumentRequirement', pg_temp.as_user(v_owner, format(
      'insert into public.china_unit_state_requirements (state_id, kind) values (%L::uuid, ''document'')', v_cs_b), false),
    'ownerInsertDocumentWithType', pg_temp.as_user(v_owner, format(
      'insert into public.china_unit_state_requirements (state_id, kind, document_type_id, min_files, max_files, allowed_mime_types) values (%L::uuid, ''document'', %L::uuid, 2, 4, array[''application/pdf''])', v_cs_b, v_cdt2), false),
    'ownerInsertDocumentBadMime', pg_temp.as_user(v_owner, format(
      'insert into public.china_unit_state_requirements (state_id, kind, document_type_id, allowed_mime_types) values (%L::uuid, ''document'', %L::uuid, array[''application/x-sonda''])', v_cs_b, v_cdt2), false),
    'ownerInsertWaitWithShape', pg_temp.as_user(v_owner, format(
      'insert into public.china_unit_state_requirements (state_id, kind, wait_part_state_id, min_files) values (%L::uuid, ''wait'', %L::uuid, 2)', v_cs_b, v_ps_b), false),
    'ownerInsertFieldRequirement', pg_temp.as_user(v_owner, format(
      'insert into public.china_unit_state_requirements (state_id, kind, field_key) values (%L::uuid, ''field'', ''item.supplier'')', v_cs_b), false),
    'ownerInsertWaitWithoutTarget', pg_temp.as_user(v_owner, format(
      'insert into public.china_unit_state_requirements (state_id, kind) values (%L::uuid, ''wait'')', v_cs_b), false));

  -- ── La cascada, de verdad ────────────────────────────────────────────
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
  select coalesce(max(id), 0) into v_mark from public.audit_logs;
  v_res := pg_temp.as_user(v_owner, format(
    'select public.delete_china_unit_state(%L::uuid)', v_cs_casc), true);
  v_casc_c := jsonb_build_object(
    'deleteOutcome', v_res,
    'stateLeft', (select count(*) from public.china_unit_states where id = v_cs_casc),
    'transitionsLeft', (select count(*) from public.china_unit_state_transitions
                         where from_state_id = v_cs_casc or to_state_id = v_cs_casc),
    'requirementsLeft', (select count(*) from public.china_unit_state_requirements where state_id = v_cs_casc),
    'grantsLeft', (select count(*) from public.china_unit_state_allowed_roles where state_id = v_cs_casc),
    'auditTransitionsRemoved', (select (a.old_data ->> 'transitions_removed')::int
                                  from public.audit_logs a
                                 where a.id > v_mark and a.action = 'state_deleted' and a.target_id = v_cs_casc),
    'auditRequirementsRemoved', (select (a.old_data ->> 'requirements_removed')::int
                                   from public.audit_logs a
                                  where a.id > v_mark and a.action = 'state_deleted' and a.target_id = v_cs_casc),
    'auditExtraRoles', (select coalesce(a.old_data -> 'extra_roles', '[]'::jsonb)
                          from public.audit_logs a
                         where a.id > v_mark and a.action = 'state_deleted' and a.target_id = v_cs_casc));

  -- ── Borrar un rol concedido en una fase de China ─────────────────────
  perform pg_temp.must(v_owner, format(
    'select public.set_china_unit_state_allowed_roles(%L::uuid, array[%L::uuid, %L::uuid])', v_cs_a, v_r_ok, v_r_del));
  v_co := v_co || jsonb_build_object(
    'deleteRoleWithGrant', pg_temp.as_user(v_owner, format(
      'select public.rbac_delete_role(%L::uuid)', v_r_del), false),
    'deleteRoleRawFk', pg_temp.as_postgres(format(
      'delete from public.roles where id = %L::uuid', v_r_del)));
  perform pg_temp.must(v_owner, format(
    'select public.set_china_unit_state_allowed_roles(%L::uuid, array[%L::uuid])', v_cs_a, v_r_ok));
  v_co := v_co || jsonb_build_object(
    'deleteRoleAfterRemovingGrant', pg_temp.as_user(v_owner, format(
      'select public.rbac_delete_role(%L::uuid)', v_r_del), false));

  -- ── Auditoría: una fila por verbo, con target_table de China ─────────
  select coalesce(max(id), 0) into v_mark from public.audit_logs;
  perform pg_temp.must(v_owner, format(
    'select public.create_china_unit_state(%L, %L, null, false, false, 9990)', 'Sonda C1 C auditada', '#123456'));
  select id into v_cs_audit from public.china_unit_states where name = 'Sonda C1 C auditada';
  perform pg_temp.must(v_owner, format(
    'select public.update_china_unit_state(%L::uuid, %L::jsonb)', v_cs_audit, '{"color":"#654321"}'));
  perform pg_temp.must(v_owner, format(
    'select public.reorder_china_unit_states(array[%L::uuid, %L::uuid])', v_cs_audit, v_cs_b));
  perform pg_temp.must(v_owner, format(
    'select public.add_china_unit_state_transition(%L::uuid, %L::uuid)', v_cs_audit, v_cs_b));
  select id into v_ct_audit from public.china_unit_state_transitions
   where from_state_id = v_cs_audit and to_state_id = v_cs_b;
  perform pg_temp.must(v_owner, format(
    'select public.add_china_unit_state_wait(%L::uuid, %L::uuid)', v_cs_audit, v_ps_b));
  select id into v_cr_audit from public.china_unit_state_requirements
   where state_id = v_cs_audit and wait_part_state_id = v_ps_b;
  perform pg_temp.must(v_owner, format(
    'select public.set_china_unit_state_requirement_blocking(%L::uuid, true)', v_cr_audit));
  select jsonb_build_object('action', a.action::text, 'targetTable', a.target_table, 'name', a.new_data ->> 'name')
    into v_extra
    from public.audit_logs a
   where a.id > v_mark and a.action = 'state_requirement_created'
   order by a.id desc limit 1;
  v_co := v_co || jsonb_build_object('waitAudit', v_extra);
  perform pg_temp.must(v_owner, format(
    'select public.set_china_unit_state_allowed_roles(%L::uuid, array[%L::uuid])', v_cs_audit, v_r_ok));
  select count(*) into v_n from public.audit_logs where id > v_mark;
  perform pg_temp.must(v_owner, format(
    'select public.set_china_unit_state_allowed_roles(%L::uuid, array[%L::uuid])', v_cs_audit, v_r_ok));
  select count(*) into v_n2 from public.audit_logs where id > v_mark;
  v_co := v_co || jsonb_build_object('idempotentNoAudit', v_n = v_n2);
  perform pg_temp.must(v_owner, format(
    'select public.remove_china_unit_state_requirement(%L::uuid)', v_cr_audit));
  perform pg_temp.must(v_owner, format(
    'select public.remove_china_unit_state_transition(%L::uuid)', v_ct_audit));
  perform pg_temp.must(v_owner, format(
    'select public.delete_china_unit_state(%L::uuid)', v_cs_audit));
  select coalesce(jsonb_agg(jsonb_build_array(a.action::text, a.target_table) order by a.id), '[]'::jsonb)
    into v_audit
    from public.audit_logs a
   where a.id > v_mark and a.target_table like 'china\\_%';
  select a.old_data -> 'extra_roles' into v_extra
    from public.audit_logs a
   where a.id > v_mark and a.action = 'state_deleted' and a.target_table = 'china_unit_states'
   order by a.id desc limit 1;
  v_co := v_co || jsonb_build_object(
    'auditSequence', v_audit,
    'auditDeletedExtraRoles', coalesce(v_extra, '[]'::jsonb));

  -- ── C5: un requisito de documento se audita con su tipo por nombre ───
  select coalesce(max(id), 0) into v_mark from public.audit_logs;
  perform pg_temp.must(v_owner, format(
    'select public.add_china_unit_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid, p_is_blocking => false)', v_cs_b, v_cdt2));
  select id into v_cr_audit from public.china_unit_state_requirements
   where state_id = v_cs_b and document_type_id = v_cdt2;
  perform pg_temp.must(v_owner, format(
    'select public.set_china_unit_state_requirement_shape(%L::uuid, 2, 4, array[''application/pdf''])', v_cr_audit));
  perform pg_temp.must(v_owner, format(
    'select public.set_china_unit_state_requirement_blocking(%L::uuid, true)', v_cr_audit));
  perform pg_temp.must(v_owner, format(
    'select public.remove_china_unit_state_requirement(%L::uuid)', v_cr_audit));
  select coalesce(jsonb_agg(jsonb_build_array(a.action::text, coalesce(a.new_data ->> 'name', a.old_data ->> 'name', '?')) order by a.id), '[]'::jsonb)
    into v_audit
    from public.audit_logs a
   where a.id > v_mark and a.target_table = 'china_unit_state_requirements';
  v_co := v_co || jsonb_build_object('documentAudit', v_audit);

  -- ── El guardián de la clave ──────────────────────────────────────────
  v_guard := jsonb_build_object('holdersAtStart', (
    select coalesce(jsonb_agg(r.key order by r.key), '[]'::jsonb)
      from public.role_permissions rp join public.roles r on r.id = rp.role_id
     where rp.permission_key = 'flows.china.write'));
  -- 1) Al rol admin se la puede quitar: el owner la conserva.
  select coalesce(array_agg(permission_key order by permission_key), array[]::text[]) into v_admin_keys
    from public.role_permissions
   where role_id = v_role_admin and permission_key <> 'flows.china.write';
  select coalesce(array_agg(permission_key order by permission_key), array[]::text[]) into v_owner_keys
    from public.role_permissions
   where role_id = v_role_owner and permission_key <> 'flows.china.write';
  v_guard := v_guard || jsonb_build_object('removeFromAdmin', pg_temp.as_user(v_owner, format(
    'select public.rbac_set_role_permissions(%L::uuid, %L::text[])', v_role_admin, v_admin_keys), true));
  -- 2) Al owner, que ya es el último, no: la RPC lo anticipa.
  v_guard := v_guard || jsonb_build_object('removeFromLastHolder', pg_temp.as_user(v_owner, format(
    'select public.rbac_set_role_permissions(%L::uuid, %L::text[])', v_role_owner, v_owner_keys), false));
  -- 3) Y si se saltea la RPC (DELETE directo, diferido a inmediato), el
  --    CONSTRAINT TRIGGER lo frena igual.
  begin
    set constraints all immediate;
    delete from public.role_permissions where permission_key = 'flows.china.write';
    v_res := jsonb_build_object('sqlstate', null, 'message', null);
  exception when others then
    v_res := jsonb_build_object('sqlstate', sqlstate, 'message', sqlerrm);
  end;
  v_guard := v_guard || jsonb_build_object('triggerOnLastHolder', v_res);
  v_guard := v_guard || jsonb_build_object('holdersAfter', (
    select coalesce(jsonb_agg(r.key order by r.key), '[]'::jsonb)
      from public.role_permissions rp join public.roles r on r.id = rp.role_id
     where rp.permission_key = 'flows.china.write'));
  v_co := v_co || jsonb_build_object('guard', v_guard);

  insert into _sonda_c1 (payload) values (jsonb_build_object(
    'twins', (select coalesce(jsonb_object_agg(key, jsonb_build_object('parts', parts, 'china', china)), '{}'::jsonb)
                from _pares where key not like 'div/%'),
    'divergences', (select coalesce(jsonb_object_agg(substr(key, 5), jsonb_build_object('parts', parts, 'china', china)), '{}'::jsonb)
                from _pares where key like 'div/%'),
    'cascade', jsonb_build_object('parts', v_casc_p, 'china', v_casc_c),
    'chinaOnly', v_co));
end
$sonda$;

select payload::text from _sonda_c1;

rollback;
`
}

export function parseChinaFlowConfigProbe(
  raw: string,
): ChinaFlowConfigProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda del flujo China (C1) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as ChinaFlowConfigProbeSnapshot
}
