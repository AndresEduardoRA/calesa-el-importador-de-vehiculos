/**
 * Un admin o dueño BLOQUEADO no escribe el catálogo China ni el de Oficina por la API (docs/DECISIONES.md, 2026-11-05;
 * migración `20261105130000_catalogo_bloqueo.sql`), medido por COMPORTAMIENTO con cada actor real del seed. Es la hermana de
 * `dealer-catalog-probe.ts`, que mide lo mismo para dealer desde D1.
 *
 * Por qué hace falta: las políticas de escritura de China y Oficina piden `get_my_role() = ANY (admin, owner)` y
 * `get_my_role()` no mira el bloqueo (es `select role from profiles where id = auth.uid()`). La migración les suma
 * `NOT COALESCE((SELECT p.is_blocked …), true)`, como las de dealer.
 *
 * Lo que mide:
 *   - `rls/<actor>/<tabla>/<op>`: actor × tabla × operación en las seis tablas (`catalog_vehicles`, `catalog_vehicle_images`,
 *     `catalog_vehicle_files`, `catalog_categories`, `office_vehicles`, `office_vehicle_images`). Un INSERT denegado es
 *     `42501`; un UPDATE o DELETE denegado no falla, afecta 0 filas; `anon` no tiene ni el GRANT.
 *   - `storage/<actor>/<bucket>/<op>`: lo mismo sobre `storage.objects` de los buckets `catalog`, `catalog-files` y `office`.
 *   - `vitrina/*`: lo que lee `anon` por las vistas de `web` (no pasan por RLS): no cambia.
 *   - `facts`: qué dice `get_my_role()` de cada actor y si está bloqueado. Un admin bloqueado sigue siendo «admin» para
 *     `get_my_role()`; un usuario sin fila en `profiles` es NULL (por eso ya se le negaba antes de la migración).
 *   - `catalog`: el texto de cada política de escritura y de lectura de esas tablas y buckets, y cuántas de escritura no
 *     nombran `is_blocked` (el snapshot sólo guarda políticas de `public`, y de casi ninguna de éstas el texto).
 *
 * Los actores: dueño, admin, asesor, asesor bloqueado (el del seed), admin bloqueado (lo bloquea la sonda), un usuario sin
 * fila en `profiles`, `anon` y, al final, el mismo dueño bloqueado por la sonda (es el único del seed). Todo corre en
 * `BEGIN … ROLLBACK`; el guardián de rbac que impide quedarse sin administradores es diferido al commit, así que bloquear al
 * dueño acá no lo dispara. Sólo SQLSTATE, conteos, booleanos y texto del catálogo: nada de uuids ni fechas, porque
 * `snapshot-freshness.test.ts` regenera todo y compara byte a byte.
 */

export interface CatalogBlockedOutcome {
  sqlstate: string | null
  message: string | null
  /** Filas afectadas (DML) o el valor escalar (conteos); `null` si falló. */
  rows: number | null
}

export interface CatalogBlockedPolicyRow {
  /** `schema.tabla`. */
  table: string
  cmd: string
  permissive: string
  roles: string[]
  using: string | null
  withCheck: string | null
}

export interface CatalogBlockedProbeSnapshot {
  /** `actor/tabla/operación` → resultado. */
  rls: Record<string, CatalogBlockedOutcome>
  /** `actor/bucket/operación` sobre `storage.objects`. */
  storage: Record<string, CatalogBlockedOutcome>
  /** Lo que `anon` lee por las vistas públicas de `web`. */
  vitrina: Record<string, CatalogBlockedOutcome>
  facts: Record<string, unknown>
  catalog: {
    /** Las políticas de escritura (INSERT/UPDATE/DELETE/ALL) de las seis tablas y de los tres buckets, por nombre. */
    writePolicies: Record<string, CatalogBlockedPolicyRow>
    /** Cuántas de ésas no nombran `is_blocked`. */
    writePoliciesWithoutBlock: number
    /** Las de SELECT de las mismas tablas y buckets, por nombre: no se tocan. */
    readPolicies: Record<string, CatalogBlockedPolicyRow>
  }
}

/** Las seis tablas del catálogo China y de Oficina que escriben dueño y admin. */
export const CATALOG_BLOCKED_TABLES = [
  'catalog_vehicles',
  'catalog_vehicle_images',
  'catalog_vehicle_files',
  'catalog_categories',
  'office_vehicles',
  'office_vehicle_images',
] as const

/** Los tres buckets: fotos de China (público), documentos de China (privado) y fotos de Oficina (público). */
export const CATALOG_BLOCKED_BUCKETS = [
  'catalog',
  'catalog-files',
  'office',
] as const

const textArray = (list: readonly string[]): string =>
  `array[${list.map((c) => `'${c}'`).join(', ')}]::text[]`

/**
 * El script entero. Se corre con `psql -v ON_ERROR_STOP=1 -qAt`: la única
 * línea de salida es el JSON. Cualquier error de fixture aborta la sonda.
 */
export function catalogBlockedProbeSql(): string {
  const tables = textArray(CATALOG_BLOCKED_TABLES)
  // Las políticas de storage de estos buckets, por el texto que deparsea Postgres (`bucket_id = 'catalog'::text`).
  const bucketRegex = `'bucket_id = ''(${CATALOG_BLOCKED_BUCKETS.join('|')})''::text'`
  const scope = `((p.schemaname = 'public' and p.tablename = any (${tables}))
          or (p.schemaname = 'storage' and p.tablename = 'objects'
              and (coalesce(p.qual, '') || ' ' || coalesce(p.with_check, '')) ~ ${bucketRegex}))`
  const policyRow = `jsonb_build_object('table', p.schemaname || '.' || p.tablename, 'cmd', p.cmd, 'permissive', p.permissive,
                       'roles', to_jsonb(p.roles::text[]), 'using', p.qual, 'withCheck', p.with_check)`
  return `
begin;

create temp table _sonda_cb (payload jsonb) on commit drop;
create temp table _cb_r (n serial, kind text, key text, val jsonb) on commit drop;

-- Corre p_sql como p_actor (anon, o authenticated con p_uid). p_scalar = true: la sentencia devuelve UN valor (un conteo) y
-- ése es 'rows'; si no, 'rows' son las filas afectadas. Siempre mide y deshace (RB000).
create function pg_temp.run(p_actor text, p_uid uuid, p_sql text, p_scalar boolean default false) returns jsonb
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
    raise exception 'sonda rollback' using errcode = 'RB000';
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

create function pg_temp.rec(p_kind text, p_key text, p_val jsonb) returns void
language sql as $f$
  insert into _cb_r (kind, key, val) values (p_kind, p_key, p_val)
$f$;

do $sonda$
declare
  v_owner  uuid;
  v_admin  uuid;
  v_admin2 uuid;
  v_adv    uuid;
  v_blk    uuid;
  -- Un usuario autenticado sin fila en profiles (el JWT trae un sub que la base no conoce).
  v_nop    constant uuid := '0b10c4ed-0000-4000-8000-00000000c47a';
  v_cat    uuid := gen_random_uuid();   -- la categoría de la ficha China (no se puede borrar: la ficha la nombra)
  v_cat2   uuid := gen_random_uuid();   -- una categoría sin fichas: la que se lee, se edita y se borra
  v_cv     uuid := gen_random_uuid();
  v_ci     uuid := gen_random_uuid();
  v_cf     uuid := gen_random_uuid();
  v_ov     uuid := gen_random_uuid();
  v_oi     uuid := gen_random_uuid();
  v_actor  record;
  v_op     record;
  v_actors jsonb;
  v_role   text;
begin
  select id into v_owner  from public.profiles where role = 'owner'   and is_active and not is_blocked order by id limit 1;
  select id into v_admin  from public.profiles where role = 'admin'   and is_active and not is_blocked order by id limit 1;
  select id into v_admin2 from public.profiles where role = 'admin'   and is_active and not is_blocked and id <> v_admin order by id limit 1;
  select id into v_adv    from public.profiles where role = 'advisor' and is_active and not is_blocked order by id limit 1;
  select id into v_blk    from public.profiles where role = 'advisor' and is_blocked order by id limit 1;
  if v_owner is null or v_admin is null or v_admin2 is null or v_adv is null or v_blk is null then
    raise exception 'La sonda del bloqueo en el catálogo necesita un owner, dos admin, un asesor activo y un asesor bloqueado en el seed';
  end if;
  if exists (select 1 from public.profiles where id = v_nop) then
    raise exception 'La sonda del bloqueo en el catálogo usa % como usuario sin perfil, y ese perfil existe', v_nop;
  end if;

  -- ── Fixtures (como postgres: sin RLS) ───────────────────────────────────────
  -- Hermética: la vitrina muestra China y Oficina aunque la base traiga los interruptores apagados.
  update public.web_settings set show_china = true, show_office = true where id = 1;
  insert into public.catalog_categories (id, name, created_by, is_active)
  values (v_cat, 'Sonda bloqueo', v_owner, true), (v_cat2, 'Sonda bloqueo sin fichas', v_owner, true);
  insert into public.catalog_vehicles (id, category_id, description, brand, model, created_by, is_public, is_active)
  values (v_cv, v_cat, 'Sonda bloqueo China', 'Sonda', 'China', v_owner, true, true);
  insert into public.catalog_vehicle_images (id, catalog_vehicle_id, url)
  values (v_ci, v_cv, 'http://127.0.0.1/storage/v1/object/public/catalog/sonda-cb/uno.webp');
  insert into public.catalog_vehicle_files (id, catalog_vehicle_id, storage_path, filename, mime_type, size_bytes)
  values (v_cf, v_cv, 'sonda-cb/doc.pdf', 'doc.pdf', 'application/pdf', 100);
  insert into public.office_vehicles (id, brand, title, is_public, is_active, status, created_by)
  values (v_ov, 'Sonda', 'Sonda bloqueo Oficina', true, true, 'available', v_owner);
  insert into public.office_vehicle_images (id, office_vehicle_id, url)
  values (v_oi, v_ov, 'http://127.0.0.1/storage/v1/object/public/office/sonda-cb/uno.webp');
  insert into storage.objects (bucket_id, name, owner_id) values
    ('catalog', 'sonda-cb/uno.webp', 'sonda-cb'),
    ('catalog-files', 'sonda-cb/doc.pdf', 'sonda-cb'),
    ('office', 'sonda-cb/uno.webp', 'sonda-cb');

  -- ── La vitrina: lo que lee anon por las vistas de web ───────────────────────
  perform pg_temp.rec('vitrina', 'china', pg_temp.run('anon', null,
    format('select count(*) from web.vehiculos_china where id = %L', v_cv), true));
  perform pg_temp.rec('vitrina', 'chinaPhoto', pg_temp.run('anon', null,
    format('select count(*) from web.vehiculos_china where id = %L and imagen like ''%%/catalog/sonda-cb/uno.webp''', v_cv), true));
  perform pg_temp.rec('vitrina', 'oficina', pg_temp.run('anon', null,
    format('select count(*) from web.vehiculos_oficina where id = %L', v_ov), true));
  perform pg_temp.rec('vitrina', 'oficinaPhoto', pg_temp.run('anon', null,
    format('select count(*) from web.vehiculos_oficina where id = %L and imagen like ''%%/office/sonda-cb/uno.webp''', v_ov), true));
  perform pg_temp.rec('vitrina', 'todas', pg_temp.run('anon', null,
    format('select count(*) from web.vehiculos where id in (%L, %L)', v_cv, v_ov), true));

  -- ownerBlocked va último: bloquea al único dueño del seed, después de haberlo medido activo.
  v_actors := jsonb_build_array(
    jsonb_build_object('name', 'owner',          'role', 'authenticated', 'uid', v_owner,  'block', false),
    jsonb_build_object('name', 'admin',          'role', 'authenticated', 'uid', v_admin,  'block', false),
    jsonb_build_object('name', 'advisor',        'role', 'authenticated', 'uid', v_adv,    'block', false),
    jsonb_build_object('name', 'advisorBlocked', 'role', 'authenticated', 'uid', v_blk,    'block', false),
    jsonb_build_object('name', 'adminBlocked',   'role', 'authenticated', 'uid', v_admin2, 'block', true),
    jsonb_build_object('name', 'noProfile',      'role', 'authenticated', 'uid', v_nop,    'block', false),
    jsonb_build_object('name', 'anon',           'role', 'anon',          'uid', null,     'block', false),
    jsonb_build_object('name', 'ownerBlocked',   'role', 'authenticated', 'uid', v_owner,  'block', true));

  for v_actor in select a->>'name' as name, a->>'role' as role, nullif(a->>'uid', '')::uuid as uid, (a->>'block')::boolean as block
                   from jsonb_array_elements(v_actors) a loop
    if v_actor.block then
      update public.profiles set is_blocked = true where id = v_actor.uid;
    end if;

    -- Qué dice get_my_role() de este actor (SECURITY DEFINER: sólo depende de auth.uid()) y si está bloqueado.
    if v_actor.role = 'authenticated' then
      perform set_config('request.jwt.claims', jsonb_build_object('sub', v_actor.uid, 'role', 'authenticated')::text, true);
      v_role := public.get_my_role()::text;
      perform set_config('request.jwt.claims', '', true);
      perform pg_temp.rec('facts', 'getMyRole/' || v_actor.name, to_jsonb(v_role));
      perform pg_temp.rec('facts', 'isBlocked/' || v_actor.name,
        to_jsonb((select p.is_blocked from public.profiles p where p.id = v_actor.uid)));
    end if;

    -- ── RLS: actor × tabla × operación ────────────────────────────────────────
    for v_op in
      select * from (values
        ('catalog_categories', 'select', format('select count(*) from public.catalog_categories where id = %L', v_cat2), true),
        ('catalog_categories', 'insert', format('insert into public.catalog_categories (name, created_by) values (''Sonda alta'', %L)', v_owner), false),
        ('catalog_categories', 'update', format('update public.catalog_categories set sort_order = 9 where id = %L', v_cat2), false),
        ('catalog_categories', 'delete', format('delete from public.catalog_categories where id = %L', v_cat2), false),
        ('catalog_vehicles', 'select', format('select count(*) from public.catalog_vehicles where id = %L', v_cv), true),
        ('catalog_vehicles', 'insert', format('insert into public.catalog_vehicles (category_id, description, created_by) values (%L, ''Sonda alta'', %L)', v_cat, v_owner), false),
        ('catalog_vehicles', 'update', format('update public.catalog_vehicles set description = ''Sonda editada'' where id = %L', v_cv), false),
        ('catalog_vehicles', 'delete', format('delete from public.catalog_vehicles where id = %L', v_cv), false),
        ('catalog_vehicle_images', 'select', format('select count(*) from public.catalog_vehicle_images where id = %L', v_ci), true),
        ('catalog_vehicle_images', 'insert', format('insert into public.catalog_vehicle_images (catalog_vehicle_id, url) values (%L, ''http://127.0.0.1/storage/v1/object/public/catalog/sonda-cb/dos.webp'')', v_cv), false),
        ('catalog_vehicle_images', 'update', format('update public.catalog_vehicle_images set sort_order = 9 where id = %L', v_ci), false),
        ('catalog_vehicle_images', 'delete', format('delete from public.catalog_vehicle_images where id = %L', v_ci), false),
        ('catalog_vehicle_files', 'select', format('select count(*) from public.catalog_vehicle_files where id = %L', v_cf), true),
        ('catalog_vehicle_files', 'insert', format('insert into public.catalog_vehicle_files (catalog_vehicle_id, storage_path, filename, mime_type, size_bytes) values (%L, ''sonda-cb/otro.pdf'', ''otro.pdf'', ''application/pdf'', 100)', v_cv), false),
        ('catalog_vehicle_files', 'update', format('update public.catalog_vehicle_files set filename = ''renombrado.pdf'' where id = %L', v_cf), false),
        ('catalog_vehicle_files', 'delete', format('delete from public.catalog_vehicle_files where id = %L', v_cf), false),
        ('office_vehicles', 'select', format('select count(*) from public.office_vehicles where id = %L', v_ov), true),
        ('office_vehicles', 'insert', 'insert into public.office_vehicles (brand, title) values (''Sonda'', ''Sonda alta'')', false),
        ('office_vehicles', 'update', format('update public.office_vehicles set title = ''Sonda editada'' where id = %L', v_ov), false),
        ('office_vehicles', 'delete', format('delete from public.office_vehicles where id = %L', v_ov), false),
        ('office_vehicle_images', 'select', format('select count(*) from public.office_vehicle_images where id = %L', v_oi), true),
        ('office_vehicle_images', 'insert', format('insert into public.office_vehicle_images (office_vehicle_id, url) values (%L, ''http://127.0.0.1/storage/v1/object/public/office/sonda-cb/dos.webp'')', v_ov), false),
        ('office_vehicle_images', 'update', format('update public.office_vehicle_images set sort_order = 9 where id = %L', v_oi), false),
        ('office_vehicle_images', 'delete', format('delete from public.office_vehicle_images where id = %L', v_oi), false)
      ) t(tbl, op, sql, scalar)
    loop
      perform pg_temp.rec('rls', v_actor.name || '/' || v_op.tbl || '/' || v_op.op,
        pg_temp.run(v_actor.role, v_actor.uid, v_op.sql, v_op.scalar));
    end loop;

    -- ── storage.objects: leer, subir, modificar y borrar, en cada bucket ──────
    for v_op in
      select b.bucket, b.obj, o.op, o.scalar,
             case o.op
               when 'select' then format('select count(*) from storage.objects where bucket_id = %L and name = %L', b.bucket, b.obj)
               when 'insert' then format('insert into storage.objects (bucket_id, name, owner_id) values (%L, %L, ''sonda-cb'')', b.bucket, 'sonda-cb/nuevo-' || v_actor.name)
               when 'update' then format('update storage.objects set metadata = metadata where bucket_id = %L and name = %L', b.bucket, b.obj)
               when 'delete' then format('delete from storage.objects where bucket_id = %L and name = %L', b.bucket, b.obj)
             end as sql
        from (values ('catalog', 'sonda-cb/uno.webp'), ('catalog-files', 'sonda-cb/doc.pdf'), ('office', 'sonda-cb/uno.webp')) b(bucket, obj)
       cross join (values ('select', true), ('insert', false), ('update', false), ('delete', false)) o(op, scalar)
    loop
      perform pg_temp.rec('storage', v_actor.name || '/' || v_op.bucket || '/' || v_op.op,
        pg_temp.run(v_actor.role, v_actor.uid, v_op.sql, v_op.scalar));
    end loop;
  end loop;

  insert into _sonda_cb (payload) values (jsonb_build_object(
    'rls', (select coalesce(jsonb_object_agg(key, val), '{}'::jsonb) from _cb_r where kind = 'rls'),
    'storage', (select coalesce(jsonb_object_agg(key, val), '{}'::jsonb) from _cb_r where kind = 'storage'),
    'vitrina', (select coalesce(jsonb_object_agg(key, val), '{}'::jsonb) from _cb_r where kind = 'vitrina'),
    'facts', (select coalesce(jsonb_object_agg(key, val), '{}'::jsonb) from _cb_r where kind = 'facts'),
    'catalog', jsonb_build_object(
      'writePolicies', (select coalesce(jsonb_object_agg(p.policyname, ${policyRow}), '{}'::jsonb)
                          from pg_policies p where p.cmd <> 'SELECT' and ${scope}),
      'writePoliciesWithoutBlock', (select count(*) from pg_policies p
                                     where p.cmd <> 'SELECT' and ${scope}
                                       and (coalesce(p.qual, '') || ' ' || coalesce(p.with_check, '')) not like '%is_blocked%'),
      'readPolicies', (select coalesce(jsonb_object_agg(p.policyname, ${policyRow}), '{}'::jsonb)
                         from pg_policies p where p.cmd = 'SELECT' and ${scope}))));
end
$sonda$;

select payload::text from _sonda_cb;

rollback;
`
}

export function parseCatalogBlockedProbe(
  raw: string,
): CatalogBlockedProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda del bloqueo en el catálogo no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as CatalogBlockedProbeSnapshot
}
