-- =============================================================================
-- MEDICIÓN: buscar un vehículo USA ya guardado por el enlace de su listado, con
-- volumen. docs/DECISIONES.md, 2026-10-30 («clave de origen»); regla de método en
-- .claude/rules/escala.md.
--
-- QUÉ ES
--   Siembra :filas vehículos (50.000 por defecto, mitad Copart y mitad IAAI, con
--   las formas de URL que la gente pega: http, sin www, query, slug, ~US, barra
--   final, mayúsculas), hace ANALYZE y mide el lookup. Todo dentro de BEGIN …
--   ROLLBACK: no deja nada en la base (sí avanzan las secuencias).
--
-- QUÉ MIDE (dos variantes; la elige solo, según exista vehicles.source_key)
--   - SIN la columna: la búsqueda vieja, tal como PostgREST la ejecuta
--       ILIKE '%copart.com%' … LIMIT 1000        (max_rows = 1000)
--     plan, filas, buffers, bytes del JSON, y cuántos de 200 vehículos que SÍ
--     existen caen dentro de esas 1000 filas (los demás «no están en la base»).
--   - CON la columna: la búsqueda por igualdad sobre source_key, el conteo exacto
--     que acompaña (Prefer: count=exact) y que cada fila sembrada trae clave.
--
-- CÓMO CORRERLO (solo la base LOCAL: crea 50.000 filas aunque las deshaga)
--   docker exec -i supabase_db_ip psql -U postgres -d postgres -X \
--     -v ON_ERROR_STOP=1 < scripts/medicion-lookup-origen.sql
--   Otro volumen: agregar -v filas=100000.
--   Cuidado: no correr mientras haya un e2e andando, y después de medir la base
--   queda con la secuencia de audit_logs avanzada (rbac-smoke y snapshot-freshness
--   se miden sobre `supabase db reset` limpio).
--
-- CÓMO SE LEE
--   Esperado CON columna: «Index Scan using idx_vehicles_source_key», filas
--   leídas ≤ 2, «Rows Removed by Filter» ausente o 0, buffers de una decena de
--   páginas. Esperado SIN columna: Seq Scan, 1000 filas devueltas, un porcentaje
--   bajo de los 200 encontrados.
-- =============================================================================

\set ON_ERROR_STOP on
\if :{?filas}
\else
  \set filas 50000
\endif

select exists (
  select 1 from information_schema.columns
   where table_schema = 'public' and table_name = 'vehicles'
     and column_name = 'source_key'
) as tiene_clave \gset

\echo
\echo === :filas vehículos sembrados · columna source_key: :tiene_clave ===

begin;

-- ── 1. Siembra ──────────────────────────────────────────────────────────────
-- i impar = Copart (lote de 8 dígitos); i par = IAAI (itemID en la URL y
-- lot_number distinto en `lot`; los dos rangos se pisan a propósito, como en la
-- realidad). ~2 % sin platform, ~1 % sin URL, ~0,5 % con una URL que no es de
-- ninguna de las dos subastas.
\echo
\echo --- 1. siembra
\timing on
insert into public.vehicles (lot, name, created_by, source_url, platform)
select
  case when s.es_copart then s.lote_copart else s.lot_iaai end,
  'ZZ ESCALA ' || s.i,
  (select id from public.profiles where role = 'owner' order by created_at limit 1),
  case
    when s.i % 97 = 0 then null
    when s.i % 199 = 0 then 'https://www.manheim.com/lot/' || s.lote_copart
    when s.es_copart then replace(
      (array[
        'https://www.copart.com/lot/%L',
        'https://www.copart.com/lot/%L/clean-title-honda-civic-2019',
        'http://copart.com/lot/%L',
        'https://www.copart.com/lot/%L?intcmp=x&lang=es',
        'copart.com/lot/%L',
        'HTTPS://WWW.COPART.COM/lot/%L/'
      ])[1 + (s.i / 2) % 6], '%L', s.lote_copart)
    else replace(
      (array[
        'https://www.iaai.com/VehicleDetail/%L~US',
        'https://www.iaai.com/VehicleDetail/%L~US?rd=1&utm_source=whatsapp',
        'http://iaai.com/vehicledetail/%L~US',
        'https://www.iaai.com/VehicleDetail/%L'
      ])[1 + (s.i / 2) % 4], '%L', s.item_iaai)
  end,
  case when s.i % 53 = 0 then null
       when s.es_copart then 'copart'::public.auction_platform
       else 'iaai'::public.auction_platform end
from (
  select i,
         i % 2 = 1 as es_copart,
         (70000000 + i)::text as lote_copart,
         (45100000 + i * 3)::text as lot_iaai,
         (45000000 + i * 5)::text as item_iaai
    from generate_series(1, :filas) i
) s;
\timing off

analyze public.vehicles;

select count(*) as vehiculos,
       count(*) filter (where source_url is null) as sin_url,
       count(*) filter (where platform is null) as sin_plataforma,
       count(*) filter (where source_url like '%manheim%') as url_de_otra_subasta,
       pg_size_pretty(pg_total_relation_size('public.vehicles')) as tamano_con_indices
  from public.vehicles where name like 'ZZ ESCALA %';

-- Las consultas se miden como un asesor (RLS aplicada), no como postgres.
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}',
  true);
set local statement_timeout = 0;

\if :tiene_clave

-- ── 2. CON la columna: igualdad sobre source_key ───────────────────────────
reset role;
select public.vehicle_source_key('https://www.copart.com/lot/70024001') as k_copart,
       public.vehicle_source_key('http://iaai.com/vehicledetail/45120000~US?x=1') as k_iaai
\gset
\echo
\echo --- 2a. lookup de un listado de Copart (:k_copart), como PostgREST
set local role authenticated;
explain (analyze, buffers, summary on)
select id, lot, name, image_url, auction_end_at, created_by, platform, created_at
  from public.vehicles
 where source_key = :'k_copart' and deleted_at is null
 order by created_at, id limit 20;

\echo
\echo --- 2b. lookup de un listado de IAAI (:k_iaai)
explain (analyze, buffers, summary on)
select id, lot, name, image_url, auction_end_at, created_by, platform, created_at
  from public.vehicles
 where source_key = :'k_iaai' and deleted_at is null
 order by created_at, id limit 20;

\echo
\echo --- 2c. el conteo exacto que acompaña (Prefer: count=exact)
explain (analyze, buffers, summary on)
select count(*) from public.vehicles
 where source_key = :'k_iaai' and deleted_at is null;

\echo
\echo --- 2d. un listado que no existe (iaai:99999999)
explain (analyze, buffers, summary on)
select id from public.vehicles
 where source_key = 'iaai:99999999' and deleted_at is null
 order by created_at, id limit 20;

\echo
\echo --- 2e. filas y bytes de lo que viaja (JSON)
select count(*) as filas, coalesce(sum(octet_length(to_jsonb(w)::text)), 0) as bytes
  from (select id, lot, name, image_url, auction_end_at, created_by, platform, created_at
          from public.vehicles
         where source_key = :'k_iaai' and deleted_at is null
         order by created_at, id limit 20) w;

reset role;
\echo
\echo --- 2f. comprobaciones
select
  count(*) filter (where source_url is not null
                     and source_key is distinct from public.vehicle_source_key(source_url))
    as clave_distinta_de_la_funcion__debe_ser_0,
  count(*) filter (where source_url is not null and source_key is null)
    as url_sin_clave,
  count(*) filter (where source_url like '%manheim%')
    as url_de_otra_subasta__debe_igualar_la_anterior,
  count(*) filter (where source_url is null and source_key is not null)
    as clave_sin_url__debe_ser_0
  from public.vehicles where name like 'ZZ ESCALA %';

\echo
\echo --- 2g. de 200 vehículos existentes con URL reconocible, cuántos encuentra el lookup
with muestra as (
  select source_url from public.vehicles
   where name like 'ZZ ESCALA %' and source_key is not null
   order by md5(id::text) limit 200
)
select count(*) as muestra,
       count(*) filter (where exists (
         select 1 from public.vehicles v
          where v.source_key = public.vehicle_source_key(m.source_url)
            and v.deleted_at is null)) as encontrados
  from muestra m;

\else

-- ── 2. SIN la columna: la búsqueda vieja tal como PostgREST la ejecuta ──────
\echo
\echo --- 2a. ILIKE '%copart.com%' LIMIT 1000 (max_rows)
explain (analyze, buffers, summary on)
select id, lot, name, image_url, auction_end_at, created_by, platform, source_url
  from public.vehicles
 where source_url ilike '%copart.com%' and deleted_at is null
 limit 1000;

\echo
\echo --- 2b. la misma sin tope: lo que tendría que leer para ver todo
explain (analyze, buffers, summary on)
select id, lot, name, image_url, auction_end_at, created_by, platform, source_url
  from public.vehicles
 where source_url ilike '%copart.com%' and deleted_at is null;

reset role;
\echo
\echo --- 2c. filas y bytes de lo que viaja (JSON) con el tope de 1000
select count(*) as filas, coalesce(sum(octet_length(to_jsonb(w)::text)), 0) as bytes
  from (select id, lot, name, image_url, auction_end_at, created_by, platform, source_url
          from public.vehicles
         where source_url ilike '%copart.com%' and deleted_at is null
         limit 1000) w;

\echo
\echo --- 2d. de 200 vehículos de Copart que existen, cuántos caen dentro de esas 1000 filas
with ventana as materialized (
  select id from public.vehicles
   where source_url ilike '%copart.com%' and deleted_at is null
   limit 1000
), muestra as (
  select id from public.vehicles
   where name like 'ZZ ESCALA %' and source_url ilike '%copart.com%'
   order by md5(id::text) limit 200
)
select count(*) as muestra,
       count(*) filter (where m.id in (select id from ventana)) as encontrados
  from muestra m;

\endif

rollback;
\echo
\echo === listo: ROLLBACK, la base queda como estaba ===
