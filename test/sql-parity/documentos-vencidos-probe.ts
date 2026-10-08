/**
 * Sonda de COMPORTAMIENTO del documento vencido (paso 4 de «chapería, llegadas y vencimientos»,
 * docs/diseno-chaperia-llegadas-vencimientos.md §4 y §13; docs/DECISIONES.md, 2026-10-08). Corre dentro
 * de un `BEGIN … ROLLBACK` desde `pnpm gen:sql-snapshot`, llamando como cada actor con
 * `set local role authenticated` (lo que hace PostgREST). Al snapshot llegan SQLSTATE, mensajes,
 * etiquetas, nombres fijos, conteos y booleanos: nunca uuids, `now()` ni fechas (los vencimientos se
 * cargan RELATIVOS a «hoy en La Paz» y se informan como esa diferencia; la marca del lote se normaliza a
 * `TAG`).
 *
 * DOS MITADES, a propósito:
 *
 *  1. `mismoComportamiento` — LO QUE NO TIENE QUE CAMBIAR. Con `expires_on` en NULL en todos los
 *     documentos (el estado de producción: ninguno tiene fecha), cada cambio de fase del seed con cada
 *     forma de documentación (vacío, completo, por revisar, rechazado, borrado, sobre el tope, formato
 *     que no es, sin formato, dos aprobados), lo que se cumple dentro de cada fase del seed (H2), lo que
 *     falta (H3), el «cuántos quedarían», borrar lo que la fase pide, y los cinco lectores (la Bandeja, la
 *     Cadena, la cobertura, el panel del admin y las tareas de documentos) dan lo mismo que antes de la
 *     migración. NO nombra `expires_on`, así que corre igual sobre la base de antes y la de después:
 *     `documentos-vencidos.pre.json` es ESTA mitad, capturada con esta misma sonda ANTES de aplicar
 *     20261008150000 (el precedente es `umbral-por-requisito.pre.json`).
 *
 *  2. `vencido` — LA REGLA. Sólo si la columna existe (`null` antes de la migración). Una fase de origen
 *     (R) con transición a un destino (P), y P a una siguiente (P2): todas fases de tablero, para que la
 *     Bandeja y la Cadena las vean. Por cada caso, la MISMA medida que la sonda genérica de «fuera de
 *     regla» (`phase-out-of-rule-probe.ts`): con el vehículo parado en P se lee el lector, se lo devuelve a
 *     R, se llama a la RPC real hacia P, y figura ⇔ la RPC rechaza, con el mensaje byte a byte. Además, en
 *     el mismo instante, la Bandeja, la Cadena, la cobertura y el panel del admin. Y los escenarios: vence
 *     estando adentro, corregir hacia atrás (auditado, sin H2), la renovación anticipada con «Archivar el
 *     anterior», el CHECK contra la emisión, el borde de las 20:00 de La Paz y la RLS de siempre.
 */

export interface DveOutcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
}

export interface DveKept {
  state: string
  kept: string[]
}

export interface DocumentosVencidosMismoComportamiento {
  /** Por transición del seed cuyo destino pide documentos («Origen → Destino»), cada variante: la RPC y
   *  la vista previa. */
  seedTransitions: Record<
    string,
    Record<
      string,
      { rpc: DveOutcome; preview: { to: string; message: string | null }[] }
    >
  >
  /** Por fase del seed que pide documentos, cada variante parada adentro: H2, H3, «sin cumplir» por
   *  requisito y borrar el primer aprobado de cada requisito. */
  inside: Record<
    string,
    Record<
      string,
      {
        kept: DveKept | null
        missing: { missing_fields: string[]; missing_docs: string[] }[]
        unmet: Record<string, string | null>
        deleteFirst: Record<string, DveOutcome>
      }
    >
  >
  /** «Fuera de regla» y «cuántos quedarían» por fase del seed. */
  outOfRule: Record<string, unknown>
  impact: Record<string, Record<string, unknown>>
  /** Los cinco lectores sobre los vehículos de la sonda. */
  inbox: unknown[]
  chain: unknown[]
  coverage: unknown[]
  admin: unknown[]
  tasks: unknown[]
}

export interface DocumentosVencidosProbeSnapshot {
  mismoComportamiento: DocumentosVencidosMismoComportamiento
  /** `null` antes de la migración (no hay columna). */
  vencido: Record<string, unknown> | null
}

/**
 * Los casos de la regla. `exp` es el vencimiento RELATIVO a hoy en La Paz (`0` = vence hoy, `-1` =
 * venció ayer); sin `exp`, sin fecha. Los requisitos van en P («Sonda DVE destino»).
 */
const CASES = [
  {
    name: 'ausente',
    reqs: [{ type: 'uno', min: 1, max: 1 }],
    docs: [],
  },
  {
    name: 'sin-fecha',
    reqs: [{ type: 'uno', min: 1, max: 1 }],
    docs: [{ type: 'uno', status: 'approved' }],
  },
  {
    name: 'vence-hoy',
    reqs: [{ type: 'uno', min: 1, max: 1 }],
    docs: [{ type: 'uno', status: 'approved', exp: 0 }],
  },
  {
    name: 'vence-manana',
    reqs: [{ type: 'uno', min: 1, max: 1 }],
    docs: [{ type: 'uno', status: 'approved', exp: 1 }],
  },
  {
    name: 'vencio-ayer',
    reqs: [{ type: 'uno', min: 1, max: 1 }],
    docs: [{ type: 'uno', status: 'approved', exp: -1 }],
  },
  {
    name: 'vencido-solo-avisa',
    reqs: [{ type: 'uno', min: 1, max: 1, blocking: false }],
    docs: [{ type: 'uno', status: 'approved', exp: -1 }],
  },
  {
    name: 'por-revisar-con-fecha',
    reqs: [{ type: 'uno', min: 1, max: 1 }],
    docs: [{ type: 'uno', status: 'uploaded', exp: 30 }],
  },
  {
    name: 'rechazado-con-fecha',
    reqs: [{ type: 'uno', min: 1, max: 1 }],
    docs: [{ type: 'uno', status: 'rejected', exp: 30 }],
  },
  {
    name: 'viejo-vencido-nuevo-vigente',
    reqs: [{ type: 'uno', min: 1, max: 1 }],
    docs: [
      { type: 'uno', status: 'approved', exp: -1 },
      { type: 'uno', status: 'approved', exp: 30 },
    ],
  },
  {
    name: 'dos-vigentes-un-archivo',
    reqs: [{ type: 'uno', min: 1, max: 1 }],
    docs: [
      { type: 'uno', status: 'approved' },
      { type: 'uno', status: 'approved', exp: 30 },
    ],
  },
  {
    name: 'vencido-bajo-el-minimo',
    reqs: [{ type: 'uno', min: 2 }],
    docs: [
      { type: 'uno', status: 'approved', exp: 30 },
      { type: 'uno', status: 'approved', exp: -1 },
    ],
  },
  {
    name: 'vencido-en-el-formato',
    reqs: [{ type: 'uno', min: 1, max: 1, mimes: ['application/pdf'] }],
    docs: [
      { type: 'uno', status: 'approved', exp: -1, mime: 'application/pdf' },
      { type: 'uno', status: 'approved', exp: 30, mime: 'image/png' },
    ],
  },
  {
    name: 'dato-y-vencido',
    reqs: [{ k: 'field' }, { type: 'uno', min: 1, max: 1 }],
    docs: [{ type: 'uno', status: 'approved', exp: -1 }],
  },
  {
    name: 'dos-tipos-uno-vencido',
    reqs: [
      { type: 'uno', min: 1, max: 1 },
      { type: 'dos', min: 1, max: 1 },
    ],
    docs: [
      { type: 'uno', status: 'approved', exp: 5 },
      { type: 'dos', status: 'approved', exp: -3 },
    ],
  },
]

export function documentosVencidosProbeSql(): string {
  const cases = JSON.stringify(CASES)
  return `
begin;

create temp table _sonda_dve (payload jsonb) on commit drop;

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

-- H2 con nombres en vez de ids: la fase y las etiquetas de lo que se cumple.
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

-- Un vehículo de la sonda en p_state, con el transporte de siempre (el booking sólo si la fase deja
-- asignar contenedor, H9) y, por cada requisito de documento de p_target, los documentos de la variante.
-- No nombra expires_on: es la mitad que corre antes y después.
create function pg_temp.dve_vehicle(
  p_owner uuid, p_name text, p_lot text, p_state uuid, p_target uuid, p_variant text,
  p_co uuid, p_p1 uuid, p_p2 uuid
) returns uuid
language plpgsql as $f$
declare
  v_id uuid;
  r    record;
  v_n  integer;
begin
  insert into public.vehicles (lot, name, brand, model, vin, created_by, updated_by, current_state_id)
  values (p_lot, p_name, 'X', 'Y', 'SONDAVIN' || p_lot, p_owner, p_owner, p_state)
  returning id into v_id;
  insert into public.vehicle_transport (vehicle_id, carrier_company_id, origin_port_id, destination_port_id,
                                        booking_reference, departed_at, eta)
  select v_id, p_co, p_p1, p_p2,
         case when s.allows_container_assignment then 'SONDABK' end, '2026-09-01', '2026-09-20'
    from public.vehicle_states s where s.id = p_state;
  for r in
    select q.document_type_id, q.min_files, q.max_files, q.allowed_mime_types
      from public.vehicle_state_requirements q
     where q.state_id = p_target and q.kind = 'document'
     order by q.document_type_id
  loop
    v_n := case p_variant
             when 'vacio'         then 0
             when 'sobreElTope'   then coalesce(r.max_files, r.min_files) + 1
             when 'dosAprobados'  then greatest(2, r.min_files)
             else r.min_files
           end;
    insert into public.vehicle_documents (vehicle_id, document_type_id, status, mime_type, deleted_at)
    select v_id, r.document_type_id,
           case p_variant when 'porRevisar' then 'uploaded' when 'rechazado' then 'rejected' else 'approved' end,
           case p_variant
             when 'formatoQueNoEs' then 'application/x-sonda'
             when 'sinFormato'     then null
             else coalesce(r.allowed_mime_types[1], 'application/pdf')
           end,
           case p_variant when 'borrado' then now() end
      from generate_series(1, v_n) g;
  end loop;
  return v_id;
end
$f$;

-- El mensaje que arma la RPC con lo que le falta (el de la sonda genérica de «fuera de regla»).
create function pg_temp.expected_msg(p_phase text, p_docs text[], p_fields text[]) returns text
language sql as $f$
  select case
    when cardinality(p_docs) > 0 and cardinality(p_fields) > 0
      then format('Faltan documentos obligatorios para "%s": %s. Faltan datos obligatorios: %s',
                  p_phase, array_to_string(p_docs, ', '), array_to_string(p_fields, ', '))
    when cardinality(p_docs) > 0
      then format('Faltan documentos obligatorios para "%s": %s', p_phase, array_to_string(p_docs, ', '))
    when cardinality(p_fields) > 0
      then format('Faltan datos obligatorios para "%s": %s', p_phase, array_to_string(p_fields, ', '))
  end
$f$;

do $sonda$
declare
  v_tag     constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 10);
  v_owner   uuid;
  v_advisor uuid;
  v_lead    uuid;
  v_co      uuid;
  v_p1      uuid;
  v_p2      uuid;
  v_n       integer := 0;
  t         record;
  s         record;
  r         record;
  d         record;
  c         record;
  v_variant text;
  v_vid     uuid;
  v_seed    jsonb := '{}'::jsonb;
  v_one     jsonb;
  v_inside  jsonb := '{}'::jsonb;
  v_unmet   jsonb;
  v_del     jsonb;
  v_oor     jsonb := '{}'::jsonb;
  v_impact  jsonb := '{}'::jsonb;
  v_imp     jsonb;
  v_doc     uuid;
  v_same    jsonb;
  v_out     jsonb;
  v_venc    jsonb := null;
  -- La mitad de la regla
  v_hoy     date;
  v_r       uuid;
  v_p       uuid;
  v_p2s     uuid;
  v_q       uuid;
  v_t1      uuid;
  v_t2      uuid;
  v_veh     uuid;
  v_cases   jsonb := '{}'::jsonb;
  v_listed  jsonb;
  v_rpc     jsonb;
  v_fields  text[];
  v_docs    text[];
  v_d1      uuid;
  v_d2      uuid;
  v_steps   jsonb;
  v_batch   uuid;
  v_name    text;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by id limit 1;
  select id into v_advisor from public.profiles
   where role = 'advisor' and is_active and not is_blocked order by id limit 1;
  if v_owner is null or v_advisor is null then
    raise exception 'La sonda de documentos vencidos necesita un owner y un asesor activos en el seed.';
  end if;
  select id into v_lead from public.leads order by id limit 1;
  insert into public.contact_companies (name, visibility, owner_id)
  values ('Sonda DVE naviera', 'shared', v_owner) returning id into v_co;
  select id into v_p1 from public.ports order by name, id limit 1;
  select id into v_p2 from public.ports order by name desc, id limit 1;

  -- ═══════════════════════════════════════════════════════════════════
  -- 1. LO QUE NO TIENE QUE CAMBIAR — las transiciones del seed hacia una fase que pide documentos.
  -- ═══════════════════════════════════════════════════════════════════
  for t in
    select tr.from_state_id, tr.to_state_id, fs.name as from_name, ts.name as to_name
      from public.vehicle_state_transitions tr
      join public.vehicle_states fs on fs.id = tr.from_state_id
      join public.vehicle_states ts on ts.id = tr.to_state_id
     where exists (select 1 from public.vehicle_state_requirements q
                    where q.state_id = tr.to_state_id and q.kind = 'document')
     order by fs.sort_order, fs.name, ts.sort_order, ts.name
  loop
    v_one := '{}'::jsonb;
    foreach v_variant in array array['vacio','completo','porRevisar','rechazado','borrado',
                                     'sobreElTope','formatoQueNoEs','sinFormato','dosAprobados']
    loop
      v_n := v_n + 1;
      v_vid := pg_temp.dve_vehicle(v_owner,
        format('Sonda DVE t%s %s', lpad(v_n::text, 3, '0'), v_variant),
        format('SONDADVET%s', v_n) || v_tag, t.from_state_id, t.to_state_id, v_variant, v_co, v_p1, v_p2);
      v_one := v_one || jsonb_build_object(v_variant, jsonb_build_object(
        'rpc', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_vid, t.to_state_id)),
        'preview', pg_temp.preview(v_owner, v_vid, array[t.to_state_id])));
    end loop;
    v_seed := v_seed || jsonb_build_object(t.from_name || ' → ' || t.to_name, v_one);
  end loop;

  -- ═══════════════════════════════════════════════════════════════════
  -- 1. LO QUE NO TIENE QUE CAMBIAR — parados dentro de cada fase del seed que pide documentos.
  -- ═══════════════════════════════════════════════════════════════════
  for s in
    select vs.id, vs.name from public.vehicle_states vs
     where exists (select 1 from public.vehicle_state_requirements q
                    where q.state_id = vs.id and q.kind = 'document')
     order by vs.sort_order, vs.name
  loop
    v_one := '{}'::jsonb;
    foreach v_variant in array array['vacio','completo','porRevisar','sobreElTope','formatoQueNoEs','dosAprobados']
    loop
      v_n := v_n + 1;
      v_vid := pg_temp.dve_vehicle(v_owner,
        format('Sonda DVE e%s %s', lpad(v_n::text, 3, '0'), v_variant),
        format('SONDADVEE%s', v_n) || v_tag, s.id, s.id, v_variant, v_co, v_p1, v_p2);
      v_unmet := '{}'::jsonb;
      v_del := '{}'::jsonb;
      for r in
        select q.id, q.document_type_id, q.min_files, q.max_files, q.allowed_mime_types, dt.name
          from public.vehicle_state_requirements q
          join public.document_types dt on dt.id = q.document_type_id
         where q.state_id = s.id and q.kind = 'document'
         order by dt.name
      loop
        v_unmet := v_unmet || jsonb_build_object(r.name, to_jsonb(public._vehicle_requirement_unmet(
          v_vid, 'document', null, r.document_type_id, r.min_files, r.max_files, r.allowed_mime_types)));
        select vd.id into v_doc from public.vehicle_documents vd
         where vd.vehicle_id = v_vid and vd.document_type_id = r.document_type_id
           and vd.status = 'approved' and vd.deleted_at is null
         order by vd.id limit 1;
        v_del := v_del || jsonb_build_object(r.name, case when v_doc is null then null else
          pg_temp.as_user(v_owner, format('select public.delete_vehicle_document(%L)', v_doc)) end);
      end loop;
      v_one := v_one || jsonb_build_object(v_variant, jsonb_build_object(
        'kept', pg_temp.kept_labels(public._vehicle_phase_kept(v_vid)),
        'missing', (select coalesce(jsonb_agg(to_jsonb(m)), '[]'::jsonb) from public._vehicle_out_of_rule_missing(v_vid) m),
        'unmet', v_unmet,
        'deleteFirst', v_del));
    end loop;
    v_inside := v_inside || jsonb_build_object(s.name, v_one);

    v_oor := v_oor || jsonb_build_object(s.name, pg_temp.json_as(v_owner, format(
      'select coalesce(jsonb_agg(jsonb_build_object(''vehicle_name'', o.vehicle_name, ''missing_fields'', o.missing_fields,
              ''missing_docs'', o.missing_docs, ''total'', o.total) order by o.vehicle_name), ''[]''::jsonb)
         from public.vehicle_out_of_rule(%L::uuid, null, null) o where o.vehicle_name like ''Sonda DVE %%''', s.id)));
    v_imp := '{}'::jsonb;
    for r in
      select q.document_type_id, q.min_files, q.max_files, q.allowed_mime_types, dt.name
        from public.vehicle_state_requirements q
        join public.document_types dt on dt.id = q.document_type_id
       where q.state_id = s.id and q.kind = 'document'
       order by dt.name
    loop
      v_imp := v_imp || jsonb_build_object(r.name, pg_temp.json_as(v_owner, format(
        'select to_jsonb(i) from public.vehicle_requirement_impact(%L::uuid, ''document'', null, %L::uuid, %s, %s, %L::text[]) i',
        s.id, r.document_type_id, r.min_files, coalesce(r.max_files::text, 'null'), r.allowed_mime_types)));
    end loop;
    v_impact := v_impact || jsonb_build_object(s.name, v_imp);
  end loop;

  -- ═══════════════════════════════════════════════════════════════════
  -- 1. LO QUE NO TIENE QUE CAMBIAR — los cinco lectores sobre los vehículos de la sonda.
  -- ═══════════════════════════════════════════════════════════════════
  v_same := jsonb_build_object(
    'seedTransitions', v_seed,
    'inside', v_inside,
    'outOfRule', v_oor,
    'impact', v_impact,
    'inbox', pg_temp.json_as(v_owner,
      'select coalesce(jsonb_agg(jsonb_build_object(''name'', f.name, ''state'', f.state_name, ''next'', f.next_state_name,
              ''missing'', f.missing_blocking_docs, ''blocked'', f.is_blocked) order by f.name), ''[]''::jsonb)
         from public.logistics_inbox_facts(false) f where f.name like ''Sonda DVE %'''),
    'chain', pg_temp.json_as(v_owner,
      'select coalesce(jsonb_agg(jsonb_build_object(''state'', s.name, ''vehicles'', c.vehicle_count, ''blocked'', c.blocked_count,
              ''expected'', c.expected_docs, ''approved'', c.approved_docs) order by s.name nulls first), ''[]''::jsonb)
         from public.logistics_chain_summary(p_scoped => false, p_q => ''Sonda DVE'') c
         left join public.vehicle_states s on s.id = c.state_id'),
    'coverage', pg_temp.json_as(v_owner,
      'select coalesce(jsonb_agg(jsonb_build_object(''state'', s.name, ''vehicles'', c.vehicles, ''expected'', c.expected_docs,
              ''approved'', c.approved_docs, ''scope'', c.scope_vehicles) order by s.name), ''[]''::jsonb)
         from public.logistics_document_coverage(p_scoped => false, p_q => ''Sonda DVE'') c
         join public.vehicle_states s on s.id = c.state_id'),
    'admin', pg_temp.json_as(v_owner,
      'select coalesce(jsonb_agg(jsonb_build_object(''name'', f.name,
              ''approved'', (select coalesce(jsonb_agg(dt.name order by dt.name), ''[]''::jsonb)
                               from public.document_types dt where dt.id = any(f.approved_document_type_ids)))
              order by f.name), ''[]''::jsonb)
         from public.logistics_admin_operations_facts(1000) f where f.name like ''Sonda DVE %'''),
    'tasks', pg_temp.json_as(v_owner,
      'select coalesce(jsonb_agg(jsonb_build_object(''vehicle'', f.vehicle_name, ''type'', f.document_type_name,
              ''status'', f.doc_status, ''target'', f.target_state_name, ''blocking'', f.is_blocking)
              order by f.vehicle_name, f.document_type_name, f.doc_status nulls first), ''[]''::jsonb)
         from public.logistics_document_task_facts(false) f where f.vehicle_name like ''Sonda DVE %'''));

  -- ═══════════════════════════════════════════════════════════════════
  -- 2. LA REGLA — sólo con la columna (después de 20261008150000).
  -- ═══════════════════════════════════════════════════════════════════
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'vehicle_documents'
                and column_name = 'expires_on') then
    v_hoy := (now() at time zone 'America/La_Paz')::date;

    insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase)
    values ('Sonda DVE origen', '{owner,admin}', v_owner, 9980, true) returning id into v_r;
    insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase)
    values ('Sonda DVE destino', '{owner,admin}', v_owner, 9981, true) returning id into v_p;
    insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase)
    values ('Sonda DVE siguiente', '{owner,admin}', v_owner, 9982, true) returning id into v_p2s;
    insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase)
    values ('Sonda DVE impacto', '{owner,admin}', v_owner, 9983, true) returning id into v_q;
    insert into public.vehicle_state_transitions (from_state_id, to_state_id, created_by)
    values (v_r, v_p, v_owner), (v_p, v_p2s, v_owner);
    insert into public.document_types (name) values ('Sonda DVE seguro') returning id into v_t1;
    insert into public.document_types (name) values ('Sonda DVE permiso') returning id into v_t2;

    -- ── 2a. Los casos: la medida de «fuera de regla», y los lectores en el mismo instante ──
    v_n := 0;
    for c in select e.value as def from jsonb_array_elements($cases$${cases}$cases$::jsonb) e
    loop
      v_n := v_n + 1;
      v_name := format('Sonda DVE c%s', lpad(v_n::text, 2, '0'));
      delete from public.vehicle_state_requirements where state_id = v_p;
      for r in select e.value as def from jsonb_array_elements(c.def -> 'reqs') e
      loop
        if r.def ->> 'k' = 'field' then
          insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking, created_by)
          values (v_p, 'field', 'transport.carrier', true, v_owner);
        else
          insert into public.vehicle_state_requirements
            (state_id, kind, document_type_id, is_blocking, min_files, max_files, allowed_mime_types, created_by)
          values (v_p, 'document', case r.def ->> 'type' when 'uno' then v_t1 else v_t2 end,
                  coalesce((r.def ->> 'blocking')::boolean, true), (r.def ->> 'min')::int,
                  nullif(r.def ->> 'max', '')::int,
                  case when jsonb_typeof(r.def -> 'mimes') = 'array'
                       then array(select jsonb_array_elements_text(r.def -> 'mimes')) end, v_owner);
        end if;
      end loop;
      insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
      values (format('SONDADVEC%s', v_n) || v_tag, v_name, 'X', 'Y', v_owner, v_owner, v_r)
      returning id into v_veh;
      for d in select e.value as def from jsonb_array_elements(c.def -> 'docs') e
      loop
        insert into public.vehicle_documents (vehicle_id, document_type_id, status, mime_type, expires_on)
        values (v_veh, case d.def ->> 'type' when 'uno' then v_t1 else v_t2 end, d.def ->> 'status',
                coalesce(d.def ->> 'mime', 'application/pdf'),
                case when d.def ? 'exp' then v_hoy + (d.def ->> 'exp')::int end);
      end loop;

      -- Parado en P: el lector, la cobertura de P y el panel del admin.
      update public.vehicles set current_state_id = v_p where id = v_veh;
      v_listed := pg_temp.json_as(v_owner, format(
        'select to_jsonb(o) from public.vehicle_out_of_rule(%L::uuid, array[%L::uuid]) o', v_p, v_veh));
      v_one := jsonb_build_object(
        'coverage', pg_temp.json_as(v_owner, format(
          'select jsonb_build_object(''expected'', c.expected_docs, ''approved'', c.approved_docs)
             from public.logistics_document_coverage(p_scoped => false, p_q => %L) c where c.state_id = %L::uuid', v_name, v_p)),
        'admin', pg_temp.json_as(v_owner, format(
          'select coalesce((select jsonb_agg(dt.name order by dt.name) from public.document_types dt
                             where dt.id = any(f.approved_document_type_ids)), ''[]''::jsonb)
             from public.logistics_admin_operations_facts(1000) f where f.name = %L', v_name)));
      -- De vuelta en R: la Bandeja, la Cadena, la RPC y la vista previa.
      update public.vehicles set current_state_id = v_r where id = v_veh;
      v_rpc := pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L::uuid, %L::uuid)', v_veh, v_p));
      v_fields := coalesce(array(select jsonb_array_elements_text(v_listed -> 'missing_fields')), '{}');
      v_docs   := coalesce(array(select jsonb_array_elements_text(v_listed -> 'missing_docs')), '{}');
      v_cases := v_cases || jsonb_build_object(c.def ->> 'name', v_one || jsonb_build_object(
        'rpc', v_rpc,
        'listed', v_listed is not null,
        'docs', to_jsonb(v_docs),
        'agrees', ((v_listed is not null) = ((v_rpc ->> 'sqlstate') is not null))
                  and coalesce(v_rpc ->> 'message', '') = coalesce(pg_temp.expected_msg('Sonda DVE destino', v_docs, v_fields), ''),
        'preview', pg_temp.preview(v_owner, v_veh, array[v_p]),
        'inbox', pg_temp.json_as(v_owner, format(
          'select jsonb_build_object(''next'', f.next_state_name, ''blocked'', f.is_blocked, ''missing'', f.missing_blocking_docs)
             from public.logistics_inbox_facts(false) f where f.name = %L', v_name)),
        'chainBlocked', pg_temp.json_as(v_owner, format(
          'select to_jsonb(c.blocked_count) from public.logistics_chain_summary(p_scoped => false, p_q => %L) c
            where c.state_id = %L::uuid', v_name, v_r)),
        'tasks', pg_temp.json_as(v_owner, format(
          'select coalesce(jsonb_agg(jsonb_build_object(''type'', f.document_type_name, ''status'', f.doc_status)
                  order by f.document_type_name), ''[]''::jsonb)
             from public.logistics_document_task_facts(false) f where f.vehicle_name = %L', v_name))));
    end loop;

    -- Lo que se mide de un vencido se mide con el requisito de siempre en P: «Sonda DVE seguro», un
    -- archivo, bloqueante. Y P2 (la fase siguiente) pide lo mismo, sin tope.
    delete from public.vehicle_state_requirements where state_id = v_p;
    insert into public.vehicle_state_requirements
      (state_id, kind, document_type_id, is_blocking, min_files, max_files, created_by)
    values (v_p, 'document', v_t1, true, 1, 1, v_owner),
           (v_p2s, 'document', v_t1, true, 1, null, v_owner);

    -- ── 2b. Vence estando adentro: no se mueve, no se rechaza nada, queda fuera de regla ──
    insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
    values ('SONDADVEADENTRO' || v_tag, 'Sonda DVE adentro', 'X', 'Y', v_owner, v_owner, v_p)
    returning id into v_veh;
    insert into public.vehicle_documents (vehicle_id, document_type_id, status, mime_type, expires_on)
    values (v_veh, v_t1, 'approved', 'application/pdf', v_hoy) returning id into v_d1;
    v_steps := jsonb_build_object('venceHoy', jsonb_build_object(
      'kept', pg_temp.kept_labels(public._vehicle_phase_kept(v_veh)),
      'outOfRule', pg_temp.json_as(v_owner, format(
        'select to_jsonb(o.missing_docs) from public.vehicle_out_of_rule(%L::uuid, array[%L::uuid]) o', v_p, v_veh)),
      'aLaSiguiente', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L::uuid, %L::uuid)', v_veh, v_p2s))));
    -- Pasa el día: el vencimiento queda en el pasado (no es una escritura de nadie: se simula moviendo la
    -- fecha como el servidor, que es lo mismo que mañana le pasa a la de hoy).
    update public.vehicle_documents set expires_on = v_hoy - 1 where id = v_d1;
    v_steps := v_steps || jsonb_build_object('vencio', jsonb_build_object(
      'state', (select s2.name from public.vehicles v join public.vehicle_states s2 on s2.id = v.current_state_id where v.id = v_veh),
      'kept', pg_temp.kept_labels(public._vehicle_phase_kept(v_veh)),
      'outOfRule', pg_temp.json_as(v_owner, format(
        'select to_jsonb(o.missing_docs) from public.vehicle_out_of_rule(%L::uuid, array[%L::uuid]) o', v_p, v_veh)),
      'missing', (select coalesce(jsonb_agg(to_jsonb(m)), '[]'::jsonb) from public._vehicle_out_of_rule_missing(v_veh) m),
      'aLaSiguiente', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L::uuid, %L::uuid)', v_veh, v_p2s)),
      'inbox', pg_temp.json_as(v_owner,
        'select jsonb_build_object(''next'', f.next_state_name, ''blocked'', f.is_blocked, ''missing'', f.missing_blocking_docs)
           from public.logistics_inbox_facts(false) f where f.name = ''Sonda DVE adentro'''),
      -- Borrar el vencido no frena: ya no contaba (H2 compara antes y después con la misma cuenta).
      'borrarElVencido', pg_temp.as_user(v_owner, format('select public.delete_vehicle_document(%L)', v_d1))));
    -- Se renueva: uno nuevo, aprobado y vigente.
    insert into public.vehicle_documents (vehicle_id, document_type_id, status, mime_type, expires_on)
    values (v_veh, v_t1, 'approved', 'application/pdf', v_hoy + 365);
    v_steps := v_steps || jsonb_build_object('renovado', jsonb_build_object(
      'outOfRule', pg_temp.json_as(v_owner, format(
        'select to_jsonb(o.missing_docs) from public.vehicle_out_of_rule(%L::uuid, array[%L::uuid]) o', v_p, v_veh)),
      'aLaSiguiente', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L::uuid, %L::uuid)', v_veh, v_p2s))));
    v_venc := jsonb_build_object('cases', v_cases, 'adentro', v_steps);

    -- ── 2c. Corregir el vencimiento hacia atrás: se guarda (H2 no mira la fecha), queda auditado con
    --        el antes y el después, y el vehículo queda fuera de regla ──
    insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
    values ('SONDADVECORR' || v_tag, 'Sonda DVE corregir', 'X', 'Y', v_owner, v_owner, v_p)
    returning id into v_veh;
    insert into public.vehicle_documents (vehicle_id, document_type_id, status, mime_type, issued_at, expires_on)
    values (v_veh, v_t1, 'approved', 'application/pdf', v_hoy - 30, v_hoy + 10) returning id into v_d1;
    v_steps := jsonb_build_object(
      'antes', pg_temp.json_as(v_owner, format(
        'select to_jsonb(o.missing_docs) from public.vehicle_out_of_rule(%L::uuid, array[%L::uuid]) o', v_p, v_veh)),
      'haciaAtras', pg_temp.as_user(v_owner, format(
        'update public.vehicle_documents set expires_on = %L::date where id = %L', v_hoy - 5, v_d1), true),
      'despues', pg_temp.json_as(v_owner, format(
        'select to_jsonb(o.missing_docs) from public.vehicle_out_of_rule(%L::uuid, array[%L::uuid]) o', v_p, v_veh)),
      'mismoValor', pg_temp.as_user(v_owner, format(
        'update public.vehicle_documents set expires_on = %L::date where id = %L', v_hoy - 5, v_d1), true),
      'otraColumna', pg_temp.as_user(v_owner, format(
        'update public.vehicle_documents set notes = ''sonda'' where id = %L', v_d1), true),
      'antesDeLaEmision', pg_temp.as_user(v_owner, format(
        'update public.vehicle_documents set expires_on = %L::date where id = %L', v_hoy - 31, v_d1)),
      -- Quien no tiene logistics.document.write (el asesor) no la cambia: la RLS deja 0 filas.
      'asesorFilas', pg_temp.json_as(v_advisor, format(
        'with u as (update public.vehicle_documents set expires_on = %L::date where id = %L returning 1)
         select to_jsonb(count(*)) from u', v_hoy + 99, v_d1)),
      -- El asesor sin alcance tampoco la ve.
      'asesorVe', pg_temp.json_as(v_advisor, format(
        'select to_jsonb(count(*)) from public.vehicle_documents where vehicle_id = %L', v_veh)));
    -- La auditoría se lee en una sentencia APARTE: una subconsulta de la misma sentencia que llamó a las
    -- escrituras mira la foto del comienzo de esa sentencia y no las ve.
    v_steps := v_steps || jsonb_build_object('auditoria', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'action', a.action, 'table', a.target_table, 'byOwner', a.actor_id = v_owner,
               'keys', (select jsonb_agg(k order by k) from jsonb_object_keys(a.new_data) k),
               'before', (a.old_data ->> 'expires_on')::date - v_hoy,
               'after', (a.new_data ->> 'expires_on')::date - v_hoy,
               'sameVehicle', (a.new_data ->> 'vehicle_id')::uuid = v_veh) order by a.id), '[]'::jsonb)
        from public.audit_logs a where a.target_id = v_d1));
    v_venc := v_venc || jsonb_build_object('corregir', v_steps);

    -- ── 2d. Renovación anticipada con un requisito de un archivo, y «Archivar el anterior» ──
    insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
    values ('SONDADVERENO' || v_tag, 'Sonda DVE renovar', 'X', 'Y', v_owner, v_owner, v_r)
    returning id into v_veh;
    insert into public.vehicle_documents (vehicle_id, document_type_id, status, mime_type, expires_on)
    values (v_veh, v_t1, 'approved', 'application/pdf', v_hoy + 5) returning id into v_d1;
    insert into public.vehicle_documents (vehicle_id, document_type_id, status, mime_type, expires_on)
    values (v_veh, v_t1, 'uploaded', 'application/pdf', v_hoy + 365) returning id into v_d2;
    v_steps := jsonb_build_object(
      'nuevoPorRevisar', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L::uuid, %L::uuid)', v_veh, v_p)),
      'aprobarElNuevo', pg_temp.as_user(v_owner, format(
        'update public.vehicle_documents set status = ''approved'' where id = %L', v_d2), true),
      'dosVigentes', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L::uuid, %L::uuid)', v_veh, v_p)),
      'archivarElAnterior', pg_temp.as_user(v_owner, format('select public.delete_vehicle_document(%L)', v_d1), true),
      'despuesDeArchivar', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L::uuid, %L::uuid)', v_veh, v_p)));
    -- Adentro de la fase: archivar el anterior ANTES de aprobar el nuevo lo frena H2; después, no.
    insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
    values ('SONDADVERENA' || v_tag, 'Sonda DVE renovar adentro', 'X', 'Y', v_owner, v_owner, v_p)
    returning id into v_veh;
    insert into public.vehicle_documents (vehicle_id, document_type_id, status, mime_type, expires_on)
    values (v_veh, v_t1, 'approved', 'application/pdf', v_hoy + 5) returning id into v_d1;
    insert into public.vehicle_documents (vehicle_id, document_type_id, status, mime_type, expires_on)
    values (v_veh, v_t1, 'uploaded', 'application/pdf', v_hoy + 365) returning id into v_d2;
    v_steps := v_steps || jsonb_build_object(
      'adentroArchivarAntes', pg_temp.as_user(v_owner, format('select public.delete_vehicle_document(%L)', v_d1)),
      'adentroAprobarElNuevo', pg_temp.as_user(v_owner, format(
        'update public.vehicle_documents set status = ''approved'' where id = %L', v_d2), true),
      'adentroArchivarDespues', pg_temp.as_user(v_owner, format('select public.delete_vehicle_document(%L)', v_d1), true));
    v_steps := v_steps || jsonb_build_object(
      'adentroQueda', pg_temp.kept_labels(public._vehicle_phase_kept(v_veh)),
      'adentroVivos', (select count(*) from public.vehicle_documents
                        where vehicle_id = v_veh and deleted_at is null));
    v_venc := v_venc || jsonb_build_object('renovar', v_steps);

    -- ── 2e. El CHECK contra la emisión (fechas fijas: no dependen de hoy) ──
    insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
    values ('SONDADVECHK' || v_tag, 'Sonda DVE check', 'X', 'Y', v_owner, v_owner, v_r)
    returning id into v_veh;
    v_venc := v_venc || jsonb_build_object('check', jsonb_build_object(
      'antesDeLaEmision', pg_temp.as_user(v_owner, format(
        'insert into public.vehicle_documents (vehicle_id, document_type_id, status, issued_at, expires_on)
         values (%L, %L, ''uploaded'', ''2026-10-05'', ''2026-10-04'')', v_veh, v_t1)),
      'elMismoDia', pg_temp.as_user(v_owner, format(
        'insert into public.vehicle_documents (vehicle_id, document_type_id, status, issued_at, expires_on)
         values (%L, %L, ''uploaded'', ''2026-10-05'', ''2026-10-05'')', v_veh, v_t1)),
      'sinEmision', pg_temp.as_user(v_owner, format(
        'insert into public.vehicle_documents (vehicle_id, document_type_id, status, expires_on)
         values (%L, %L, ''uploaded'', ''2020-01-01'')', v_veh, v_t1)),
      'sinVencimiento', pg_temp.as_user(v_owner, format(
        'insert into public.vehicle_documents (vehicle_id, document_type_id, status, issued_at)
         values (%L, %L, ''uploaded'', ''2026-10-05'')', v_veh, v_t1))));

    -- ── 2f. El borde: un documento vence al terminar el día D EN LA PAZ (UTC-4, sin horario de verano).
    --        Entre las 20:00 y las 24:00 de La Paz, UTC ya es el día siguiente: la expresión de la cuenta
    --        sigue dando D; current_date (con la sesión en UTC, la de Supabase) daría D+1. now() no se puede
    --        mover adentro de la base: se evalúa la MISMA expresión en instantes fijos. Que las copias usen
    --        esta expresión y no current_date lo fija el test de texto. ──
    set local timezone = 'UTC';
    v_venc := v_venc || jsonb_build_object('borde', (
      select jsonb_object_agg(x.label, jsonb_build_object(
               'laPaz', (x.ts at time zone 'America/La_Paz')::date::text,
               'utc', x.ts::date::text,
               'venceElOchoVale', ('2026-10-08'::date >= (x.ts at time zone 'America/La_Paz')::date)))
        from (values ('19:59', '2026-10-08 23:59:00+00'::timestamptz),
                     ('20:00', '2026-10-09 00:00:00+00'::timestamptz),
                     ('23:59', '2026-10-09 03:59:00+00'::timestamptz),
                     ('24:00', '2026-10-09 04:00:00+00'::timestamptz)) x(label, ts)));
    reset timezone;

    -- ── 2g. El «cuántos quedarían» y la interna de H3 cuentan el vencido como faltante ──
    for v_variant, v_n in values ('vigente', 30), ('vencido', -1), ('sinFecha', null::int) loop
      insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
      values ('SONDADVEIMP' || v_variant || v_tag, 'Sonda DVE impacto ' || v_variant, 'X', 'Y', v_owner, v_owner, v_q)
      returning id into v_veh;
      insert into public.vehicle_documents (vehicle_id, document_type_id, status, mime_type, expires_on)
      values (v_veh, v_t1, 'approved', 'application/pdf', v_hoy + v_n);
      v_unmet := coalesce(v_venc -> 'unmet', '{}'::jsonb) || jsonb_build_object(v_variant,
        to_jsonb(public._vehicle_requirement_unmet(v_veh, 'document', null, v_t1, 1, 1, null)));
      v_venc := v_venc || jsonb_build_object('unmet', v_unmet);
    end loop;
    insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
    values ('SONDADVEIMPN' || v_tag, 'Sonda DVE impacto ninguno', 'X', 'Y', v_owner, v_owner, v_q);
    v_venc := v_venc || jsonb_build_object('impact', pg_temp.json_as(v_owner, format(
      'select to_jsonb(i) from public.vehicle_requirement_impact(%L::uuid, ''document'', null, %L::uuid, 1, 1, null) i', v_q, v_t1)));

    -- ── 2h. La papelera esconde los documentos y sus fechas (la RESTRICTIVE de siempre) ──
    select v.id into v_veh from public.vehicles v where v.name = 'Sonda DVE impacto vencido';
    insert into public.trash_batches (kind, note, created_by, purge_after)
    values ('single', 'sonda de test/sql-parity/documentos-vencidos-probe.ts', v_owner, now() + interval '30 days')
    returning id into v_batch;
    update public.vehicles set deleted_at = now(), deleted_by = v_owner, trash_batch_id = v_batch where id = v_veh;
    v_venc := v_venc || jsonb_build_object('papelera', jsonb_build_object(
      'ownerVe', pg_temp.json_as(v_owner, format(
        'select to_jsonb(count(*)) from public.vehicle_documents where vehicle_id = %L', v_veh)),
      'ownerVeConFecha', pg_temp.json_as(v_owner, format(
        'select to_jsonb(count(*)) from public.vehicle_documents where vehicle_id = %L and expires_on is not null', v_veh))));
  end if;

  -- Normalización: la marca del lote no entra al snapshot.
  v_out := jsonb_build_object('mismoComportamiento', v_same, 'vencido', v_venc);
  v_out := replace(v_out::text, v_tag, 'TAG')::jsonb;
  insert into _sonda_dve (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_dve;

rollback;
`
}

export function parseDocumentosVencidosProbe(
  raw: string,
): DocumentosVencidosProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de documentos vencidos no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as DocumentosVencidosProbeSnapshot
}
