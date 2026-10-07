/**
 * Sonda de COMPORTAMIENTO de las cotizaciones de repuestos (B10 de
 * docs/repuestos-y-flujos.md §9.2, §12): part_quotes, part_quote_lines,
 * create_part_quote, accept_part_quote y la clave parts.quote.write. Corre dentro de
 * un `BEGIN … ROLLBACK` desde `pnpm gen:sql-snapshot`; al snapshot llegan SQLSTATE,
 * mensajes y conteos (fixtures de nombre fijo, nunca uuids ni marcas de tiempo).
 *
 * QUÉ FIJA
 *
 *   · SIN VALORES. La clave la tienen owner y admin, nadie más. (Que las migraciones no
 *     traen filas lo fija el test leyendo su texto: la base ya trae el seed de producción.)
 *   · LA FOTO. `create_part_quote` copia la configuración de ESA moneda (factor,
 *     recargo, redondeo; tramos activos, cajas y tamaños activos) a `config_snapshot`
 *     (`snapshots.usd`, `.bob`). Sin configuración: «Falta configurar el cotizador de
 *     repuestos»; con USD cargado pero nada en BOB: «Falta configurar en BOB».
 *   · LA FOTO NO SE MUEVE. Después de cambiar el factor, un tramo, una caja y un
 *     tamaño, y de borrar un tramo y una caja, la cotización guardada conserva
 *     EXACTAMENTE su foto (`frozen`, `snapshots.usdAfterChange`); una cotización nueva
 *     ya toma la configuración nueva (`snapshots.fresh`).
 *   · ACEPTAR. Crea un part_items por línea en la fase inicial, con precio = total y la
 *     moneda de la cotización; cada línea guarda su ítem; la segunda aceptación da
 *     PT409 y no duplica nada; una sola fila de auditoría.
 *   · LOS RECHAZOS de aceptar: sin líneas, una línea sin total, varias fases iniciales
 *     (se pide cuál), proyecto cerrado; y los gates (sin project.write, sin quote.write).
 *   · LO QUE NO SE ESCRIBE DIRECTO: INSERT de una cotización, su foto, su estado, su
 *     proyecto; el quote_id y el part_item_id de una línea; y nada de lo aceptado.
 *   · QUIÉN LEE. Quien cotiza lee las cotizaciones y la configuración; quien sólo tiene
 *     parts.cost.read lee las cotizaciones (llevan costos) pero no la configuración;
 *     quien sólo lee repuestos no lee ni una fila.
 *   · BORRAR UN PROYECTO con cotizaciones lo rechaza delete_part_project.
 *   · LA BODEGA DE ORIGEN (20261003100000). Se edita en un borrador; una empresa
 *     compartida entra, una privada o inexistente se rechaza (23514) y quitarla (NULL)
 *     siempre se puede; en una aceptada o sin parts.quote.write no cambia nada. Quien
 *     cotiza ve su nombre por parts_contact_names (aunque la empresa pase a privada
 *     después); quien sólo lee repuestos, no. Una cotización cuya bodega pasó a privada se
 *     sigue guardando (el trigger sólo mira cuando la columna cambia), y borrar la empresa
 *     deja la bodega en NULL.
 */

export interface QuotesOutcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
  hint: string | null
}

export type QuotesActor =
  | 'owner'
  | 'admin'
  | 'quoteOnly'
  | 'costOnly'
  | 'readerOnly'
  | 'projectWriteOnly'

export interface QuotesActorOutcome {
  readQuotes: number
  readLines: number
  readSettings: number
  readBrackets: number
  readBoxes: number
  readSizes: number
  readPartTypes: number
}

export interface PartQuotesProbeSnapshot {
  /** Qué roles de sistema tienen parts.quote.write. */
  keyHolders: string[]
  /** Sin ninguna versión de la configuración. */
  noSettings: QuotesOutcome
  /** Con USD cargado y nada en BOB. */
  noBobConfig: QuotesOutcome
  /** Sin permisos. */
  createWithoutKey: QuotesOutcome
  createWithoutProjectRead: QuotesOutcome
  createClosedProject: QuotesOutcome
  createBadCurrency: QuotesOutcome
  /** Las fotos tal como las guarda la base (jsonb). */
  snapshots: {
    usd: unknown
    bob: unknown
    usdAfterChange: unknown
    fresh: unknown
  }
  /** La foto de la cotización guardada no cambió aunque la configuración sí. */
  frozen: boolean
  accept: {
    /** Respuesta de la primera aceptación: cuántos ítems devolvió. */
    itemsReturned: number
    items: {
      description: string
      price: number
      currency: string
      quantity: number
      inInitialState: boolean
      hasPartType: boolean
    }[]
    linesLinkedToItems: number
    /** Los repuestos, ordenados como los ordena la hoja (created_at, id), salen en el orden de las líneas. */
    itemsInLineOrder: boolean
    status: string
    auditRows: number
    auditItems: number
    auditTotal: number
    /** La segunda llamada. */
    second: QuotesOutcome
    itemsAfterSecond: number
    auditRowsAfterSecond: number
    /** La cotización en BOB: la moneda del ítem es la de la cotización. */
    bobCurrencies: string[]
    noLines: QuotesOutcome
    lineWithoutTotal: QuotesOutcome
    twoInitialStates: QuotesOutcome
    twoInitialStatesWrongState: QuotesOutcome
    twoInitialStatesChosen: QuotesOutcome
    closedProject: QuotesOutcome
    withoutProjectWrite: QuotesOutcome
    withoutQuoteWrite: QuotesOutcome
    cancelled: QuotesOutcome
    ghost: QuotesOutcome
  }
  direct: {
    insertQuote: QuotesOutcome
    updateSnapshot: QuotesOutcome
    updateStatus: QuotesOutcome
    updateProject: QuotesOutcome
    updateCurrency: QuotesOutcome
    updateNotesDraft: QuotesOutcome
    /** Filas que cambió el UPDATE/DELETE (0 = la RLS las esconde). */
    updateNotesAccepted: number
    updateLineAccepted: number
    deleteAccepted: number
    deleteLineAccepted: number
    insertLineAccepted: QuotesOutcome
    insertLineDraft: QuotesOutcome
    moveLine: QuotesOutcome
    writePartItemId: QuotesOutcome
    deleteDraftCascades: { quotes: number; lines: number }
    deleteProjectWithQuotes: QuotesOutcome
  }
  warehouse: {
    setShared: QuotesOutcome
    setPrivate: QuotesOutcome
    setGhost: QuotesOutcome
    setNull: QuotesOutcome
    /** Filas que cambió el UPDATE de la bodega (0 = la RLS las esconde). */
    updateAccepted: number
    updateWithoutQuoteWrite: number
    /** Cuántas empresas devuelve parts_contact_names para la bodega de una cotización. */
    namedFor: { quoteOnly: number; readerOnly: number }
    /** Lo mismo después de que la empresa pasó a privada. */
    namedForAfterPrivate: { quoteOnly: number; readerOnly: number }
    updateNotesAfterPrivate: QuotesOutcome
    /** La bodega que queda al borrar la empresa. */
    afterCompanyDelete: string | null
  }
  actors: Record<QuotesActor, QuotesActorOutcome>
  /** Quién puede crear y escribir líneas. */
  writers: Record<
    'quoteOnly' | 'costOnly' | 'readerOnly',
    { createQuote: QuotesOutcome; insertLine: QuotesOutcome }
  >
}

export function partQuotesProbeSql(): string {
  return `
begin;

create temp table _sonda_b10 (payload jsonb) on commit drop;

-- El seed trae la configuración de repuestos de producción; esta sonda fabrica la suya y
-- mide qué pasa con cada valor, así que parte de una configuración vacía. Corre en
-- BEGIN … ROLLBACK: no se pierde nada.
delete from public.part_type_box_rates;
delete from public.part_box_sizes;
delete from public.part_logistics_brackets;
delete from public.part_quote_settings;
delete from public.part_types;
delete from public.part_conditions;
-- Aceptar pide UNA fase inicial: la de producción se desmarca (la sonda crea la suya).
update public.part_states set is_initial = false;

-- Corre p_sql como p_uid (authenticated), deshaciéndolo. Devuelve {sqlstate, message, hint}.
create function pg_temp.as_user(p_uid uuid, p_sql text) returns jsonb
language plpgsql as $f$
declare
  v_state text;
  v_msg   text;
  v_hint  text;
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
      get stacked diagnostics v_hint = pg_exception_hint;
      v_state := sqlstate;
      v_msg   := sqlerrm;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return jsonb_build_object('sqlstate', v_state, 'message', v_msg, 'hint', v_hint);
end
$f$;

-- Igual, pero SIN deshacer, y con el resultado (una columna jsonb) en 'value'.
create function pg_temp.call_as(p_uid uuid, p_sql text) returns jsonb
language plpgsql as $f$
declare
  v_state text;
  v_msg   text;
  v_hint  text;
  v_val   jsonb;
begin
  begin
    perform set_config('request.jwt.claims',
      jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    execute p_sql into v_val;
  exception
    when others then
      get stacked diagnostics v_hint = pg_exception_hint;
      v_state := sqlstate;
      v_msg   := sqlerrm;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return jsonb_build_object('sqlstate', v_state, 'message', v_msg, 'hint', v_hint, 'value', v_val);
end
$f$;

-- Cuántas filas cambia/borra/devuelve p_sql (que termina en un count).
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

-- El resultado sin 'value' (para los snapshots de salida).
create function pg_temp.outcome(p_call jsonb) returns jsonb
language sql as $f$
  select p_call - 'value'
$f$;

-- Un rol aditivo temporal con SÓLO esas claves para p_uid.
create function pg_temp.only_keys(p_uid uuid, p_tag text, p_keys text[]) returns void
language plpgsql as $f$
declare
  v_role uuid;
  k      text;
begin
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_b10_' || p_tag, 'Sonda B10 ' || p_tag, false, 900) returning id into v_role;
  foreach k in array p_keys loop
    insert into public.role_permissions (role_id, permission_key) values (v_role, k);
  end loop;
  insert into public.user_roles (user_id, role_id, is_primary) values (p_uid, v_role, false);
end
$f$;

-- La foto sin lo que cambia de una corrida a otra: el id de la versión de la configuración
-- (una identity que no vuelve atrás con el ROLLBACK) y el uuid de los tipos de pieza.
create function pg_temp.norm_snapshot(p_snap jsonb, p_type_a uuid) returns jsonb
language sql as $f$
  select jsonb_set(
           jsonb_set(p_snap, '{settings,id}', '0'::jsonb),
           '{box_rates}',
           coalesce((
             select jsonb_agg(
                      jsonb_set(e, '{part_type_id}',
                        to_jsonb(case when e ->> 'part_type_id' = p_type_a::text then 'tipo-a' else 'otro-tipo' end))
                      order by e ->> 'part_type_name')
               from jsonb_array_elements(p_snap -> 'box_rates') e), '[]'::jsonb))
$f$;

-- Quita ese rol aditivo.
create function pg_temp.drop_keys(p_uid uuid, p_tag text) returns void
language plpgsql as $f$
declare
  v_role uuid;
begin
  select id into v_role from public.roles where key = 'sonda_b10_' || p_tag;
  delete from public.user_roles where user_id = p_uid and role_id = v_role;
  delete from public.role_permissions where role_id = v_role;
  delete from public.roles where id = v_role;
end
$f$;

do $sonda$
declare
  v_tag      constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 8);
  v_ghost    constant uuid := '00000000-0000-0000-0000-00000000dead';
  v_owner    uuid;
  v_admin    uuid;
  v_quote_u  uuid;
  v_cost_u   uuid;
  v_read_u   uuid;
  v_pw_u     uuid;
  v_nokey_u  uuid;
  v_state    uuid;
  v_state2   uuid;
  v_project  uuid;
  v_project_bob uuid;
  v_project_closed uuid;
  v_project_empty uuid;
  v_wh_shared uuid;
  v_wh_private uuid;
  v_warehouse jsonb := '{}'::jsonb;
  v_type_a   uuid;
  v_type_b   uuid;
  v_cond     uuid;
  v_q_usd    uuid;
  v_q_bob    uuid;
  v_q_fresh  uuid;
  v_q_empty  uuid;
  v_q_gap    uuid;
  v_q_multi  uuid;
  v_q_cancel uuid;
  v_q_draft  uuid;
  v_q_tmp    uuid;
  v_snap_before jsonb;
  v_snap_after  jsonb;
  v_res      jsonb;
  v_first    jsonb;
  v_actor    record;
  v_actors   jsonb := '{}'::jsonb;
  v_out      jsonb := '{}'::jsonb;
  v_accept   jsonb := '{}'::jsonb;
  v_direct   jsonb := '{}'::jsonb;
  v_writers  jsonb := '{}'::jsonb;
  v_audit    record;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by email limit 1;
  select id into v_admin from public.profiles
   where role = 'admin' and is_active and not is_blocked order by email limit 1;
  select id into v_quote_u from public.profiles
   where role = 'advisor' and is_active and not is_blocked order by email limit 1 offset 0;
  select id into v_cost_u from public.profiles
   where role = 'advisor' and is_active and not is_blocked order by email limit 1 offset 1;
  select id into v_read_u from public.profiles
   where role = 'advisor' and is_active and not is_blocked order by email limit 1 offset 2;
  select id into v_pw_u from public.profiles
   where role = 'advisor' and is_active and not is_blocked order by email limit 1 offset 3;
  -- (Quien prueba «sólo parts.quote.write» es el mismo asesor que después prueba «sólo
  -- parts.cost.read»: el seed sólo trae cuatro asesores activos.)
  v_nokey_u := v_cost_u;
  if v_owner is null or v_admin is null or v_pw_u is null then
    raise exception 'La sonda B10 necesita un owner, un admin y cuatro asesores activos en el seed.';
  end if;

  v_out := v_out || jsonb_build_object(
    'keyHolders', (
      select coalesce(jsonb_agg(r.key order by r.key), '[]'::jsonb)
        from public.role_permissions rp
        join public.roles r on r.id = rp.role_id
       where rp.permission_key = 'parts.quote.write'));

  -- Los actores aditivos (cada uno con SÓLO sus claves).
  perform pg_temp.only_keys(v_quote_u, 'quote_' || v_tag, array['parts.quote.write', 'parts.project.read']);
  perform pg_temp.only_keys(v_read_u,  'read_'  || v_tag, array['parts.project.read']);
  perform pg_temp.only_keys(v_pw_u,    'pw_'    || v_tag, array['parts.project.write', 'parts.project.read']);

  -- Fixtures: una fase inicial, cuatro proyectos, dos tipos y una condición.
  insert into public.part_states (name, sort_order, is_initial, created_by)
  values ('Sonda B10 inicial ' || v_tag, 9990, true, v_owner) returning id into v_state;
  insert into public.part_projects (vehicle_label, client_name, created_by)
  values ('Sonda B10 proyecto', 'Cliente B10', v_owner) returning id into v_project;
  insert into public.part_projects (vehicle_label, client_name, created_by)
  values ('Sonda B10 proyecto BOB', 'Cliente B10', v_owner) returning id into v_project_bob;
  insert into public.part_projects (vehicle_label, client_name, created_by)
  values ('Sonda B10 proyecto vacío', 'Cliente B10', v_owner) returning id into v_project_empty;
  insert into public.part_projects (vehicle_label, client_name, created_by, closed_at)
  values ('Sonda B10 proyecto cerrado', 'Cliente B10', v_owner, now()) returning id into v_project_closed;
  insert into public.part_types (name) values ('Sonda B10 tipo A') returning id into v_type_a;
  insert into public.part_types (name) values ('Sonda B10 tipo B') returning id into v_type_b;
  insert into public.part_conditions (name) values ('Sonda B10 condición ' || v_tag) returning id into v_cond;

  -- ── LA CONFIGURACIÓN FALTA ──────────────────────────────────────────────────
  v_out := v_out || jsonb_build_object(
    'noSettings', pg_temp.outcome(pg_temp.call_as(v_owner, format(
      'select to_jsonb(public.create_part_quote(%L))', v_project))));

  insert into public.part_quote_settings (import_factor, local_surcharge, local_rounding)
  values (1.15, 0.04, 'integer');
  insert into public.part_logistics_brackets (min_cost, max_cost, amount, currency, is_active)
  values (0, 100, 30, 'USD', true), (100, 300, 40, 'USD', true), (300, 500, 70, 'USD', false);
  insert into public.part_type_box_rates (part_type_id, amount, currency) values (v_type_a, 150, 'USD');
  insert into public.part_box_sizes (amount, currency, is_active)
  values (20, 'USD', true), (40, 'USD', true), (99, 'USD', false);

  -- Hay USD, no hay NADA en BOB.
  v_out := v_out || jsonb_build_object(
    'noBobConfig', pg_temp.outcome(pg_temp.call_as(v_owner, format(
      'select to_jsonb(public.create_part_quote(%L, %L))', v_project_bob, 'BOB'))));

  -- ── SIN PERMISOS / CASOS ILEGALES ───────────────────────────────────────────
  perform pg_temp.only_keys(v_nokey_u, 'nokey_' || v_tag, array['parts.quote.write']);
  v_out := v_out || jsonb_build_object(
    'createWithoutKey', pg_temp.outcome(pg_temp.call_as(v_read_u, format(
      'select to_jsonb(public.create_part_quote(%L))', v_project))),
    'createWithoutProjectRead', pg_temp.outcome(pg_temp.call_as(v_nokey_u, format(
      'select to_jsonb(public.create_part_quote(%L))', v_project))));
  perform pg_temp.drop_keys(v_nokey_u, 'nokey_' || v_tag);
  perform pg_temp.only_keys(v_cost_u, 'cost_' || v_tag, array['parts.cost.read']);
  v_out := v_out || jsonb_build_object(
    'createClosedProject', pg_temp.outcome(pg_temp.call_as(v_owner, format(
      'select to_jsonb(public.create_part_quote(%L))', v_project_closed))),
    'createBadCurrency', pg_temp.outcome(pg_temp.call_as(v_owner, format(
      'select to_jsonb(public.create_part_quote(%L, %L))', v_project, 'EUR'))));

  -- ── LA FOTO ─────────────────────────────────────────────────────────────────
  v_q_usd := (pg_temp.call_as(v_owner, format(
    'select to_jsonb(public.create_part_quote(%L))', v_project)) -> 'value' #>> '{}')::uuid;

  -- La configuración de BOB (ahora sí) y una cotización en BOB.
  insert into public.part_logistics_brackets (min_cost, max_cost, amount, currency)
  values (0, 100, 210, 'BOB');
  insert into public.part_type_box_rates (part_type_id, amount, currency) values (v_type_a, 840, 'BOB');
  insert into public.part_box_sizes (amount, currency) values (160, 'BOB');
  v_q_bob := (pg_temp.call_as(v_owner, format(
    'select to_jsonb(public.create_part_quote(%L, %L, %L))', v_project_bob, 'BOB', 'nota de la sonda')) -> 'value' #>> '{}')::uuid;

  select config_snapshot into v_snap_before from public.part_quotes where id = v_q_usd;

  -- Las líneas de la cotización en USD (como quien cotiza, por la RLS): un importado
  -- con tipo A y condición, y un local. Los totales son los de las planillas (920 y 114).
  v_first := pg_temp.call_as(v_owner, format(
    'with i as (
       insert into public.part_quote_lines
         (quote_id, position, block, description, part_type_id, condition_id, quantity, cost,
          logistics_suggested, logistics_used, box_suggested, box_used, total)
       values
         (%L, 1, %L, %L, %L, %L, 2, 600, 80, 80, 150, 150, 920),
         (%L, 2, %L, %L, NULL, NULL, 1, 50, 30, 30, NULL, 30, 114)
       returning 1) select to_jsonb(count(*)) from i',
    v_q_usd, 'import', 'Sonda B10 parachoque', v_type_a, v_cond,
    v_q_usd, 'local', 'Sonda B10 local'));

  -- ── LA FOTO NO SE MUEVE ─────────────────────────────────────────────────────
  insert into public.part_quote_settings (import_factor, local_surcharge, local_rounding)
  values (2.0, 0.10, 'none');
  update public.part_logistics_brackets set amount = 99 where min_cost = 0 and currency = 'USD';
  delete from public.part_logistics_brackets where min_cost = 100 and currency = 'USD';
  delete from public.part_type_box_rates where part_type_id = v_type_a and currency = 'USD';
  update public.part_box_sizes set is_active = false where amount = 20 and currency = 'USD';
  insert into public.part_box_sizes (amount, currency) values (777, 'USD');

  select config_snapshot into v_snap_after from public.part_quotes where id = v_q_usd;
  v_q_fresh := (pg_temp.call_as(v_owner, format(
    'select to_jsonb(public.create_part_quote(%L))', v_project)) -> 'value' #>> '{}')::uuid;

  v_out := v_out || jsonb_build_object(
    'snapshots', jsonb_build_object(
      'usd', pg_temp.norm_snapshot(v_snap_before, v_type_a),
      'bob', pg_temp.norm_snapshot((select config_snapshot from public.part_quotes where id = v_q_bob), v_type_a),
      'usdAfterChange', pg_temp.norm_snapshot(v_snap_after, v_type_a),
      'fresh', pg_temp.norm_snapshot((select config_snapshot from public.part_quotes where id = v_q_fresh), v_type_a)),
    'frozen', v_snap_before = v_snap_after);

  -- Se vuelve la configuración a algo calculable para las fotos siguientes (no se usan).

  -- ── ACEPTAR ─────────────────────────────────────────────────────────────────
  v_res := pg_temp.call_as(v_owner, format('select public.accept_part_quote(%L)', v_q_usd));
  v_accept := v_accept || jsonb_build_object(
    'itemsReturned', coalesce(jsonb_array_length(v_res -> 'value' -> 'item_ids'), -1),
    'items', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'description', i.description,
               'price', i.price,
               'currency', i.price_currency,
               'quantity', i.quantity,
               'inInitialState', i.current_state_id = v_state,
               'hasPartType', i.part_type_id is not null) order by i.description), '[]'::jsonb)
        from public.part_items i where i.project_id = v_project),
    'linesLinkedToItems', (
      select count(*) from public.part_quote_lines l
       where l.quote_id = v_q_usd
         and l.part_item_id in (select id from public.part_items where project_id = v_project)),
    'itemsInLineOrder', (
      select (select array_agg(i.description order by i.created_at, i.id)
                from public.part_items i where i.project_id = v_project)
           = (select array_agg(l.description order by l.position, l.created_at, l.id)
                from public.part_quote_lines l where l.quote_id = v_q_usd)),
    'status', (select status from public.part_quotes where id = v_q_usd));

  select count(*) as n,
         coalesce(max((new_data ->> 'items')::int), 0) as items,
         coalesce(max((new_data ->> 'total')::numeric), 0) as total
    into v_audit
    from public.audit_logs where action = 'part_quote_accepted' and target_id = v_q_usd;
  v_accept := v_accept || jsonb_build_object(
    'auditRows', v_audit.n, 'auditItems', v_audit.items, 'auditTotal', v_audit.total);

  -- Aceptar otra vez: PT409 y no se duplica nada.
  v_accept := v_accept || jsonb_build_object(
    'second', pg_temp.outcome(pg_temp.call_as(v_owner, format('select public.accept_part_quote(%L)', v_q_usd))),
    'itemsAfterSecond', (select count(*) from public.part_items where project_id = v_project),
    'auditRowsAfterSecond', (select count(*) from public.audit_logs
                              where action = 'part_quote_accepted' and target_id = v_q_usd));

  -- La cotización en BOB: la moneda del ítem es la de la cotización.
  perform pg_temp.call_as(v_owner, format(
    'with i as (
       insert into public.part_quote_lines (quote_id, block, description, cost, logistics_used, box_used, total)
       values (%L, %L, %L, 100, 210, 160, 635) returning 1) select to_jsonb(count(*)) from i',
    v_q_bob, 'import', 'Sonda B10 en BOB'));
  perform pg_temp.call_as(v_owner, format('select public.accept_part_quote(%L)', v_q_bob));
  v_accept := v_accept || jsonb_build_object(
    'bobCurrencies', (select coalesce(jsonb_agg(price_currency order by description), '[]'::jsonb)
                        from public.part_items where project_id = v_project_bob));

  -- Los rechazos.
  v_q_empty := (pg_temp.call_as(v_owner, format(
    'select to_jsonb(public.create_part_quote(%L))', v_project_empty)) -> 'value' #>> '{}')::uuid;
  v_accept := v_accept || jsonb_build_object(
    'noLines', pg_temp.outcome(pg_temp.call_as(v_owner, format('select public.accept_part_quote(%L)', v_q_empty))));

  v_q_gap := (pg_temp.call_as(v_owner, format(
    'select to_jsonb(public.create_part_quote(%L))', v_project_empty)) -> 'value' #>> '{}')::uuid;
  insert into public.part_quote_lines (quote_id, block, description, cost, logistics_used, box_used, total)
  values (v_q_gap, 'import', 'Sonda B10 ok', 100, 30, 20, 165),
         (v_q_gap, 'import', 'Sonda B10 sin total', 7500, NULL, 150, NULL);
  v_accept := v_accept || jsonb_build_object(
    'lineWithoutTotal', pg_temp.outcome(pg_temp.call_as(v_owner, format('select public.accept_part_quote(%L)', v_q_gap))));

  -- Dos fases iniciales activas: hay que elegir cuál.
  v_q_multi := (pg_temp.call_as(v_owner, format(
    'select to_jsonb(public.create_part_quote(%L))', v_project_empty)) -> 'value' #>> '{}')::uuid;
  insert into public.part_quote_lines (quote_id, block, description, cost, logistics_used, box_used, total)
  values (v_q_multi, 'local', 'Sonda B10 multi', 10, 30, 20, 62);
  insert into public.part_states (name, sort_order, is_initial, created_by)
  values ('Sonda B10 inicial 2 ' || v_tag, 9991, true, v_owner) returning id into v_state2;
  insert into public.part_states (name, sort_order, is_initial, created_by)
  values ('Sonda B10 no inicial ' || v_tag, 9992, false, v_owner);
  v_accept := v_accept || jsonb_build_object(
    'twoInitialStates', pg_temp.outcome(pg_temp.call_as(v_owner, format(
      'select public.accept_part_quote(%L)', v_q_multi))),
    'twoInitialStatesWrongState', pg_temp.outcome(pg_temp.call_as(v_owner, format(
      'select public.accept_part_quote(%L, %L)', v_q_multi,
      (select id from public.part_states where name = 'Sonda B10 no inicial ' || v_tag)))),
    'twoInitialStatesChosen', pg_temp.outcome(pg_temp.call_as(v_owner, format(
      'select public.accept_part_quote(%L, %L)', v_q_multi, v_state2))));
  -- (el último aceptó de verdad: se deshace el efecto sobre el estado de la cotización)
  update public.part_quotes set status = 'draft', accepted_at = null, accepted_by = null where id = v_q_multi;
  delete from public.part_items where project_id = v_project_empty;
  delete from public.part_states where id = v_state2 or name = 'Sonda B10 no inicial ' || v_tag;

  -- Proyecto cerrado después de cotizar; cotización descartada; los gates.
  update public.part_projects set closed_at = now() where id = v_project_empty;
  v_accept := v_accept || jsonb_build_object(
    'closedProject', pg_temp.outcome(pg_temp.call_as(v_owner, format('select public.accept_part_quote(%L)', v_q_multi))));
  update public.part_projects set closed_at = null where id = v_project_empty;

  v_q_cancel := (pg_temp.call_as(v_owner, format(
    'select to_jsonb(public.create_part_quote(%L))', v_project_empty)) -> 'value' #>> '{}')::uuid;
  update public.part_quotes set status = 'cancelled' where id = v_q_cancel;
  v_accept := v_accept || jsonb_build_object(
    'cancelled', pg_temp.outcome(pg_temp.call_as(v_owner, format('select public.accept_part_quote(%L)', v_q_cancel))),
    'ghost', pg_temp.outcome(pg_temp.call_as(v_owner, format('select public.accept_part_quote(%L)', v_ghost))),
    'withoutProjectWrite', pg_temp.outcome(pg_temp.call_as(v_quote_u, format('select public.accept_part_quote(%L)', v_q_multi))),
    'withoutQuoteWrite', pg_temp.outcome(pg_temp.call_as(v_pw_u, format('select public.accept_part_quote(%L)', v_q_multi))));
  v_out := v_out || jsonb_build_object('accept', v_accept);

  -- ── LO QUE NO SE ESCRIBE DIRECTO ────────────────────────────────────────────
  v_q_draft := (pg_temp.call_as(v_owner, format(
    'select to_jsonb(public.create_part_quote(%L))', v_project_empty)) -> 'value' #>> '{}')::uuid;
  insert into public.part_quote_lines (id, quote_id, block, description, cost, total)
  values ('00000000-0000-0000-0000-0000000b1001', v_q_draft, 'local', 'Sonda B10 borrador', 10, 62);

  v_direct := v_direct || jsonb_build_object(
    'insertQuote', pg_temp.as_user(v_owner, format(
      'insert into public.part_quotes (project_id, config_snapshot) values (%L, %L)', v_project, '{}')),
    'updateSnapshot', pg_temp.as_user(v_owner, format(
      'update public.part_quotes set config_snapshot = %L where id = %L', '{"version":1}', v_q_draft)),
    'updateStatus', pg_temp.as_user(v_owner, format(
      'update public.part_quotes set status = %L where id = %L', 'accepted', v_q_draft)),
    'updateProject', pg_temp.as_user(v_owner, format(
      'update public.part_quotes set project_id = %L where id = %L', v_project, v_q_draft)),
    'updateCurrency', pg_temp.as_user(v_owner, format(
      'update public.part_quotes set currency = %L where id = %L', 'BOB', v_q_draft)),
    'updateNotesDraft', pg_temp.as_user(v_owner, format(
      'update public.part_quotes set notes = %L where id = %L', 'una nota', v_q_draft)),
    'updateNotesAccepted', pg_temp.n_as(v_owner, format(
      'with u as (update public.part_quotes set notes = %L where id = %L returning 1) select count(*) from u', 'x', v_q_usd)),
    'updateLineAccepted', pg_temp.n_as(v_owner, format(
      'with u as (update public.part_quote_lines set cost = 1 where quote_id = %L returning 1) select count(*) from u', v_q_usd)),
    'deleteAccepted', pg_temp.n_as(v_owner, format(
      'with d as (delete from public.part_quotes where id = %L returning 1) select count(*) from d', v_q_usd)),
    'deleteLineAccepted', pg_temp.n_as(v_owner, format(
      'with d as (delete from public.part_quote_lines where quote_id = %L returning 1) select count(*) from d', v_q_usd)),
    'insertLineAccepted', pg_temp.as_user(v_owner, format(
      'insert into public.part_quote_lines (quote_id, block, description, cost) values (%L, %L, %L, 1)',
      v_q_usd, 'import', 'Sonda B10 tarde')),
    'insertLineDraft', pg_temp.as_user(v_owner, format(
      'insert into public.part_quote_lines (quote_id, block, description, cost) values (%L, %L, %L, 1)',
      v_q_draft, 'import', 'Sonda B10 en borrador')),
    'moveLine', pg_temp.as_user(v_owner, format(
      'update public.part_quote_lines set quote_id = %L where id = %L', v_q_empty, '00000000-0000-0000-0000-0000000b1001')),
    'writePartItemId', pg_temp.as_user(v_owner, format(
      'update public.part_quote_lines set part_item_id = %L where id = %L',
      (select id from public.part_items where project_id = v_project limit 1), '00000000-0000-0000-0000-0000000b1001')));

  -- ── LA BODEGA DE ORIGEN ─────────────────────────────────────────────────────
  insert into public.contact_companies (name, visibility, owner_id)
  values ('Sonda B10 bodega compartida ' || v_tag, 'shared', v_owner) returning id into v_wh_shared;
  insert into public.contact_companies (name, visibility, owner_id)
  values ('Sonda B10 bodega privada ' || v_tag, 'private', v_owner) returning id into v_wh_private;

  v_warehouse := jsonb_build_object(
    'setShared', pg_temp.as_user(v_owner, format(
      'update public.part_quotes set warehouse_company_id = %L where id = %L', v_wh_shared, v_q_draft)),
    'setPrivate', pg_temp.as_user(v_owner, format(
      'update public.part_quotes set warehouse_company_id = %L where id = %L', v_wh_private, v_q_draft)),
    'setGhost', pg_temp.as_user(v_owner, format(
      'update public.part_quotes set warehouse_company_id = %L where id = %L', v_ghost, v_q_draft)),
    'setNull', pg_temp.as_user(v_owner, format(
      'update public.part_quotes set warehouse_company_id = null where id = %L', v_q_draft)),
    'updateAccepted', pg_temp.n_as(v_owner, format(
      'with u as (update public.part_quotes set warehouse_company_id = %L where id = %L returning 1) select count(*) from u',
      v_wh_shared, v_q_usd)),
    'updateWithoutQuoteWrite', pg_temp.n_as(v_read_u, format(
      'with u as (update public.part_quotes set warehouse_company_id = %L where id = %L returning 1) select count(*) from u',
      v_wh_shared, v_q_draft)));

  -- La bodega queda puesta (como la dejaría la pantalla) para medir quién la nombra.
  update public.part_quotes set warehouse_company_id = v_wh_shared where id = v_q_draft;
  v_warehouse := v_warehouse || jsonb_build_object(
    'namedFor', jsonb_build_object(
      'quoteOnly', pg_temp.n_as(v_quote_u, format(
        'select count(*) from public.parts_contact_names(array[%L]::uuid[])', v_wh_shared)),
      'readerOnly', pg_temp.n_as(v_read_u, format(
        'select count(*) from public.parts_contact_names(array[%L]::uuid[])', v_wh_shared))));

  -- La empresa pasa a privada: la cotización conserva su nombre y se sigue guardando.
  update public.contact_companies set visibility = 'private' where id = v_wh_shared;
  v_warehouse := v_warehouse || jsonb_build_object(
    'namedForAfterPrivate', jsonb_build_object(
      'quoteOnly', pg_temp.n_as(v_quote_u, format(
        'select count(*) from public.parts_contact_names(array[%L]::uuid[])', v_wh_shared)),
      'readerOnly', pg_temp.n_as(v_read_u, format(
        'select count(*) from public.parts_contact_names(array[%L]::uuid[])', v_wh_shared))),
    'updateNotesAfterPrivate', pg_temp.as_user(v_owner, format(
      'update public.part_quotes set notes = %L where id = %L', 'otra nota', v_q_draft)));

  -- Borrar la empresa no se frena: la bodega de la cotización queda sin elegir.
  delete from public.contact_companies where id = v_wh_shared;
  v_warehouse := v_warehouse || jsonb_build_object(
    'afterCompanyDelete', (select warehouse_company_id::text from public.part_quotes where id = v_q_draft));
  v_out := v_out || jsonb_build_object('warehouse', v_warehouse);

  -- Borrar un borrador se lleva sus líneas.
  perform pg_temp.n_as(v_owner, format(
    'with d as (delete from public.part_quotes where id = %L returning 1) select count(*) from d', v_q_draft));
  v_direct := v_direct || jsonb_build_object(
    'deleteDraftCascades', jsonb_build_object(
      'quotes', (select count(*) from public.part_quotes where id = v_q_draft),
      'lines',  (select count(*) from public.part_quote_lines where quote_id = v_q_draft)));

  -- Un proyecto con cotizaciones no se borra.
  update public.part_projects set closed_at = null where id = v_project_closed;
  v_q_tmp := (pg_temp.call_as(v_owner, format(
    'select to_jsonb(public.create_part_quote(%L))', v_project_closed)) -> 'value' #>> '{}')::uuid;
  v_direct := v_direct || jsonb_build_object(
    'deleteProjectWithQuotes', pg_temp.as_user(v_owner, format(
      'select public.delete_part_project(%L)', v_project_closed)));
  v_out := v_out || jsonb_build_object('direct', v_direct);

  -- ── QUIÉN LEE Y QUIÉN ESCRIBE ───────────────────────────────────────────────
  for v_actor in
    select * from (values
      ('owner',            v_owner),
      ('admin',            v_admin),
      ('quoteOnly',        v_quote_u),
      ('costOnly',         v_cost_u),
      ('readerOnly',       v_read_u),
      ('projectWriteOnly', v_pw_u)
    ) a(name, uid)
  loop
    v_actors := v_actors || jsonb_build_object(v_actor.name, jsonb_build_object(
      'readQuotes',    pg_temp.n_as(v_actor.uid, 'select count(*) from public.part_quotes'),
      'readLines',     pg_temp.n_as(v_actor.uid, 'select count(*) from public.part_quote_lines'),
      'readSettings',  pg_temp.n_as(v_actor.uid, 'select count(*) from public.part_quote_settings'),
      'readBrackets',  pg_temp.n_as(v_actor.uid, 'select count(*) from public.part_logistics_brackets'),
      'readBoxes',     pg_temp.n_as(v_actor.uid, 'select count(*) from public.part_type_box_rates'),
      'readSizes',     pg_temp.n_as(v_actor.uid, 'select count(*) from public.part_box_sizes'),
      'readPartTypes', pg_temp.n_as(v_actor.uid, format(
        'select count(*) from public.part_types where id in (%L, %L)', v_type_a, v_type_b))));
  end loop;
  v_out := v_out || jsonb_build_object('actors', v_actors);

  -- Quién crea una cotización y quién escribe una línea (en un borrador que existe).
  v_q_draft := (pg_temp.call_as(v_owner, format(
    'select to_jsonb(public.create_part_quote(%L))', v_project_empty)) -> 'value' #>> '{}')::uuid;
  for v_actor in
    select * from (values
      ('quoteOnly',  v_quote_u),
      ('costOnly',   v_cost_u),
      ('readerOnly', v_read_u)
    ) a(name, uid)
  loop
    v_writers := v_writers || jsonb_build_object(v_actor.name, jsonb_build_object(
      'createQuote', pg_temp.outcome(pg_temp.call_as(v_actor.uid, format(
        'select to_jsonb(public.create_part_quote(%L))', v_project_empty))),
      'insertLine', pg_temp.as_user(v_actor.uid, format(
        'insert into public.part_quote_lines (quote_id, block, description, cost) values (%L, %L, %L, 1)',
        v_q_draft, 'import', 'Sonda B10 escritor'))));
  end loop;
  v_out := v_out || jsonb_build_object('writers', v_writers);

  insert into _sonda_b10 (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_b10;

rollback;
`
}

export function parsePartQuotesProbe(raw: string): PartQuotesProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de las cotizaciones de repuestos (B10) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as PartQuotesProbeSnapshot
}
