/**
 * Sonda de COMPORTAMIENTO de los costos de repuestos (B7 de
 * docs/repuestos-y-flujos.md §2.3, §5.1, §6.5, §6.7, §12, §14 #2 y #9). Hermana de
 * `part-item-documents-probe.ts` (B6): corre dentro de un `BEGIN … ROLLBACK` desde
 * `pnpm gen:sql-snapshot`, y al snapshot llegan SQLSTATE, mensajes, nombres y
 * cuentas (fixtures de nombre fijo, nunca uuids ni `now()`), así que
 * `snapshot-freshness` la puede regenerar y comparar byte a byte.
 *
 * LA REGLA QUE ESTA SONDA FIJA: **sin `parts.cost.read` ninguna llamada a la API
 * devuelve un costo**, ni por tablas, ni por vistas, ni por la RPC del margen, ni
 * por `part_projects_vehicle_status`, ni por ninguna lectura existente de
 * repuestos. «Cada punto de lectura» se recorre de tres maneras:
 *
 *   sweep       BARRIDO DEL CATÁLOGO. Para cada tabla, vista y vista
 *               materializada de `public` y `web` (todas, no sólo `part_*`), y con
 *               las columnas que ese actor puede leer, se cuentan las filas cuyo
 *               JSON contiene un valor CENTINELA (los montos y la descripción de
 *               compras y pagos sembrados). Sin la clave el barrido no encuentra
 *               nada; con ella (dueño y un lector aditivo) encuentra exactamente
 *               las dos tablas de costos — el control positivo que dice que el
 *               barrido ve.
 *   functions   LAS FUNCIONES, una por una: el margen (42501 sin las dos claves y
 *               filas con ellas), `part_projects_vehicle_status` (ninguna columna
 *               ni valor de costo), `parts_contact_names` (el proveedor de una
 *               compra no se nombra sin la clave) y el evaluador de
 *               `project.client_paid`. El test de TS recorre además, sobre el
 *               catálogo, TODA función que nombre las tablas de costos y exige que
 *               esté clasificada.
 *   embed       lo que haría un `select=*,part_purchases(*)` de PostgREST (un
 *               join por la RLS).
 *
 * Y lo demás de B7: la tabla (RLS, GRANT por columna, CHECK, triggers, quién
 * registró), el margen POR MONEDA contra compras y precios, el requisito
 * `project.client_paid` (bloquea hasta registrar un pago, y su mensaje no filtra
 * montos), las FK (SET NULL del ítem, RESTRICT del proyecto) y las claves
 * (SÓLO owner, el admin no recibe nada).
 *
 * ACTORES. El owner (todas las claves), el admin del seed (las claves de
 * repuestos menos las de costos) y cuatro asesores con un rol ADITIVO temporal:
 * `reader` (parts.project.read + parts.cost.read), `writer` (parts.project.read +
 * parts.cost.write: puede escribir y NO leer), `costonly` (sólo parts.cost.read: no
 * ve precios) y `none` (sin ninguna).
 */

export interface Outcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
}

export type CostActor =
  'owner' | 'reader' | 'costonly' | 'admin' | 'writer' | 'none'

/** Lo que el barrido encontró para un actor. */
export interface SweepResult {
  /** Relaciones de `public` y `web` que se pudieron recorrer. */
  checked: number
  /** Relaciones sin ninguna columna legible para el actor (no hay nada que mirar). */
  skipped: number
  /** Relaciones (`esquema.nombre`) cuyo contenido incluye un valor centinela. */
  hits: string[]
  /** Relaciones que fallaron al leerse, con su SQLSTATE: un hueco del barrido. */
  errors: string[]
}

export interface MarginCell {
  sales: number
  purchases: number
  payments: number
  margin: number
}

/** El resultado del margen para un actor: un error `{ error, message }` o las celdas `proyecto|moneda`. */
export type MarginResult =
  Record<string, MarginCell> | { error: string; message: string }

export interface PartCostProbeSnapshot {
  /** La expresión regular de los valores centinela (para que el test la muestre). */
  sentinel: string
  sweep: Record<'owner' | 'reader' | 'admin' | 'writer' | 'none', SweepResult>
  functions: {
    /** El margen de P1, P2 y P3 (P3 no tiene movimientos) por actor. */
    margin: Record<CostActor, MarginResult>
    vehicleStatus: {
      rows: number
      columns: string[]
      leaksSentinel: boolean
    }
    /** Nombres de empresa que `parts_contact_names` devuelve, por actor. */
    contactNames: Record<
      'owner' | 'reader' | 'admin' | 'writer' | 'costonly',
      string[] | { error: string }
    >
    /** Las funciones que nombran `part_purchases` o `part_project_payments`: sus firmas OUT. */
    marginColumns: string[]
  }
  embed: Record<'owner' | 'reader' | 'admin' | 'writer' | 'none', number>
  reads: Record<
    CostActor,
    { purchases: number; payments: number; purchaseById: number }
  >
  evaluator: {
    /** El ítem de un proyecto SIN pagos. */
    blockedNoPayment: Outcome
    /** El ítem de un proyecto CON pagos, movido por el admin (que no lee costos). */
    paidMoveAsAdmin: Outcome
    /** ¿El mensaje de rechazo contiene algún monto o centinela? */
    messageLeaksAmount: boolean
    batch: { ok: boolean; code: string | null; reason: string | null }[]
    /** Tras registrar un pago (como `writer`), el mismo ítem pasa. */
    blockedThenWriterPays: { before: Outcome; payment: Outcome; after: Outcome }
    /** Un pago de OTRO proyecto no cumple el requisito de éste. */
    otherProjectPayment: Outcome
  }
  table: {
    structure: Record<
      'part_purchases' | 'part_project_payments',
      {
        rls: boolean
        foreignKeys: Record<string, string>
        anon: {
          select: boolean
          insert: boolean
          update: boolean
          delete: boolean
        }
        authenticatedTable: {
          select: boolean
          insert: boolean
          update: boolean
          delete: boolean
        }
        columnInsert: string[]
        columnUpdate: string[]
        triggers: string[]
        indexes: string[]
      }
    >
    priceCurrency: {
      defaultValue: string | null
      insertedDefault: string
      invalid: Outcome
      columnUpdate: boolean
    }
    writes: {
      insert: Record<'writer' | 'owner' | 'reader' | 'admin' | 'none', Outcome>
      stamped: { createdByIsActor: boolean; updatedByIsActor: boolean }
      spoofCreatedBy: Outcome
      moveToOtherProject: Outcome
      update: Record<'writer' | 'reader' | 'admin' | 'owner', number>
      delete: Record<'writer' | 'reader' | 'admin' | 'owner', number>
      /** `writer` escribe pero no lee: ni siquiera lo que escribió. */
      writerReadsBack: number
    }
    checks: {
      badCurrency: Outcome
      negativeTotal: Outcome
      negativeUnitCost: Outcome
      blankDescription: Outcome
      zeroQuantity: Outcome
      itemOfAnotherProject: Outcome
      itemOfSameProject: Outcome
      paymentZero: Outcome
      paymentNegative: Outcome
      paymentBadCurrency: Outcome
      paymentOk: Outcome
    }
  }
  references: {
    /** Borrar el repuesto al que una compra está ligada: la compra queda con item_id NULL. */
    itemDeletedPurchaseKept: {
      deleteItem: Outcome
      purchaseItemIsNull: boolean
    }
    /** Un proyecto con compras no se borra, y el mensaje no trae cifras. */
    deleteProjectWithPurchase: Outcome
    directDeleteProject: Outcome
    purchaseSurvivedDelete: boolean
    /** B8: borrar el proveedor de una compra se frena (la FK es RESTRICT); la compra conserva su proveedor. */
    supplierDeletedKept: { delete: Outcome; supplierIsNull: boolean }
  }
  key: Record<
    'parts.cost.read' | 'parts.cost.write',
    {
      row: { module: string; resource: string; action: string } | null
      enforcedAt: string | null
      /** Los roles DE SISTEMA que la tienen. */
      holders: string[]
    }
  >
}

export function partCostProbeSql(): string {
  return `
begin;

create temp table _sonda_b7 (payload jsonb) on commit drop;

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
      v_msg   := regexp_replace(sqlerrm, '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', '<uuid>', 'g');
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return jsonb_build_object('sqlstate', v_state, 'message', v_msg);
end
$f$;

-- Un número como p_uid (authenticated), conservando los efectos.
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

-- Un jsonb como p_uid (authenticated); un error vuelve como {error, message}.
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
    v_json := jsonb_build_object('error', sqlstate,
      'message', regexp_replace(sqlerrm, '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', '<uuid>', 'g'));
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return v_json;
end
$f$;

-- Un resultado como postgres, atrapando el error.
create function pg_temp.outcome_of(p_sql text) returns jsonb
language plpgsql as $f$
begin
  execute p_sql;
  return jsonb_build_object('sqlstate', null, 'message', null);
exception when others then
  return jsonb_build_object('sqlstate', sqlstate,
    'message', regexp_replace(sqlerrm, '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', '<uuid>', 'g'));
end
$f$;

-- EL BARRIDO. Recorre TODA tabla, vista y vista materializada de public y web como
-- p_uid, con las columnas que ese actor puede leer (privilegio de columna o de
-- tabla), y cuenta las filas cuyo JSON coincide con el patrón de los valores
-- centinela. Una relación que falla al leerse queda en 'errors': un hueco.
create function pg_temp.sweep_as(p_uid uuid, p_pattern text) returns jsonb
language plpgsql as $f$
declare
  r         record;
  v_cols    text;
  v_n       bigint;
  v_hits    text[] := '{}';
  v_errors  text[] := '{}';
  v_checked integer := 0;
  v_skipped integer := 0;
begin
  for r in
    select n.nspname as sch, c.relname as rel, c.oid as oid
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'web') and c.relkind in ('r', 'v', 'm', 'p')
     order by n.nspname, c.relname
  loop
    begin
      perform set_config('request.jwt.claims',
        jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
      execute 'set local role authenticated';
      select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into v_cols
        from pg_attribute a
       where a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped
         and has_column_privilege(r.oid, a.attnum, 'SELECT');
      if v_cols is null then
        v_skipped := v_skipped + 1;
      else
        execute format('select count(*) from (select %s from %I.%I) t where to_jsonb(t)::text ~ %L',
                       v_cols, r.sch, r.rel, p_pattern) into v_n;
        v_checked := v_checked + 1;
        if v_n > 0 then
          v_hits := v_hits || (r.sch || '.' || r.rel);
        end if;
      end if;
    exception when others then
      v_errors := v_errors || (r.sch || '.' || r.rel || ':' || sqlstate);
    end;
    execute 'reset role';
  end loop;
  perform set_config('request.jwt.claims', '', true);
  return jsonb_build_object('checked', v_checked, 'skipped', v_skipped,
    'hits', to_jsonb(v_hits), 'errors', to_jsonb(v_errors));
end
$f$;

do $sonda$
declare
  v_tag      constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 10);
  -- Los valores centinela: nada de lo que el sistema muestra los contiene.
  v_pattern  constant text := '(91234\\.56|45617\\.28|83456\\.78|SENTINELA)';
  v_owner    uuid;
  v_admin    uuid;
  v_advisors uuid[];
  v_reader   uuid;
  v_writer   uuid;
  v_costonly uuid;
  v_none     uuid;
  v_r_reader uuid;
  v_r_writer uuid;
  v_r_cost   uuid;
  v_ps_init  uuid;
  v_ps_dest  uuid;
  v_p1 uuid; v_p2 uuid; v_p3 uuid; v_p4 uuid; v_p5 uuid;
  v_i1 uuid; v_i2 uuid; v_i3 uuid; v_i4 uuid; v_i5 uuid; v_i6 uuid; v_i7 uuid;
  v_c1 uuid; v_c2 uuid;
  v_pu1 uuid; v_pu2 uuid; v_pu3 uuid; v_pu4 uuid; v_pu5 uuid;
  v_pp1 uuid; v_pp2 uuid;
  v_out      jsonb := '{}'::jsonb;
  v_sweep    jsonb;
  v_fn       jsonb;
  v_margin   jsonb;
  v_cn       jsonb;
  v_vs       jsonb;
  v_embed    jsonb;
  v_reads    jsonb;
  v_ev       jsonb;
  v_tbl      jsonb;
  v_structure jsonb;
  v_wr       jsonb;
  v_ck       jsonb;
  v_refs     jsonb;
  v_key      jsonb;
  v_pc       jsonb;
  v_batch    jsonb;
  v_before   jsonb;
  v_pay      jsonb;
  v_after    jsonb;
  v_del      jsonb;
  v_row      record;
  v_actor    text;
  v_uid      uuid;
  v_ids      text;
  v_margin_sql text;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by email limit 1;
  select id into v_admin from public.profiles
   where role = 'admin' and is_active and not is_blocked order by email limit 1;
  select array_agg(id order by email) into v_advisors from (
    select id, email from public.profiles
     where role = 'advisor' and is_active and not is_blocked order by email limit 4) a;
  if v_owner is null or v_admin is null or coalesce(cardinality(v_advisors), 0) < 4 then
    raise exception 'La sonda B7 necesita un owner, un admin y cuatro asesores activos en el seed.';
  end if;
  v_reader := v_advisors[1]; v_writer := v_advisors[2]; v_costonly := v_advisors[3]; v_none := v_advisors[4];

  -- Tres roles aditivos temporales.
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_b7_reader_' || v_tag, 'Sonda B7 lector', false, 900) returning id into v_r_reader;
  insert into public.role_permissions (role_id, permission_key) values
    (v_r_reader, 'parts.project.read'), (v_r_reader, 'parts.cost.read');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_reader, v_r_reader, false);

  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_b7_writer_' || v_tag, 'Sonda B7 escritor', false, 901) returning id into v_r_writer;
  insert into public.role_permissions (role_id, permission_key) values
    (v_r_writer, 'parts.project.read'), (v_r_writer, 'parts.cost.write');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_writer, v_r_writer, false);

  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_b7_costonly_' || v_tag, 'Sonda B7 sólo costos', false, 902) returning id into v_r_cost;
  insert into public.role_permissions (role_id, permission_key) values (v_r_cost, 'parts.cost.read');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_costonly, v_r_cost, false);

  -- ═══════════════════════════════════════════════════════════════════
  -- FIXTURES (como postgres). P1: precios USD 100 y BOB 700, compras USD 60 y
  -- BOB 300, un pago USD 50. P2: SÓLO centinelas (una compra USD 91234,56 con
  -- costo unitario 45617,28 y un pago BOB 83456,78). P3: un repuesto y NINGÚN pago.
  -- P4: una compra chica y ningún repuesto (para el borrado). P5: lo de las FK.
  -- ═══════════════════════════════════════════════════════════════════
  insert into public.part_states (name, created_by, sort_order, is_initial)
  values ('Sonda B7 inicial', v_owner, 9910, true) returning id into v_ps_init;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda B7 pide pago', v_owner, 9911) returning id into v_ps_dest;
  insert into public.part_state_transitions (from_state_id, to_state_id, created_by)
  values (v_ps_init, v_ps_dest, v_owner);
  insert into public.part_state_requirements (state_id, kind, field_key, is_blocking, created_by)
  values (v_ps_dest, 'field', 'project.client_paid', true, v_owner);

  insert into public.contact_companies (name, visibility, owner_id)
  values ('Sonda B7 proveedor de compra', 'shared', v_owner) returning id into v_c1;
  insert into public.contact_companies (name, visibility, owner_id)
  values ('Sonda B7 proveedor de repuesto', 'shared', v_owner) returning id into v_c2;

  insert into public.part_projects (vehicle_label, client_name, created_by) values ('Sonda B7 P1', 'Cliente B7', v_owner) returning id into v_p1;
  insert into public.part_projects (vehicle_label, client_name, created_by) values ('Sonda B7 P2', 'Cliente B7', v_owner) returning id into v_p2;
  insert into public.part_projects (vehicle_label, client_name, created_by) values ('Sonda B7 P3', 'Cliente B7', v_owner) returning id into v_p3;
  insert into public.part_projects (vehicle_label, client_name, created_by) values ('Sonda B7 P4', 'Cliente B7', v_owner) returning id into v_p4;
  insert into public.part_projects (vehicle_label, client_name, created_by) values ('Sonda B7 P5', 'Cliente B7', v_owner) returning id into v_p5;

  insert into public.part_items (project_id, description, current_state_id, price, price_currency, supplier_company_id, created_by)
  values (v_p1, 'Sonda B7 i1', v_ps_init, 100.00, 'USD', v_c2, v_owner) returning id into v_i1;
  insert into public.part_items (project_id, description, current_state_id, price, price_currency, created_by)
  values (v_p1, 'Sonda B7 i2', v_ps_init, 700.00, 'BOB', v_owner) returning id into v_i2;
  insert into public.part_items (project_id, description, current_state_id, created_by) values (v_p2, 'Sonda B7 i3', v_ps_init, v_owner) returning id into v_i3;
  insert into public.part_items (project_id, description, current_state_id, created_by) values (v_p3, 'Sonda B7 i4', v_ps_init, v_owner) returning id into v_i4;
  insert into public.part_items (project_id, description, current_state_id, created_by) values (v_p2, 'Sonda B7 i5', v_ps_init, v_owner) returning id into v_i5;
  insert into public.part_items (project_id, description, current_state_id, created_by) values (v_p3, 'Sonda B7 i6', v_ps_init, v_owner) returning id into v_i6;
  insert into public.part_items (project_id, description, current_state_id, created_by) values (v_p5, 'Sonda B7 i7', v_ps_init, v_owner) returning id into v_i7;

  insert into public.part_purchases (project_id, item_id, supplier_company_id, description, quantity, unit_cost, total, currency, created_by)
  values (v_p1, v_i1, v_c1, 'Sonda B7 compra USD', 2, 30.00, 60.00, 'USD', v_owner) returning id into v_pu1;
  insert into public.part_purchases (project_id, description, quantity, total, currency, created_by)
  values (v_p1, 'Sonda B7 compra BOB', 1, 300.00, 'BOB', v_owner) returning id into v_pu2;
  insert into public.part_purchases (project_id, description, quantity, unit_cost, total, currency, created_by)
  values (v_p2, 'Sonda B7 SENTINELA', 2, 45617.28, 91234.56, 'USD', v_owner) returning id into v_pu3;
  insert into public.part_purchases (project_id, description, quantity, total, currency, created_by)
  values (v_p4, 'Sonda B7 chica', 1, 12.34, 'USD', v_owner) returning id into v_pu4;
  insert into public.part_purchases (project_id, item_id, description, quantity, total, currency, created_by)
  values (v_p5, v_i7, 'Sonda B7 ligada', 1, 10.00, 'USD', v_owner) returning id into v_pu5;

  insert into public.part_project_payments (project_id, amount, currency, created_by) values (v_p1, 50.00, 'USD', v_owner) returning id into v_pp1;
  insert into public.part_project_payments (project_id, amount, currency, created_by) values (v_p2, 83456.78, 'BOB', v_owner) returning id into v_pp2;

  -- ═══════════════════════════════════════════════════════════════════
  -- EL BARRIDO DEL CATÁLOGO
  -- ═══════════════════════════════════════════════════════════════════
  v_sweep := jsonb_build_object(
    'owner',  pg_temp.sweep_as(v_owner,  v_pattern),
    'reader', pg_temp.sweep_as(v_reader, v_pattern),
    'admin',  pg_temp.sweep_as(v_admin,  v_pattern),
    'writer', pg_temp.sweep_as(v_writer, v_pattern),
    'none',   pg_temp.sweep_as(v_none,   v_pattern));
  v_out := v_out || jsonb_build_object('sentinel', v_pattern, 'sweep', v_sweep);

  -- ═══════════════════════════════════════════════════════════════════
  -- LECTURAS DIRECTAS Y EMBEBIDAS, por actor
  -- ═══════════════════════════════════════════════════════════════════
  v_reads := '{}'::jsonb;
  for v_actor, v_uid in
    select * from (values ('owner', v_owner), ('reader', v_reader), ('costonly', v_costonly),
                          ('admin', v_admin), ('writer', v_writer), ('none', v_none)) t(a, u)
  loop
    v_reads := v_reads || jsonb_build_object(v_actor, jsonb_build_object(
      'purchases', pg_temp.n_as(v_uid, 'select count(*) from public.part_purchases'),
      'payments', pg_temp.n_as(v_uid, 'select count(*) from public.part_project_payments'),
      'purchaseById', pg_temp.n_as(v_uid, format('select count(*) from public.part_purchases where id = %L', v_pu1))));
  end loop;

  -- Lo que haría un select=*,part_purchases(*) de PostgREST: un join por la RLS.
  v_embed := '{}'::jsonb;
  for v_actor, v_uid in
    select * from (values ('owner', v_owner), ('reader', v_reader), ('admin', v_admin),
                          ('writer', v_writer), ('none', v_none)) t(a, u)
  loop
    v_embed := v_embed || jsonb_build_object(v_actor, pg_temp.n_as(v_uid,
      'select count(*) from public.part_projects p join public.part_purchases pu on pu.project_id = p.id'));
  end loop;

  -- ═══════════════════════════════════════════════════════════════════
  -- LAS FUNCIONES
  -- ═══════════════════════════════════════════════════════════════════
  v_ids := format('array[%L, %L, %L]::uuid[]', v_p1, v_p2, v_p3);
  v_margin_sql := format($q$
    select coalesce(jsonb_object_agg(p.vehicle_label || '|' || m.currency,
             jsonb_build_object('sales', m.sales, 'purchases', m.purchases,
                                'payments', m.payments, 'margin', m.margin)), '{}'::jsonb)
      from public.part_projects_margin(%s) m
      join public.part_projects p on p.id = m.project_id$q$, v_ids);
  v_margin := '{}'::jsonb;
  for v_actor, v_uid in
    select * from (values ('owner', v_owner), ('reader', v_reader), ('costonly', v_costonly),
                          ('admin', v_admin), ('writer', v_writer), ('none', v_none)) t(a, u)
  loop
    v_margin := v_margin || jsonb_build_object(v_actor, pg_temp.json_as(v_uid, v_margin_sql));
  end loop;

  -- part_projects_vehicle_status, como el admin (que no lee costos).
  v_vs := pg_temp.json_as(v_admin, format(
    'select coalesce(jsonb_agg(to_jsonb(s)), ''[]''::jsonb) from public.part_projects_vehicle_status(array[%L, %L, %L, %L]::uuid[]) s',
    v_p1, v_p2, v_p3, v_p4));
  v_vs := jsonb_build_object(
    'rows', jsonb_array_length(v_vs),
    'columns', coalesce((select jsonb_agg(k order by k) from jsonb_object_keys(v_vs -> 0) k), '[]'::jsonb),
    'leaksSentinel', v_vs::text ~ v_pattern);

  -- parts_contact_names: C1 sólo lo referencia una compra, C2 lo referencia un repuesto.
  v_cn := '{}'::jsonb;
  for v_actor, v_uid in
    select * from (values ('owner', v_owner), ('reader', v_reader), ('admin', v_admin),
                          ('writer', v_writer), ('costonly', v_costonly)) t(a, u)
  loop
    v_cn := v_cn || jsonb_build_object(v_actor, pg_temp.json_as(v_uid, format(
      'select coalesce(jsonb_agg(name order by name), ''[]''::jsonb) from public.parts_contact_names(array[%L, %L]::uuid[])',
      v_c1, v_c2)));
  end loop;

  v_fn := jsonb_build_object(
    'margin', v_margin,
    'vehicleStatus', v_vs,
    'contactNames', v_cn,
    'marginColumns', (select coalesce(jsonb_agg(t.n order by t.n), '[]'::jsonb)
                        from pg_proc p,
                             lateral unnest(p.proargnames, p.proargmodes) as t(n, m)
                       where p.pronamespace = 'public'::regnamespace
                         and p.proname = 'part_projects_margin' and t.m = 't'));

  -- ═══════════════════════════════════════════════════════════════════
  -- EL REQUISITO project.client_paid
  -- ═══════════════════════════════════════════════════════════════════
  -- El lote como el admin: I5 (proyecto con un pago) pasa, I6 (proyecto sin pagos) no.
  v_batch := pg_temp.json_as(v_admin, format($q$
    select coalesce(jsonb_agg(jsonb_build_object('ok', b.ok, 'code', b.error_code, 'reason', b.reason)
                              order by b.ok desc, b.reason), '[]'::jsonb)
      from public.change_part_items_state(array[%L, %L]::uuid[], %L::uuid) b$q$,
    v_i5, v_i6, v_ps_dest));
  v_ev := jsonb_build_object(
    'blockedNoPayment', pg_temp.as_user(v_admin, format(
      'select public.change_part_item_state(%L::uuid, %L::uuid)', v_i4, v_ps_dest), false),
    'paidMoveAsAdmin', pg_temp.as_user(v_admin, format(
      'select public.change_part_item_state(%L::uuid, %L::uuid)', v_i1, v_ps_dest), false),
    'otherProjectPayment', pg_temp.as_user(v_admin, format(
      'select public.change_part_item_state(%L::uuid, %L::uuid)', v_i6, v_ps_dest), false),
    'batch', v_batch);
  v_ev := v_ev || jsonb_build_object('messageLeaksAmount',
    (v_ev -> 'blockedNoPayment' ->> 'message') ~ '(\\d+[.,]\\d{2})|SENTINELA'
    or (v_ev -> 'otherProjectPayment' ->> 'message') ~ '(\\d+[.,]\\d{2})|SENTINELA');

  v_before := pg_temp.as_user(v_admin, format(
    'select public.change_part_item_state(%L::uuid, %L::uuid)', v_i4, v_ps_dest), false);
  v_pay := pg_temp.as_user(v_writer, format(
    'insert into public.part_project_payments (project_id, amount, currency) values (%L, 5, ''USD'')', v_p3), true);
  v_after := pg_temp.as_user(v_admin, format(
    'select public.change_part_item_state(%L::uuid, %L::uuid)', v_i4, v_ps_dest), false);
  v_ev := v_ev || jsonb_build_object('blockedThenWriterPays',
    jsonb_build_object('before', v_before, 'payment', v_pay, 'after', v_after));

  v_out := v_out || jsonb_build_object('functions', v_fn, 'embed', v_embed, 'reads', v_reads, 'evaluator', v_ev);

  -- ═══════════════════════════════════════════════════════════════════
  -- LAS TABLAS
  -- ═══════════════════════════════════════════════════════════════════
  v_structure := '{}'::jsonb;
  for v_actor in select unnest(array['part_purchases', 'part_project_payments'])
  loop
    v_structure := v_structure || jsonb_build_object(v_actor, jsonb_build_object(
      'rls', (select c.relrowsecurity from pg_class c where c.oid = ('public.' || v_actor)::regclass),
      'foreignKeys', (select coalesce(jsonb_object_agg(a.attname, k.confdeltype::text), '{}'::jsonb)
                        from pg_constraint k
                        join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
                       where k.conrelid = ('public.' || v_actor)::regclass and k.contype = 'f'),
      'anon', jsonb_build_object(
        'select', has_table_privilege('anon', 'public.' || v_actor, 'SELECT') or has_any_column_privilege('anon', 'public.' || v_actor, 'SELECT'),
        'insert', has_table_privilege('anon', 'public.' || v_actor, 'INSERT') or has_any_column_privilege('anon', 'public.' || v_actor, 'INSERT'),
        'update', has_table_privilege('anon', 'public.' || v_actor, 'UPDATE') or has_any_column_privilege('anon', 'public.' || v_actor, 'UPDATE'),
        'delete', has_table_privilege('anon', 'public.' || v_actor, 'DELETE')),
      'authenticatedTable', jsonb_build_object(
        'select', has_table_privilege('authenticated', 'public.' || v_actor, 'SELECT'),
        'insert', has_table_privilege('authenticated', 'public.' || v_actor, 'INSERT'),
        'update', has_table_privilege('authenticated', 'public.' || v_actor, 'UPDATE'),
        'delete', has_table_privilege('authenticated', 'public.' || v_actor, 'DELETE')),
      'columnInsert', (select coalesce(jsonb_agg(a.attname order by a.attname), '[]'::jsonb)
                         from pg_attribute a
                        where a.attrelid = ('public.' || v_actor)::regclass and a.attnum > 0 and not a.attisdropped
                          and has_column_privilege('authenticated', a.attrelid, a.attnum, 'INSERT')),
      'columnUpdate', (select coalesce(jsonb_agg(a.attname order by a.attname), '[]'::jsonb)
                         from pg_attribute a
                        where a.attrelid = ('public.' || v_actor)::regclass and a.attnum > 0 and not a.attisdropped
                          and has_column_privilege('authenticated', a.attrelid, a.attnum, 'UPDATE')),
      'triggers', (select coalesce(jsonb_agg(t.tgname order by t.tgname), '[]'::jsonb)
                     from pg_trigger t where t.tgrelid = ('public.' || v_actor)::regclass and not t.tgisinternal),
      'indexes', (select coalesce(jsonb_agg(i.indexname order by i.indexname), '[]'::jsonb)
                    from pg_indexes i where i.schemaname = 'public' and i.tablename = v_actor)));
  end loop;

  v_pc := jsonb_build_object(
    'defaultValue', (select pg_get_expr(d.adbin, d.adrelid)
                       from pg_attrdef d join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
                      where d.adrelid = 'public.part_items'::regclass and a.attname = 'price_currency'),
    'insertedDefault', (select price_currency from public.part_items where id = v_i4),
    'invalid', pg_temp.outcome_of(format(
      'update public.part_items set price_currency = ''EUR'' where id = %L', v_i4)),
    'columnUpdate', has_column_privilege('authenticated', 'public.part_items', 'price_currency', 'UPDATE'));

  v_wr := jsonb_build_object(
    'insert', jsonb_build_object(
      'writer', pg_temp.as_user(v_writer, format(
        'insert into public.part_purchases (project_id, description, total, currency) values (%L, ''Sonda B7 del escritor'', 20, ''USD'')', v_p4), true),
      'owner', pg_temp.as_user(v_owner, format(
        'insert into public.part_purchases (project_id, description, total, currency) values (%L, ''Sonda B7 del dueño'', 21, ''BOB'')', v_p4), true),
      'reader', pg_temp.as_user(v_reader, format(
        'insert into public.part_purchases (project_id, description, total) values (%L, ''Sonda B7 del lector'', 22)', v_p4), false),
      'admin', pg_temp.as_user(v_admin, format(
        'insert into public.part_purchases (project_id, description, total) values (%L, ''Sonda B7 del admin'', 23)', v_p4), false),
      'none', pg_temp.as_user(v_none, format(
        'insert into public.part_purchases (project_id, description, total) values (%L, ''Sonda B7 de nadie'', 24)', v_p4), false)));

  select created_by, updated_by into v_row from public.part_purchases where description = 'Sonda B7 del escritor';
  v_wr := v_wr || jsonb_build_object(
    'stamped', jsonb_build_object(
      'createdByIsActor', v_row.created_by = v_writer,
      'updatedByIsActor', v_row.updated_by = v_writer),
    'spoofCreatedBy', pg_temp.as_user(v_writer, format(
      'insert into public.part_purchases (project_id, description, created_by) values (%L, ''Sonda B7 falsa'', %L)', v_p4, v_owner), false),
    'moveToOtherProject', pg_temp.as_user(v_writer, format(
      'update public.part_purchases set project_id = %L where id = %L', v_p1, v_pu4), false),
    'writerReadsBack', pg_temp.n_as(v_writer, 'select count(*) from public.part_purchases'));

  -- UPDATE y DELETE: cuántas filas tocó cada actor. El escritor NO lee, así que su
  -- UPDATE/DELETE no encuentra filas (la RLS de lectura manda sobre el WHERE); el
  -- lector y el admin no pueden escribir; el dueño sí (control positivo).
  v_wr := v_wr || jsonb_build_object(
    'update', jsonb_build_object(
      'writer', pg_temp.n_as(v_writer, format('with u as (update public.part_purchases set notes = ''x'' where id = %L returning 1) select count(*) from u', v_pu4)),
      'reader', pg_temp.n_as(v_reader, format('with u as (update public.part_purchases set notes = ''x'' where id = %L returning 1) select count(*) from u', v_pu4)),
      'admin',  pg_temp.n_as(v_admin,  format('with u as (update public.part_purchases set notes = ''x'' where id = %L returning 1) select count(*) from u', v_pu4)),
      'owner',  pg_temp.n_as(v_owner,  format('with u as (update public.part_purchases set notes = ''x'' where id = %L returning 1) select count(*) from u', v_pu4))),
    'delete', jsonb_build_object(
      'writer', pg_temp.n_as(v_writer, format('with d as (delete from public.part_purchases where id = %L returning 1) select count(*) from d', v_pu4)),
      'reader', pg_temp.n_as(v_reader, format('with d as (delete from public.part_purchases where id = %L returning 1) select count(*) from d', v_pu4)),
      'admin',  pg_temp.n_as(v_admin,  format('with d as (delete from public.part_purchases where id = %L returning 1) select count(*) from d', v_pu4)),
      'owner',  pg_temp.n_as(v_owner,  'with d as (delete from public.part_purchases where description = ''Sonda B7 del dueño'' returning 1) select count(*) from d')));

  v_ck := jsonb_build_object(
    'badCurrency', pg_temp.as_user(v_writer, format(
      'insert into public.part_purchases (project_id, description, currency) values (%L, ''x'', ''EUR'')', v_p4), false),
    'negativeTotal', pg_temp.as_user(v_writer, format(
      'insert into public.part_purchases (project_id, description, total) values (%L, ''x'', -1)', v_p4), false),
    'negativeUnitCost', pg_temp.as_user(v_writer, format(
      'insert into public.part_purchases (project_id, description, unit_cost) values (%L, ''x'', -1)', v_p4), false),
    'blankDescription', pg_temp.as_user(v_writer, format(
      'insert into public.part_purchases (project_id, description) values (%L, ''   '')', v_p4), false),
    'zeroQuantity', pg_temp.as_user(v_writer, format(
      'insert into public.part_purchases (project_id, description, quantity) values (%L, ''x'', 0)', v_p4), false),
    'itemOfAnotherProject', pg_temp.as_user(v_writer, format(
      'insert into public.part_purchases (project_id, item_id, description) values (%L, %L, ''x'')', v_p4, v_i1), false),
    'itemOfSameProject', pg_temp.as_user(v_writer, format(
      'insert into public.part_purchases (project_id, item_id, description) values (%L, %L, ''x'')', v_p1, v_i1), false),
    'paymentZero', pg_temp.as_user(v_writer, format(
      'insert into public.part_project_payments (project_id, amount) values (%L, 0)', v_p4), false),
    'paymentNegative', pg_temp.as_user(v_writer, format(
      'insert into public.part_project_payments (project_id, amount) values (%L, -5)', v_p4), false),
    'paymentBadCurrency', pg_temp.as_user(v_writer, format(
      'insert into public.part_project_payments (project_id, amount, currency) values (%L, 5, ''EUR'')', v_p4), false),
    'paymentOk', pg_temp.as_user(v_writer, format(
      'insert into public.part_project_payments (project_id, amount, currency) values (%L, 5, ''BOB'')', v_p4), false));

  v_tbl := jsonb_build_object('structure', v_structure, 'priceCurrency', v_pc, 'writes', v_wr, 'checks', v_ck);
  v_out := v_out || jsonb_build_object('table', v_tbl);

  -- ═══════════════════════════════════════════════════════════════════
  -- LAS FK
  -- ═══════════════════════════════════════════════════════════════════
  -- Cada efecto en su propia sentencia: una subconsulta escalar que lee el resultado
  -- dentro del MISMO jsonb_build_object se evalúa antes que la llamada que lo causa.
  v_del := pg_temp.as_user(v_owner, format('select public.delete_part_item(%L::uuid)', v_i7), true);
  v_refs := jsonb_build_object(
    'itemDeletedPurchaseKept', jsonb_build_object(
      'deleteItem', v_del,
      'purchaseItemIsNull', (select item_id is null from public.part_purchases where id = v_pu5)));

  -- v_p4 tiene la compra chica (v_pu4) y ningún repuesto: la RPC la frena por la FK.
  v_refs := v_refs || jsonb_build_object(
    'deleteProjectWithPurchase', pg_temp.as_user(v_owner, format(
      'select public.delete_part_project(%L::uuid)', v_p4), false),
    'directDeleteProject', pg_temp.outcome_of(format('delete from public.part_projects where id = %L', v_p4)),
    'purchaseSurvivedDelete', exists (select 1 from public.part_purchases where id = v_pu4));

  v_del := pg_temp.outcome_of(format('delete from public.contact_companies where id = %L', v_c1));
  v_refs := v_refs || jsonb_build_object(
    'supplierDeletedKept', jsonb_build_object(
      'delete', v_del,
      'supplierIsNull', (select supplier_company_id is null from public.part_purchases where id = v_pu1)));
  v_out := v_out || jsonb_build_object('references', v_refs);

  -- ═══════════════════════════════════════════════════════════════════
  -- LAS CLAVES
  -- ═══════════════════════════════════════════════════════════════════
  v_key := '{}'::jsonb;
  for v_actor in select unnest(array['parts.cost.read', 'parts.cost.write'])
  loop
    v_key := v_key || jsonb_build_object(v_actor, jsonb_build_object(
      'row', (select jsonb_build_object('module', p.module, 'resource', p.resource, 'action', p.action)
                from public.permissions p where p.key = v_actor),
      'enforcedAt', (select p.enforced_at from public.permissions p where p.key = v_actor),
      'holders', (select coalesce(jsonb_agg(ro.key order by ro.key), '[]'::jsonb)
                    from public.role_permissions rp join public.roles ro on ro.id = rp.role_id
                   where rp.permission_key = v_actor and ro.is_system)));
  end loop;
  v_out := v_out || jsonb_build_object('key', v_key);

  insert into _sonda_b7 (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_b7;

rollback;
`
}

export function parsePartCostProbe(raw: string): PartCostProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de costos de repuestos (B7) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as PartCostProbeSnapshot
}
