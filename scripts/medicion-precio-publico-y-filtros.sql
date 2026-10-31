-- =============================================================================
-- MEDICIÓN: dos lecturas de `vehicles` que truncaban en silencio
-- (docs/DECISIONES.md, 2026-10-30 «repreciar todo y las opciones del filtro»);
-- regla de método en .claude/rules/escala.md.
--
-- QUÉ ES
--   Siembra :filas vehículos (50.000 por defecto; 5 % en la papelera; 70 % con
--   buy_now_price, 5 % con override; fuel_type/drivetrain/title_code con valores
--   comunes y otros RAROS que sólo tienen las filas más viejas), hace ANALYZE y
--   mide, como el dueño (RLS puesta):
--     1. las opciones del panel de filtros: plan, bytes que viajan y cuántos de los
--        valores distintos reales encuentra (antes: las 1000 filas más recientes;
--        después: vehicle_filter_facets(), valores distintos por índice);
--     2. el «recalcular todo» del precio público de USA: cuántos vehículos
--        reprecia (antes: la lectura sin tope que PostgREST corta en 1000; después:
--        páginas por id + apply_vehicle_public_prices por lote), su plan, el tiempo
--        y cuántas filas de audit_logs escribe. Va al final: sus UPDATE dejan
--        versiones viejas en los índices que ensuciarían la medición anterior.
--   Todo dentro de BEGIN … ROLLBACK: no deja nada (sí avanzan las secuencias).
--   Elige sola la variante según existan las funciones nuevas.
--
-- CÓMO CORRERLO (solo la base LOCAL)
--   docker exec -i supabase_db_ip psql -U postgres -d postgres -X \
--     -v ON_ERROR_STOP=1 < scripts/medicion-precio-publico-y-filtros.sql
--   Otro volumen: -v filas=100000. No correr con un e2e andando; después, la base
--   queda con secuencias avanzadas (rbac-smoke y snapshot-freshness se miden
--   sobre `supabase db reset` limpio).
--
-- CÓMO SE LEE
--   Esperado DESPUÉS: repreciadas = vivas; la página por id sale de
--   «Index Scan using idx_vehicles_live_id» sin «Rows Removed by Filter»; las
--   facetas encuentran todos los valores distintos con una decena de buffers por
--   columna. Esperado ANTES: 1000 repreciadas de N vivas; las facetas pierden los
--   valores raros (sólo están en filas viejas) y viajan ~60 KB para dar 20 valores.
-- =============================================================================

\set ON_ERROR_STOP on
\if :{?filas}
\else
  \set filas 50000
\endif

select exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'apply_vehicle_public_prices') as tiene_lote,
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'vehicle_filter_facets') as tiene_facetas
\gset

\echo
\echo === :filas vehículos sembrados · apply_vehicle_public_prices: :tiene_lote · vehicle_filter_facets: :tiene_facetas ===

begin;

-- ── 1. Siembra ──────────────────────────────────────────────────────────────
-- Con los triggers de usuario apagados sólo para sembrar (como postgres): sin eso
-- la siembra escribiría 50.000 filas de audit_logs y ensuciaría la cuenta de
-- abajo. Se vuelven a prender antes de medir.
\echo
\echo --- 1. siembra
select id as owner_id from public.profiles where role = 'owner' order by created_at limit 1 \gset
insert into public.trash_batches (kind, created_by, purge_after)
values ('single', :'owner_id', now() + interval '30 days') returning id as batch_id \gset

alter table public.vehicles disable trigger user;
\timing on
insert into public.vehicles (lot, name, created_by, platform, buy_now_price, public_price_usd,
                             fuel_type, drivetrain, title_code, created_at,
                             deleted_at, deleted_by, trash_batch_id)
select
  case when s.i % 2 = 1 then (70000000 + s.i)::text else (45100000 + s.i * 3)::text end,
  'ZZ ESCALA ' || s.i,
  :'owner_id',
  case when s.i % 2 = 1 then 'copart'::public.auction_platform else 'iaai'::public.auction_platform end,
  case when s.i % 10 < 7 then 2000 + (s.i * 37) % 40000 end,
  case when s.i % 20 = 7 then 15000 + s.i % 5000 end,
  case when s.i % 31 = 0 then null
       when s.i <= 300 then (array['Hidrógeno', 'Propano'])[1 + s.i % 2]
       else (array['Gasolina', 'Diésel', 'Híbrido', 'Eléctrico', 'Flex', 'GNV'])[1 + s.i % 6] end,
  case when s.i % 29 = 0 then null
       when s.i <= 300 then 'AWD'
       else (array['Delantera', 'Trasera', '4x4'])[1 + s.i % 3] end,
  case when s.i % 37 = 0 then null
       when s.i <= 300 then (array['JK', 'FD', 'WD'])[1 + s.i % 3]
       else (array['CT', 'SV', 'SC', 'RB', 'PR', 'CL', 'NR', 'MV', 'BS'])[1 + s.i % 9] end,
  now() - make_interval(secs => :filas - s.i),
  case when s.i % 20 = 0 then now() end,
  case when s.i % 20 = 0 then :'owner_id'::uuid end,
  case when s.i % 20 = 0 then :'batch_id'::uuid end
from generate_series(1, :filas) s(i);
\timing off
alter table public.vehicles enable trigger user;

analyze public.vehicles;

select count(*) as vehiculos,
       count(*) filter (where deleted_at is null) as vivos,
       count(*) filter (where deleted_at is not null) as en_papelera,
       count(distinct fuel_type) filter (where deleted_at is null) as fuel_distintos,
       count(distinct drivetrain) filter (where deleted_at is null) as drivetrain_distintos,
       count(distinct title_code) filter (where deleted_at is null) as title_distintos,
       pg_size_pretty(pg_total_relation_size('public.vehicles')) as tamano_con_indices
  from public.vehicles where name like 'ZZ ESCALA %';

select count(*) as vivos from public.vehicles where deleted_at is null \gset
select count(*) as audit_antes from public.audit_logs \gset

-- El emulador del «recalcular todo» NUEVO, tal como lo hace la action: páginas de
-- p_page por id (> último id, ORDER BY id), el motor calcula (acá, un rango de
-- juguete) y cada página va entera a apply_vehicle_public_prices. Creado como
-- postgres, corre como quien lo llama (INVOKER).
create function pg_temp.repreciar_por_lotes(p_page int) returns jsonb
language plpgsql as $f$
declare
  v_last  uuid := '00000000-0000-0000-0000-000000000000';
  v_ids   uuid[];
  v_rows  jsonb;
  v_bytes bigint;
  v_total int := 0;
  v_read  int := 0;
  v_pages int := 0;
  v_sent  bigint := 0;
  v_recv  bigint := 0;
  v_t0    timestamptz := clock_timestamp();
begin
  loop
    select array_agg(p.id order by p.id),
           jsonb_agg(jsonb_build_object(
             'id', p.id,
             'from', case when p.buy_now_price is not null then round(p.buy_now_price * 1.3, 2) end,
             'to',   case when p.buy_now_price is not null then round(p.buy_now_price * 1.4, 2) end,
             'version_id', null, 'blue', 10.5, 'official', 7) order by p.id),
           coalesce(sum(octet_length(to_jsonb(p)::text)), 0)
      into v_ids, v_rows, v_bytes
      from (select id, buy_now_price, public_price_usd
              from public.vehicles
             where deleted_at is null and id > v_last
             order by id limit p_page) p;
    exit when v_ids is null;
    v_pages := v_pages + 1;
    v_read  := v_read + cardinality(v_ids);
    v_recv  := v_recv + v_bytes;
    v_sent  := v_sent + octet_length(v_rows::text);
    v_last  := v_ids[cardinality(v_ids)];
    v_total := v_total + public.apply_vehicle_public_prices('usa', v_rows);
  end loop;
  return jsonb_build_object('paginas', v_pages, 'leidas', v_read, 'repreciadas', v_total,
                            'bytes_leidos', v_recv, 'bytes_enviados', v_sent,
                            'ms', round(extract(epoch from clock_timestamp() - v_t0) * 1000));
end
$f$;

-- El emulador del «recalcular todo» VIEJO: una lectura sin tope (PostgREST la
-- corta en max_rows = 1000) y un UPDATE por fila.
create function pg_temp.repreciar_viejo(p_max_rows int) returns jsonb
language plpgsql as $f$
declare
  r      record;
  v_n    int := 0;
  v_recv bigint := 0;
  v_t0   timestamptz := clock_timestamp();
begin
  for r in select id, buy_now_price, public_price_usd
             from public.vehicles where deleted_at is null limit p_max_rows
  loop
    v_recv := v_recv + octet_length(to_jsonb(r)::text);
    update public.vehicles
       set public_price_from_usd = case when r.buy_now_price is not null then round(r.buy_now_price * 1.3, 2) end,
           public_price_to_usd   = case when r.buy_now_price is not null then round(r.buy_now_price * 1.4, 2) end,
           public_price_version_id = null,
           public_price_blue     = case when r.buy_now_price is not null then 10.5 end,
           public_price_official = case when r.buy_now_price is not null then 7 end,
           public_price_at       = case when r.buy_now_price is not null then now() end
     where id = r.id;
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('sentencias', v_n, 'repreciadas', v_n, 'bytes_leidos', v_recv,
                            'ms', round(extract(epoch from clock_timestamp() - v_t0) * 1000));
end
$f$;

-- Las consultas se miden como el dueño (RLS aplicada), no como postgres.
set local role authenticated;
select set_config(
  'request.jwt.claims',
  jsonb_build_object('sub', :'owner_id', 'role', 'authenticated')::text,
  true);
set local statement_timeout = 0;

-- ── 2. Las opciones del panel de filtros ────────────────────────────────────
-- Se mide ANTES de cualquier UPDATE masivo de esta misma transacción: las versiones
-- viejas de cada fila actualizada quedan en los índices hasta el VACUUM, y un Index
-- Only Scan las visita una por una (Heap Fetches) para descubrir que no son visibles.
-- Medido al revés daba 6.330 buffers por columna; en este orden, una decena.
\echo
\echo --- 2a. ANTES: las 1000 filas más recientes (el código pedía 2000; max_rows las corta en 1000)
explain (analyze, buffers, summary on)
select fuel_type, drivetrain, title_code
  from public.vehicles where deleted_at is null
 order by created_at desc limit 1000;

\echo
\echo --- 2b. ANTES: bytes que viajan y cuántos valores distintos encuentra, contra los reales
with ventana as materialized (
  select fuel_type, drivetrain, title_code
    from public.vehicles where deleted_at is null
   order by created_at desc limit 1000
), reales as (
  select count(distinct fuel_type) f, count(distinct drivetrain) d, count(distinct title_code) t
    from public.vehicles where deleted_at is null
)
select (select sum(octet_length(to_jsonb(v)::text)) from ventana v) as bytes,
       (select count(distinct fuel_type) from ventana) || ' de ' || r.f as fuel_encontrados,
       (select count(distinct drivetrain) from ventana) || ' de ' || r.d as drivetrain_encontrados,
       (select count(distinct title_code) from ventana) || ' de ' || r.t as title_encontrados
  from reales r;

\if :tiene_facetas
\echo
\echo --- 2c. DESPUÉS: vehicle_filter_facets() — plan de la función entera
explain (analyze, buffers, summary on)
select * from public.vehicle_filter_facets();

\echo
\echo --- 2d. DESPUÉS: el recorrido de una columna, como lo hace la función (saltos por el índice)
explain (analyze, buffers, summary on)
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
select array_agg(v order by v) from f where v is not null;

\echo
\echo --- 2e. DESPUÉS: bytes que viajan y cuántos valores distintos encuentra, contra los reales
with reales as (
  select count(distinct fuel_type) f, count(distinct drivetrain) d, count(distinct title_code) t
    from public.vehicles where deleted_at is null
)
select octet_length(to_jsonb(x)::text) as bytes,
       cardinality(x.fuel_types) || ' de ' || r.f as fuel_encontrados,
       cardinality(x.drivetrains) || ' de ' || r.d as drivetrain_encontrados,
       cardinality(x.title_codes) || ' de ' || r.t as title_encontrados
  from public.vehicle_filter_facets() x, reales r;
\endif

-- ── 3. Recalcular todo el precio público de USA ─────────────────────────────
\echo
\echo --- 3a. ANTES: la lectura sin tope, tal como PostgREST la corta (max_rows = 1000)
explain (analyze, buffers, summary on)
select id, buy_now_price, public_price_usd
  from public.vehicles where deleted_at is null limit 1000;

\if :tiene_lote
\echo
\echo --- 3b. DESPUÉS: una página por id, como la manda la action (ORDER BY id LIMIT 1000, id > cursor)
select id as cursor_medio from public.vehicles where deleted_at is null
 order by id offset (:vivos / 2) limit 1 \gset
explain (analyze, buffers, summary on)
select id, buy_now_price, public_price_usd
  from public.vehicles
 where deleted_at is null and id > :'cursor_medio'
 order by id limit 1000;

\echo
\echo --- 3c. DESPUÉS: el conteo exacto que acompaña a la primera página (Prefer: count=exact)
explain (analyze, buffers, summary on)
select count(*) from public.vehicles where deleted_at is null;

\endif

\echo
\echo --- 3d. ANTES: cuántos vehículos reprecia (de :vivos vivos) y cuánto tarda, con un UPDATE por fila
select pg_temp.repreciar_viejo(1000) as antes;

\if :tiene_lote
\echo
\echo --- 3e. DESPUÉS: cuántos vehículos reprecia (debe ser :vivos), páginas, bytes y tiempo
select pg_temp.repreciar_por_lotes(1000) as despues;
\endif

reset role;
select count(*) - :audit_antes as filas_de_audit_logs_escritas_por_los_recalculos from public.audit_logs;

rollback;
\echo
\echo === listo: ROLLBACK, la base queda como estaba ===
