/**
 * Sonda de COMPORTAMIENTO de la vitrina de un vehículo (`vehicles.showcase.write`,
 * migración 20261003120000): `set_vehicle_showcase` y `apply_vehicle_public_price`.
 * Corre dentro de un `BEGIN … ROLLBACK` desde `pnpm gen:sql-snapshot`; al snapshot
 * llegan SQLSTATE, mensajes, HINT y lo que se lee de vuelta (nunca uuids ni marcas
 * de tiempo).
 *
 * QUÉ FIJA
 *
 *   · QUIÉN TIENE LA CLAVE. owner, admin y advisor (`keyHolders`).
 *   · EL ASESOR QUE NO CREÓ EL VEHÍCULO publica los tres orígenes. Antes, un
 *     UPDATE directo le devolvía cero filas (`directRows`: la RLS NO se abrió — es
 *     la prueba de que el UPDATE sobre la fila entera sigue cerrado); por la RPC
 *     las cuatro columnas de vitrina cambian (`publish*`) y NINGUNA otra
 *     (`otherColumnsUntouched`: la fila entera, menos las columnas de vitrina, el
 *     slug y el sello de edición, queda idéntica).
 *   · LA LISTA CERRADA. Un campo que no es de vitrina, el precio de Oficina, un
 *     parche vacío, un tipo equivocado, un precio negativo y un origen inválido se
 *     rechazan con 22023 y sin escribir nada.
 *   · SIN LA CLAVE, 42501 (se le quita la clave al rol `advisor` dentro de la
 *     transacción); con la cuenta BLOQUEADA, 42501.
 *   · LA PAPELERA. Un vehículo borrado no se publica ni se le recalcula el precio:
 *     HINT `en_papelera` (los tres orígenes) y, si el id no existe, `no_existe`.
 *   · EL PRECIO PÚBLICO. `apply_vehicle_public_price` escribe las seis columnas
 *     derivadas para el asesor que no creó el vehículo (`price*`), «sin precio»
 *     las deja todas en NULL, un par a medias o un rango invertido se rechazan, y
 *     tampoco toca ninguna otra columna.
 *   · ACL. `anon` no ejecuta ninguna de las dos; `authenticated` sí.
 */

export interface ShowcaseOutcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
  hint: string | null
  /** Lo que se leyó de vuelta, como postgres, antes de deshacer. */
  read: Record<string, unknown> | null
}

export type ShowcaseOrigin = 'usa' | 'china' | 'office'

export interface VehicleShowcaseProbeSnapshot {
  /** Roles de sistema con la clave. */
  keyHolders: string[]
  /** Filas que cambia un UPDATE directo de un asesor que no creó la ficha. */
  directRows: Record<ShowcaseOrigin, number>
  /** El asesor que no creó el vehículo publica, destaca y fija precio y nota. */
  publish: Record<ShowcaseOrigin, ShowcaseOutcome>
  /** Una clave presente con null borra el override y la nota (USA y China). */
  clearOverride: Record<'usa' | 'china', ShowcaseOutcome>
  /** `true` si, aparte de las columnas de vitrina, el slug y el sello de edición, la fila no cambió. */
  otherColumnsUntouched: Record<ShowcaseOrigin, boolean>
  rejected: Record<string, ShowcaseOutcome>
  noKey: ShowcaseOutcome
  blocked: ShowcaseOutcome
  trashed: Record<ShowcaseOrigin, ShowcaseOutcome>
  missing: ShowcaseOutcome
  price: Record<ShowcaseOrigin, ShowcaseOutcome>
  priceNone: ShowcaseOutcome
  priceRejected: Record<string, ShowcaseOutcome>
  priceTrashed: ShowcaseOutcome
  priceNoKey: ShowcaseOutcome
  acl: {
    anonExecute: boolean
    authenticatedExecute: boolean
  }
}

export function vehicleShowcaseProbeSql(): string {
  return `
begin;

create temp table _sonda_vitrina (payload jsonb) on commit drop;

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

-- Cuántas filas cambia p_sql (un UPDATE … RETURNING 1) corrido como p_uid; se deshace.
create function pg_temp.rows_as(p_uid uuid, p_sql text) returns integer
language plpgsql as $f$
declare
  v_n integer := -1;
begin
  begin
    perform set_config('request.jwt.claims',
      jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    execute 'with u as (' || p_sql || ' returning 1) select count(*)::int from u' into v_n;
    execute 'reset role';
    raise exception 'sonda rollback' using errcode = 'RB000';
  exception
    when sqlstate 'RB000' then null;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return v_n;
end
$f$;

-- La fila de p_origin/p_id como jsonb, sin las columnas de p_skip (como postgres).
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

do $sonda$
declare
  v_adv     uuid;
  v_usa     uuid;
  v_china   uuid;
  v_office  uuid;
  v_ghost   constant uuid := '00000000-0000-0000-0000-00000000dead';
  v_key     constant text := 'vehicles.showcase.write';
  v_out     jsonb := '{}'::jsonb;
  v_pub     jsonb := '{}'::jsonb;
  v_direct  jsonb := '{}'::jsonb;
  v_clear   jsonb := '{}'::jsonb;
  v_same    jsonb := '{}'::jsonb;
  v_rej     jsonb := '{}'::jsonb;
  v_trash   jsonb := '{}'::jsonb;
  v_price   jsonb := '{}'::jsonb;
  v_prej    jsonb := '{}'::jsonb;
  v_role_advisor uuid;
  v_owner   uuid;
  v_batch   uuid;
  v_row     record;
  v_rb      jsonb;
  -- Las columnas que la RPC puede tocar (más el slug, que un trigger deriva, y el sello de edición).
  v_skip    constant text[] := array[
    'is_public', 'public_highlight', 'public_price_usd', 'public_price_note',
    'public_price_from_usd', 'public_price_to_usd', 'public_price_version_id',
    'public_price_blue', 'public_price_official', 'public_price_at',
    'public_slug', 'updated_at', 'updated_by'];
begin
  select id into v_adv from public.profiles
   where role = 'advisor' and is_active and not is_blocked order by email limit 1;
  if v_adv is null then
    raise exception 'La sonda de la vitrina necesita un asesor activo en el seed.';
  end if;
  select id into v_role_advisor from public.roles where key = 'advisor';
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by email limit 1;

  -- Un vehículo de cada origen que el asesor NO creó (y fuera de la papelera). El seed no
  -- trae inventario: la sonda fabrica uno de cada origen, creado por el owner.
  if v_owner is null then
    raise exception 'La sonda de la vitrina necesita un owner activo en el seed.';
  end if;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  select 'SONDAVITRINA', 'SondaVitrina USA', 'Sonda', 'Vitrina', v_owner, v_owner, s.id
    from public.vehicle_states s where s.is_initial and s.is_active order by s.sort_order limit 1
  returning id into v_usa;
  insert into public.catalog_vehicles (description, category_id, created_by)
  select 'SondaVitrina China', c.id, v_owner from public.catalog_categories c order by c.sort_order limit 1
  returning id into v_china;
  insert into public.office_vehicles (brand, title, model, created_by)
  values ('Sonda', 'SondaVitrina Oficina', 'Vitrina', v_owner) returning id into v_office;
  if v_usa is null or v_china is null or v_office is null then
    raise exception 'La sonda de la vitrina necesita una fase inicial y una categoría del catálogo en el seed.';
  end if;

  v_out := v_out || jsonb_build_object('keyHolders', (
    select coalesce(jsonb_agg(r.key order by r.key), '[]'::jsonb)
      from public.role_permissions rp join public.roles r on r.id = rp.role_id
     where rp.permission_key = v_key));

  -- ── La RLS NO se abrió: el UPDATE directo sigue sin encontrar la fila ──────
  v_direct := jsonb_build_object(
    'usa',    pg_temp.rows_as(v_adv, format('update public.vehicles set color = color where id = %L', v_usa)),
    'china',  pg_temp.rows_as(v_adv, format('update public.catalog_vehicles set is_public = not is_public where id = %L', v_china)),
    'office', pg_temp.rows_as(v_adv, format('update public.office_vehicles set is_public = not is_public where id = %L', v_office)));
  v_out := v_out || jsonb_build_object('directRows', v_direct);

  -- ── Publicar, destacar, precio y nota — por la RPC ──────────────────────────
  v_pub := jsonb_build_object(
    'usa', pg_temp.run_as(v_adv,
      format($q$select public.set_vehicle_showcase('usa', %L, '{"is_public":false,"public_highlight":true,"public_price_usd":23456.5,"public_price_note":"nota"}'::jsonb)$q$, v_usa),
      format($q$select jsonb_build_object('is_public', is_public, 'public_highlight', public_highlight, 'public_price_usd', public_price_usd, 'public_price_note', public_price_note, 'updatedByIsActor', updated_by = %L) from public.vehicles where id = %L$q$, v_adv, v_usa)),
    'china', pg_temp.run_as(v_adv,
      format($q$select public.set_vehicle_showcase('china', %L, '{"is_public":true,"public_highlight":true,"public_price_usd":34567,"public_price_note":"nota"}'::jsonb)$q$, v_china),
      format($q$select jsonb_build_object('is_public', is_public, 'public_highlight', public_highlight, 'public_price_usd', public_price_usd, 'public_price_note', public_price_note, 'updatedByIsActor', updated_by = %L) from public.catalog_vehicles where id = %L$q$, v_adv, v_china)),
    'office', pg_temp.run_as(v_adv,
      format($q$select public.set_vehicle_showcase('office', %L, '{"is_public":true,"public_highlight":true}'::jsonb)$q$, v_office),
      format($q$select jsonb_build_object('is_public', is_public, 'public_highlight', public_highlight, 'updatedByIsActor', updated_by = %L) from public.office_vehicles where id = %L$q$, v_adv, v_office)));
  v_out := v_out || jsonb_build_object('publish', v_pub);

  -- Una clave presente con null es una escritura: borra el override y la nota.
  update public.vehicles set public_price_usd = 111, public_price_note = 'x' where id = v_usa;
  update public.catalog_vehicles set public_price_usd = 222, public_price_note = 'y' where id = v_china;
  v_clear := jsonb_build_object(
    'usa', pg_temp.run_as(v_adv,
      format($q$select public.set_vehicle_showcase('usa', %L, '{"public_price_usd":null,"public_price_note":null}'::jsonb)$q$, v_usa),
      format($q$select jsonb_build_object('public_price_usd', public_price_usd, 'public_price_note', public_price_note) from public.vehicles where id = %L$q$, v_usa)),
    'china', pg_temp.run_as(v_adv,
      format($q$select public.set_vehicle_showcase('china', %L, '{"public_price_usd":null,"public_price_note":null}'::jsonb)$q$, v_china),
      format($q$select jsonb_build_object('public_price_usd', public_price_usd, 'public_price_note', public_price_note) from public.catalog_vehicles where id = %L$q$, v_china)));
  v_out := v_out || jsonb_build_object('clearOverride', v_clear);

  -- ── Ninguna otra columna se mueve ───────────────────────────────────────────
  -- La fila entera, menos las columnas de vitrina, el slug y el sello de edición,
  -- antes y después de publicar.
  v_same := '{}'::jsonb;
  for v_row in
    select * from (values ('usa', v_usa), ('china', v_china), ('office', v_office)) t(origin, id)
  loop
    v_rb := pg_temp.run_as(v_adv,
      format($q$select public.set_vehicle_showcase(%L, %L, '{"is_public":true,"public_highlight":true}'::jsonb)$q$, v_row.origin, v_row.id),
      format($q$select jsonb_build_object('before', %L::jsonb, 'after', pg_temp.row_json(%L, %L, %L::text[]))$q$,
        pg_temp.row_json(v_row.origin, v_row.id, v_skip), v_row.origin, v_row.id, v_skip));
    v_same := v_same || jsonb_build_object(v_row.origin,
      (v_rb -> 'read' -> 'before') = (v_rb -> 'read' -> 'after'));
  end loop;
  v_out := v_out || jsonb_build_object('otherColumnsUntouched', v_same);

  -- ── Lo que no es de vitrina, se rechaza ─────────────────────────────────────
  v_rej := jsonb_build_object(
    'otherField',    pg_temp.run_as(v_adv, format($q$select public.set_vehicle_showcase('usa', %L, '{"buy_now_price":1}'::jsonb)$q$, v_usa)),
    'mixedFields',   pg_temp.run_as(v_adv, format($q$select public.set_vehicle_showcase('china', %L, '{"is_public":true,"purchase_price_china":1}'::jsonb)$q$, v_china)),
    'officePrice',   pg_temp.run_as(v_adv, format($q$select public.set_vehicle_showcase('office', %L, '{"public_price_usd":1}'::jsonb)$q$, v_office)),
    'officeNote',    pg_temp.run_as(v_adv, format($q$select public.set_vehicle_showcase('office', %L, '{"public_price_note":"x"}'::jsonb)$q$, v_office)),
    'emptyPatch',    pg_temp.run_as(v_adv, format($q$select public.set_vehicle_showcase('usa', %L, '{}'::jsonb)$q$, v_usa)),
    'notObject',     pg_temp.run_as(v_adv, format($q$select public.set_vehicle_showcase('usa', %L, '[1]'::jsonb)$q$, v_usa)),
    'badBoolean',    pg_temp.run_as(v_adv, format($q$select public.set_vehicle_showcase('usa', %L, '{"is_public":"si"}'::jsonb)$q$, v_usa)),
    'negativePrice', pg_temp.run_as(v_adv, format($q$select public.set_vehicle_showcase('usa', %L, '{"public_price_usd":-1}'::jsonb)$q$, v_usa)),
    'stringPrice',   pg_temp.run_as(v_adv, format($q$select public.set_vehicle_showcase('usa', %L, '{"public_price_usd":"12"}'::jsonb)$q$, v_usa)),
    'badNote',       pg_temp.run_as(v_adv, format($q$select public.set_vehicle_showcase('usa', %L, '{"public_price_note":5}'::jsonb)$q$, v_usa)),
    'badOrigin',     pg_temp.run_as(v_adv, format($q$select public.set_vehicle_showcase('oficina', %L, '{"is_public":true}'::jsonb)$q$, v_usa)),
    'nullOrigin',    pg_temp.run_as(v_adv, format($q$select public.set_vehicle_showcase(null, %L, '{"is_public":true}'::jsonb)$q$, v_usa)));
  v_out := v_out || jsonb_build_object('rejected', v_rej);

  -- ── Sin la clave y con la cuenta bloqueada ──────────────────────────────────
  delete from public.role_permissions where role_id = v_role_advisor and permission_key = v_key;
  v_out := v_out || jsonb_build_object('noKey', pg_temp.run_as(v_adv,
    format($q$select public.set_vehicle_showcase('usa', %L, '{"is_public":true}'::jsonb)$q$, v_usa)));
  v_out := v_out || jsonb_build_object('priceNoKey', pg_temp.run_as(v_adv,
    format($q$select public.apply_vehicle_public_price('usa', %L, 1, 2, null, 10, 7)$q$, v_usa)));
  insert into public.role_permissions (role_id, permission_key) values (v_role_advisor, v_key);

  update public.profiles set is_blocked = true where id = v_adv;
  v_out := v_out || jsonb_build_object('blocked', pg_temp.run_as(v_adv,
    format($q$select public.set_vehicle_showcase('usa', %L, '{"is_public":true}'::jsonb)$q$, v_usa)));
  update public.profiles set is_blocked = false where id = v_adv;

  -- ── La papelera ─────────────────────────────────────────────────────────────
  -- Una tanda de papelera (el CHECK de par exige deleted_at y trash_batch_id juntos).
  insert into public.trash_batches (kind, created_by, purge_after)
  values ('single', v_owner, now() + interval '30 days') returning id into v_batch;
  update public.vehicles set deleted_at = now(), deleted_by = v_owner, trash_batch_id = v_batch where id = v_usa;
  update public.catalog_vehicles set deleted_at = now(), deleted_by = v_owner, trash_batch_id = v_batch where id = v_china;
  update public.office_vehicles set deleted_at = now(), deleted_by = v_owner, trash_batch_id = v_batch where id = v_office;
  v_trash := jsonb_build_object(
    'usa',    pg_temp.run_as(v_adv, format($q$select public.set_vehicle_showcase('usa', %L, '{"is_public":true}'::jsonb)$q$, v_usa)),
    'china',  pg_temp.run_as(v_adv, format($q$select public.set_vehicle_showcase('china', %L, '{"is_public":true}'::jsonb)$q$, v_china)),
    'office', pg_temp.run_as(v_adv, format($q$select public.set_vehicle_showcase('office', %L, '{"is_public":true}'::jsonb)$q$, v_office)));
  v_out := v_out || jsonb_build_object('trashed', v_trash);
  v_out := v_out || jsonb_build_object('priceTrashed', pg_temp.run_as(v_adv,
    format($q$select public.apply_vehicle_public_price('usa', %L, 1, 2, null, 10, 7)$q$, v_usa)));
  update public.vehicles set deleted_at = null, deleted_by = null, trash_batch_id = null where id = v_usa;
  update public.catalog_vehicles set deleted_at = null, deleted_by = null, trash_batch_id = null where id = v_china;
  update public.office_vehicles set deleted_at = null, deleted_by = null, trash_batch_id = null where id = v_office;

  v_out := v_out || jsonb_build_object('missing', pg_temp.run_as(v_adv,
    format($q$select public.set_vehicle_showcase('usa', %L, '{"is_public":true}'::jsonb)$q$, v_ghost)));

  -- ── El precio público derivado ──────────────────────────────────────────────
  v_price := jsonb_build_object(
    'usa', pg_temp.run_as(v_adv,
      format($q$select public.apply_vehicle_public_price('usa', %L, 10000, 12000, null, 10.5, 7)$q$, v_usa),
      format($q$select jsonb_build_object('from', public_price_from_usd, 'to', public_price_to_usd, 'blue', public_price_blue, 'official', public_price_official, 'hasAt', public_price_at is not null, 'version', public_price_version_id) from public.vehicles where id = %L$q$, v_usa)),
    'china', pg_temp.run_as(v_adv,
      format($q$select public.apply_vehicle_public_price('china', %L, 20000, 22000, null, 10.5, 7)$q$, v_china),
      format($q$select jsonb_build_object('from', public_price_from_usd, 'to', public_price_to_usd, 'blue', public_price_blue, 'official', public_price_official, 'hasAt', public_price_at is not null, 'version', public_price_version_id) from public.catalog_vehicles where id = %L$q$, v_china)),
    'office', pg_temp.run_as(v_adv,
      format($q$select public.apply_vehicle_public_price('office', %L, 30000, 32000, null, 10.5, 7)$q$, v_office),
      format($q$select jsonb_build_object('from', public_price_from_usd, 'to', public_price_to_usd, 'blue', public_price_blue, 'official', public_price_official, 'hasAt', public_price_at is not null, 'version', public_price_version_id) from public.office_vehicles where id = %L$q$, v_office)));
  v_out := v_out || jsonb_build_object('price', v_price);

  -- «Sin precio»: las seis columnas en NULL (nunca una sola, nunca 0).
  update public.vehicles set public_price_from_usd = 1, public_price_to_usd = 2,
         public_price_blue = 3, public_price_official = 4, public_price_at = now()
   where id = v_usa;
  v_out := v_out || jsonb_build_object('priceNone', pg_temp.run_as(v_adv,
    format($q$select public.apply_vehicle_public_price('usa', %L)$q$, v_usa),
    format($q$select jsonb_build_object('from', public_price_from_usd, 'to', public_price_to_usd, 'blue', public_price_blue, 'official', public_price_official, 'at', public_price_at, 'version', public_price_version_id) from public.vehicles where id = %L$q$, v_usa)));

  v_prej := jsonb_build_object(
    'halfPair',  pg_temp.run_as(v_adv, format($q$select public.apply_vehicle_public_price('usa', %L, 1, null, null, 10, 7)$q$, v_usa)),
    'inverted',  pg_temp.run_as(v_adv, format($q$select public.apply_vehicle_public_price('usa', %L, 5, 1, null, 10, 7)$q$, v_usa)),
    'negative',  pg_temp.run_as(v_adv, format($q$select public.apply_vehicle_public_price('usa', %L, -5, 1, null, 10, 7)$q$, v_usa)),
    'noRates',   pg_temp.run_as(v_adv, format($q$select public.apply_vehicle_public_price('usa', %L, 1, 2)$q$, v_usa)),
    'badOrigin', pg_temp.run_as(v_adv, format($q$select public.apply_vehicle_public_price('x', %L, 1, 2, null, 10, 7)$q$, v_usa)),
    'missing',   pg_temp.run_as(v_adv, format($q$select public.apply_vehicle_public_price('usa', %L, 1, 2, null, 10, 7)$q$, v_ghost)));
  v_out := v_out || jsonb_build_object('priceRejected', v_prej);

  -- ── ACL ─────────────────────────────────────────────────────────────────────
  v_out := v_out || jsonb_build_object('acl', jsonb_build_object(
    'anonExecute',
      has_function_privilege('anon', 'public.set_vehicle_showcase(text, uuid, jsonb)', 'execute')
      or has_function_privilege('anon', 'public.apply_vehicle_public_price(text, uuid, numeric, numeric, uuid, numeric, numeric)', 'execute'),
    'authenticatedExecute',
      has_function_privilege('authenticated', 'public.set_vehicle_showcase(text, uuid, jsonb)', 'execute')
      and has_function_privilege('authenticated', 'public.apply_vehicle_public_price(text, uuid, numeric, numeric, uuid, numeric, numeric)', 'execute')));

  insert into _sonda_vitrina (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_vitrina;

rollback;
`
}

export function parseVehicleShowcaseProbe(
  raw: string,
): VehicleShowcaseProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de la vitrina de un vehículo no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as VehicleShowcaseProbeSnapshot
}
