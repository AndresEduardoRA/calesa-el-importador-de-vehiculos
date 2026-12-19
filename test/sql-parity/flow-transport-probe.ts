/**
 * Sonda de COMPORTAMIENTO de la oferta de transporte de un flujo (T1 de
 * `docs/DECISIONES.md` › «Flujos por origen», migración 20261003160000): `flow_transport_ports`,
 * `flow_transport_carriers`, `flow_transport_options`,
 * `flow_transport_carrier_candidates`, `set_flow_transport_offer` y el trigger
 * que impide encadenar la oferta compartida. Corre dentro de un
 * `BEGIN … ROLLBACK` desde `pnpm gen:sql-snapshot`; al snapshot llegan SQLSTATE,
 * mensajes y lo que se lee de vuelta (nunca uuids ni marcas de tiempo: lo que se
 * ofrece se lee por NOMBRE).
 *
 * QUÉ FIJA
 *
 *   · SIN OFERTA SE OFRECE TODO, MENOS LO NO DISPONIBLE. Con las tablas vacías,
 *     `flow_transport_options` devuelve lo que hoy ofrecen los selectores —todos
 *     los puertos, las navieras compartidas— menos el puerto `is_available =
 *     false`. Con una categoría «Naviera» marcada, sólo las de la categoría; nunca
 *     una empresa privada.
 *   · CON OFERTA, SÓLO ELLA. Cada lista se evalúa por separado (una lista vacía no
 *     restringe), y un puerto de la lista que no está disponible no se ofrece.
 *   · COMPARTIDA. «Repuestos usa la oferta de USA» se cumple al cambiar la de USA;
 *     las listas propias de quien comparte quedan guardadas y no se leen.
 *   · UN SOLO NIVEL. Compartir con un flujo que ya comparte, o mientras otro
 *     comparte con éste, da 23514 — por la RPC y por el trigger (escribiendo directo
 *     como postgres).
 *   · `set_flow_transport_offer`: sin la clave de configurar ESE flujo 42501
 *     (también China, cuya clave todavía no existe), flujo inexistente o compartido
 *     consigo mismo 22023, puerto o naviera inexistente o privada 22023, PT409 con
 *     un `updated_at` viejo, idempotente (no escribe ni audita), y lo que escribe,
 *     firma y audita.
 *   · LAS DOS TABLAS NO SE ESCRIBEN DIRECTO. Ni el dueño: INSERT, UPDATE y DELETE
 *     dan 42501. Borrar un puerto o una empresa la saca de toda oferta (CASCADE).
 *   · LA PRIMERA FILA nace con las reglas de hoy, y `set_flow_rule` no toca la
 *     oferta.
 *   · ACL. `anon` no ejecuta ninguna función nueva; `authenticated` ejecuta las tres
 *     RPC y no el trigger.
 */

/**
 * Cada entrada de `outcomes` es una de dos formas: el resultado de una llamada
 * (`{ sqlstate, message, hint, read }`, con `sqlstate: null` si terminó sin error) o
 * una lectura (`offered`: los nombres de las tres listas que ofrece un flujo, y
 * otras con la forma que cada caso documenta).
 */
export type FlowTransportOutcome = Record<string, unknown>

export interface FlowTransportProbeSnapshot {
  outcomes: Record<string, FlowTransportOutcome>
  acl: {
    anonExecute: string[]
    authenticatedExecute: string[]
  }
}

const FUNCTIONS = [
  'public.flow_transport_options(text)',
  'public.flow_transport_carrier_candidates(text)',
  'public.set_flow_transport_offer(text, uuid[], uuid[], uuid[], text, timestamp with time zone)',
  'public.enforce_flow_offer_no_chain()',
]

export function flowTransportProbeSql(): string {
  const fnList = FUNCTIONS.map((f) => `'${f}'`).join(',\n        ')
  return `
begin;

create temp table _sonda_oferta (payload jsonb) on commit drop;

-- Corre p_sql como p_uid (authenticated); después, como postgres, evalúa p_read
-- (un select que devuelve UN jsonb) y deshace todo. Devuelve {sqlstate, message, hint, read}.
create function pg_temp.run_as(p_uid uuid, p_sql text, p_read text default null) returns jsonb
language plpgsql as $f$
declare
  v_state text;
  v_msg   text;
  v_hint  text;
  v_read  jsonb;
begin
  begin
    perform set_config('request.jwt.claims',
      jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    execute p_sql;
    execute 'reset role';
    if p_read is not null then
      execute p_read into v_read;
    end if;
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
  return jsonb_build_object('sqlstate', v_state, 'message', v_msg, 'hint', v_hint, 'read', v_read);
end
$f$;

-- Lo mismo, pero SIN deshacer lo que escribe p_sql: para encadenar pasos. Un
-- error se informa igual y deja todo como estaba.
create function pg_temp.keep_as(p_uid uuid, p_sql text, p_read text default null) returns jsonb
language plpgsql as $f$
declare
  v_state text;
  v_msg   text;
  v_hint  text;
  v_read  jsonb;
begin
  begin
    perform set_config('request.jwt.claims',
      jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    execute p_sql;
    execute 'reset role';
    if p_read is not null then
      execute p_read into v_read;
    end if;
  exception
    when others then
      get stacked diagnostics v_hint = pg_exception_hint;
      v_state := sqlstate;
      v_msg   := sqlerrm;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return jsonb_build_object('sqlstate', v_state, 'message', v_msg, 'hint', v_hint, 'read', v_read);
end
$f$;

-- Lo que ofrece un flujo, como lo ve quien edita su transporte: los NOMBRES de
-- las tres listas y si hay categoría marcada. Corre como el actor, sin deshacer.
create function pg_temp.offered(p_uid uuid, p_flow text) returns jsonb
language plpgsql as $f$
declare
  v_o jsonb;
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v_o := public.flow_transport_options(p_flow);
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return jsonb_build_object(
    'origin', (select coalesce(jsonb_agg(e ->> 'name' order by e ->> 'name'), '[]'::jsonb) from jsonb_array_elements(v_o -> 'originPorts') e),
    'destination', (select coalesce(jsonb_agg(e ->> 'name' order by e ->> 'name'), '[]'::jsonb) from jsonb_array_elements(v_o -> 'destinationPorts') e),
    'carriers', (select coalesce(jsonb_agg(e ->> 'name' order by e ->> 'name'), '[]'::jsonb) from jsonb_array_elements(v_o -> 'carriers') e),
    'hasMarkedCategory', v_o -> 'hasMarkedCategory',
    'keys', (select jsonb_agg(k order by k) from jsonb_object_keys(v_o) k),
    'fields', (select jsonb_agg(distinct k order by k) from jsonb_array_elements(v_o -> 'originPorts') e, jsonb_object_keys(e) k));
end
$f$;

do $sonda$
declare
  v_owner  uuid;
  v_admin  uuid;
  v_adv    uuid;
  v_out    jsonb := '{}'::jsonb;
  v_ports  uuid[];
  v_pa     uuid;  -- «Port of Houston»: disponible
  v_pb     uuid;  -- «Port of Long Beach»: disponible
  v_pc     uuid;  -- «Puerto de San Antonio»: NO disponible (la sonda lo fabrica)
  v_cat    uuid;
  v_co_a   uuid;
  v_co_b   uuid;
  v_co_x   uuid;  -- compartida, fuera de la categoría
  v_co_p   uuid;  -- privada
  v_ts     timestamptz;
  v_audits bigint;
  v_all_available int;
  v_shared int;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by email limit 1;
  select id into v_admin from public.profiles
   where role = 'admin' and is_active and not is_blocked order by email limit 1;
  select id into v_adv from public.profiles
   where role = 'advisor' and is_active and not is_blocked order by email limit 1;
  if v_owner is null or v_admin is null or v_adv is null then
    raise exception 'La sonda de la oferta de transporte necesita un owner, un admin y un asesor activos en el seed.';
  end if;

  -- Los puertos son fixtures de la sonda: el seed trae los de producción, con otros nombres.
  insert into public.ports (name, country, latitude, longitude, is_available, color, created_by)
  values ('Port of Houston', 'Estados Unidos', 29.7464, -95.2678, true, '#fdba74', v_owner)
  returning id into v_pa;
  insert into public.ports (name, country, latitude, longitude, is_available, color, created_by)
  values ('Port of Long Beach', 'Estados Unidos', 33.7542, -118.2161, true, '#f97316', v_owner)
  returning id into v_pb;
  insert into public.ports (name, country, latitude, longitude, is_available, color, created_by)
  values ('Puerto de San Antonio', 'Chile', -33.5934, -71.6123, false, '#94a3b8', v_owner)
  returning id into v_pc;

  -- La sonda parte de «sin oferta, sin filas, sin categoría marcada».
  delete from public.flow_transport_ports;
  delete from public.flow_transport_carriers;
  delete from public.flow_settings;
  -- La categoría de navieras es la que marca purpose_key = 'naviera' (en producción se llama
  -- «Navieras»): se toma ANTES de limpiar la marca.
  select id into v_cat from public.contact_categories where purpose_key = 'naviera';
  update public.contact_categories set purpose_key = null where purpose_key = 'naviera';

  -- Empresas propias de la sonda, con nombres que se ordenan primero.
  insert into public.contact_companies (name, visibility, owner_id) values ('!Sonda Naviera A', 'shared', v_owner) returning id into v_co_a;
  insert into public.contact_companies (name, visibility, owner_id) values ('!Sonda Naviera B', 'shared', v_owner) returning id into v_co_b;
  insert into public.contact_companies (name, visibility, owner_id) values ('!Sonda Otra', 'shared', v_owner) returning id into v_co_x;
  insert into public.contact_companies (name, visibility, owner_id) values ('!Sonda Privada', 'private', v_owner) returning id into v_co_p;
  insert into public.contact_company_categories (company_id, category_id) values (v_co_a, v_cat), (v_co_b, v_cat), (v_co_p, v_cat);

  select count(*) into v_all_available from public.ports where is_available;
  select count(*) into v_shared from public.contact_companies where visibility = 'shared';
  select count(*) into v_audits from public.audit_logs where action = 'flow_transport_offer_updated';

  -- ── 1. Sin oferta se ofrece todo, menos lo no disponible ────────────────────
  v_out := v_out || jsonb_build_object(
    'noOfferUsa', pg_temp.offered(v_owner, 'usa'),
    'noOfferParts', pg_temp.offered(v_owner, 'parts'),
    'noOfferCounts', jsonb_build_object(
      'portsAvailable', v_all_available,
      'portsTotal', (select count(*) from public.ports),
      'sharedCompanies', v_shared,
      'rows', (select count(*) from public.flow_settings)));

  -- Con una categoría «Naviera» marcada, sólo las de la categoría y nunca una privada.
  update public.contact_categories set purpose_key = 'naviera' where id = v_cat;
  v_out := v_out || jsonb_build_object('markedCategory', pg_temp.offered(v_owner, 'usa'));

  -- ── 2. La puerta: quién puede leer y quién escribir ─────────────────────────
  v_out := v_out || jsonb_build_object(
    'optionsAdvisor', pg_temp.run_as(v_adv, $q$select public.flow_transport_options('usa')$q$),
    -- C2 (#5 de §14): china.unit.write —la clave que abre las opciones de transporte de China— nace en
    -- dueño y admin, así que la puerta se mide con un asesor sin clave (42501) y los dos que la tienen
    -- la cruzan. Hasta C1 nadie tenía la clave y el caso corría como dueño.
    'optionsChinaAdvisor', pg_temp.run_as(v_adv, $q$select public.flow_transport_options('china')$q$),
    'optionsChinaOwner', pg_temp.run_as(v_owner, $q$select public.flow_transport_options('china')$q$),
    'optionsChinaAdmin', pg_temp.run_as(v_admin, $q$select public.flow_transport_options('china')$q$),
    'optionsUnknownFlow', pg_temp.run_as(v_owner, $q$select public.flow_transport_options('motos')$q$),
    'optionsNullFlow', pg_temp.run_as(v_owner, $q$select public.flow_transport_options(null)$q$),
    'setAdvisor', pg_temp.run_as(v_adv, $q$select public.set_flow_transport_offer('usa', '{}', '{}', '{}')$q$,
      $q$select jsonb_build_object('rows', (select count(*) from public.flow_settings),
                                    'ports', (select count(*) from public.flow_transport_ports))$q$),
    'setChinaAdvisor', pg_temp.run_as(v_adv, $q$select public.set_flow_transport_offer('china', '{}', '{}', '{}')$q$),
    -- C1 (#5 de §14): el dueño y el admin ya tienen flows.china.write, así que cruzan la puerta y
    -- la RPC escribe la fila y el puerto de China (se lee antes de deshacer: run_as no deja nada).
    'setChinaOwner', pg_temp.run_as(v_owner,
      format($q$select public.set_flow_transport_offer('china', array[%L::uuid], '{}', '{}')$q$, v_pa),
      $q$select jsonb_build_object('rows', (select count(*) from public.flow_settings where flow_key = 'china'),
                                    'ports', (select count(*) from public.flow_transport_ports where flow_key = 'china'))$q$),
    'setChinaAdmin', pg_temp.run_as(v_admin,
      format($q$select public.set_flow_transport_offer('china', array[%L::uuid], '{}', '{}')$q$, v_pa),
      $q$select jsonb_build_object('rows', (select count(*) from public.flow_settings where flow_key = 'china'),
                                    'ports', (select count(*) from public.flow_transport_ports where flow_key = 'china'))$q$),
    'setUnknownFlow', pg_temp.run_as(v_owner, $q$select public.set_flow_transport_offer('motos', '{}', '{}', '{}')$q$),
    'setNullFlow', pg_temp.run_as(v_owner, $q$select public.set_flow_transport_offer(null, '{}', '{}', '{}')$q$),
    'setSelfShare', pg_temp.run_as(v_owner, $q$select public.set_flow_transport_offer('usa', '{}', '{}', '{}', 'usa')$q$),
    'setUnknownShare', pg_temp.run_as(v_owner, $q$select public.set_flow_transport_offer('usa', '{}', '{}', '{}', 'motos')$q$),
    'candidatesAdvisor', pg_temp.run_as(v_adv, $q$select public.flow_transport_carrier_candidates('usa')$q$),
    'candidatesUnknownFlow', pg_temp.run_as(v_owner, $q$select public.flow_transport_carrier_candidates('motos')$q$));

  -- Quien ve la pestaña por rol (admin) o configura el flujo ve a quién elegir.
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v_out := v_out || jsonb_build_object('candidatesOwner', (
    select jsonb_build_object(
      'carriers', (select coalesce(jsonb_agg(e ->> 'name' order by e ->> 'name'), '[]'::jsonb)
                     from jsonb_array_elements(public.flow_transport_carrier_candidates('parts') -> 'options') e
                    where e ->> 'name' like '!Sonda%'),
      'hasMarkedCategory', public.flow_transport_carrier_candidates('parts') -> 'hasMarkedCategory')));
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);

  -- Un puerto o una naviera que no existe, o una naviera privada, se rechaza.
  v_out := v_out || jsonb_build_object(
    'setUnknownPort', pg_temp.run_as(v_owner,
      $q$select public.set_flow_transport_offer('usa', array['00000000-0000-0000-0000-00000000dead'::uuid], '{}', '{}')$q$),
    'setUnknownCarrier', pg_temp.run_as(v_owner,
      $q$select public.set_flow_transport_offer('usa', '{}', '{}', array['00000000-0000-0000-0000-00000000dead'::uuid])$q$),
    'setPrivateCarrier', pg_temp.run_as(v_owner,
      format($q$select public.set_flow_transport_offer('usa', '{}', '{}', array[%L::uuid])$q$, v_co_p)));
  -- Ninguno de los rechazos de arriba escribió nada: ni la fila del flujo ni las listas.
  v_out := v_out || jsonb_build_object('afterRejections', jsonb_build_object(
    'rows', (select count(*) from public.flow_settings),
    'ports', (select count(*) from public.flow_transport_ports),
    'carriers', (select count(*) from public.flow_transport_carriers)));

  -- ── 3. Con oferta, sólo ella ────────────────────────────────────────────────
  -- USA: origen Houston; destino Long Beach y San Antonio (no disponible); navieras A.
  v_out := v_out || jsonb_build_object(
    'setUsaOffer', pg_temp.keep_as(v_owner,
      format($q$select public.set_flow_transport_offer('usa', array[%L::uuid], array[%L::uuid, %L::uuid], array[%L::uuid])$q$,
             v_pa, v_pb, v_pc, v_co_a),
      format($q$select jsonb_build_object(
          'row', (select to_jsonb(s) - 'updated_at' - 'updated_by' from public.flow_settings s where flow_key = 'usa'),
          'updatedByIsActor', (select updated_by from public.flow_settings where flow_key = 'usa') is not null,
          'ports', (select count(*) from public.flow_transport_ports where flow_key = 'usa'),
          'origin', (select count(*) from public.flow_transport_ports where flow_key = 'usa' and role = 'origin'),
          'destination', (select count(*) from public.flow_transport_ports where flow_key = 'usa' and role = 'destination'),
          'carriers', (select count(*) from public.flow_transport_carriers where flow_key = 'usa'),
          'audit', (select jsonb_build_object('action', action, 'targetTable', target_table, 'old', old_data, 'new', new_data)
                      from public.audit_logs where action = 'flow_transport_offer_updated' order by id desc limit 1),
          'audits', (select count(*) from public.audit_logs where action = 'flow_transport_offer_updated') - %s)$q$, v_audits)),
    'offerUsa', pg_temp.offered(v_owner, 'usa'),
    -- Repuestos no tiene oferta propia: sigue ofreciendo todo.
    'offerPartsUntouched', pg_temp.offered(v_owner, 'parts'));

  -- Una sola lista restringida: las otras dos siguen ofreciendo todo.
  perform pg_temp.keep_as(v_owner, format($q$select public.set_flow_transport_offer('usa', array[%L::uuid], '{}', '{}')$q$, v_pa));
  v_out := v_out || jsonb_build_object('offerUsaOnlyOrigin', pg_temp.offered(v_owner, 'usa'));
  perform pg_temp.keep_as(v_owner, format($q$select public.set_flow_transport_offer('usa', array[%L::uuid], array[%L::uuid, %L::uuid], array[%L::uuid])$q$,
             v_pa, v_pb, v_pc, v_co_a));

  -- ── 4. Compartida: Repuestos usa la oferta de USA ───────────────────────────
  v_out := v_out || jsonb_build_object(
    'partsShares', pg_temp.keep_as(v_owner, $q$select public.set_flow_transport_offer('parts', '{}', '{}', '{}', 'usa')$q$,
      $q$select jsonb_build_object(
          'row', (select to_jsonb(s) - 'updated_at' - 'updated_by' from public.flow_settings s where flow_key = 'parts'),
          'audit', (select jsonb_build_object('old', old_data, 'new', new_data)
                      from public.audit_logs where action = 'flow_transport_offer_updated' order by id desc limit 1))$q$),
    'offerPartsShared', pg_temp.offered(v_owner, 'parts'));
  -- Al cambiar la de USA, la de Repuestos cambia sin tocarla.
  perform pg_temp.keep_as(v_owner, format($q$select public.set_flow_transport_offer('usa', array[%L::uuid, %L::uuid], '{}', array[%L::uuid, %L::uuid])$q$,
             v_pa, v_pb, v_co_a, v_co_b));
  v_out := v_out || jsonb_build_object('offerPartsFollowsUsa', pg_temp.offered(v_owner, 'parts'));
  -- Quien comparte conserva sus listas propias, guardadas y sin leer.
  perform pg_temp.keep_as(v_owner, format($q$select public.set_flow_transport_offer('parts', array[%L::uuid], '{}', array[%L::uuid], 'usa')$q$, v_pb, v_co_b));
  v_out := v_out || jsonb_build_object(
    'offerPartsKeepsOwnListsUnread', pg_temp.offered(v_owner, 'parts'),
    'partsOwnListsStored', jsonb_build_object(
      'origin', (select count(*) from public.flow_transport_ports where flow_key = 'parts' and role = 'origin'),
      'carriers', (select count(*) from public.flow_transport_carriers where flow_key = 'parts')));

  -- ── 5. Un solo nivel ────────────────────────────────────────────────────────
  v_out := v_out || jsonb_build_object(
    -- USA no puede compartir con Repuestos mientras Repuestos comparte con ella…
    'chainUsaToParts', pg_temp.run_as(v_owner, $q$select public.set_flow_transport_offer('usa', '{}', '{}', '{}', 'parts')$q$),
    -- …ni USA —de la que Repuestos toma la oferta— puede pasar a usar la de otro.
    'chainSourceToOther', pg_temp.run_as(v_owner, $q$select public.set_flow_transport_offer('usa', '{}', '{}', '{}', 'china')$q$));
  -- El trigger lo hace cumplir también escribiendo directo, como postgres.
  begin
    update public.flow_settings set transport_offer_from = 'parts' where flow_key = 'usa';
    v_out := v_out || jsonb_build_object('triggerChainDirect', jsonb_build_object('sqlstate', null));
  exception when others then
    v_out := v_out || jsonb_build_object('triggerChainDirect', jsonb_build_object('sqlstate', sqlstate, 'message', sqlerrm));
  end;
  begin
    update public.flow_settings set transport_offer_from = 'china' where flow_key = 'usa';
    v_out := v_out || jsonb_build_object('triggerSourceDirect', jsonb_build_object('sqlstate', null));
  exception when others then
    v_out := v_out || jsonb_build_object('triggerSourceDirect', jsonb_build_object('sqlstate', sqlstate, 'message', sqlerrm));
  end;
  begin
    insert into public.flow_settings (flow_key, logistics, stale_alert, public_showcase, client_portal, transport_offer_from)
    values ('china', false, false, false, false, 'parts');
    v_out := v_out || jsonb_build_object('triggerChainInsert', jsonb_build_object('sqlstate', null));
  exception when others then
    v_out := v_out || jsonb_build_object('triggerChainInsert', jsonb_build_object('sqlstate', sqlstate, 'message', sqlerrm));
  end;
  -- Dejar de compartir es siempre posible.
  v_out := v_out || jsonb_build_object(
    'partsUnshares', pg_temp.keep_as(v_owner,
      format($q$select public.set_flow_transport_offer('parts', array[%L::uuid], '{}', array[%L::uuid], null)$q$, v_pb, v_co_b),
      $q$select jsonb_build_object('shareFrom', (select transport_offer_from from public.flow_settings where flow_key = 'parts'))$q$),
    'offerPartsOwnAgain', pg_temp.offered(v_owner, 'parts'));

  -- ── 6. Conflicto de edición, idempotencia, primera fila ─────────────────────
  -- Repuestos vuelve a no tener fila (para «esperaba un updated_at y no hay fila»).
  delete from public.flow_settings where flow_key = 'parts';
  select updated_at into v_ts from public.flow_settings where flow_key = 'usa';
  v_out := v_out || jsonb_build_object(
    'conflict', pg_temp.run_as(v_owner,
      format($q$select public.set_flow_transport_offer('usa', '{}', '{}', '{}', null, %L)$q$, v_ts - interval '1 hour'),
      $q$select jsonb_build_object('origin', (select count(*) from public.flow_transport_ports where flow_key = 'usa' and role = 'origin'))$q$),
    'noConflict', pg_temp.run_as(v_owner,
      format($q$select public.set_flow_transport_offer('usa', '{}', '{}', '{}', null, %L)$q$, v_ts),
      $q$select jsonb_build_object('origin', (select count(*) from public.flow_transport_ports where flow_key = 'usa' and role = 'origin'))$q$),
    -- Un updated_at esperado sobre un flujo sin fila también es un conflicto.
    'conflictNoRow', pg_temp.run_as(v_owner,
      format($q$select public.set_flow_transport_offer('parts', '{}', '{}', '{}', null, %L)$q$, v_ts),
      $q$select jsonb_build_object('rows', (select count(*) from public.flow_settings where flow_key = 'parts'))$q$));

  select count(*) into v_audits from public.audit_logs where action = 'flow_transport_offer_updated';
  select updated_at into v_ts from public.flow_settings where flow_key = 'usa';
  v_out := v_out || jsonb_build_object(
    'idempotent', pg_temp.run_as(v_owner,
      format($q$select public.set_flow_transport_offer('usa', array[%L::uuid, %L::uuid], '{}', array[%L::uuid, %L::uuid])$q$,
             v_pb, v_pa, v_co_b, v_co_a),
      format($q$select jsonb_build_object(
          'audits', (select count(*) from public.audit_logs where action = 'flow_transport_offer_updated') - %s,
          'updatedAtUnchanged', (select updated_at from public.flow_settings where flow_key = 'usa') = %L)$q$, v_audits, v_ts)),
    -- Con listas en otro orden y repetidos, sigue siendo la misma oferta.
    'idempotentDuplicates', pg_temp.run_as(v_owner,
      format($q$select public.set_flow_transport_offer('usa', array[%L::uuid, %L::uuid, %L::uuid], '{}', array[%L::uuid, %L::uuid])$q$,
             v_pb, v_pa, v_pa, v_co_b, v_co_a),
      format($q$select jsonb_build_object('audits', (select count(*) from public.audit_logs where action = 'flow_transport_offer_updated') - %s)$q$, v_audits)));

  -- La primera fila de un flujo nace con las reglas de HOY; set_flow_rule no toca la oferta.
  delete from public.flow_settings where flow_key = 'parts';
  v_out := v_out || jsonb_build_object(
    'firstRowParts', pg_temp.keep_as(v_owner,
      format($q$select public.set_flow_transport_offer('parts', array[%L::uuid], '{}', '{}')$q$, v_pa),
      $q$select jsonb_build_object(
          'row', (select to_jsonb(s) - 'updated_at' - 'updated_by' from public.flow_settings s where flow_key = 'parts'),
          'rulesStillOff', not (public.flow_rule_enabled('parts', 'logistics') or public.flow_rule_enabled('parts', 'stale_alert')
                                 or public.flow_rule_enabled('parts', 'public_showcase') or public.flow_rule_enabled('parts', 'client_portal')))$q$));
  v_out := v_out || jsonb_build_object(
    'ruleKeepsOffer', pg_temp.run_as(v_owner, $q$select public.set_flow_rule('usa', 'stale_alert', false)$q$,
      $q$select jsonb_build_object(
          'origin', (select count(*) from public.flow_transport_ports where flow_key = 'usa' and role = 'origin'),
          'carriers', (select count(*) from public.flow_transport_carriers where flow_key = 'usa'),
          'staleOff', not public.flow_rule_enabled('usa', 'stale_alert'))$q$));

  -- ── 7. Las tablas no se escriben directo; borrar un puerto o una empresa la saca ──
  v_out := v_out || jsonb_build_object(
    'directInsertPorts', pg_temp.run_as(v_owner,
      format($q$insert into public.flow_transport_ports (flow_key, port_id, role) values ('usa', %L, 'origin')$q$, v_pc)),
    'directUpdatePorts', pg_temp.run_as(v_owner, $q$update public.flow_transport_ports set role = 'destination'$q$),
    'directDeletePorts', pg_temp.run_as(v_owner, $q$delete from public.flow_transport_ports$q$),
    'directInsertCarriers', pg_temp.run_as(v_owner,
      format($q$insert into public.flow_transport_carriers (flow_key, company_id) values ('usa', %L)$q$, v_co_x)),
    'directDeleteCarriers', pg_temp.run_as(v_owner, $q$delete from public.flow_transport_carriers$q$));
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_adv, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v_out := v_out || jsonb_build_object('advisorCanRead', jsonb_build_object(
    'ports', (select count(*) from public.flow_transport_ports),
    'carriers', (select count(*) from public.flow_transport_carriers),
    'settings', (select count(*) from public.flow_settings)));
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);

  perform pg_temp.keep_as(v_owner, format($q$select public.set_flow_transport_offer('usa', array[%L::uuid, %L::uuid], '{}', array[%L::uuid, %L::uuid])$q$, v_pa, v_pb, v_co_a, v_co_b));
  delete from public.ports where id = v_pb;
  delete from public.contact_companies where id = v_co_b;
  v_out := v_out || jsonb_build_object('cascade', jsonb_build_object(
    'origin', (select count(*) from public.flow_transport_ports where flow_key = 'usa' and role = 'origin'),
    'carriers', (select count(*) from public.flow_transport_carriers where flow_key = 'usa'),
    'portsOrphans', (select count(*) from public.flow_transport_ports f where not exists (select 1 from public.ports p where p.id = f.port_id)),
    'carriersOrphans', (select count(*) from public.flow_transport_carriers f where not exists (select 1 from public.contact_companies c where c.id = f.company_id))));

  -- Una cuenta bloqueada no escribe ni lee la oferta.
  update public.profiles set is_blocked = true where id = v_owner;
  v_out := v_out || jsonb_build_object(
    'blockedSet', pg_temp.run_as(v_owner, $q$select public.set_flow_transport_offer('usa', '{}', '{}', '{}')$q$),
    'blockedOptions', pg_temp.run_as(v_owner, $q$select public.flow_transport_options('usa')$q$));
  update public.profiles set is_blocked = false where id = v_owner;

  -- ── ACL ─────────────────────────────────────────────────────────────────────
  v_out := jsonb_build_object('outcomes', v_out, 'acl', jsonb_build_object(
    'anonExecute', (select coalesce(jsonb_agg(f order by f), '[]'::jsonb) from unnest(array[
        ${fnList}
      ]) f where has_function_privilege('anon', f, 'execute') or has_function_privilege('public', f, 'execute')),
    'authenticatedExecute', (select coalesce(jsonb_agg(f order by f), '[]'::jsonb) from unnest(array[
        ${fnList}
      ]) f where has_function_privilege('authenticated', f, 'execute'))));

  insert into _sonda_oferta (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_oferta;

rollback;
`
}

export function parseFlowTransportProbe(
  raw: string,
): FlowTransportProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de la oferta de transporte no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as FlowTransportProbeSnapshot
}
