/**
 * Sonda de COMPORTAMIENTO de la chapería como requisito (paso 3b de «chapería, llegadas y
 * vencimientos», docs/diseno-chaperia-llegadas-vencimientos.md §2.2, §12.7; docs/DECISIONES.md,
 * 2026-10-08). Hermana de `chaperia-probe.ts` y `umbral-por-requisito-probe.ts`: corre dentro de un
 * `BEGIN … ROLLBACK` desde `pnpm gen:sql-snapshot`, llamando como cada actor con `set local role`
 * (lo que hace PostgREST). Al snapshot llegan SQLSTATE, mensajes, etiquetas, nombres de fase y
 * booleanos; ningún uuid ni fecha (la marca del lote se normaliza a `TAG`).
 *
 * LOS ACTORES. owner, admin; `advOwn` (un asesor que REGISTRÓ un vehículo pero no ve su lead: ve la
 * logística y no los pagos); `advNone` (otro asesor, sin acceso a ningún vehículo de la sonda).
 *
 * LAS FASES DE LA SONDA (nunca las del seed): «R0» (origen), «P50» (pide «Chapería pagada (umbral)»
 * con 50 %, bloqueante), «P100» (la misma clave con 100 %, bloqueante), «PBS» (pide presupuesto y
 * chapista, bloqueantes; la puede usar un asesor, para medir el oráculo del mensaje), y una cadena
 * aparte «C0 → C50» para la Bandeja y la Cadena. Transiciones: R0 → P50, R0 → P100, P50 → P100,
 * R0 → PBS, C0 → C50.
 */

export interface ChapReqOutcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
}

export interface ChapReqThreshold {
  state_name: string
  is_current: boolean
  is_blocking: boolean
  threshold_pct: number | null
  meets: boolean
}

export interface ChaperiaRequisitoProbeSnapshot {
  /** El catálogo real y la lista de claves con umbral. */
  catalogBodywork: { field_key: string; label: string }[]
  catalogSize: number
  thresholdFields: string[]
  /** La forma: el trigger del 3a con las claves reales y el alta. */
  shape: Record<string, ChapReqOutcome>
  /** El hecho (como el dueño): presupuesto 0, NULL, sin fila, chapista sin teléfono. */
  facts: Record<
    string,
    { budget: boolean; shop: boolean; paid50: boolean; paidNull: boolean }
  >
  /** El evaluador con dos argumentos (sin umbral): «Chapería pagada (umbral)» no se cumple. */
  evaluatorWithoutThreshold: boolean
  /** El caso del pedido, paso a paso, sobre vMain (presupuesto USD 2000). */
  main: {
    at30: ChapReqOutcome
    previewAt30: { to: string; message: string | null }[]
    statusAt30: ChapReqThreshold[]
    factsAt30: {
      has_budget: boolean
      has_shop: boolean
      threshold_met: Record<string, boolean>
    }
    at50: ChapReqOutcome
    stateAfter50: string
    toP100At50: ChapReqOutcome
    refund: ChapReqOutcome
    stateAfterRefund: string
    missingAfterRefund: { missing_fields: string[]; missing_docs: string[] }[]
    outOfRuleAfterRefund: { vehicle_name: string; missing_fields: string[] }[]
    toP100AfterRefund: ChapReqOutcome
    statusAfterRefund: ChapReqThreshold[]
  }
  /** Dos fases con umbrales distintos: cada una evalúa el suyo (vTwo, 60 %). */
  two: {
    fieldIsSet50: boolean
    fieldIsSet100: boolean
    toP100: ChapReqOutcome
    toP50: ChapReqOutcome
  }
  /** El presupuesto sube estando en la fase (y después baja). */
  raise: {
    entered: ChapReqOutcome
    raiseBudget: ChapReqOutcome
    raiseAudit: { old: unknown; new: unknown } | null
    outOfRuleAfterRaise: string[]
    lowerBudget: ChapReqOutcome
    outOfRuleAfterLower: string[]
    emptyBudgetInP50: ChapReqOutcome
  }
  /** El dólar paralelo cambia: el pago cruzado se mueve, el nativo no. */
  rate: {
    enteredCrossed: ChapReqOutcome
    enteredNative: ChapReqOutcome
    rateUpdate: ChapReqOutcome
    crossedOutOfRule: string[]
    nativeOutOfRule: string[]
    crossedPctBefore: number | null
    crossedPctAfter: number | null
  }
  /** H2: presupuesto y chapista protegidos; el umbral no. */
  permanence: Record<string, ChapReqOutcome>
  /** Lo que le falta a vNat después de desmarcar su pago de chapería estando en P50. */
  unmarkedOutOfRule: string[]
  /** El oráculo: sin acceso, siempre false, y el mensaje no cambia con el dato. */
  oracle: {
    noAccessFacts: { budget: boolean; shop: boolean; paid50: boolean }
    noAccessEvaluator: { budget: boolean; shop: boolean; paid50: boolean }
    noAccessMessageFull: ChapReqOutcome
    noAccessMessageEmpty: ChapReqOutcome
    ownerMessageFull: ChapReqOutcome
    noAccessReader: number
    noAccessStatus: number
    /** advOwn: ve la logística, no los pagos. */
    logisticsOnlyConfigured: { at50: boolean; at100: boolean }
    logisticsOnlyUnconfigured37: boolean
    ownerUnconfigured37: boolean
    logisticsOnlyReader: Record<string, boolean> | null
    logisticsOnlyStatus: ChapReqThreshold[]
    logisticsOnlyCanReadAmounts: boolean | null
  }
  /** «Cuántos quedarían» con el umbral del candidato. */
  impact: Record<string, unknown>
  /** La edición del %. */
  setThreshold: Record<string, unknown>
  /** La Bandeja y la Cadena con la clave real (C0 → C50, 30 %). */
  inbox: {
    name: string
    next: string | null
    missing: string[]
    blocked: boolean
  }[]
  chain: { state: string; vehicles: number; blocked: number }[]
}

export function chaperiaRequisitoProbeSql(): string {
  return `
begin;

create temp table _sonda_chreq (payload jsonb) on commit drop;

-- Corre p_sql como p_uid (authenticated). Sin p_keep lo deshace. Devuelve {sqlstate, message}.
create function pg_temp.as_user(p_uid uuid, p_sql text, p_keep boolean default false) returns jsonb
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

-- Corre p_sql (un SELECT que devuelve UN valor jsonb) como p_uid (authenticated) y lo devuelve.
create function pg_temp.json_as(p_uid uuid, p_sql text) returns jsonb
language plpgsql as $f$
declare
  v_res jsonb;
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  execute p_sql into v_res;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return v_res;
end
$f$;

create function pg_temp.must(p_uid uuid, p_sql text) returns void
language plpgsql as $f$
declare
  v_res jsonb := pg_temp.as_user(p_uid, p_sql, true);
begin
  if v_res->>'sqlstate' is not null then
    raise exception 'Fixture de la sonda de chapería como requisito falló (%): % — %', p_sql, v_res->>'sqlstate', v_res->>'message';
  end if;
end
$f$;

-- Los umbrales de vehicle_bodywork_status de un vehículo como los ve un actor, sin uuids.
create function pg_temp.thresholds_as(p_uid uuid, p_vehicle uuid) returns jsonb
language sql as $f$
  select pg_temp.json_as(p_uid, format(
    'select coalesce((select jsonb_agg(e - ''state_id'') from public.vehicle_bodywork_status(array[%L]::uuid[]) s,
                      jsonb_array_elements(s.thresholds) e), ''[]''::jsonb)', p_vehicle))
$f$;

-- Lo que le falta a un vehículo según vehicle_out_of_rule (como el dueño): las etiquetas de datos.
create function pg_temp.out_of_rule(p_uid uuid, p_vehicle uuid) returns jsonb
language sql as $f$
  select pg_temp.json_as(p_uid, format(
    'select coalesce((select jsonb_agg(f order by f) from public.vehicle_out_of_rule(null, array[%L]::uuid[], null) o,
                      unnest(o.missing_fields) f), ''[]''::jsonb)', p_vehicle))
$f$;

-- El hecho como un actor.
create function pg_temp.fact_as(p_uid uuid, p_vehicle uuid, p_key text, p_pct numeric) returns boolean
language sql as $f$
  select (pg_temp.json_as(p_uid, format('select to_jsonb(public._vehicle_bodywork_fact(%L::uuid, %L, %L::numeric))', p_vehicle, p_key, p_pct)))::text::boolean
$f$;

create function pg_temp.state_name(p_vehicle uuid) returns text
language sql as $f$
  select s.name from public.vehicles v join public.vehicle_states s on s.id = v.current_state_id where v.id = p_vehicle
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
  v_lead_own uuid;
  v_taller   uuid;
  v_shop     uuid;
  v_shop2    uuid;
  v_seed_rate numeric;
  v_r0  uuid;
  v_p50 uuid;
  v_p100 uuid;
  v_pbs uuid;
  v_c0  uuid;
  v_c50 uuid;
  v_req50  uuid;
  v_req100 uuid;
  v_reqbud uuid;
  v_main uuid;
  v_two  uuid;
  v_raise uuid;
  v_cross uuid;
  v_nat  uuid;
  v_zero uuid;
  v_null uuid;
  v_norow uuid;
  v_noph uuid;
  v_bs   uuid;
  v_bs2  uuid;
  v_empty uuid;
  v_own  uuid;
  v_ch   uuid;
  v_pay  uuid;
  v_exp  timestamptz;
  v_n    integer;
  v_out  jsonb := '{}'::jsonb;
  v_main_j jsonb := '{}'::jsonb;
  v_raise_j jsonb := '{}'::jsonb;
  v_rate_j jsonb := '{}'::jsonb;
  v_perm jsonb := '{}'::jsonb;
  v_orc  jsonb := '{}'::jsonb;
  v_set  jsonb := '{}'::jsonb;
  v_facts jsonb := '{}'::jsonb;
  v_t    jsonb;
begin
  select id into v_owner from public.profiles where role = 'owner' and is_active and not is_blocked order by id limit 1;
  select id into v_admin from public.profiles where role = 'admin' and is_active and not is_blocked order by id limit 1;
  select id into v_adv_lead from public.profiles where role = 'advisor' and is_active and not is_blocked order by id limit 1;
  select id into v_adv_own from public.profiles where role = 'advisor' and is_active and not is_blocked and id <> v_adv_lead order by id limit 1;
  select id into v_adv_none from public.profiles where role = 'advisor' and is_active and not is_blocked and id not in (v_adv_lead, v_adv_own) order by id limit 1;
  if v_owner is null or v_admin is null or v_adv_none is null then
    raise exception 'La sonda de chapería como requisito necesita en el seed un owner, un admin y tres asesores activos.';
  end if;
  v_seed_rate := (select quote_blue_dollar from public.app_settings where id = 1);

  -- ── El catálogo real ──────────────────────────────────────────────────────
  v_out := v_out || jsonb_build_object(
    'catalogBodywork', (select jsonb_agg(jsonb_build_object('field_key', c.field_key, 'label', c.label) order by c.field_key)
                          from public._vehicle_state_requirement_fields() c where c.field_key like 'bodywork.%'),
    'catalogSize', (select count(*) from public._vehicle_state_requirement_fields()),
    'thresholdFields', (select coalesce(jsonb_agg(t.field_key order by t.field_key), '[]'::jsonb)
                          from public._vehicle_state_requirement_threshold_fields() t));

  -- ── Fixture ──────────────────────────────────────────────────────────────
  insert into public.leads (full_name, primary_phone, type, created_by)
  values ('Sonda CR lead ' || v_tag, '+591 6' || lpad(floor(random() * 1e7)::text, 7, '0'), 'lead', v_adv_lead) returning id into v_lead;
  insert into public.leads (full_name, primary_phone, type, created_by)
  values ('Sonda CR lead ajeno ' || v_tag, '+591 6' || lpad(floor(random() * 1e7)::text, 7, '0'), 'lead', v_admin) returning id into v_lead_own;

  select id into v_taller from public.contact_categories where purpose_key = 'taller' order by sort_order limit 1;
  if v_taller is null then
    raise exception 'La sonda de chapería como requisito necesita una categoría de Contactos marcada como taller.';
  end if;
  insert into public.contact_companies (name, phone, visibility, owner_id)
  values ('Sonda CR Taller ' || v_tag, '+591 70000002', 'shared', v_owner) returning id into v_shop;
  insert into public.contact_company_categories (company_id, category_id) values (v_shop, v_taller);
  insert into public.contact_companies (name, visibility, owner_id)
  values ('Sonda CR Taller sin teléfono ' || v_tag, 'shared', v_owner) returning id into v_shop2;
  insert into public.contact_company_categories (company_id, category_id) values (v_shop2, v_taller);

  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase)
  values ('Sonda CR R0', '{owner,admin}', v_owner, 9980, true) returning id into v_r0;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase)
  values ('Sonda CR P50', '{owner,admin}', v_owner, 9981, true) returning id into v_p50;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase)
  values ('Sonda CR P100', '{owner,admin}', v_owner, 9982, true) returning id into v_p100;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase)
  values ('Sonda CR PBS', '{owner,admin,advisor}', v_owner, 9983, true) returning id into v_pbs;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase)
  values ('Sonda CR C0', '{owner,admin}', v_owner, 9984, true) returning id into v_c0;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase)
  values ('Sonda CR C50', '{owner,admin}', v_owner, 9985, true) returning id into v_c50;
  insert into public.vehicle_state_transitions (from_state_id, to_state_id, created_by)
  values (v_r0, v_p50, v_owner), (v_r0, v_p100, v_owner), (v_p50, v_p100, v_owner), (v_r0, v_pbs, v_owner),
         (v_c0, v_c50, v_owner);

  -- ── La forma, con las claves reales (cada intento se deshace) ────────────
  v_out := v_out || jsonb_build_object('shape', jsonb_build_object(
    'umbralEnPresupuesto', pg_temp.as_user(v_owner, format('insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking, threshold_pct, created_by) values (%L, ''field'', ''bodywork.budget'', true, 50, %L)', v_p50, v_owner)),
    'umbralEnChapista', pg_temp.as_user(v_owner, format('insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking, threshold_pct, created_by) values (%L, ''field'', ''bodywork.shop'', true, 50, %L)', v_p50, v_owner)),
    'pagadaSinUmbral', pg_temp.as_user(v_owner, format('insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking, created_by) values (%L, ''field'', ''bodywork.threshold_paid'', true, %L)', v_p50, v_owner)),
    'altaUmbralEnPresupuesto', pg_temp.as_user(v_owner, format('select public.add_state_requirement(p_state_id => %L::uuid, p_kind => ''field'', p_field_key => ''bodywork.budget'', p_threshold_pct => 50)', v_p50)),
    'altaPagadaSinUmbral', pg_temp.as_user(v_owner, format('select public.add_state_requirement(p_state_id => %L::uuid, p_kind => ''field'', p_field_key => ''bodywork.threshold_paid'')', v_p50)),
    'altaPagadaCiento10', pg_temp.as_user(v_owner, format('select public.add_state_requirement(p_state_id => %L::uuid, p_kind => ''field'', p_field_key => ''bodywork.threshold_paid'', p_threshold_pct => 110)', v_p50)),
    'altaPagada50', pg_temp.as_user(v_owner, format('select public.add_state_requirement(p_state_id => %L::uuid, p_kind => ''field'', p_field_key => ''bodywork.threshold_paid'', p_threshold_pct => 50)', v_p50)),
    'altaPresupuestoSinUmbral', pg_temp.as_user(v_owner, format('select public.add_state_requirement(p_state_id => %L::uuid, p_kind => ''field'', p_field_key => ''bodywork.budget'')', v_p50))));

  -- Los requisitos de la sonda (por el alta real, como la pantalla).
  perform pg_temp.must(v_owner, format('select public.add_state_requirement(p_state_id => %L::uuid, p_kind => ''field'', p_field_key => ''bodywork.threshold_paid'', p_is_blocking => true, p_threshold_pct => 50)', v_p50));
  perform pg_temp.must(v_owner, format('select public.add_state_requirement(p_state_id => %L::uuid, p_kind => ''field'', p_field_key => ''bodywork.threshold_paid'', p_is_blocking => true, p_threshold_pct => 100)', v_p100));
  perform pg_temp.must(v_owner, format('select public.add_state_requirement(p_state_id => %L::uuid, p_kind => ''field'', p_field_key => ''bodywork.budget'', p_is_blocking => true)', v_pbs));
  perform pg_temp.must(v_owner, format('select public.add_state_requirement(p_state_id => %L::uuid, p_kind => ''field'', p_field_key => ''bodywork.shop'', p_is_blocking => true)', v_pbs));
  perform pg_temp.must(v_owner, format('select public.add_state_requirement(p_state_id => %L::uuid, p_kind => ''field'', p_field_key => ''bodywork.threshold_paid'', p_is_blocking => true, p_threshold_pct => 50)', v_c50));
  select id into v_req50 from public.vehicle_state_requirements where state_id = v_p50;
  select id into v_req100 from public.vehicle_state_requirements where state_id = v_p100;
  select id into v_reqbud from public.vehicle_state_requirements where state_id = v_pbs and field_key = 'bodywork.budget';

  -- Los vehículos (todos del dueño, con el lead de advLead, en R0), menos vOwn (de advOwn, lead ajeno).
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id, current_lead_id)
  select format('SONDACR%s', n) || v_tag, 'Sonda CR ' || n, 'X', 'Y', v_owner, v_owner, v_r0, v_lead
    from unnest(array['main','two','raise','cross','nat','zero','null','norow','noph','bs','bs2','empty']) n;
  select id into v_main  from public.vehicles where name = 'Sonda CR main' and lot like '%' || v_tag;
  select id into v_two   from public.vehicles where name = 'Sonda CR two' and lot like '%' || v_tag;
  select id into v_raise from public.vehicles where name = 'Sonda CR raise' and lot like '%' || v_tag;
  select id into v_cross from public.vehicles where name = 'Sonda CR cross' and lot like '%' || v_tag;
  select id into v_nat   from public.vehicles where name = 'Sonda CR nat' and lot like '%' || v_tag;
  select id into v_zero  from public.vehicles where name = 'Sonda CR zero' and lot like '%' || v_tag;
  select id into v_null  from public.vehicles where name = 'Sonda CR null' and lot like '%' || v_tag;
  select id into v_norow from public.vehicles where name = 'Sonda CR norow' and lot like '%' || v_tag;
  select id into v_noph  from public.vehicles where name = 'Sonda CR noph' and lot like '%' || v_tag;
  select id into v_bs    from public.vehicles where name = 'Sonda CR bs' and lot like '%' || v_tag;
  select id into v_bs2   from public.vehicles where name = 'Sonda CR bs2' and lot like '%' || v_tag;
  select id into v_empty from public.vehicles where name = 'Sonda CR empty' and lot like '%' || v_tag;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id, current_lead_id)
  values ('SONDACROWN' || v_tag, 'Sonda CR own', 'X', 'Y', v_adv_own, v_adv_own, v_r0, v_lead_own) returning id into v_own;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id, current_lead_id)
  values ('SONDACRCH' || v_tag, 'Sonda CR cadena', 'X', 'Y', v_owner, v_owner, v_c0, v_lead) returning id into v_ch;

  insert into public.vehicle_bodywork (vehicle_id, budget_amount, budget_currency, shop_company_id) values
    (v_main, 2000, 'USD', v_shop), (v_two, 1000, 'USD', v_shop), (v_raise, 1000, 'USD', v_shop),
    (v_cross, 1000, 'USD', v_shop), (v_nat, 1000, 'USD', v_shop), (v_zero, 0, 'USD', null),
    (v_null, null, 'USD', v_shop), (v_noph, 1000, 'USD', v_shop2), (v_bs, 1000, 'USD', v_shop),
    (v_bs2, 1000, 'USD', v_shop), (v_own, 1000, 'USD', v_shop), (v_ch, 1000, 'USD', v_shop);
  insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by, purpose) values
    (v_main, v_lead, 'Sonda CR chapería', 600, true, v_owner, 'bodywork'),
    (v_two, v_lead, 'Sonda CR chapería', 600, true, v_owner, 'bodywork'),
    (v_raise, v_lead, 'Sonda CR chapería', 500, true, v_owner, 'bodywork'),
    (v_nat, v_lead, 'Sonda CR chapería', 500, true, v_owner, 'bodywork'),
    (v_own, v_lead_own, 'Sonda CR chapería', 600, true, v_owner, 'bodywork'),
    (v_ch, v_lead, 'Sonda CR chapería', 300, true, v_owner, 'bodywork');
  -- Un pago que no es de chapería no suma (la reserva del vehículo).
  insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by)
  values (v_main, v_lead, 'Sonda CR reserva', 5000, true, v_owner);

  -- ── El hecho, como el dueño ──────────────────────────────────────────────
  for v_t in
    select jsonb_build_object('k', k, 'id', id) from (values ('presupuestoCero', v_zero), ('presupuestoNull', v_null),
      ('sinFila', v_norow), ('chapistaSinTelefono', v_noph), ('pagado60', v_two)) x(k, id)
  loop
    v_facts := v_facts || jsonb_build_object(v_t->>'k', jsonb_build_object(
      'budget', pg_temp.fact_as(v_owner, (v_t->>'id')::uuid, 'bodywork.budget', null),
      'shop', pg_temp.fact_as(v_owner, (v_t->>'id')::uuid, 'bodywork.shop', null),
      'paid50', pg_temp.fact_as(v_owner, (v_t->>'id')::uuid, 'bodywork.threshold_paid', 50),
      'paidNull', pg_temp.fact_as(v_owner, (v_t->>'id')::uuid, 'bodywork.threshold_paid', null)));
  end loop;
  v_out := v_out || jsonb_build_object('facts', v_facts,
    'evaluatorWithoutThreshold', (pg_temp.json_as(v_owner, format('select to_jsonb(public._vehicle_field_is_set(%L::uuid, ''bodywork.threshold_paid''))', v_two)))::text::boolean);

  -- ── El caso del pedido: 30 % frena, 50 % pasa, la devolución deja fuera de regla ──
  v_main_j := jsonb_build_object(
    'at30', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_main, v_p50)),
    'previewAt30', pg_temp.json_as(v_owner, format(
      'select coalesce(jsonb_agg(jsonb_build_object(''to'', s.name, ''message'', p.message) order by s.name), ''[]''::jsonb)
         from public.preview_vehicle_state_changes(%L::uuid, %L::uuid[]) p
         join public.vehicle_states s on s.id = p.to_state_id', v_main, array[v_p50, v_p100])),
    'statusAt30', pg_temp.thresholds_as(v_owner, v_main),
    'factsAt30', pg_temp.json_as(v_owner, format(
      'select to_jsonb(f) - ''vehicle_id'' from public.vehicle_bodywork_facts(array[%L]::uuid[]) f', v_main)));
  insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by, purpose)
  values (v_main, v_lead, 'Sonda CR chapería 2', 400, true, v_owner, 'bodywork') returning id into v_pay;
  v_main_j := v_main_j || jsonb_build_object(
    'at50', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_main, v_p50), true));
  v_main_j := v_main_j || jsonb_build_object(
    'stateAfter50', pg_temp.state_name(v_main),
    'toP100At50', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_main, v_p100)),
    -- La devolución, por la RPC de la ficha (set_payment_refund): no se rechaza.
    'refund', pg_temp.as_user(v_owner, format('select public.set_payment_refund(%L, ''refunded'', 400)', v_pay), true));
  v_main_j := v_main_j || jsonb_build_object(
    'stateAfterRefund', pg_temp.state_name(v_main),
    'missingAfterRefund', (select coalesce(jsonb_agg(to_jsonb(m)), '[]'::jsonb) from public._vehicle_out_of_rule_missing(v_main) m),
    'outOfRuleAfterRefund', pg_temp.json_as(v_owner, format(
      'select coalesce(jsonb_agg(jsonb_build_object(''vehicle_name'', o.vehicle_name, ''missing_fields'', o.missing_fields)), ''[]''::jsonb)
         from public.vehicle_out_of_rule(null, array[%L]::uuid[], null) o', v_main)),
    'toP100AfterRefund', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_main, v_p100)),
    'statusAfterRefund', pg_temp.thresholds_as(v_owner, v_main));
  v_out := v_out || jsonb_build_object('main', v_main_j);

  -- ── Dos fases, dos umbrales (vTwo, 60 %) ─────────────────────────────────
  v_out := v_out || jsonb_build_object('two', jsonb_build_object(
    'fieldIsSet50', (pg_temp.json_as(v_owner, format('select to_jsonb(public._vehicle_field_is_set(%L::uuid, ''bodywork.threshold_paid'', 50))', v_two)))::text::boolean,
    'fieldIsSet100', (pg_temp.json_as(v_owner, format('select to_jsonb(public._vehicle_field_is_set(%L::uuid, ''bodywork.threshold_paid'', 100))', v_two)))::text::boolean,
    'toP100', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_two, v_p100)),
    'toP50', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_two, v_p50))));

  -- ── El presupuesto sube estando en la fase, y después baja ───────────────
  v_raise_j := jsonb_build_object(
    'entered', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_raise, v_p50), true));
  select updated_at into v_exp from public.vehicle_bodywork where vehicle_id = v_raise;
  v_raise_j := v_raise_j || jsonb_build_object(
    'raiseBudget', pg_temp.as_user(v_owner, format('select public.set_vehicle_bodywork(%L, 2000, ''USD'', %L, null, %L)', v_raise, v_shop, v_exp), true));
  v_raise_j := v_raise_j || jsonb_build_object(
    'raiseAudit', (select jsonb_build_object('old', a.old_data->'budget_amount', 'new', a.new_data->'budget_amount')
                     from public.audit_logs a where a.target_table = 'vehicle_bodywork' and a.target_id = v_raise
                    order by a.created_at desc limit 1),
    'outOfRuleAfterRaise', pg_temp.out_of_rule(v_owner, v_raise));
  select updated_at into v_exp from public.vehicle_bodywork where vehicle_id = v_raise;
  v_raise_j := v_raise_j || jsonb_build_object(
    'lowerBudget', pg_temp.as_user(v_owner, format('select public.set_vehicle_bodywork(%L, 800, ''USD'', %L, null, %L)', v_raise, v_shop, v_exp), true));
  v_raise_j := v_raise_j || jsonb_build_object('outOfRuleAfterLower', pg_temp.out_of_rule(v_owner, v_raise));
  select updated_at into v_exp from public.vehicle_bodywork where vehicle_id = v_raise;
  -- P50 sólo pide el umbral: vaciar el presupuesto no lo frena H2 (el umbral no se protege).
  v_raise_j := v_raise_j || jsonb_build_object(
    'emptyBudgetInP50', pg_temp.as_user(v_owner, format('select public.set_vehicle_bodywork(%L, null, ''USD'', %L, null, %L)', v_raise, v_shop, v_exp)));
  v_out := v_out || jsonb_build_object('raise', v_raise_j);

  -- ── El dólar paralelo cambia (vCross: sólo Bs 3500 a 7 = USD 500; vNat: USD 500) ─────
  update public.app_settings set quote_blue_dollar = 7 where id = 1;
  insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_bob, is_confirmed, created_by, purpose)
  values (v_cross, v_lead, 'Sonda CR chapería en Bs', 3500, true, v_owner, 'bodywork');
  v_rate_j := jsonb_build_object(
    'crossedPctBefore', (select round(t.paid_pct, 2) from public._vehicle_bodywork_truth(v_cross) t),
    'enteredCrossed', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_cross, v_p50), true),
    'enteredNative', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_nat, v_p50), true));
  -- Quien cambia la tasa en la app escribe app_settings: el cambio no se rechaza.
  v_rate_j := v_rate_j || jsonb_build_object(
    'rateUpdate', pg_temp.as_user(v_owner, 'update public.app_settings set quote_blue_dollar = 8 where id = 1', true));
  v_rate_j := v_rate_j || jsonb_build_object(
    'crossedPctAfter', (select round(t.paid_pct, 2) from public._vehicle_bodywork_truth(v_cross) t),
    'crossedOutOfRule', pg_temp.out_of_rule(v_owner, v_cross),
    'nativeOutOfRule', pg_temp.out_of_rule(v_owner, v_nat));
  update public.app_settings set quote_blue_dollar = v_seed_rate where id = 1;
  v_out := v_out || jsonb_build_object('rate', v_rate_j);

  -- ── H2: presupuesto y chapista protegidos mientras la fase los pida ──────
  perform pg_temp.must(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_bs, v_pbs));
  select updated_at into v_exp from public.vehicle_bodywork where vehicle_id = v_bs;
  v_perm := jsonb_build_object(
    'vaciarPresupuesto', pg_temp.as_user(v_owner, format('select public.set_vehicle_bodywork(%L, null, ''USD'', %L, null, %L)', v_bs, v_shop, v_exp)),
    'vaciarChapista', pg_temp.as_user(v_owner, format('select public.set_vehicle_bodywork(%L, 1000, ''USD'', null, null, %L)', v_bs, v_exp)),
    'cambiarPresupuesto', pg_temp.as_user(v_owner, format('select public.set_vehicle_bodywork(%L, 1500, ''USD'', %L, null, %L)', v_bs, v_shop, v_exp)),
    'cambiarChapista', pg_temp.as_user(v_owner, format('select public.set_vehicle_bodywork(%L, 1000, ''USD'', %L, null, %L)', v_bs, v_shop2, v_exp)),
    'presupuestoACero', pg_temp.as_user(v_owner, format('select public.set_vehicle_bodywork(%L, 0, ''USD'', %L, null, %L)', v_bs, v_shop, v_exp)),
    -- El umbral NO se protege: desmarcar como chapería el pago de vNat (en P50, cumplía) pasa.
    'desmarcarPagoEnP50', pg_temp.as_user(v_owner, format('update public.vehicle_payments set purpose = ''vehicle'' where vehicle_id = %L and purpose = ''bodywork''', v_nat), true));
  v_out := v_out || jsonb_build_object('permanence', v_perm,
    'unmarkedOutOfRule', pg_temp.out_of_rule(v_owner, v_nat));

  -- ── El oráculo ───────────────────────────────────────────────────────────
  v_orc := jsonb_build_object(
    'noAccessFacts', jsonb_build_object(
      'budget', pg_temp.fact_as(v_adv_none, v_two, 'bodywork.budget', null),
      'shop', pg_temp.fact_as(v_adv_none, v_two, 'bodywork.shop', null),
      'paid50', pg_temp.fact_as(v_adv_none, v_two, 'bodywork.threshold_paid', 50)),
    'noAccessEvaluator', jsonb_build_object(
      'budget', (pg_temp.json_as(v_adv_none, format('select to_jsonb(public._vehicle_field_is_set(%L::uuid, ''bodywork.budget''))', v_two)))::text::boolean,
      'shop', (pg_temp.json_as(v_adv_none, format('select to_jsonb(public._vehicle_field_is_set(%L::uuid, ''bodywork.shop''))', v_two)))::text::boolean,
      'paid50', (pg_temp.json_as(v_adv_none, format('select to_jsonb(public._vehicle_field_is_set(%L::uuid, ''bodywork.threshold_paid'', 50))', v_two)))::text::boolean),
    -- PBS la puede usar un asesor: el mensaje es el mismo con el dato cargado (vBs2) y sin él (vEmpty).
    'noAccessMessageFull', pg_temp.as_user(v_adv_none, format('select public.change_vehicle_state(%L, %L, null)', v_bs2, v_pbs)),
    'noAccessMessageEmpty', pg_temp.as_user(v_adv_none, format('select public.change_vehicle_state(%L, %L, null)', v_empty, v_pbs)),
    'ownerMessageFull', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_bs2, v_pbs)),
    'noAccessReader', pg_temp.json_as(v_adv_none, format('select to_jsonb(count(*)) from public.vehicle_bodywork_facts(array[%L, %L]::uuid[])', v_two, v_own)),
    'noAccessStatus', pg_temp.json_as(v_adv_none, format('select to_jsonb(count(*)) from public.vehicle_bodywork_status(array[%L, %L]::uuid[])', v_two, v_own)),
    -- advOwn: ve la logística de vOwn (60 %) pero no sus pagos.
    'logisticsOnlyConfigured', jsonb_build_object(
      'at50', pg_temp.fact_as(v_adv_own, v_own, 'bodywork.threshold_paid', 50),
      'at100', pg_temp.fact_as(v_adv_own, v_own, 'bodywork.threshold_paid', 100)),
    'logisticsOnlyUnconfigured37', pg_temp.fact_as(v_adv_own, v_own, 'bodywork.threshold_paid', 37),
    'ownerUnconfigured37', pg_temp.fact_as(v_owner, v_own, 'bodywork.threshold_paid', 37),
    'logisticsOnlyReader', pg_temp.json_as(v_adv_own, format('select f.threshold_met from public.vehicle_bodywork_facts(array[%L]::uuid[]) f', v_own)),
    'logisticsOnlyStatus', pg_temp.thresholds_as(v_adv_own, v_own),
    'logisticsOnlyCanReadAmounts', pg_temp.json_as(v_adv_own, format('select to_jsonb(s.can_read_amounts) from public.vehicle_bodywork_status(array[%L]::uuid[]) s', v_own)));
  v_out := v_out || jsonb_build_object('oracle', v_orc);

  -- ── «Cuántos quedarían» con el umbral del candidato (en P50: main, raise, cross, nat) ──
  v_out := v_out || jsonb_build_object('impact', jsonb_build_object(
    'p50Con50', pg_temp.json_as(v_owner, format('select to_jsonb(r) from public.vehicle_requirement_impact(%L::uuid, ''field'', ''bodywork.threshold_paid'', p_threshold_pct => 50) r', v_p50)),
    'p50Con100', pg_temp.json_as(v_owner, format('select to_jsonb(r) from public.vehicle_requirement_impact(%L::uuid, ''field'', ''bodywork.threshold_paid'', p_threshold_pct => 100) r', v_p50)),
    'p50Presupuesto', pg_temp.json_as(v_owner, format('select to_jsonb(r) from public.vehicle_requirement_impact(%L::uuid, ''field'', ''bodywork.budget'') r', v_p50))));

  -- ── Cambiar el % de un requisito existente ───────────────────────────────
  select count(*) into v_n from public.audit_logs where target_id = v_req100;
  v_set := jsonb_build_object(
    'asesor', pg_temp.as_user(v_adv_lead, format('select public.set_state_requirement_threshold(%L, 60, 100)', v_req100)),
    'esperadoViejo', pg_temp.as_user(v_owner, format('select public.set_state_requirement_threshold(%L, 60, 90)', v_req100)),
    'enPresupuesto', pg_temp.as_user(v_owner, format('select public.set_state_requirement_threshold(%L, 60, null)', v_reqbud)),
    'cero', pg_temp.as_user(v_owner, format('select public.set_state_requirement_threshold(%L, 0, 100)', v_req100)),
    'ciento10', pg_temp.as_user(v_owner, format('select public.set_state_requirement_threshold(%L, 110, 100)', v_req100)),
    'sinUmbral', pg_temp.as_user(v_owner, format('select public.set_state_requirement_threshold(%L, null, 100)', v_req100)),
    'noExiste', pg_temp.as_user(v_owner, format('select public.set_state_requirement_threshold(%L, 60, 100)', gen_random_uuid())) -> 'sqlstate',
    'igual', pg_temp.as_user(v_owner, format('select public.set_state_requirement_threshold(%L, 100, 100)', v_req100), true));
  v_set := v_set || jsonb_build_object(
    'igualNoAudita', (select count(*) from public.audit_logs where target_id = v_req100) = v_n,
    'antesDeCambiar', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_two, v_p100)),
    'cambiar', pg_temp.as_user(v_owner, format('select public.set_state_requirement_threshold(%L, 60, 100)', v_req100), true));
  v_set := v_set || jsonb_build_object(
    'guardado', (select to_jsonb(threshold_pct) from public.vehicle_state_requirements where id = v_req100),
    'auditoria', (select jsonb_build_object('action', a.action, 'old', a.old_data, 'new', a.new_data)
                    from public.audit_logs a where a.target_id = v_req100 and a.action = 'state_requirement_updated'),
    -- Con 60, vTwo (60 %) entra a P100.
    'despuesDeCambiar', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_two, v_p100)));
  v_out := v_out || jsonb_build_object('setThreshold', v_set);

  -- ── La Bandeja y la Cadena con la clave real ─────────────────────────────
  v_out := v_out || jsonb_build_object(
    'inbox', pg_temp.json_as(v_owner,
      'select coalesce(jsonb_agg(jsonb_build_object(''name'', f.name, ''next'', f.next_state_name,
              ''missing'', f.missing_blocking_docs, ''blocked'', f.is_blocked) order by f.name), ''[]''::jsonb)
         from public.logistics_inbox_facts(false) f where f.name = ''Sonda CR cadena'''),
    'chain', pg_temp.json_as(v_owner,
      'select coalesce(jsonb_agg(jsonb_build_object(''state'', s.name, ''vehicles'', c.vehicle_count, ''blocked'', c.blocked_count)
              order by s.name), ''[]''::jsonb)
         from public.logistics_chain_summary(p_scoped => false, p_q => ''Sonda CR cadena'') c
         join public.vehicle_states s on s.id = c.state_id'));

  v_out := replace(v_out::text, v_tag, 'TAG')::jsonb;
  insert into _sonda_chreq (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_chreq;

rollback;
`
}

export function parseChaperiaRequisitoProbe(
  raw: string,
): ChaperiaRequisitoProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de chapería como requisito no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as ChaperiaRequisitoProbeSnapshot
}
