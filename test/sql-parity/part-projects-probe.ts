/**
 * Sonda de COMPORTAMIENTO de proyectos e ítems de repuestos (B3a de
 * docs/repuestos-y-flujos.md §3.4, §5.1, §6.1–§6.3, §6.7, §7, §12). Hermana de
 * `part-flow-config-probe.ts` (B2a): corre dentro de un `BEGIN … ROLLBACK`
 * desde `pnpm gen:sql-snapshot`, y al snapshot llegan SQLSTATE, mensajes y
 * conteos (fixtures de nombre fijo, nunca uuids ni marcas de tiempo), así que
 * `snapshot-freshness` la puede regenerar y comparar byte a byte.
 *
 * POR QUÉ COMPORTAMIENTO Y NO TEXTO. «Sin la clave no se lee ninguna fila» o
 * «un vehículo en la papelera no esconde su proyecto» no son cosas que un
 * regex sobre una política pueda probar: una política puede nombrar la clave y
 * no llegar a aplicarse (una `FOR ALL` vecina, un GRANT de más). Cada caso se
 * ejercita con los actores reales (`authenticated` con los claims de un
 * usuario del seed) y se mide el resultado.
 *
 * ACTORES. El owner y tres asesores del seed (sin ninguna clave de repuestos
 * de base). A cada asesor se le da un rol ADITIVO temporal con exactamente las
 * claves del caso:
 *   advisorNoKey   ninguna
 *   advisorRead    parts.project.read
 *   advisorWrite   parts.project.read + parts.project.write
 *   advisorWriteOnly   parts.project.write (escribe sin leer)
 *
 * LO QUE MIDE, por pedido de B3a:
 *   read              sin parts.project.read no se lee NINGUNA fila de las
 *                     cuatro tablas (con control positivo: el owner sí).
 *   writes            con read pero sin write no se crea ni se edita nada; con
 *                     write sí. Sin DELETE directo en ninguna tabla.
 *   stateGuards       parts.item.advance no es decorativa: current_state_id,
 *                     project_id y el historial no se escriben directo, ni
 *                     siquiera el owner; el alta sólo entra a una fase inicial
 *                     y activa.
 *   vehicleUnique     un segundo proyecto para el mismo vehículo da un mensaje
 *                     legible (alta, edición, y quien escribe sin leer); el
 *                     índice único es el respaldo; los externos conviven.
 *   delete            borrar con repuestos falla legible (RPC) y por la FK
 *                     RESTRICT cruda; sin repuestos borra y audita.
 *   trash             un vehículo vinculado que va a la papelera NO esconde su
 *                     proyecto, que conserva la foto; restaurar no toca nada;
 *                     al purgarlo vehicle_id pasa a NULL.
 *   contacts          las RPC de contactos devuelven sólo id y nombre, nunca
 *                     teléfono, email ni notas, y sólo con parts.project.read.
 *   lead              mostrar el lead vinculado no se salta la RLS de leads.
 *   deleteState       delete_part_state frena una fase con repuestos o con
 *                     historial, con mensaje legible.
 *   keys / foreignKeys / itemColumns   el catálogo de claves, las acciones de
 *                     borrado de cada FK y las columnas de part_items.
 */

export interface Outcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
  /** Filas afectadas (`GET DIAGNOSTICS … ROW_COUNT`); `null` si falló. */
  rows: number | null
}

export interface RowCounts {
  projects: number
  items: number
  history: number
  notes: number
}

export interface ContactsReading {
  /** Claves de primer nivel de `parts_contact_options`. */
  optionsKeys: string[]
  /** Unión de las claves de cada opción devuelta. */
  optionElementKeys: string[]
  hasMarkedCategory: boolean | null
  optionNames: string[]
  /** Unión de las claves de cada fila de `parts_contact_names`. */
  namesKeys: string[]
  nameRows: string[]
  /** El texto devuelto contiene algún teléfono, email, nota o dirección. */
  leaksSensitive: boolean
}

export interface PartProjectsProbeSnapshot {
  read: {
    advisorNoKey: RowCounts
    advisorRead: RowCounts
    owner: RowCounts
  }
  writes: {
    readOnly: {
      insertProject: Outcome
      updateProject: Outcome
      insertItem: Outcome
      updateItem: Outcome
      insertNote: Outcome
      updateNote: Outcome
      deleteProjectRpc: Outcome
    }
    withWrite: {
      insertProject: Outcome
      updateProject: Outcome
      insertItem: Outcome
      updateItemPrice: Outcome
      insertNote: Outcome
      softDeleteNote: Outcome
    }
    /** Sin DELETE directo, ni siquiera el owner. */
    directDelete: {
      project: Outcome
      item: Outcome
      note: Outcome
      history: Outcome
    }
  }
  stateGuards: {
    /** Con la clave de escribir, pero sin la de avanzar. */
    withWrite: {
      updateCurrentState: Outcome
      updateProjectId: Outcome
      updateCreatedBy: Outcome
      insertInInitial: Outcome
      insertInIntermediate: Outcome
      insertInRetiredInitial: Outcome
      insertHistory: Outcome
    }
    owner: {
      updateCurrentState: Outcome
      insertHistory: Outcome
      updateHistory: Outcome
    }
  }
  vehicleUnique: {
    insertDuplicate: Outcome
    updateToDuplicate: Outcome
    writeOnlyInsertDuplicate: Outcome
    twoExternals: Outcome
    /** Con el trigger apagado: lo que dice el índice único. */
    indexBackstop: Outcome
  }
  delete: {
    withItems: Outcome
    rawForeignKey: Outcome
    missing: Outcome
    empty: Outcome
    emptyGone: boolean
    /** `[action, target_table, vehicle_label, client_name]` de lo que auditó. */
    audit: [string, string, string, string][]
  }
  trash: {
    beforeTrash: { vehicleVisible: boolean; projectVisible: boolean }
    /** Vehículo en la papelera, leído por quien tiene sólo parts.project.read. */
    inTrash: {
      vehicleVisible: boolean
      projectVisible: boolean
      projectKeepsPhoto: boolean
      linkKept: boolean
    }
    afterRestore: { vehicleVisible: boolean; linkKept: boolean }
    purge: Outcome
    afterPurge: {
      vehicleGone: boolean
      projectExists: boolean
      vehicleIdNull: boolean
      photoKept: boolean
    }
  }
  contacts: {
    marked: ContactsReading
    noMarkedCategory: {
      hasMarkedCategory: boolean | null
      includesShared: boolean
      excludesPrivate: boolean
    }
    advisorNoKey: { options: Outcome; names: Outcome }
    /** Sin ids de la página no hay nada; un id sin repuesto que lo use, tampoco. */
    namesBounded: { emptyArray: number; unreferenced: number }
    /** `public.contact_companies` directo: la RLS de admin/owner no se abre. */
    directTableRead: number
  }
  lead: {
    /** Lo que ve quien no puede ver el lead vinculado. */
    readerSeesOwnData: boolean
    readerSeesLead: boolean
    ownerSeesLead: boolean
    /** DEFINER de `public` que nombran a la vez repuestos y leads. */
    definersReadingPartsAndLeads: string[]
  }
  deleteState: {
    withItems: Outcome
    historyOnly: Outcome
  }
  keys: {
    key: string
    module: string
    enforcedAt: string
  }[]
  /** Roles (no temporales) que tienen cada clave de B3a. */
  holders: Record<string, string[]>
  advisorSystemRoleParts: number
  foreignKeys: Record<string, string>
  itemColumns: string[]
}

/**
 * El script entero. Se corre con `psql -v ON_ERROR_STOP=1 -qAt`: la única
 * línea de salida es el JSON. Cualquier error de fixture aborta la sonda.
 */
export function partProjectsProbeSql(): string {
  return `
begin;

create temp table _sonda_b3a (payload jsonb) on commit drop;

-- Corre p_sql como p_uid (authenticated). p_keep = false: mide y deshace
-- (RB000); p_keep = true: los efectos quedan. Devuelve {sqlstate, message, rows}.
create function pg_temp.as_user(p_uid uuid, p_sql text, p_keep boolean) returns jsonb
language plpgsql as $f$
declare
  v_state text;
  v_msg   text;
  v_rows  bigint;
begin
  begin
    perform set_config('request.jwt.claims',
      jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    execute p_sql;
    get diagnostics v_rows = row_count;
    if not p_keep then
      raise exception 'sonda rollback' using errcode = 'RB000';
    end if;
  exception
    when sqlstate 'RB000' then null;
    when others then
      v_state := sqlstate;
      v_msg   := sqlerrm;
      v_rows  := null;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return jsonb_build_object('sqlstate', v_state, 'message', v_msg, 'rows', v_rows);
end
$f$;

-- Una fixture que falla aborta la sonda entera.
create function pg_temp.must(p_uid uuid, p_sql text) returns void
language plpgsql as $f$
declare
  v_res jsonb := pg_temp.as_user(p_uid, p_sql, true);
begin
  if v_res->>'sqlstate' is not null then
    raise exception 'Fixture de la sonda B3a falló (%): % — %', p_sql, v_res->>'sqlstate', v_res->>'message';
  end if;
end
$f$;

-- Un conteo como p_uid (authenticated), sin efectos.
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
exception when others then
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  raise;
end
$f$;

-- Un jsonb como p_uid (authenticated). Si falla: {"error": sqlstate}.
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
    v_json := jsonb_build_object('error', sqlstate);
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return v_json;
end
$f$;

-- Una sentencia como postgres (sin RLS), midiendo y deshaciendo.
create function pg_temp.as_postgres(p_sql text) returns jsonb
language plpgsql as $f$
declare
  v_state text;
  v_msg   text;
  v_rows  bigint;
begin
  begin
    execute p_sql;
    get diagnostics v_rows = row_count;
    raise exception 'sonda rollback' using errcode = 'RB000';
  exception
    when sqlstate 'RB000' then null;
    when others then
      v_state := sqlstate;
      v_msg   := sqlerrm;
      v_rows  := null;
  end;
  return jsonb_build_object('sqlstate', v_state, 'message', v_msg, 'rows', v_rows);
end
$f$;

-- Los cuatro conteos de lo que la fixture sembró, vistos por p_uid.
create function pg_temp.counts_as(p_uid uuid, p_projects uuid[], p_items uuid[], p_notes uuid[]) returns jsonb
language plpgsql as $f$
begin
  return jsonb_build_object(
    'projects', pg_temp.n_as(p_uid, format('select count(*) from public.part_projects where id = any(%L::uuid[])', p_projects)),
    'items',    pg_temp.n_as(p_uid, format('select count(*) from public.part_items where id = any(%L::uuid[])', p_items)),
    'history',  pg_temp.n_as(p_uid, format('select count(*) from public.part_item_state_history where item_id = any(%L::uuid[])', p_items)),
    'notes',    pg_temp.n_as(p_uid, format('select count(*) from public.part_item_notes where id = any(%L::uuid[])', p_notes)));
end
$f$;

do $sonda$
declare
  v_nil        constant text := '00000000-0000-0000-0000-00000000ffff';
  v_tag        constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 10);
  v_owner      uuid;
  v_admin      uuid;
  v_adv_none   uuid;
  v_adv_read   uuid;
  v_adv_rw     uuid;
  v_adv_wo     uuid;
  v_advisors   uuid[];
  v_r_read     uuid;
  v_r_rw       uuid;
  v_r_wo       uuid;
  v_state      uuid;
  v_s_init     uuid;
  v_s_off      uuid;
  v_s_mid      uuid;
  v_s_hist     uuid;
  v_lead       uuid;
  v_co_a       uuid;
  v_co_b       uuid;
  v_co_priv    uuid;
  v_cat        uuid;
  v_vehicle    uuid;
  v_p_ext      uuid;
  v_p_items    uuid;
  v_p_empty    uuid;
  v_p_veh      uuid;
  v_item       uuid;
  v_note       uuid;
  v_batch      uuid;
  v_batch2     uuid;
  v_res        jsonb;
  v_mark       bigint;
  v_json       jsonb;
  v_names      jsonb;
  v_sens       text[] := array['555-0101-sonda', 'a@sonda-b3a.invalid', 'nota-secreta-sonda', 'Calle Sonda B3a 123'];
  v_out        jsonb := '{}'::jsonb;
  v_read       jsonb := '{}'::jsonb;
  v_ro         jsonb;
  v_rw         jsonb;
  v_dd         jsonb;
  v_sg         jsonb;
  v_sg_w       jsonb;
  v_sg_o       jsonb;
  v_vu         jsonb;
  v_del        jsonb;
  v_tr         jsonb;
  v_ct         jsonb;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by email limit 1;
  select id into v_admin from public.profiles
   where role = 'admin' and is_active and not is_blocked order by email limit 1;
  select array_agg(id order by email) into v_advisors from (
    select id, email from public.profiles
     where role = 'advisor' and is_active and not is_blocked order by email limit 4) a;
  if v_owner is null or v_admin is null or coalesce(cardinality(v_advisors), 0) < 4 then
    raise exception 'La sonda B3a necesita un owner, un admin y cuatro asesores activos en el seed.';
  end if;
  v_adv_none := v_advisors[1];
  v_adv_read := v_advisors[2];
  v_adv_rw   := v_advisors[3];
  v_adv_wo   := v_advisors[4];
  select id into v_state from public.vehicle_states order by is_initial desc, sort_order limit 1;

  -- ── Las claves, ANTES de crear los roles temporales ──────────────────
  v_out := v_out || jsonb_build_object(
    'keys', (select coalesce(jsonb_agg(jsonb_build_object('key', p.key, 'module', p.module, 'enforcedAt', p.enforced_at) order by p.key), '[]'::jsonb)
               from public.permissions p
              where p.key in ('parts.project.read', 'parts.project.write', 'parts.item.advance')),
    'holders', (select coalesce(jsonb_object_agg(k.key, k.holders), '{}'::jsonb)
                  from (select p.key,
                               (select coalesce(jsonb_agg(r.key order by r.key), '[]'::jsonb)
                                  from public.role_permissions rp join public.roles r on r.id = rp.role_id
                                 where rp.permission_key = p.key) as holders
                          from public.permissions p
                         where p.key in ('parts.project.read', 'parts.project.write', 'parts.item.advance')) k),
    'advisorSystemRoleParts', (select count(*) from public.role_permissions rp join public.roles r on r.id = rp.role_id
                                where r.key = 'advisor' and rp.permission_key like 'parts.%'));

  -- ── Fixture: tres roles aditivos, uno por asesor ─────────────────────
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_b3a_read_' || v_tag, 'Sonda B3a sólo leer', false, 900) returning id into v_r_read;
  insert into public.role_permissions (role_id, permission_key) values (v_r_read, 'parts.project.read');
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_b3a_rw_' || v_tag, 'Sonda B3a leer y escribir', false, 901) returning id into v_r_rw;
  insert into public.role_permissions (role_id, permission_key) values
    (v_r_rw, 'parts.project.read'), (v_r_rw, 'parts.project.write');
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_b3a_wo_' || v_tag, 'Sonda B3a sólo escribir', false, 902) returning id into v_r_wo;
  insert into public.role_permissions (role_id, permission_key) values (v_r_wo, 'parts.project.write');
  insert into public.user_roles (user_id, role_id, is_primary) values
    (v_adv_read, v_r_read, false), (v_adv_rw, v_r_rw, false), (v_adv_wo, v_r_wo, false);

  -- ── Fixture: fases ───────────────────────────────────────────────────
  insert into public.part_states (name, created_by, sort_order, is_initial)
  values ('Sonda B3a inicial', v_owner, 9970, true) returning id into v_s_init;
  insert into public.part_states (name, created_by, sort_order, is_initial, is_active)
  values ('Sonda B3a inicial retirada', v_owner, 9971, true, false) returning id into v_s_off;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda B3a intermedia', v_owner, 9972) returning id into v_s_mid;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda B3a sólo historial', v_owner, 9973) returning id into v_s_hist;

  -- ── Fixture: un lead que los asesores no ven (es del owner) ──────────
  insert into public.leads (full_name, primary_phone, created_by)
  values ('Sonda B3a lead', '+59170000000', v_owner) returning id into v_lead;

  -- ── Fixture: contactos con datos sensibles ───────────────────────────
  update public.contact_categories set purpose_key = null where purpose_key in ('courier', 'bodega_eeuu');
  insert into public.contact_categories (name, is_active, purpose_key)
  values ('Sonda B3a transportistas', true, 'courier') returning id into v_cat;
  insert into public.contact_companies (name, relation, city, address, phone, email, notes, visibility, owner_id)
  values ('Sonda B3a Courier A', 'company', 'Santa Cruz', 'Calle Sonda B3a 123', '555-0101-sonda',
          'a@sonda-b3a.invalid', 'nota-secreta-sonda', 'shared', v_owner) returning id into v_co_a;
  insert into public.contact_companies (name, relation, city, address, phone, email, notes, visibility, owner_id)
  values ('Sonda B3a Courier B', 'company', 'Santa Cruz', 'Calle Sonda B3a 123', '555-0101-sonda',
          'a@sonda-b3a.invalid', 'nota-secreta-sonda', 'shared', v_owner) returning id into v_co_b;
  insert into public.contact_companies (name, relation, city, address, phone, email, notes, visibility, owner_id)
  values ('Sonda B3a Courier privada', 'company', 'Santa Cruz', 'Calle Sonda B3a 123', '555-0101-sonda',
          'a@sonda-b3a.invalid', 'nota-secreta-sonda', 'private', v_owner) returning id into v_co_priv;
  insert into public.contact_company_categories (company_id, category_id) values
    (v_co_a, v_cat), (v_co_b, v_cat), (v_co_priv, v_cat);

  -- ── Fixture: vehículo, cuatro proyectos, un repuesto, historial y nota ─
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAB3A' || v_tag, 'Sonda B3a vehículo', 'X', 'Y', v_owner, v_owner, v_state)
  returning id into v_vehicle;
  insert into public.part_projects (vehicle_label, client_name, client_phone, lead_id, created_by)
  values ('Sonda B3a externo', 'Cliente B3a', '+591 700 00000', v_lead, v_owner) returning id into v_p_ext;
  insert into public.part_projects (vehicle_label, client_name, created_by)
  values ('Sonda B3a con ítems', 'Cliente B3a', v_owner) returning id into v_p_items;
  insert into public.part_projects (vehicle_label, client_name, created_by)
  values ('Sonda B3a vacío', 'Cliente B3a', v_owner) returning id into v_p_empty;
  insert into public.part_projects (vehicle_id, vehicle_label, vin, client_name, created_by)
  values (v_vehicle, 'Sonda B3a vehículo vinculado', 'SONDAB3AVIN000001', 'Cliente B3a', v_owner)
  returning id into v_p_veh;
  insert into public.part_items (project_id, description, current_state_id, supplier_company_id, courier_company_id, created_by)
  values (v_p_items, 'Sonda B3a repuesto', v_s_init, v_co_a, v_co_priv, v_owner) returning id into v_item;
  insert into public.part_item_state_history (item_id, from_state_id, to_state_id, changed_by, note)
  values (v_item, null, v_s_init, v_owner, 'Sonda B3a entrada'),
         (v_item, v_s_init, v_s_hist, v_owner, 'Sonda B3a pasó y volvió');
  -- La escribió el asesor que escribe (B4b): una nota sólo la borra su autor, y
  -- este caso prueba que CON la clave se puede borrar la propia.
  insert into public.part_item_notes (item_id, body, created_by)
  values (v_item, 'Sonda B3a nota', v_adv_rw) returning id into v_note;

  -- =====================================================================
  -- READ: sin parts.project.read no se lee NINGUNA fila de las cuatro tablas
  -- =====================================================================
  v_read := jsonb_build_object(
    'advisorNoKey', pg_temp.counts_as(v_adv_none, array[v_p_ext, v_p_items, v_p_empty, v_p_veh], array[v_item], array[v_note]),
    'advisorRead',  pg_temp.counts_as(v_adv_read, array[v_p_ext, v_p_items, v_p_empty, v_p_veh], array[v_item], array[v_note]),
    'owner',        pg_temp.counts_as(v_owner, array[v_p_ext, v_p_items, v_p_empty, v_p_veh], array[v_item], array[v_note]));
  v_out := v_out || jsonb_build_object('read', v_read);

  -- =====================================================================
  -- WRITES
  -- =====================================================================
  v_ro := jsonb_build_object(
    'insertProject', pg_temp.as_user(v_adv_read,
      'insert into public.part_projects (vehicle_label, client_name) values (''x'', ''y'')', false),
    'updateProject', pg_temp.as_user(v_adv_read, format(
      'update public.part_projects set notes = ''x'' where id = %L', v_p_ext), false),
    'insertItem', pg_temp.as_user(v_adv_read, format(
      'insert into public.part_items (project_id, description, current_state_id) values (%L, ''x'', %L)', v_p_ext, v_s_init), false),
    'updateItem', pg_temp.as_user(v_adv_read, format(
      'update public.part_items set price = 1 where id = %L', v_item), false),
    'insertNote', pg_temp.as_user(v_adv_read, format(
      'insert into public.part_item_notes (item_id, body) values (%L, ''x'')', v_item), false),
    'updateNote', pg_temp.as_user(v_adv_read, format(
      'update public.part_item_notes set body = ''x'' where id = %L', v_note), false),
    'deleteProjectRpc', pg_temp.as_user(v_adv_read, format(
      'select public.delete_part_project(%L::uuid)', v_p_empty), false));

  v_rw := jsonb_build_object(
    'insertProject', pg_temp.as_user(v_adv_rw,
      'insert into public.part_projects (vehicle_label, client_name) values (''x'', ''y'')', false),
    'updateProject', pg_temp.as_user(v_adv_rw, format(
      'update public.part_projects set notes = ''x'' where id = %L', v_p_ext), false),
    'insertItem', pg_temp.as_user(v_adv_rw, format(
      'insert into public.part_items (project_id, description, current_state_id) values (%L, ''x'', %L)', v_p_ext, v_s_init), false),
    'updateItemPrice', pg_temp.as_user(v_adv_rw, format(
      'update public.part_items set price = 1 where id = %L', v_item), false),
    'insertNote', pg_temp.as_user(v_adv_rw, format(
      'insert into public.part_item_notes (item_id, body) values (%L, ''x'')', v_item), false),
    'softDeleteNote', pg_temp.as_user(v_adv_rw, format(
      'update public.part_item_notes set deleted_at = now() where id = %L', v_note), false));

  v_dd := jsonb_build_object(
    'project', pg_temp.as_user(v_owner, format('delete from public.part_projects where id = %L', v_p_empty), false),
    'item',    pg_temp.as_user(v_owner, format('delete from public.part_items where id = %L', v_item), false),
    'note',    pg_temp.as_user(v_owner, format('delete from public.part_item_notes where id = %L', v_note), false),
    'history', pg_temp.as_user(v_owner, format('delete from public.part_item_state_history where item_id = %L', v_item), false));

  v_out := v_out || jsonb_build_object('writes', jsonb_build_object(
    'readOnly', v_ro, 'withWrite', v_rw, 'directDelete', v_dd));

  -- =====================================================================
  -- STATE GUARDS: parts.item.advance no es decorativa
  -- =====================================================================
  v_sg_w := jsonb_build_object(
    'updateCurrentState', pg_temp.as_user(v_adv_rw, format(
      'update public.part_items set current_state_id = %L where id = %L', v_s_mid, v_item), false),
    'updateProjectId', pg_temp.as_user(v_adv_rw, format(
      'update public.part_items set project_id = %L where id = %L', v_p_ext, v_item), false),
    'updateCreatedBy', pg_temp.as_user(v_adv_rw, format(
      'update public.part_items set created_by = %L where id = %L', v_adv_rw, v_item), false),
    'insertInInitial', pg_temp.as_user(v_adv_rw, format(
      'insert into public.part_items (project_id, description, current_state_id) values (%L, ''x'', %L)', v_p_ext, v_s_init), false),
    'insertInIntermediate', pg_temp.as_user(v_adv_rw, format(
      'insert into public.part_items (project_id, description, current_state_id) values (%L, ''x'', %L)', v_p_ext, v_s_mid), false),
    'insertInRetiredInitial', pg_temp.as_user(v_adv_rw, format(
      'insert into public.part_items (project_id, description, current_state_id) values (%L, ''x'', %L)', v_p_ext, v_s_off), false),
    'insertHistory', pg_temp.as_user(v_adv_rw, format(
      'insert into public.part_item_state_history (item_id, to_state_id) values (%L, %L)', v_item, v_s_mid), false));
  v_sg_o := jsonb_build_object(
    'updateCurrentState', pg_temp.as_user(v_owner, format(
      'update public.part_items set current_state_id = %L where id = %L', v_s_mid, v_item), false),
    'insertHistory', pg_temp.as_user(v_owner, format(
      'insert into public.part_item_state_history (item_id, to_state_id) values (%L, %L)', v_item, v_s_mid), false),
    'updateHistory', pg_temp.as_user(v_owner, format(
      'update public.part_item_state_history set note = ''x'' where item_id = %L', v_item), false));
  v_out := v_out || jsonb_build_object('stateGuards', jsonb_build_object('withWrite', v_sg_w, 'owner', v_sg_o));

  -- =====================================================================
  -- UN PROYECTO POR VEHÍCULO, con mensaje legible
  -- =====================================================================
  v_vu := jsonb_build_object(
    'insertDuplicate', pg_temp.as_user(v_owner, format(
      'insert into public.part_projects (vehicle_id, vehicle_label, client_name) values (%L, ''dup'', ''dup'')', v_vehicle), false),
    'updateToDuplicate', pg_temp.as_user(v_owner, format(
      'update public.part_projects set vehicle_id = %L where id = %L', v_vehicle, v_p_ext), false),
    'writeOnlyInsertDuplicate', pg_temp.as_user(v_adv_wo, format(
      'insert into public.part_projects (vehicle_id, vehicle_label, client_name) values (%L, ''dup'', ''dup'')', v_vehicle), false),
    'twoExternals', pg_temp.as_user(v_owner,
      'insert into public.part_projects (vehicle_label, client_name) values (''ext 1'', ''c''), (''ext 2'', ''c'')', false));
  -- El respaldo: con el trigger apagado, el que habla es el índice único.
  begin
    execute 'alter table public.part_projects disable trigger trg_part_projects_vehicle_unique';
    begin
      insert into public.part_projects (vehicle_id, vehicle_label, client_name)
      values (v_vehicle, 'dup', 'dup');
      v_res := jsonb_build_object('sqlstate', null, 'message', null, 'rows', 1);
    exception when others then
      v_res := jsonb_build_object('sqlstate', sqlstate, 'message', sqlerrm, 'rows', null);
    end;
    execute 'alter table public.part_projects enable trigger trg_part_projects_vehicle_unique';
  end;
  v_vu := v_vu || jsonb_build_object('indexBackstop', v_res);
  v_out := v_out || jsonb_build_object('vehicleUnique', v_vu);

  -- =====================================================================
  -- BORRAR UN PROYECTO
  -- =====================================================================
  v_del := jsonb_build_object(
    'withItems', pg_temp.as_user(v_owner, format(
      'select public.delete_part_project(%L::uuid)', v_p_items), false),
    'rawForeignKey', pg_temp.as_postgres(format(
      'delete from public.part_projects where id = %L', v_p_items)),
    'missing', pg_temp.as_user(v_owner, format(
      'select public.delete_part_project(%L::uuid)', v_nil), false));
  select coalesce(max(id), 0) into v_mark from public.audit_logs;
  v_del := v_del || jsonb_build_object('empty', pg_temp.as_user(v_owner, format(
      'select public.delete_part_project(%L::uuid)', v_p_empty), true));
  v_del := v_del || jsonb_build_object(
    'emptyGone', not exists (select 1 from public.part_projects where id = v_p_empty),
    'audit', (select coalesce(jsonb_agg(jsonb_build_array(a.action::text, a.target_table,
                                                          a.old_data ->> 'vehicle_label', a.old_data ->> 'client_name') order by a.id), '[]'::jsonb)
                from public.audit_logs a
               where a.id > v_mark and a.target_table = 'part_projects'));
  v_out := v_out || jsonb_build_object('delete', v_del);

  -- =====================================================================
  -- PAPELERA: el vehículo se va, el proyecto se queda; al purgar, vehicle_id NULL
  -- =====================================================================
  v_tr := jsonb_build_object('beforeTrash', jsonb_build_object(
    'vehicleVisible', pg_temp.n_as(v_adv_read, format('select count(*) from public.vehicles where id = %L', v_vehicle)) = 1,
    'projectVisible', pg_temp.n_as(v_adv_read, format('select count(*) from public.part_projects where id = %L', v_p_veh)) = 1));

  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.trash_vehicles(
    jsonb_build_array(jsonb_build_object('origin', 'usa', 'id', v_vehicle)),
    'single', 'sonda de test/sql-parity/part-projects-probe.ts', true, null);
  reset role;
  perform set_config('request.jwt.claims', '', true);
  v_batch := (v_res->>'batch_id')::uuid;

  v_tr := v_tr || jsonb_build_object('inTrash', jsonb_build_object(
    'vehicleVisible', pg_temp.n_as(v_adv_read, format('select count(*) from public.vehicles where id = %L', v_vehicle)) = 1,
    'projectVisible', pg_temp.n_as(v_adv_read, format('select count(*) from public.part_projects where id = %L', v_p_veh)) = 1,
    'projectKeepsPhoto', pg_temp.n_as(v_adv_read, format(
      'select count(*) from public.part_projects where id = %L and vehicle_label = %L and vin = %L',
      v_p_veh, 'Sonda B3a vehículo vinculado', 'SONDAB3AVIN000001')) = 1,
    'linkKept', exists (select 1 from public.part_projects where id = v_p_veh and vehicle_id = v_vehicle)));

  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.trash_restore(v_batch);
  reset role;
  perform set_config('request.jwt.claims', '', true);
  v_tr := v_tr || jsonb_build_object('afterRestore', jsonb_build_object(
    'vehicleVisible', pg_temp.n_as(v_adv_read, format('select count(*) from public.vehicles where id = %L', v_vehicle)) = 1,
    'linkKept', exists (select 1 from public.part_projects where id = v_p_veh and vehicle_id = v_vehicle)));

  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.trash_vehicles(
    jsonb_build_array(jsonb_build_object('origin', 'usa', 'id', v_vehicle)),
    'single', 'sonda de test/sql-parity/part-projects-probe.ts', true, null);
  reset role;
  perform set_config('request.jwt.claims', '', true);
  v_batch2 := (v_res->>'batch_id')::uuid;
  v_tr := v_tr || jsonb_build_object('purge', pg_temp.as_user(v_owner, format(
    'select public.trash_purge_batch(%L::uuid)', v_batch2), true));
  v_tr := v_tr || jsonb_build_object('afterPurge', jsonb_build_object(
    'vehicleGone', not exists (select 1 from public.vehicles where id = v_vehicle),
    'projectExists', exists (select 1 from public.part_projects where id = v_p_veh),
    'vehicleIdNull', exists (select 1 from public.part_projects where id = v_p_veh and vehicle_id is null),
    'photoKept', exists (select 1 from public.part_projects
                          where id = v_p_veh and vehicle_label = 'Sonda B3a vehículo vinculado' and vin = 'SONDAB3AVIN000001')));
  v_out := v_out || jsonb_build_object('trash', v_tr);

  -- =====================================================================
  -- CONTACTOS: sólo id y nombre, y sólo con parts.project.read
  -- =====================================================================
  v_json := pg_temp.json_as(v_adv_read, 'select public.parts_contact_options(''courier'')');
  v_names := pg_temp.json_as(v_adv_read, format(
    'select coalesce(jsonb_agg(to_jsonb(n) order by n.name), ''[]''::jsonb) from public.parts_contact_names(array[%L::uuid, %L::uuid, %L::uuid]) n',
    v_co_a, v_co_b, v_co_priv));
  v_ct := jsonb_build_object('marked', jsonb_build_object(
    'optionsKeys', (select coalesce(jsonb_agg(k order by k), '[]'::jsonb) from jsonb_object_keys(v_json) k),
    'optionElementKeys', (select coalesce(jsonb_agg(distinct k order by k), '[]'::jsonb)
                            from jsonb_array_elements(v_json -> 'options') e, jsonb_object_keys(e) k),
    'hasMarkedCategory', v_json -> 'hasMarkedCategory',
    'optionNames', (select coalesce(jsonb_agg(e ->> 'name' order by e ->> 'name'), '[]'::jsonb)
                      from jsonb_array_elements(v_json -> 'options') e),
    'namesKeys', (select coalesce(jsonb_agg(distinct k order by k), '[]'::jsonb)
                    from jsonb_array_elements(v_names) e, jsonb_object_keys(e) k),
    'nameRows', (select coalesce(jsonb_agg(e ->> 'name' order by e ->> 'name'), '[]'::jsonb)
                   from jsonb_array_elements(v_names) e),
    'leaksSensitive', exists (select 1 from unnest(v_sens) s
                               where position(s in v_json::text) > 0 or position(s in v_names::text) > 0)));

  -- Sin categoría marcada para ese propósito: todas las compartidas, con el aviso.
  v_json := pg_temp.json_as(v_adv_read, 'select public.parts_contact_options(''bodega_eeuu'')');
  v_ct := v_ct || jsonb_build_object('noMarkedCategory', jsonb_build_object(
    'hasMarkedCategory', v_json -> 'hasMarkedCategory',
    'includesShared', (select count(*) = 2 from jsonb_array_elements(v_json -> 'options') e
                        where e ->> 'name' in ('Sonda B3a Courier A', 'Sonda B3a Courier B')),
    'excludesPrivate', not exists (select 1 from jsonb_array_elements(v_json -> 'options') e
                                    where e ->> 'name' = 'Sonda B3a Courier privada')));

  v_ct := v_ct || jsonb_build_object(
    'advisorNoKey', jsonb_build_object(
      'options', pg_temp.as_user(v_adv_none, 'select public.parts_contact_options(''courier'')', false),
      'names', pg_temp.as_user(v_adv_none, format(
        'select * from public.parts_contact_names(array[%L::uuid])', v_co_a), false)),
    'namesBounded', jsonb_build_object(
      'emptyArray', jsonb_array_length(pg_temp.json_as(v_adv_read,
        'select coalesce(jsonb_agg(to_jsonb(n)), ''[]''::jsonb) from public.parts_contact_names(''{}''::uuid[]) n')),
      'unreferenced', jsonb_array_length(pg_temp.json_as(v_adv_read, format(
        'select coalesce(jsonb_agg(to_jsonb(n)), ''[]''::jsonb) from public.parts_contact_names(array[%L::uuid]) n', v_co_b)))),
    'directTableRead', pg_temp.n_as(v_adv_read, format(
      'select count(*) from public.contact_companies where id = %L', v_co_a)));
  v_out := v_out || jsonb_build_object('contacts', v_ct);

  -- =====================================================================
  -- LEAD: el vinculado se muestra por la RLS de leads
  -- =====================================================================
  v_out := v_out || jsonb_build_object('lead', jsonb_build_object(
    'readerSeesOwnData', pg_temp.n_as(v_adv_read, format(
      'select count(*) from public.part_projects where id = %L and client_name = %L and client_phone = %L and lead_id = %L',
      v_p_ext, 'Cliente B3a', '+591 700 00000', v_lead)) = 1,
    'readerSeesLead', pg_temp.n_as(v_adv_read, format('select count(*) from public.leads where id = %L', v_lead)) > 0,
    'ownerSeesLead', pg_temp.n_as(v_owner, format('select count(*) from public.leads where id = %L', v_lead)) > 0,
    'definersReadingPartsAndLeads', (
      select coalesce(jsonb_agg(p.proname order by p.proname), '[]'::jsonb)
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.prosecdef
         and p.prosrc ~ '\\m(part_projects|part_items|part_item_notes|part_item_state_history)\\M'
         and p.prosrc ~ '\\m(leads|lead_phones|lead_advisors|lead_shares)\\M')));

  -- =====================================================================
  -- delete_part_state: una fase con repuestos o con historial no se borra
  -- =====================================================================
  v_out := v_out || jsonb_build_object('deleteState', jsonb_build_object(
    'withItems', pg_temp.as_user(v_owner, format(
      'select public.delete_part_state(%L::uuid)', v_s_init), false),
    'historyOnly', pg_temp.as_user(v_owner, format(
      'select public.delete_part_state(%L::uuid)', v_s_hist), false)));

  -- =====================================================================
  -- El catálogo: acciones de borrado de cada FK y columnas de part_items
  -- =====================================================================
  v_out := v_out || jsonb_build_object(
    'foreignKeys', (
      select coalesce(jsonb_object_agg(c.conname, case c.confdeltype
                                          when 'a' then 'NO ACTION' when 'r' then 'RESTRICT'
                                          when 'c' then 'CASCADE'   when 'n' then 'SET NULL'
                                          when 'd' then 'SET DEFAULT' end), '{}'::jsonb)
        from pg_constraint c
       where c.contype = 'f' and c.conrelid in (
         'public.part_projects'::regclass, 'public.part_items'::regclass,
         'public.part_item_state_history'::regclass, 'public.part_item_notes'::regclass)
         and c.conname !~ '_(created|updated|deleted|changed)_by_fkey$'),
    'itemColumns', (
      select coalesce(jsonb_agg(column_name::text order by column_name), '[]'::jsonb)
        from information_schema.columns
       where table_schema = 'public' and table_name = 'part_items'));

  insert into _sonda_b3a (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_b3a;

rollback;
`
}

export function parsePartProjectsProbe(raw: string): PartProjectsProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de proyectos e ítems de repuestos (B3a) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as PartProjectsProbeSnapshot
}
