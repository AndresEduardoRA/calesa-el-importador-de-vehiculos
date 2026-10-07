/**
 * Sonda de COMPORTAMIENTO del stock y los contenedores de repuestos (B8 de
 * docs/repuestos-y-flujos.md §6.2, §10.2, §12, decisión #6 de §14). Hermana de
 * `part-item-crud-probe.ts` (B4b): corre dentro de un `BEGIN … ROLLBACK` desde
 * `pnpm gen:sql-snapshot` y al snapshot llegan SQLSTATE, mensajes, nombres,
 * cuentas y montos (fixtures de nombre fijo, nunca uuids ni `now()`).
 *
 * LAS REGLAS QUE FIJA
 *   · `mark_part_item_surplus` pasa un repuesto a stock con una nota OBLIGATORIA,
 *     deja una fila en el historial («sin cambio de fase») y audita. Pide
 *     `parts.project.write`. La API no escribe `surplus_at` ni `surplus_note`
 *     (sin GRANT), ni el alta puede nacer en stock.
 *   · `move_part_item_to_project` es LA operación de las dos salidas: reasignar a
 *     un proyecto existente o vender suelto (a una venta suelta existente o a una
 *     nueva con su cliente). Limpia el stock, mueve CON EL ÍTEM sus compras (no los
 *     pagos), deja el historial y audita. No toca la fase y NO pide
 *     `parts.item.advance`. Sin `parts.cost.read` funciona igual y no cuenta
 *     compras en su respuesta.
 *   · EL MARGEN DE LOS DOS PROYECTOS, ANTES Y DESPUÉS: precios menos compras, por
 *     moneda, con las compras ligadas al ítem viajando con él.
 *   · `part_container_groups`: una fila por contenedor (sin distinguir mayúsculas
 *     ni espacios), sólo con las fases pedidas, paginada por contenedor.
 *   · Una empresa que es proveedor de compras no se borra (mensaje legible con la
 *     cuenta, no el 23503 crudo) y su cuenta la da una RPC sin montos.
 *   · Un proyecto de venta suelta no tiene vehículo (CHECK), su tipo no cambia, y
 *     `project.vehicle_arrived` se cumple en él.
 *
 * ACTORES: el owner (todas las claves, costos incluidos), el admin del seed (las
 * claves de repuestos menos las de costos: NO tiene `parts.cost.read`) y dos
 * asesores con un rol aditivo: `ro` (sólo `parts.project.read`) y `none` (sin
 * ninguna). Nadie de los que mueven stock tiene `parts.item.advance` salvo lo que
 * traiga su rol de sistema: la prueba de «no pide advance» usa un asesor aditivo
 * con project.read + project.write y nada más.
 */

export interface StockOutcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
  /** Lo que devolvió la llamada (un jsonb), si devolvió algo. */
  value: unknown
}

export interface MarginRowSnapshot {
  project: string
  currency: string
  sales: number
  purchases: number
  payments: number
  margin: number
}

export interface ContainerGroupSnapshot {
  container: string
  numbers: string[]
  item_count: number
  first_departed: string | null
  last_departed: string | null
  first_eta: string | null
  last_eta: string | null
  total_count: number
}

export interface PartStockProbeSnapshot {
  /** Pasar a stock. */
  mark: {
    noNote: StockOutcome
    longNote: StockOutcome
    readOnly: StockOutcome
    missing: StockOutcome
    ok: StockOutcome
    twice: StockOutcome
    directUpdate: StockOutcome
    directInsert: StockOutcome
  }
  /** Lo que dejó `mark` sobre el repuesto A2. */
  marked: {
    surplusSet: boolean
    note: string | null
    project: string
    phaseUnchanged: boolean
    history: { rows: number; sameState: boolean; note: string | null }
    audit: { rows: number; note: string | null }
  }
  /** El margen de A y B antes de mover nada (visto por el dueño). */
  marginBefore: MarginRowSnapshot[]
  /** Rechazos de `move_part_item_to_project`. */
  moveRejected: {
    notInStock: StockOutcome
    stale: StockOutcome
    neither: StockOutcome
    both: StockOutcome
    saleNoPrice: StockOutcome
    existingSaleNoPrice: StockOutcome
    currencyWithoutPrice: StockOutcome
    badCurrency: StockOutcome
    negativePrice: StockOutcome
    readOnly: StockOutcome
    closedTarget: StockOutcome
    missingTarget: StockOutcome
  }
  /** Reasignar A2 → B, hecho por el admin (sin parts.cost.read). */
  reassign: {
    call: StockOutcome
    item: {
      project: string
      surplusCleared: boolean
      price: number | null
      currency: string
      phaseUnchanged: boolean
    }
    purchases: { project: string; description: string }[]
    history: { rows: number; last: string | null }
    audit: { rows: number; purchasesMoved: number | null }
  }
  marginAfterReassign: MarginRowSnapshot[]
  /** Vender suelto A1 → una venta suelta nueva (C), hecho por el dueño. */
  looseSale: {
    call: StockOutcome
    project: {
      kind: string
      label: string
      vehicleIdNull: boolean
      vinNull: boolean
      client: string
      phone: string | null
    }
    item: { project: string; price: number | null; currency: string }
    purchases: { project: string; description: string }[]
  }
  marginAfterLooseSale: MarginRowSnapshot[]
  /** Una segunda venta a la MISMA venta suelta (existente). */
  looseSaleExisting: {
    call: StockOutcome
    projectsOfKind: number
  }
  /** Volver al proyecto de origen: sacar del stock sin mover. */
  returnToOrigin: {
    call: StockOutcome
    surplusCleared: boolean
    purchasesStayed: boolean
  }
  /** Los pagos del cliente no viajan con el ítem. */
  paymentsStay: { inA: number; inOthers: number }
  /** El tipo y la forma de un proyecto de venta suelta. */
  kind: {
    changeKind: StockOutcome
    looseSaleWithVin: StockOutcome
    looseSaleWithVehicle: StockOutcome
    vehicleArrivedInLooseSale: boolean
    vehicleArrivedInPendingProject: boolean
  }
  /** `part_container_groups`. */
  containers: {
    nonFinal: ContainerGroupSnapshot[]
    withFinal: ContainerGroupSnapshot[]
    pattern: ContainerGroupSnapshot[]
    page2: ContainerGroupSnapshot[]
    noKey: StockOutcome
    emptyStates: ContainerGroupSnapshot[]
  }
  /** Borrar una empresa que es proveedor de compras. */
  company: {
    fkDeleteRule: string
    delete: StockOutcome
    stillThere: boolean
    purchaseKeptSupplier: boolean
    count: StockOutcome
    countByAdvisor: StockOutcome
    countAfterClear: StockOutcome
    deleteAfterClear: StockOutcome
    gone: boolean
  }
  /** La API no escribe el stock y el alta no nace en stock (grants y política). */
  grants: {
    surplusColumnsGranted: string[]
  }
}

export function partStockProbeSql(): string {
  return `
begin;

create temp table _sonda_b8 (payload jsonb) on commit drop;

-- Corre p_sql (un SELECT que devuelve un valor) como p_uid (authenticated).
-- p_keep = false lo deshace; true lo conserva. Devuelve {sqlstate, message, value}.
create function pg_temp.call_as(p_uid uuid, p_sql text, p_keep boolean) returns jsonb
language plpgsql as $f$
declare
  v_state text;
  v_msg   text;
  v_val   jsonb;
begin
  begin
    perform set_config('request.jwt.claims',
      jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    execute p_sql into v_val;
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
  return jsonb_build_object('sqlstate', v_state, 'message', v_msg, 'value', v_val);
end
$f$;

do $sonda$
declare
  v_tag     constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 10);
  v_ghost   constant uuid := '00000000-0000-0000-0000-00000000dead';
  v_owner   uuid;
  v_admin   uuid;
  v_rw      uuid;
  v_ro      uuid;
  v_none    uuid;
  v_role_ro uuid;
  v_role_rw uuid;
  v_s       uuid;  -- fase inicial, no final
  v_f       uuid;  -- fase final
  v_pa      uuid;  -- proyecto A (vehículo externo)
  v_pb      uuid;  -- proyecto B (vehículo externo)
  v_pc      uuid;  -- la venta suelta nueva (la crea la RPC)
  v_veh     uuid;  -- el vehículo que la sonda fabrica para la venta suelta con vehículo
  v_pclosed uuid;  -- un proyecto cerrado
  v_a1      uuid;
  v_a2      uuid;
  v_a3      uuid;
  v_b1      uuid;
  v_c1      uuid;
  v_c2      uuid;
  v_c3      uuid;
  v_c4      uuid;
  v_co      uuid;
  v_co_pu   uuid;
  v_out     jsonb := '{}'::jsonb;
  v_res     jsonb;
  v_margin  text;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by email limit 1;
  select id into v_admin from public.profiles
   where role = 'admin' and is_active and not is_blocked order by email limit 1;
  select id into v_rw from public.profiles
   where role = 'advisor' and is_active and not is_blocked order by email limit 1;
  select id into v_ro from public.profiles
   where role = 'advisor' and is_active and not is_blocked order by email offset 1 limit 1;
  select id into v_none from public.profiles
   where role = 'advisor' and is_active and not is_blocked order by email offset 2 limit 1;
  if v_owner is null or v_admin is null or v_rw is null or v_ro is null or v_none is null then
    raise exception 'La sonda B8 necesita un owner, un admin y tres asesores activos en el seed.';
  end if;

  -- v_rw: project.read + project.write, SIN advance ni costos (prueba que mover
  -- stock no pide advance). v_ro: sólo project.read.
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_b8_rw_' || v_tag, 'Sonda B8 leer y escribir', false, 900) returning id into v_role_rw;
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_b8_ro_' || v_tag, 'Sonda B8 sólo leer', false, 901) returning id into v_role_ro;
  insert into public.role_permissions (role_id, permission_key)
  values (v_role_rw, 'parts.project.read'), (v_role_rw, 'parts.project.write'),
         (v_role_ro, 'parts.project.read');
  insert into public.user_roles (user_id, role_id, is_primary)
  values (v_rw, v_role_rw, false), (v_ro, v_role_ro, false);

  insert into public.part_states (name, sort_order, is_initial, created_by)
  values ('Sonda B8 inicial ' || v_tag, 9990, true, v_owner) returning id into v_s;
  insert into public.part_states (name, sort_order, is_final, created_by)
  values ('Sonda B8 final ' || v_tag, 9991, true, v_owner) returning id into v_f;

  insert into public.part_projects (vehicle_label, client_name, created_by)
  values ('Sonda B8 A', 'Cliente A', v_owner) returning id into v_pa;
  insert into public.part_projects (vehicle_label, client_name, created_by)
  values ('Sonda B8 B', 'Cliente B', v_owner) returning id into v_pb;
  insert into public.part_projects (vehicle_label, client_name, created_by, closed_at)
  values ('Sonda B8 cerrado', 'Cliente cerrado', v_owner, now()) returning id into v_pclosed;

  -- A: tres repuestos (100, 50 y 10 USD). B: uno de 40 USD.
  insert into public.part_items (project_id, description, current_state_id, price, price_currency, created_by)
  values (v_pa, 'A1', v_s, 100, 'USD', v_owner) returning id into v_a1;
  insert into public.part_items (project_id, description, current_state_id, price, price_currency, created_by)
  values (v_pa, 'A2', v_s, 50, 'USD', v_owner) returning id into v_a2;
  insert into public.part_items (project_id, description, current_state_id, price, price_currency, created_by)
  values (v_pa, 'A3', v_s, 10, 'USD', v_owner) returning id into v_a3;
  insert into public.part_items (project_id, description, current_state_id, price, price_currency, created_by)
  values (v_pb, 'B1', v_s, 40, 'USD', v_owner) returning id into v_b1;

  -- Compras: A1 → 15 USD; A2 → 30 USD y 70 BOB; una de A sin repuesto → 20 USD;
  -- B1 → 10 USD. Un pago del cliente de A: no viaja con ningún repuesto.
  insert into public.part_purchases (project_id, item_id, description, total, currency)
  values (v_pa, v_a1, 'compra de A1', 15, 'USD'),
         (v_pa, v_a2, 'compra de A2 en USD', 30, 'USD'),
         (v_pa, v_a2, 'compra de A2 en BOB', 70, 'BOB'),
         (v_pa, null, 'compra suelta de A', 20, 'USD'),
         (v_pb, v_b1, 'compra de B1', 10, 'USD');
  insert into public.part_project_payments (project_id, amount, currency)
  values (v_pa, 25, 'USD');

  -- ── Pasar a stock ────────────────────────────────────────────────────────
  -- (mark_part_item_surplus devuelve void: se envuelve en un SELECT que da true.)
  v_out := v_out || jsonb_build_object('mark', jsonb_build_object(
    'noNote',   pg_temp.call_as(v_rw, format('select to_jsonb(true) from (select public.mark_part_item_surplus(%L, %L)) s', v_a2, '   '), false)));
  v_out := jsonb_set(v_out, '{mark,longNote}',
    pg_temp.call_as(v_rw, format('select to_jsonb(true) from (select public.mark_part_item_surplus(%L, %L)) s', v_a2, repeat('x', 1001)), false));
  v_out := jsonb_set(v_out, '{mark,readOnly}',
    pg_temp.call_as(v_ro, format('select to_jsonb(true) from (select public.mark_part_item_surplus(%L, %L)) s', v_a2, 'sin permiso'), false));
  v_out := jsonb_set(v_out, '{mark,missing}',
    pg_temp.call_as(v_rw, format('select to_jsonb(true) from (select public.mark_part_item_surplus(%L, %L)) s', v_ghost, 'no existe'), false));
  v_out := jsonb_set(v_out, '{mark,ok}',
    pg_temp.call_as(v_rw, format('select to_jsonb(true) from (select public.mark_part_item_surplus(%L, %L)) s', v_a2, 'El cliente no lo quiso'), true));
  v_out := jsonb_set(v_out, '{mark,twice}',
    pg_temp.call_as(v_rw, format('select to_jsonb(true) from (select public.mark_part_item_surplus(%L, %L)) s', v_a2, 'otra vez'), false));
  v_out := jsonb_set(v_out, '{mark,directUpdate}',
    pg_temp.call_as(v_rw, format(
      'with u as (update public.part_items set surplus_at = now(), surplus_note = %L where id = %L returning 1) select to_jsonb(count(*)) from u',
      'directo', v_a1), false));
  v_out := jsonb_set(v_out, '{mark,directInsert}',
    pg_temp.call_as(v_rw, format(
      'with i as (insert into public.part_items (project_id, description, current_state_id, surplus_at, surplus_note) values (%L, %L, %L, now(), %L) returning 1) select to_jsonb(count(*)) from i',
      v_pa, 'nace en stock', v_s, 'directo'), false));

  v_out := v_out || jsonb_build_object('marked', jsonb_build_object(
    'surplusSet', (select surplus_at is not null from public.part_items where id = v_a2),
    'note', (select surplus_note from public.part_items where id = v_a2),
    'project', (select case project_id when v_pa then 'A' when v_pb then 'B' else '?' end from public.part_items where id = v_a2),
    'phaseUnchanged', (select current_state_id = v_s from public.part_items where id = v_a2),
    'history', jsonb_build_object(
      'rows', (select count(*) from public.part_item_state_history where item_id = v_a2),
      'sameState', (select bool_and(from_state_id = to_state_id) from public.part_item_state_history where item_id = v_a2),
      'note', (select note from public.part_item_state_history where item_id = v_a2 order by changed_at desc limit 1)),
    'audit', jsonb_build_object(
      'rows', (select count(*) from public.audit_logs where action = 'part_item_surplus_marked' and target_id = v_a2),
      'note', (select new_data->>'note' from public.audit_logs where action = 'part_item_surplus_marked' and target_id = v_a2 limit 1))));

  -- ── El margen ANTES de mover nada (A y B, visto por el dueño) ────────────
  v_margin := format($m$
    select coalesce(jsonb_agg(to_jsonb(x) order by x.project, x.currency), '[]'::jsonb) from (
      select case m.project_id when %1$L then 'A' when %2$L then 'B' when %3$L then 'C' end as project,
             m.currency, m.sales, m.purchases, m.payments, m.margin
        from public.part_projects_margin(array[%1$L, %2$L, %3$L]::uuid[]) m
    ) x$m$, v_pa, v_pb, v_ghost);
  v_out := v_out || jsonb_build_object('marginBefore',
    (pg_temp.call_as(v_owner, v_margin, false))->'value');

  -- ── Rechazos de move_part_item_to_project ───────────────────────────────
  v_out := v_out || jsonb_build_object('moveRejected', jsonb_build_object(
    'notInStock', pg_temp.call_as(v_rw, format(
      'select public.move_part_item_to_project(%L, %L, %L)', v_a1, v_pa, v_pb), false),
    'stale', pg_temp.call_as(v_rw, format(
      'select public.move_part_item_to_project(%L, %L, %L)', v_a2, v_pb, v_pb), false),
    'neither', pg_temp.call_as(v_rw, format(
      'select public.move_part_item_to_project(%L, %L)', v_a2, v_pa), false),
    'both', pg_temp.call_as(v_rw, format(
      'select public.move_part_item_to_project(%L, %L, %L, %L, null, null, 5, %L)', v_a2, v_pa, v_pb, 'Alguien', 'USD'), false),
    'saleNoPrice', pg_temp.call_as(v_rw, format(
      'select public.move_part_item_to_project(%L, %L, null, %L)', v_a2, v_pa, 'Comprador'), false),
    'currencyWithoutPrice', pg_temp.call_as(v_rw, format(
      'select public.move_part_item_to_project(%L, %L, %L, null, null, null, null, %L)', v_a2, v_pa, v_pb, 'USD'), false),
    'badCurrency', pg_temp.call_as(v_rw, format(
      'select public.move_part_item_to_project(%L, %L, %L, null, null, null, 5, %L)', v_a2, v_pa, v_pb, 'EUR'), false),
    'negativePrice', pg_temp.call_as(v_rw, format(
      'select public.move_part_item_to_project(%L, %L, %L, null, null, null, -1, %L)', v_a2, v_pa, v_pb, 'USD'), false),
    'readOnly', pg_temp.call_as(v_ro, format(
      'select public.move_part_item_to_project(%L, %L, %L)', v_a2, v_pa, v_pb), false),
    'closedTarget', pg_temp.call_as(v_rw, format(
      'select public.move_part_item_to_project(%L, %L, %L)', v_a2, v_pa, v_pclosed), false),
    'missingTarget', pg_temp.call_as(v_rw, format(
      'select public.move_part_item_to_project(%L, %L, %L)', v_a2, v_pa, v_ghost), false)));

  -- 'existingSaleNoPrice' necesita una venta suelta de verdad: se mide más abajo
  -- contra la que crea la RPC.

  -- ── Reasignar A2 → B, por el ADMIN (sin parts.cost.read, sin advance) ────
  v_res := pg_temp.call_as(v_admin, format(
    'select public.move_part_item_to_project(%L, %L, %L, null, null, %L)', v_a2, v_pa, v_pb, 'Va al auto de B'), true);
  v_out := v_out || jsonb_build_object('reassign', jsonb_build_object(
    'call', jsonb_set(v_res, '{value,project_id}', 'null'::jsonb),
    'item', jsonb_build_object(
      'project', (select case project_id when v_pa then 'A' when v_pb then 'B' else '?' end from public.part_items where id = v_a2),
      'surplusCleared', (select surplus_at is null and surplus_note is null from public.part_items where id = v_a2),
      'price', (select price from public.part_items where id = v_a2),
      'currency', (select price_currency from public.part_items where id = v_a2),
      'phaseUnchanged', (select current_state_id = v_s from public.part_items where id = v_a2)),
    'purchases', (select coalesce(jsonb_agg(jsonb_build_object(
                    'project', case project_id when v_pa then 'A' when v_pb then 'B' else '?' end,
                    'description', description) order by description), '[]'::jsonb)
                    from public.part_purchases where item_id = v_a2),
    'history', jsonb_build_object(
      'rows', (select count(*) from public.part_item_state_history where item_id = v_a2),
      'last', (select note from public.part_item_state_history where item_id = v_a2 and note like 'Salió del stock%')),
    'audit', jsonb_build_object(
      'rows', (select count(*) from public.audit_logs where action = 'part_item_project_moved' and target_id = v_a2),
      'purchasesMoved', (select (new_data->>'purchases_moved')::int from public.audit_logs
                          where action = 'part_item_project_moved' and target_id = v_a2 limit 1))));

  v_out := v_out || jsonb_build_object('marginAfterReassign',
    (pg_temp.call_as(v_owner, v_margin, false))->'value');

  -- ── Vender suelto A1 → una venta suelta NUEVA (C), por el dueño ──────────
  perform set_config('request.jwt.claims', '', true);
  update public.part_items set surplus_at = now(), surplus_note = 'sobrante de A1' where id = v_a1;
  v_res := pg_temp.call_as(v_owner, format(
    'select public.move_part_item_to_project(%L, %L, null, %L, %L, %L, 70, %L)',
    v_a1, v_pa, 'Comprador Suelto', '70012345', 'Se vende aparte', 'BOB'), true);
  select id into v_pc from public.part_projects where kind = 'loose_sale' and client_name = 'Comprador Suelto';
  v_margin := format($m$
    select coalesce(jsonb_agg(to_jsonb(x) order by x.project, x.currency), '[]'::jsonb) from (
      select case m.project_id when %1$L then 'A' when %2$L then 'B' when %3$L then 'C' end as project,
             m.currency, m.sales, m.purchases, m.payments, m.margin
        from public.part_projects_margin(array[%1$L, %2$L, %3$L]::uuid[]) m
    ) x$m$, v_pa, v_pb, v_pc);
  v_out := v_out || jsonb_build_object('looseSale', jsonb_build_object(
    'call', jsonb_set(v_res, '{value,project_id}', 'null'::jsonb),
    'project', (select jsonb_build_object(
                  'kind', kind, 'label', vehicle_label,
                  'vehicleIdNull', vehicle_id is null, 'vinNull', vin is null,
                  'client', client_name, 'phone', client_phone)
                  from public.part_projects where id = v_pc),
    'item', (select jsonb_build_object(
               'project', case project_id when v_pa then 'A' when v_pb then 'B' when v_pc then 'C' else '?' end,
               'price', price, 'currency', price_currency)
               from public.part_items where id = v_a1),
    'purchases', (select coalesce(jsonb_agg(jsonb_build_object(
                    'project', case project_id when v_pa then 'A' when v_pb then 'B' when v_pc then 'C' else '?' end,
                    'description', description) order by description), '[]'::jsonb)
                    from public.part_purchases where item_id = v_a1)));
  v_out := v_out || jsonb_build_object('marginAfterLooseSale',
    (pg_temp.call_as(v_owner, v_margin, false))->'value');

  -- ── Una segunda venta a la MISMA venta suelta (existente) ───────────────
  -- (Cada llamada que se conserva va en su propia sentencia: el orden en que
  -- PostgreSQL evalúa los argumentos de un jsonb_build_object no está garantizado
  -- y una subconsulta sin correlación se resuelve ANTES que la función.)
  perform set_config('request.jwt.claims', '', true);
  update public.part_items set surplus_at = now(), surplus_note = 'sobrante de A3' where id = v_a3;
  v_out := jsonb_set(v_out, '{moveRejected,existingSaleNoPrice}',
    pg_temp.call_as(v_rw, format(
      'select public.move_part_item_to_project(%L, %L, %L)', v_a3, v_pa, v_pc), false));
  v_res := pg_temp.call_as(v_rw, format(
    'select public.move_part_item_to_project(%L, %L, %L, null, null, null, 5, %L)', v_a3, v_pa, v_pc, 'USD'), true);
  v_out := v_out || jsonb_build_object('looseSaleExisting', jsonb_build_object(
    'call', jsonb_set(v_res, '{value,project_id}', 'null'::jsonb),
    'projectsOfKind', (select count(*) from public.part_projects where kind = 'loose_sale' and client_name = 'Comprador Suelto')));

  -- ── Volver al proyecto de origen (sacar del stock sin mover) ────────────
  perform set_config('request.jwt.claims', '', true);
  update public.part_items set surplus_at = now(), surplus_note = 'se pasó por error' where id = v_b1;
  v_res := pg_temp.call_as(v_rw, format('select public.move_part_item_to_project(%L, %L, %L)', v_b1, v_pb, v_pb), true);
  v_out := v_out || jsonb_build_object('returnToOrigin', jsonb_build_object(
    'call', jsonb_set(v_res, '{value,project_id}', 'null'::jsonb),
    'surplusCleared', (select surplus_at is null from public.part_items where id = v_b1),
    'purchasesStayed', (select bool_and(project_id = v_pb) from public.part_purchases where item_id = v_b1)));

  -- ── Los pagos del cliente se quedan en su proyecto ──────────────────────
  v_out := v_out || jsonb_build_object('paymentsStay', jsonb_build_object(
    'inA', (select count(*) from public.part_project_payments where project_id = v_pa),
    'inOthers', (select count(*) from public.part_project_payments where project_id in (v_pb, v_pc))));

  -- ── El tipo y la forma de una venta suelta ──────────────────────────────
  -- El seed no trae vehículos: la sonda fabrica el que vincula a la venta suelta.
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  select 'SONDASTOCKV', 'SondaStock vehículo', 'Sonda', 'Stock', v_owner, v_owner, st.id
    from public.vehicle_states st where st.is_initial and st.is_active order by st.sort_order limit 1
  returning id into v_veh;
  v_out := v_out || jsonb_build_object('kind', jsonb_build_object(
    'changeKind', pg_temp.call_as(v_owner, format(
      'with u as (update public.part_projects set kind = %L where id = %L returning 1) select to_jsonb(count(*)) from u', 'loose_sale', v_pa), false),
    'looseSaleWithVin', pg_temp.call_as(v_owner, format(
      'with i as (insert into public.part_projects (kind, vehicle_label, vin, client_name) values (%L, %L, %L, %L) returning 1) select to_jsonb(count(*)) from i', 'loose_sale', 'Venta suelta', 'VIN123', 'X'), false),
    'looseSaleWithVehicle', pg_temp.call_as(v_owner, format(
      'with i as (insert into public.part_projects (kind, vehicle_label, vehicle_id, client_name) values (%L, %L, %L, %L) returning 1) select to_jsonb(count(*)) from i', 'loose_sale', 'Venta suelta', v_veh, 'X'), false),
    'vehicleArrivedInLooseSale', public._part_item_field_is_set(v_a1, 'project.vehicle_arrived'),
    'vehicleArrivedInPendingProject', public._part_item_field_is_set(v_b1, 'project.vehicle_arrived')));

  -- ── part_container_groups ───────────────────────────────────────────────
  -- Tres repuestos en 'msku100' (con dos escrituras: minúsculas y mayúsculas con
  -- espacios), uno en 'TGHU200' sin fecha y uno de MSKU100 en la fase FINAL.
  insert into public.part_items (project_id, description, current_state_id, container_number, departed_at, eta, created_by)
  values (v_pa, 'C1', v_s, 'msku100',   '2026-10-01', '2026-11-10', v_owner) returning id into v_c1;
  insert into public.part_items (project_id, description, current_state_id, container_number, departed_at, eta, created_by)
  values (v_pa, 'C2', v_s, ' MSKU100 ', '2026-10-03', '2026-11-12', v_owner) returning id into v_c2;
  insert into public.part_items (project_id, description, current_state_id, container_number, created_by)
  values (v_pb, 'C3', v_s, 'TGHU200', v_owner) returning id into v_c3;
  insert into public.part_items (project_id, description, current_state_id, container_number, eta, created_by)
  values (v_pb, 'C4', v_f, 'MSKU100', '2026-11-01', v_owner) returning id into v_c4;

  v_out := v_out || jsonb_build_object('containers', jsonb_build_object(
    'nonFinal', (pg_temp.call_as(v_rw, format(
      'select coalesce(jsonb_agg(to_jsonb(g)), %L::jsonb) from public.part_container_groups(array[%L]::uuid[], null, 25, 0) g', '[]', v_s), false))->'value',
    'withFinal', (pg_temp.call_as(v_rw, format(
      'select coalesce(jsonb_agg(to_jsonb(g)), %L::jsonb) from public.part_container_groups(array[%L, %L]::uuid[], null, 25, 0) g', '[]', v_s, v_f), false))->'value',
    'pattern', (pg_temp.call_as(v_rw, format(
      'select coalesce(jsonb_agg(to_jsonb(g)), %L::jsonb) from public.part_container_groups(array[%L, %L]::uuid[], %L, 25, 0) g', '[]', v_s, v_f, '%tghu%'), false))->'value',
    'page2', (pg_temp.call_as(v_rw, format(
      'select coalesce(jsonb_agg(to_jsonb(g)), %L::jsonb) from public.part_container_groups(array[%L]::uuid[], null, 1, 1) g', '[]', v_s), false))->'value',
    'noKey', pg_temp.call_as(v_none, format(
      'select coalesce(jsonb_agg(to_jsonb(g)), %L::jsonb) from public.part_container_groups(array[%L]::uuid[], null, 25, 0) g', '[]', v_s), false),
    'emptyStates', (pg_temp.call_as(v_rw, format(
      'select coalesce(jsonb_agg(to_jsonb(g)), %L::jsonb) from public.part_container_groups(array[]::uuid[], null, 25, 0) g', '[]'), false))->'value'));

  -- ── Borrar una empresa que es proveedor de compras ──────────────────────
  insert into public.contact_companies (name, visibility, owner_id)
  values ('Sonda B8 proveedor', 'shared', v_owner) returning id into v_co;
  insert into public.part_purchases (project_id, description, total, currency, supplier_company_id)
  values (v_pb, 'compra al proveedor B8', 99, 'USD', v_co) returning id into v_co_pu;
  insert into public.part_purchases (project_id, description, total, currency, supplier_company_id)
  values (v_pb, 'otra compra al proveedor B8', 1, 'BOB', v_co);

  v_out := v_out || jsonb_build_object('company', jsonb_build_object(
    'fkDeleteRule', (select confdeltype::text from pg_constraint
                      where conname = 'part_purchases_supplier_company_id_fkey'),
    'delete', pg_temp.call_as(v_owner, format(
      'with d as (delete from public.contact_companies where id = %L returning 1) select to_jsonb(count(*)) from d', v_co), false),
    'stillThere', exists (select 1 from public.contact_companies where id = v_co),
    'purchaseKeptSupplier', (select supplier_company_id = v_co from public.part_purchases where id = v_co_pu),
    'count', pg_temp.call_as(v_admin, format('select to_jsonb(public.part_company_purchase_count(%L))', v_co), false),
    'countByAdvisor', pg_temp.call_as(v_rw, format('select to_jsonb(public.part_company_purchase_count(%L))', v_co), false)));

  perform set_config('request.jwt.claims', '', true);
  update public.part_purchases set supplier_company_id = null where supplier_company_id = v_co;
  v_out := jsonb_set(v_out, '{company,countAfterClear}',
    pg_temp.call_as(v_admin, format('select to_jsonb(public.part_company_purchase_count(%L))', v_co), false));
  v_out := jsonb_set(v_out, '{company,deleteAfterClear}',
    pg_temp.call_as(v_owner, format(
      'with d as (delete from public.contact_companies where id = %L returning 1) select to_jsonb(count(*)) from d', v_co), true));
  v_out := jsonb_set(v_out, '{company,gone}', to_jsonb(not exists (select 1 from public.contact_companies where id = v_co)));

  -- ── Qué columnas de stock puede escribir la API ─────────────────────────
  v_out := v_out || jsonb_build_object('grants', jsonb_build_object(
    'surplusColumnsGranted', (select coalesce(jsonb_agg(column_name order by column_name), '[]'::jsonb)
                                from information_schema.column_privileges
                               where table_schema = 'public' and table_name = 'part_items'
                                 and grantee = 'authenticated' and privilege_type = 'UPDATE'
                                 and column_name in ('surplus_at', 'surplus_note'))));

  insert into _sonda_b8 (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_b8;

rollback;
`
}

export function parsePartStockProbe(raw: string): PartStockProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda del stock y los contenedores de repuestos (B8) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as PartStockProbeSnapshot
}
