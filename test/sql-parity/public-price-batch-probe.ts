/**
 * Sonda de COMPORTAMIENTO del precio público por lotes
 * (`apply_vehicle_public_prices`, migración 20261030160000): la versión por lote
 * de `apply_vehicle_public_price`, que el «recalcular todo» de
 * `cotizaciones/public-price-actions.ts` llama una vez por página de id. Corre
 * dentro de un `BEGIN … ROLLBACK` desde `pnpm gen:sql-snapshot`; al snapshot
 * llegan SQLSTATE, mensajes, lo que se lee de vuelta y cuántas filas devolvió
 * cada llamada (nunca uuids ni marcas de tiempo).
 *
 * QUÉ FIJA
 *
 *   · EL LOTE ENTRA ENTERO. El asesor que no creó los vehículos escribe de una
 *     vez las seis columnas de N filas de cada origen (`usa`, `china`, `office`),
 *     con una fila «sin precio» en el medio que queda con las seis en NULL, y la
 *     función devuelve cuántas escribió.
 *   · LA PAPELERA NO CUENTA. Una fila del lote que está en la papelera no se
 *     escribe, no se cuenta y no es un error: la restauración la recalcula.
 *   · UNA FILA INVÁLIDA RECHAZA EL LOTE SIN ESCRIBIR NADA (22023): par a medias,
 *     rango invertido, negativo, sin tipos de cambio, id repetido, id nulo, algo
 *     que no es una lista, origen inválido. Las filas válidas del mismo lote
 *     quedan como estaban (`atomic`).
 *   · NINGUNA OTRA COLUMNA se mueve (`otherColumnsUntouched`).
 *   · SIN LA CLAVE, 42501; con la cuenta BLOQUEADA, 42501. Un lote vacío devuelve 0.
 *   · LOS ÍNDICES de la página por id: parciales sobre (id) WHERE deleted_at IS NULL,
 *     en las tres tablas.
 *   · ACL. `anon` no la ejecuta; `authenticated` sí.
 */

export interface BatchOutcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
  /** Lo que se leyó de vuelta, como postgres, antes de deshacer. */
  read: Record<string, unknown> | null
}

export type BatchOrigin = 'usa' | 'china' | 'office'

export interface PublicPriceBatchProbeSnapshot {
  /** Un lote de tres filas por origen (dos con precio, una sin): cuántas escribió y qué quedó. */
  batch: Record<BatchOrigin, BatchOutcome>
  /** El mismo lote con una fila en la papelera: cuántas escribió y la fila de la papelera intacta. */
  trashedSkipped: BatchOutcome
  /** Un lote vacío. */
  empty: BatchOutcome
  /** `true` si, aparte de las seis columnas del precio y el sello de edición, la fila no cambió. */
  otherColumnsUntouched: Record<BatchOrigin, boolean>
  rejected: Record<string, BatchOutcome>
  /** Un lote con dos filas válidas y una inválida: el error y las dos válidas sin tocar. */
  atomic: BatchOutcome
  noKey: BatchOutcome
  blocked: BatchOutcome
  indexes: Record<string, string>
  acl: {
    anonExecute: boolean
    authenticatedExecute: boolean
  }
}

export function publicPriceBatchProbeSql(): string {
  return `
begin;

create temp table _sonda_lote (payload jsonb) on commit drop;

-- Corre p_sql como p_uid (authenticated); después, como postgres, evalúa p_read
-- (un select que devuelve UN jsonb) y deshace todo. Devuelve {sqlstate, message, read}.
-- El resultado escalar de p_sql (lo que devuelve la función) entra en read.returned.
create function pg_temp.run_as(p_uid uuid, p_sql text, p_read text default null) returns jsonb
language plpgsql as $f$
declare
  v_state text;
  v_msg   text;
  v_ret   integer;
  v_read  jsonb;
begin
  begin
    perform set_config('request.jwt.claims',
      jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    execute p_sql into v_ret;
    execute 'reset role';
    if p_read is not null then
      execute p_read into v_read;
    end if;
    v_read := coalesce(v_read, '{}'::jsonb) || jsonb_build_object('returned', v_ret);
    raise exception 'sonda rollback' using errcode = 'RB000';
  exception
    when sqlstate 'RB000' then null;
    when others then
      v_state := sqlstate;
      v_msg   := sqlerrm;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return jsonb_build_object('sqlstate', v_state, 'message', v_msg, 'read', v_read);
end
$f$;

-- Las seis columnas del precio de una fila, como postgres.
create function pg_temp.price_json(p_origin text, p_id uuid) returns jsonb
language plpgsql as $f$
declare
  v jsonb;
begin
  if p_origin = 'usa' then
    select jsonb_build_object('from', public_price_from_usd, 'to', public_price_to_usd,
             'version', public_price_version_id is not null, 'blue', public_price_blue,
             'official', public_price_official, 'hasAt', public_price_at is not null)
      into v from public.vehicles where id = p_id;
  elsif p_origin = 'china' then
    select jsonb_build_object('from', public_price_from_usd, 'to', public_price_to_usd,
             'version', public_price_version_id is not null, 'blue', public_price_blue,
             'official', public_price_official, 'hasAt', public_price_at is not null)
      into v from public.catalog_vehicles where id = p_id;
  else
    select jsonb_build_object('from', public_price_from_usd, 'to', public_price_to_usd,
             'version', public_price_version_id is not null, 'blue', public_price_blue,
             'official', public_price_official, 'hasAt', public_price_at is not null)
      into v from public.office_vehicles where id = p_id;
  end if;
  return v;
end
$f$;

-- La fila entera menos p_skip, como postgres.
create function pg_temp.row_json(p_origin text, p_id uuid, p_skip text[]) returns jsonb
language plpgsql as $f$
declare
  v_row jsonb;
begin
  if p_origin = 'usa' then
    select to_jsonb(x) into v_row from public.vehicles x where x.id = p_id;
  elsif p_origin = 'china' then
    select to_jsonb(x) into v_row from public.catalog_vehicles x where x.id = p_id;
  else
    select to_jsonb(x) into v_row from public.office_vehicles x where x.id = p_id;
  end if;
  return (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
            from jsonb_each(v_row) e where e.key <> all (p_skip));
end
$f$;

-- El lote de tres filas de un origen: a con precio y sin versión, b con precio y
-- la versión publicada de USA, c «sin precio».
create function pg_temp.lote(p_a uuid, p_b uuid, p_c uuid, p_version uuid) returns text
language sql as $f$
  select jsonb_build_array(
    jsonb_build_object('id', p_a, 'from', 10000, 'to', 12000, 'version_id', null, 'blue', 10.5, 'official', 7),
    jsonb_build_object('id', p_b, 'from', 20000, 'to', 22000, 'version_id', p_version, 'blue', 10.5, 'official', 7),
    jsonb_build_object('id', p_c, 'from', null, 'to', null, 'version_id', null, 'blue', null, 'official', null)
  )::text
$f$;

do $sonda$
declare
  v_adv     uuid;
  v_owner   uuid;
  v_role_advisor uuid;
  v_version uuid;
  v_key     constant text := 'vehicles.showcase.write';
  v_usa     uuid[];
  v_china   uuid[];
  v_office  uuid[];
  v_batch   uuid;
  v_out     jsonb := '{}'::jsonb;
  v_b       jsonb := '{}'::jsonb;
  v_same    jsonb := '{}'::jsonb;
  v_rej     jsonb := '{}'::jsonb;
  v_rb      jsonb;
  v_row     record;
  v_ids     uuid[];
  v_skip    constant text[] := array[
    'public_price_from_usd', 'public_price_to_usd', 'public_price_version_id',
    'public_price_blue', 'public_price_official', 'public_price_at',
    'updated_at', 'updated_by'];
begin
  select id into v_adv from public.profiles
   where role = 'advisor' and is_active and not is_blocked order by email limit 1;
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by email limit 1;
  select id into v_role_advisor from public.roles where key = 'advisor';
  select id into v_version from public.quote_formula_versions
   where import_source = 'usa' and status = 'published' order by version desc limit 1;
  if v_adv is null or v_owner is null or v_version is null then
    raise exception 'La sonda del precio por lotes necesita un asesor, un owner y la fórmula USA publicada en el seed.';
  end if;

  -- Tres vehículos por origen, creados por el owner (el asesor NO los creó).
  with ins as (
    insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
    select 'SONDALOTE' || g, 'SondaLote USA ' || g, 'Sonda', 'Lote', v_owner, v_owner, s.id
      from generate_series(1, 3) g,
           (select id from public.vehicle_states where is_initial and is_active order by sort_order limit 1) s
    returning id, lot
  ) select array_agg(id order by lot) into v_usa from ins;
  with ins as (
    insert into public.catalog_vehicles (description, category_id, created_by)
    select 'SondaLote China ' || g, c.id, v_owner
      from generate_series(1, 3) g,
           (select id from public.catalog_categories order by sort_order limit 1) c
    returning id, description
  ) select array_agg(id order by description) into v_china from ins;
  with ins as (
    insert into public.office_vehicles (brand, title, model, created_by)
    select 'Sonda', 'SondaLote Oficina ' || g, 'Lote', v_owner from generate_series(1, 3) g
    returning id, title
  ) select array_agg(id order by title) into v_office from ins;
  if cardinality(v_usa) <> 3 or cardinality(v_china) <> 3 or cardinality(v_office) <> 3 then
    raise exception 'La sonda del precio por lotes necesita una fase inicial y una categoría del catálogo en el seed.';
  end if;

  -- ── El lote entra entero, por origen ────────────────────────────────────────
  for v_row in
    select * from (values ('usa', v_usa), ('china', v_china), ('office', v_office)) t(origin, ids)
  loop
    v_ids := v_row.ids;
    v_b := v_b || jsonb_build_object(v_row.origin, pg_temp.run_as(v_adv,
      format($q$select public.apply_vehicle_public_prices(%L, %L::jsonb)$q$,
             v_row.origin, pg_temp.lote(v_ids[1], v_ids[2], v_ids[3], v_version)),
      format($q$select jsonb_build_object('a', pg_temp.price_json(%L, %L), 'b', pg_temp.price_json(%L, %L), 'c', pg_temp.price_json(%L, %L))$q$,
             v_row.origin, v_ids[1], v_row.origin, v_ids[2], v_row.origin, v_ids[3])));
  end loop;
  v_out := v_out || jsonb_build_object('batch', v_b);

  -- ── Ninguna otra columna se mueve ───────────────────────────────────────────
  for v_row in
    select * from (values ('usa', v_usa), ('china', v_china), ('office', v_office)) t(origin, ids)
  loop
    v_ids := v_row.ids;
    v_rb := pg_temp.run_as(v_adv,
      format($q$select public.apply_vehicle_public_prices(%L, %L::jsonb)$q$,
             v_row.origin, pg_temp.lote(v_ids[1], v_ids[2], v_ids[3], v_version)),
      format($q$select jsonb_build_object('before', %L::jsonb, 'after', jsonb_build_array(pg_temp.row_json(%L, %L, %L::text[]), pg_temp.row_json(%L, %L, %L::text[]), pg_temp.row_json(%L, %L, %L::text[])))$q$,
        jsonb_build_array(pg_temp.row_json(v_row.origin, v_ids[1], v_skip), pg_temp.row_json(v_row.origin, v_ids[2], v_skip), pg_temp.row_json(v_row.origin, v_ids[3], v_skip)),
        v_row.origin, v_ids[1], v_skip, v_row.origin, v_ids[2], v_skip, v_row.origin, v_ids[3], v_skip));
    v_same := v_same || jsonb_build_object(v_row.origin,
      (v_rb -> 'read' -> 'before') = (v_rb -> 'read' -> 'after'));
  end loop;
  v_out := v_out || jsonb_build_object('otherColumnsUntouched', v_same);

  -- ── La papelera no cuenta ───────────────────────────────────────────────────
  insert into public.trash_batches (kind, created_by, purge_after)
  values ('single', v_owner, now() + interval '30 days') returning id into v_batch;
  update public.vehicles set deleted_at = now(), deleted_by = v_owner, trash_batch_id = v_batch where id = v_usa[2];
  v_out := v_out || jsonb_build_object('trashedSkipped', pg_temp.run_as(v_adv,
    format($q$select public.apply_vehicle_public_prices('usa', %L::jsonb)$q$,
           pg_temp.lote(v_usa[1], v_usa[2], v_usa[3], v_version)),
    format($q$select jsonb_build_object('trashed', pg_temp.price_json('usa', %L), 'a', pg_temp.price_json('usa', %L))$q$, v_usa[2], v_usa[1])));
  update public.vehicles set deleted_at = null, deleted_by = null, trash_batch_id = null where id = v_usa[2];

  -- ── Un lote vacío ───────────────────────────────────────────────────────────
  v_out := v_out || jsonb_build_object('empty', pg_temp.run_as(v_adv,
    $q$select public.apply_vehicle_public_prices('usa', '[]'::jsonb)$q$));

  -- ── Lo que se rechaza, sin escribir ─────────────────────────────────────────
  v_rej := jsonb_build_object(
    'halfPair',    pg_temp.run_as(v_adv, format($q$select public.apply_vehicle_public_prices('usa', %L::jsonb)$q$,
                     jsonb_build_array(jsonb_build_object('id', v_usa[1], 'from', 1, 'to', null, 'blue', 10, 'official', 7))::text)),
    'inverted',    pg_temp.run_as(v_adv, format($q$select public.apply_vehicle_public_prices('usa', %L::jsonb)$q$,
                     jsonb_build_array(jsonb_build_object('id', v_usa[1], 'from', 5, 'to', 1, 'blue', 10, 'official', 7))::text)),
    'negative',    pg_temp.run_as(v_adv, format($q$select public.apply_vehicle_public_prices('usa', %L::jsonb)$q$,
                     jsonb_build_array(jsonb_build_object('id', v_usa[1], 'from', -1, 'to', 1, 'blue', 10, 'official', 7))::text)),
    'noRates',     pg_temp.run_as(v_adv, format($q$select public.apply_vehicle_public_prices('usa', %L::jsonb)$q$,
                     jsonb_build_array(jsonb_build_object('id', v_usa[1], 'from', 1, 'to', 2, 'blue', null, 'official', 7))::text)),
    'zeroRate',    pg_temp.run_as(v_adv, format($q$select public.apply_vehicle_public_prices('usa', %L::jsonb)$q$,
                     jsonb_build_array(jsonb_build_object('id', v_usa[1], 'from', 1, 'to', 2, 'blue', 0, 'official', 7))::text)),
    'duplicateId', pg_temp.run_as(v_adv, format($q$select public.apply_vehicle_public_prices('usa', %L::jsonb)$q$,
                     jsonb_build_array(jsonb_build_object('id', v_usa[1], 'from', 1, 'to', 2, 'blue', 10, 'official', 7),
                                       jsonb_build_object('id', v_usa[1], 'from', 3, 'to', 4, 'blue', 10, 'official', 7))::text)),
    'nullId',      pg_temp.run_as(v_adv, $q$select public.apply_vehicle_public_prices('usa', '[{"id":null,"from":1,"to":2,"blue":10,"official":7}]'::jsonb)$q$),
    'notArray',    pg_temp.run_as(v_adv, $q$select public.apply_vehicle_public_prices('usa', '{"id":1}'::jsonb)$q$),
    'nullRows',    pg_temp.run_as(v_adv, $q$select public.apply_vehicle_public_prices('usa', null)$q$),
    'badOrigin',   pg_temp.run_as(v_adv, $q$select public.apply_vehicle_public_prices('oficina', '[]'::jsonb)$q$),
    'nullOrigin',  pg_temp.run_as(v_adv, $q$select public.apply_vehicle_public_prices(null, '[]'::jsonb)$q$));
  v_out := v_out || jsonb_build_object('rejected', v_rej);

  -- Dos válidas y una inválida: nada se escribe.
  v_out := v_out || jsonb_build_object('atomic', pg_temp.run_as(v_adv,
    format($q$select public.apply_vehicle_public_prices('usa', %L::jsonb)$q$,
      jsonb_build_array(
        jsonb_build_object('id', v_usa[1], 'from', 1000, 'to', 1200, 'blue', 10, 'official', 7),
        jsonb_build_object('id', v_usa[2], 'from', 2000, 'to', 2200, 'blue', 10, 'official', 7),
        jsonb_build_object('id', v_usa[3], 'from', 5, 'to', 1, 'blue', 10, 'official', 7))::text),
    format($q$select jsonb_build_object('a', pg_temp.price_json('usa', %L), 'b', pg_temp.price_json('usa', %L))$q$, v_usa[1], v_usa[2])));

  -- ── Sin la clave y con la cuenta bloqueada ──────────────────────────────────
  delete from public.role_permissions where role_id = v_role_advisor and permission_key = v_key;
  v_out := v_out || jsonb_build_object('noKey', pg_temp.run_as(v_adv,
    format($q$select public.apply_vehicle_public_prices('usa', %L::jsonb)$q$,
           pg_temp.lote(v_usa[1], v_usa[2], v_usa[3], v_version))));
  insert into public.role_permissions (role_id, permission_key) values (v_role_advisor, v_key);

  update public.profiles set is_blocked = true where id = v_adv;
  v_out := v_out || jsonb_build_object('blocked', pg_temp.run_as(v_adv,
    format($q$select public.apply_vehicle_public_prices('usa', %L::jsonb)$q$,
           pg_temp.lote(v_usa[1], v_usa[2], v_usa[3], v_version))));
  update public.profiles set is_blocked = false where id = v_adv;

  insert into _sonda_lote values (v_out);
end
$sonda$;

select (
  (select payload from _sonda_lote)
  || jsonb_build_object(
    'indexes', jsonb_build_object(
      'idx_vehicles_live_id', pg_get_indexdef('public.idx_vehicles_live_id'::regclass),
      'idx_catalog_vehicles_live_id', pg_get_indexdef('public.idx_catalog_vehicles_live_id'::regclass),
      'idx_office_vehicles_live_id', pg_get_indexdef('public.idx_office_vehicles_live_id'::regclass)),
    'acl', jsonb_build_object(
      'anonExecute', has_function_privilege('anon', 'public.apply_vehicle_public_prices(text, jsonb)', 'execute'),
      'authenticatedExecute', has_function_privilege('authenticated', 'public.apply_vehicle_public_prices(text, jsonb)', 'execute')))
)::text;

rollback;
`
}

export function parsePublicPriceBatchProbe(
  raw: string,
): PublicPriceBatchProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda del precio público por lotes no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as PublicPriceBatchProbeSnapshot
}
