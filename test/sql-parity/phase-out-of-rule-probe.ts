/**
 * Sonda de COMPORTAMIENTO de «fuera de regla» (H3 de `docs/DECISIONES.md` › «Flujos por origen»; migración
 * 20261005100000). Hermana de `china-documents-probe.ts` (C5: los mismos casos en los dos flujos) y
 * de `part-item-documents-probe.ts` (B6). Corre dentro de un `BEGIN … ROLLBACK` desde
 * `pnpm gen:sql-snapshot`; al snapshot llegan SQLSTATE, mensajes, etiquetas y conteos de fixtures
 * de nombre fijo, nunca uuids ni `now()`.
 *
 * LA PREGUNTA. «Quien figura fuera de regla en P es exactamente quien la RPC de cambio de fase no
 * dejaría entrar a P por requisitos.» Para medirlo se corre la RPC DE VERDAD —no un espejo— sobre
 * la MISMA entidad con los MISMOS datos:
 *
 *   1. con la entidad parada en P, se lee `vehicle_out_of_rule` / `china_unit_out_of_rule` /
 *      `part_item_out_of_rule` como el dueño;
 *   2. se la devuelve a un origen R (la fase desde la que hay una transición a P) y se llama a
 *      `change_vehicle_state` / `change_china_unit_state` / `change_part_item_state` hacia P;
 *   3. se compara: figura en la lista ⇔ la RPC rechaza, y el mensaje de la RPC es BYTE A BYTE el que
 *      se arma con las dos listas del lector («Faltan documentos obligatorios para "P": …»).
 *
 * Los datos y los documentos se cargan con la entidad parada en R (donde no hay requisitos), así que
 * ninguna escritura de la fixture roza la regla de H2.
 *
 * LOS CASOS son los mismos en los tres flujos (la unidad de dato es la naviera y el contenedor, que
 * los tres tienen): todo cumplido, un dato vacío o en blanco, un documento ausente, sin aprobar,
 * rechazado, borrado, por debajo del mínimo, por encima del tope y en un formato que no es, el orden
 * de los documentos, dato y documento a la vez, un requisito que sólo avisa y una fase sin requisitos.
 *
 * LO QUE LA RPC RECHAZA Y EL LECTOR NO (las exclusiones, declaradas y medidas aparte en
 * `exclusions`): un vehículo en la papelera (la RPC dice «no encontrado»), un repuesto en stock, un
 * requisito `project.*` de un repuesto y una espera bloqueante (H10).
 *
 * Y LO QUE ES SÓLO DEL LECTOR: el límite por fase con su total, el filtro por ids, y el «cuántos
 * quedarían» (`*_requirement_impact`) contra la lista que da el mismo requisito una vez bloqueante.
 */

export interface ProbeOutcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
}

export interface OutOfRuleCase {
  /** ¿Figura en la lista del lector? */
  listed: boolean
  fields: string[]
  docs: string[]
  /** Lo que respondió la RPC de cambio de fase hacia P. */
  rpc: ProbeOutcome
  /** Figura ⇔ la RPC rechaza, y el mensaje coincide byte a byte con el que arman las listas. */
  agrees: boolean
}

export interface PhaseOutOfRuleProbeSnapshot {
  /** Por flujo y por caso. */
  cases: Record<'vehicle' | 'china' | 'part', Record<string, OutOfRuleCase>>
  /** Lo que la RPC rechaza y el lector no, a propósito. */
  exclusions: Record<
    string,
    { listed: boolean; rpc: ProbeOutcome; fields?: string[] }
  >
  /** `limit`, `total`, el filtro por ids y el orden (en USA). */
  paging: Record<string, unknown>
  /** El «cuántos quedarían» contra la lista del mismo requisito una vez bloqueante, por flujo. */
  impact: Record<string, unknown>
}

export function phaseOutOfRuleProbeSql(): string {
  const cases = JSON.stringify([
    {
      name: 'todo-cumplido',
      reqs: [
        { k: 'field', key: 'carrier' },
        { k: 'field', key: 'container' },
        { k: 'doc', type: 'uno', min: 1 },
      ],
      carrier: true,
      container: 'CONT-1',
      docs: [{ type: 'uno', status: 'approved' }],
    },
    {
      name: 'dato-vacio',
      reqs: [
        { k: 'field', key: 'carrier' },
        { k: 'field', key: 'container' },
      ],
      carrier: false,
      container: 'CONT-1',
      docs: [],
    },
    {
      name: 'dato-en-blanco',
      reqs: [{ k: 'field', key: 'container' }],
      carrier: true,
      container: '   ',
      docs: [],
    },
    {
      name: 'dato-nulo',
      reqs: [{ k: 'field', key: 'container' }],
      carrier: true,
      container: null,
      docs: [],
    },
    {
      name: 'documento-ausente',
      reqs: [{ k: 'doc', type: 'uno', min: 1 }],
      docs: [],
    },
    {
      name: 'documento-sin-aprobar',
      reqs: [{ k: 'doc', type: 'uno', min: 1 }],
      docs: [{ type: 'uno', status: 'uploaded' }],
    },
    {
      name: 'documento-rechazado',
      reqs: [{ k: 'doc', type: 'uno', min: 1 }],
      docs: [{ type: 'uno', status: 'rejected' }],
    },
    {
      name: 'documento-borrado',
      reqs: [{ k: 'doc', type: 'uno', min: 1 }],
      docs: [{ type: 'uno', status: 'approved', deleted: true }],
    },
    {
      name: 'documento-bajo-el-minimo',
      reqs: [{ k: 'doc', type: 'uno', min: 2 }],
      docs: [{ type: 'uno', status: 'approved' }],
    },
    {
      name: 'documento-sobre-el-tope',
      reqs: [{ k: 'doc', type: 'uno', min: 1, max: 2 }],
      docs: [
        { type: 'uno', status: 'approved' },
        { type: 'uno', status: 'approved' },
        { type: 'uno', status: 'approved' },
      ],
    },
    {
      name: 'documento-en-el-tope',
      reqs: [{ k: 'doc', type: 'uno', min: 1, max: 2 }],
      docs: [
        { type: 'uno', status: 'approved' },
        { type: 'uno', status: 'approved' },
      ],
    },
    {
      name: 'documento-formato-que-no-es',
      reqs: [{ k: 'doc', type: 'uno', min: 1, mimes: ['application/pdf'] }],
      docs: [{ type: 'uno', status: 'approved', mime: 'image/png' }],
    },
    {
      name: 'documento-formato-que-es',
      reqs: [{ k: 'doc', type: 'uno', min: 1, mimes: ['application/pdf'] }],
      docs: [{ type: 'uno', status: 'approved', mime: 'application/pdf' }],
    },
    {
      name: 'documento-sin-formato-cuenta',
      reqs: [{ k: 'doc', type: 'uno', min: 1, mimes: ['application/pdf'] }],
      docs: [{ type: 'uno', status: 'approved', mime: null }],
    },
    {
      name: 'dos-documentos-en-orden',
      reqs: [
        { k: 'doc', type: 'uno', min: 1 },
        { k: 'doc', type: 'dos', min: 1 },
      ],
      docs: [],
    },
    {
      name: 'dato-y-documento',
      reqs: [
        { k: 'field', key: 'carrier' },
        { k: 'doc', type: 'uno', min: 1 },
      ],
      carrier: false,
      docs: [],
    },
    {
      name: 'solo-avisa',
      reqs: [
        { k: 'field', key: 'carrier', blocking: false },
        { k: 'doc', type: 'uno', min: 1, blocking: false },
      ],
      carrier: false,
      docs: [],
    },
    { name: 'sin-requisitos', reqs: [], carrier: false, docs: [] },
  ])

  return `
begin;

create temp table _sonda_h3 (payload jsonb) on commit drop;

-- Corre p_sql como p_uid (authenticated). p_keep = false: mide y deshace (RB000).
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
      v_msg   := sqlerrm;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return jsonb_build_object('sqlstate', v_state, 'message', v_msg);
end
$f$;

-- Corre p_sql (un SELECT que devuelve UN jsonb) como p_uid (authenticated) y devuelve ese jsonb.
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

-- El mensaje que arma la RPC de cambio de fase con lo que le falta a la entidad.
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

-- La medida: lectura con la entidad en P, vuelta a R, la RPC hacia P, y la comparación.
-- p_rows = un SELECT que devuelve UN jsonb {missing_fields, missing_docs} o ninguna fila.
create function pg_temp.measure(
  p_owner uuid, p_phase_name text, p_to_p text, p_to_r text, p_reader text, p_rpc text
) returns jsonb
language plpgsql as $f$
declare
  v_row      jsonb;
  v_fields   text[];
  v_docs     text[];
  v_rpc      jsonb;
  v_expected text;
  v_listed   boolean;
begin
  execute p_to_p;
  v_row := pg_temp.json_as(p_owner, p_reader);
  execute p_to_r;
  v_rpc := pg_temp.as_user(p_owner, p_rpc, false);
  v_listed := v_row is not null;
  v_fields := coalesce(array(select jsonb_array_elements_text(v_row -> 'missing_fields')), '{}');
  v_docs   := coalesce(array(select jsonb_array_elements_text(v_row -> 'missing_docs')), '{}');
  v_expected := pg_temp.expected_msg(p_phase_name, v_docs, v_fields);
  return jsonb_build_object(
    'listed', v_listed,
    'fields', to_jsonb(v_fields),
    'docs',   to_jsonb(v_docs),
    'rpc',    v_rpc,
    'agrees', (v_listed = ((v_rpc ->> 'sqlstate') is not null))
              and coalesce(v_rpc ->> 'message', '') = coalesce(v_expected, ''));
end
$f$;

do $sonda$
declare
  v_tag     constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 10);
  v_owner   uuid;
  v_co      uuid;
  c record; r record; d record;
  -- USA
  v_vs_r uuid; v_vs_p uuid; v_vdt1 uuid; v_vdt2 uuid; v_veh uuid; v_veh2 uuid; v_veh3 uuid;
  -- China
  v_cs_r uuid; v_cs_p uuid; v_cdt1 uuid; v_cdt2 uuid; v_unit uuid; v_unit2 uuid; v_unit3 uuid;
  -- Repuestos
  v_ps_r uuid; v_ps_p uuid; v_pdt1 uuid; v_pdt2 uuid; v_proj uuid; v_item uuid; v_item2 uuid; v_item3 uuid;
  v_cases_v jsonb := '{}'::jsonb;
  v_cases_c jsonb := '{}'::jsonb;
  v_cases_p jsonb := '{}'::jsonb;
  v_excl    jsonb := '{}'::jsonb;
  v_page    jsonb := '{}'::jsonb;
  v_impact  jsonb := '{}'::jsonb;
  v_row     jsonb;
  v_imp     jsonb;
  v_batch   uuid;
  v_proj2   uuid;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by email limit 1;
  if v_owner is null then
    raise exception 'La sonda H3 necesita un owner activo en el seed.';
  end if;
  insert into public.contact_companies (name, visibility, owner_id)
  values ('Sonda H3 naviera', 'shared', v_owner) returning id into v_co;

  -- ═══════════════════════════════════════════════════════════════════
  -- FIXTURES: una fase de origen (R) y una de destino (P) por flujo, con una transición R → P, y
  -- una entidad por flujo. Los nombres de fase y de tipo son los mismos en los tres.
  -- ═══════════════════════════════════════════════════════════════════
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_initial)
  values ('Sonda H3 origen', '{owner,admin}', v_owner, 9970, true) returning id into v_vs_r;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda H3 destino', '{owner,admin}', v_owner, 9971) returning id into v_vs_p;
  insert into public.vehicle_state_transitions (from_state_id, to_state_id, created_by)
  values (v_vs_r, v_vs_p, v_owner);
  insert into public.document_types (name) values ('Sonda H3 tipo uno') returning id into v_vdt1;
  insert into public.document_types (name) values ('Sonda H3 tipo dos') returning id into v_vdt2;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAH3A' || v_tag, 'Sonda H3 V1', 'X', 'Y', v_owner, v_owner, v_vs_r) returning id into v_veh;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAH3B' || v_tag, 'Sonda H3 V2', 'X', 'Y', v_owner, v_owner, v_vs_r) returning id into v_veh2;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAH3C' || v_tag, 'Sonda H3 V3', 'X', 'Y', v_owner, v_owner, v_vs_r) returning id into v_veh3;

  insert into public.china_unit_states (name, created_by, sort_order, is_initial)
  values ('Sonda H3 origen', v_owner, 9970, true) returning id into v_cs_r;
  insert into public.china_unit_states (name, created_by, sort_order)
  values ('Sonda H3 destino', v_owner, 9971) returning id into v_cs_p;
  insert into public.china_unit_state_transitions (from_state_id, to_state_id, created_by)
  values (v_cs_r, v_cs_p, v_owner);
  insert into public.china_document_types (name, sort_order, created_by)
  values ('Sonda H3 tipo uno', 9970, v_owner) returning id into v_cdt1;
  insert into public.china_document_types (name, sort_order, created_by)
  values ('Sonda H3 tipo dos', 9971, v_owner) returning id into v_cdt2;
  insert into public.china_units (model_label, client_name, current_state_id, created_by)
  values ('Sonda H3 U1', 'Cliente H3', v_cs_r, v_owner) returning id into v_unit;
  insert into public.china_units (model_label, client_name, current_state_id, created_by)
  values ('Sonda H3 U2', 'Cliente H3', v_cs_r, v_owner) returning id into v_unit2;
  insert into public.china_units (model_label, client_name, current_state_id, created_by)
  values ('Sonda H3 U3', 'Cliente H3', v_cs_r, v_owner) returning id into v_unit3;

  insert into public.part_states (name, created_by, sort_order, is_initial)
  values ('Sonda H3 origen', v_owner, 9970, true) returning id into v_ps_r;
  insert into public.part_states (name, created_by, sort_order)
  values ('Sonda H3 destino', v_owner, 9971) returning id into v_ps_p;
  insert into public.part_state_transitions (from_state_id, to_state_id, created_by)
  values (v_ps_r, v_ps_p, v_owner);
  insert into public.part_document_types (name, created_by) values ('Sonda H3 tipo uno', v_owner) returning id into v_pdt1;
  insert into public.part_document_types (name, created_by) values ('Sonda H3 tipo dos', v_owner) returning id into v_pdt2;
  insert into public.part_projects (vehicle_label, client_name, created_by)
  values ('Sonda H3 proyecto', 'Cliente H3', v_owner) returning id into v_proj;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_proj, 'Sonda H3 i1', v_ps_r, v_owner) returning id into v_item;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_proj, 'Sonda H3 i2', v_ps_r, v_owner) returning id into v_item2;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_proj, 'Sonda H3 i3', v_ps_r, v_owner) returning id into v_item3;

  -- ═══════════════════════════════════════════════════════════════════
  -- CASOS: los mismos en los tres flujos
  -- ═══════════════════════════════════════════════════════════════════
  for c in select e.value as def from jsonb_array_elements($cases$${cases}$cases$::jsonb) e
  loop
    -- Se limpia con las entidades en R (donde no hay requisitos: la regla de H2 no mira).
    delete from public.vehicle_state_requirements where state_id = v_vs_p;
    delete from public.china_unit_state_requirements where state_id = v_cs_p;
    delete from public.part_state_requirements where state_id = v_ps_p;
    delete from public.vehicle_documents where vehicle_id = v_veh;
    delete from public.china_unit_documents where unit_id = v_unit;
    delete from public.part_item_documents where item_id = v_item;
    delete from public.vehicle_transport where vehicle_id = v_veh;
    delete from public.china_unit_transport where unit_id = v_unit;
    update public.part_items set carrier_company_id = null, container_number = null where id = v_item;

    for r in select e.value as def from jsonb_array_elements(c.def -> 'reqs') e
    loop
      if r.def ->> 'k' = 'field' then
        insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking, created_by)
        values (v_vs_p, 'field',
                case r.def ->> 'key' when 'carrier' then 'transport.carrier' else 'transport.container_number' end,
                coalesce((r.def ->> 'blocking')::boolean, true), v_owner);
        insert into public.china_unit_state_requirements (state_id, kind, field_key, is_blocking, created_by)
        values (v_cs_p, 'field',
                case r.def ->> 'key' when 'carrier' then 'unit.carrier' else 'unit.container_number' end,
                coalesce((r.def ->> 'blocking')::boolean, true), v_owner);
        insert into public.part_state_requirements (state_id, kind, field_key, is_blocking, created_by)
        values (v_ps_p, 'field',
                case r.def ->> 'key' when 'carrier' then 'item.carrier' else 'item.container_number' end,
                coalesce((r.def ->> 'blocking')::boolean, true), v_owner);
      else
        insert into public.vehicle_state_requirements
          (state_id, kind, document_type_id, is_blocking, min_files, max_files, allowed_mime_types, created_by)
        values (v_vs_p, 'document', case r.def ->> 'type' when 'uno' then v_vdt1 else v_vdt2 end,
                coalesce((r.def ->> 'blocking')::boolean, true), (r.def ->> 'min')::int,
                nullif(r.def ->> 'max', '')::int,
                case when jsonb_typeof(r.def -> 'mimes') = 'array'
                     then array(select jsonb_array_elements_text(r.def -> 'mimes')) end, v_owner);
        insert into public.china_unit_state_requirements
          (state_id, kind, document_type_id, is_blocking, min_files, max_files, allowed_mime_types, created_by)
        values (v_cs_p, 'document', case r.def ->> 'type' when 'uno' then v_cdt1 else v_cdt2 end,
                coalesce((r.def ->> 'blocking')::boolean, true), (r.def ->> 'min')::int,
                nullif(r.def ->> 'max', '')::int,
                case when jsonb_typeof(r.def -> 'mimes') = 'array'
                     then array(select jsonb_array_elements_text(r.def -> 'mimes')) end, v_owner);
        insert into public.part_state_requirements
          (state_id, kind, document_type_id, is_blocking, min_files, max_files, allowed_mime_types, created_by)
        values (v_ps_p, 'document', case r.def ->> 'type' when 'uno' then v_pdt1 else v_pdt2 end,
                coalesce((r.def ->> 'blocking')::boolean, true), (r.def ->> 'min')::int,
                nullif(r.def ->> 'max', '')::int,
                case when jsonb_typeof(r.def -> 'mimes') = 'array'
                     then array(select jsonb_array_elements_text(r.def -> 'mimes')) end, v_owner);
      end if;
    end loop;

    -- Los datos: la naviera (con o sin) y el contenedor (texto, en blanco o nulo).
    if coalesce((c.def ->> 'carrier')::boolean, false) or (c.def ? 'container' and c.def ->> 'container' is not null) then
      insert into public.vehicle_transport (vehicle_id, carrier_company_id, container_number)
      values (v_veh, case when coalesce((c.def ->> 'carrier')::boolean, false) then v_co end, c.def ->> 'container');
      insert into public.china_unit_transport (unit_id, carrier_company_id, container_number)
      values (v_unit, case when coalesce((c.def ->> 'carrier')::boolean, false) then v_co end, c.def ->> 'container');
      update public.part_items
         set carrier_company_id = case when coalesce((c.def ->> 'carrier')::boolean, false) then v_co end,
             container_number = c.def ->> 'container'
       where id = v_item;
    end if;

    for d in
      select e.value as def, e.ordinality as n
        from jsonb_array_elements(c.def -> 'docs') with ordinality e(value, ordinality)
    loop
      insert into public.vehicle_documents (vehicle_id, document_type_id, status, mime_type, deleted_at)
      values (v_veh, case d.def ->> 'type' when 'uno' then v_vdt1 else v_vdt2 end,
              d.def ->> 'status', d.def ->> 'mime',
              case when coalesce((d.def ->> 'deleted')::boolean, false) then now() end);
      insert into public.china_unit_documents (unit_id, document_type_id, status, storage_path, mime_type, deleted_at)
      values (v_unit, case d.def ->> 'type' when 'uno' then v_cdt1 else v_cdt2 end,
              d.def ->> 'status', format('china/%s/doc-%s.bin', v_unit, d.n), d.def ->> 'mime',
              case when coalesce((d.def ->> 'deleted')::boolean, false) then now() end);
      insert into public.part_item_documents (item_id, document_type_id, status, storage_path, mime_type, deleted_at)
      values (v_item, case d.def ->> 'type' when 'uno' then v_pdt1 else v_pdt2 end,
              d.def ->> 'status', format('parts/%s/%s/doc-%s.bin', v_proj, v_item, d.n), d.def ->> 'mime',
              case when coalesce((d.def ->> 'deleted')::boolean, false) then now() end);
    end loop;

    v_cases_v := v_cases_v || jsonb_build_object(c.def ->> 'name', pg_temp.measure(
      v_owner, 'Sonda H3 destino',
      format('update public.vehicles set current_state_id = %L where id = %L', v_vs_p, v_veh),
      format('update public.vehicles set current_state_id = %L where id = %L', v_vs_r, v_veh),
      format('select to_jsonb(r) from public.vehicle_out_of_rule(%L::uuid, array[%L::uuid]) r', v_vs_p, v_veh),
      format('select public.change_vehicle_state(%L::uuid, %L::uuid)', v_veh, v_vs_p)));
    v_cases_c := v_cases_c || jsonb_build_object(c.def ->> 'name', pg_temp.measure(
      v_owner, 'Sonda H3 destino',
      format('update public.china_units set current_state_id = %L where id = %L', v_cs_p, v_unit),
      format('update public.china_units set current_state_id = %L where id = %L', v_cs_r, v_unit),
      format('select to_jsonb(r) from public.china_unit_out_of_rule(%L::uuid, array[%L::uuid]) r', v_cs_p, v_unit),
      format('select public.change_china_unit_state(%L::uuid, %L::uuid)', v_unit, v_cs_p)));
    v_cases_p := v_cases_p || jsonb_build_object(c.def ->> 'name', pg_temp.measure(
      v_owner, 'Sonda H3 destino',
      format('update public.part_items set current_state_id = %L where id = %L', v_ps_p, v_item),
      format('update public.part_items set current_state_id = %L where id = %L', v_ps_r, v_item),
      format('select to_jsonb(r) from public.part_item_out_of_rule(%L::uuid, array[%L::uuid]) r', v_ps_p, v_item),
      format('select public.change_part_item_state(%L::uuid, %L::uuid)', v_item, v_ps_p)));
  end loop;

  -- ═══════════════════════════════════════════════════════════════════
  -- EXCLUSIONES: lo que la RPC rechaza y el lector NO muestra
  -- ═══════════════════════════════════════════════════════════════════
  delete from public.vehicle_state_requirements where state_id = v_vs_p;
  delete from public.china_unit_state_requirements where state_id = v_cs_p;
  delete from public.part_state_requirements where state_id = v_ps_p;
  delete from public.vehicle_documents where vehicle_id = v_veh;
  delete from public.china_unit_documents where unit_id = v_unit;
  delete from public.part_item_documents where item_id = v_item;
  delete from public.vehicle_transport where vehicle_id = v_veh;
  delete from public.china_unit_transport where unit_id = v_unit;
  update public.part_items set carrier_company_id = null, container_number = null where id = v_item;

  -- Un vehículo en la papelera: no figura (y la RPC dice que no existe).
  insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking, created_by)
  values (v_vs_p, 'field', 'transport.carrier', true, v_owner);
  update public.vehicles set current_state_id = v_vs_p where id = v_veh;
  insert into public.trash_batches (kind, note, created_by, purge_after)
  values ('single', 'sonda de test/sql-parity/phase-out-of-rule-probe.ts', v_owner, now() + interval '30 days')
  returning id into v_batch;
  update public.vehicles set deleted_at = now(), deleted_by = v_owner, trash_batch_id = v_batch where id = v_veh;
  v_row := pg_temp.json_as(v_owner, format(
    'select to_jsonb(r) from public.vehicle_out_of_rule(%L::uuid, array[%L::uuid]) r', v_vs_p, v_veh));
  update public.vehicles set current_state_id = v_vs_r where id = v_veh;
  v_excl := v_excl || jsonb_build_object('vehiculo-en-la-papelera', jsonb_build_object(
    'listed', v_row is not null,
    'rpc', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L::uuid, %L::uuid)', v_veh, v_vs_p), false)));
  update public.vehicles set deleted_at = null, deleted_by = null, trash_batch_id = null where id = v_veh;

  -- Un repuesto en stock: no figura (la RPC no mira el stock y lo rechazaría).
  insert into public.part_state_requirements (state_id, kind, field_key, is_blocking, created_by)
  values (v_ps_p, 'field', 'item.carrier', true, v_owner);
  update public.part_items set surplus_at = now(), surplus_note = 'sonda H3', current_state_id = v_ps_p where id = v_item;
  v_row := pg_temp.json_as(v_owner, format(
    'select to_jsonb(r) from public.part_item_out_of_rule(%L::uuid, array[%L::uuid]) r', v_ps_p, v_item));
  update public.part_items set current_state_id = v_ps_r where id = v_item;
  v_excl := v_excl || jsonb_build_object('repuesto-en-stock', jsonb_build_object(
    'listed', v_row is not null,
    'rpc', pg_temp.as_user(v_owner, format('select public.change_part_item_state(%L::uuid, %L::uuid)', v_item, v_ps_p), false)));
  update public.part_items set surplus_at = null, surplus_note = null where id = v_item;

  -- Un requisito project.* de un repuesto: no se evalúa (la RPC lo rechaza). El item.* de al lado, sí.
  delete from public.part_state_requirements where state_id = v_ps_p;
  insert into public.part_state_requirements (state_id, kind, field_key, is_blocking, created_by)
  values (v_ps_p, 'field', 'project.client_paid', true, v_owner),
         (v_ps_p, 'field', 'item.carrier', true, v_owner);
  update public.part_items set current_state_id = v_ps_p where id = v_item;
  v_row := pg_temp.json_as(v_owner, format(
    'select to_jsonb(r) from public.part_item_out_of_rule(%L::uuid, array[%L::uuid]) r', v_ps_p, v_item));
  update public.part_items set current_state_id = v_ps_r where id = v_item;
  v_excl := v_excl || jsonb_build_object('repuesto-project-client-paid', jsonb_build_object(
    'listed', v_row is not null,
    'fields', coalesce(v_row -> 'missing_fields', '[]'::jsonb),
    'rpc', pg_temp.as_user(v_owner, format('select public.change_part_item_state(%L::uuid, %L::uuid)', v_item, v_ps_p), false)));
  delete from public.part_state_requirements where state_id = v_ps_p;

  -- Una espera bloqueante: tampoco entra (H10). El vehículo V2 tiene un proyecto con un repuesto en curso
  -- que todavía no llegó a la fase esperada: la RPC lo frena («Faltan esperas obligatorias»); el lector
  -- no la nombra como falta.
  delete from public.vehicle_state_requirements where state_id = v_vs_p;
  insert into public.part_projects (vehicle_id, vehicle_label, client_name, created_by)
  values (v_veh2, 'Sonda H3 proyecto USA', 'Cliente H3', v_owner) returning id into v_proj2;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_proj2, 'Sonda H3 i-espera', v_ps_r, v_owner);
  insert into public.vehicle_state_requirements (state_id, kind, wait_part_state_id, is_blocking, created_by)
  values (v_vs_p, 'wait', v_ps_p, true, v_owner);
  update public.vehicles set current_state_id = v_vs_p where id = v_veh2;
  v_row := pg_temp.json_as(v_owner, format(
    'select to_jsonb(r) from public.vehicle_out_of_rule(%L::uuid, array[%L::uuid]) r', v_vs_p, v_veh2));
  update public.vehicles set current_state_id = v_vs_r where id = v_veh2;
  v_excl := v_excl || jsonb_build_object('vehiculo-con-espera', jsonb_build_object(
    'listed', v_row is not null,
    'rpc', pg_temp.as_user(v_owner, format('select public.change_vehicle_state(%L::uuid, %L::uuid)', v_veh2, v_vs_p), false)));
  delete from public.vehicle_state_requirements where state_id = v_vs_p;

  -- ═══════════════════════════════════════════════════════════════════
  -- LÍMITE POR FASE, TOTAL, FILTRO POR IDS Y ORDEN (USA): tres vehículos sin naviera en P
  -- ═══════════════════════════════════════════════════════════════════
  delete from public.vehicle_state_requirements where state_id = v_vs_p;
  insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking, created_by)
  values (v_vs_p, 'field', 'transport.carrier', true, v_owner);
  update public.vehicles set current_state_id = v_vs_p where id in (v_veh, v_veh2, v_veh3);
  v_page := v_page || jsonb_build_object(
    'sinLimite', pg_temp.json_as(v_owner, format(
      'select jsonb_agg(jsonb_build_object(''name'', r.vehicle_name, ''fields'', r.missing_fields, ''total'', r.total) order by r.vehicle_name) from public.vehicle_out_of_rule(%L::uuid) r', v_vs_p)),
    'limite2', pg_temp.json_as(v_owner, format(
      'select jsonb_agg(jsonb_build_object(''name'', r.vehicle_name, ''total'', r.total) order by r.vehicle_name) from public.vehicle_out_of_rule(%L::uuid, null, 2) r', v_vs_p)),
    'porIds', pg_temp.json_as(v_owner, format(
      'select jsonb_agg(r.vehicle_name order by r.vehicle_name) from public.vehicle_out_of_rule(%L::uuid, array[%L::uuid, %L::uuid]) r', v_vs_p, v_veh2, v_veh3)),
    'otraFase', pg_temp.json_as(v_owner, format(
      'select count(*) from public.vehicle_out_of_rule(%L::uuid) r', v_vs_r)));

  -- ═══════════════════════════════════════════════════════════════════
  -- «CUÁNTOS QUEDARÍAN FUERA DE REGLA»: el requisito como candidato (no está en la tabla todavía), y
  -- el mismo requisito una vez bloqueante: el número es el de la lista.
  -- ═══════════════════════════════════════════════════════════════════
  -- USA: V1 con naviera, V2 y V3 sin.
  delete from public.vehicle_state_requirements where state_id = v_vs_p;
  update public.vehicles set current_state_id = v_vs_r where id in (v_veh, v_veh2, v_veh3);
  insert into public.vehicle_transport (vehicle_id, carrier_company_id) values (v_veh, v_co);
  update public.vehicles set current_state_id = v_vs_p where id in (v_veh, v_veh2, v_veh3);
  insert into public.vehicle_documents (vehicle_id, document_type_id, status, mime_type)
  select v_veh2, v_vdt1, 'approved', 'image/png';
  v_imp := jsonb_build_object(
    'candidatoDato', pg_temp.json_as(v_owner, format(
      'select to_jsonb(r) from public.vehicle_requirement_impact(%L::uuid, ''field'', ''transport.carrier'') r', v_vs_p)),
    'candidatoDocumento', pg_temp.json_as(v_owner, format(
      'select to_jsonb(r) from public.vehicle_requirement_impact(%L::uuid, ''document'', null, %L::uuid) r', v_vs_p, v_vdt1)),
    'candidatoDocumentoMin2', pg_temp.json_as(v_owner, format(
      'select to_jsonb(r) from public.vehicle_requirement_impact(%L::uuid, ''document'', null, %L::uuid, 2) r', v_vs_p, v_vdt1)),
    'candidatoDocumentoSoloPdf', pg_temp.json_as(v_owner, format(
      'select to_jsonb(r) from public.vehicle_requirement_impact(%L::uuid, ''document'', null, %L::uuid, 1, null, array[''application/pdf'']) r', v_vs_p, v_vdt1)),
    'claveQueNoEsDelCatalogo', pg_temp.json_as(v_owner, format(
      'select to_jsonb(r) from public.vehicle_requirement_impact(%L::uuid, ''field'', ''transport.no_existe'') r', v_vs_p)));
  insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking, created_by)
  values (v_vs_p, 'field', 'transport.carrier', true, v_owner);
  v_imp := v_imp || jsonb_build_object(
    'mismaListaDato', pg_temp.json_as(v_owner, format(
      'select count(*) from public.vehicle_out_of_rule(%L::uuid) r where r.missing_fields @> array[''Naviera'']', v_vs_p)));
  v_impact := v_impact || jsonb_build_object('vehicle', v_imp);

  -- China: U1 con naviera, U2 y U3 sin.
  update public.china_units set current_state_id = v_cs_r where id in (v_unit, v_unit2, v_unit3);
  delete from public.china_unit_transport where unit_id = v_unit;
  insert into public.china_unit_transport (unit_id, carrier_company_id) values (v_unit, v_co);
  update public.china_units set current_state_id = v_cs_p where id in (v_unit, v_unit2, v_unit3);
  v_imp := jsonb_build_object(
    'candidatoDato', pg_temp.json_as(v_owner, format(
      'select to_jsonb(r) from public.china_unit_requirement_impact(%L::uuid, ''field'', ''unit.carrier'') r', v_cs_p)),
    'candidatoDocumento', pg_temp.json_as(v_owner, format(
      'select to_jsonb(r) from public.china_unit_requirement_impact(%L::uuid, ''document'', null, %L::uuid) r', v_cs_p, v_cdt1)));
  insert into public.china_unit_state_requirements (state_id, kind, field_key, is_blocking, created_by)
  values (v_cs_p, 'field', 'unit.carrier', true, v_owner);
  v_imp := v_imp || jsonb_build_object(
    'mismaListaDato', pg_temp.json_as(v_owner, format(
      'select count(*) from public.china_unit_out_of_rule(%L::uuid) r where r.missing_fields @> array[''Naviera'']', v_cs_p)));
  v_impact := v_impact || jsonb_build_object('china', v_imp);

  -- Repuestos: I1 con naviera, I2 e I3 sin (y un project.* candidato, que no se evalúa).
  update public.part_items set current_state_id = v_ps_r where id in (v_item, v_item2, v_item3);
  update public.part_items set carrier_company_id = v_co where id = v_item;
  update public.part_items set current_state_id = v_ps_p where id in (v_item, v_item2, v_item3);
  v_imp := jsonb_build_object(
    'candidatoDato', pg_temp.json_as(v_owner, format(
      'select to_jsonb(r) from public.part_item_requirement_impact(%L::uuid, ''field'', ''item.carrier'') r', v_ps_p)),
    'candidatoDocumento', pg_temp.json_as(v_owner, format(
      'select to_jsonb(r) from public.part_item_requirement_impact(%L::uuid, ''document'', null, %L::uuid) r', v_ps_p, v_pdt1)),
    'candidatoProject', pg_temp.json_as(v_owner, format(
      'select to_jsonb(r) from public.part_item_requirement_impact(%L::uuid, ''field'', ''project.client_paid'') r', v_ps_p)));
  insert into public.part_state_requirements (state_id, kind, field_key, is_blocking, created_by)
  values (v_ps_p, 'field', 'item.carrier', true, v_owner);
  v_imp := v_imp || jsonb_build_object(
    'mismaListaDato', pg_temp.json_as(v_owner, format(
      'select count(*) from public.part_item_out_of_rule(%L::uuid) r where r.missing_fields @> array[''Naviera'']', v_ps_p)));
  v_impact := v_impact || jsonb_build_object('part', v_imp);

  insert into _sonda_h3 (payload) values (jsonb_build_object(
    'cases', jsonb_build_object('vehicle', v_cases_v, 'china', v_cases_c, 'part', v_cases_p),
    'exclusions', v_excl,
    'paging', v_page,
    'impact', v_impact));
end
$sonda$;

select payload::text from _sonda_h3;

rollback;
`
}

export function parsePhaseOutOfRuleProbe(
  raw: string,
): PhaseOutOfRuleProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de «fuera de regla» (H3) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as PhaseOutOfRuleProbeSnapshot
}
