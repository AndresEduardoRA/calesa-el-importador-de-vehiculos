/**
 * Sonda de COMPORTAMIENTO del umbral por requisito (paso 3a de «chapería, llegadas y vencimientos»,
 * docs/diseno-chaperia-llegadas-vencimientos.md §12; docs/DECISIONES.md, 2026-10-08). Corre dentro de
 * un `BEGIN … ROLLBACK` desde `pnpm gen:sql-snapshot`, llamando como el owner con
 * `set local role authenticated` (lo que hace PostgREST). Al snapshot llegan SQLSTATE, mensajes,
 * etiquetas, nombres fijos y conteos: nunca uuids ni `now()` (la marca del lote se normaliza a `TAG`).
 *
 * DOS MITADES, a propósito:
 *
 *  1. `mismoComportamiento` — LO QUE NO TIENE QUE CAMBIAR. Con `threshold_pct` en NULL en todos los
 *     requisitos (el estado de producción), cada cambio de fase del seed y cada clave del catálogo
 *     dan lo mismo que antes de la migración: la RPC, la vista previa, H2, «fuera de regla», el
 *     «cuántos quedarían», la Bandeja y la Cadena. Sólo usa llamadas válidas con la firma vieja Y con
 *     la nueva (el evaluador con dos argumentos, el impacto con siete), así que corre igual sobre la
 *     base de antes y la de después: `umbral-por-requisito.pre.json` es ESTA mitad, capturada con esta
 *     misma sonda ANTES de aplicar 20261008130000 (el precedente es `trash-parts.pre-b11.json`).
 *
 *  2. `umbral` — EL UMBRAL LLEGA. Sólo si la columna existe (`null` antes de la migración). Dentro
 *     del `ROLLBACK` suma al catálogo una clave de prueba que toma umbral (`sonda.umbral`, nunca en el
 *     catálogo real), la marca en la lista de claves con umbral y le inyecta al evaluador REAL (su
 *     cuerpo vigente, leído con `pg_get_functiondef`) una rama que depende de `p_threshold`: se cumple
 *     con el contenedor cargado y un umbral ≤ 50. Así se mide que el valor de la fila (o del
 *     candidato) llega al evaluador desde cada función que lo llama, y los rechazos del `CHECK`, del
 *     trigger de forma y de las tres altas gemelas.
 *
 * LAS FASES DEL SEED (la foto de producción, `supabase/seed/03_flujos.sql`): por cada transición, un
 * vehículo «vacío» y uno «completo» (los documentos que pide el destino, aprobados y en un formato que
 * admite, y el booking), más la entrada a la fase inicial. LAS DE LA SONDA: «origen» (R), «todo» (pide
 * de forma bloqueante cada clave del catálogo) y «avisa» (la naviera, sólo avisa).
 */

export interface UmbralOutcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
}

export interface UmbralKept {
  state: string
  kept: string[]
}

export interface UmbralMismoComportamiento {
  /** Por transición del seed («Origen → Destino»), la RPC con el vehículo vacío y el completo. */
  seedTransitions: Record<
    string,
    {
      vacio: UmbralOutcome
      completo: UmbralOutcome
      preview: { to: string; message: string | null }[]
    }
  >
  /** La entrada a la fase inicial del seed. */
  seedInitial: Record<string, { vacio: UmbralOutcome; completo: UmbralOutcome }>
  /** Por clave del catálogo, el evaluador (con dos argumentos) para el vehículo vacío y el completo. */
  fieldIsSet: Record<string, { vacio: boolean; completo: boolean }>
  /** La RPC hacia «todo» (todas las claves, bloqueantes) y hacia «avisa». */
  rpc: Record<string, UmbralOutcome>
  preview: { to: string; message: string | null }[]
  /** H2: lo que se cumple hoy, por vehículo parado en «todo». */
  kept: Record<string, UmbralKept | null>
  /** H3: lo que le falta, por vehículo parado en «todo» (la interna y el lector). */
  missing: Record<
    string,
    { missing_fields: string[]; missing_docs: string[] }[]
  >
  outOfRule: {
    vehicle_name: string
    missing_fields: string[]
    missing_docs: string[]
    total: number
  }[]
  /** «Cuántos quedarían», por clave candidata, en «origen» y en «todo». */
  impact: Record<string, { origen: unknown; todo: unknown }>
  /** `_vehicle_requirement_unmet` con siete argumentos, por clave. */
  unmet: Record<string, { vacio: string | null; completo: string | null }>
  /** H2 sobre el vehículo completo parado en «todo». */
  permanence: Record<string, UmbralOutcome>
  /** La Bandeja y la Cadena sobre los vehículos de la sonda. */
  inbox: {
    name: string
    next: string | null
    missing: string[]
    blocked: boolean
  }[]
  chain: {
    state: string | null
    vehicles: number
    blocked: number
    expected: number
    approved: number
  }[]
}

export interface UmbralPorRequisitoProbeSnapshot {
  mismoComportamiento: UmbralMismoComportamiento
  /** `null` antes de la migración (no hay columna). */
  umbral: Record<string, unknown> | null
}

export function umbralPorRequisitoProbeSql(): string {
  return `
begin;

create temp table _sonda_upr (payload jsonb) on commit drop;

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

-- Una fixture que falla aborta la sonda entera.
create function pg_temp.must(p_uid uuid, p_sql text) returns void
language plpgsql as $f$
declare
  v_res jsonb := pg_temp.as_user(p_uid, p_sql, true);
begin
  if v_res->>'sqlstate' is not null then
    raise exception 'Fixture de la sonda del umbral falló (%): % — %', p_sql, v_res->>'sqlstate', v_res->>'message';
  end if;
end
$f$;

-- El snapshot de H2 con nombres en vez de ids: la fase y las etiquetas de lo que se cumple.
create function pg_temp.kept_labels(p_kept jsonb) returns jsonb
language sql as $f$
  select case when p_kept is null then null else jsonb_build_object(
    'state', (select s.name from public.vehicle_states s where s.id = (p_kept->>'state')::uuid),
    'kept', coalesce((
      select jsonb_agg(coalesce(cat.label, dt.name, r.kind) order by coalesce(cat.label, dt.name, r.kind))
        from jsonb_array_elements_text(p_kept->'kept') k(id)
        join public.vehicle_state_requirements r on r.id = k.id::uuid
        left join public._vehicle_state_requirement_fields() cat on cat.field_key = r.field_key
        left join public.document_types dt on dt.id = r.document_type_id), '[]'::jsonb)) end
$f$;

-- La vista previa (corre la RPC real en sólo lectura) con el nombre del destino.
create function pg_temp.preview(p_uid uuid, p_vehicle uuid, p_to uuid[]) returns jsonb
language sql as $f$
  select pg_temp.json_as(p_uid, format(
    'select coalesce(jsonb_agg(jsonb_build_object(''to'', s.name, ''message'', p.message) order by s.name), ''[]''::jsonb)
       from public.preview_vehicle_state_changes(%L::uuid, %L::uuid[]) p
       join public.vehicle_states s on s.id = p.to_state_id', p_vehicle, p_to))
$f$;

do $sonda$
declare
  v_tag     constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 10);
  v_owner   uuid;
  v_lead    uuid;
  v_co      uuid;
  v_p1      uuid;
  v_p2      uuid;
  v_n       integer := 0;
  t         record;
  k         record;
  v_vac     uuid;
  v_com     uuid;
  v_seed    jsonb := '{}'::jsonb;
  v_init    jsonb := '{}'::jsonb;
  v_r       uuid;
  v_all     uuid;
  v_warn    uuid;
  v_dv      uuid;
  v_dc      uuid;
  v_iv      uuid;
  v_ic      uuid;
  v_fis     jsonb := '{}'::jsonb;
  v_imp     jsonb := '{}'::jsonb;
  v_unmet   jsonb := '{}'::jsonb;
  v_same    jsonb;
  v_out     jsonb;
  v_umbral  jsonb := null;
  -- La mitad del umbral
  v_def     text;
  v_u0      uuid;
  v_u50     uuid;
  v_u80     uuid;
  v_w       uuid;
  v_w2      uuid;
  v_wb      uuid;
  v_dt      uuid;
  v_ps      uuid;
  v_cs      uuid;
  v_req     uuid;
  v_audit   jsonb;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by id limit 1;
  if v_owner is null then
    raise exception 'La sonda del umbral necesita un owner activo en el seed.';
  end if;
  select id into v_lead from public.leads order by id limit 1;
  if v_lead is null then
    raise exception 'La sonda del umbral necesita el lead de supabase/seed/04_sondas.sql.';
  end if;
  insert into public.contact_companies (name, visibility, owner_id)
  values ('Sonda UPR naviera', 'shared', v_owner) returning id into v_co;
  select id into v_p1 from public.ports order by name, id limit 1;
  select id into v_p2 from public.ports order by name desc, id limit 1;

  -- ═══════════════════════════════════════════════════════════════════
  -- 1. LO QUE NO TIENE QUE CAMBIAR — las transiciones del seed.
  -- ═══════════════════════════════════════════════════════════════════
  for t in
    select tr.from_state_id, tr.to_state_id, fs.name as from_name, ts.name as to_name,
           fs.allows_container_assignment as from_allows_container
      from public.vehicle_state_transitions tr
      join public.vehicle_states fs on fs.id = tr.from_state_id
      join public.vehicle_states ts on ts.id = tr.to_state_id
     order by fs.sort_order, fs.name, ts.sort_order, ts.name
  loop
    v_n := v_n + 1;
    insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
    values (format('SONDAUPR%sV', v_n) || v_tag, format('Sonda UPR %s vacío', lpad(v_n::text, 2, '0')), 'X', 'Y', v_owner, v_owner, t.from_state_id)
    returning id into v_vac;
    insert into public.vehicles (lot, name, brand, model, vin, created_by, updated_by, current_state_id)
    values (format('SONDAUPR%sC', v_n) || v_tag, format('Sonda UPR %s completo', lpad(v_n::text, 2, '0')), 'X', 'Y', format('SONDAVIN%s', v_n), v_owner, v_owner, t.from_state_id)
    returning id into v_com;
    -- El completo: lo que pide el destino (sus documentos, aprobados y en un formato que admite) y
    -- el transporte; el booking, sólo si la fase de origen deja asignar contenedor (H9).
    insert into public.vehicle_transport (vehicle_id, carrier_company_id, origin_port_id, destination_port_id, booking_reference, departed_at, eta)
    values (v_com, v_co, v_p1, v_p2, case when t.from_allows_container then 'SONDABK' end, '2026-09-01', '2026-09-20');
    insert into public.vehicle_documents (vehicle_id, document_type_id, status, mime_type)
    select v_com, r.document_type_id, 'approved', coalesce(r.allowed_mime_types[1], 'application/pdf')
      from public.vehicle_state_requirements r
     cross join lateral generate_series(1, r.min_files) g
     where r.state_id = t.to_state_id and r.kind = 'document';

    v_seed := v_seed || jsonb_build_object(t.from_name || ' → ' || t.to_name, jsonb_build_object(
      'vacio', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_vac, t.to_state_id)),
      'completo', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_com, t.to_state_id)),
      'preview', pg_temp.preview(v_owner, v_vac, array[t.to_state_id])));
  end loop;

  for t in
    select s.id, s.name from public.vehicle_states s
     where s.is_initial and s.is_active order by s.sort_order, s.name
  loop
    v_n := v_n + 1;
    insert into public.vehicles (lot, name, brand, model, created_by, updated_by)
    values (format('SONDAUPR%sV', v_n) || v_tag, format('Sonda UPR %s vacío', lpad(v_n::text, 2, '0')), 'X', 'Y', v_owner, v_owner)
    returning id into v_vac;
    insert into public.vehicles (lot, name, brand, model, vin, created_by, updated_by)
    values (format('SONDAUPR%sC', v_n) || v_tag, format('Sonda UPR %s completo', lpad(v_n::text, 2, '0')), 'X', 'Y', format('SONDAVIN%s', v_n), v_owner, v_owner)
    returning id into v_com;
    insert into public.vehicle_documents (vehicle_id, document_type_id, status, mime_type)
    select v_com, r.document_type_id, 'approved', coalesce(r.allowed_mime_types[1], 'application/pdf')
      from public.vehicle_state_requirements r
     cross join lateral generate_series(1, r.min_files) g
     where r.state_id = t.id and r.kind = 'document';
    v_init := v_init || jsonb_build_object(t.name, jsonb_build_object(
      'vacio', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_vac, t.id)),
      'completo', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_com, t.id))));
  end loop;

  -- ═══════════════════════════════════════════════════════════════════
  -- 1. LO QUE NO TIENE QUE CAMBIAR — cada clave del catálogo, bloqueante.
  -- ═══════════════════════════════════════════════════════════════════
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase)
  values ('Sonda UPR origen', '{owner,admin}', v_owner, 9990, true) returning id into v_r;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase)
  values ('Sonda UPR todo', '{owner,admin}', v_owner, 9991, true) returning id into v_all;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase)
  values ('Sonda UPR avisa', '{owner,admin}', v_owner, 9992, true) returning id into v_warn;
  insert into public.vehicle_state_transitions (from_state_id, to_state_id, created_by)
  values (v_r, v_all, v_owner), (v_r, v_warn, v_owner);
  -- Las claves de chapería (paso 3b, 20261008140000) no están: el golden es la conducta de ANTES, y
  -- «nada cambia hasta que el dueño las pida» es justamente que las de siempre den lo mismo. Su
  -- conducta la mide chaperia-requisito-probe.ts.
  insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking, created_by)
  select v_all, 'field', c.field_key, true, v_owner from public._vehicle_state_requirement_fields() c
   where c.field_key not like 'bodywork.%';
  insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking, created_by)
  values (v_warn, 'field', 'transport.carrier', false, v_owner);

  -- En «origen»: uno sin ningún dato y uno con todo lo que se carga a mano (la aduana no: no hay declaración).
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAUPRDV' || v_tag, 'Sonda UPR dato vacío', 'X', 'Y', v_owner, v_owner, v_r) returning id into v_dv;
  insert into public.vehicles (lot, name, brand, model, vin, current_lead_id, created_by, updated_by, current_state_id)
  values ('SONDAUPRDC' || v_tag, 'Sonda UPR dato completo', 'X', 'Y', 'SONDAVINDC', v_lead, v_owner, v_owner, v_r) returning id into v_dc;
  -- Parados en «todo» (entraron antes de que la fase pidiera nada: así quedan fuera de regla o no).
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAUPRIV' || v_tag, 'Sonda UPR dentro vacío', 'X', 'Y', v_owner, v_owner, v_all) returning id into v_iv;
  insert into public.vehicles (lot, name, brand, model, vin, current_lead_id, created_by, updated_by, current_state_id)
  values ('SONDAUPRIC' || v_tag, 'Sonda UPR dentro completo', 'X', 'Y', 'SONDAVINIC', v_lead, v_owner, v_owner, v_all) returning id into v_ic;
  insert into public.vehicle_transport (vehicle_id, carrier_company_id, origin_port_id, destination_port_id,
                                        container_number, booking_reference, departed_at, eta, chile_arrived_at, workshop_arrived_at)
  values (v_dc, v_co, v_p1, v_p2, 'SONDACONT', 'SONDABK', '2026-09-01', '2026-09-20', '2026-09-25', '2026-09-28'),
         (v_ic, v_co, v_p1, v_p2, 'SONDACONT', 'SONDABK', '2026-09-01', '2026-09-20', '2026-09-25', '2026-09-28');

  for k in select field_key, label from public._vehicle_state_requirement_fields()
            where field_key not like 'bodywork.%' order by field_key loop
    v_fis := v_fis || jsonb_build_object(k.field_key, jsonb_build_object(
      'vacio', pg_temp.json_as(v_owner, format('select to_jsonb(public._vehicle_field_is_set(%L::uuid, %L))', v_dv, k.field_key)),
      'completo', pg_temp.json_as(v_owner, format('select to_jsonb(public._vehicle_field_is_set(%L::uuid, %L))', v_dc, k.field_key))));
    v_imp := v_imp || jsonb_build_object(k.field_key, jsonb_build_object(
      'origen', pg_temp.json_as(v_owner, format('select to_jsonb(r) from public.vehicle_requirement_impact(%L::uuid, ''field'', %L) r', v_r, k.field_key)),
      'todo', pg_temp.json_as(v_owner, format('select to_jsonb(r) from public.vehicle_requirement_impact(%L::uuid, ''field'', %L) r', v_all, k.field_key))));
    v_unmet := v_unmet || jsonb_build_object(k.field_key, jsonb_build_object(
      'vacio', public._vehicle_requirement_unmet(v_iv, 'field', k.field_key, null, 1, null, null),
      'completo', public._vehicle_requirement_unmet(v_ic, 'field', k.field_key, null, 1, null, null)));
  end loop;

  v_same := jsonb_build_object(
    'seedTransitions', v_seed,
    'seedInitial', v_init,
    'fieldIsSet', v_fis,
    'impact', v_imp,
    'unmet', v_unmet,
    'rpc', jsonb_build_object(
      'vacioATodo', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_dv, v_all)),
      'completoATodo', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_dc, v_all)),
      'vacioAAvisa', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_dv, v_warn))),
    'preview', pg_temp.preview(v_owner, v_dv, array[v_all, v_warn]),
    'kept', jsonb_build_object(
      'dentroVacio', pg_temp.kept_labels(public._vehicle_phase_kept(v_iv)),
      'dentroCompleto', pg_temp.kept_labels(public._vehicle_phase_kept(v_ic))),
    'missing', jsonb_build_object(
      'dentroVacio', (select coalesce(jsonb_agg(to_jsonb(m)), '[]'::jsonb) from public._vehicle_out_of_rule_missing(v_iv) m),
      'dentroCompleto', (select coalesce(jsonb_agg(to_jsonb(m)), '[]'::jsonb) from public._vehicle_out_of_rule_missing(v_ic) m)),
    'outOfRule', pg_temp.json_as(v_owner, format(
      'select coalesce(jsonb_agg(jsonb_build_object(''vehicle_name'', o.vehicle_name, ''missing_fields'', o.missing_fields,
              ''missing_docs'', o.missing_docs, ''total'', o.total) order by o.vehicle_name), ''[]''::jsonb)
         from public.vehicle_out_of_rule(%L::uuid, null, null) o', v_all)),
    'inbox', pg_temp.json_as(v_owner,
      'select coalesce(jsonb_agg(jsonb_build_object(''name'', f.name, ''next'', f.next_state_name,
              ''missing'', f.missing_blocking_docs, ''blocked'', f.is_blocked) order by f.name), ''[]''::jsonb)
         from public.logistics_inbox_facts(false) f where f.name like ''Sonda UPR %'''),
    'chain', pg_temp.json_as(v_owner,
      'select coalesce(jsonb_agg(jsonb_build_object(''state'', s.name, ''vehicles'', c.vehicle_count, ''blocked'', c.blocked_count,
              ''expected'', c.expected_docs, ''approved'', c.approved_docs) order by s.name nulls first), ''[]''::jsonb)
         from public.logistics_chain_summary(p_scoped => false, p_q => ''Sonda UPR'') c
         left join public.vehicle_states s on s.id = c.state_id'));

  -- H2 sobre el completo parado en «todo»: vaciar lo que pide se rechaza; cambiarlo, no.
  v_same := v_same || jsonb_build_object('permanence', jsonb_build_object(
    'vaciarContenedor', pg_temp.as_user(v_owner, format('update public.vehicle_transport set container_number = null where vehicle_id = %L', v_ic)),
    'vaciarLlegadaChile', pg_temp.as_user(v_owner, format('update public.vehicle_transport set chile_arrived_at = null where vehicle_id = %L', v_ic)),
    'cambiarContenedor', pg_temp.as_user(v_owner, format('update public.vehicle_transport set container_number = ''SONDAOTRO'' where vehicle_id = %L', v_ic)),
    'borrarTransporte', pg_temp.as_user(v_owner, format('delete from public.vehicle_transport where vehicle_id = %L', v_ic))));

  -- ═══════════════════════════════════════════════════════════════════
  -- 2. EL UMBRAL LLEGA — sólo con la columna (después de 20261008130000).
  -- ═══════════════════════════════════════════════════════════════════
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'vehicle_state_requirements'
                and column_name = 'threshold_pct') then
    v_umbral := jsonb_build_object(
      -- En 3a ninguna clave real tomaba umbral; desde 3b, bodywork.threshold_paid. El catálogo real no
      -- conoce la de prueba.
      'realThresholdFields', (select coalesce(jsonb_agg(field_key order by field_key), '[]'::jsonb)
                                from public._vehicle_state_requirement_threshold_fields()),
      'realCatalogHasProbeKey', exists (select 1 from public._vehicle_state_requirement_fields() where field_key = 'sonda.umbral'),
      'existingRequirementsAllNull', not exists (select 1 from public.vehicle_state_requirements
                                                  where threshold_pct is not null and state_id not in (v_r, v_all, v_warn)));

    -- La clave de prueba: en el catálogo, en la lista de claves con umbral y en el evaluador real.
    v_def := pg_get_functiondef('public._vehicle_state_requirement_fields()'::regprocedure);
    execute regexp_replace(v_def, 'VALUES', 'VALUES' || chr(10) || '    (''sonda.umbral'', ''Sonda umbral''),');
    execute 'create or replace function public._vehicle_state_requirement_threshold_fields() returns table(field_key text)
             language sql stable as $x$ values (''sonda.umbral'') $x$';
    v_def := pg_get_functiondef('public._vehicle_field_is_set(uuid,text,numeric)'::regprocedure);
    if (length(v_def) - length(replace(v_def, 'ELSE false', ''))) / length('ELSE false') <> 1 then
      raise exception 'El evaluador ya no tiene un único ELSE false: la sonda no sabe dónde inyectar la clave de prueba.';
    end if;
    execute replace(v_def, 'ELSE false',
      'WHEN ''sonda.umbral'' THEN NULLIF(BTRIM(vt.container_number), '''') IS NOT NULL AND p_threshold <= 50' || chr(10) || '      ELSE false');

    insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase)
    values ('Sonda UPR u0', '{owner,admin}', v_owner, 9993, true) returning id into v_u0;
    insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase)
    values ('Sonda UPR u50', '{owner,admin}', v_owner, 9994, true) returning id into v_u50;
    insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase)
    values ('Sonda UPR u80', '{owner,admin}', v_owner, 9995, true) returning id into v_u80;
    insert into public.vehicle_state_transitions (from_state_id, to_state_id, created_by)
    values (v_u0, v_u50, v_owner), (v_u0, v_u80, v_owner);
    insert into public.document_types (name) values ('Sonda UPR documento') returning id into v_dt;
    insert into public.part_states (name, created_by, sort_order, is_initial)
    values ('Sonda UPR repuesto', v_owner, 9990, true) returning id into v_ps;
    insert into public.china_unit_states (name, created_by, sort_order, is_initial)
    values ('Sonda UPR China', v_owner, 9990, true) returning id into v_cs;

    -- La forma: el CHECK (rango y kind) y el trigger (qué clave lo toma). Cada intento se deshace.
    v_umbral := v_umbral || jsonb_build_object('shape', jsonb_build_object(
      'cero', pg_temp.as_user(v_owner, format('insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking, threshold_pct, created_by) values (%L, ''field'', ''sonda.umbral'', true, 0, %L)', v_u0, v_owner)),
      'negativo', pg_temp.as_user(v_owner, format('insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking, threshold_pct, created_by) values (%L, ''field'', ''sonda.umbral'', true, -5, %L)', v_u0, v_owner)),
      'masDeCien', pg_temp.as_user(v_owner, format('insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking, threshold_pct, created_by) values (%L, ''field'', ''sonda.umbral'', true, 100.01, %L)', v_u0, v_owner)),
      'cien', pg_temp.as_user(v_owner, format('insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking, threshold_pct, created_by) values (%L, ''field'', ''sonda.umbral'', true, 100, %L)', v_u0, v_owner)),
      'unCentesimo', pg_temp.as_user(v_owner, format('insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking, threshold_pct, created_by) values (%L, ''field'', ''sonda.umbral'', true, 0.01, %L)', v_u0, v_owner)),
      'enDocumento', pg_temp.as_user(v_owner, format('insert into public.vehicle_state_requirements (state_id, kind, document_type_id, is_blocking, threshold_pct, created_by) values (%L, ''document'', %L, true, 50, %L)', v_u0, v_dt, v_owner)),
      'enEspera', pg_temp.as_user(v_owner, format('insert into public.vehicle_state_requirements (state_id, kind, wait_part_state_id, is_blocking, threshold_pct, created_by) values (%L, ''wait'', %L, true, 50, %L)', v_u0, v_ps, v_owner)),
      'claveQueNoLoToma', pg_temp.as_user(v_owner, format('insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking, threshold_pct, created_by) values (%L, ''field'', ''transport.carrier'', true, 50, %L)', v_u0, v_owner)),
      'claveQueLoExigeSinUmbral', pg_temp.as_user(v_owner, format('insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking, created_by) values (%L, ''field'', ''sonda.umbral'', true, %L)', v_u0, v_owner))));
    -- Sobre una fila que ya existe (la API directa, con la política «gestionar»): cambiarlo pasa; quitarlo, no.
    perform pg_temp.must(v_owner, format('insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking, threshold_pct, created_by) values (%L, ''field'', ''sonda.umbral'', true, 50, %L)', v_u0, v_owner));
    v_umbral := jsonb_set(v_umbral, '{shape}', (v_umbral -> 'shape') || jsonb_build_object(
      'cambiarleElUmbral', pg_temp.as_user(v_owner, format('update public.vehicle_state_requirements set threshold_pct = 80 where state_id = %L and field_key = ''sonda.umbral''', v_u0)),
      'quitarleElUmbral', pg_temp.as_user(v_owner, format('update public.vehicle_state_requirements set threshold_pct = null where state_id = %L and field_key = ''sonda.umbral''', v_u0))));
    delete from public.vehicle_state_requirements where state_id = v_u0;

    -- El alta y sus dos gemelas.
    v_umbral := v_umbral || jsonb_build_object('add', jsonb_build_object(
      'claveQueNoLoToma', pg_temp.as_user(v_owner, format('select public.add_state_requirement(p_state_id => %L::uuid, p_kind => ''field'', p_field_key => ''transport.carrier'', p_threshold_pct => 50)', v_u0)),
      'sinUmbral', pg_temp.as_user(v_owner, format('select public.add_state_requirement(p_state_id => %L::uuid, p_kind => ''field'', p_field_key => ''sonda.umbral'')', v_u0)),
      'cero', pg_temp.as_user(v_owner, format('select public.add_state_requirement(p_state_id => %L::uuid, p_kind => ''field'', p_field_key => ''sonda.umbral'', p_threshold_pct => 0)', v_u0)),
      'cientoCincuenta', pg_temp.as_user(v_owner, format('select public.add_state_requirement(p_state_id => %L::uuid, p_kind => ''field'', p_field_key => ''sonda.umbral'', p_threshold_pct => 150)', v_u0)),
      'documento', pg_temp.as_user(v_owner, format('select public.add_state_requirement(p_state_id => %L::uuid, p_document_type_id => %L::uuid, p_threshold_pct => 50)', v_u0, v_dt)),
      'repuestos', pg_temp.as_user(v_owner, format('select public.add_part_state_requirement(p_state_id => %L::uuid, p_kind => ''field'', p_field_key => ''item.carrier'', p_threshold_pct => 50)', v_ps)),
      'china', pg_temp.as_user(v_owner, format('select public.add_china_unit_state_requirement(p_state_id => %L::uuid, p_kind => ''field'', p_field_key => ''unit.carrier'', p_threshold_pct => 50)', v_cs)),
      'conUmbral', pg_temp.as_user(v_owner, format('select public.add_state_requirement(p_state_id => %L::uuid, p_kind => ''field'', p_field_key => ''sonda.umbral'', p_threshold_pct => 50)', v_u0), true)));
    select r.id into v_req from public.vehicle_state_requirements r
     where r.state_id = v_u0 and r.field_key = 'sonda.umbral';
    select a.new_data into v_audit from public.audit_logs a
     where a.target_id = v_req and a.action = 'state_requirement_created';
    v_umbral := v_umbral || jsonb_build_object(
      'addSaved', (select to_jsonb(r.threshold_pct) from public.vehicle_state_requirements r where r.id = v_req),
      'addAudit', jsonb_build_object('threshold_pct', v_audit -> 'threshold_pct', 'name', v_audit -> 'name'));
    delete from public.vehicle_state_requirements where id = v_req;
    -- Un alta sin umbral (una clave que no lo toma) audita las mismas claves que antes: sin threshold_pct.
    perform pg_temp.must(v_owner, format('select public.add_state_requirement(p_state_id => %L::uuid, p_kind => ''field'', p_field_key => ''transport.carrier'')', v_u0));
    select a.new_data into v_audit from public.audit_logs a
      join public.vehicle_state_requirements r on r.id = a.target_id
     where r.state_id = v_u0 and r.field_key = 'transport.carrier' and a.action = 'state_requirement_created';
    v_umbral := v_umbral || jsonb_build_object('addAuditWithoutThreshold',
      (select jsonb_agg(key order by key) from jsonb_object_keys(v_audit) key));
    delete from public.vehicle_state_requirements where state_id = v_u0;

    -- Los requisitos de la sonda: u50 pide la clave con 50 (se cumple con contenedor), u80 con 80 (nunca).
    insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking, threshold_pct, created_by)
    values (v_u50, 'field', 'sonda.umbral', true, 50, v_owner), (v_u80, 'field', 'sonda.umbral', false, 80, v_owner);

    insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
    values ('SONDAUPRW' || v_tag, 'Sonda UPR umbral con contenedor', 'X', 'Y', v_owner, v_owner, v_u0) returning id into v_w;
    insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
    values ('SONDAUPRW2' || v_tag, 'Sonda UPR umbral en u80', 'X', 'Y', v_owner, v_owner, v_u0) returning id into v_w2;
    insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
    values ('SONDAUPRWB' || v_tag, 'Sonda UPR umbral sin contenedor', 'X', 'Y', v_owner, v_owner, v_u0) returning id into v_wb;
    insert into public.vehicle_transport (vehicle_id, container_number)
    values (v_w, 'SONDACONT'), (v_w2, 'SONDACONT'), (v_wb, null);

    v_umbral := v_umbral || jsonb_build_object(
      -- El evaluador recibe el valor: 50 cumple, 80 no, sin umbral (dos argumentos) no.
      'fieldIsSet', jsonb_build_object(
        'con50', public._vehicle_field_is_set(v_w, 'sonda.umbral', 50),
        'con80', public._vehicle_field_is_set(v_w, 'sonda.umbral', 80),
        'sinUmbral', public._vehicle_field_is_set(v_w, 'sonda.umbral'),
        'sinContenedorCon50', public._vehicle_field_is_set(v_wb, 'sonda.umbral', 50),
        'claveQueNoLoUsaIgnoraElUmbral', public._vehicle_field_is_set(v_w, 'transport.container_number', 1)),
      -- La RPC: la fila de u50 (50) deja pasar; la de u80 (80), una vez bloqueante, no.
      'rpc', jsonb_build_object(
        'aU50', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_w, v_u50)),
        'aU50SinContenedor', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_wb, v_u50))),
      'preview', pg_temp.preview(v_owner, v_wb, array[v_u50, v_u80]),
      -- La Cadena y la Bandeja: el próximo de u0 es u50 (con 50): con contenedor no está bloqueado.
      'inbox', pg_temp.json_as(v_owner,
        'select coalesce(jsonb_agg(jsonb_build_object(''name'', f.name, ''next'', f.next_state_name,
                ''missing'', f.missing_blocking_docs, ''blocked'', f.is_blocked) order by f.name), ''[]''::jsonb)
           from public.logistics_inbox_facts(false) f where f.name like ''Sonda UPR umbral %'''),
      'chain', pg_temp.json_as(v_owner,
        'select coalesce(jsonb_agg(jsonb_build_object(''state'', s.name, ''vehicles'', c.vehicle_count, ''blocked'', c.blocked_count)
                order by s.name), ''[]''::jsonb)
           from public.logistics_chain_summary(p_scoped => false, p_q => ''Sonda UPR umbral'') c
           join public.vehicle_states s on s.id = c.state_id'),
      -- El «cuántos quedarían» de un candidato y su interna: el umbral del candidato llega.
      'impact', jsonb_build_object(
        'con50', pg_temp.json_as(v_owner, format('select to_jsonb(r) from public.vehicle_requirement_impact(%L::uuid, ''field'', ''sonda.umbral'', p_threshold_pct => 50) r', v_u0)),
        'con80', pg_temp.json_as(v_owner, format('select to_jsonb(r) from public.vehicle_requirement_impact(%L::uuid, ''field'', ''sonda.umbral'', p_threshold_pct => 80) r', v_u0)),
        'sinUmbral', pg_temp.json_as(v_owner, format('select to_jsonb(r) from public.vehicle_requirement_impact(%L::uuid, ''field'', ''sonda.umbral'') r', v_u0))),
      'unmet', jsonb_build_object(
        'con50', public._vehicle_requirement_unmet(v_w, 'field', 'sonda.umbral', null, 1, null, null, 50),
        'con80', public._vehicle_requirement_unmet(v_w, 'field', 'sonda.umbral', null, 1, null, null, 80)));

    -- Adentro: w entra a u50 (cumple con 50); w2 entra a u80 mientras sólo avisa y después bloquea.
    perform pg_temp.must(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_w, v_u50));
    perform pg_temp.must(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_w2, v_u80));
    update public.vehicle_state_requirements set is_blocking = true where state_id = v_u80;
    v_umbral := v_umbral || jsonb_build_object(
      'rpcU80', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_wb, v_u80)),
      'kept', jsonb_build_object(
        'enU50', pg_temp.kept_labels(public._vehicle_phase_kept(v_w)),
        'enU80', pg_temp.kept_labels(public._vehicle_phase_kept(v_w2))),
      'missing', jsonb_build_object(
        'enU50', (select coalesce(jsonb_agg(to_jsonb(m)), '[]'::jsonb) from public._vehicle_out_of_rule_missing(v_w) m),
        'enU80', (select coalesce(jsonb_agg(to_jsonb(m)), '[]'::jsonb) from public._vehicle_out_of_rule_missing(v_w2) m)),
      'outOfRule', pg_temp.json_as(v_owner,
        'select coalesce(jsonb_agg(jsonb_build_object(''vehicle_name'', o.vehicle_name, ''missing_fields'', o.missing_fields) order by o.vehicle_name), ''[]''::jsonb)
           from public.vehicle_out_of_rule(null, null, null) o where o.vehicle_name like ''Sonda UPR umbral %'''),
      -- H2 con el umbral de la fila: en u50 (se cumplía con 50) vaciar el contenedor se rechaza; en u80
      -- (no se cumplía con 80) se deja.
      'permanence', jsonb_build_object(
        'vaciarEnU50', pg_temp.as_user(v_owner, format('update public.vehicle_transport set container_number = null where vehicle_id = %L', v_w)),
        'vaciarEnU80', pg_temp.as_user(v_owner, format('update public.vehicle_transport set container_number = null where vehicle_id = %L', v_w2))));
  end if;

  -- Normalización: la marca del lote no entra al snapshot.
  v_out := jsonb_build_object('mismoComportamiento', v_same, 'umbral', v_umbral);
  v_out := replace(v_out::text, v_tag, 'TAG')::jsonb;
  insert into _sonda_upr (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_upr;

rollback;
`
}

export function parseUmbralPorRequisitoProbe(
  raw: string,
): UmbralPorRequisitoProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda del umbral por requisito no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as UmbralPorRequisitoProbeSnapshot
}
