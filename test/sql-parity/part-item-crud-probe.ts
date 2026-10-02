/**
 * Sonda de COMPORTAMIENTO del borrado de un repuesto y de la autoría de sus
 * notas (B4b de docs/repuestos-y-flujos.md §6.2, §6.3, §12). Hermana de
 * `part-lead-link-probe.ts`: corre dentro de un `BEGIN … ROLLBACK` desde
 * `pnpm gen:sql-snapshot` y al snapshot llegan SQLSTATE y mensajes (fixtures de
 * nombre fijo, nunca uuids ni marcas de tiempo).
 *
 * LAS REGLAS.
 *   · `delete_part_item` borra de verdad un repuesto SÓLO si no dejó rastro: con
 *     una fila en `part_item_state_history` o en `part_item_notes` (también una
 *     nota ya borrada) rechaza con 23514 y un mensaje legible. Pide
 *     `parts.project.write` (42501). Audita `part_item_deleted`.
 *   · Una nota (body, happened_on, deleted_at) sólo la cambia quien la escribió
 *     (42501); el `ON DELETE SET NULL` de un perfil (que sólo cambia created_by)
 *     no se frena, y sin sesión (service_role) no se aplica.
 *
 * ACTORES. El owner y dos asesores del seed con un rol ADITIVO temporal: uno que
 * lee y escribe repuestos, otro que sólo lee.
 *
 *   deleteClean            un repuesto sin rastro se borra (y deja su auditoría)
 *   deleteWithMove         con un cambio de fase en el historial: 23514
 *   deleteWithNote         con una nota viva: 23514
 *   deleteWithDeletedNote  con sólo una nota ya borrada: 23514 igual
 *   deleteWithoutKey       sin parts.project.write: 42501, el repuesto sigue
 *   deleteMissing          un id que no existe: 23503
 *   directDelete           DELETE directo por la API: 42501 (sin GRANT)
 *   noteByOther / noteDeleteByOther / noteDeleteByAuthor / noteSetNullByOther /
 *   noteNoSession          la regla de autoría de las notas
 */

export interface CrudOutcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
}

export interface PartItemCrudProbeSnapshot {
  deleteClean: CrudOutcome
  /** El repuesto ya no existe tras `deleteClean`. */
  cleanGone: boolean
  /** Filas de auditoría `part_item_deleted` que dejó, y la descripción guardada. */
  cleanAudit: { rows: number; description: string | null }
  deleteWithMove: CrudOutcome
  deleteWithNote: CrudOutcome
  deleteWithDeletedNote: CrudOutcome
  deleteWithoutKey: CrudOutcome
  deleteMissing: CrudOutcome
  directDelete: CrudOutcome
  /** Los repuestos rechazados siguen ahí, con su historial y sus notas. */
  survivors: { withMove: boolean; withNote: boolean; withoutKey: boolean }
  noteByOther: CrudOutcome
  noteDeleteByOther: CrudOutcome
  noteDeleteByAuthor: CrudOutcome
  noteSetNullByOther: CrudOutcome
  /** Sin sesión el UPDATE pasa; `rows` = cuántas filas tocó. */
  noteNoSession: CrudOutcome & { rows: number }
  trigger: { exists: boolean; securityDefiner: boolean | null }
}

export function partItemCrudProbeSql(): string {
  return `
begin;

create temp table _sonda_b4b (payload jsonb) on commit drop;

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

-- Igual, pero SIN deshacer: lo que hace queda (para ver el efecto después).
create function pg_temp.as_user_keep(p_uid uuid, p_sql text) returns jsonb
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
  exception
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
  v_tag      constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 10);
  v_ghost    constant uuid := '00000000-0000-0000-0000-00000000dead';
  v_owner    uuid;
  v_rw       uuid;
  v_ro       uuid;
  v_role_rw  uuid;
  v_role_ro  uuid;
  v_state    uuid;
  v_project  uuid;
  v_clean    uuid;
  v_move     uuid;
  v_note     uuid;
  v_dnote    uuid;
  v_nokey    uuid;
  v_n_owner  uuid;
  v_n_rw     uuid;
  v_rows     integer;
  v_out      jsonb := '{}'::jsonb;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by email limit 1;
  select id into v_rw from public.profiles
   where role = 'advisor' and is_active and not is_blocked order by email limit 1;
  select id into v_ro from public.profiles
   where role = 'advisor' and is_active and not is_blocked order by email offset 1 limit 1;
  if v_owner is null or v_rw is null or v_ro is null then
    raise exception 'La sonda B4b necesita un owner y dos asesores activos en el seed.';
  end if;

  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_b4b_rw_' || v_tag, 'Sonda B4b leer y escribir', false, 900) returning id into v_role_rw;
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_b4b_ro_' || v_tag, 'Sonda B4b sólo leer', false, 901) returning id into v_role_ro;
  insert into public.role_permissions (role_id, permission_key)
  values (v_role_rw, 'parts.project.read'), (v_role_rw, 'parts.project.write'),
         (v_role_ro, 'parts.project.read');
  insert into public.user_roles (user_id, role_id, is_primary)
  values (v_rw, v_role_rw, false), (v_ro, v_role_ro, false);

  insert into public.part_states (name, sort_order, is_initial, created_by)
  values ('Sonda B4b inicial ' || v_tag, 9990, true, v_owner) returning id into v_state;
  insert into public.part_projects (vehicle_label, client_name, created_by)
  values ('Sonda B4b proyecto', 'Cliente B4b', v_owner) returning id into v_project;

  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_project, 'Sonda B4b limpio', v_state, v_owner) returning id into v_clean;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_project, 'Sonda B4b con movimiento', v_state, v_owner) returning id into v_move;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_project, 'Sonda B4b con nota', v_state, v_owner) returning id into v_note;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_project, 'Sonda B4b con nota borrada', v_state, v_owner) returning id into v_dnote;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_project, 'Sonda B4b sin la clave', v_state, v_owner) returning id into v_nokey;

  insert into public.part_item_state_history (item_id, from_state_id, to_state_id, changed_by)
  values (v_move, null, v_state, v_owner);
  insert into public.part_item_notes (item_id, body, created_by)
  values (v_note, 'nota viva', v_owner);
  insert into public.part_item_notes (item_id, body, created_by, deleted_at, deleted_by)
  values (v_dnote, 'nota ya borrada', v_owner, now(), v_owner);

  -- Las notas de la regla de autoría: una del owner y una del asesor que escribe.
  insert into public.part_item_notes (item_id, body, created_by)
  values (v_nokey, 'nota del owner', v_owner) returning id into v_n_owner;
  insert into public.part_item_notes (item_id, body, created_by)
  values (v_nokey, 'nota del asesor', v_rw) returning id into v_n_rw;

  v_out := v_out || jsonb_build_object(
    'deleteClean', pg_temp.as_user_keep(v_rw, format('select public.delete_part_item(%L)', v_clean)),
    'deleteWithMove', pg_temp.as_user(v_rw, format('select public.delete_part_item(%L)', v_move)),
    'deleteWithNote', pg_temp.as_user(v_rw, format('select public.delete_part_item(%L)', v_note)),
    'deleteWithDeletedNote', pg_temp.as_user(v_rw, format('select public.delete_part_item(%L)', v_dnote)),
    'deleteWithoutKey', pg_temp.as_user(v_ro, format('select public.delete_part_item(%L)', v_nokey)),
    'deleteMissing', pg_temp.as_user(v_rw, format('select public.delete_part_item(%L)', v_ghost)),
    'directDelete', pg_temp.as_user(v_owner, format('delete from public.part_items where id = %L', v_clean)));

  v_out := v_out || jsonb_build_object(
    'cleanGone', not exists (select 1 from public.part_items where id = v_clean),
    'cleanAudit', jsonb_build_object(
      'rows', (select count(*) from public.audit_logs
                where action = 'part_item_deleted' and target_id = v_clean),
      'description', (select old_data->>'description' from public.audit_logs
                       where action = 'part_item_deleted' and target_id = v_clean limit 1)),
    'survivors', jsonb_build_object(
      'withMove', exists (select 1 from public.part_items where id = v_move),
      'withNote', exists (select 1 from public.part_items where id = v_note),
      'withoutKey', exists (select 1 from public.part_items where id = v_nokey)));

  v_out := v_out || jsonb_build_object(
    -- Otra persona (el asesor que sólo lee no puede ni escribir: se usa el que
    -- escribe sobre la nota del owner).
    'noteByOther', pg_temp.as_user(v_rw, format(
      'update public.part_item_notes set body = %L where id = %L', 'reescrita', v_n_owner)),
    'noteDeleteByOther', pg_temp.as_user(v_rw, format(
      'update public.part_item_notes set deleted_at = now(), deleted_by = %L where id = %L', v_rw, v_n_owner)),
    'noteDeleteByAuthor', pg_temp.as_user(v_rw, format(
      'update public.part_item_notes set deleted_at = now(), deleted_by = %L where id = %L', v_rw, v_n_rw)),
    -- Lo que hace el ON DELETE SET NULL de un perfil: sólo toca created_by.
    'noteSetNullByOther', pg_temp.as_user(v_rw, format(
      'update public.part_item_notes set created_by = null where id = %L', v_n_owner)));

  -- Sin sesión (service_role, una migración): la guarda no se aplica.
  perform set_config('request.jwt.claims', '', true);
  update public.part_item_notes set body = 'sin sesión' where id = v_n_owner;
  get diagnostics v_rows = row_count;
  v_out := v_out || jsonb_build_object('noteNoSession',
    jsonb_build_object('sqlstate', null, 'message', null, 'rows', v_rows));

  v_out := v_out || jsonb_build_object('trigger', jsonb_build_object(
    'exists', exists (select 1 from pg_trigger t
                       where t.tgrelid = 'public.part_item_notes'::regclass
                         and t.tgname = 'trg_part_item_notes_author'),
    'securityDefiner', (select p.prosecdef from pg_proc p
                          join pg_namespace n on n.oid = p.pronamespace
                         where n.nspname = 'public' and p.proname = 'enforce_part_item_note_author')));

  insert into _sonda_b4b (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_b4b;

rollback;
`
}

export function parsePartItemCrudProbe(raw: string): PartItemCrudProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda del borrado de repuestos y de las notas (B4b) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as PartItemCrudProbeSnapshot
}
