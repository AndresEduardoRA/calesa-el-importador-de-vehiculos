import {
  DEALER_PAIR_PER_CONTAINER_COLUMNS,
  DEALER_PAIR_WRITTEN_SHARED_COLUMNS,
} from '../../src/features/cotizaciones/dealer/lib/dealer-pair-columns'

/**
 * El catálogo de vehículos de la Compra dealer USA, parte D1 (docs/catalogo-dealer.md
 * §1, §7, §8 y §11), medido por COMPORTAMIENTO. El texto de las funciones, las
 * políticas y los índices lo fija `dealer-catalog.sql-parity.test.ts` desde el
 * catálogo; esto prueba lo que hacen, con cada actor real del seed.
 *
 * PERMISOS (P2, respondida el 2026-11-04). Leer lo hace cualquier autenticado;
 * escribir (las dos tablas y el bucket `dealer`), SÓLO dueño y admin y sin bloqueo:
 * el mecanismo de `catalog_vehicles` (`get_my_role()`) más `NOT is_blocked`. No hay
 * clave de permiso nueva. Los seis actores: dueño, admin, asesor, asesor bloqueado,
 * admin bloqueado (se bloquea dentro de la sonda) y `anon`.
 *
 * Todo corre en `BEGIN … ROLLBACK` con `SET CONSTRAINTS ALL IMMEDIATE`: sin eso el
 * trigger diferido de la pareja no correría antes del ROLLBACK y una pareja con
 * fichas distintas nunca fallaría (el mismo truco que `dealer-pair-probe.ts`).
 *
 * Lo que mide, por bloque:
 *   - `rls/*`: actor × tabla × operación. Un INSERT denegado es `42501`; un
 *     UPDATE o DELETE denegado no falla, afecta 0 filas; `anon` no tiene ni el GRANT.
 *   - `storage/*`: actor × operación sobre `storage.objects` del bucket `dealer`.
 *   - `facts.removeNeedsSelect`: sin la política SELECT, `remove()` (un
 *     `DELETE … RETURNING`) no ve la fila y no borra nada, sin error.
 *   - `facts.price/*`: la fecha del precio (precio nuevo = hoy, una fecha corregida a
 *     mano se respeta, sin precio no hay fecha).
 *   - `cases.cap/*`: el tope de 12 fotos.
 *   - `cases.pair/*`, `cases.rpc/*`: una pareja con fichas distintas cae, con la misma
 *     pasa; `update_dealer_quote_pair` vincula, desvincula y exige la columna; el
 *     asesor que es autor SÍ vincula una ficha, otro asesor no (`42501`).
 *   - `cases.delete/*`: borrar una ficha con cotización da `23503`; sin cotización
 *     borra y las imágenes caen.
 *   - `facts.cursor/*`, `cases.search/*`: se siembran 1005 fichas y se pagina entera
 *     (la 1001 aparece, sin repetir ni saltar, con empates de `created_at`).
 *   - `facts.refcount/*`: `storage_object_refcount` cuenta el bucket `dealer`.
 *   - `catalog`: los índices, el bucket, las políticas de storage y los ACL.
 *
 * Sólo SQLSTATE, mensajes, conteos y booleanos: nada de uuids ni fechas de hoy,
 * porque `snapshot-freshness.test.ts` regenera todo y compara byte a byte.
 */

export interface DealerCatalogOutcome {
  sqlstate: string | null
  message: string | null
  /** Filas afectadas (DML) o el valor escalar (conteos); `null` si falló. */
  rows: number | null
}

export interface DealerCatalogPolicyRow {
  cmd: string
  roles: string[]
  using: string | null
  withCheck: string | null
}

export interface DealerCatalogProbeSnapshot {
  /** `actor/tabla/operación` → resultado. */
  rls: Record<string, DealerCatalogOutcome>
  /** `actor/operación` sobre `storage.objects` del bucket `dealer`. */
  storage: Record<string, DealerCatalogOutcome>
  cases: Record<string, DealerCatalogOutcome>
  facts: Record<string, unknown>
  catalog: {
    /** `pg_indexes.indexdef` de cada índice del catálogo dealer. */
    indexes: Record<string, string | null>
    bucket: {
      public: boolean | null
      fileSizeLimit: number | null
      allowedMimeTypes: string[] | null
    }
    /** Las políticas de `storage.objects` cuyo nombre empieza con `dealer_`. */
    storagePolicies: Record<string, DealerCatalogPolicyRow>
    /** Los privilegios sobre la firma de seis argumentos (`null` = esa firma no existe). */
    searchFnExecute: { authenticated: boolean | null; anon: boolean | null }
    /** Cuántas funciones `public.search_dealer_vehicles` hay (una sola). */
    searchFnOverloads: number
    /** ¿Sigue existiendo la firma vieja de cinco argumentos? (no debe) */
    searchFnFiveArgsExists: boolean
    /** ¿Puede ejecutarla `PUBLIC`? (una función nueva nace con EXECUTE para PUBLIC) */
    searchFnPublicExecute: boolean | null
    tableAnonPrivileges: Record<string, boolean>
    rlsEnabled: Record<string, boolean>
    /** Cuántas políticas de las dos tablas nuevas son `TO public`. */
    publicPolicies: number
  }
}

const textArray = (list: readonly string[]): string =>
  `array[${list.map((c) => `'${c}'`).join(', ')}]::text[]`

/**
 * El script entero. Se corre con `psql -v ON_ERROR_STOP=1 -qAt`: la única
 * línea de salida es el JSON. Cualquier error de fixture aborta la sonda.
 */
export function dealerCatalogProbeSql(): string {
  const written = textArray(DEALER_PAIR_WRITTEN_SHARED_COLUMNS)
  const perContainer = DEALER_PAIR_PER_CONTAINER_COLUMNS
  return `
begin;

create temp table _sonda_dc (payload jsonb) on commit drop;
create temp table _dc_r (n serial, kind text, key text, val jsonb) on commit drop;

-- Corre p_sql como p_actor (anon, o authenticated con p_uid). p_scalar = true: la sentencia devuelve UN valor (un conteo) y
-- ése es 'rows'; si no, 'rows' son las filas afectadas. p_keep = false: mide y deshace (RB000); true: los efectos quedan.
create function pg_temp.run(p_actor text, p_uid uuid, p_sql text, p_keep boolean default false, p_scalar boolean default false) returns jsonb
language plpgsql as $f$
declare
  v_state text;
  v_msg   text;
  v_rows  bigint;
begin
  begin
    perform set_config('request.jwt.claims',
      case when p_actor = 'anon' then '{"role":"anon"}'
           else jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text end, true);
    -- Sin esto, el trigger de protección de storage.objects rechaza todo DELETE antes de que corra la política.
    perform set_config('storage.allow_delete_query', 'true', true);
    execute case when p_actor = 'anon' then 'set local role anon' else 'set local role authenticated' end;
    if p_scalar then
      execute p_sql into v_rows;
    else
      execute p_sql;
      get diagnostics v_rows = row_count;
    end if;
    if not p_keep then
      raise exception 'sonda rollback' using errcode = 'RB000';
    end if;
  exception
    when sqlstate 'RB000' then null;
    when others then
      v_state := sqlstate;
      v_msg   := sqlerrm;
      v_rows  := null;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return jsonb_build_object('sqlstate', v_state, 'message', v_msg, 'rows', v_rows);
end
$f$;

-- Lo mismo con los efectos puestos, y una fixture que falla aborta la sonda entera.
create function pg_temp.must(p_actor text, p_uid uuid, p_sql text) returns void
language plpgsql as $f$
declare
  v_res jsonb := pg_temp.run(p_actor, p_uid, p_sql, true);
begin
  if v_res->>'sqlstate' is not null then
    raise exception 'Fixture de la sonda del catálogo dealer falló (%): % — %', p_sql, v_res->>'sqlstate', v_res->>'message';
  end if;
end
$f$;

create function pg_temp.rec(p_kind text, p_key text, p_val jsonb) returns void
language sql as $f$
  insert into _dc_r (kind, key, val) values (p_kind, p_key, p_val)
$f$;

-- Las dos filas de una pareja en UNA sentencia (la forma que satisface el trigger diferido), cada una con su ficha.
create function pg_temp.ins_pair(p_pair uuid, p_author uuid, p_f20 uuid, p_f40 uuid) returns text
language sql as $f$
  select format('insert into public.quotes (created_by, import_source, kind, dealer_container, dealer_pair_id, title, created_at, updated_at, auction, dealer_vehicle_id) values (%L, ''dealer'', ''preliminary'', 20, %L, ''sonda catalogo'', ''2000-01-01T00:00:00Z'', ''2000-01-01T00:00:00Z'', 1000, %L), (%L, ''dealer'', ''preliminary'', 40, %L, ''sonda catalogo'', ''2000-01-01T00:00:00Z'', ''2000-01-01T00:00:00Z'', 1000, %L)',
                p_author, p_pair, p_f20, p_author, p_pair, p_f40)
$f$;

create function pg_temp.pid(p_pair uuid, p_container int) returns uuid
language sql as $f$
  select id from public.quotes where dealer_pair_id = p_pair and dealer_container = p_container
$f$;

-- El cuerpo p_shared de la RPC: las columnas compartidas de una fila, con cambios encima.
create function pg_temp.shared_payload(p_id uuid, p_over jsonb) returns jsonb
language sql as $f$
  select coalesce(jsonb_object_agg(k, to_jsonb(q) -> k), '{}'::jsonb) || p_over
    from public.quotes q, unnest(${written}) as k
   where q.id = p_id
$f$;

create function pg_temp.per_payload() returns jsonb
language sql as $f$
  select jsonb_build_object('20', jsonb_build_object(
           ${perContainer.map((c, i) => `'${c}', ${[9600, 1200, 100000, 1234000, 100100][i]}`).join(', ')}),
         '40', jsonb_build_object(
           ${perContainer.map((c, i) => `'${c}', ${[5800, 600, 60000, 734000, 60100][i]}`).join(', ')}))
$f$;

create function pg_temp.rpc_sql(p_pair uuid, p_token text, p_shared jsonb) returns text
language sql as $f$
  select format('select public.update_dealer_quote_pair(%L, %L, %L::jsonb, %L::jsonb)', p_pair, p_token, p_shared, pg_temp.per_payload())
$f$;

-- Pagina TODA la lista como p_uid, con el cursor que devuelve la fila anterior (el created_at pasa por texto, como viaja
-- por PostgREST). Devuelve conteos y booleanos: cuántas filas, cuántas distintas, cuántas páginas, si el orden es estricto
-- y si apareció la fila p_must (la más vieja de las sembradas, más allá de la 1000).
create function pg_temp.paginate(p_uid uuid, p_q text, p_status text, p_limit int, p_must uuid) returns jsonb
language plpgsql as $f$
declare
  v_at     timestamptz;
  v_id     uuid;
  v_ids    uuid[] := '{}';
  v_pages  int := 0;
  v_n      int;
  v_sorted boolean := true;
  v_prev_at timestamptz;
  v_prev_id uuid;
  r        record;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  loop
    v_n := 0;
    for r in select * from public.search_dealer_vehicles(p_q, p_status, v_at, v_id, p_limit) loop
      v_n := v_n + 1;
      v_ids := v_ids || r.id;
      if v_prev_at is not null and not (r.created_at, r.id) < (v_prev_at, v_prev_id) then
        v_sorted := false;
      end if;
      v_prev_at := r.created_at;
      v_prev_id := r.id;
      v_at := (r.created_at::text)::timestamptz;
      v_id := r.id;
    end loop;
    v_pages := v_pages + 1;
    exit when v_n = 0 or v_pages > 400;
  end loop;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return jsonb_build_object(
    'rows', cardinality(v_ids),
    'distinct', (select count(distinct x) from unnest(v_ids) x),
    'pages', v_pages,
    'strictlyOrdered', v_sorted,
    'includesLast', p_must = any (v_ids));
end
$f$;

-- Lo mismo que paginate, pero con p_type (el sexto argumento de la RPC). Un error de la llamada (la RPC todavía no tiene el
-- parámetro, o un tipo inválido) NO aborta la sonda: vuelve como {error: sqlstate}, así sólo se pone en rojo lo que lo mide.
create function pg_temp.paginate_type(p_uid uuid, p_q text, p_status text, p_limit int, p_must uuid, p_type text) returns jsonb
language plpgsql as $f$
declare
  v_at     timestamptz;
  v_id     uuid;
  v_ids    uuid[] := '{}';
  v_types  text[] := '{}';
  v_pages  int := 0;
  v_n      int;
  v_sorted boolean := true;
  v_prev_at timestamptz;
  v_prev_id uuid;
  r        record;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    loop
      v_n := 0;
      for r in select * from public.search_dealer_vehicles(p_q, p_status, v_at, v_id, p_limit, p_type) loop
        v_n := v_n + 1;
        v_ids := v_ids || r.id;
        v_types := v_types || r.vehicle_type;
        if v_prev_at is not null and not (r.created_at, r.id) < (v_prev_at, v_prev_id) then
          v_sorted := false;
        end if;
        v_prev_at := r.created_at;
        v_prev_id := r.id;
        v_at := (r.created_at::text)::timestamptz;
        v_id := r.id;
      end loop;
      v_pages := v_pages + 1;
      exit when v_n = 0 or v_pages > 400;
    end loop;
  exception when others then
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    return jsonb_build_object('error', sqlstate);
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return jsonb_build_object(
    'rows', cardinality(v_ids),
    'distinct', (select count(distinct x) from unnest(v_ids) x),
    'pages', v_pages,
    'strictlyOrdered', v_sorted,
    'includesLast', p_must = any (v_ids),
    'types', (select coalesce(jsonb_agg(distinct t), '[]'::jsonb) from unnest(v_types) t));
end
$f$;

do $sonda$
declare
  v_owner  uuid;
  v_admin  uuid;
  v_admin2 uuid;
  v_adv    uuid;
  v_adv2   uuid;
  v_blk    uuid;
  v_dv     uuid := gen_random_uuid();   -- la ficha de la matriz de RLS, con una foto
  v_di     uuid := gen_random_uuid();
  v_f1     uuid := gen_random_uuid();
  v_f2     uuid := gen_random_uuid();
  v_f3     uuid := gen_random_uuid();   -- con una cotización: no se borra
  v_f4     uuid := gen_random_uuid();   -- sin cotización y con dos fotos: se borra y las fotos caen
  v_fcap   uuid := gen_random_uuid();
  v_fp     uuid := gen_random_uuid();   -- la del trigger de la fecha
  v_fpu    uuid := gen_random_uuid();   -- la del trigger de la fecha, con sólo precio usado
  v_oldest uuid := gen_random_uuid();
  v_p1     constant uuid := gen_random_uuid();
  v_p2     constant uuid := gen_random_uuid();
  v_p3     constant uuid := gen_random_uuid();
  v_p4     constant uuid := gen_random_uuid();
  v_token  text;
  v_actor  record;
  v_op     record;
  v_res    jsonb;
  v_x      bigint;
  v_y      bigint;
  v_left   bigint;
  v_actors jsonb;
begin
  select id into v_owner  from public.profiles where role = 'owner'   and is_active and not is_blocked order by id limit 1;
  select id into v_admin  from public.profiles where role = 'admin'   and is_active and not is_blocked order by id limit 1;
  select id into v_admin2 from public.profiles where role = 'admin'   and is_active and not is_blocked and id <> v_admin order by id limit 1;
  select id into v_adv    from public.profiles where role = 'advisor' and is_active and not is_blocked order by id limit 1;
  select id into v_adv2   from public.profiles where role = 'advisor' and is_active and not is_blocked and id <> v_adv order by id limit 1;
  select id into v_blk    from public.profiles where role = 'advisor' and is_blocked order by id limit 1;
  if v_owner is null or v_admin is null or v_admin2 is null or v_adv is null or v_adv2 is null or v_blk is null then
    raise exception 'La sonda del catálogo dealer necesita un owner, dos admin, dos asesores activos y un asesor bloqueado en el seed';
  end if;

  -- Un admin bloqueado: lo bloquea la sonda (como postgres, dentro del rollback). get_my_role() sigue diciendo «admin»: lo que
  -- lo frena es el NOT is_blocked de las políticas dealer (desde 20261105130000 también el de las de China y Oficina).
  update public.profiles set is_blocked = true where id = v_admin2;

  -- Sin esto el trigger diferido de la pareja no correría antes del ROLLBACK.
  set constraints all immediate;

  -- Hermética: los conteos y la paginación de abajo no dependen de que la base traiga fichas (un e2e o una carga a mano las
  -- dejaría). Todo esto se deshace con el ROLLBACK.
  update public.quotes set dealer_vehicle_id = null where dealer_vehicle_id is not null;
  delete from public.dealer_vehicles;

  -- ── Fixtures (como postgres: sin RLS) ───────────────────────────────────────
  insert into public.dealer_vehicles (id, title, brand, model, vin, dealer_name, created_by)
  values (v_dv, 'Sonda Toyota RAV4', 'Toyota', 'RAV4', '1HGCM82633A004352', 'Sonda Dealer', v_owner),
         (v_f1,  'Sonda ficha 1', 'Honda', 'Civic', '1HGCM82633A000001', 'Sonda Dealer', v_owner),
         (v_f2,  'Sonda ficha 2', 'Honda', 'Fit',   '1HGCM82633A000002', 'Sonda Dealer', v_owner),
         (v_f3,  'Sonda ficha 3', 'Ford',  'Ranger','1HGCM82633A000003', 'Sonda Dealer', v_owner),
         (v_f4,  'Sonda ficha 4', 'Ford',  'Fiesta','1HGCM82633A000004', 'Sonda Dealer', v_owner),
         (v_fcap,'Sonda ficha cap','Kia',  'Rio',   '1HGCM82633A000005', 'Sonda Dealer', v_owner);
  insert into public.dealer_vehicle_images (id, dealer_vehicle_id, url, sort_order) values
    (v_di, v_dv, 'http://127.0.0.1/storage/v1/object/public/dealer/sonda/uno.webp', 0),
    (gen_random_uuid(), v_dv, 'http://127.0.0.1/storage/v1/object/public/dealer/sonda/dos.webp', 1),
    (gen_random_uuid(), v_f4, 'http://127.0.0.1/storage/v1/object/public/dealer/sonda/f4a.webp', 0),
    (gen_random_uuid(), v_f4, 'http://127.0.0.1/storage/v1/object/public/dealer/sonda/f4b.webp', 1);
  insert into storage.objects (bucket_id, name, owner_id) values ('dealer', 'sonda/uno.webp', 'sonda-dc');

  v_actors := jsonb_build_array(
    jsonb_build_object('name', 'owner',          'role', 'authenticated', 'uid', v_owner),
    jsonb_build_object('name', 'admin',          'role', 'authenticated', 'uid', v_admin),
    jsonb_build_object('name', 'advisor',        'role', 'authenticated', 'uid', v_adv),
    jsonb_build_object('name', 'advisorBlocked', 'role', 'authenticated', 'uid', v_blk),
    jsonb_build_object('name', 'adminBlocked',   'role', 'authenticated', 'uid', v_admin2),
    jsonb_build_object('name', 'anon',           'role', 'anon',          'uid', null));

  -- ── RLS: actor × tabla × operación ──────────────────────────────────────────
  for v_actor in select a->>'name' as name, a->>'role' as role, nullif(a->>'uid', '')::uuid as uid
                   from jsonb_array_elements(v_actors) a loop
    for v_op in
      select * from (values
        ('dealer_vehicles', 'select', format('select count(*) from public.dealer_vehicles where id = %L', v_dv), true),
        ('dealer_vehicles', 'insert', format('insert into public.dealer_vehicles (title, created_by) values (''sonda'', %L)', v_actor.uid), false),
        ('dealer_vehicles', 'update', format('update public.dealer_vehicles set note = ''n'' where id = %L', v_dv), false),
        ('dealer_vehicles', 'delete', format('delete from public.dealer_vehicles where id = %L', v_dv), false),
        ('dealer_vehicle_images', 'select', format('select count(*) from public.dealer_vehicle_images where id = %L', v_di), true),
        ('dealer_vehicle_images', 'insert', format('insert into public.dealer_vehicle_images (dealer_vehicle_id, url) values (%L, ''http://127.0.0.1/storage/v1/object/public/dealer/sonda/x.webp'')', v_dv), false),
        ('dealer_vehicle_images', 'update', format('update public.dealer_vehicle_images set sort_order = 9 where id = %L', v_di), false),
        ('dealer_vehicle_images', 'delete', format('delete from public.dealer_vehicle_images where id = %L', v_di), false)
      ) t(tbl, op, sql, scalar)
    loop
      perform pg_temp.rec('rls', v_actor.name || '/' || v_op.tbl || '/' || v_op.op,
        pg_temp.run(v_actor.role, v_actor.uid, v_op.sql, false, v_op.scalar));
    end loop;

    -- ── storage.objects del bucket dealer: leer, subir, borrar y modificar ──
    for v_op in
      select * from (values
        ('select', 'select count(*) from storage.objects where bucket_id = ''dealer'' and name = ''sonda/uno.webp''', true),
        ('insert', format('insert into storage.objects (bucket_id, name, owner_id) values (''dealer'', %L, ''sonda-dc'')', 'sonda/nuevo-' || v_actor.name), false),
        ('update', 'update storage.objects set metadata = metadata where bucket_id = ''dealer'' and name = ''sonda/uno.webp''', false),
        ('delete', 'delete from storage.objects where bucket_id = ''dealer'' and name = ''sonda/uno.webp''', false)
      ) t(op, sql, scalar)
    loop
      perform pg_temp.rec('storage', v_actor.name || '/' || v_op.op,
        pg_temp.run(v_actor.role, v_actor.uid, v_op.sql, false, v_op.scalar));
    end loop;
  end loop;

  -- ── remove() de la API borra con DELETE … RETURNING: sin la política SELECT no ve la fila y no borra nada ──
  v_x := (pg_temp.run('authenticated', v_owner,
    'with d as (delete from storage.objects where bucket_id = ''dealer'' and name = ''sonda/uno.webp'' returning name) select count(*) from d',
    false, true) ->> 'rows')::bigint;
  begin
    drop policy dealer_select_writer on storage.objects;
    v_y := (pg_temp.run('authenticated', v_owner,
      'with d as (delete from storage.objects where bucket_id = ''dealer'' and name = ''sonda/uno.webp'' returning name) select count(*) from d',
      false, true) ->> 'rows')::bigint;
    v_res := pg_temp.run('authenticated', v_owner,
      'delete from storage.objects where bucket_id = ''dealer'' and name = ''sonda/uno.webp''', false);
    select count(*) into v_left from storage.objects where bucket_id = 'dealer' and name = 'sonda/uno.webp';
    raise exception 'sonda rollback' using errcode = 'RB000';
  exception when sqlstate 'RB000' then null;
  end;
  perform pg_temp.rec('facts', 'removeNeedsSelect', jsonb_build_object(
    'returningWithSelectPolicy', v_x,
    'returningWithoutSelectPolicy', v_y,
    'plainDeleteWithoutSelectPolicy', v_res -> 'rows',
    'objectStillThere', v_left = 1));

  -- ── La fecha de los precios: una para los dos (20261105136000) ──────────────
  perform pg_temp.must('authenticated', v_owner, format(
    'insert into public.dealer_vehicles (id, title, created_by, dealer_price_new_usd) values (%L, ''Sonda precio'', %L, 1000)', v_fp, v_owner));
  perform pg_temp.rec('facts', 'price/insertWithPriceIsToday',
    to_jsonb((select dealer_price_at = current_date from public.dealer_vehicles where id = v_fp)));
  perform pg_temp.must('authenticated', v_owner, format(
    'insert into public.dealer_vehicles (id, title, created_by, dealer_price_used_usd) values (%L, ''Sonda precio usado'', %L, 900)', v_fpu, v_owner));
  perform pg_temp.rec('facts', 'price/insertWithUsedOnlyIsToday',
    to_jsonb((select dealer_price_at = current_date and dealer_price_new_usd is null from public.dealer_vehicles where id = v_fpu)));
  update public.dealer_vehicles set dealer_price_at = date '2020-01-01' where id = v_fp;
  perform pg_temp.rec('facts', 'price/dateOnlyChangeKept',
    to_jsonb((select dealer_price_at = date '2020-01-01' from public.dealer_vehicles where id = v_fp)));
  update public.dealer_vehicles set dealer_price_new_usd = 2000 where id = v_fp;
  perform pg_temp.rec('facts', 'price/newPriceSetsToday',
    to_jsonb((select dealer_price_at = current_date from public.dealer_vehicles where id = v_fp)));
  update public.dealer_vehicles set dealer_price_at = date '2020-01-01' where id = v_fp;
  update public.dealer_vehicles set dealer_price_used_usd = 1500 where id = v_fp;
  perform pg_temp.rec('facts', 'price/usedPriceSetsToday',
    to_jsonb((select dealer_price_at = current_date from public.dealer_vehicles where id = v_fp)));
  update public.dealer_vehicles set dealer_price_new_usd = 3000, dealer_price_at = date '2021-02-03' where id = v_fp;
  perform pg_temp.rec('facts', 'price/handCorrectedDateKept',
    to_jsonb((select dealer_price_at = date '2021-02-03' from public.dealer_vehicles where id = v_fp)));
  update public.dealer_vehicles set dealer_price_at = null where id = v_fp;
  perform pg_temp.rec('facts', 'price/nullDateWithPriceSetsToday',
    to_jsonb((select dealer_price_at = current_date from public.dealer_vehicles where id = v_fp)));
  update public.dealer_vehicles set dealer_price_new_usd = null where id = v_fp;
  perform pg_temp.rec('facts', 'price/oneLeftKeepsDate',
    to_jsonb((select dealer_price_at is not null and dealer_price_used_usd = 1500 from public.dealer_vehicles where id = v_fp)));
  update public.dealer_vehicles set dealer_price_used_usd = null where id = v_fp;
  perform pg_temp.rec('facts', 'price/noPriceNoDate',
    to_jsonb((select dealer_price_at is null from public.dealer_vehicles where id = v_fp)));
  -- La columna vieja ya no da fecha: el trigger la mira por los dos precios nuevos.
  update public.dealer_vehicles set dealer_price_usd = 1234, dealer_price_at = date '2021-02-03' where id = v_fp;
  perform pg_temp.rec('facts', 'price/legacyColumnNoDate',
    to_jsonb((select dealer_price_at is null from public.dealer_vehicles where id = v_fp)));
  perform pg_temp.rec('cases', 'price/zeroPrice',
    pg_temp.run('authenticated', v_owner, format('update public.dealer_vehicles set dealer_price_new_usd = 0 where id = %L', v_fp)));
  perform pg_temp.rec('cases', 'price/negativePrice',
    pg_temp.run('authenticated', v_owner, format('update public.dealer_vehicles set dealer_price_new_usd = -5 where id = %L', v_fp)));
  perform pg_temp.rec('cases', 'price/zeroUsedPrice',
    pg_temp.run('authenticated', v_owner, format('update public.dealer_vehicles set dealer_price_used_usd = 0 where id = %L', v_fp)));
  perform pg_temp.rec('cases', 'price/negativeUsedPrice',
    pg_temp.run('authenticated', v_owner, format('update public.dealer_vehicles set dealer_price_used_usd = -5 where id = %L', v_fp)));
  perform pg_temp.rec('cases', 'vehicle/badType',
    pg_temp.run('authenticated', v_owner, format('update public.dealer_vehicles set vehicle_type = ''camion'' where id = %L', v_fp)));
  perform pg_temp.rec('cases', 'vehicle/blankTitle',
    pg_temp.run('authenticated', v_owner, format('update public.dealer_vehicles set title = ''   '' where id = %L', v_fp)));
  perform pg_temp.rec('cases', 'vehicle/badUrl',
    pg_temp.run('authenticated', v_owner, format('update public.dealer_vehicles set listing_url = ''ftp://x'' where id = %L', v_fp)));
  perform pg_temp.rec('cases', 'vehicle/insertForAnotherAuthor',
    pg_temp.run('authenticated', v_owner, format('insert into public.dealer_vehicles (title, created_by) values (''x'', %L)', v_admin)));
  perform pg_temp.rec('facts', 'vehicle/defaults', (
    select jsonb_build_object('type', vehicle_type, 'active', is_active)
      from public.dealer_vehicles where id = v_f1));

  -- ── El tope de 12 fotos ─────────────────────────────────────────────────────
  perform pg_temp.must('authenticated', v_owner, format(
    'insert into public.dealer_vehicle_images (dealer_vehicle_id, url, sort_order) select %L, ''http://127.0.0.1/storage/v1/object/public/dealer/sonda/cap-'' || i || ''.webp'', i from generate_series(1, 12) i', v_fcap));
  perform pg_temp.rec('facts', 'cap/afterTwelve', to_jsonb((select count(*) from public.dealer_vehicle_images where dealer_vehicle_id = v_fcap)));
  perform pg_temp.rec('cases', 'cap/thirteenth', pg_temp.run('authenticated', v_owner, format(
    'insert into public.dealer_vehicle_images (dealer_vehicle_id, url) values (%L, ''http://127.0.0.1/storage/v1/object/public/dealer/sonda/cap-13.webp'')', v_fcap)));
  perform pg_temp.rec('cases', 'cap/otherFichaStillAccepts', pg_temp.run('authenticated', v_owner, format(
    'insert into public.dealer_vehicle_images (dealer_vehicle_id, url) values (%L, ''http://127.0.0.1/storage/v1/object/public/dealer/sonda/f1.webp'')', v_f1)));

  -- ── La pareja y la ficha ────────────────────────────────────────────────────
  perform pg_temp.rec('cases', 'pair/sameFicha', pg_temp.run('authenticated', v_adv, pg_temp.ins_pair(v_p1, v_adv, v_f1, v_f1), true));
  perform pg_temp.rec('facts', 'pair/sameFichaLinkedBoth', to_jsonb((
    select count(*) = 2 from public.quotes where dealer_pair_id = v_p1 and dealer_vehicle_id = v_f1)));
  perform pg_temp.rec('cases', 'pair/differentFichas', pg_temp.run('authenticated', v_adv, pg_temp.ins_pair(gen_random_uuid(), v_adv, v_f1, v_f2)));
  perform pg_temp.rec('cases', 'pair/onlyOneLinked', pg_temp.run('authenticated', v_adv, pg_temp.ins_pair(gen_random_uuid(), v_adv, v_f1, null)));
  perform pg_temp.rec('cases', 'pair/missingFicha', pg_temp.run('authenticated', v_adv, pg_temp.ins_pair(gen_random_uuid(), v_adv, gen_random_uuid(), gen_random_uuid())));
  perform pg_temp.rec('cases', 'pair/fichaOnNonDealer', pg_temp.run('authenticated', v_adv, format(
    'insert into public.quotes (created_by, import_source, dealer_vehicle_id) values (%L, ''usa'', %L)', v_adv, v_f1)));
  perform pg_temp.rec('cases', 'pair/looseDealerWithFicha', pg_temp.run('authenticated', v_adv, format(
    'insert into public.quotes (created_by, import_source, kind, dealer_container, title, dealer_vehicle_id) values (%L, ''dealer'', ''preliminary'', 20, ''suelta'', %L)', v_adv, v_f1)));

  -- Una pareja SIN ficha, a la que el asesor autor le vincula una.
  perform pg_temp.must('authenticated', v_adv, pg_temp.ins_pair(v_p2, v_adv, null, null));
  select max(updated_at)::text into v_token from public.quotes where dealer_pair_id = v_p2;

  perform pg_temp.rec('cases', 'rpc/advisorLinks', pg_temp.run('authenticated', v_adv, pg_temp.rpc_sql(v_p2, v_token,
    pg_temp.shared_payload(pg_temp.pid(v_p2, 20), jsonb_build_object('dealer_vehicle_id', v_f1))), true));
  perform pg_temp.rec('facts', 'rpc/advisorLinkedBoth', to_jsonb((
    select count(*) = 2 from public.quotes where dealer_pair_id = v_p2 and dealer_vehicle_id = v_f1)));
  select max(updated_at)::text into v_token from public.quotes where dealer_pair_id = v_p2;
  perform pg_temp.rec('cases', 'rpc/otherAdvisor', pg_temp.run('authenticated', v_adv2, pg_temp.rpc_sql(v_p2, v_token,
    pg_temp.shared_payload(pg_temp.pid(v_p2, 20), jsonb_build_object('dealer_vehicle_id', v_f2)))));
  perform pg_temp.rec('cases', 'rpc/withoutTheColumn', pg_temp.run('authenticated', v_adv, pg_temp.rpc_sql(v_p2, v_token,
    pg_temp.shared_payload(pg_temp.pid(v_p2, 20), '{}'::jsonb) - 'dealer_vehicle_id')));
  perform pg_temp.rec('cases', 'rpc/missingFicha', pg_temp.run('authenticated', v_adv, pg_temp.rpc_sql(v_p2, v_token,
    pg_temp.shared_payload(pg_temp.pid(v_p2, 20), jsonb_build_object('dealer_vehicle_id', gen_random_uuid())))));
  perform pg_temp.rec('cases', 'rpc/adminLinksAnotherAuthors', pg_temp.run('authenticated', v_admin, pg_temp.rpc_sql(v_p2, v_token,
    pg_temp.shared_payload(pg_temp.pid(v_p2, 20), jsonb_build_object('dealer_vehicle_id', v_f2)))));
  perform pg_temp.rec('cases', 'rpc/advisorUnlinks', pg_temp.run('authenticated', v_adv, pg_temp.rpc_sql(v_p2, v_token,
    pg_temp.shared_payload(pg_temp.pid(v_p2, 20), jsonb_build_object('dealer_vehicle_id', null))), true));
  perform pg_temp.rec('facts', 'rpc/advisorUnlinkedBoth', to_jsonb((
    select count(*) = 2 from public.quotes where dealer_pair_id = v_p2 and dealer_vehicle_id is null)));

  -- ── Borrar una ficha ────────────────────────────────────────────────────────
  perform pg_temp.must('authenticated', v_adv, pg_temp.ins_pair(v_p3, v_adv, v_f3, v_f3));
  perform pg_temp.rec('cases', 'delete/withQuotes', pg_temp.run('authenticated', v_owner,
    format('delete from public.dealer_vehicles where id = %L', v_f3)));
  perform pg_temp.rec('cases', 'delete/withoutQuotes', pg_temp.run('authenticated', v_owner,
    format('delete from public.dealer_vehicles where id = %L', v_f4), true));
  perform pg_temp.rec('facts', 'delete/imagesFellWithIt', to_jsonb((
    select count(*) = 0 from public.dealer_vehicle_images where dealer_vehicle_id = v_f4)));
  perform pg_temp.rec('cases', 'delete/asAdvisor', pg_temp.run('authenticated', v_adv,
    format('delete from public.dealer_vehicles where id = %L', v_f1)));
  -- Una cotización que se borra (la pareja entera) deja a la ficha libre.
  perform pg_temp.rec('cases', 'delete/quoteDeletedByItsAuthor', pg_temp.run('authenticated', v_adv,
    format('select public.delete_quote(%L)', pg_temp.pid(v_p3, 20)), true));
  perform pg_temp.rec('cases', 'delete/thenTheFichaDeletes', pg_temp.run('authenticated', v_owner,
    format('delete from public.dealer_vehicles where id = %L', v_f3)));

  -- ── storage_object_refcount cuenta el bucket dealer ─────────────────────────
  perform pg_temp.rec('facts', 'refcount/oneImage', to_jsonb(public.storage_object_refcount('dealer', 'sonda/uno.webp')));
  insert into public.dealer_vehicle_images (dealer_vehicle_id, url, sort_order)
    values (v_f2, 'http://127.0.0.1/storage/v1/object/public/dealer/sonda/uno.webp', 0);
  perform pg_temp.rec('facts', 'refcount/sharedByTwo', to_jsonb(public.storage_object_refcount('dealer', 'sonda/uno.webp')));
  perform pg_temp.rec('facts', 'refcount/unknownPath', to_jsonb(public.storage_object_refcount('dealer', 'sonda/no-existe.webp')));
  perform pg_temp.rec('facts', 'refcount/otherBucketUrl', to_jsonb(public.storage_object_refcount('catalog', 'sonda/uno.webp')));
  perform pg_temp.rec('cases', 'refcount/unknownBucket', pg_temp.run('authenticated', v_owner,
    'select public.storage_object_refcount(''no-existe'', ''x'')'));
  perform pg_temp.rec('cases', 'refcount/emptyPath', pg_temp.run('authenticated', v_owner,
    'select public.storage_object_refcount(''dealer'', '''')'));
  perform pg_temp.rec('cases', 'refcount/asAdvisor', pg_temp.run('authenticated', v_adv,
    'select public.storage_object_refcount(''dealer'', ''sonda/uno.webp'')', false, true));
  perform pg_temp.rec('cases', 'refcount/asAnon', pg_temp.run('anon', null,
    'select public.storage_object_refcount(''dealer'', ''sonda/uno.webp'')', false, true));

  -- ── La RPC de la lista y la búsqueda ────────────────────────────────────────
  -- 1005 fichas con empates de created_at (de a tres) para ejercitar el desempate por id; 5 archivadas (i múltiplo de 200).
  -- vehicle_type: 'moto' cada 50 (20 fichas: 15 activas y 5 archivadas), 'hybrid' en i % 100 = 7 (10, todas activas), 'usa_chile' cada
  -- 331 (3) y el resto 'auto' (el DEFAULT). Los cuatro tipos con conteos conocidos y distintos; ninguno coincide con las archivadas de más.
  insert into public.dealer_vehicles (id, title, brand, model, vin, dealer_name, vehicle_type, is_active, created_by, created_at)
  select case when i = 1 then v_oldest else gen_random_uuid() end,
         'Sonda ' || (array['Toyota', 'Honda', 'Mazda', 'Ford'])[1 + i % 4] || ' ' || i,
         (array['Toyota', 'Honda', 'Mazda', 'Ford'])[1 + i % 4], 'Modelo ' || i % 17,
         'SONDAVIN' || lpad(i::text, 9, '0'), 'Dealer ' || i % 9,
         case when i % 50 = 0 then 'moto' when i % 100 = 7 then 'hybrid' when i % 331 = 0 then 'usa_chile' else 'auto' end,
         i % 200 <> 0, v_owner,
         timestamptz '2020-01-01 00:00:00+00' + ((i / 3) || ' seconds')::interval + ((i / 3) || ' microseconds')::interval
    from generate_series(1, 1005) i;
  insert into public.dealer_vehicles (title, brand, model, dealer_name, created_by, created_at)
  values ('Mazda Tributé', 'Mazda', 'Tributé', 'Dealer Ñandú', v_owner, timestamptz '2020-06-01 00:00:00+00');
  insert into public.dealer_vehicle_images (dealer_vehicle_id, url, sort_order)
  select id, 'http://127.0.0.1/storage/v1/object/public/dealer/sonda/segunda.webp', 5 from public.dealer_vehicles where id = v_f1;

  perform pg_temp.rec('facts', 'cursor/all50', pg_temp.paginate(v_adv, null, 'active', 50, v_oldest)
    || jsonb_build_object('equalsRowCount', (select count(*) from public.dealer_vehicles where is_active)));
  perform pg_temp.rec('facts', 'cursor/all12', pg_temp.paginate(v_adv, null, 'active', 12, v_oldest));
  perform pg_temp.rec('facts', 'cursor/archived', pg_temp.paginate(v_adv, null, 'archived', 50,
    (select id from public.dealer_vehicles where vin = 'SONDAVIN000000200')));
  perform pg_temp.rec('facts', 'cursor/everything', pg_temp.paginate(v_adv, null, 'all', 50, v_oldest)
    || jsonb_build_object('equalsRowCount', (select count(*) from public.dealer_vehicles)));
  perform pg_temp.rec('facts', 'cursor/searchSondavin', pg_temp.paginate(v_adv, 'sondavin', 'active', 50, v_oldest)
    || jsonb_build_object('equalsActiveSondaRows', (select count(*) from public.dealer_vehicles where is_active and vin like 'SONDAVIN%')));
  perform pg_temp.rec('facts', 'cursor/asAdminBlockedReadsToo', pg_temp.paginate(v_admin2, null, 'active', 50, v_oldest) -> 'rows');

  perform pg_temp.rec('cases', 'search/twoLetters', pg_temp.run('authenticated', v_adv,
    'select count(*) from public.search_dealer_vehicles(''to'')', false, true));
  perform pg_temp.rec('cases', 'search/blankIsTheList', pg_temp.run('authenticated', v_adv,
    'select count(*) from public.search_dealer_vehicles(''   '', ''active'', null, null, 12)', false, true));
  perform pg_temp.rec('cases', 'search/vinExact', pg_temp.run('authenticated', v_adv,
    'select count(*) from public.search_dealer_vehicles(''SONDAVIN000000777'')', false, true));
  perform pg_temp.rec('cases', 'search/vinPartial', pg_temp.run('authenticated', v_adv,
    'select count(*) from public.search_dealer_vehicles(''000000777'')', false, true));
  perform pg_temp.rec('cases', 'search/accentFolds', pg_temp.run('authenticated', v_adv,
    'select count(*) from public.search_dealer_vehicles(''TRIBUTE'')', false, true));
  perform pg_temp.rec('cases', 'search/accentedTermFolds', pg_temp.run('authenticated', v_adv,
    'select count(*) from public.search_dealer_vehicles(''tributé'')', false, true));
  perform pg_temp.rec('cases', 'search/dealerNameFolds', pg_temp.run('authenticated', v_adv,
    'select count(*) from public.search_dealer_vehicles(''nandu'')', false, true));
  perform pg_temp.rec('cases', 'search/percentIsLiteral', pg_temp.run('authenticated', v_adv,
    'select count(*) from public.search_dealer_vehicles(''50%'')', false, true));
  perform pg_temp.rec('cases', 'search/underscoreIsLiteral', pg_temp.run('authenticated', v_adv,
    'select count(*) from public.search_dealer_vehicles(''___'')', false, true));
  perform pg_temp.rec('cases', 'search/absentTerm', pg_temp.run('authenticated', v_adv,
    'select count(*) from public.search_dealer_vehicles(''zzzzzz'')', false, true));
  perform pg_temp.rec('cases', 'search/archivedOnly', pg_temp.run('authenticated', v_adv,
    'select count(*) from public.search_dealer_vehicles(null, ''archived'', null, null, 50)', false, true));
  perform pg_temp.rec('cases', 'search/archivedHiddenFromActiveSearch', pg_temp.run('authenticated', v_adv,
    'select count(*) from public.search_dealer_vehicles(''SONDAVIN000000200'', ''active'')', false, true));
  perform pg_temp.rec('cases', 'search/archivedFoundWhenAsked', pg_temp.run('authenticated', v_adv,
    'select count(*) from public.search_dealer_vehicles(''SONDAVIN000000200'', ''archived'')', false, true));
  perform pg_temp.rec('cases', 'search/invalidStatus', pg_temp.run('authenticated', v_adv,
    'select count(*) from public.search_dealer_vehicles(null, ''borradas'')', false, true));
  perform pg_temp.rec('cases', 'search/hugeLimitIsCapped', pg_temp.run('authenticated', v_adv,
    'select count(*) from public.search_dealer_vehicles(null, ''active'', null, null, 100000)', false, true));
  perform pg_temp.rec('cases', 'search/zeroLimitIsOne', pg_temp.run('authenticated', v_adv,
    'select count(*) from public.search_dealer_vehicles(null, ''active'', null, null, 0)', false, true));
  perform pg_temp.rec('cases', 'search/nullLimitIsTwelve', pg_temp.run('authenticated', v_adv,
    'select count(*) from public.search_dealer_vehicles(null, ''active'', null, null, null)', false, true));
  perform pg_temp.rec('cases', 'search/asAnon', pg_temp.run('anon', null,
    'select count(*) from public.search_dealer_vehicles()', false, true));
  perform pg_temp.rec('facts', 'search/coverIsTheLowestSortOrder', to_jsonb((
    select cover_url like '%/uno.webp' from public.search_dealer_vehicles('Sonda Toyota RAV4', 'active', null, null, 12) where id = v_dv)));
  perform pg_temp.rec('facts', 'search/coverIsNullWithoutPhotos', to_jsonb((
    select cover_url is null from public.search_dealer_vehicles('Sonda precio', 'active', null, null, 12) where id = v_fp)));
  perform pg_temp.rec('facts', 'search/returnsBothPrices', to_jsonb((
    select dealer_price_new_usd is null and dealer_price_used_usd = 900 and dealer_price_at = current_date
      from public.search_dealer_vehicles('Sonda precio usado', 'active', null, null, 12) where id = v_fpu)));

  -- ── El filtro por tipo (p_type, el sexto argumento) ──────────────────────────
  -- Cada tipo se pagina ENTERO (de a 4: varias páginas) y se compara con el conteo de la tabla; un tipo trae sólo su tipo.
  perform pg_temp.rec('facts', 'type/moto', pg_temp.paginate_type(v_adv, null, 'active', 4,
      (select id from public.dealer_vehicles where vin = 'SONDAVIN000000050'), 'moto')
    || jsonb_build_object('equalsRowCount', (select count(*) from public.dealer_vehicles where is_active and vehicle_type = 'moto')));
  perform pg_temp.rec('facts', 'type/hybrid', pg_temp.paginate_type(v_adv, null, 'active', 4,
      (select id from public.dealer_vehicles where vin = 'SONDAVIN000000007'), 'hybrid')
    || jsonb_build_object('equalsRowCount', (select count(*) from public.dealer_vehicles where is_active and vehicle_type = 'hybrid')));
  perform pg_temp.rec('facts', 'type/usaChile', pg_temp.paginate_type(v_adv, null, 'active', 50,
      (select id from public.dealer_vehicles where vin = 'SONDAVIN000000331'), 'usa_chile')
    || jsonb_build_object('equalsRowCount', (select count(*) from public.dealer_vehicles where is_active and vehicle_type = 'usa_chile')));
  perform pg_temp.rec('facts', 'type/auto', pg_temp.paginate_type(v_adv, null, 'active', 50, v_oldest, 'auto')
    || jsonb_build_object('equalsRowCount', (select count(*) from public.dealer_vehicles where is_active and vehicle_type = 'auto')));
  perform pg_temp.rec('facts', 'type/motoArchived', pg_temp.paginate_type(v_adv, null, 'archived', 2,
      (select id from public.dealer_vehicles where vin = 'SONDAVIN000000200'), 'moto')
    || jsonb_build_object('equalsRowCount', (select count(*) from public.dealer_vehicles where not is_active and vehicle_type = 'moto')));
  perform pg_temp.rec('facts', 'type/motoAll', pg_temp.paginate_type(v_adv, null, 'all', 7,
      (select id from public.dealer_vehicles where vin = 'SONDAVIN000000050'), 'moto')
    || jsonb_build_object('equalsRowCount', (select count(*) from public.dealer_vehicles where vehicle_type = 'moto')));
  -- Con búsqueda: el término y el tipo se suman (los dos filtran), y el cursor sigue sin repetir ni saltar.
  perform pg_temp.rec('facts', 'type/motoWithSearch', pg_temp.paginate_type(v_adv, 'sonda toyota', 'active', 3,
      (select id from public.dealer_vehicles where vin = 'SONDAVIN000000100'), 'moto')
    || jsonb_build_object('equalsRowCount', (select count(*) from public.dealer_vehicles
         where is_active and vehicle_type = 'moto' and search_text like '%sonda toyota%')));
  -- NULL no cambia nada: la misma lista entera que cursor/all50 (y «   » se toma por NULL, como el término en blanco).
  perform pg_temp.rec('facts', 'type/nullSameAsAll', pg_temp.paginate_type(v_adv, null, 'active', 50, v_oldest, null)
    || jsonb_build_object('equalsRowCount', (select count(*) from public.dealer_vehicles where is_active)));
  perform pg_temp.rec('facts', 'type/blankSameAsAll', pg_temp.paginate_type(v_adv, null, 'active', 50, v_oldest, '   ')
    || jsonb_build_object('equalsRowCount', (select count(*) from public.dealer_vehicles where is_active)));
  -- Un bloqueado sigue leyendo el catálogo a propósito (también filtrado por tipo).
  perform pg_temp.rec('facts', 'type/asAdminBlockedReadsToo', pg_temp.paginate_type(v_admin2, null, 'active', 50, v_oldest, 'moto') -> 'rows');
  perform pg_temp.rec('cases', 'search/typeInvalid', pg_temp.run('authenticated', v_adv,
    'select count(*) from public.search_dealer_vehicles(null, ''active'', null, null, 12, ''camion'')', false, true));
  perform pg_temp.rec('cases', 'search/typeUppercaseIsInvalid', pg_temp.run('authenticated', v_adv,
    'select count(*) from public.search_dealer_vehicles(null, ''active'', null, null, 12, ''MOTO'')', false, true));
  perform pg_temp.rec('cases', 'search/typeByName', pg_temp.run('authenticated', v_adv,
    'select count(*) from public.search_dealer_vehicles(p_status => ''all'', p_limit => 50, p_type => ''usa_chile'')', false, true));
  perform pg_temp.rec('cases', 'search/typeAsAnon', pg_temp.run('anon', null,
    'select count(*) from public.search_dealer_vehicles(null, ''active'', null, null, 12, ''moto'')', false, true));
  -- Los llamadores de siempre (cinco argumentos, o sin p_type) siguen andando: el sexto tiene DEFAULT NULL.
  perform pg_temp.rec('cases', 'search/omittedTypeStillWorks', pg_temp.run('authenticated', v_adv,
    'select count(*) from public.search_dealer_vehicles(null, ''active'', null, null, 12)', false, true));

  insert into _sonda_dc (payload) values (jsonb_build_object(
    'rls', (select coalesce(jsonb_object_agg(key, val), '{}'::jsonb) from _dc_r where kind = 'rls'),
    'storage', (select coalesce(jsonb_object_agg(key, val), '{}'::jsonb) from _dc_r where kind = 'storage'),
    'cases', (select coalesce(jsonb_object_agg(key, val), '{}'::jsonb) from _dc_r where kind = 'cases'),
    'facts', (select coalesce(jsonb_object_agg(key, val), '{}'::jsonb) from _dc_r where kind = 'facts'),
    'catalog', jsonb_build_object(
      'indexes', (select coalesce(jsonb_object_agg(n, (select indexdef from pg_indexes where schemaname = 'public' and indexname = n)), '{}'::jsonb)
                    from unnest(array['idx_dealer_vehicles_active_order', 'idx_dealer_vehicles_archived_order',
                                      'idx_dealer_vehicles_search_active', 'idx_dealer_vehicles_search_archived',
                                      'idx_dealer_vehicle_images_vehicle', 'idx_dealer_vehicle_images_path',
                                      'quotes_dealer_vehicle_idx']) n),
      'bucket', (select jsonb_build_object('public', b.public, 'fileSizeLimit', b.file_size_limit,
                                           'allowedMimeTypes', to_jsonb(b.allowed_mime_types))
                   from storage.buckets b where b.id = 'dealer'),
      'storagePolicies', (select coalesce(jsonb_object_agg(policyname, jsonb_build_object(
                            'cmd', cmd, 'roles', to_jsonb(roles::text[]), 'using', qual, 'withCheck', with_check)), '{}'::jsonb)
                            from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'dealer\\_%'),
      -- La firma de seis argumentos (p_type). to_regprocedure da NULL si no existe (en vez de abortar la sonda): has_function_privilege
      -- con un oid NULL devuelve NULL y el test lo ve rojo.
      'searchFnExecute', jsonb_build_object(
        'authenticated', has_function_privilege('authenticated', to_regprocedure('public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text)')::oid, 'execute'),
        'anon', has_function_privilege('anon', to_regprocedure('public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text)')::oid, 'execute')),
      -- Una sola función con ese nombre (dos sobrecargas confunden a PostgREST) y la de cinco argumentos ya no existe.
      'searchFnOverloads', (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'search_dealer_vehicles'),
      'searchFnFiveArgsExists', to_regprocedure('public.search_dealer_vehicles(text, text, timestamptz, uuid, integer)') is not null,
      'searchFnPublicExecute', has_function_privilege('public', to_regprocedure('public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text)')::oid, 'execute'),
      'tableAnonPrivileges', (select jsonb_object_agg(t || '/' || p, has_table_privilege('anon', 'public.' || t, p))
                                from unnest(array['dealer_vehicles', 'dealer_vehicle_images']) t,
                                     unnest(array['select', 'insert', 'update', 'delete']) p),
      'rlsEnabled', (select jsonb_object_agg(relname, relrowsecurity) from pg_class
                      where oid in ('public.dealer_vehicles'::regclass, 'public.dealer_vehicle_images'::regclass)),
      'publicPolicies', (select count(*) from pg_policies where schemaname = 'public'
                          and tablename in ('dealer_vehicles', 'dealer_vehicle_images') and 'public' = any (roles::text[])))));
end
$sonda$;

select payload::text from _sonda_dc;

rollback;
`
}

export function parseDealerCatalogProbe(
  raw: string,
): DealerCatalogProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda del catálogo dealer no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as DealerCatalogProbeSnapshot
}
