-- =============================================================================
-- MEDICIÓN D4: el embed `dealerCover` en /cotizaciones, la pestaña Cotizaciones de una ficha y las dos
-- lecturas de fotos de Compartir (docs/catalogo-dealer.md §5, §8 y §11 D4; .claude/rules/escala.md §3).
--
-- QUÉ MIDE
--   Con el volumen de D1 (50.000 fichas dealer, ~150.000 fotos, 5.000 parejas = 10.000 cotizaciones que las
--   nombran, más ~40.000 cotizaciones de otros orígenes), como un ASESOR autenticado (RLS aplicada):
--     A. La página 1 y una profunda de /cotizaciones, tal como la manda PostgREST (embeds lead/creator/vehicle por
--        LEFT JOIN LATERAL, el orden de `applyQuoteListOrder`, `deleted_at is null`, la ventana de `pairWindow`):
--          ANTES    sin el embed de la ficha                    (lo que corre hasta D3)
--          DESPUÉS  con `dealerCover:dealer_vehicles(title, year, images:dealer_vehicle_images(url, sort_order))`
--                   y la portada acotada a UNA por fila (`onlyCoverPhoto`: order sort_order, created_at + limit 1)
--          SIN_LIMITE  el mismo embed SIN `onlyCoverPhoto`: lo que pasaría si se olvidara `'dealerCover.images'` en
--                   COVER_EMBEDS (todas las fotos de cada ficha en cada fila del listado)
--        Por consulta: nodos, índices, Seq Scan, `Rows Removed by Filter`, filas leídas de `quotes` y de las dos
--        tablas del embed, buffers, milisegundos y bytes (octet_length(to_jsonb)) de la página y por fila.
--     B. La pestaña Cotizaciones de una ficha (`fetchQuotesByLink`, columna `dealer_vehicle_id`): el orden de
--        /cotizaciones, `count: exact` y la ventana de `keepPairsTogether` (Index Scan sobre
--        quotes_dealer_vehicle_idx, sin Sort).
--     C. Las lecturas de Compartir: todas las fotos de UNA ficha (modal) y el embed completo de /compartir/[id].
--
-- CÓMO CORRERLO (solo la base LOCAL; crea ~100.000 filas aunque las deshaga)
--   docker exec -i supabase_db_ip psql -U postgres -d postgres -X < scripts/medicion-dealer-fotos-listado.sql
--   Todo adentro de BEGIN … ROLLBACK. No correr con un e2e andando; la base queda con las secuencias avanzadas
--   (rbac-smoke y snapshot-freshness se miden sobre `supabase db reset`). Otro volumen: -v fichas=100000.
--
-- CÓMO SE LEE (criterio de escala.md §3)
--   A: la página 1 sigue en «Index Scan using quotes_list_order_idx», sin Seq Scan sobre quotes, `quitadas` = 0, filas
--   leídas de `quotes` ≈ 21; el embed agrega lecturas por la PK de dealer_vehicles y por idx_dealer_vehicle_images_vehicle
--   (UNA foto por fila que sale), nunca un Seq Scan; los bytes por fila crecen unos pocos cientos de bytes.
-- =============================================================================

\set ON_ERROR_STOP on
\set VERBOSITY terse
\if :{?fichas}
\else
  \set fichas 50000
\endif

select to_regclass('public.quotes_list_order_idx') is not null as tiene_orden,
       to_regclass('public.quotes_dealer_vehicle_idx') is not null as tiene_vinculo \gset
\echo
\echo === :fichas fichas dealer · quotes_list_order_idx: :tiene_orden · quotes_dealer_vehicle_idx: :tiene_vinculo ===

begin;

-- ── 1. Siembra (la forma de medicion-catalogo-dealer.sql) ───────────────────
select (select id from public.profiles where role = 'owner' order by created_at limit 1) as dueno \gset
select (select id from public.profiles where role = 'advisor' order by id limit 1) as asesor \gset
select string_agg(format('%L', id), ',' order by id) as perfiles
  from (select id from public.profiles where role = 'advisor' order by id limit 5) p \gset
select (:fichas / 10) as n_parejas, greatest(:fichas * 4 / 5, 1000) as n_otras \gset

\timing on
set local session_replication_role = replica;

insert into public.dealer_vehicles
  (title, brand, model, year, trim, mileage_mi, vin, color, dealer_name, dealer_location, listing_url,
   vehicle_type, dealer_price_new_usd, dealer_price_used_usd, dealer_price_at, note, is_active, created_by, created_at, updated_at)
select b.brand || ' ' || m.model || ' ' || y.year,
       b.brand, m.model, y.year, (array['LE', 'XLE', 'SE', 'Limited', 'Sport'])[1 + i % 5],
       (i * 37) % 120000, 'V' || upper(substr(md5(i::text), 1, 16)),
       (array['blanco', 'negro', 'gris', 'rojo', 'azul'])[1 + i % 5],
       'Dealer ' || (i % 60) || ' de ' || (array['Miami', 'Houston', 'Orlando', 'Dallas'])[1 + i % 4],
       (array['Miami, FL', 'Houston, TX', 'Orlando, FL', 'Dallas, TX'])[1 + i % 4],
       'https://dealer' || (i % 60) || '.example.com/inventory/' || i,
       (array['auto', 'auto', 'auto', 'moto', 'hybrid', 'usa_chile'])[1 + i % 6],
       3000 + (i * 37) % 60000, case when i % 4 = 0 then 2000 + (i * 29) % 40000 end, date '2026-11-01' - (i % 90),
       case when i % 7 = 0 then 'nota interna ' || i end,
       abs(hashtext(i::text)) % 10 <> 0, :'dueno'::uuid, s.ts, s.ts
  from generate_series(1, :fichas) i
  cross join lateral (select (array['Toyota', 'Honda', 'Ford', 'Chevrolet', 'Nissan', 'Mazda', 'Hyundai', 'Kia', 'Jeep', 'Dodge',
                                    'Subaru', 'Volkswagen', 'BMW', 'Audi', 'Lexus', 'Tesla', 'Yamaha', 'Suzuki', 'Ram', 'GMC'])[1 + i % 20] as brand) b
  cross join lateral (select (array['Corolla', 'Civic', 'Ranger', 'Silverado', 'Rogue', 'CX-5', 'Tucson', 'Sportage', 'Wrangler', 'Charger'])[1 + (i / 20) % 10] as model) m
  cross join lateral (select 2005 + i % 21 as year) y
  cross join lateral (select case when i % 3 = 0 then date_trunc('minute', t) else t end as ts
                        from (select timestamptz '2026-11-01 12:00+00' - random() * interval '730 days' as t) x) s;

-- De 1 a 5 fotos por ficha (3 en promedio, 150.000 con 50.000 fichas; el tope real es 12).
insert into public.dealer_vehicle_images (dealer_vehicle_id, url, sort_order)
select d.id,
       'http://127.0.0.1:54341/storage/v1/object/public/dealer/med/' || d.id::text || '-' || k || '.webp',
       k - 1
  from (select id, row_number() over (order by id) as rn from public.dealer_vehicles) d
  cross join lateral generate_series(1, 1 + d.rn % 5) k;

create temp table med_fichas on commit drop as
  select row_number() over (order by id) as n, id from public.dealer_vehicles;
create unique index on med_fichas (n);

-- 5.000 parejas (10.000 cotizaciones) que nombran una ficha repartida; y el resto de otros orígenes.
insert into public.quotes
  (created_by, created_at, updated_at, title, import_source, kind, status,
   dealer_container, dealer_pair_id, dealer_vehicle_id, computed_total_usd, computed_total_usd_blue, computed_total_bob, blue_dollar)
select (array[:perfiles]::uuid[])[1 + p.g % 5],
       p.ts, p.ts, 'ZZ MED pareja ' || p.g, 'dealer', 'preliminary', 'active',
       c.cont, p.pid, (select id from med_fichas where n = 1 + (p.g * 7919) % :fichas),
       round((9000 + (p.g * 37) % 40000)::numeric * case c.cont when 40 then 1.8 else 1 end, 2),
       round((9000 + (p.g * 37) % 40000)::numeric * case c.cont when 40 then 1.8 else 1 end * 1.02, 2),
       round((9000 + (p.g * 37) % 40000)::numeric * case c.cont when 40 then 1.8 else 1 end * 1.02 * 12.3, 2),
       12.3
  from (select g, gen_random_uuid() as pid,
               case when g % 3 = 0 then date_trunc('minute', t) else t end as ts
          from (select g, timestamptz '2026-11-01 12:00+00' - random() * interval '730 days' as t
                  from generate_series(1, :n_parejas) g) s0) p
  cross join (values (20), (40)) c(cont);

insert into public.quotes
  (created_by, created_at, updated_at, title, import_source, kind, status, computed_total_usd, computed_total_usd_blue, computed_total_bob, blue_dollar)
select (array[:perfiles]::uuid[])[1 + i % 5],
       t, t, 'ZZ MED ' || (array['usa', 'china', 'office'])[1 + i % 3] || ' ' || i,
       (array['usa', 'china', 'office'])[1 + i % 3], 'preliminary', 'active',
       round((5000 + random() * 75000)::numeric, 2), round((5000 + random() * 75000)::numeric, 2),
       round((5000 + random() * 75000)::numeric * 12.3, 2), 12.3
  from (select i, timestamptz '2026-11-01 12:00+00' - random() * interval '730 days' as t
          from generate_series(1, :n_otras) i) s;

set local session_replication_role = origin;
\timing off

analyze public.dealer_vehicles;
analyze public.dealer_vehicle_images;
analyze public.quotes;

select (select count(*) from public.dealer_vehicles) as fichas,
       (select count(*) from public.dealer_vehicle_images) as fotos,
       (select count(*) from public.quotes where dealer_vehicle_id is not null) as cotizaciones_con_ficha,
       (select count(*) from public.quotes) as cotizaciones_total;

-- Insumos (como postgres, antes de cambiar de rol): una ficha con varias fotos y cotizaciones, una con 12 fotos.
select format('%L', d.id::text) as ficha
  from public.dealer_vehicles d
 where exists (select 1 from public.quotes q where q.dealer_vehicle_id = d.id)
   and (select count(*) from public.dealer_vehicle_images i where i.dealer_vehicle_id = d.id) = 5
 order by md5(d.id::text) limit 1 \gset
-- Una ficha con 25 cotizaciones (12 parejas + 1), para que la pestaña tenga más de una página y un corte en medio de una pareja.
select format('%L', id::text) as ficha_larga
  from (select id from public.dealer_vehicles d
         where is_active and not exists (select 1 from public.quotes q where q.dealer_vehicle_id = d.id)
         order by md5(d.id::text) limit 1) x \gset
insert into public.quotes
  (created_by, created_at, updated_at, title, import_source, kind, status,
   dealer_container, dealer_pair_id, dealer_vehicle_id, computed_total_usd, computed_total_usd_blue, computed_total_bob, blue_dollar)
select :'asesor'::uuid, p.ts, p.ts, 'ZZ MED larga ' || p.g, 'dealer', 'preliminary', 'active',
       c.cont, p.pid, :ficha_larga::uuid, 9000, 9000, 110700, 12.3
  from (select g, case when g <= 12 then gen_random_uuid() end as pid,
               timestamptz '2026-11-01 12:00+00' - g * interval '1 day' as ts
          from generate_series(1, 13) g) p
  cross join (values (20), (40)) c(cont)
 where p.g <= 12 or c.cont = 20;
analyze public.quotes;

-- ── 2. Las consultas, como PostgREST las manda ──────────────────────────────
\set base_embeds 'left join lateral (select ls.id, ls.full_name from public.leads_safe ls where ls.id = q.lead_id) as lead on true left join lateral (select p.handle, p.full_name from public.profiles p where p.id = q.created_by) as creator on true left join lateral (select v.id, v.name, v.lot from public.vehicles v where v.id = q.vehicle_id) as vehicle on true'
-- DESPUÉS: el embed a la ficha, con la portada acotada a UNA por fila (order sort_order, created_at + limit 1).
\set cover_embed 'left join lateral (select d.title, d.year, coalesce((select json_agg(json_build_object(''url'', i.url, ''sort_order'', i.sort_order)) from (select i0.url, i0.sort_order from public.dealer_vehicle_images i0 where i0.dealer_vehicle_id = d.id order by i0.sort_order, i0.created_at limit 1) i), ''[]'') as images from public.dealer_vehicles d where d.id = q.dealer_vehicle_id) as dealercover on true'
-- Lo que pasaría sin `onlyCoverPhoto`: todas las fotos de cada ficha.
\set cover_embed_todas 'left join lateral (select d.title, d.year, coalesce((select json_agg(json_build_object(''url'', i.url, ''sort_order'', i.sort_order)) from public.dealer_vehicle_images i where i.dealer_vehicle_id = d.id), ''[]'') as images from public.dealer_vehicles d where d.id = q.dealer_vehicle_id) as dealercover on true'
\set cols_antes 'select q.*, row_to_json(lead.*) as lead, row_to_json(creator.*) as creator, row_to_json(vehicle.*) as vehicle from public.quotes q '
\set cols_despues 'select q.*, row_to_json(lead.*) as lead, row_to_json(creator.*) as creator, row_to_json(vehicle.*) as vehicle, row_to_json(dealercover.*) as dealercover from public.quotes q '
\set ord 'order by q.created_at desc, q.dealer_pair_id desc nulls last, q.dealer_container asc, q.id desc'
-- La ventana de pairWindow(0, 20) = filas 0..20 (21); la profunda, pairWindow(10000, 20) = 9999..10020 (22).
\set q_p1_antes    :cols_antes :base_embeds ' where q.deleted_at is null ' :ord ' limit 21 offset 0'
\set q_p1_despues  :cols_despues :base_embeds ' ' :cover_embed ' where q.deleted_at is null ' :ord ' limit 21 offset 0'
\set q_p1_sinlim   :cols_despues :base_embeds ' ' :cover_embed_todas ' where q.deleted_at is null ' :ord ' limit 21 offset 0'
\set q_pd_antes    :cols_antes :base_embeds ' where q.deleted_at is null ' :ord ' limit 22 offset 9999'
\set q_pd_despues  :cols_despues :base_embeds ' ' :cover_embed ' where q.deleted_at is null ' :ord ' limit 22 offset 9999'
-- Filtrada a dealer (el listado por «fuente=dealer»): casi todas las filas de la página nombran una ficha.
\set q_dl_antes    :cols_antes :base_embeds ' where q.deleted_at is null and q.import_source = ''dealer'' ' :ord ' limit 21 offset 0'
\set q_dl_despues  :cols_despues :base_embeds ' ' :cover_embed ' where q.deleted_at is null and q.import_source = ''dealer'' ' :ord ' limit 21 offset 0'
-- La pestaña Cotizaciones de una ficha: el orden de /cotizaciones, el conteo exacto y la ventana de una página de 10.
\set q_tab_p1      :cols_antes :base_embeds ' where q.dealer_vehicle_id = ' :ficha_larga '::uuid and q.deleted_at is null ' :ord ' limit 11 offset 0'
\set q_tab_p2      :cols_antes :base_embeds ' where q.dealer_vehicle_id = ' :ficha_larga '::uuid and q.deleted_at is null ' :ord ' limit 12 offset 9'
\set q_tab_count   'select count(*) from public.quotes q where q.dealer_vehicle_id = ' :ficha_larga '::uuid and q.deleted_at is null'
\set q_tab_comun   :cols_antes :base_embeds ' where q.dealer_vehicle_id = ' :ficha '::uuid and q.deleted_at is null ' :ord ' limit 11 offset 0'
-- Compartir: las fotos de UNA ficha (lista blanca de una columna) y el embed completo de /compartir/[id].
\set q_share_fotos 'select coalesce(json_agg(json_build_object(''url'', i.url, ''sort_order'', i.sort_order)), ''[]'') as images from public.dealer_vehicle_images i where i.dealer_vehicle_id = ' :ficha '::uuid'
\set q_share_pk    'select d.title, (select coalesce(json_agg(json_build_object(''url'', i.url, ''sort_order'', i.sort_order)), ''[]'') from public.dealer_vehicle_images i where i.dealer_vehicle_id = d.id) as images from public.dealer_vehicles d where d.id = ' :ficha '::uuid'

create or replace function pg_temp.resumen(etiqueta text, consulta text) returns text
language plpgsql as $f$
declare t text; j jsonb; r text;
begin
  execute 'explain (analyze, buffers, format json) ' || consulta into t;
  j := t::jsonb;
  with recursive nodos(n) as (
    select j #> '{0,Plan}'
    union all
    select c from nodos, jsonb_array_elements(coalesce(n -> 'Plans', '[]'::jsonb)) c
  )
  select format('%s | indices=%s | seq_scan=%s | quitadas_quotes=%s | leidas_quotes=%s leidas_fichas=%s leidas_fotos=%s | devueltas=%s | buffers=%s | ms=%s',
           rpad(etiqueta, 26),
           coalesce(string_agg(distinct n ->> 'Index Name', ','), '-'),
           coalesce(string_agg(distinct n ->> 'Relation Name', ',') filter (where (n ->> 'Node Type') like '%Seq Scan%'
                      and n ->> 'Relation Name' in ('quotes', 'dealer_vehicles', 'dealer_vehicle_images')), 'no'),
           coalesce(sum((n ->> 'Rows Removed by Filter')::numeric) filter (where n ->> 'Relation Name' = 'quotes'), 0),
           coalesce(sum((n ->> 'Actual Rows')::numeric * (n ->> 'Actual Loops')::numeric
                        + coalesce((n ->> 'Rows Removed by Filter')::numeric, 0)) filter (where n ->> 'Relation Name' = 'quotes'), 0),
           coalesce(sum((n ->> 'Actual Rows')::numeric * (n ->> 'Actual Loops')::numeric
                        + coalesce((n ->> 'Rows Removed by Filter')::numeric, 0)) filter (where n ->> 'Relation Name' = 'dealer_vehicles'), 0),
           coalesce(sum((n ->> 'Actual Rows')::numeric * (n ->> 'Actual Loops')::numeric
                        + coalesce((n ->> 'Rows Removed by Filter')::numeric, 0)) filter (where n ->> 'Relation Name' = 'dealer_vehicle_images'), 0),
           j #>> '{0,Plan,Actual Rows}',
           (j #>> '{0,Plan,Shared Hit Blocks}')::int + (j #>> '{0,Plan,Shared Read Blocks}')::int,
           round((j #>> '{0,Execution Time}')::numeric, 1))
    into r
    from nodos;
  return r;
end
$f$;

set local role authenticated;
select set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', :'asesor'), true);
set local statement_timeout = 0;

\echo
\echo --- A. /cotizaciones: ANTES (sin embed) · DESPUES (con dealerCover, una foto por fila) · SIN_LIMITE (sin onlyCoverPhoto)
\t on
select pg_temp.resumen('A p1 ANTES', :'q_p1_antes');
select pg_temp.resumen('A p1 DESPUES', :'q_p1_despues');
select pg_temp.resumen('A p1 SIN_LIMITE', :'q_p1_sinlim');
select pg_temp.resumen('A profunda ANTES', :'q_pd_antes');
select pg_temp.resumen('A profunda DESPUES', :'q_pd_despues');
select pg_temp.resumen('A fuente=dealer ANTES', :'q_dl_antes');
select pg_temp.resumen('A fuente=dealer DESPUES', :'q_dl_despues');

\echo
\echo --- B. pestaña Cotizaciones de una ficha (índice quotes_dealer_vehicle_idx, sin Sort)
select pg_temp.resumen('B p1 (11 filas)', :'q_tab_p1');
select pg_temp.resumen('B p2 (12 filas)', :'q_tab_p2');
select pg_temp.resumen('B conteo exacto', :'q_tab_count');
select pg_temp.resumen('B ficha comun p1', :'q_tab_comun');

\echo
\echo --- C. Compartir: las fotos de una ficha
select pg_temp.resumen('C fotos (modal)', :'q_share_fotos');
select pg_temp.resumen('C ficha por PK + fotos', :'q_share_pk');

\t off
\echo
\echo --- bytes que viajan (to_jsonb de la fila con sus embeds) y por fila
select 'p1 ANTES' as pagina, count(*) as filas, sum(octet_length(to_jsonb(t)::text)) as bytes,
       round(avg(octet_length(to_jsonb(t)::text))) as bytes_por_fila from (:q_p1_antes) t;
select 'p1 DESPUES' as pagina, count(*) as filas, sum(octet_length(to_jsonb(t)::text)) as bytes,
       round(avg(octet_length(to_jsonb(t)::text))) as bytes_por_fila,
       count(*) filter (where t.dealercover is not null) as filas_con_ficha from (:q_p1_despues) t;
select 'p1 SIN_LIMITE' as pagina, count(*) as filas, sum(octet_length(to_jsonb(t)::text)) as bytes,
       round(avg(octet_length(to_jsonb(t)::text))) as bytes_por_fila from (:q_p1_sinlim) t;
select 'fuente=dealer ANTES' as pagina, count(*) as filas, sum(octet_length(to_jsonb(t)::text)) as bytes,
       round(avg(octet_length(to_jsonb(t)::text))) as bytes_por_fila from (:q_dl_antes) t;
select 'fuente=dealer DESPUES' as pagina, count(*) as filas, sum(octet_length(to_jsonb(t)::text)) as bytes,
       round(avg(octet_length(to_jsonb(t)::text))) as bytes_por_fila,
       count(*) filter (where t.dealercover is not null) as filas_con_ficha from (:q_dl_despues) t;
select 'pagina de 20 filas con ficha: crecimiento' as que,
       (select sum(octet_length(to_jsonb(t)::text)) from (:q_dl_despues) t)
       - (select sum(octet_length(to_jsonb(t)::text)) from (:q_dl_antes) t) as bytes_mas;
select 'C fotos de la ficha' as lectura, octet_length(to_jsonb(t)::text) as bytes from (:q_share_fotos) t;

\echo
\echo --- planes completos (EXPLAIN ANALYZE, BUFFERS)
\echo ... A p1 DESPUES
explain (analyze, buffers, costs off) :q_p1_despues;
\echo ... A fuente=dealer DESPUES
explain (analyze, buffers, costs off) :q_dl_despues;
\echo ... B pestaña p1
explain (analyze, buffers, costs off) :q_tab_p1;
\echo ... C fotos
explain (analyze, buffers, costs off) :q_share_fotos;

rollback;
\echo
\echo === listo: ROLLBACK, nada queda sembrado ===
