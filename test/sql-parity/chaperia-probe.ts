import fs from 'node:fs'
import path from 'node:path'

/**
 * Sonda de COMPORTAMIENTO de la chapería (paso 2 de «chapería, llegadas y vencimientos»,
 * docs/DECISIONES.md, 2026-10-08): `vehicle_bodywork`, `vehicle_payments.purpose`, la clave
 * `logistics.bodywork.write`, `set_vehicle_bodywork`, la definición única de «pagado»
 * (`_vehicle_bodywork_truth`, con la conversión por el dólar paralelo de la app) y quién ve los
 * montos (`vehicle_bodywork_status`). Hermana de `llegadas-reales-probe.ts`: corre dentro de un
 * `BEGIN … ROLLBACK` desde `pnpm gen:sql-snapshot`, llamando como cada actor con `set local role`
 * (lo que hace PostgREST). Al snapshot llegan SQLSTATE, mensajes, montos y booleanos; ningún uuid
 * ni fecha.
 *
 * LOS ACTORES. owner, admin (los dos con la clave y `logistics.read.all`); `advLead` (un asesor que
 * ve el lead del vehículo: lee sus pagos); `advOwn` (otro asesor que REGISTRÓ un vehículo pero no ve
 * su lead: ve la logística y no los pagos); `advNone` (un tercero, sin acceso); anon.
 *
 * LOS VEHÍCULOS. `vUsd` (presupuesto USD, la lista de casos de «pagado» paso a paso), `vBob`
 * (presupuesto BOB), `vOwn` (de `advOwn`, lead que no ve), `vMixed` (un pago de un lead que el asesor
 * no ve), `vEdit` (la RPC: alta, PT409, auditoría, taller borrado), `vTrash` (a la papelera).
 *
 * «Los pagos de producción quedan en 'vehicle'» se prueba con el TEXTO de la migración: se quita la
 * columna, se insertan dos pagos «de antes» y se corre el mismo `ALTER TABLE … ADD COLUMN` que la
 * migración (leído del archivo): los dos quedan en 'vehicle' sin un UPDATE.
 */

export interface ChapOutcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
}

/** Lo que devuelve `_vehicle_bodywork_truth`, sin los leads. */
export interface ChapTruth {
  budgetAmount: number | null
  budgetCurrency: string | null
  paid: number | null
  pct: number | null
  rate: number | null
  convertedCount: number
  convertedSource: number
  unconvertedCount: number
  unconvertedSource: number
}

/** Una fila de `vehicle_bodywork_status` como la ve un actor (`null` = no le llega la fila). */
export interface ChapStatusView {
  outcome: ChapOutcome
  row: {
    hasRow: boolean
    budgetAmount: number | null
    budgetCurrency: string | null
    shopName: string | null
    shopPhone: string | null
    canReadAmounts: boolean
    paid: number | null
    pct: number | null
    convertedCount: number | null
    unconvertedCount: number | null
    /** Paso 3b: los umbrales de la fase actual y de las que siguen (ninguno en esta sonda). */
    thresholds: unknown[]
  } | null
}

export interface ChaperiaProbeSnapshot {
  // ── La tabla y la columna ────────────────────────────────────────────────
  columns: Record<
    string,
    { type: string; nullable: boolean; default: string | null }
  >
  purposeColumn: { type: string; nullable: boolean; default: string | null }
  /** Los dos pagos «de antes», tras el ADD COLUMN de la migración. */
  preexistingPaymentsPurpose: string[]
  /** Un pago insertado sin decir el propósito. */
  insertWithoutPurpose: string
  purposeOutsideList: ChapOutcome
  /** authenticated sólo lee la tabla: escribir directo da 42501 (sin GRANT). */
  directInsert: ChapOutcome
  directUpdate: ChapOutcome
  /** La clave y a quién se sembró (por roles.key). */
  keyRoles: string[]

  // ── «Pagado»: cada caso, de a uno (vUsd, presupuesto USD 1000) ───────────
  steps: Array<{ step: string; paid: number | null; pct: number | null }>
  vUsdFinal: ChapTruth
  vBob: ChapTruth
  /** Sin fila / presupuesto NULL / presupuesto 0. */
  noRow: ChapTruth
  budgetNull: ChapTruth
  budgetZero: ChapTruth

  // ── El tipo de cambio ────────────────────────────────────────────────────
  /** _app_bob_per_usd() con la tasa del seed, con 0, con -1 y con NULL. */
  rateRead: {
    seed: number | null
    zero: number | null
    negative: number | null
    nullValue: number | null
  }
  rateZero: { vUsd: ChapTruth; vBob: ChapTruth }
  rateNull: { vUsd: ChapTruth }
  /** Cambiar quote_blue_dollar: el vehículo con un pago cruzado se mueve, el de pagos nativos no. */
  rateChange: {
    crossedBefore: number | null
    crossedAfter: number | null
    nativeBefore: number | null
    nativeAfter: number | null
  }
  /** Cambiar quote_exchange_mode_usa no mueve nada. */
  modeChange: {
    crossedBefore: number | null
    crossedAfter: number | null
    modeBefore: string
    modeAfter: string
  }

  // ── La RPC ───────────────────────────────────────────────────────────────
  rpc: {
    firstWrite: ChapOutcome
    firstWriteAudit: { oldData: unknown; newData: unknown } | null
    firstWriteExpectingARow: ChapOutcome
    staleExpected: ChapOutcome
    noChange: ChapOutcome
    noChangeWroteNothing: boolean
    currencyChange: ChapOutcome
    currencyChangeAudit: {
      oldCurrency: string | null
      newCurrency: string | null
    } | null
    currencyChangeRecalculates: {
      pctBefore: number | null
      pctAfter: number | null
    }
    notATaller: ChapOutcome
    unknownCompany: ChapOutcome
    badCurrency: ChapOutcome
    lowercaseCurrency: ChapOutcome
    negativeBudget: ChapOutcome
    tooLongNotes: ChapOutcome
    emptyNotesStoredNull: boolean
    noKey: ChapOutcome
    withKeyForeignVehicle: ChapOutcome
    withKeyOwnVehicle: ChapOutcome
    trashedVehicle: ChapOutcome
    trashedVehicleStatusRows: number
    anon: ChapOutcome
    /** Un taller sin teléfono se guarda igual. */
    shopWithoutPhone: ChapOutcome
    /** Lo que ve el dueño con ese taller guardado: nombre y teléfono NULL. */
    shopWithoutPhoneStatus: ChapStatusView
    /** Borrar el taller en Contactos: la fila queda con el chapista NULL, sin error. */
    shopDeleted: ChapOutcome
    shopIdAfterDelete: string | null
  }

  // ── Quién ve qué ─────────────────────────────────────────────────────────
  status: {
    owner: ChapStatusView
    admin: ChapStatusView
    advLead: ChapStatusView
    advOwn: ChapStatusView
    advNone: ChapStatusView
    anon: ChapStatusView
    /** advLead con un pago de un lead que no ve: sin cifras. */
    advLeadMixed: ChapStatusView
    /** Sin fila de chapería: la fila llega igual, con has_row = false. */
    ownerNoRow: ChapStatusView
  }
  shopOptions: {
    owner: ChapOutcome & { names: string[] }
    advisor: ChapOutcome
    anon: ChapOutcome
  }
  /** _vehicle_bodywork_truth y _app_bob_per_usd no se ejecutan desde la API. */
  internalsFromApi: { truth: ChapOutcome; rate: ChapOutcome }
}

const MIGRATION = path.resolve(
  import.meta.dirname,
  '../../supabase/migrations/20261008120000_chaperia.sql',
)

/** El `ALTER TABLE … ADD COLUMN purpose …;` tal cual lo escribe la migración. */
export function purposeAddColumnStatement(): string {
  const sql = fs.readFileSync(MIGRATION, 'utf8')
  const m = sql.match(
    /ALTER TABLE public\.vehicle_payments\s+ADD COLUMN purpose[^;]*;/,
  )
  if (!m) {
    throw new Error(
      'La sonda de chapería no encontró el ADD COLUMN purpose en la migración.',
    )
  }
  return m[0]
}

export function chaperiaProbeSql(): string {
  const addColumn = purposeAddColumnStatement()
  return `
begin;

create temp table _sonda_chap (payload jsonb) on commit drop;

-- Corre p_sql como p_uid (authenticated; NULL = anon). Sin p_keep lo deshace. Devuelve {sqlstate, message}.
create function pg_temp.as_user(p_uid uuid, p_sql text, p_keep boolean default false) returns jsonb
language plpgsql as $f$
declare
  v_state text;
  v_msg   text;
begin
  begin
    if p_uid is null then
      perform set_config('request.jwt.claims', '{"role":"anon"}', true);
      execute 'set local role anon';
    else
      perform set_config('request.jwt.claims',
        jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
      execute 'set local role authenticated';
    end if;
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

create function pg_temp.must(p_uid uuid, p_sql text) returns void
language plpgsql as $f$
declare
  v_res jsonb := pg_temp.as_user(p_uid, p_sql, true);
begin
  if v_res->>'sqlstate' is not null then
    raise exception 'Fixture de la sonda de chapería falló (%): % — %', p_sql, v_res->>'sqlstate', v_res->>'message';
  end if;
end
$f$;

-- _vehicle_bodywork_truth de un vehículo (como postgres), sin los leads.
create function pg_temp.truth(p_vehicle uuid) returns jsonb
language sql as $f$
  select jsonb_build_object(
    'budgetAmount', t.budget_amount, 'budgetCurrency', t.budget_currency,
    'paid', round(t.paid_amount, 2), 'pct', round(t.paid_pct, 2), 'rate', t.bob_per_usd,
    'convertedCount', t.converted_count, 'convertedSource', t.converted_source_amount,
    'unconvertedCount', t.unconverted_count, 'unconvertedSource', t.unconverted_source_amount)
    from public._vehicle_bodywork_truth(p_vehicle) t
$f$;

-- vehicle_bodywork_status de UN vehículo como lo ve un actor.
create function pg_temp.status_as(p_uid uuid, p_vehicle uuid) returns jsonb
language plpgsql as $f$
declare
  v_row   jsonb;
  v_state text;
  v_msg   text;
begin
  begin
    if p_uid is null then
      perform set_config('request.jwt.claims', '{"role":"anon"}', true);
      execute 'set local role anon';
    else
      perform set_config('request.jwt.claims',
        jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
      execute 'set local role authenticated';
    end if;
    select jsonb_build_object(
             'hasRow', s.has_row, 'budgetAmount', s.budget_amount, 'budgetCurrency', s.budget_currency,
             'shopName', s.shop_name, 'shopPhone', s.shop_phone, 'canReadAmounts', s.can_read_amounts,
             'paid', s.paid_amount, 'pct', s.paid_pct, 'convertedCount', s.converted_count,
             'unconvertedCount', s.unconverted_count, 'thresholds', s.thresholds)
      into v_row
      from public.vehicle_bodywork_status(array[p_vehicle]) s;
  exception when others then
    v_state := sqlstate;
    v_msg   := sqlerrm;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return jsonb_build_object('outcome', jsonb_build_object('sqlstate', v_state, 'message', v_msg), 'row', v_row);
end
$f$;

do $sonda$
declare
  v_tag      constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 10);
  v_owner    uuid;
  v_admin    uuid;
  v_adv_lead uuid;
  v_adv_own  uuid;
  v_adv_none uuid;
  v_lead     uuid;
  v_lead2    uuid;
  v_lead_own uuid;
  v_taller_cat uuid;
  v_shop     uuid;
  v_shop2    uuid;
  v_carrier  uuid;
  v_role     uuid;
  v_usd      uuid;
  v_bob      uuid;
  v_own      uuid;
  v_mixed    uuid;
  v_edit     uuid;
  v_trash    uuid;
  v_norow    uuid;
  v_nat      uuid;
  v_batch    uuid;
  v_seed_rate numeric;
  v_mode     text;
  v_exp      timestamptz;
  v_n        integer;
  v_out      jsonb := '{}'::jsonb;
  v_steps    jsonb := '[]'::jsonb;
  v_rpc      jsonb := '{}'::jsonb;
  v_status   jsonb := '{}'::jsonb;
  v_t        jsonb;
  v_t2       jsonb;
  v_a        jsonb;
  v_res      jsonb;
  v_names    jsonb;
begin
  select id into v_owner from public.profiles where role = 'owner' and is_active and not is_blocked order by id limit 1;
  select id into v_admin from public.profiles where role = 'admin' and is_active and not is_blocked order by id limit 1;
  select id into v_adv_lead from public.profiles where role = 'advisor' and is_active and not is_blocked order by id limit 1;
  select id into v_adv_own from public.profiles where role = 'advisor' and is_active and not is_blocked and id <> v_adv_lead order by id limit 1;
  select id into v_adv_none from public.profiles where role = 'advisor' and is_active and not is_blocked and id not in (v_adv_lead, v_adv_own) order by id limit 1;
  if v_owner is null or v_admin is null or v_adv_none is null then
    raise exception 'La sonda de chapería necesita en el seed un owner, un admin y tres asesores activos.';
  end if;
  v_seed_rate := (select quote_blue_dollar from public.app_settings where id = 1);

  -- ── La tabla y la columna ────────────────────────────────────────────────
  select jsonb_object_agg(column_name, jsonb_build_object('type', data_type, 'nullable', is_nullable = 'YES', 'default', column_default))
    into v_t
    from information_schema.columns
   where table_schema = 'public' and table_name = 'vehicle_bodywork';
  v_out := v_out || jsonb_build_object('columns', v_t);
  select jsonb_build_object('type', data_type, 'nullable', is_nullable = 'YES', 'default', column_default)
    into v_t
    from information_schema.columns
   where table_schema = 'public' and table_name = 'vehicle_payments' and column_name = 'purpose';
  v_out := v_out || jsonb_build_object('purposeColumn', v_t);
  v_out := v_out || jsonb_build_object('keyRoles', (
    select coalesce(jsonb_agg(r.key order by r.key), '[]'::jsonb)
      from public.role_permissions rp join public.roles r on r.id = rp.role_id
     where rp.permission_key = 'logistics.bodywork.write'));

  -- ── Fixture ──────────────────────────────────────────────────────────────
  -- Los leads: uno de advLead, otro de advNone (el «otro lead» de un pago mixto), otro de advNone
  -- para el vehículo que advOwn registró (advOwn ve la logística por created_by, no el lead).
  insert into public.leads (full_name, primary_phone, type, created_by)
  values ('Sonda chapería lead ' || v_tag, '+591 6' || lpad(floor(random() * 1e7)::text, 7, '0'), 'lead', v_adv_lead) returning id into v_lead;
  insert into public.leads (full_name, primary_phone, type, created_by)
  values ('Sonda chapería lead dos ' || v_tag, '+591 6' || lpad(floor(random() * 1e7)::text, 7, '0'), 'lead', v_adv_none) returning id into v_lead2;
  insert into public.leads (full_name, primary_phone, type, created_by)
  values ('Sonda chapería lead tres ' || v_tag, '+591 6' || lpad(floor(random() * 1e7)::text, 7, '0'), 'lead', v_adv_none) returning id into v_lead_own;

  select id into v_taller_cat from public.contact_categories where purpose_key = 'taller' order by sort_order limit 1;
  if v_taller_cat is null then
    raise exception 'La sonda de chapería necesita en el seed una categoría de Contactos marcada como taller.';
  end if;
  insert into public.contact_companies (name, phone, visibility, owner_id)
  values ('Sonda Taller ' || v_tag, '+591 70000001', 'shared', v_owner) returning id into v_shop;
  insert into public.contact_company_categories (company_id, category_id) values (v_shop, v_taller_cat);
  insert into public.contact_companies (name, visibility, owner_id)
  values ('Sonda Taller sin teléfono ' || v_tag, 'shared', v_owner) returning id into v_shop2;
  insert into public.contact_company_categories (company_id, category_id) values (v_shop2, v_taller_cat);
  insert into public.contact_companies (name, visibility, owner_id)
  values ('Sonda Naviera ' || v_tag, 'shared', v_owner) returning id into v_carrier;

  insert into public.vehicles (lot, name, created_by, current_lead_id) values ('SONDACH1' || v_tag, 'Sonda chapería USD', v_owner, v_lead) returning id into v_usd;
  insert into public.vehicles (lot, name, created_by, current_lead_id) values ('SONDACH2' || v_tag, 'Sonda chapería BOB', v_owner, v_lead) returning id into v_bob;
  insert into public.vehicles (lot, name, created_by, current_lead_id) values ('SONDACH3' || v_tag, 'Sonda chapería propia', v_adv_own, v_lead_own) returning id into v_own;
  insert into public.vehicles (lot, name, created_by, current_lead_id) values ('SONDACH4' || v_tag, 'Sonda chapería mixta', v_owner, v_lead) returning id into v_mixed;
  insert into public.vehicles (lot, name, created_by) values ('SONDACH5' || v_tag, 'Sonda chapería edición', v_owner) returning id into v_edit;
  insert into public.vehicles (lot, name, created_by) values ('SONDACH6' || v_tag, 'Sonda chapería papelera', v_owner) returning id into v_trash;
  insert into public.vehicles (lot, name, created_by, current_lead_id) values ('SONDACH7' || v_tag, 'Sonda chapería sin fila', v_owner, v_lead) returning id into v_norow;
  insert into public.vehicles (lot, name, created_by, current_lead_id) values ('SONDACH8' || v_tag, 'Sonda chapería nativa', v_owner, v_lead) returning id into v_nat;

  -- ── Escribir directo: authenticated sólo lee ─────────────────────────────
  v_out := v_out || jsonb_build_object('directInsert', pg_temp.as_user(v_owner, format(
    'insert into public.vehicle_bodywork (vehicle_id, budget_amount) values (%L, 1)', v_edit)));

  -- ── La RPC: alta, auditoría, PT409, sin cambio ───────────────────────────
  v_rpc := v_rpc || jsonb_build_object('firstWriteExpectingARow', pg_temp.as_user(v_owner, format(
    'select public.set_vehicle_bodywork(%L, 500, %L, %L, %L, now())', v_edit, 'USD', v_shop, 'nota')));
  v_rpc := v_rpc || jsonb_build_object('firstWrite', pg_temp.as_user(v_owner, format(
    'select public.set_vehicle_bodywork(%L, 500, %L, %L, %L, null)', v_edit, 'USD', v_shop, 'nota'), true));
  v_rpc := v_rpc || jsonb_build_object('firstWriteAudit', (
    select jsonb_build_object('oldData', a.old_data, 'newData', a.new_data - 'shop_company_id' || jsonb_build_object('shop_name', replace(a.new_data->>'shop_name', v_tag, 'TAG')))
      from public.audit_logs a
     where a.target_table = 'vehicle_bodywork' and a.target_id = v_edit
     order by a.created_at desc limit 1));
  select updated_at into v_exp from public.vehicle_bodywork where vehicle_id = v_edit;

  -- updated_at viejo: lo que tiene la otra pestaña.
  v_rpc := v_rpc || jsonb_build_object('staleExpected', pg_temp.as_user(v_owner, format(
    'select public.set_vehicle_bodywork(%L, 600, %L, %L, %L, %L)', v_edit, 'USD', v_shop, 'nota', v_exp - interval '1 second')));
  select count(*) into v_n from public.audit_logs where target_table = 'vehicle_bodywork' and target_id = v_edit;
  v_rpc := v_rpc || jsonb_build_object('noChange', pg_temp.as_user(v_owner, format(
    'select public.set_vehicle_bodywork(%L, 500, %L, %L, %L, %L)', v_edit, 'USD', v_shop, '  nota  ', v_exp), true));
  v_rpc := v_rpc || jsonb_build_object('noChangeWroteNothing',
    (select count(*) from public.audit_logs where target_table = 'vehicle_bodywork' and target_id = v_edit) = v_n
    and (select updated_at from public.vehicle_bodywork where vehicle_id = v_edit) = v_exp);

  v_rpc := v_rpc || jsonb_build_object(
    'notATaller', pg_temp.as_user(v_owner, format(
      'select public.set_vehicle_bodywork(%L, 500, %L, %L, null, %L)', v_edit, 'USD', v_carrier, v_exp)),
    'unknownCompany', pg_temp.as_user(v_owner, format(
      'select public.set_vehicle_bodywork(%L, 500, %L, %L, null, %L)', v_edit, 'USD', gen_random_uuid(), v_exp)),
    'badCurrency', pg_temp.as_user(v_owner, format(
      'select public.set_vehicle_bodywork(%L, 500, %L, null, null, %L)', v_edit, 'EUR', v_exp)),
    'lowercaseCurrency', pg_temp.as_user(v_owner, format(
      'select public.set_vehicle_bodywork(%L, 500, %L, null, null, %L)', v_edit, 'usd', v_exp)),
    'negativeBudget', pg_temp.as_user(v_owner, format(
      'select public.set_vehicle_bodywork(%L, -1, %L, null, null, %L)', v_edit, 'USD', v_exp)),
    'tooLongNotes', pg_temp.as_user(v_owner, format(
      'select public.set_vehicle_bodywork(%L, 500, %L, null, %L, %L)', v_edit, 'USD', repeat('x', 2001), v_exp)),
    'noKey', pg_temp.as_user(v_adv_lead, format(
      'select public.set_vehicle_bodywork(%L, 500, %L, null, null, null)', v_usd, 'USD')),
    'anon', pg_temp.as_user(null, format(
      'select public.set_vehicle_bodywork(%L, 500, %L, null, null, null)', v_usd, 'USD')),
    'shopWithoutPhone', pg_temp.as_user(v_owner, format(
      'select public.set_vehicle_bodywork(%L, 500, %L, %L, %L, %L)', v_edit, 'USD', v_shop2, 'nota', v_exp), true));
  select updated_at into v_exp from public.vehicle_bodywork where vehicle_id = v_edit;

  v_rpc := v_rpc || jsonb_build_object('shopWithoutPhoneStatus', pg_temp.status_as(v_owner, v_edit));

  -- Notas en blanco: se guardan NULL.
  perform pg_temp.must(v_owner, format(
    'select public.set_vehicle_bodywork(%L, 500, %L, %L, %L, %L)', v_edit, 'USD', v_shop2, '   ', v_exp));
  v_rpc := v_rpc || jsonb_build_object('emptyNotesStoredNull',
    (select notes is null from public.vehicle_bodywork where vehicle_id = v_edit));

  -- Con la clave (un rol adicional, como lo crearía el dueño) pero sin ver la logística del vehículo.
  insert into public.roles (key, name) values ('sonda_chap_' || v_tag, 'Sonda chapería ' || v_tag) returning id into v_role;
  insert into public.role_permissions (role_id, permission_key) values (v_role, 'logistics.bodywork.write');
  insert into public.user_roles (user_id, role_id) values (v_adv_own, v_role);
  v_rpc := v_rpc || jsonb_build_object(
    'withKeyForeignVehicle', pg_temp.as_user(v_adv_own, format(
      'select public.set_vehicle_bodywork(%L, 500, %L, null, null, null)', v_usd, 'USD')),
    'withKeyOwnVehicle', pg_temp.as_user(v_adv_own, format(
      'select public.set_vehicle_bodywork(%L, 500, %L, null, null, null)', v_own, 'USD')));
  delete from public.user_roles where user_id = v_adv_own and role_id = v_role;

  -- La papelera: ni se escribe ni se ve.
  perform pg_temp.must(v_owner, format(
    'select public.set_vehicle_bodywork(%L, 100, %L, null, null, null)', v_trash, 'USD'));
  insert into public.trash_batches (kind, note, created_by, purge_after)
  values ('single', 'sonda de test/sql-parity/chaperia-probe.ts', v_owner, now() + interval '30 days')
  returning id into v_batch;
  update public.vehicles
     set deleted_at = now(), deleted_by = v_owner, trash_batch_id = v_batch
   where id = v_trash;
  v_rpc := v_rpc || jsonb_build_object('trashedVehicle', pg_temp.as_user(v_owner, format(
    'select public.set_vehicle_bodywork(%L, 200, %L, null, null, %L)', v_trash, 'USD',
    (select updated_at from public.vehicle_bodywork where vehicle_id = v_trash))));
  v_res := pg_temp.status_as(v_owner, v_trash);
  v_rpc := v_rpc || jsonb_build_object('trashedVehicleStatusRows', case when v_res->'row' = 'null'::jsonb or v_res->'row' is null then 0 else 1 end);

  -- Se borra el taller en Contactos: el chapista queda NULL, sin error.
  perform pg_temp.must(v_owner, format(
    'select public.set_vehicle_bodywork(%L, 500, %L, %L, null, %L)', v_edit, 'USD', v_shop,
    (select updated_at from public.vehicle_bodywork where vehicle_id = v_edit)));
  begin
    delete from public.contact_company_categories where company_id = v_shop;
    delete from public.contact_companies where id = v_shop;
    v_rpc := v_rpc || jsonb_build_object('shopDeleted', jsonb_build_object('sqlstate', null, 'message', null));
  exception when others then
    v_rpc := v_rpc || jsonb_build_object('shopDeleted', jsonb_build_object('sqlstate', sqlstate, 'message', sqlerrm));
  end;
  v_rpc := v_rpc || jsonb_build_object('shopIdAfterDelete',
    (select shop_company_id::text from public.vehicle_bodywork where vehicle_id = v_edit));
  -- Un taller nuevo para lo que sigue.
  insert into public.contact_companies (name, phone, visibility, owner_id)
  values ('Sonda Taller ' || v_tag, '+591 70000001', 'shared', v_owner) returning id into v_shop;
  insert into public.contact_company_categories (company_id, category_id) values (v_shop, v_taller_cat);

  -- ── «Pagado», caso por caso (vUsd: presupuesto USD 1000) ─────────────────
  perform pg_temp.must(v_owner, format(
    'select public.set_vehicle_bodywork(%L, 1000, %L, %L, null, null)', v_usd, 'USD', v_shop));

  -- Un pago se inserta como postgres (la sonda no mide la RLS de pagos, mide la definición).
  insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by, purpose)
  values (v_usd, v_lead, 'chapería confirmado', 200, true, v_owner, 'bodywork');
  v_t := pg_temp.truth(v_usd);
  v_steps := v_steps || jsonb_build_object('step', 'confirmado, sin devolución, vivo, USD 200: cuenta', 'paid', v_t->'paid', 'pct', v_t->'pct');

  insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by, purpose)
  values (v_usd, v_lead, 'chapería sin confirmar', 100, false, v_owner, 'bodywork');
  v_t := pg_temp.truth(v_usd);
  v_steps := v_steps || jsonb_build_object('step', 'sin confirmar, USD 100: no cuenta', 'paid', v_t->'paid', 'pct', v_t->'pct');

  insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by, purpose, refund_status)
  values (v_usd, v_lead, 'chapería partial', 100, true, v_owner, 'bodywork', 'partial'),
         (v_usd, v_lead, 'chapería pending', 100, true, v_owner, 'bodywork', 'pending'),
         (v_usd, v_lead, 'chapería forfeited', 100, true, v_owner, 'bodywork', 'forfeited'),
         (v_usd, v_lead, 'chapería refunded', 100, true, v_owner, 'bodywork', 'refunded');
  v_t := pg_temp.truth(v_usd);
  v_steps := v_steps || jsonb_build_object('step', 'partial, pending, forfeited y refunded, USD 100 cada uno: no cuentan', 'paid', v_t->'paid', 'pct', v_t->'pct');

  insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by, purpose, deleted_at)
  values (v_usd, v_lead, 'chapería borrado', 100, true, v_owner, 'bodywork', now());
  v_t := pg_temp.truth(v_usd);
  v_steps := v_steps || jsonb_build_object('step', 'borrado, USD 100: no cuenta', 'paid', v_t->'paid', 'pct', v_t->'pct');

  insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by)
  values (v_usd, v_lead, 'reserva', 5000, true, v_owner),
         (v_usd, v_lead, 'cuota 1', 1000, true, v_owner);
  v_t := pg_temp.truth(v_usd);
  v_steps := v_steps || jsonb_build_object('step', 'reserva y cuota del mismo vehículo (purpose vehicle): no cuentan', 'paid', v_t->'paid', 'pct', v_t->'pct');

  insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_bob, is_confirmed, created_by, purpose)
  values (v_usd, v_lead, 'chapería sólo BOB', 1200, true, v_owner, 'bodywork');
  v_t := pg_temp.truth(v_usd);
  v_steps := v_steps || jsonb_build_object('step', 'sólo BOB 1200 contra presupuesto USD: se convierte con la tasa', 'paid', v_t->'paid', 'pct', v_t->'pct');

  insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, amount_bob, is_confirmed, created_by, purpose)
  values (v_usd, v_lead, 'chapería con las dos', 50, 9999, true, v_owner, 'bodywork');
  v_t := pg_temp.truth(v_usd);
  v_steps := v_steps || jsonb_build_object('step', 'USD 50 y BOB 9999 en el mismo pago: usa sólo USD', 'paid', v_t->'paid', 'pct', v_t->'pct');
  v_out := v_out || jsonb_build_object('steps', v_steps, 'vUsdFinal', pg_temp.truth(v_usd));

  -- vBob: presupuesto BOB 12000, un pago sólo USD (se convierte multiplicando) y uno BOB (tal cual).
  perform pg_temp.must(v_owner, format(
    'select public.set_vehicle_bodywork(%L, 12000, %L, null, null, null)', v_bob, 'BOB'));
  insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by, purpose)
  values (v_bob, v_lead, 'chapería sólo USD', 100, true, v_owner, 'bodywork');
  insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_bob, is_confirmed, created_by, purpose)
  values (v_bob, v_lead, 'chapería BOB', 600, true, v_owner, 'bodywork');
  v_out := v_out || jsonb_build_object('vBob', pg_temp.truth(v_bob));

  -- vNat: presupuesto USD y un solo pago USD (nativo), para comparar con el cruzado.
  perform pg_temp.must(v_owner, format(
    'select public.set_vehicle_bodywork(%L, 1000, %L, null, null, null)', v_nat, 'USD'));
  insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by, purpose)
  values (v_nat, v_lead, 'chapería USD', 250, true, v_owner, 'bodywork');

  -- Sin fila / presupuesto NULL / presupuesto 0.
  v_out := v_out || jsonb_build_object('noRow', pg_temp.truth(v_norow));
  perform pg_temp.must(v_owner, format(
    'select public.set_vehicle_bodywork(%L, null, %L, null, null, null)', v_mixed, 'USD'));
  insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by, purpose)
  values (v_mixed, v_lead, 'chapería', 100, true, v_owner, 'bodywork');
  v_out := v_out || jsonb_build_object('budgetNull', pg_temp.truth(v_mixed));
  perform pg_temp.must(v_owner, format(
    'select public.set_vehicle_bodywork(%L, 0, %L, null, null, %L)', v_mixed, 'USD',
    (select updated_at from public.vehicle_bodywork where vehicle_id = v_mixed)));
  v_out := v_out || jsonb_build_object('budgetZero', pg_temp.truth(v_mixed));

  -- ── El tipo de cambio ────────────────────────────────────────────────────
  update public.app_settings set quote_blue_dollar = 0 where id = 1;
  v_a := jsonb_build_object('seed', v_seed_rate, 'zero', public._app_bob_per_usd());
  v_out := v_out || jsonb_build_object('rateZero', jsonb_build_object('vUsd', pg_temp.truth(v_usd), 'vBob', pg_temp.truth(v_bob)));
  update public.app_settings set quote_blue_dollar = -1 where id = 1;
  v_a := v_a || jsonb_build_object('negative', public._app_bob_per_usd());
  -- La columna es NOT NULL; para probar la rama NULL se le quita la restricción dentro de esta
  -- transacción (la sonda termina en ROLLBACK).
  alter table public.app_settings alter column quote_blue_dollar drop not null;
  update public.app_settings set quote_blue_dollar = null where id = 1;
  v_a := v_a || jsonb_build_object('nullValue', public._app_bob_per_usd());
  v_out := v_out || jsonb_build_object('rateNull', jsonb_build_object('vUsd', pg_temp.truth(v_usd)));
  update public.app_settings set quote_blue_dollar = v_seed_rate where id = 1;
  v_a := v_a || jsonb_build_object('seed', public._app_bob_per_usd());
  v_out := v_out || jsonb_build_object('rateRead', v_a);

  -- Cambia la tasa: el cruzado se mueve, el nativo no.
  v_t := pg_temp.truth(v_bob);
  v_t2 := pg_temp.truth(v_nat);
  update public.app_settings set quote_blue_dollar = 10 where id = 1;
  v_out := v_out || jsonb_build_object('rateChange', jsonb_build_object(
    'crossedBefore', v_t->'pct', 'crossedAfter', pg_temp.truth(v_bob)->'pct',
    'nativeBefore', v_t2->'pct', 'nativeAfter', pg_temp.truth(v_nat)->'pct'));
  update public.app_settings set quote_blue_dollar = v_seed_rate where id = 1;

  -- Cambia el modo del cotizador USA: nada se mueve.
  v_mode := (select quote_exchange_mode_usa from public.app_settings where id = 1);
  v_t := pg_temp.truth(v_bob);
  update public.app_settings
     set quote_exchange_mode_usa = case when v_mode = 'official' then 'blue' else 'official' end,
         quote_show_exchange_mode_official_usa = true,
         quote_show_exchange_mode_blue_usa = true
   where id = 1;
  v_out := v_out || jsonb_build_object('modeChange', jsonb_build_object(
    'crossedBefore', v_t->'pct', 'crossedAfter', pg_temp.truth(v_bob)->'pct',
    'modeBefore', v_mode, 'modeAfter', (select quote_exchange_mode_usa from public.app_settings where id = 1)));

  -- ── Cambiar la moneda del presupuesto recalcula y queda auditado ─────────
  v_t := pg_temp.truth(v_nat);
  v_rpc := v_rpc || jsonb_build_object('currencyChange', pg_temp.as_user(v_owner, format(
    'select public.set_vehicle_bodywork(%L, 1000, %L, null, null, %L)', v_nat, 'BOB',
    (select updated_at from public.vehicle_bodywork where vehicle_id = v_nat)), true));
  v_rpc := v_rpc || jsonb_build_object(
    'currencyChangeAudit', (
      select jsonb_build_object('oldCurrency', a.old_data->>'budget_currency', 'newCurrency', a.new_data->>'budget_currency')
        from public.audit_logs a
       where a.target_table = 'vehicle_bodywork' and a.target_id = v_nat
       order by a.created_at desc, a.id desc limit 1),
    'currencyChangeRecalculates', jsonb_build_object('pctBefore', v_t->'pct', 'pctAfter', pg_temp.truth(v_nat)->'pct'));

  -- ── Quién ve qué ─────────────────────────────────────────────────────────
  -- vOwn: presupuesto y un pago de su lead (que advOwn no ve).
  perform pg_temp.must(v_owner, format(
    'select public.set_vehicle_bodywork(%L, 1000, %L, %L, null, null)', v_own, 'USD', v_shop));
  insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by, purpose)
  values (v_own, v_lead_own, 'chapería', 300, true, v_owner, 'bodywork');
  -- vMixed: presupuesto 1000 y además un pago de OTRO lead (que advLead no ve).
  perform pg_temp.must(v_owner, format(
    'select public.set_vehicle_bodywork(%L, 1000, %L, null, null, %L)', v_mixed, 'USD',
    (select updated_at from public.vehicle_bodywork where vehicle_id = v_mixed)));
  insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by, purpose)
  values (v_mixed, v_lead2, 'chapería otro lead', 100, true, v_owner, 'bodywork');

  v_status := jsonb_build_object(
    'owner', pg_temp.status_as(v_owner, v_usd),
    'admin', pg_temp.status_as(v_admin, v_usd),
    'advLead', pg_temp.status_as(v_adv_lead, v_usd),
    'advOwn', pg_temp.status_as(v_adv_own, v_own),
    'advNone', pg_temp.status_as(v_adv_none, v_usd),
    'anon', pg_temp.status_as(null, v_usd),
    'advLeadMixed', pg_temp.status_as(v_adv_lead, v_mixed),
    'ownerNoRow', pg_temp.status_as(v_owner, v_norow));
  v_out := v_out || jsonb_build_object('status', v_status);

  -- El selector de talleres.
  begin
    perform set_config('request.jwt.claims', jsonb_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    select coalesce(jsonb_agg(replace(o.name, v_tag, 'TAG') order by o.name), '[]'::jsonb) into v_names
      from public.vehicle_bodywork_shop_options() o
     where o.name like 'Sonda %';
    execute 'reset role';
  exception when others then
    execute 'reset role';
    v_names := to_jsonb(sqlstate || ' ' || sqlerrm);
  end;
  perform set_config('request.jwt.claims', '', true);
  v_out := v_out || jsonb_build_object('shopOptions', jsonb_build_object(
    'owner', jsonb_build_object('sqlstate', null, 'message', null, 'names', v_names),
    'advisor', pg_temp.as_user(v_adv_lead, 'select * from public.vehicle_bodywork_shop_options()'),
    'anon', pg_temp.as_user(null, 'select * from public.vehicle_bodywork_shop_options()')));

  v_out := v_out || jsonb_build_object('internalsFromApi', jsonb_build_object(
    'truth', pg_temp.as_user(v_owner, format('select * from public._vehicle_bodywork_truth(%L)', v_usd)),
    'rate', pg_temp.as_user(v_owner, 'select public._app_bob_per_usd()')));

  -- ── Escribir directo y el CHECK del propósito ────────────────────────────
  v_out := v_out || jsonb_build_object('directUpdate', pg_temp.as_user(v_owner, format(
    'update public.vehicle_bodywork set budget_amount = 1 where vehicle_id = %L', v_usd)));
  begin
    insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, created_by, purpose)
    values (v_usd, v_lead, 'x', 1, v_owner, 'repuesto');
    v_out := v_out || jsonb_build_object('purposeOutsideList', jsonb_build_object('sqlstate', null, 'message', null));
  exception when others then
    v_out := v_out || jsonb_build_object('purposeOutsideList', jsonb_build_object('sqlstate', sqlstate, 'message', sqlerrm));
  end;
  insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, created_by)
  values (v_usd, v_lead, 'sin propósito', 1, v_owner);
  v_out := v_out || jsonb_build_object('insertWithoutPurpose',
    (select purpose from public.vehicle_payments where vehicle_id = v_usd and concept = 'sin propósito'));

  v_out := v_out || jsonb_build_object('rpc', v_rpc);

  -- Normalización: la marca del lote no entra al snapshot.
  v_out := replace(v_out::text, v_tag, 'TAG')::jsonb;
  insert into _sonda_chap (payload) values (v_out);
end
$sonda$;

-- ── Los pagos que ya existían quedan en 'vehicle' (con el ADD COLUMN de la migración) ──
do $previos$
declare
  v_owner uuid;
  v_lead  uuid;
  v_veh   uuid;
begin
  select id into v_owner from public.profiles where role = 'owner' and is_active and not is_blocked order by id limit 1;
  select id into v_lead from public.leads order by created_at limit 1;
  insert into public.vehicles (lot, name, created_by) values ('SONDACHPREV', 'Sonda chapería pagos previos', v_owner) returning id into v_veh;
  alter table public.vehicle_payments drop column purpose cascade;
  insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by)
  values (v_veh, v_lead, 'previo uno', 10, true, v_owner), (v_veh, v_lead, 'previo dos', 20, true, v_owner);
end
$previos$;

${addColumn}

update _sonda_chap set payload = payload || jsonb_build_object('preexistingPaymentsPurpose', (
  select coalesce(jsonb_agg(p.purpose order by p.concept), '[]'::jsonb)
    from public.vehicle_payments p join public.vehicles v on v.id = p.vehicle_id
   where v.lot = 'SONDACHPREV'));

select payload::text from _sonda_chap;

rollback;
`
}

export function parseChaperiaProbe(raw: string): ChaperiaProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de chapería no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as ChaperiaProbeSnapshot
}
