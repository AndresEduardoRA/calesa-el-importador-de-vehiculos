/**
 * Sonda de COMPORTAMIENTO de `trash_bulk_candidates` (docs/papelera-vehiculos.md
 * §9, etapa 8). Hermana de `trash-probe.ts`/`trash-children-probe.ts`/
 * `trash-purge-probe.ts`: corre dentro de un `BEGIN … ROLLBACK` contra la base
 * local desde `pnpm gen:sql-snapshot`, y al snapshot sólo llegan booleanos y
 * conteos.
 *
 * POR QUÉ COMPORTAMIENTO Y NO TEXTO. El riesgo real de esta función no es que
 * le falte un `WHERE` — es que uno de los ocho `AND` de USA (o los seis de
 * China/Oficina) tenga un `OR` mal puesto y proponga inventario vivo. La única
 * forma de probar eso es fabricar, por cada criterio de cada origen, un
 * vehículo que cumple TODOS los criterios MENOS ESE, y verificar que no
 * aparece. Es el mismo principio que `trash-children-probe.ts` con «apagar
 * un guardarraíl a la vez».
 *
 * QUÉ FABRICA Y QUÉ MIDE, caso por caso:
 *
 *   usa/china/oficina  Un candidato que cumple TODO (baseline) y, por cada
 *     criterio numerado (U1..U8, C1..C6, O1..O6), una variante que sólo
 *     rompe ESE criterio. Se mide: el baseline aparece, cada variante no.
 *   nullAuction        U1 con auction_end_at NULL en vez de vieja: el caso
 *     concreto de "se le olvidó cargar la fecha" (§9.1).
 *   recentlyRestored   Un candidato que ya se mandó a la papelera y se
 *     restauró hace un momento: no se vuelve a proponer (regla general de
 *     §9, ventana de 90 días).
 *   truncation         205 candidatos de Oficina de verdad: total_matched >
 *     200, truncated = true, y la lista que vuelve tiene exactamente 200.
 *   concurrentTrash     Se arma una lista de 3 candidatos; ANTES de confirmar
 *     el lote, otro usuario manda uno de los tres a la papelera por su
 *     cuenta. Confirmar el lote de todas formas no revienta: lo excluye en
 *     silencio (mismo comportamiento que trash_vehicles kind=bulk) y el lote
 *     queda con los otros dos.
 *   roleRejected        Un asesor no puede pedir candidatos (§10).
 *   emptyOnFreshSeed    Sin fabricar nada: los tres orígenes devuelven una
 *     lista vacía contra el seed (nada del seed cumple TODOS los criterios a
 *     la vez) — la base real del estado vacío que la UI tiene que mostrar
 *     con claridad, no como una tabla en blanco.
 *
 * DETERMINISTA: los ids y los tags nacen y mueren en la transacción.
 */

export interface TrashBulkCandidatesCriteriaResult {
  /** El candidato que cumple TODOS los criterios aparece. */
  baselineIncluded: boolean
  /** Por criterio (u1..u8 / c1..c6 / o1..o6): true si, al romper SÓLO ese
   * criterio, el candidato quedó afuera (el comportamiento correcto). */
  criteria: Record<string, boolean>
  /**
   * Sólo USA. Tres vehículos que NO tienen huella logística según U7 desde 20261005190000 y por
   * eso SIGUEN siendo candidatos: una fila de `shipment_vehicles` (congelada) sin referencia, una
   * referencia en blanco y una referencia con el vehículo en una fase final.
   */
  u7Controls?: {
    frozenOnlyStillCandidate: boolean
    blankReferenceStillCandidate: boolean
    finalPhaseStillCandidate: boolean
  }
}

export interface TrashBulkCandidatesTruncation {
  totalMatched: number
  truncated: boolean
  candidatesLength: number
}

export interface TrashBulkCandidatesConcurrent {
  /** La confirmación del lote no lanzó excepción. */
  confirmed: boolean
  /** Cuántas raíces quedaron en el lote nuevo (2: la tercera ya estaba en la papelera). */
  rootsInNewBatch: number
  /** La raíz mandada a la papelera por otro usuario sigue en SU PROPIO lote, intacta. */
  otherBatchUntouched: boolean
}

export interface TrashBulkCandidatesProbeSnapshot {
  usa: TrashBulkCandidatesCriteriaResult
  china: TrashBulkCandidatesCriteriaResult
  oficina: TrashBulkCandidatesCriteriaResult
  nullAuctionExcluded: boolean
  recentlyRestoredExcluded: boolean
  truncation: TrashBulkCandidatesTruncation
  concurrentTrash: TrashBulkCandidatesConcurrent
  roleRejected: boolean
  emptyOnFreshSeed: { usa: boolean; china: boolean; oficina: boolean }
}

/**
 * El script entero. Se corre con `psql -v ON_ERROR_STOP=1 -qAt`: la única
 * línea de salida es el JSON. Cualquier error aborta la transacción.
 */
export function trashBulkCandidatesProbeSql(): string {
  return `
begin;

create temp table _sonda_bulk (payload jsonb) on commit drop;

-- Fabrica un vehículo USA que cumple U1..U8, salvo el que indique p_break
-- ('u1'..'u8', o NULL para el baseline que los cumple todos).
create function pg_temp.mk_usa(
  p_tag text, p_break text, p_owner uuid, p_pre_state uuid, p_log_state uuid, p_lead uuid
) returns uuid language plpgsql as $fn$
declare
  v_id uuid;
  v_auction timestamptz := now() - interval '60 days';
  v_created timestamptz := now() - interval '90 days';
  v_scraped timestamptz := now() - interval '40 days';
  v_state uuid := p_pre_state;
begin
  if p_break = 'u1' then v_auction := null; end if;
  if p_break = 'u2' then v_created := now() - interval '5 days'; end if;
  if p_break = 'u3' then v_state := p_log_state; end if;
  if p_break = 'u7final' then
    select id into v_state from public.vehicle_states where is_final and is_active order by sort_order limit 1;
  end if;
  if p_break = 'u8' then v_scraped := now() - interval '2 days'; end if;

  insert into public.vehicles
    (lot, name, brand, model, created_by, updated_by, current_state_id, auction_end_at, created_at, last_scraped_at)
  values
    ('SONDABULK' || p_tag || coalesce(p_break, 'ok'), 'SondaBulkUsa' || p_tag || coalesce(p_break, 'ok'),
     'X', 'Y', p_owner, p_owner, v_state, v_auction, v_created, v_scraped)
  returning id into v_id;

  if p_break = 'u3' then
    insert into public.vehicle_state_history (vehicle_id, to_state_id, changed_by)
    values (v_id, p_log_state, p_owner);
  end if;
  if p_break = 'u4' then
    insert into public.vehicle_leads (vehicle_id, lead_id, is_active, linked_by)
    values (v_id, p_lead, true, p_owner);
    update public.vehicles set current_lead_id = p_lead where id = v_id;
  end if;
  if p_break = 'u5' then
    insert into public.vehicle_payments
      (vehicle_id, lead_id, concept, amount_usd, payment_date, payment_method, created_by, is_confirmed)
    values (v_id, p_lead, 'Seña sonda', 100, current_date, 'cash', p_owner, true);
  end if;
  if p_break = 'u6' then
    insert into public.quotes (created_by, import_source, kind, status, vehicle_id, title)
    values (p_owner, 'usa', 'final', 'active', v_id, 'SondaBulkQuote' || p_tag);
  end if;
  -- U7: «en un embarque» (desde 20261005190000) = referencia de embarque en vehicle_transport y
  -- vehículo en curso. Tres CONTROLES que no son criterios y SIGUEN siendo candidatos:
  --   u7frozen  una fila de shipment_vehicles activa SIN referencia (la tabla quedó congelada)
  --   u7blank   referencia en blanco
  --   u7final   referencia, pero el vehículo está en una fase final (no está en curso)
  if p_break = 'u7' then
    insert into public.vehicle_transport (vehicle_id, booking_reference)
    values (v_id, 'SONDABULK' || p_tag);
  end if;
  if p_break = 'u7frozen' then
    insert into public.shipment_vehicles (shipment_id, vehicle_id, added_by)
    select id, v_id, p_owner from public.shipments limit 1;
  end if;
  if p_break = 'u7blank' then
    insert into public.vehicle_transport (vehicle_id, booking_reference) values (v_id, '   ');
  end if;
  if p_break = 'u7final' then
    insert into public.vehicle_transport (vehicle_id, booking_reference)
    values (v_id, 'SONDABULK' || p_tag);
  end if;
  if p_break = 'u8b' then
    insert into public.vehicle_follow_ups
      (vehicle_id, created_by, happened_at, summary, type, status, visibility)
    values (v_id, p_owner, now() - interval '2 days', 'Seguimiento sonda', 'call', 'completed', 'private');
  end if;

  return v_id;
end;
$fn$;

-- Fabrica un modelo de China que cumple C1..C6, salvo p_break.
create function pg_temp.mk_china(
  p_tag text, p_break text, p_owner uuid, p_category uuid
) returns uuid language plpgsql as $fn$
declare
  v_id uuid;
  v_active boolean := false;
  v_public boolean := false;
  v_created timestamptz := now() - interval '200 days';
begin
  if p_break = 'c1' then v_active := true; end if;
  if p_break = 'c2' then v_public := true; end if;
  if p_break = 'c6' then v_created := now() - interval '5 days'; end if;

  insert into public.catalog_vehicles
    (description, category_id, created_by, is_active, is_public, created_at)
  values
    ('SondaBulkChina' || p_tag || coalesce(p_break, 'ok'), p_category, p_owner, v_active, v_public, v_created)
  returning id into v_id;

  if p_break = 'c3' then
    insert into public.quotes (created_by, import_source, kind, status, catalog_vehicle_id, title)
    values (p_owner, 'china', 'final', 'active', v_id, 'SondaBulkChinaQuote' || p_tag);
  end if;
  if p_break = 'c4' then
    insert into public.quotes (created_by, import_source, kind, status, catalog_vehicle_id, title, created_at)
    values (p_owner, 'china', 'preliminary', 'active', v_id, 'SondaBulkChinaQuote' || p_tag, now() - interval '5 days');
  end if;
  if p_break = 'c5' then
    insert into public.web_contact_requests
      (ref_code, visitor_token, advisor_id, status, catalog_vehicle_id, created_at, assigned_at)
    values ('SNDC' || upper(p_tag), 'visitor-sonda-' || p_tag || repeat('x', 16), p_owner, 'assigned', v_id,
            now() - interval '5 days', now() - interval '5 days');
  end if;

  return v_id;
end;
$fn$;

-- Fabrica una unidad de Oficina que cumple O1..O6, salvo p_break.
create function pg_temp.mk_oficina(
  p_tag text, p_break text, p_owner uuid, p_lead uuid
) returns uuid language plpgsql as $fn$
declare
  v_id uuid;
  v_status text := 'withdrawn';
  v_active boolean := false;
  v_public boolean := false;
  v_reserved uuid := null;
  v_touched timestamptz := now() - interval '120 days';
begin
  if p_break = 'o1' then v_status := 'available'; end if;
  if p_break = 'o2' then v_active := true; end if;
  if p_break = 'o3' then v_reserved := p_lead; end if;
  if p_break = 'o5' then v_touched := now() - interval '5 days'; end if;

  insert into public.office_vehicles
    (brand, title, model, created_by, status, is_active, is_public, reserved_for_lead_id, created_at, updated_at)
  values
    ('SondaBulk', 'SondaBulkOficina' || p_tag || coalesce(p_break, 'ok'), 'X', p_owner,
     v_status, v_active, v_public, v_reserved, v_touched, v_touched)
  returning id into v_id;

  if p_break = 'o4' then
    insert into public.quotes (created_by, import_source, kind, status, office_vehicle_id, title)
    values (p_owner, 'office', 'final', 'active', v_id, 'SondaBulkOficinaQuote' || p_tag);
  end if;
  if p_break = 'o6' then
    insert into public.web_contact_requests
      (ref_code, visitor_token, advisor_id, status, office_vehicle_id, created_at, assigned_at)
    values ('SNDO' || upper(p_tag), 'visitor-sonda-' || p_tag || repeat('y', 16), p_owner, 'assigned', v_id,
            now() - interval '5 days', now() - interval '5 days');
  end if;

  return v_id;
end;
$fn$;

do $sonda$
declare
  v_tag        constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 8);
  v_owner      uuid;
  v_admin      uuid;
  v_advisor    uuid;
  v_pre_state  uuid;
  v_log_state  uuid;
  v_lead       uuid;
  v_category   uuid;
  v_out        jsonb := '{}'::jsonb;
  v_res        jsonb;
  v_ids        jsonb;
  v_criteria   jsonb;
  v_id         uuid;
  v_break      text;
  v_raised     boolean;
  -- truncación
  v_i          int;
  -- concurrencia
  v_c1 uuid; v_c2 uuid; v_c3 uuid; v_batch_other uuid; v_batch_new uuid;
  -- restaurado reciente
  v_restored_id uuid; v_restored_batch uuid;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by created_at limit 1;
  select id into v_admin from public.profiles
   where role = 'admin' and is_active and not is_blocked order by created_at limit 1;
  select id into v_advisor from public.profiles
   where role = 'advisor' and is_active and not is_blocked order by created_at limit 1;
  if v_owner is null or v_admin is null or v_advisor is null then
    raise exception 'La sonda de candidatos por lotes necesita un owner, un admin y un asesor activos en el seed.';
  end if;

  select id into v_pre_state from public.vehicle_states
   where not is_logistics_phase order by sort_order asc limit 1;
  -- Una fase de logística donde se pueda asignar contenedor: la sonda le pone
  -- booking (vehicle_transport), y con la config de producción la primera fase
  -- logística («Pendiente de resultado») no lo permite.
  select id into v_log_state from public.vehicle_states
   where is_logistics_phase and allows_container_assignment and not is_final
   order by sort_order asc limit 1;
  select id into v_category from public.catalog_categories limit 1;
  -- U7 fabrica un vehículo en la fase previa CON referencia de embarque. Con la config
  -- de producción esa fase no deja asignar contenedor (vehicle_container_window), así que
  -- se le abre la ventana acá: la sonda corre en BEGIN … ROLLBACK y lo que prueba es
  -- trash_bulk_candidates, no la regla de ventanas.
  update public.vehicle_states set allows_container_assignment = true where id = v_pre_state;
  if v_pre_state is null or v_log_state is null or v_category is null then
    raise exception 'La sonda de candidatos por lotes necesita vehicle_states y catalog_categories en el seed.';
  end if;

  insert into public.leads (full_name, primary_phone, created_by)
  values ('SondaBulkLead' || v_tag, '+59170000000', v_owner)
  returning id into v_lead;

  -- =====================================================================
  -- EMPTY: sin fabricar nada todavía, los tres orígenes contra el seed
  -- =====================================================================
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_out := v_out || jsonb_build_object('empty_usa',
    jsonb_array_length(public.trash_bulk_candidates('usa')->'candidates') = 0);
  v_out := v_out || jsonb_build_object('empty_china',
    jsonb_array_length(public.trash_bulk_candidates('china')->'candidates') = 0);
  v_out := v_out || jsonb_build_object('empty_oficina',
    jsonb_array_length(public.trash_bulk_candidates('oficina')->'candidates') = 0);
  reset role;
  perform set_config('request.jwt.claims', '', true);

  -- =====================================================================
  -- USA: baseline + un near-miss por criterio
  -- =====================================================================
  v_ids := '{}'::jsonb;
  v_id := pg_temp.mk_usa(v_tag, null, v_owner, v_pre_state, v_log_state, v_lead);
  v_ids := v_ids || jsonb_build_object('baseline', v_id);
  foreach v_break in array array['u1','u2','u3','u4','u5','u6','u7','u8b','u7frozen','u7blank','u7final']
  loop
    v_id := pg_temp.mk_usa(v_tag, v_break, v_owner, v_pre_state, v_log_state, v_lead);
    v_ids := v_ids || jsonb_build_object(v_break, v_id);
  end loop;

  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.trash_bulk_candidates('usa');
  reset role;
  perform set_config('request.jwt.claims', '', true);

  v_criteria := '{}'::jsonb;
  foreach v_break in array array['u1','u2','u3','u4','u5','u6','u7','u8b']
  loop
    v_criteria := v_criteria || jsonb_build_object(v_break, not exists (
      select 1 from jsonb_array_elements(v_res->'candidates') c
       where (c->>'id')::uuid = (v_ids->>v_break)::uuid));
  end loop;
  v_out := v_out || jsonb_build_object('usa', jsonb_build_object(
    'baselineIncluded', exists (
      select 1 from jsonb_array_elements(v_res->'candidates') c
       where (c->>'id')::uuid = (v_ids->>'baseline')::uuid),
    'criteria', v_criteria,
    'u7Controls', jsonb_build_object(
      'frozenOnlyStillCandidate', exists (
        select 1 from jsonb_array_elements(v_res->'candidates') c
         where (c->>'id')::uuid = (v_ids->>'u7frozen')::uuid),
      'blankReferenceStillCandidate', exists (
        select 1 from jsonb_array_elements(v_res->'candidates') c
         where (c->>'id')::uuid = (v_ids->>'u7blank')::uuid),
      'finalPhaseStillCandidate', exists (
        select 1 from jsonb_array_elements(v_res->'candidates') c
         where (c->>'id')::uuid = (v_ids->>'u7final')::uuid))));
  v_out := v_out || jsonb_build_object('nullAuctionExcluded', (v_criteria->>'u1')::boolean);

  -- =====================================================================
  -- CHINA: baseline + un near-miss por criterio
  -- =====================================================================
  v_ids := '{}'::jsonb;
  v_id := pg_temp.mk_china(v_tag, null, v_owner, v_category);
  v_ids := v_ids || jsonb_build_object('baseline', v_id);
  foreach v_break in array array['c1','c2','c3','c4','c5','c6']
  loop
    v_id := pg_temp.mk_china(v_tag, v_break, v_owner, v_category);
    v_ids := v_ids || jsonb_build_object(v_break, v_id);
  end loop;

  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.trash_bulk_candidates('china');
  reset role;
  perform set_config('request.jwt.claims', '', true);

  v_criteria := '{}'::jsonb;
  foreach v_break in array array['c1','c2','c3','c4','c5','c6']
  loop
    v_criteria := v_criteria || jsonb_build_object(v_break, not exists (
      select 1 from jsonb_array_elements(v_res->'candidates') c
       where (c->>'id')::uuid = (v_ids->>v_break)::uuid));
  end loop;
  v_out := v_out || jsonb_build_object('china', jsonb_build_object(
    'baselineIncluded', exists (
      select 1 from jsonb_array_elements(v_res->'candidates') c
       where (c->>'id')::uuid = (v_ids->>'baseline')::uuid),
    'criteria', v_criteria));

  -- =====================================================================
  -- OFICINA: baseline + un near-miss por criterio
  -- =====================================================================
  v_ids := '{}'::jsonb;
  v_id := pg_temp.mk_oficina(v_tag, null, v_owner, v_lead);
  v_ids := v_ids || jsonb_build_object('baseline', v_id);
  foreach v_break in array array['o1','o2','o3','o4','o5','o6']
  loop
    v_id := pg_temp.mk_oficina(v_tag, v_break, v_owner, v_lead);
    v_ids := v_ids || jsonb_build_object(v_break, v_id);
  end loop;

  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.trash_bulk_candidates('oficina');
  reset role;
  perform set_config('request.jwt.claims', '', true);

  v_criteria := '{}'::jsonb;
  foreach v_break in array array['o1','o2','o3','o4','o5','o6']
  loop
    v_criteria := v_criteria || jsonb_build_object(v_break, not exists (
      select 1 from jsonb_array_elements(v_res->'candidates') c
       where (c->>'id')::uuid = (v_ids->>v_break)::uuid));
  end loop;
  v_out := v_out || jsonb_build_object('oficina', jsonb_build_object(
    'baselineIncluded', exists (
      select 1 from jsonb_array_elements(v_res->'candidates') c
       where (c->>'id')::uuid = (v_ids->>'baseline')::uuid),
    'criteria', v_criteria));

  -- =====================================================================
  -- RESTAURADO RECIENTE: no se vuelve a proponer (regla general de §9)
  -- =====================================================================
  v_restored_id := pg_temp.mk_oficina(v_tag || 'r', null, v_owner, v_lead);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.trash_vehicles(
    jsonb_build_array(jsonb_build_object('origin', 'oficina', 'id', v_restored_id)),
    'single', 'sonda de test/sql-parity/trash-bulk-candidates-probe.ts', false, null);
  v_restored_batch := (v_res->>'batch_id')::uuid;
  perform public.trash_restore(v_restored_batch);
  reset role;
  perform set_config('request.jwt.claims', '', true);

  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.trash_bulk_candidates('oficina');
  reset role;
  perform set_config('request.jwt.claims', '', true);
  v_out := v_out || jsonb_build_object('recentlyRestoredExcluded', not exists (
    select 1 from jsonb_array_elements(v_res->'candidates') c
     where (c->>'id')::uuid = v_restored_id));

  -- =====================================================================
  -- ROL: un asesor no puede pedir candidatos (§10)
  -- =====================================================================
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_advisor, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.trash_bulk_candidates('usa');
    v_raised := false;
  exception when others then
    v_raised := true;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  v_out := v_out || jsonb_build_object('roleRejected', v_raised);

  -- =====================================================================
  -- CONCURRENCIA: uno de los tres candidatos se lo lleva otro usuario ANTES
  -- de que se confirme el lote (no rompe el lote: se excluye en silencio)
  -- =====================================================================
  v_c1 := pg_temp.mk_oficina(v_tag || 'c1', null, v_owner, v_lead);
  v_c2 := pg_temp.mk_oficina(v_tag || 'c2', null, v_owner, v_lead);
  v_c3 := pg_temp.mk_oficina(v_tag || 'c3', null, v_owner, v_lead);

  -- Otro usuario (el admin) manda v_c2 a la papelera por su cuenta, en su
  -- propio lote, ANTES de que se confirme el lote de a tres.
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.trash_vehicles(
    jsonb_build_array(jsonb_build_object('origin', 'oficina', 'id', v_c2)),
    'single', 'sonda: se lo llevó otro usuario', false, null);
  v_batch_other := (v_res->>'batch_id')::uuid;
  reset role;
  perform set_config('request.jwt.claims', '', true);

  -- El admin que armó la lista de a tres confirma igual, con la lista vieja.
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    v_res := public.trash_vehicles(
      jsonb_build_array(
        jsonb_build_object('origin', 'oficina', 'id', v_c1),
        jsonb_build_object('origin', 'oficina', 'id', v_c2),
        jsonb_build_object('origin', 'oficina', 'id', v_c3)),
      'bulk', 'sonda de concurrencia', false, null);
    v_raised := false;
  exception when others then
    v_raised := true;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  v_batch_new := (v_res->>'batch_id')::uuid;

  v_out := v_out || jsonb_build_object('concurrentTrash', jsonb_build_object(
    'confirmed', not v_raised,
    'rootsInNewBatch', jsonb_array_length(v_res->'roots'),
    'otherBatchUntouched', (select status from public.trash_batches where id = v_batch_other) = 'trashed'
      and (select trash_batch_id from public.office_vehicles where id = v_c2) = v_batch_other));

  -- =====================================================================
  -- TRUNCACIÓN: 205 candidatos de Oficina de verdad
  -- =====================================================================
  for v_i in 1..205 loop
    perform pg_temp.mk_oficina(v_tag || 'trunc' || v_i, null, v_owner, v_lead);
  end loop;

  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.trash_bulk_candidates('oficina');
  reset role;
  perform set_config('request.jwt.claims', '', true);

  v_out := v_out || jsonb_build_object('truncation', jsonb_build_object(
    'totalMatched', (v_res->>'total_matched')::int,
    'truncated', (v_res->>'truncated')::boolean,
    'candidatesLength', jsonb_array_length(v_res->'candidates')));

  insert into _sonda_bulk (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_bulk;

rollback;
`
}

export function parseTrashBulkCandidatesProbe(
  raw: string,
): TrashBulkCandidatesProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de candidatos por lotes no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  const parsed = JSON.parse(line) as Record<string, unknown>
  return {
    usa: parsed.usa as TrashBulkCandidatesCriteriaResult,
    china: parsed.china as TrashBulkCandidatesCriteriaResult,
    oficina: parsed.oficina as TrashBulkCandidatesCriteriaResult,
    nullAuctionExcluded: parsed.nullAuctionExcluded as boolean,
    recentlyRestoredExcluded: parsed.recentlyRestoredExcluded as boolean,
    truncation: parsed.truncation as TrashBulkCandidatesTruncation,
    concurrentTrash: parsed.concurrentTrash as TrashBulkCandidatesConcurrent,
    roleRejected: parsed.roleRejected as boolean,
    emptyOnFreshSeed: {
      usa: parsed.empty_usa as boolean,
      china: parsed.empty_china as boolean,
      oficina: parsed.empty_oficina as boolean,
    },
  }
}
