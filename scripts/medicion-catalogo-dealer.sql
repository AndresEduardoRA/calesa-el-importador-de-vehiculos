-- =============================================================================
-- Medición del catálogo de vehículos dealer a escala (docs/catalogo-dealer.md §8 puntos 1 a 6;
-- .claude/rules/escala.md §3). Parte D1: sólo la capa de datos; sin el embed de /cotizaciones (D4).
--
-- QUÉ MIDE
--   La lista y la búsqueda de `search_dealer_vehicles` (cursor (created_at, id), dos ramas estáticas
--   activas / archivadas, piso de 3 letras) con 50.000 fichas sembradas con formas reales, y lo que cuelga
--   de ella: la portada de cada fila, la pestaña «Cotizaciones» de una ficha, el chequeo de la FK RESTRICT
--   al borrar una ficha, y `storage_object_refcount('dealer', path)`. Cada rama se mide EN LÍNEA (el
--   EXPLAIN de la llamada a la RPC sólo muestra «Function Scan») y DOS VECES: con el plan a medida (literales)
--   y con el plan GENÉRICO (`plan_cache_mode = force_generic_plan` sobre una sentencia preparada con los
--   mismos parámetros, que es el que gobierna después de la quinta llamada de una función plpgsql).
--
-- CÓMO CORRERLO
--   docker exec -i supabase_db_ip psql -U postgres -d postgres -X < scripts/medicion-catalogo-dealer.sql
--   Todo adentro de BEGIN … ROLLBACK: no deja ni una fila. Las secuencias y el autovacuum de la base sí se
--   mueven (rbac-smoke y snapshot-freshness se miden sobre `supabase db reset`, no después de esto).
--   Otro volumen: -v fichas=100000. No correr con un e2e andando.
--
-- CÓMO SE LEE (el criterio de .claude/rules/escala.md §3)
--   LISTA (sin término): Index Scan sobre idx_dealer_vehicles_active_order / _archived_order, sin Seq Scan,
--   `quitadas` = 0 y filas leídas ≈ devueltas, en CUALQUIER posición del cursor y con los dos planes.
--   BÚSQUEDA: el cursor NO acota la búsqueda (un término amplio lee todas las coincidencias del trigrama
--   para ordenarlas y quedarse con las primeras 12: Bitmap Index Scan sobre el GIN + Bitmap Heap Scan + top-N).
--   Ahí «filas leídas ≈ devueltas» NO se cumple por diseño y se reemplaza por «Bitmap sobre el GIN esperado,
--   sin Seq Scan, `quitadas` explicadas, filas leídas ≈ coincidencias». Con un término raro (un VIN
--   parcial) sí leen ≈ 1; con uno ausente, 0.
--   TIPO (sección T y TR, p_type): un tipo raro (usa_chile, ~0,2 %) y uno común (auto, ~70 %) × lista y búsqueda (término común,
--   medio, raro de ese tipo, ausente) × primera página y página profunda por cursor, a medida y genérico. Criterio: el de la lista
--   y la búsqueda; la pregunta propia es si un tipo RARO se vuelve un recorrido de toda la tabla por el cursor (quitadas > 0).
--   Se corre DOS veces: sobre la base SIN el índice de tipo y SIN el parámetro (antes: el SQL en línea con el filtro) y sobre la
--   migración 20261105135000 (después: más la RPC real, sección TR). `tiene_idx_tipo` / `tiene_rpc_tipo` etiquetan la corrida.
--   «ANTES»: la forma de China (`.or(ilike)` sin índice trigram, search_catalog_vehicles / catalog-vehicles
--   .client.ts) sobre las mismas filas, para ver lo que el índice evita.
-- =============================================================================

\set ON_ERROR_STOP on
\set VERBOSITY terse
\if :{?fichas}
\else
  \set fichas 50000
\endif

select to_regclass('public.idx_dealer_vehicles_search_active') is not null as tiene_indices \gset

\echo
\echo === :fichas fichas dealer · índices del catálogo presentes: :tiene_indices ===

begin;

-- ── 1. Siembra ──────────────────────────────────────────────────────────────
-- session_replication_role = replica apaga los triggers y las FK (la siembra construye parejas válidas y las
-- verifica más abajo); las columnas generadas (search_text) y los índices se mantienen igual.
select (select id from public.profiles where role = 'owner' order by created_at limit 1) as dueno \gset
select string_agg(format('%L', id), ',' order by id) as perfiles
  from (select id from public.profiles where role = 'advisor' order by id limit 5) p \gset

select (:fichas / 10)       as n_parejas_div, -- 5.000 parejas con 50.000 fichas = una cada diez
       greatest(:fichas * 4 / 5, 1000) as n_cotizaciones_otras \gset

\echo
\echo --- 1. siembra: :fichas fichas (10 % archivadas), ~3 fotos cada una, :n_parejas_div parejas dealer apuntando a ellas, :n_cotizaciones_otras cotizaciones de otros orígenes
\timing on
set local session_replication_role = replica;

-- 20 marcas x 10 modelos = 200 combinaciones; VIN de 17 caracteres; unos 60 dealers; años 2005-2025; una de cada
-- tres con created_at redondeado al minuto (empates: el desempate por id tiene que trabajar).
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
       -- Tipo con la forma real de un catálogo (no uniforme): auto ~70 %, moto ~25 %, hybrid ~4,8 %, usa_chile ~0,2 %. Repartido por hash
       -- (no por i % 6): así no queda atado a la marca (i % 20) ni al año.
       case when th.h < 2 then 'usa_chile' when th.h < 50 then 'hybrid' when th.h < 300 then 'moto' else 'auto' end,
       3000 + (i * 37) % 60000, case when i % 4 = 0 then 2000 + (i * 29) % 40000 end, date '2026-11-01' - (i % 90),
       case when i % 7 = 0 then 'nota interna ' || i end,
       abs(hashtext(i::text)) % 10 <> 0, :'dueno'::uuid, s.ts, s.ts
  from generate_series(1, :fichas) i
  cross join lateral (select (array['Toyota', 'Honda', 'Ford', 'Chevrolet', 'Nissan', 'Mazda', 'Hyundai', 'Kia', 'Jeep', 'Dodge',
                                    'Subaru', 'Volkswagen', 'BMW', 'Audi', 'Lexus', 'Tesla', 'Yamaha', 'Suzuki', 'Ram', 'GMC'])[1 + i % 20] as brand) b
  cross join lateral (select (array['Corolla', 'Civic', 'Ranger', 'Silverado', 'Rogue', 'CX-5', 'Tucson', 'Sportage', 'Wrangler', 'Charger'])[1 + (i / 20) % 10] as model) m
  cross join lateral (select 2005 + i % 21 as year) y
  cross join lateral (select abs(hashtext('tipo' || i::text)) % 1000 as h) th
  cross join lateral (select case when i % 3 = 0 then date_trunc('minute', t) else t end as ts
                        from (select timestamptz '2026-11-01 12:00+00' - random() * interval '730 days' as t) x) s;

-- Fotos: de 1 a 5 por ficha (3 en promedio); un 2 % de las fichas comparten el primer objeto (el nombre sale del
-- hash del contenido: dos fichas pueden compartir uno).
insert into public.dealer_vehicle_images (dealer_vehicle_id, url, sort_order)
select d.id,
       'http://127.0.0.1:54341/storage/v1/object/public/dealer/med/'
         || case when k = 1 and d.rn % 50 = 0 then 'compartida-' || ((d.rn / 50) % 400)
                 else d.id::text || '-' || k end || '.webp',
       k - 1
  from (select id, row_number() over (order by id) as rn from public.dealer_vehicles) d
  cross join lateral generate_series(1, 1 + d.rn % 5) k;

-- Las parejas dealer (5.000 = 10.000 cotizaciones) con la forma de medicion-dealer-pareja-listado.sql, cada una
-- apuntando a una ficha; cada ficha de la que cuelga una pareja se elige repartida (no las primeras).
create temp table med_fichas on commit drop as
  select row_number() over (order by id) as n, id from public.dealer_vehicles;
create unique index on med_fichas (n);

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
  from (select g, gen_random_uuid() as pid, timestamptz '2026-11-01 12:00+00' - random() * interval '730 days' as ts
          from generate_series(1, :n_parejas_div) g) p
  cross join (values (20), (40)) c(cont);

-- El resto de la tabla: cotizaciones de otros orígenes sin ficha (la tabla `quotes` real es mucho más grande que lo dealer).
insert into public.quotes
  (created_by, created_at, updated_at, title, import_source, kind, status, computed_total_usd, computed_total_usd_blue, computed_total_bob, blue_dollar)
select (array[:perfiles]::uuid[])[1 + i % 5],
       t, t, 'ZZ MED ' || (array['usa', 'china', 'office'])[1 + i % 3] || ' ' || i,
       (array['usa', 'china', 'office'])[1 + i % 3], 'preliminary', 'active',
       round((5000 + random() * 75000)::numeric, 2), round((5000 + random() * 75000)::numeric, 2),
       round((5000 + random() * 75000)::numeric * 12.3, 2), 12.3
  from (select i, timestamptz '2026-11-01 12:00+00' - random() * interval '730 days' as t
          from generate_series(1, :n_cotizaciones_otras) i) s;

set local session_replication_role = origin;
\timing off

-- Estadísticas justo tras sembrar (memoria: tras corridas revertidas las tablas quedan «vacías» y se planifica mal).
analyze public.dealer_vehicles;
analyze public.dealer_vehicle_images;
analyze public.quotes;

select count(*) as fichas,
       count(*) filter (where is_active) as activas,
       count(*) filter (where not is_active) as archivadas,
       count(distinct brand || model) as marcas_x_modelos,
       count(distinct dealer_name) as dealers,
       min(year) as anio_min, max(year) as anio_max,
       min(char_length(vin)) as vin_min, max(char_length(vin)) as vin_max,
       pg_size_pretty(pg_total_relation_size('public.dealer_vehicles')) as tamano_con_indices
  from public.dealer_vehicles;
select vehicle_type as tipo, count(*) filter (where is_active) as activas, count(*) filter (where not is_active) as archivadas,
       round(100.0 * count(*) / sum(count(*)) over (), 2) as pct
  from public.dealer_vehicles group by vehicle_type order by count(*) desc;
select count(*) as fotos,
       round(count(*)::numeric / (select count(*) from public.dealer_vehicles), 2) as fotos_por_ficha,
       pg_size_pretty(pg_total_relation_size('public.dealer_vehicle_images')) as tamano_con_indices
  from public.dealer_vehicle_images;
select count(*) as cotizaciones_dealer_con_ficha,
       count(distinct dealer_pair_id) as parejas,
       count(distinct dealer_vehicle_id) as fichas_con_cotizacion,
       (select count(*) from public.quotes) as cotizaciones_total
  from public.quotes where dealer_vehicle_id is not null;
-- Las parejas sembradas son válidas: 2 filas, un 20 y un 40, la misma ficha.
select count(*) as parejas_invalidas
  from (select dealer_pair_id from public.quotes where dealer_pair_id is not null and title like 'ZZ MED pareja %'
         group by dealer_pair_id
        having count(*) <> 2 or count(distinct dealer_container) <> 2 or count(distinct dealer_vehicle_id) <> 1) x;

-- Los insumos de las consultas (se eligen como postgres, antes de cambiar de rol).
select format('%L', created_at::text) as cur_mitad_at, format('%L', id::text) as cur_mitad_id
  from (select created_at, id from public.dealer_vehicles where is_active
         order by created_at desc, id desc offset (select count(*) / 2 from public.dealer_vehicles where is_active) limit 1) x \gset
select format('%L', created_at::text) as cur_final_at, format('%L', id::text) as cur_final_id
  from (select created_at, id from public.dealer_vehicles where is_active
         order by created_at desc, id desc offset (select count(*) - 12 from public.dealer_vehicles where is_active) limit 1) x \gset
select format('%L', created_at::text) as cur_arch_at, format('%L', id::text) as cur_arch_id
  from (select created_at, id from public.dealer_vehicles where not is_active
         order by created_at desc, id desc offset (select count(*) / 2 from public.dealer_vehicles where not is_active) limit 1) x \gset
select lower(substr(vin, 5, 9)) as vin_raro from public.dealer_vehicles where is_active order by md5(id::text) limit 1 \gset
select format('%L', id::text) as ficha_con_cotizaciones
  from public.dealer_vehicles d where is_active and exists (select 1 from public.quotes q where q.dealer_vehicle_id = d.id)
 order by md5(d.id::text) limit 1 \gset
select format('%L', id::text) as ficha_sin_cotizaciones
  from public.dealer_vehicles d where not exists (select 1 from public.quotes q where q.dealer_vehicle_id = d.id)
 order by md5(d.id::text) limit 1 \gset
select format('%L', substring(url from '/dealer/(.*)$')) as path_unico
  from public.dealer_vehicle_images where url not like '%compartida%' order by md5(id::text) limit 1 \gset
select format('%L', 'med/compartida-' || 0 || '.webp') as path_compartido \gset
-- El filtro de tipo: qué corrida es, y los insumos de cada tipo (cursores DENTRO del tipo, un VIN de una ficha de ese tipo).
select to_regprocedure('public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text)') is not null as tiene_rpc_tipo \gset
select to_regclass('public.idx_dealer_vehicles_type_active_order') is not null as tiene_idx_tipo \gset
select format('%L', created_at::text) as cur_raro_mitad_at, format('%L', id::text) as cur_raro_mitad_id
  from (select created_at, id from public.dealer_vehicles where is_active and vehicle_type = 'usa_chile'
         order by created_at desc, id desc offset (select count(*) / 2 from public.dealer_vehicles where is_active and vehicle_type = 'usa_chile') limit 1) x \gset
select format('%L', created_at::text) as cur_raro_final_at, format('%L', id::text) as cur_raro_final_id
  from (select created_at, id from public.dealer_vehicles where is_active and vehicle_type = 'usa_chile'
         order by created_at desc, id desc offset (select count(*) - 12 from public.dealer_vehicles where is_active and vehicle_type = 'usa_chile') limit 1) x \gset
select format('%L', created_at::text) as cur_comun_mitad_at, format('%L', id::text) as cur_comun_mitad_id
  from (select created_at, id from public.dealer_vehicles where is_active and vehicle_type = 'auto'
         order by created_at desc, id desc offset (select count(*) / 2 from public.dealer_vehicles where is_active and vehicle_type = 'auto') limit 1) x \gset
select format('%L', created_at::text) as cur_moto_mitad_at, format('%L', id::text) as cur_moto_mitad_id
  from (select created_at, id from public.dealer_vehicles where is_active and vehicle_type = 'moto'
         order by created_at desc, id desc offset (select count(*) / 2 from public.dealer_vehicles where is_active and vehicle_type = 'moto') limit 1) x \gset
select lower(substr(vin, 5, 9)) as vin_de_raro   from public.dealer_vehicles where is_active and vehicle_type = 'usa_chile' order by md5(id::text) limit 1 \gset
select lower(substr(vin, 5, 9)) as vin_de_comun  from public.dealer_vehicles where is_active and vehicle_type = 'auto' order by md5(id::text) limit 1 \gset
select (jsonb_agg(jsonb_build_object('id', id, 'vin', vin)))::text as muestra_rara
  from (select id, vin from public.dealer_vehicles where is_active and vehicle_type = 'usa_chile' order by md5(id::text) limit 500) s \gset
select set_config('med.vin', :'vin_raro', false) \gset
select set_config('med.vin_raro_tipo', :'vin_de_raro', false) \gset
select set_config('med.vin_comun_tipo', :'vin_de_comun', false) \gset
select set_config('med.cur_raro_final_at', :cur_raro_final_at, false) \gset
select set_config('med.cur_raro_final_id', :cur_raro_final_id, false) \gset
select set_config('med.cur_raro_mitad_at', :cur_raro_mitad_at, false) \gset
select set_config('med.cur_raro_mitad_id', :cur_raro_mitad_id, false) \gset
\echo === corrida: índice de tipo presente = :tiene_idx_tipo · la RPC con p_type presente = :tiene_rpc_tipo ===
select (jsonb_agg(jsonb_build_object('id', id, 'vin', vin)))::text as muestra
  from (select id, vin from public.dealer_vehicles where is_active order by md5(id::text) limit 500) s \gset

-- ── 2. Las consultas, como la RPC las manda ────────────────────────────────
-- Un constructor del SQL de UNA llamada con literales (el plan a medida): las dos ramas estáticas con v_act / v_arc
-- como constantes, el cursor como comparación de fila con centinelas, la portada como subconsulta del outer.
create function pg_temp.q_lista(p_act boolean, p_arc boolean, p_at text, p_id text, p_limit int, p_q text,
                                p_type text default null, p_or boolean default false) returns text
language sql as $f$
  select format($q$
    select s.id, s.title, s.brand, s.model, s.year, s.vehicle_type, s.dealer_price_new_usd, s.dealer_price_used_usd, s.dealer_price_at, s.dealer_name,
           s.is_active, s.created_at,
           (select i.url from public.dealer_vehicle_images i where i.dealer_vehicle_id = s.id order by i.sort_order, i.id limit 1) as cover_url
      from (
        (select d.* from public.dealer_vehicles d
          where %1$s and d.is_active %6$s %7$s and (d.created_at, d.id) < (%3$L::timestamptz, %4$L::uuid)
          order by d.created_at desc, d.id desc limit %5$s)
        union all
        (select d.* from public.dealer_vehicles d
          where %2$s and not d.is_active %6$s %7$s and (d.created_at, d.id) < (%3$L::timestamptz, %4$L::uuid)
          order by d.created_at desc, d.id desc limit %5$s)
      ) s
     order by s.created_at desc, s.id desc limit %5$s$q$,
    p_act::text, p_arc::text, coalesce(p_at, 'infinity'), coalesce(p_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'), p_limit,
    case when p_q is null then ''
         else format('and d.search_text like %L escape %L', '%' || p_q || '%', '\') end,
    -- El filtro de tipo. p_or = la forma EXACTA de la RPC, (v_type IS NULL OR d.vehicle_type = v_type) con el parámetro ya constante
    -- (plan a medida): el planificador la pliega. Sin p_or, el literal «d.vehicle_type = '…'» (o nada con NULL: la consulta de hoy).
    case when p_or then format('and (%1$L::text is null or d.vehicle_type = %1$L::text)', p_type)
         when p_type is null then ''
         else format('and d.vehicle_type = %L', p_type) end);
$f$;

-- El mismo SQL con parámetros: el plan que gobierna después de la quinta llamada. $1 act, $2 arc, $3 at, $4 id, $5 límite, $6 término.
prepare g_lista(boolean, boolean, timestamptz, uuid, integer) as
    select s.id, s.title, s.brand, s.model, s.year, s.vehicle_type, s.dealer_price_new_usd, s.dealer_price_used_usd, s.dealer_price_at, s.dealer_name,
           s.is_active, s.created_at,
           (select i.url from public.dealer_vehicle_images i where i.dealer_vehicle_id = s.id order by i.sort_order, i.id limit 1) as cover_url
      from (
        (select d.* from public.dealer_vehicles d
          where $1 and d.is_active and (d.created_at, d.id) < ($3, $4)
          order by d.created_at desc, d.id desc limit $5)
        union all
        (select d.* from public.dealer_vehicles d
          where $2 and not d.is_active and (d.created_at, d.id) < ($3, $4)
          order by d.created_at desc, d.id desc limit $5)
      ) s
     order by s.created_at desc, s.id desc limit $5;
prepare g_busca(boolean, boolean, timestamptz, uuid, integer, text) as
    select s.id, s.title, s.brand, s.model, s.year, s.vehicle_type, s.dealer_price_new_usd, s.dealer_price_used_usd, s.dealer_price_at, s.dealer_name,
           s.is_active, s.created_at,
           (select i.url from public.dealer_vehicle_images i where i.dealer_vehicle_id = s.id order by i.sort_order, i.id limit 1) as cover_url
      from (
        (select d.* from public.dealer_vehicles d
          where $1 and d.is_active and d.search_text like '%' || $6 || '%' escape '\'
            and (d.created_at, d.id) < ($3, $4)
          order by d.created_at desc, d.id desc limit $5)
        union all
        (select d.* from public.dealer_vehicles d
          where $2 and not d.is_active and d.search_text like '%' || $6 || '%' escape '\'
            and (d.created_at, d.id) < ($3, $4)
          order by d.created_at desc, d.id desc limit $5)
      ) s
     order by s.created_at desc, s.id desc limit $5;

-- Los genéricos con tipo (la forma de la RPC: el OR con el parámetro). $6 término, $7 tipo. Sólo para mostrar por qué la RPC lleva
-- plan_cache_mode = force_custom_plan: con un plan genérico el parámetro NO se pliega.
prepare g_lista_t(boolean, boolean, timestamptz, uuid, integer, text) as
    select s.id, s.title, s.brand, s.model, s.year, s.vehicle_type, s.dealer_price_new_usd, s.dealer_price_used_usd, s.dealer_price_at, s.dealer_name,
           s.is_active, s.created_at,
           (select i.url from public.dealer_vehicle_images i where i.dealer_vehicle_id = s.id order by i.sort_order, i.id limit 1) as cover_url
      from (
        (select d.* from public.dealer_vehicles d
          where $1 and d.is_active and ($6::text is null or d.vehicle_type = $6::text) and (d.created_at, d.id) < ($3, $4)
          order by d.created_at desc, d.id desc limit $5)
        union all
        (select d.* from public.dealer_vehicles d
          where $2 and not d.is_active and ($6::text is null or d.vehicle_type = $6::text) and (d.created_at, d.id) < ($3, $4)
          order by d.created_at desc, d.id desc limit $5)
      ) s
     order by s.created_at desc, s.id desc limit $5;
prepare g_busca_t(boolean, boolean, timestamptz, uuid, integer, text, text) as
    select s.id, s.title, s.brand, s.model, s.year, s.vehicle_type, s.dealer_price_new_usd, s.dealer_price_used_usd, s.dealer_price_at, s.dealer_name,
           s.is_active, s.created_at,
           (select i.url from public.dealer_vehicle_images i where i.dealer_vehicle_id = s.id order by i.sort_order, i.id limit 1) as cover_url
      from (
        (select d.* from public.dealer_vehicles d
          where $1 and d.is_active and d.search_text like '%' || $6 || '%' escape '\'
            and ($7::text is null or d.vehicle_type = $7::text) and (d.created_at, d.id) < ($3, $4)
          order by d.created_at desc, d.id desc limit $5)
        union all
        (select d.* from public.dealer_vehicles d
          where $2 and not d.is_active and d.search_text like '%' || $6 || '%' escape '\'
            and ($7::text is null or d.vehicle_type = $7::text) and (d.created_at, d.id) < ($3, $4)
          order by d.created_at desc, d.id desc limit $5)
      ) s
     order by s.created_at desc, s.id desc limit $5;

-- Cuántas filas y cuántos bytes viajan (octet_length del JSON de cada fila, como lo manda PostgREST) por una consulta.
create function pg_temp.bytes(consulta text) returns text
language plpgsql as $f$
declare n bigint; b bigint;
begin
  execute 'select count(*), coalesce(sum(octet_length(to_jsonb(r)::text)), 0) from (' || consulta || ') r' into n, b;
  return format('filas=%s bytes=%s bytes/fila=%s', n, b, round(b::numeric / nullif(n, 0), 0));
end
$f$;

-- Un renglón por consulta: nodos, índices, Seq Scan, filas quitadas por filtro y por recheck, filas leídas de
-- dealer_vehicles (devueltas por sus nodos de heap + quitadas), devueltas por la consulta, buffers y milisegundos.
-- Corre con los derechos de quien llama (authenticated), así que mide con RLS. Recorre el árbol a mano.
create function pg_temp.resumen(etiqueta text, consulta text) returns text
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
  select format('%s | nodos=%s | indices=%s | seq_scan=%s | quitadas=%s (recheck=%s) | leidas_fichas=%s | devueltas=%s | buffers=%s | ms=%s',
           rpad(etiqueta, 30),
           string_agg(distinct n ->> 'Node Type', ','),
           coalesce(string_agg(distinct n ->> 'Index Name', ','), '-'),
           coalesce(bool_or((n ->> 'Node Type') like '%Seq Scan%'), false),
           coalesce(sum((n ->> 'Rows Removed by Filter')::numeric), 0),
           coalesce(sum((n ->> 'Rows Removed by Index Recheck')::numeric), 0),
           coalesce(sum((n ->> 'Actual Rows')::numeric * (n ->> 'Actual Loops')::numeric
                        + coalesce((n ->> 'Rows Removed by Filter')::numeric, 0)
                        + coalesce((n ->> 'Rows Removed by Index Recheck')::numeric, 0))
                    filter (where n ->> 'Relation Name' = 'dealer_vehicles'
                              and (n ->> 'Node Type') in ('Index Scan', 'Index Only Scan', 'Seq Scan', 'Bitmap Heap Scan')), 0),
           j #>> '{0,Plan,Actual Rows}',
           (j #>> '{0,Plan,Shared Hit Blocks}')::int + (j #>> '{0,Plan,Shared Read Blocks}')::int,
           round((j #>> '{0,Execution Time}')::numeric, 1))
    into r
    from nodos;
  return r;
end
$f$;

-- Recorre TODA la lista con el cursor que devuelve la fila anterior (el created_at pasa por texto, como viaja por PostgREST).
create function pg_temp.pagina_entera(p_status text, p_limit int) returns text
language plpgsql as $f$
declare
  v_at timestamptz; v_id uuid; v_ids uuid[] := '{}'; v_pages int := 0; v_n int; r record; v_t0 timestamptz := clock_timestamp();
begin
  loop
    v_n := 0;
    for r in select * from public.search_dealer_vehicles(null, p_status, v_at, v_id, p_limit) loop
      v_n := v_n + 1; v_ids := v_ids || r.id; v_at := (r.created_at::text)::timestamptz; v_id := r.id;
    end loop;
    v_pages := v_pages + 1;
    exit when v_n = 0 or v_pages > 100000;
  end loop;
  return format('filas=%s distintas=%s páginas=%s (la última, vacía) ms=%s', cardinality(v_ids),
                (select count(distinct x) from unnest(v_ids) x), v_pages,
                round(extract(epoch from clock_timestamp() - v_t0) * 1000));
end
$f$;

-- El SQL de los planes completos de abajo (se arma antes de cambiar de rol).
select pg_temp.q_lista(true, false, null, null, 12, null) as q_j1 \gset
select pg_temp.q_lista(true, false, :cur_mitad_at, :cur_mitad_id, 12, null) as q_j2 \gset
select pg_temp.q_lista(true, false, null, null, 12, 'toyota') as q_j3 \gset
select pg_temp.q_lista(true, false, null, null, 12, :'vin_raro') as q_j4 \gset

-- Se mide como un asesor (RLS aplicada), no como postgres.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}', true);
set local statement_timeout = 0;

\t on
\echo
\echo --- A. LISTA sin término · plan a medida (literales) · «leidas_fichas» tiene que ser ≈ «devueltas», quitadas = 0
select pg_temp.resumen('A1 activas · página 1',        pg_temp.q_lista(true,  false, null, null, 12, null));
select pg_temp.resumen('A2 activas · mitad',           pg_temp.q_lista(true,  false, :cur_mitad_at, :cur_mitad_id, 12, null));
select pg_temp.resumen('A3 activas · última página',   pg_temp.q_lista(true,  false, :cur_final_at, :cur_final_id, 12, null));
select pg_temp.resumen('A4 archivadas · página 1',     pg_temp.q_lista(false, true,  null, null, 12, null));
select pg_temp.resumen('A5 archivadas · mitad',        pg_temp.q_lista(false, true,  :cur_arch_at, :cur_arch_id, 12, null));
select pg_temp.resumen('A6 todas · página 1',          pg_temp.q_lista(true,  true,  null, null, 12, null));
select pg_temp.resumen('A7 activas · página 1 (de 50)', pg_temp.q_lista(true,  false, null, null, 50, null));

\echo
\echo --- B. LISTA sin término · plan GENÉRICO (force_generic_plan: el de después de la quinta llamada)
set local plan_cache_mode = force_generic_plan;
select pg_temp.resumen('B1 activas · página 1',        'execute g_lista(true,  false, ''infinity'', ''ffffffff-ffff-ffff-ffff-ffffffffffff'', 12)');
select pg_temp.resumen('B2 activas · mitad',           format('execute g_lista(true, false, %L, %L, 12)', :cur_mitad_at, :cur_mitad_id));
select pg_temp.resumen('B3 activas · última página',   format('execute g_lista(true, false, %L, %L, 12)', :cur_final_at, :cur_final_id));
select pg_temp.resumen('B4 archivadas · página 1',     'execute g_lista(false, true, ''infinity'', ''ffffffff-ffff-ffff-ffff-ffffffffffff'', 12)');
select pg_temp.resumen('B5 archivadas · mitad',        format('execute g_lista(false, true, %L, %L, 12)', :cur_arch_at, :cur_arch_id));
select pg_temp.resumen('B6 todas · página 1',          'execute g_lista(true, true, ''infinity'', ''ffffffff-ffff-ffff-ffff-ffffffffffff'', 12)');
reset plan_cache_mode;

\echo
\echo --- C. BÚSQUEDA · plan a medida: VIN parcial (raro), «toyota» (común), «toyota corolla» (medio), ausente
select pg_temp.resumen('C1 VIN parcial · activas',     pg_temp.q_lista(true,  false, null, null, 12, :'vin_raro'));
select pg_temp.resumen('C2 «toyota» · activas p1',     pg_temp.q_lista(true,  false, null, null, 12, 'toyota'));
select pg_temp.resumen('C3 «toyota» · activas mitad',  pg_temp.q_lista(true,  false, :cur_mitad_at, :cur_mitad_id, 12, 'toyota'));
select pg_temp.resumen('C4 «toyota corolla» · activas', pg_temp.q_lista(true,  false, null, null, 12, 'toyota corolla'));
select pg_temp.resumen('C5 ausente «zzzzzz»',          pg_temp.q_lista(true,  false, null, null, 12, 'zzzzzz'));
select pg_temp.resumen('C6 «toyota» · archivadas',     pg_temp.q_lista(false, true,  null, null, 12, 'toyota'));
select pg_temp.resumen('C7 «toyota» · todas',          pg_temp.q_lista(true,  true,  null, null, 12, 'toyota'));

\echo
\echo --- D. BÚSQUEDA · plan GENÉRICO
set local plan_cache_mode = force_generic_plan;
select pg_temp.resumen('D1 VIN parcial · activas',     format('execute g_busca(true, false, ''infinity'', ''ffffffff-ffff-ffff-ffff-ffffffffffff'', 12, %L)', :'vin_raro'));
select pg_temp.resumen('D2 «toyota» · activas p1',     'execute g_busca(true, false, ''infinity'', ''ffffffff-ffff-ffff-ffff-ffffffffffff'', 12, ''toyota'')');
select pg_temp.resumen('D3 «toyota» · activas mitad',  format('execute g_busca(true, false, %L, %L, 12, ''toyota'')', :cur_mitad_at, :cur_mitad_id));
select pg_temp.resumen('D4 «toyota corolla» · activas', 'execute g_busca(true, false, ''infinity'', ''ffffffff-ffff-ffff-ffff-ffffffffffff'', 12, ''toyota corolla'')');
select pg_temp.resumen('D5 ausente «zzzzzz»',          'execute g_busca(true, false, ''infinity'', ''ffffffff-ffff-ffff-ffff-ffffffffffff'', 12, ''zzzzzz'')');
select pg_temp.resumen('D6 «toyota» · archivadas',     'execute g_busca(false, true, ''infinity'', ''ffffffff-ffff-ffff-ffff-ffffffffffff'', 12, ''toyota'')');
reset plan_cache_mode;

\echo
\echo --- T. FILTRO POR TIPO · plan a medida · raro = usa_chile (~0,2 %), medio = moto (~25 %), común = auto (~70 %) · índice de tipo: :tiene_idx_tipo
\echo ---    Lo que se busca: Index Scan sin Seq Scan, quitadas = 0 y filas leídas ≈ devueltas. Un tipo raro con la lista sin término es el caso
\echo ---    de riesgo: con sólo (created_at, id) el cursor recorre las fichas de otros tipos y las descarta (quitadas >> 0).
select pg_temp.resumen('T1 RARO · lista · p1',          pg_temp.q_lista(true,  false, null, null, 12, null, 'usa_chile'));
select pg_temp.resumen('T2 RARO · lista · mitad',       pg_temp.q_lista(true,  false, :cur_raro_mitad_at, :cur_raro_mitad_id, 12, null, 'usa_chile'));
select pg_temp.resumen('T3 RARO · lista · casi final',  pg_temp.q_lista(true,  false, :cur_raro_final_at, :cur_raro_final_id, 12, null, 'usa_chile'));
select pg_temp.resumen('T4 RARO · archivadas · p1',     pg_temp.q_lista(false, true,  null, null, 12, null, 'usa_chile'));
select pg_temp.resumen('T5 RARO · todas · p1',          pg_temp.q_lista(true,  true,  null, null, 12, null, 'usa_chile'));
select pg_temp.resumen('T6 MEDIO moto · lista · p1',    pg_temp.q_lista(true,  false, null, null, 12, null, 'moto'));
select pg_temp.resumen('T7 MEDIO moto · lista · mitad', pg_temp.q_lista(true,  false, :cur_moto_mitad_at, :cur_moto_mitad_id, 12, null, 'moto'));
select pg_temp.resumen('T8 COMÚN · lista · p1',         pg_temp.q_lista(true,  false, null, null, 12, null, 'auto'));
select pg_temp.resumen('T9 COMÚN · lista · mitad',      pg_temp.q_lista(true,  false, :cur_comun_mitad_at, :cur_comun_mitad_id, 12, null, 'auto'));
select pg_temp.resumen('T10 COMÚN · archivadas · p1',   pg_temp.q_lista(false, true,  null, null, 12, null, 'auto'));
\echo ---    con término (trigrama):
select pg_temp.resumen('T11 RARO + «toyota» (común) p1',     pg_temp.q_lista(true, false, null, null, 12, 'toyota', 'usa_chile'));
select pg_temp.resumen('T12 RARO + «toyota» · mitad',        pg_temp.q_lista(true, false, :cur_raro_mitad_at, :cur_raro_mitad_id, 12, 'toyota', 'usa_chile'));
select pg_temp.resumen('T13 RARO + «toyota corolla» p1',     pg_temp.q_lista(true, false, null, null, 12, 'toyota corolla', 'usa_chile'));
select pg_temp.resumen('T14 RARO + VIN parcial de uno',      pg_temp.q_lista(true, false, null, null, 12, :'vin_de_raro', 'usa_chile'));
select pg_temp.resumen('T15 RARO + VIN de un auto (0)',      pg_temp.q_lista(true, false, null, null, 12, :'vin_de_comun', 'usa_chile'));
select pg_temp.resumen('T16 RARO + ausente «zzzzzz»',        pg_temp.q_lista(true, false, null, null, 12, 'zzzzzz', 'usa_chile'));
select pg_temp.resumen('T17 RARO + «toyota» · archivadas',   pg_temp.q_lista(false, true, null, null, 12, 'toyota', 'usa_chile'));
select pg_temp.resumen('T18 COMÚN + «toyota» p1',            pg_temp.q_lista(true, false, null, null, 12, 'toyota', 'auto'));
select pg_temp.resumen('T19 COMÚN + «toyota» · mitad',       pg_temp.q_lista(true, false, :cur_comun_mitad_at, :cur_comun_mitad_id, 12, 'toyota', 'auto'));
select pg_temp.resumen('T20 COMÚN + VIN parcial de uno',     pg_temp.q_lista(true, false, null, null, 12, :'vin_de_comun', 'auto'));
select pg_temp.resumen('T21 COMÚN + VIN de una usa_chile (0)', pg_temp.q_lista(true, false, null, null, 12, :'vin_de_raro', 'auto'));
select pg_temp.resumen('T22 COMÚN + ausente «zzzzzz»',       pg_temp.q_lista(true, false, null, null, 12, 'zzzzzz', 'auto'));
select pg_temp.resumen('T23 MEDIO moto + «toyota» p1',       pg_temp.q_lista(true, false, null, null, 12, 'toyota', 'moto'));

\echo
\echo --- N. La forma EXACTA de la RPC, (v_type IS NULL OR d.vehicle_type = v_type): con NULL tiene que dar el plan de A (sin filtro) y con un tipo el de T
select pg_temp.resumen('N1 NULL · lista p1 (= A1)',        pg_temp.q_lista(true, false, null, null, 12, null, null, true));
select pg_temp.resumen('N2 NULL · lista mitad (= A2)',     pg_temp.q_lista(true, false, :cur_mitad_at, :cur_mitad_id, 12, null, null, true));
select pg_temp.resumen('N3 NULL + «toyota» p1 (= C2)',     pg_temp.q_lista(true, false, null, null, 12, 'toyota', null, true));
select pg_temp.resumen('N4 usa_chile · lista p1 (= T1)',   pg_temp.q_lista(true, false, null, null, 12, null, 'usa_chile', true));
select pg_temp.resumen('N5 usa_chile + «toyota» (= T11)',  pg_temp.q_lista(true, false, null, null, 12, 'toyota', 'usa_chile', true));

\echo
\echo --- TG. Plan GENÉRICO con tipo (por qué la RPC lleva force_custom_plan): el OR con el parámetro no se pliega
set local plan_cache_mode = force_generic_plan;
select pg_temp.resumen('TG1 RARO · lista p1 (genérico)',     'execute g_lista_t(true, false, ''infinity'', ''ffffffff-ffff-ffff-ffff-ffffffffffff'', 12, ''usa_chile'')');
select pg_temp.resumen('TG2 NULL · lista p1 (genérico)',     'execute g_lista_t(true, false, ''infinity'', ''ffffffff-ffff-ffff-ffff-ffffffffffff'', 12, null)');
select pg_temp.resumen('TG3 RARO + «toyota» (genérico)',     'execute g_busca_t(true, false, ''infinity'', ''ffffffff-ffff-ffff-ffff-ffffffffffff'', 12, ''toyota'', ''usa_chile'')');
reset plan_cache_mode;

\echo
\echo --- TB. Bytes que viajan (octet_length del JSON de las filas)
select 'TB1 RARO p1 (12)         ' || pg_temp.bytes(pg_temp.q_lista(true, false, null, null, 12, null, 'usa_chile'));
select 'TB2 COMÚN p1 (12)        ' || pg_temp.bytes(pg_temp.q_lista(true, false, null, null, 12, null, 'auto'));
select 'TB3 COMÚN p1 (50, tope)  ' || pg_temp.bytes(pg_temp.q_lista(true, false, null, null, 50, null, 'auto'));
select 'TB4 RARO + «toyota» (12) ' || pg_temp.bytes(pg_temp.q_lista(true, false, null, null, 12, 'toyota', 'usa_chile'));
select 'TB5 sin tipo p1 (12)     ' || pg_temp.bytes(pg_temp.q_lista(true, false, null, null, 12, null));

\echo
\echo --- M. LA RPC ENTERA, llamadas seguidas en la MISMA sesión (el caso real: PostgREST reusa la conexión).
\echo ---    Una función plpgsql planifica a medida las primeras 5 veces y desde la 6.ª puede pasar al plan genérico.
\echo ---    Cada renglón son los ms de 12 llamadas seguidas; si la 6.ª en adelante se dispara, el genérico es el malo.
\t off
do $$
declare
  i int; t0 timestamptz; n int; r text; v_vin text := current_setting('med.vin');
begin
  r := ''; for i in 1..12 loop t0 := clock_timestamp(); select count(*) into n from public.search_dealer_vehicles(v_vin, 'active', null, null, 12);
    r := r || round(extract(epoch from clock_timestamp() - t0) * 1000, 1) || ' '; end loop;
  raise notice 'M1 VIN parcial (término raro)    ms por llamada: %', r;
  r := ''; for i in 1..12 loop t0 := clock_timestamp(); select count(*) into n from public.search_dealer_vehicles('zzzzzz', 'active', null, null, 12);
    r := r || round(extract(epoch from clock_timestamp() - t0) * 1000, 1) || ' '; end loop;
  raise notice 'M2 término ausente               ms por llamada: %', r;
  r := ''; for i in 1..12 loop t0 := clock_timestamp(); select count(*) into n from public.search_dealer_vehicles('toyota', 'active', null, null, 12);
    r := r || round(extract(epoch from clock_timestamp() - t0) * 1000, 1) || ' '; end loop;
  raise notice 'M3 «toyota» (término común)      ms por llamada: %', r;
  r := ''; for i in 1..12 loop t0 := clock_timestamp(); select count(*) into n from public.search_dealer_vehicles(null, 'active', null, null, 12);
    r := r || round(extract(epoch from clock_timestamp() - t0) * 1000, 1) || ' '; end loop;
  raise notice 'M4 la lista, página 1            ms por llamada: %', r;
  r := ''; for i in 1..12 loop t0 := clock_timestamp(); select count(*) into n from public.search_dealer_vehicles(v_vin, 'archived', null, null, 12);
    r := r || round(extract(epoch from clock_timestamp() - t0) * 1000, 1) || ' '; end loop;
  raise notice 'M5 VIN parcial en archivadas     ms por llamada: %', r;
end
$$;
\t on

\echo
\echo --- E. ANTES: la forma de China (.or(ilike) sin índice trigram) sobre las mismas filas — lo que el GIN evita
select pg_temp.resumen('E1 ilike «toyota» p1', $q$select * from public.dealer_vehicles d
   where d.is_active and (d.title ilike '%toyota%' or d.brand ilike '%toyota%' or d.model ilike '%toyota%')
   order by d.created_at desc limit 12$q$);
select pg_temp.resumen('E2 ilike VIN parcial', format($q$select * from public.dealer_vehicles d
   where d.is_active and (d.title ilike %1$L or d.brand ilike %1$L or d.model ilike %1$L or d.vin ilike %1$L)
   order by d.created_at desc limit 12$q$, '%' || :'vin_raro' || '%'));
select pg_temp.resumen('E3 ilike ausente',     $q$select * from public.dealer_vehicles d
   where d.is_active and (d.title ilike '%zzzzzz%' or d.brand ilike '%zzzzzz%' or d.model ilike '%zzzzzz%')
   order by d.created_at desc limit 12$q$);
select pg_temp.resumen('E4 count exacto ilike «toyota»', $q$select count(*) from public.dealer_vehicles d
   where d.is_active and (d.title ilike '%toyota%' or d.brand ilike '%toyota%' or d.model ilike '%toyota%')$q$);

\echo
\echo --- F. La pestaña «Cotizaciones» de una ficha, la FK RESTRICT y el refcount
-- Una ficha con cotizaciones: el orden de /cotizaciones, página de 10 (Index Scan sobre quotes_dealer_vehicle_idx, sin Sort).
select pg_temp.resumen('F1 pestaña de la ficha', format($q$select q.id, q.title, q.created_at, q.dealer_pair_id, q.dealer_container
   from public.quotes q where q.dealer_vehicle_id = %L
   order by q.created_at desc, q.dealer_pair_id desc nulls last, q.dealer_container, q.id desc limit 10$q$, :ficha_con_cotizaciones));
-- El chequeo de la FK RESTRICT al borrar (lo que hace el trigger de RI): una búsqueda por la misma columna.
select pg_temp.resumen('F2 chequeo FK (RI)', format('select 1 from only public.quotes x where x.dealer_vehicle_id = %L for key share of x', :ficha_sin_cotizaciones));
-- La cascada de las fotos de una ficha al borrarla.
select pg_temp.resumen('F3 fotos de una ficha', format('select * from public.dealer_vehicle_images i where i.dealer_vehicle_id = %L', :ficha_sin_cotizaciones));
-- El refcount por path: la expresión del WHERE es la del índice.
select pg_temp.resumen('F4 refcount (path único)', format($q$select count(*) from public.dealer_vehicle_images
   where public.storage_path_from_public_url('dealer', url) = %L$q$, :path_unico));
select pg_temp.resumen('F5 refcount (compartido)', format($q$select count(*) from public.dealer_vehicle_images
   where public.storage_path_from_public_url('dealer', url) = %L$q$, :path_compartido));
select 'F6 storage_object_refcount(path único)  = ' || public.storage_object_refcount('dealer', :path_unico);
select 'F7 storage_object_refcount(compartido) = ' || public.storage_object_refcount('dealer', :path_compartido);

\echo
\echo --- G. Bytes que viajan por página (octet_length del JSON de las filas que devuelve la RPC)
select 'G1 página de 12 (activas)   filas=' || count(*) || ' bytes=' || coalesce(sum(octet_length(to_jsonb(r)::text)), 0)
         || ' bytes/fila=' || round(coalesce(sum(octet_length(to_jsonb(r)::text)), 0)::numeric / nullif(count(*), 0), 0)
  from public.search_dealer_vehicles(null, 'active', null, null, 12) r;
select 'G2 página de 50 (el tope)   filas=' || count(*) || ' bytes=' || coalesce(sum(octet_length(to_jsonb(r)::text)), 0)
  from public.search_dealer_vehicles(null, 'active', null, null, 50) r;
select 'G3 búsqueda «toyota» de 12  filas=' || count(*) || ' bytes=' || coalesce(sum(octet_length(to_jsonb(r)::text)), 0)
  from public.search_dealer_vehicles('toyota', 'active', null, null, 12) r;
select 'G4 una ficha entera (to_jsonb(d.*)) bytes=' || octet_length(to_jsonb(d)::text)
  from public.dealer_vehicles d order by d.created_at desc limit 1;

\echo
\echo --- H. Qué encuentra la búsqueda: de 500 fichas activas que EXISTEN, cuántas aparecen buscando un trozo de su VIN
with muestra as (select (m ->> 'id')::uuid as id, m ->> 'vin' as vin from jsonb_array_elements(:'muestra'::jsonb) m)
select 'H1 por VIN parcial (9 caracteres)   encontradas ' ||
       count(*) filter (where exists (select 1 from public.search_dealer_vehicles(substr(vin, 5, 9), 'active', null, null, 12) r where r.id = m.id))
       || ' de ' || count(*)
  from muestra m;
with muestra as (select (m ->> 'id')::uuid as id, m ->> 'vin' as vin from jsonb_array_elements(:'muestra'::jsonb) m)
select 'H2 por VIN completo (17 caracteres) encontradas ' ||
       count(*) filter (where exists (select 1 from public.search_dealer_vehicles(vin, 'active', null, null, 12) r where r.id = m.id))
       || ' de ' || count(*)
  from muestra m;
-- Las más viejas que la 1000.ª: que la búsqueda no se quede con «lo que entra» (escala.md §2).
with muestra as (select (m ->> 'id')::uuid as id, m ->> 'vin' as vin from jsonb_array_elements(:'muestra'::jsonb) m limit 100),
     rangos as (select m.id, m.vin, (select count(*) from public.dealer_vehicles d where d.is_active and (d.created_at, d.id) >= (x.created_at, x.id)) as rk
                  from muestra m join public.dealer_vehicles x on x.id = m.id)
select 'H3 las de la muestra (100) con posición > 1000 en la lista: ' || count(*) filter (where rk > 1000) || ' · encontradas por VIN parcial '
       || count(*) filter (where rk > 1000 and exists (select 1 from public.search_dealer_vehicles(substr(vin, 5, 9), 'active', null, null, 12) r where r.id = rangos.id))
  from rangos;
select 'H4 el piso: «to» (2 letras) devuelve filas = ' || count(*) from public.search_dealer_vehicles('to', 'active', null, null, 12);

\echo
\echo --- I. Las páginas completas por cursor (sin repetir ni saltar), a :fichas fichas
select 'I1 activas de a 50:   ' || pg_temp.pagina_entera('active', 50);
select 'I2 activas de a 12:   ' || pg_temp.pagina_entera('active', 12);
select 'I3 archivadas de a 50: ' || pg_temp.pagina_entera('archived', 50);
select 'I4 todas de a 50:     ' || pg_temp.pagina_entera('all', 50);
\t off

\if :tiene_rpc_tipo
\echo
\echo --- TR. LA RPC ENTERA con p_type (sólo si la migración está aplicada): resultado, 12 llamadas seguidas, páginas completas y qué encuentra
\t off
do $$
declare
  i int; t0 timestamptz; n int; r text; v_raro text := current_setting('med.vin_raro_tipo'); v_comun text := current_setting('med.vin_comun_tipo');
  v_fat timestamptz := current_setting('med.cur_raro_final_at')::timestamptz; v_fid uuid := current_setting('med.cur_raro_final_id')::uuid;
begin
  r := ''; for i in 1..12 loop t0 := clock_timestamp(); select count(*) into n from public.search_dealer_vehicles(null, 'active', null, null, 12, 'usa_chile');
    r := r || round(extract(epoch from clock_timestamp() - t0) * 1000, 1) || ' '; end loop;
  raise notice 'MT1 RARO · lista p1                ms por llamada: %', r;
  r := ''; for i in 1..12 loop t0 := clock_timestamp(); select count(*) into n from public.search_dealer_vehicles(null, 'active', v_fat, v_fid, 12, 'usa_chile');
    r := r || round(extract(epoch from clock_timestamp() - t0) * 1000, 1) || ' '; end loop;
  raise notice 'MT2 RARO · página profunda (cursor) ms por llamada: %', r;
  r := ''; for i in 1..12 loop t0 := clock_timestamp(); select count(*) into n from public.search_dealer_vehicles('toyota', 'active', null, null, 12, 'usa_chile');
    r := r || round(extract(epoch from clock_timestamp() - t0) * 1000, 1) || ' '; end loop;
  raise notice 'MT3 RARO + «toyota»                ms por llamada: %', r;
  r := ''; for i in 1..12 loop t0 := clock_timestamp(); select count(*) into n from public.search_dealer_vehicles(v_raro, 'active', null, null, 12, 'usa_chile');
    r := r || round(extract(epoch from clock_timestamp() - t0) * 1000, 1) || ' '; end loop;
  raise notice 'MT4 RARO + VIN parcial de uno      ms por llamada: %', r;
  r := ''; for i in 1..12 loop t0 := clock_timestamp(); select count(*) into n from public.search_dealer_vehicles(v_raro, 'active', null, null, 12, 'auto');
    r := r || round(extract(epoch from clock_timestamp() - t0) * 1000, 1) || ' '; end loop;
  raise notice 'MT5 COMÚN + VIN de una usa_chile   ms por llamada: %', r;
  r := ''; for i in 1..12 loop t0 := clock_timestamp(); select count(*) into n from public.search_dealer_vehicles(null, 'active', null, null, 12, 'auto');
    r := r || round(extract(epoch from clock_timestamp() - t0) * 1000, 1) || ' '; end loop;
  raise notice 'MT6 COMÚN · lista p1               ms por llamada: %', r;
  r := ''; for i in 1..12 loop t0 := clock_timestamp(); select count(*) into n from public.search_dealer_vehicles('toyota', 'active', null, null, 12, 'auto');
    r := r || round(extract(epoch from clock_timestamp() - t0) * 1000, 1) || ' '; end loop;
  raise notice 'MT7 COMÚN + «toyota»               ms por llamada: %', r;
  r := ''; for i in 1..12 loop t0 := clock_timestamp(); select count(*) into n from public.search_dealer_vehicles(null, 'active', null, null, 12, null);
    r := r || round(extract(epoch from clock_timestamp() - t0) * 1000, 1) || ' '; end loop;
  raise notice 'MT8 NULL · lista p1 (= M4)         ms por llamada: %', r;
end
$$;
\t on

\echo
\echo --- TR1. Bytes por la RPC
select 'TR1a RARO p1 (12)   filas=' || count(*) || ' bytes=' || coalesce(sum(octet_length(to_jsonb(r)::text)), 0)
  from public.search_dealer_vehicles(null, 'active', null, null, 12, 'usa_chile') r;
select 'TR1b COMÚN p1 (50)  filas=' || count(*) || ' bytes=' || coalesce(sum(octet_length(to_jsonb(r)::text)), 0)
  from public.search_dealer_vehicles(null, 'active', null, null, 50, 'auto') r;

\echo
\echo --- TR2. Las páginas completas de un tipo por cursor: filas = las de la tabla (el elemento 1001 de un tipo común aparece, nada se trunca)
create function pg_temp.pagina_entera_t(p_status text, p_limit int, p_type text) returns text
language plpgsql as $f$
declare
  v_at timestamptz; v_id uuid; v_ids uuid[] := '{}'; v_pages int := 0; v_n int; r record; v_t0 timestamptz := clock_timestamp();
begin
  loop
    v_n := 0;
    for r in select * from public.search_dealer_vehicles(null, p_status, v_at, v_id, p_limit, p_type) loop
      v_n := v_n + 1; v_ids := v_ids || r.id; v_at := (r.created_at::text)::timestamptz; v_id := r.id;
    end loop;
    v_pages := v_pages + 1;
    exit when v_n = 0 or v_pages > 100000;
  end loop;
  return format('filas=%s distintas=%s páginas=%s ms=%s', cardinality(v_ids), (select count(distinct x) from unnest(v_ids) x), v_pages,
                round(extract(epoch from clock_timestamp() - v_t0) * 1000));
end
$f$;
select 'TR2a usa_chile activas de a 12: ' || pg_temp.pagina_entera_t('active', 12, 'usa_chile')
       || ' · en la tabla: ' || (select count(*) from public.dealer_vehicles where is_active and vehicle_type = 'usa_chile');
select 'TR2b auto activas de a 50:      ' || pg_temp.pagina_entera_t('active', 50, 'auto')
       || ' · en la tabla: ' || (select count(*) from public.dealer_vehicles where is_active and vehicle_type = 'auto');
select 'TR2c moto todas de a 50:        ' || pg_temp.pagina_entera_t('all', 50, 'moto')
       || ' · en la tabla: ' || (select count(*) from public.dealer_vehicles where vehicle_type = 'moto');

\echo
\echo --- TR3. Qué encuentra: de las fichas usa_chile activas que EXISTEN (hasta 500), cuántas aparecen por VIN parcial con su tipo, y con otro tipo (0 esperado)
with muestra as (select (m ->> 'id')::uuid as id, m ->> 'vin' as vin from jsonb_array_elements(:'muestra_rara'::jsonb) m)
select 'TR3a con p_type = usa_chile  encontradas ' ||
       count(*) filter (where exists (select 1 from public.search_dealer_vehicles(substr(vin, 5, 9), 'active', null, null, 12, 'usa_chile') r where r.id = m.id))
       || ' de ' || count(*)
  from muestra m;
with muestra as (select (m ->> 'id')::uuid as id, m ->> 'vin' as vin from jsonb_array_elements(:'muestra_rara'::jsonb) m)
select 'TR3b con p_type = auto       encontradas ' ||
       count(*) filter (where exists (select 1 from public.search_dealer_vehicles(substr(vin, 5, 9), 'active', null, null, 12, 'auto') r where r.id = m.id))
       || ' de ' || count(*) || ' (0 esperado: no son autos)'
  from muestra m;
\endif

-- ── 3. Planes completos de las consultas clave ──────────────────────────────
\echo
\echo === J. planes completos
\echo --- J1 LISTA · activas · página 1 (a medida)
explain (analyze, buffers, costs off, summary off) :q_j1;
\echo --- J2 LISTA · activas · mitad (a medida)
explain (analyze, buffers, costs off, summary off) :q_j2;
\echo --- J3 BÚSQUEDA «toyota» · activas · p1 (a medida)
explain (analyze, buffers, costs off, summary off) :q_j3;
\echo --- J4 BÚSQUEDA VIN parcial (a medida)
explain (analyze, buffers, costs off, summary off) :q_j4;
set local plan_cache_mode = force_generic_plan;
\echo --- J5 LISTA · activas · mitad (GENÉRICO)
explain (analyze, buffers, costs off, summary off) execute g_lista(true, false, :cur_mitad_at, :cur_mitad_id, 12);
\echo --- J6 BÚSQUEDA «toyota» · activas · p1 (GENÉRICO)
explain (analyze, buffers, costs off, summary off) execute g_busca(true, false, 'infinity', 'ffffffff-ffff-ffff-ffff-ffffffffffff', 12, 'toyota');
reset plan_cache_mode;

\echo
\echo --- K. La llamada a la RPC entera, medida de punta a punta (la segunda llamada de la sesión; la primera planifica)
select count(*) from public.search_dealer_vehicles(null, 'active', null, null, 12) \g /dev/null
explain (analyze, buffers, summary on) select * from public.search_dealer_vehicles(null, 'active', null, null, 12);
select count(*) from public.search_dealer_vehicles('toyota', 'active', null, null, 12) \g /dev/null
explain (analyze, buffers, summary on) select * from public.search_dealer_vehicles('toyota', 'active', null, null, 12);

-- ── 4. Las escrituras, AL FINAL (en un script en ROLLBACK, las versiones muertas quedan en el índice y un Index Only Scan visita el heap) ──
reset role;
\echo
\echo --- L. Borrar una ficha SIN cotizaciones (el trigger de RI y la cascada de las fotos) y CON cotizaciones (23503)
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'dueno', 'role', 'authenticated')::text, true);
explain (analyze, buffers, summary on) delete from public.dealer_vehicles where id = :ficha_sin_cotizaciones;
\echo L2 borrar una ficha CON cotizaciones (tiene que fallar con 23503 y la ficha seguir):
\set ON_ERROR_STOP off
savepoint l2;
delete from public.dealer_vehicles where id = :ficha_con_cotizaciones;
rollback to savepoint l2;
\set ON_ERROR_STOP on
reset role;

rollback;
\echo
\echo === listo: ROLLBACK ===
