/**
 * Sonda de COMPORTAMIENTO de las opciones del panel de filtros de /vehiculos
 * (`vehicle_filter_facets`, migración 20261030170000). Corre dentro de un
 * `BEGIN … ROLLBACK` desde `pnpm gen:sql-snapshot`; al snapshot llegan los
 * valores devueltos, los planes y los permisos (nunca uuids ni marcas de tiempo).
 *
 * QUÉ FIJA
 *
 *   · LOS VALORES. Los distintos de `fuel_type`, `drivetrain` y `title_code`
 *     entre los vehículos VIVOS, crudos (una cadena vacía sale como valor; la
 *     query de TS la descarta), sin repetidos y sin NULL. Un valor que sólo
 *     tiene un vehículo en la papelera no aparece. Un asesor que no creó
 *     ningún vehículo ve lo mismo que el dueño (la RLS de lectura es «todos
 *     los vivos»).
 *   · EL PLAN. Con 300 vivos sembrados y `ANALYZE`, el recorrido de una
 *     columna —la misma CTE recursiva que la función— sale por su índice
 *     parcial (`idx_vehicles_live_fuel_type`) y lee tantas filas como valores
 *     distintos hay, no una por vehículo. `vehicle-filter-facets.sql-parity.test.ts`
 *     fija que la función contenga esa CTE tal cual.
 *   · LOS ÍNDICES. Parciales sobre (columna) WHERE deleted_at IS NULL AND
 *     columna IS NOT NULL, en las tres columnas.
 *   · ACL. `anon` no la ejecuta (42501); `authenticated` sí. INVOKER.
 */

export interface VehicleFilterFacetsProbeSnapshot {
  /** Lo que devuelve la función al asesor, con el inventario de la sonda. */
  asAdvisor: {
    fuel_types: string[]
    drivetrains: string[]
    title_codes: string[]
  } | null
  /** `true` si el dueño recibe exactamente lo mismo. */
  sameForOwner: boolean
  anon: { sqlstate: string | null }
  plan: {
    /** El plan del recorrido de fuel_type nombra idx_vehicles_live_fuel_type. */
    usesIndex: boolean
    /** Filas que devolvió el recorrido entero (una por valor distinto). */
    distinctValues: number
    /** Vehículos vivos con fuel_type al medir. */
    liveRows: number
  }
  indexes: Record<string, string>
  acl: {
    anonExecute: boolean
    authenticatedExecute: boolean
  }
}

export function vehicleFilterFacetsProbeSql(): string {
  return `
begin;

create temp table _sonda_facetas (payload jsonb) on commit drop;

-- La fila de la función como p_uid (authenticated), o el SQLSTATE si falla.
create function pg_temp.facets_as(p_uid uuid, p_role text default 'authenticated') returns jsonb
language plpgsql as $f$
declare
  v_state text;
  v_row   jsonb;
begin
  begin
    perform set_config('request.jwt.claims',
      case when p_uid is null then '' else jsonb_build_object('sub', p_uid, 'role', p_role)::text end, true);
    execute format('set local role %I', p_role);
    select to_jsonb(x) into v_row from public.vehicle_filter_facets() x;
    execute 'reset role';
  exception
    when others then
      v_state := sqlstate;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return jsonb_build_object('sqlstate', v_state, 'row', v_row);
end
$f$;

do $sonda$
declare
  v_adv   uuid;
  v_owner uuid;
  v_batch uuid;
  v_trash uuid;
  v_adv_r jsonb;
  v_own_r jsonb;
  v_anon  jsonb;
  v_plan  json;
  v_n     integer;
  v_live  integer;
begin
  select id into v_adv from public.profiles
   where role = 'advisor' and is_active and not is_blocked order by email limit 1;
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by email limit 1;
  if v_adv is null or v_owner is null then
    raise exception 'La sonda de las facetas necesita un asesor y un owner en el seed.';
  end if;

  -- El inventario de la sonda: valores repetidos, una cadena vacía, NULL, y un
  -- vehículo en la papelera con valores que sólo tiene él.
  insert into public.vehicles (lot, name, created_by, fuel_type, drivetrain, title_code) values
    ('SONDAFACETA1', 'SondaFaceta 1', v_owner, 'Gasolina', '4x4', 'CT'),
    ('SONDAFACETA2', 'SondaFaceta 2', v_owner, 'Gasolina', 'AWD', 'SV'),
    ('SONDAFACETA3', 'SondaFaceta 3', v_owner, 'Diésel', null, 'CT'),
    ('SONDAFACETA4', 'SondaFaceta 4', v_owner, '', null, null);
  insert into public.trash_batches (kind, created_by, purge_after)
  values ('single', v_owner, now() + interval '30 days') returning id into v_batch;
  insert into public.vehicles (lot, name, created_by, fuel_type, drivetrain, title_code,
                               deleted_at, deleted_by, trash_batch_id)
  values ('SONDAFACETA5', 'SondaFaceta papelera', v_owner, 'Hidrógeno', 'Trasera', 'WD',
          now(), v_owner, v_batch)
  returning id into v_trash;

  v_adv_r := pg_temp.facets_as(v_adv);
  v_own_r := pg_temp.facets_as(v_owner);
  v_anon  := pg_temp.facets_as(null, 'anon');

  -- El plan, con estadísticas reales (ver la cabecera).
  insert into public.vehicles (lot, name, created_by, fuel_type)
  select 'ZZ-FF-' || g, 'ZZ sonda plan ' || g, v_owner,
         (array['Gasolina', 'Diésel', 'Híbrido', 'Eléctrico', 'Flex', 'GNV'])[1 + g % 6]
    from generate_series(1, 300) g;
  analyze public.vehicles;
  select count(*) into v_live from public.vehicles where deleted_at is null and fuel_type is not null;

  set local enable_seqscan = off;
  execute $q$explain (format json)
    with recursive f(v) as (
      (select fuel_type from public.vehicles
        where deleted_at is null and fuel_type is not null
        order by fuel_type limit 1)
      union all
      select (select fuel_type from public.vehicles
               where deleted_at is null and fuel_type > f.v
               order by fuel_type limit 1)
        from f where f.v is not null
    )
    select v from f where v is not null$q$ into v_plan;
  execute $q$
    with recursive f(v) as (
      (select fuel_type from public.vehicles
        where deleted_at is null and fuel_type is not null
        order by fuel_type limit 1)
      union all
      select (select fuel_type from public.vehicles
               where deleted_at is null and fuel_type > f.v
               order by fuel_type limit 1)
        from f where f.v is not null
    )
    select count(*) from f where v is not null$q$ into v_n;
  reset enable_seqscan;

  insert into _sonda_facetas values (jsonb_build_object(
    'asAdvisor', v_adv_r -> 'row',
    'sameForOwner', (v_adv_r -> 'row') = (v_own_r -> 'row'),
    'anon', jsonb_build_object('sqlstate', v_anon -> 'sqlstate'),
    'plan', jsonb_build_object(
      'usesIndex', v_plan::text like '%idx_vehicles_live_fuel_type%',
      'distinctValues', v_n,
      'liveRows', v_live)));
end
$sonda$;

select (
  (select payload from _sonda_facetas)
  || jsonb_build_object(
    'indexes', jsonb_build_object(
      'idx_vehicles_live_fuel_type', pg_get_indexdef('public.idx_vehicles_live_fuel_type'::regclass),
      'idx_vehicles_live_drivetrain', pg_get_indexdef('public.idx_vehicles_live_drivetrain'::regclass),
      'idx_vehicles_live_title_code', pg_get_indexdef('public.idx_vehicles_live_title_code'::regclass)),
    'acl', jsonb_build_object(
      'anonExecute', has_function_privilege('anon', 'public.vehicle_filter_facets()', 'execute'),
      'authenticatedExecute', has_function_privilege('authenticated', 'public.vehicle_filter_facets()', 'execute')))
)::text;

rollback;
`
}

export function parseVehicleFilterFacetsProbe(
  raw: string,
): VehicleFilterFacetsProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de las facetas del filtro no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as VehicleFilterFacetsProbeSnapshot
}
