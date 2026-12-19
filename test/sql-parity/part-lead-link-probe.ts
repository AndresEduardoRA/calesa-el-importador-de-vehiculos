/**
 * Sonda de COMPORTAMIENTO del vínculo proyecto de repuestos → lead (B4a de
 * `docs/DECISIONES.md` › «Repuestos», el cierre de lo que dejó B3a). Hermana de
 * `part-projects-probe.ts`: corre dentro de un `BEGIN … ROLLBACK` desde
 * `pnpm gen:sql-snapshot` y al snapshot llegan SQLSTATE y mensajes (fixtures de
 * nombre fijo, nunca uuids ni marcas de tiempo).
 *
 * LA REGLA. `part_projects.lead_id` sólo puede apuntar a un lead que QUIEN
 * ESCRIBE puede ver (la RLS de leads manda, no una copia de ella) y la base no
 * confirma si el uuid existe: «no existe» y «existe pero no lo ves» dan el mismo
 * SQLSTATE y el mismo mensaje.
 *
 * ACTORES. El owner (ve todos los leads) y un asesor del seed con un rol ADITIVO
 * temporal que tiene `parts.project.read` + `parts.project.write`. El asesor ve
 * los leads que él creó; no ve los del owner.
 *
 *   insertVisible / insertInvisible / insertNonexistent
 *   updateToInvisible / updateToNonexistent / updateToVisible
 *   insertDeletedLead      un lead propio en el borrado suave tampoco se ve
 *   unrelatedUpdateKeeps   editar otro campo de un proyecto con un lead que el
 *                          asesor no ve NO se rechaza (el vínculo no cambia)
 *   unlink                 quitar el vínculo siempre se puede
 *   ownerLinksAny          control positivo: el owner vincula cualquiera
 *   sameMessage            los dos rechazos son idénticos (sin oráculo)
 *   trigger                el trigger existe y su función es SECURITY INVOKER
 */

export interface LeadLinkOutcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
}

export interface PartLeadLinkProbeSnapshot {
  insertVisible: LeadLinkOutcome
  insertInvisible: LeadLinkOutcome
  insertNonexistent: LeadLinkOutcome
  updateToInvisible: LeadLinkOutcome
  updateToNonexistent: LeadLinkOutcome
  updateToVisible: LeadLinkOutcome
  insertDeletedLead: LeadLinkOutcome
  unrelatedUpdateKeeps: LeadLinkOutcome
  unlink: LeadLinkOutcome
  ownerLinksAny: LeadLinkOutcome
  /** El rechazo de «existe y no lo ves» es idéntico al de «no existe». */
  sameMessage: boolean
  /** El asesor ve su lead y no ve el del owner (la premisa de los casos). */
  premise: { advisorSeesOwn: boolean; advisorSeesOwners: boolean }
  trigger: { exists: boolean; securityDefiner: boolean | null }
}

export function partLeadLinkProbeSql(): string {
  return `
begin;

create temp table _sonda_b4a (payload jsonb) on commit drop;

-- Corre p_sql como p_uid (authenticated), deshaciéndolo. Devuelve {sqlstate, message}.
create function pg_temp.as_user(p_uid uuid, p_sql text) returns jsonb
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
    raise exception 'sonda rollback' using errcode = 'RB000';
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

do $sonda$
declare
  v_tag       constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 10);
  v_ghost     constant uuid := '00000000-0000-0000-0000-00000000dead';
  v_owner     uuid;
  v_adv       uuid;
  v_role      uuid;
  v_lead_own  uuid;
  v_lead_dead uuid;
  v_lead_oth  uuid;
  v_p_other   uuid;
  v_p_mine    uuid;
  v_res_inv   jsonb;
  v_res_non   jsonb;
  v_out       jsonb := '{}'::jsonb;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by email limit 1;
  select id into v_adv from public.profiles
   where role = 'advisor' and is_active and not is_blocked order by email limit 1;
  if v_owner is null or v_adv is null then
    raise exception 'La sonda B4a necesita un owner y un asesor activos en el seed.';
  end if;

  -- Un rol aditivo temporal: leer y escribir repuestos (sin nada más).
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_b4a_rw_' || v_tag, 'Sonda B4a leer y escribir', false, 900) returning id into v_role;
  insert into public.role_permissions (role_id, permission_key)
  values (v_role, 'parts.project.read'), (v_role, 'parts.project.write');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_adv, v_role, false);

  -- Leads: uno del asesor (lo ve), uno del asesor en borrado suave (no lo ve) y
  -- uno del owner (no lo ve el asesor).
  insert into public.leads (full_name, primary_phone, created_by)
  values ('Sonda B4a lead propio', '+59170000001', v_adv) returning id into v_lead_own;
  insert into public.leads (full_name, primary_phone, created_by, deleted_at)
  values ('Sonda B4a lead borrado', '+59170000002', v_adv, now()) returning id into v_lead_dead;
  insert into public.leads (full_name, primary_phone, created_by)
  values ('Sonda B4a lead ajeno', '+59170000003', v_owner) returning id into v_lead_oth;

  -- Un proyecto (del owner) ya vinculado a un lead que el asesor no ve, y uno propio.
  insert into public.part_projects (vehicle_label, client_name, lead_id, created_by)
  values ('Sonda B4a vinculado', 'Cliente B4a', v_lead_oth, v_owner) returning id into v_p_other;
  insert into public.part_projects (vehicle_label, client_name, created_by)
  values ('Sonda B4a propio', 'Cliente B4a', v_adv) returning id into v_p_mine;

  v_out := v_out || jsonb_build_object('premise', jsonb_build_object(
    'advisorSeesOwn',     pg_temp.n_as(v_adv, format('select count(*) from public.leads where id = %L', v_lead_own)) = 1,
    'advisorSeesOwners',  pg_temp.n_as(v_adv, format('select count(*) from public.leads where id = %L', v_lead_oth)) > 0));

  v_res_inv := pg_temp.as_user(v_adv, format(
    'insert into public.part_projects (vehicle_label, client_name, lead_id) values (%L, %L, %L)',
    'Sonda B4a alta', 'Cliente B4a', v_lead_oth));
  v_res_non := pg_temp.as_user(v_adv, format(
    'insert into public.part_projects (vehicle_label, client_name, lead_id) values (%L, %L, %L)',
    'Sonda B4a alta', 'Cliente B4a', v_ghost));

  v_out := v_out || jsonb_build_object(
    'insertVisible', pg_temp.as_user(v_adv, format(
      'insert into public.part_projects (vehicle_label, client_name, lead_id) values (%L, %L, %L)',
      'Sonda B4a alta', 'Cliente B4a', v_lead_own)),
    'insertInvisible', v_res_inv,
    'insertNonexistent', v_res_non,
    'sameMessage', v_res_inv = v_res_non and v_res_inv->>'sqlstate' is not null,
    'insertDeletedLead', pg_temp.as_user(v_adv, format(
      'insert into public.part_projects (vehicle_label, client_name, lead_id) values (%L, %L, %L)',
      'Sonda B4a alta', 'Cliente B4a', v_lead_dead)),
    'updateToInvisible', pg_temp.as_user(v_adv, format(
      'update public.part_projects set lead_id = %L where id = %L', v_lead_oth, v_p_mine)),
    'updateToNonexistent', pg_temp.as_user(v_adv, format(
      'update public.part_projects set lead_id = %L where id = %L', v_ghost, v_p_mine)),
    'updateToVisible', pg_temp.as_user(v_adv, format(
      'update public.part_projects set lead_id = %L where id = %L', v_lead_own, v_p_mine)),
    'unrelatedUpdateKeeps', pg_temp.as_user(v_adv, format(
      'update public.part_projects set client_phone = %L where id = %L', '+591 700 11111', v_p_other)),
    'unlink', pg_temp.as_user(v_adv, format(
      'update public.part_projects set lead_id = null where id = %L', v_p_other)),
    'ownerLinksAny', pg_temp.as_user(v_owner, format(
      'insert into public.part_projects (vehicle_label, client_name, lead_id) values (%L, %L, %L)',
      'Sonda B4a alta', 'Cliente B4a', v_lead_oth)));

  v_out := v_out || jsonb_build_object('trigger', jsonb_build_object(
    'exists', exists (select 1 from pg_trigger t
                       where t.tgrelid = 'public.part_projects'::regclass
                         and t.tgname = 'trg_part_projects_lead_visible'),
    'securityDefiner', (select p.prosecdef from pg_proc p
                          join pg_namespace n on n.oid = p.pronamespace
                         where n.nspname = 'public' and p.proname = 'enforce_part_project_lead_visible')));

  insert into _sonda_b4a (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_b4a;

rollback;
`
}

export function parsePartLeadLinkProbe(raw: string): PartLeadLinkProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda del vínculo proyecto → lead (B4a) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as PartLeadLinkProbeSnapshot
}
