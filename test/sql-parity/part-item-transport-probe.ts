/**
 * Sonda de COMPORTAMIENTO de «un repuesto viaja con su vehículo» (T2 de
 * `docs/DECISIONES.md` › «Flujos por origen», migración 20261003170000): `part_items.transport_follows`
 * y sus dos CHECK, el trigger `enforce_part_item_transport_follows`, la vista
 * `part_item_transport` (y su relación computada), y las tres funciones que la leen
 * —el evaluador `_part_item_field_is_set`, `part_container_groups` y
 * `parts_contact_names`—. Corre dentro de un `BEGIN … ROLLBACK` desde
 * `pnpm gen:sql-snapshot`; al snapshot llegan SQLSTATE, mensajes y lo que se lee de
 * vuelta (nunca uuids ni marcas de tiempo).
 *
 * QUÉ FIJA
 *
 *   · LOS QUE NO VIAJAN JUNTOS NO CAMBIAN. `own` es el valor por defecto, el
 *     transporte efectivo es el propio, y `part_container_groups` da EXACTAMENTE lo que
 *     daba antes (la misma consulta, escrita sobre `part_items`) para repuestos propios.
 *   · VIAJAR JUNTOS. Pasar a `vehicle` vacía las seis columnas y el transporte efectivo
 *     es el del vehículo; el contenedor heredado cumple un requisito
 *     `item.container_number` (y los demás `item.*` de transporte), también cuando lo
 *     evalúa la RPC que mueve de fase; sigue la llegada estimada del vehículo cuando
 *     cambia; aparece en el contenedor del vehículo de `part_container_groups`, junto a
 *     los repuestos propios que lo escribieron igual; y su naviera se nombra.
 *   · SEPARARLO COPIA el transporte vigente del vehículo, y desde ahí es propio: ya no
 *     sigue al vehículo.
 *   · LO QUE NO SE PUEDE. Un proyecto externo o una venta suelta no marcan `vehicle`
 *     (23514, por UPDATE y por INSERT); con `vehicle` no se escribe una columna de
 *     transporte propia (el CHECK).
 *   · SIN DE DÓNDE LEER (`missing`). Un vehículo en la papelera, un vínculo purgado o un
 *     vehículo sin transporte cargado: el transporte efectivo queda vacío —**también
 *     para el evaluador, que corre como postgres y no pasa por la RLS**— y la hoja de
 *     contenedores no lo cuenta.
 *   · CAMBIAR DE PROYECTO. Un repuesto que viaja con su vehículo sigue viajando sólo si
 *     el nuevo proyecto es del mismo vehículo; si no, se separa llevándose el transporte.
 *   · QUIÉN LEE. Con `parts.project.read` y un proyecto que vincule el vehículo (la
 *     política aditiva de B5) se lee el transporte; sin la clave, nada.
 *   · ACL. `anon` no ejecuta ninguna función ni lee la vista; `authenticated` lee la vista
 *     y ejecuta las dos funciones de lectura, no el trigger ni el evaluador.
 */

/**
 * Cada entrada de `outcomes` es una de dos formas: el resultado de una llamada
 * (`{ sqlstate, message, hint, read }`, con `sqlstate: null` si terminó sin error) o
 * una lectura con la forma que cada caso documenta.
 */
export type PartItemTransportOutcome = Record<string, unknown>

export interface PartItemTransportProbeSnapshot {
  outcomes: Record<string, PartItemTransportOutcome>
  acl: {
    anonExecute: string[]
    authenticatedExecute: string[]
    anonSelectView: boolean
    authenticatedSelectView: boolean
  }
}

const FUNCTIONS = [
  'public.part_container_groups(uuid[], text, integer, integer)',
  'public.parts_contact_names(uuid[])',
  'public.part_item_transport(public.part_items)',
  'public._part_item_field_is_set(uuid, text)',
  'public.enforce_part_item_transport_follows()',
]

export function partItemTransportProbeSql(): string {
  const fnList = FUNCTIONS.map((f) => `'${f}'`).join(',\n        ')
  return `
begin;

create temp table _sonda_viaja (payload jsonb) on commit drop;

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

-- Una consulta como postgres que devuelve UN jsonb.
create function pg_temp.q(p_sql text) returns jsonb
language plpgsql as $f$
declare v jsonb;
begin
  execute p_sql into v;
  return v;
end
$f$;

-- La fila de la vista de un repuesto, con los NOMBRES (nunca uuids), como postgres.
create function pg_temp.eff(p_item uuid) returns jsonb
language sql as $f$
  select coalesce((
    select jsonb_build_object(
      'source', t.source,
      'carrier', (select c.name from public.contact_companies c where c.id = t.carrier_company_id),
      'origin', (select p.name from public.ports p where p.id = t.origin_port_id),
      'destination', (select p.name from public.ports p where p.id = t.destination_port_id),
      'container', t.container_number,
      'departed', t.departed_at,
      'eta', t.eta)
      from public.part_item_transport t where t.item_id = p_item), 'null'::jsonb)
$f$;

-- La fila CRUDA del repuesto (las seis columnas propias y su transport_follows), por nombre.
create function pg_temp.raw(p_item uuid) returns jsonb
language sql as $f$
  select jsonb_build_object(
    'follows', i.transport_follows,
    'carrier', (select c.name from public.contact_companies c where c.id = i.carrier_company_id),
    'origin', (select p.name from public.ports p where p.id = i.origin_port_id),
    'destination', (select p.name from public.ports p where p.id = i.destination_port_id),
    'container', i.container_number,
    'departed', i.departed_at,
    'eta', i.eta)
    from public.part_items i where i.id = p_item
$f$;

-- Las seis claves de transporte del evaluador para un repuesto, como postgres (así
-- las evalúa change_part_item_state: sin RLS).
create function pg_temp.keys(p_item uuid) returns jsonb
language sql as $f$
  select jsonb_object_agg(k, public._part_item_field_is_set(p_item, k) order by k)
    from unnest(array['item.carrier', 'item.origin_port', 'item.destination_port',
                      'item.container_number', 'item.departed_at', 'item.eta']) k
$f$;

-- La hoja de contenedores para UN contenedor (sin importar mayúsculas), como un actor.
create function pg_temp.groups_of(p_uid uuid, p_state uuid, p_container text) returns jsonb
language plpgsql as $f$
declare v jsonb;
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select coalesce(jsonb_agg(jsonb_build_object(
           'itemCount', g.item_count, 'numbers', (select jsonb_agg(n order by n) from unnest(g.numbers) n),
           'firstDeparted', g.first_departed, 'lastDeparted', g.last_departed,
           'firstEta', g.first_eta, 'lastEta', g.last_eta)), '[]'::jsonb)
    into v
    from public.part_container_groups(array[p_state], '%', 100, 0) g
   where upper(btrim(g.container)) = upper(p_container);
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return v;
end
$f$;

do $sonda$
declare
  v_owner   uuid;
  v_ro      uuid;
  v_none    uuid;
  v_tag     text := to_char(clock_timestamp(), 'MSUS');
  v_role_ro uuid;
  v_init    uuid;
  v_dest    uuid;
  v_v1      uuid;
  v_v2      uuid;
  v_v3      uuid;
  v_vstate  uuid;
  v_hou     uuid;
  v_sav     uuid;
  v_co      uuid;
  v_orphan  uuid;
  v_pv1     uuid;
  v_pv3     uuid;
  v_pv2     uuid;
  v_pe      uuid;
  v_pl      uuid;
  v_own     uuid;  -- propio, escribe el contenedor del vehículo con otra grafía
  v_f       uuid;  -- el que viaja con el vehículo
  v_nt      uuid;  -- viaja con un vehículo SIN transporte cargado
  v_ext     uuid;  -- de un proyecto externo
  v_loose   uuid;  -- de una venta suelta
  v_mv      uuid;  -- para mover de proyecto
  v_batch   uuid;
  v_o       jsonb := '{}'::jsonb;
  v_old     jsonb;
  v_new     jsonb;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by email limit 1;
  select id into v_ro from public.profiles
   where role = 'advisor' and is_active and not is_blocked order by email limit 1;
  select id into v_none from public.profiles
   where role = 'advisor' and is_active and not is_blocked order by email offset 1 limit 1;
  if v_owner is null or v_ro is null or v_none is null then
    raise exception 'La sonda de viajar juntos necesita un owner y dos asesores activos en el seed.';
  end if;
  -- Puertos y vehículos son fixtures de la sonda: el seed trae sólo configuración.
  insert into public.ports (name, country, latitude, longitude, is_available, color, created_by)
  values ('Port of Houston', 'Estados Unidos', 29.7464, -95.2678, true, '#fdba74', v_owner)
  returning id into v_hou;
  insert into public.ports (name, country, latitude, longitude, is_available, color, created_by)
  values ('Port of Savannah', 'Estados Unidos', 32.1306, -81.1478, true, '#fb923c', v_owner)
  returning id into v_sav;
  -- Una fase donde se pueda asignar contenedor (se les carga vehicle_transport más abajo).
  select id into v_vstate from public.vehicle_states
   where allows_container_assignment and not is_final order by sort_order limit 1;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAT2V1', 'SondaT2 V1', 'Sonda', 'T2', v_owner, v_owner, v_vstate) returning id into v_v1;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAT2V2', 'SondaT2 V2', 'Sonda', 'T2', v_owner, v_owner, v_vstate) returning id into v_v2;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAT2V3', 'SondaT2 V3', 'Sonda', 'T2', v_owner, v_owner, v_vstate) returning id into v_v3;

  -- v_ro: SÓLO parts.project.read (lee, no escribe). v_none: sin ninguna clave.
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_t2_ro_' || v_tag, 'Sonda T2 sólo leer', false, 905) returning id into v_role_ro;
  insert into public.role_permissions (role_id, permission_key) values (v_role_ro, 'parts.project.read');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_ro, v_role_ro, false);
  delete from public.user_roles where user_id = v_none and not is_primary;

  insert into public.part_states (name, sort_order, is_initial, created_by)
  values ('Sonda T2 inicial', 9980, true, v_owner) returning id into v_init;
  insert into public.part_states (name, sort_order, created_by)
  values ('Sonda T2 destino', 9981, v_owner) returning id into v_dest;
  insert into public.part_state_transitions (from_state_id, to_state_id, created_by)
  values (v_init, v_dest, v_owner);
  -- El destino pide el contenedor: es lo que mide «se cumple con el heredado».
  insert into public.part_state_requirements (state_id, kind, field_key, is_blocking, created_by)
  values (v_dest, 'field', 'item.container_number', true, v_owner);

  insert into public.contact_companies (name, visibility, owner_id)
  values ('!Sonda T2 naviera', 'shared', v_owner) returning id into v_co;
  insert into public.contact_companies (name, visibility, owner_id)
  values ('!Sonda T2 huérfana', 'shared', v_owner) returning id into v_orphan;

  -- El vehículo 1 con transporte; el 2, sin.
  delete from public.vehicle_transport where vehicle_id in (v_v1, v_v2, v_v3);
  insert into public.vehicle_transport
    (vehicle_id, carrier_company_id, origin_port_id, destination_port_id, container_number, departed_at, eta, updated_by)
  values (v_v1, v_co, v_hou, v_sav, 'T2C-1', '2030-01-05', '2030-01-20', v_owner);

  insert into public.part_projects (vehicle_id, vehicle_label, client_name, created_by)
  values (v_v1, 'Sonda T2 V1', 'Cliente T2 V1', v_owner) returning id into v_pv1;
  insert into public.part_projects (vehicle_id, vehicle_label, client_name, created_by)
  values (v_v3, 'Sonda T2 V3', 'Cliente T2 V3', v_owner) returning id into v_pv3;
  insert into public.part_projects (vehicle_id, vehicle_label, client_name, created_by)
  values (v_v2, 'Sonda T2 V2', 'Cliente T2 V2', v_owner) returning id into v_pv2;
  insert into public.part_projects (vehicle_label, client_name, created_by)
  values ('Sonda T2 externo', 'Cliente T2 externo', v_owner) returning id into v_pe;
  insert into public.part_projects (kind, vehicle_label, client_name, created_by)
  values ('loose_sale', 'Venta suelta', 'Cliente T2 suelto', v_owner) returning id into v_pl;

  insert into public.part_items (project_id, description, current_state_id, container_number, eta, created_by)
  values (v_pv1, 'T2 propio', v_init, ' t2c-1 ', '2030-02-01', v_owner) returning id into v_own;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_pv1, 'T2 viaja', v_init, v_owner) returning id into v_f;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_pv2, 'T2 viaja sin transporte', v_init, v_owner) returning id into v_nt;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_pe, 'T2 externo', v_init, v_owner) returning id into v_ext;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_pl, 'T2 suelto', v_init, v_owner) returning id into v_loose;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_pv1, 'T2 mover', v_init, v_owner) returning id into v_mv;

  -- ── 1. Lo que no viaja junto no cambia ──────────────────────────────────────
  v_o := v_o || jsonb_build_object(
    'defaults', jsonb_build_object(
      'follows', pg_temp.q(format($q$select to_jsonb(transport_follows) from public.part_items where id = %L$q$, v_own)),
      'effective', pg_temp.eff(v_own),
      'raw', pg_temp.raw(v_own),
      'keys', pg_temp.keys(v_own)));

  -- ── 2. Viajar juntos: pasar a vehicle, el contenedor y la llegada son los del vehículo ──
  v_o := v_o || jsonb_build_object(
    'switchOn', pg_temp.keep_as(v_owner,
      format($q$update public.part_items set transport_follows = 'vehicle' where id = %L$q$, v_f),
      format($q$select jsonb_build_object('raw', pg_temp.raw(%L), 'effective', pg_temp.eff(%L), 'keys', pg_temp.keys(%L))$q$, v_f, v_f, v_f)));
  -- Pasar a vehicle un repuesto que YA tenía transporte propio lo vacía en la misma escritura.
  perform pg_temp.keep_as(v_owner, format($q$update public.part_items set container_number = 'X-OLD', eta = '2029-01-01' where id = %L$q$, v_nt));
  v_o := v_o || jsonb_build_object(
    'switchOnWithOwnData', pg_temp.keep_as(v_owner,
      format($q$update public.part_items set transport_follows = 'vehicle' where id = %L$q$, v_nt),
      format($q$select jsonb_build_object('raw', pg_temp.raw(%L), 'effective', pg_temp.eff(%L), 'keys', pg_temp.keys(%L))$q$, v_nt, v_nt, v_nt)));

  -- Un requisito item.container_number lo cumple el contenedor heredado — por la RPC que mueve.
  v_o := v_o || jsonb_build_object(
    'moveFollower', pg_temp.run_as(v_owner,
      format($q$select public.change_part_item_state(%L::uuid, %L::uuid, null)$q$, v_f, v_dest),
      format($q$select jsonb_build_object('state', (select s.name from public.part_states s join public.part_items i on i.current_state_id = s.id where i.id = %L))$q$, v_f)),
    'moveFollowerWithoutTransport', pg_temp.run_as(v_owner,
      format($q$select public.change_part_item_state(%L::uuid, %L::uuid, null)$q$, v_nt, v_dest)),
    'moveExternalWithoutContainer', pg_temp.run_as(v_owner,
      format($q$select public.change_part_item_state(%L::uuid, %L::uuid, null)$q$, v_ext, v_dest)));

  -- ── 3. La hoja de contenedores: el que viaja figura en el contenedor del vehículo ──
  -- Junto al propio que escribió el mismo número con otra grafía (mayúsculas y espacios).
  v_o := v_o || jsonb_build_object('groupsWithFollower', pg_temp.groups_of(v_owner, v_init, 'T2C-1'));

  -- Cambia la llegada estimada del vehículo: la del repuesto, sola.
  update public.vehicle_transport set eta = '2031-03-03' where vehicle_id = v_v1;
  v_o := v_o || jsonb_build_object(
    'etaFollows', pg_temp.eff(v_f),
    'groupsAfterEtaChange', pg_temp.groups_of(v_owner, v_init, 'T2C-1'));

  -- ── 4. Lo que no se puede ───────────────────────────────────────────────────
  v_o := v_o || jsonb_build_object(
    'writeOwnColumnWhileFollowing', pg_temp.run_as(v_owner,
      format($q$update public.part_items set container_number = 'OTRO' where id = %L$q$, v_f)),
    'externalCannotTravel', pg_temp.run_as(v_owner,
      format($q$update public.part_items set transport_follows = 'vehicle' where id = %L$q$, v_ext),
      format($q$select pg_temp.raw(%L)$q$, v_ext)),
    'looseSaleCannotTravel', pg_temp.run_as(v_owner,
      format($q$update public.part_items set transport_follows = 'vehicle' where id = %L$q$, v_loose)),
    'insertTravellingIntoExternal', pg_temp.run_as(v_owner,
      format($q$insert into public.part_items (project_id, description, current_state_id, transport_follows) values (%L, 'T2 nuevo', %L, 'vehicle')$q$, v_pe, v_init)),
    'unknownFollowsValue', pg_temp.run_as(v_owner,
      format($q$update public.part_items set transport_follows = 'china' where id = %L$q$, v_f)),
    -- Editar otra cosa de un repuesto que viaja con el vehículo no se frena.
    'editOtherColumn', pg_temp.run_as(v_owner,
      format($q$update public.part_items set price = 7, tracking_number = 'TRK' where id = %L$q$, v_f),
      format($q$select pg_temp.raw(%L)$q$, v_f)),
    -- Sin parts.project.write nadie lo marca.
    'readerCannotSwitch', pg_temp.run_as(v_ro,
      format($q$update public.part_items set transport_follows = 'vehicle' where id = %L$q$, v_own),
      format($q$select pg_temp.raw(%L)$q$, v_own)));

  -- ── 5. Sin de dónde leer: papelera, vínculo purgado, vehículo sin transporte ──
  -- A la papelera como la deja trash_vehicles: deleted_at y el lote van juntos (CHECK).
  insert into public.trash_batches (kind, purge_after, created_by)
  values ('single', now() + interval '30 days', v_owner) returning id into v_batch;
  update public.vehicles set deleted_at = now(), trash_batch_id = v_batch where id = v_v1;
  v_o := v_o || jsonb_build_object(
    'trashedVehicle', jsonb_build_object(
      'effective', pg_temp.eff(v_f),
      'keys', pg_temp.keys(v_f),
      'groups', pg_temp.groups_of(v_owner, v_init, 'T2C-1')));
  update public.vehicles set deleted_at = null, trash_batch_id = null where id = v_v1;
  v_o := v_o || jsonb_build_object('restoredVehicle', pg_temp.eff(v_f));

  v_o := v_o || jsonb_build_object('vehicleWithoutTransport', jsonb_build_object(
    'effective', pg_temp.eff(v_nt), 'keys', pg_temp.keys(v_nt)));

  -- ── 6. Separarlo copia el transporte vigente, y desde ahí es propio ──────────
  v_o := v_o || jsonb_build_object(
    'separate', pg_temp.keep_as(v_owner,
      format($q$update public.part_items set transport_follows = 'own' where id = %L$q$, v_f),
      format($q$select jsonb_build_object('raw', pg_temp.raw(%L), 'effective', pg_temp.eff(%L))$q$, v_f, v_f)));
  update public.vehicle_transport set eta = '2032-01-01' where vehicle_id = v_v1;
  v_o := v_o || jsonb_build_object('afterSeparationVehicleEtaChanges', pg_temp.eff(v_f));
  -- Separarlo MANDANDO transporte propio no lo pisa con una copia.
  perform pg_temp.keep_as(v_owner, format($q$update public.part_items set transport_follows = 'vehicle' where id = %L$q$, v_f));
  v_o := v_o || jsonb_build_object(
    'separateWithOwnData', pg_temp.keep_as(v_owner,
      format($q$update public.part_items set transport_follows = 'own', container_number = 'MIO-1' where id = %L$q$, v_f),
      format($q$select pg_temp.raw(%L)$q$, v_f)));

  -- ── 7. Cambiar de proyecto ───────────────────────────────────────────────────
  -- Cada vehículo tiene UN proyecto: otro proyecto es de otro vehículo o de ninguno, y
  -- el repuesto se separa llevándose el transporte que tenía.
  perform pg_temp.keep_as(v_owner, format($q$update public.part_items set transport_follows = 'vehicle' where id = %L$q$, v_mv));
  update public.part_items set project_id = v_pv3 where id = v_mv;
  v_o := v_o || jsonb_build_object('movedToOtherVehicle', jsonb_build_object(
    'raw', pg_temp.raw(v_mv), 'effective', pg_temp.eff(v_mv)));
  -- A una venta suelta (sin vehículo): también.
  update public.part_items set project_id = v_pv1 where id = v_mv;
  update public.part_items set transport_follows = 'vehicle' where id = v_mv;
  update public.part_items set project_id = v_pl where id = v_mv;
  v_o := v_o || jsonb_build_object('movedToLooseSale', jsonb_build_object(
    'raw', pg_temp.raw(v_mv), 'effective', pg_temp.eff(v_mv)));
  -- Y a un proyecto externo.
  update public.part_items set project_id = v_pv1 where id = v_mv;
  update public.part_items set transport_follows = 'vehicle' where id = v_mv;
  update public.part_items set project_id = v_pe where id = v_mv;
  v_o := v_o || jsonb_build_object('movedToExternal', jsonb_build_object(
    'raw', pg_temp.raw(v_mv), 'effective', pg_temp.eff(v_mv)));

  -- El vínculo desaparece (la purga de un vehículo): el repuesto sigue viajando «con nada».
  update public.part_items set project_id = v_pv3 where id = v_mv;
  update public.part_items set transport_follows = 'vehicle' where id = v_mv;
  update public.part_projects set vehicle_id = null where id = v_pv3;
  v_o := v_o || jsonb_build_object('purgedLink', jsonb_build_object(
    'effective', pg_temp.eff(v_mv), 'keys', pg_temp.keys(v_mv)));
  update public.part_projects set vehicle_id = v_v3 where id = v_pv3;

  -- ── 8. Los nombres de las navieras que se heredan ───────────────────────────
  update public.part_items set transport_follows = 'vehicle' where id = v_f;
  v_o := v_o || jsonb_build_object(
    'namesOfInheritedCarrier', pg_temp.run_as(v_ro,
      format($q$select 1 from public.parts_contact_names(array[%L::uuid, %L::uuid])$q$, v_co, v_orphan),
      format($q$select coalesce(jsonb_agg(c.name order by c.name), '[]'::jsonb) from public.parts_contact_names(array[%L::uuid, %L::uuid]) c$q$, v_co, v_orphan)));
  -- Quien no tiene parts.project.read no los nombra.
  v_o := v_o || jsonb_build_object(
    'namesWithoutKey', pg_temp.run_as(v_none,
      format($q$select 1 from public.parts_contact_names(array[%L::uuid])$q$, v_co)));
  -- Sin ningún repuesto que la herede, la naviera del vehículo no se nombra.
  update public.part_items set transport_follows = 'own' where transport_follows = 'vehicle';
  -- Al separarlos el trigger COPIÓ la naviera a su columna propia (y por esa rama se
  -- nombraría): se vacía para medir sólo la rama de lo heredado.
  update public.part_items set carrier_company_id = null where carrier_company_id = v_co;
  v_o := v_o || jsonb_build_object(
    'namesWithoutFollower', pg_temp.run_as(v_ro,
      format($q$select 1 from public.parts_contact_names(array[%L::uuid])$q$, v_co),
      format($q$select coalesce(jsonb_agg(c.name order by c.name), '[]'::jsonb) from public.parts_contact_names(array[%L::uuid]) c$q$, v_co)));

  -- ── 9. Quién lee ────────────────────────────────────────────────────────────
  update public.part_items set transport_follows = 'vehicle' where id in (v_f, v_nt);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_ro, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v_o := v_o || jsonb_build_object('readerSees', (
    select jsonb_object_agg(i.description, t.source order by i.description)
      from public.part_item_transport t join public.part_items i on i.id = t.item_id
     where i.id in (v_f, v_nt)));
  execute 'reset role';
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_none, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v_o := v_o || jsonb_build_object('noKeySees', (select count(*) from public.part_item_transport));
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  update public.part_items set transport_follows = 'own' where transport_follows = 'vehicle';

  -- ── 10. La hoja de contenedores, para repuestos propios, da lo de siempre ────
  update public.part_items set container_number = 'T2C-OWN', departed_at = '2030-04-01', eta = '2030-04-20' where id = v_own;
  update public.part_items set container_number = ' t2c-own', departed_at = '2030-04-03', eta = '2030-04-25' where id = v_f;
  select pg_temp.groups_of(v_owner, v_init, 'T2C-OWN') into v_new;
  select coalesce(jsonb_agg(jsonb_build_object(
           'itemCount', g.n, 'numbers', (select jsonb_agg(x order by x) from unnest(g.nums) x),
           'firstDeparted', g.fd, 'lastDeparted', g.ld, 'firstEta', g.fe, 'lastEta', g.le)), '[]'::jsonb)
    into v_old
    from (
      select count(*)::integer as n, array_agg(distinct i.container_number) as nums,
             min(i.departed_at) as fd, max(i.departed_at) as ld, min(i.eta) as fe, max(i.eta) as le
        from public.part_items i
       where nullif(btrim(i.container_number), '') is not null
         and i.current_state_id = any (array[v_init])
         and upper(btrim(i.container_number)) = 'T2C-OWN'
       group by upper(btrim(i.container_number))) g;
  v_o := v_o || jsonb_build_object('ownGroupsUnchanged', jsonb_build_object(
    'now', v_new, 'before', v_old, 'same', v_new = v_old));

  -- ── ACL ─────────────────────────────────────────────────────────────────────
  v_o := jsonb_build_object('outcomes', v_o, 'acl', jsonb_build_object(
    'anonExecute', (select coalesce(jsonb_agg(f order by f), '[]'::jsonb) from unnest(array[
        ${fnList}
      ]) f where has_function_privilege('anon', f, 'execute') or has_function_privilege('public', f, 'execute')),
    'authenticatedExecute', (select coalesce(jsonb_agg(f order by f), '[]'::jsonb) from unnest(array[
        ${fnList}
      ]) f where has_function_privilege('authenticated', f, 'execute')),
    'anonSelectView', has_table_privilege('anon', 'public.part_item_transport', 'select'),
    'authenticatedSelectView', has_table_privilege('authenticated', 'public.part_item_transport', 'select')));

  insert into _sonda_viaja (payload) values (v_o);
end
$sonda$;

select payload::text from _sonda_viaja;

rollback;
`
}

export function parsePartItemTransportProbe(
  raw: string,
): PartItemTransportProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de viajar juntos no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as PartItemTransportProbeSnapshot
}
