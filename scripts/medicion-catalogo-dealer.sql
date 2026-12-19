-- =============================================================================
-- Medición del catálogo de vehículos dealer a escala (`docs/DECISIONES.md` › «Compra dealer USA»;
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
--   FILTROS DE FICHA (secciones FN, FI, FC, FS, FB, FA, FF, FR, FM, FG, FX; migración 20261105138000): la forma EXACTA de la RPC con
--   los parámetros ya constantes. FN = todo NULL (tiene que dar el plan de A / C). FI = cada filtro solo con un valor común, uno raro y,
--   en marca y año, uno intermedio (el peor caso: con varios valores o un rango ningún índice da el orden y el planificador elige entre
--   el orden + filtro y el índice del filtro + top-N). FC / FS = combinaciones, con y sin término. FA = cómo saldrían las opciones sin
--   facetas (las 2000 recientes de China, que pierden lo que sólo tienen las fichas viejas, y un DISTINCT de toda la tabla). FF / FR /
--   FM / FG sólo con la migración: las facetas por saltos, la RPC entera paginando un filtro, qué encuentra, 12 llamadas seguidas y las
--   guardas. Se corre DOS veces: sin la migración (`tiene_idx_filtros` = f: los recorridos sin índice, y FX, lo que tarda crearlos) y con
--   ella.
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

-- La forma de las columnas que filtra el panel (los filtros de ficha, 20261105138000), no un ciclo `i % n`: cada valor sale de un
-- hash propio, así marca, año, millas, precio, dealer y color no quedan atados entre sí ni a la paridad de i.
--   · 40 marcas con Zipf (s = 0,8): Toyota ~17 %, la 20.ª ~1,5 %, la 40.ª ~0,9 %. Fuera de la distribución, «Lotus» (la marca RARA:
--     3 fichas repartidas en el tiempo) y «Lada» (sólo las 3 fichas MÁS VIEJAS de todas: la que pierde una faceta que lee «las
--     últimas N»). De 3 a 12 modelos por marca, sesgados al primero; Toyota con nombres reales (Corolla, su primero) y «Supra» rara.
--   · ~300 dealers con Zipf (s = 0,9), cada uno con UNA ubicación «Ciudad, ST» (unas 60); «Dealer Raro Autos» en «Anchorage, AK», 3.
--   · 14 colores con Zipf (s = 1); «Turquesa» rara (3) y «Burdeos» sólo en las 3 más viejas; 8 % sin color.
--   · Años 2011-2026 sesgados a lo reciente, 3 % de 1985-2009, 5 % sin año. Millas: 15 % en 0, 10 % sin dato, cola hasta 300.000.
--     Precio nuevo en el 85 % (15-120 mil, 1 % de cola de 150-400 mil); usado en el 25 % (5-65 mil).
-- VIN de 17 caracteres; una de cada tres fichas con created_at redondeado al minuto (empates: el desempate por id tiene que trabajar).
create temp table med_marcas on commit drop as
  with m as (select r, brand, power(r, -0.8) as w
               from unnest(array['Toyota', 'Ford', 'Chevrolet', 'Honda', 'Nissan', 'Hyundai', 'Kia', 'Jeep', 'Ram', 'GMC',
                                 'Subaru', 'Mazda', 'Volkswagen', 'BMW', 'Mercedes-Benz', 'Lexus', 'Tesla', 'Dodge', 'Audi', 'Buick',
                                 'Cadillac', 'Acura', 'Infiniti', 'Chrysler', 'Volvo', 'Lincoln', 'Mitsubishi', 'Land Rover', 'Porsche', 'Yamaha',
                                 'Suzuki', 'Mini', 'Genesis', 'Jaguar', 'Fiat', 'Alfa Romeo', 'Maserati', 'Polaris', 'Harley-Davidson', 'Bentley'])
                    with ordinality as t(brand, r))
  select r, brand, sum(w) over (order by r) / sum(w) over () as hi, 3 + abs(hashtext(brand)) % 10 as n_modelos from m;
create temp table med_dealers on commit drop as
  with d as (select k, power(k, -0.9) as w from generate_series(1, 300) k),
       c as (select array['Miami, FL', 'Houston, TX', 'Orlando, FL', 'Dallas, TX', 'Atlanta, GA', 'Phoenix, AZ', 'Los Angeles, CA',
                          'San Diego, CA', 'Las Vegas, NV', 'Denver, CO', 'Chicago, IL', 'Detroit, MI', 'Charlotte, NC', 'Nashville, TN',
                          'Austin, TX', 'San Antonio, TX', 'Tampa, FL', 'Jacksonville, FL', 'Newark, NJ', 'New York, NY', 'Philadelphia, PA',
                          'Boston, MA', 'Seattle, WA', 'Portland, OR', 'Salt Lake City, UT', 'Albuquerque, NM', 'El Paso, TX', 'Tucson, AZ',
                          'Sacramento, CA', 'San Jose, CA', 'Fresno, CA', 'Kansas City, MO', 'St. Louis, MO', 'Columbus, OH', 'Cleveland, OH',
                          'Cincinnati, OH', 'Indianapolis, IN', 'Louisville, KY', 'Memphis, TN', 'New Orleans, LA', 'Baton Rouge, LA',
                          'Birmingham, AL', 'Raleigh, NC', 'Richmond, VA', 'Baltimore, MD', 'Pittsburgh, PA', 'Buffalo, NY', 'Milwaukee, WI',
                          'Minneapolis, MN', 'Omaha, NE', 'Oklahoma City, OK', 'Tulsa, OK', 'Little Rock, AR', 'Charleston, SC',
                          'Savannah, GA', 'Fort Lauderdale, FL', 'West Palm Beach, FL', 'Boise, ID', 'Reno, NV', 'Honolulu, HI'] as cities)
  select k, 'Dealer ' || k || ' Motors' as dealer_name, c.cities[1 + (k * 7) % cardinality(c.cities)] as dealer_location,
         sum(w) over (order by k) / sum(w) over () as hi
    from d, c;
create index on med_dealers (hi);
create temp table med_colores on commit drop as
  with m as (select r, color, power(r, -1.0) as w
               from unnest(array['Blanco', 'Negro', 'Gris', 'Plata', 'Azul', 'Rojo', 'Marrón', 'Verde', 'Beige', 'Naranja', 'Amarillo',
                                 'Dorado', 'Violeta', 'Celeste']) with ordinality as t(color, r))
  select r, color, sum(w) over (order by r) / sum(w) over () as hi from m;

insert into public.dealer_vehicles
  (title, brand, model, year, trim, mileage_mi, vin, color, dealer_name, dealer_location, listing_url,
   vehicle_type, dealer_price_new_usd, dealer_price_used_usd, dealer_price_at, note, is_active, created_by, created_at, updated_at)
select b.brand || ' ' || m.model || coalesce(' ' || y.year, ''),
       b.brand, m.model, y.year, (array['LE', 'XLE', 'SE', 'Limited', 'Sport'])[1 + i % 5],
       mi.mileage, 'V' || upper(substr(md5(i::text), 1, 16)), co.color, de.dealer_name, de.dealer_location,
       'https://dealer' || (i % 60) || '.example.com/inventory/' || i,
       -- Tipo con la forma real de un catálogo (no uniforme): auto ~70 %, moto ~25 %, hybrid ~4,8 %, usa_chile ~0,2 %. Repartido por hash
       -- (no por i % 6): así no queda atado a la marca ni al año.
       case when th.h < 2 then 'usa_chile' when th.h < 50 then 'hybrid' when th.h < 300 then 'moto' else 'auto' end,
       pr.price_new, pr.price_used, case when pr.price_new is not null or pr.price_used is not null then date '2026-11-01' - (i % 90) end,
       case when i % 7 = 0 then 'nota interna ' || i end,
       -- Las raras y las más viejas, activas (los casos de la lista las piden); el resto, 10 % archivadas.
       i in (7777, 23456, 40001, 5003, 25007, 45011, 12345, 33333, 47777) or i > :fichas - 3 or abs(hashtext(i::text)) % 10 <> 0,
       :'dueno'::uuid, s.ts, s.ts
  from generate_series(1, :fichas) i
  cross join lateral (select abs(hashtext('marca' || i)) % 1000000 / 1e6 as u) ub
  cross join lateral (select case when i in (7777, 23456, 40001) then 'Lotus'
                                  when i > :fichas - 3 then 'Lada'
                                  when i in (5003, 25007, 45011) then 'Toyota'
                                  else coalesce((select brand from med_marcas where hi > ub.u order by hi limit 1), 'Bentley') end as brand) b
  cross join lateral (select case when b.brand = 'Lotus' then 'Emira'
                                  when b.brand = 'Lada' then 'Niva'
                                  when i in (5003, 25007, 45011) then 'Supra'
                                  else (select case when b.brand = 'Toyota'
                                                      then (array['Corolla', 'Camry', 'RAV4', 'Tacoma', 'Highlander', 'Tundra', 'Sienna',
                                                                  '4Runner', 'Prius', 'Yaris', 'Avalon', 'Venza'])[k]
                                                    else upper(left(replace(b.brand, ' ', ''), 3)) || ' ' || (k * 100) end
                                          from (select 1 + floor(coalesce((select n_modelos from med_marcas mm where mm.brand = b.brand), 5)
                                                                 * power(abs(hashtext('modelo' || i)) % 1000000 / 1e6, 2))::int as k) kk)
                             end as model) m
  cross join lateral (select abs(hashtext('anio' || i)) % 1000 as h, abs(hashtext('anio2' || i)) % 1000000 / 1e6 as u) hy
  cross join lateral (select case when hy.h < 50 then null
                                  when hy.h < 80 then 1985 + hy.h % 25
                                  else 2026 - floor(16 * power(hy.u, 1.5))::int end as year) y
  cross join lateral (select abs(hashtext('millas' || i)) % 1000 as h, abs(hashtext('millas2' || i)) % 1000000 / 1e6 as u) hm
  cross join lateral (select case when hm.h < 100 then null
                                  when hm.h < 250 then 0
                                  when hm.h < 270 then 150000 + floor(150000 * hm.u)::int
                                  else floor(150000 * power(hm.u, 2))::int end as mileage) mi
  cross join lateral (select abs(hashtext('precio' || i)) % 1000 as h, abs(hashtext('precio2' || i)) % 1000000 / 1e6 as u,
                             abs(hashtext('usado' || i)) % 100 as hu) hp
  cross join lateral (select case when hp.h < 150 then null
                                  when hp.h < 160 then round((150000 + 250000 * hp.u)::numeric, 2)
                                  else round((15000 + 105000 * hp.u)::numeric, 2) end as price_new,
                             case when hp.hu < 25 then round((5000 + 60000 * hp.u)::numeric, 2) end as price_used) pr
  cross join lateral (select case when i in (12345, 33333, 47777) then 'Dealer Raro Autos' else d.dealer_name end as dealer_name,
                             case when i in (12345, 33333, 47777) then 'Anchorage, AK' else d.dealer_location end as dealer_location
                        from (select dealer_name, dealer_location from med_dealers
                               where hi > abs(hashtext('dealer' || i)) % 1000000 / 1e6 order by hi limit 1) d
                       right join (select 1) one on true) de
  cross join lateral (select case when i in (7777, 12345, 45011) then 'Turquesa'
                                  when i > :fichas - 3 then 'Burdeos'
                                  when abs(hashtext('color' || i)) % 100 < 8 then null
                                  else coalesce((select color from med_colores
                                                  where hi > abs(hashtext('color2' || i)) % 1000000 / 1e6 order by hi limit 1), 'Celeste') end as color) co
  cross join lateral (select abs(hashtext('tipo' || i::text)) % 1000 as h) th
  -- Las 3 más viejas (Lada / Burdeos) quedan antes que todas las demás; el resto, repartidas al azar en dos años.
  cross join lateral (select case when i > :fichas - 3 then timestamptz '2024-10-01 00:00+00' - (i - (:fichas - 3)) * interval '1 hour'
                                  when i % 3 = 0 then date_trunc('minute', t) else t end as ts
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
-- La forma de las columnas de los filtros de ficha: cuántos valores distintos, cuántas sin dato, y las frecuencias que se miden.
select count(distinct brand) as marcas, count(distinct model) as modelos, count(distinct dealer_name) as dealers,
       count(distinct dealer_location) as ubicaciones, count(distinct color) as colores,
       round(100.0 * count(*) filter (where year is null) / count(*), 1) as pct_sin_anio,
       round(100.0 * count(*) filter (where mileage_mi is null) / count(*), 1) as pct_sin_millas,
       round(100.0 * count(*) filter (where color is null) / count(*), 1) as pct_sin_color,
       round(100.0 * count(*) filter (where dealer_price_new_usd is not null) / count(*), 1) as pct_precio_nuevo,
       round(100.0 * count(*) filter (where dealer_price_used_usd is not null) / count(*), 1) as pct_precio_usado
  from public.dealer_vehicles;
select v as valor, n as fichas, round(100.0 * n / :fichas, 2) as pct from (values
  ('marca Toyota',          (select count(*) from public.dealer_vehicles where brand = 'Toyota')),
  ('marca Buick (20.ª)',    (select count(*) from public.dealer_vehicles where brand = 'Buick')),
  ('marca Bentley (40.ª)',  (select count(*) from public.dealer_vehicles where brand = 'Bentley')),
  ('marca Lotus (rara)',    (select count(*) from public.dealer_vehicles where brand = 'Lotus')),
  ('marca Lada (3 viejas)', (select count(*) from public.dealer_vehicles where brand = 'Lada')),
  ('modelo Corolla',        (select count(*) from public.dealer_vehicles where model = 'Corolla')),
  ('modelo Supra (raro)',   (select count(*) from public.dealer_vehicles where model = 'Supra')),
  ('dealer 1 (común)',      (select count(*) from public.dealer_vehicles where dealer_name = 'Dealer 1 Motors')),
  ('dealer raro',           (select count(*) from public.dealer_vehicles where dealer_name = 'Dealer Raro Autos')),
  ('ubicación de dealer 1', (select count(*) from public.dealer_vehicles where dealer_location = (select dealer_location from med_dealers where k = 1))),
  ('ubicación Anchorage',   (select count(*) from public.dealer_vehicles where dealer_location = 'Anchorage, AK')),
  ('color Blanco',          (select count(*) from public.dealer_vehicles where color = 'Blanco')),
  ('color Turquesa (raro)', (select count(*) from public.dealer_vehicles where color = 'Turquesa')),
  ('años 2020-2026',        (select count(*) from public.dealer_vehicles where year between 2020 and 2026)),
  ('años 2010-2012',        (select count(*) from public.dealer_vehicles where year between 2010 and 2012)),
  ('años 1985-1988',        (select count(*) from public.dealer_vehicles where year between 1985 and 1988)),
  ('millas <= 30.000',      (select count(*) from public.dealer_vehicles where mileage_mi <= 30000)),
  ('millas >= 280.000',     (select count(*) from public.dealer_vehicles where mileage_mi >= 280000)),
  ('precio 20-60 mil (cualquiera)', (select count(*) from public.dealer_vehicles
                                      where dealer_price_new_usd between 20000 and 60000 or dealer_price_used_usd between 20000 and 60000)),
  ('precio >= 350 mil',     (select count(*) from public.dealer_vehicles where dealer_price_new_usd >= 350000 or dealer_price_used_usd >= 350000)),
  ('con precio usado',      (select count(*) from public.dealer_vehicles where dealer_price_used_usd is not null))) t(v, n);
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
-- La RPC con p_type: la de seis argumentos (20261105135000) o la de dieciocho (20261105138000, que la reemplaza; el sexto sigue siendo p_type).
select to_regprocedure('public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text)') is not null
    or to_regprocedure('public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text, text[], text[], integer, integer, '
                       'integer, integer, numeric, numeric, text, text[], text[], text[])') is not null as tiene_rpc_tipo \gset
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
-- Los filtros de ficha (20261105138000): qué corrida es (sin / con los índices, la RPC de 18 argumentos y las facetas) y los
-- cursores DENTRO de un filtro común (una página profunda tiene que leer lo mismo que la primera).
select to_regprocedure('public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text, text[], text[], integer, integer, '
                       'integer, integer, numeric, numeric, text, text[], text[], text[])') is not null as tiene_rpc_filtros \gset
select to_regclass('public.idx_dealer_vehicles_brand_active_order') is not null as tiene_idx_filtros \gset
select to_regprocedure('public.dealer_filter_facets()') is not null as tiene_facetas \gset
select format('%L', created_at::text) as cur_toyota_mitad_at, format('%L', id::text) as cur_toyota_mitad_id
  from (select created_at, id from public.dealer_vehicles where is_active and brand = 'Toyota'
         order by created_at desc, id desc offset (select count(*) / 2 from public.dealer_vehicles where is_active and brand = 'Toyota') limit 1) x \gset
select format('%L', created_at::text) as cur_blanco_mitad_at, format('%L', id::text) as cur_blanco_mitad_id
  from (select created_at, id from public.dealer_vehicles where is_active and color = 'Blanco'
         order by created_at desc, id desc offset (select count(*) / 2 from public.dealer_vehicles where is_active and color = 'Blanco') limit 1) x \gset
select format('%L', created_at::text) as cur_anios_mitad_at, format('%L', id::text) as cur_anios_mitad_id
  from (select created_at, id from public.dealer_vehicles where is_active and year between 2020 and 2026
         order by created_at desc, id desc offset (select count(*) / 2 from public.dealer_vehicles where is_active and year between 2020 and 2026) limit 1) x \gset
select dealer_location as ubic_comun from med_dealers where k = 1 \gset
-- Qué encuentra un filtro: 200 fichas activas que EXISTEN, con marca, modelo, año, color y dealer.
select (jsonb_agg(jsonb_build_object('id', id, 'brand', brand, 'model', model, 'year', year, 'color', color, 'dealer', dealer_name)))::text
         as muestra_filtros
  from (select id, brand, model, year, color, dealer_name from public.dealer_vehicles
         where is_active and brand is not null and model is not null and year is not null and color is not null and dealer_name is not null
         order by md5(id::text) limit 200) s \gset
\echo === corrida de los filtros de ficha: índices = :tiene_idx_filtros · RPC de 18 argumentos = :tiene_rpc_filtros · facetas = :tiene_facetas ===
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

-- Los filtros de ficha con la forma EXACTA de la RPC (20261105138000) y los parámetros ya constantes (el plan a medida). Cada array se
-- parte en «un valor» (igualdad: el índice (col, created_at DESC, id DESC) da el orden; un `= ANY('{x}')` NO, medido en PG 17) y «varios»
-- (`= ANY`). El precio se compara en double precision (la expresión de sus índices: con RLS el operador de numeric, que no es leakproof,
-- no usa las estadísticas y el planificador estima a ciegas). Con NULL todo se pliega. `f` es un jsonb con las claves de la URL de la pantalla: marcas, modelos, dealers, ubicaciones,
-- colores (arrays), anio_min/max, millas_min/max, precio_min/max, con_precio (new|used) y tipo.
create function pg_temp.pred_filtros(f jsonb) returns text
language plpgsql as $f$
declare
  s text := ''; c record; arr text[];
begin
  for c in select * from (values ('marcas', 'brand'), ('modelos', 'model'), ('dealers', 'dealer_name'),
                                 ('ubicaciones', 'dealer_location'), ('colores', 'color')) v(k, col) loop
    arr := case when f ? c.k then array(select jsonb_array_elements_text(f -> c.k)) end;
    s := s || format(' and (%1$L::text is null or d.%3$I = %1$L::text) and (%2$L::text[] is null or d.%3$I = any (%2$L::text[]))',
                     case when cardinality(arr) = 1 then arr[1] end, case when cardinality(arr) > 1 then arr end, c.col);
  end loop;
  s := s || format(' and (%1$L::integer is null or d.year >= %1$L::integer) and (%2$L::integer is null or d.year <= %2$L::integer)',
                   f ->> 'anio_min', f ->> 'anio_max');
  s := s || format(' and (%1$L::integer is null or d.mileage_mi >= %1$L::integer) and (%2$L::integer is null or d.mileage_mi <= %2$L::integer)',
                   f ->> 'millas_min', f ->> 'millas_max');
  s := s || format($p$ and (%1$L::text is null or (%1$L::text = 'new' and d.dealer_price_new_usd is not null)
                           or (%1$L::text = 'used' and d.dealer_price_used_usd is not null))
     and ((%2$L::double precision is null and %3$L::double precision is null)
          or (%1$L::text is distinct from 'used' and d.dealer_price_new_usd::double precision >= coalesce(%2$L::double precision, 0)
              and (%3$L::double precision is null or d.dealer_price_new_usd::double precision <= %3$L::double precision))
          or (%1$L::text is distinct from 'new' and d.dealer_price_used_usd::double precision >= coalesce(%2$L::double precision, 0)
              and (%3$L::double precision is null or d.dealer_price_used_usd::double precision <= %3$L::double precision)))$p$,
                   f ->> 'con_precio', f ->> 'precio_min', f ->> 'precio_max');
  return s;
end
$f$;

create function pg_temp.q_filtros(p_act boolean, p_arc boolean, p_at text, p_id text, p_limit int, p_q text, f jsonb) returns text
language sql as $f$
  select format($q$
    select s.id, s.title, s.brand, s.model, s.year, s.vehicle_type, s.dealer_price_new_usd, s.dealer_price_used_usd, s.dealer_price_at, s.dealer_name,
           s.is_active, s.created_at,
           (select i.url from public.dealer_vehicle_images i where i.dealer_vehicle_id = s.id order by i.sort_order, i.id limit 1) as cover_url
      from (
        (select d.* from public.dealer_vehicles d
          where %1$s and d.is_active and (%7$L::text is null or d.vehicle_type = %7$L::text) %8$s %6$s
            and (d.created_at, d.id) < (%3$L::timestamptz, %4$L::uuid)
          order by d.created_at desc, d.id desc limit %5$s)
        union all
        (select d.* from public.dealer_vehicles d
          where %2$s and not d.is_active and (%7$L::text is null or d.vehicle_type = %7$L::text) %8$s %6$s
            and (d.created_at, d.id) < (%3$L::timestamptz, %4$L::uuid)
          order by d.created_at desc, d.id desc limit %5$s)
      ) s
     order by s.created_at desc, s.id desc limit %5$s$q$,
    p_act::text, p_arc::text, coalesce(p_at, 'infinity'), coalesce(p_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'), p_limit,
    case when p_q is null then ''
         else format('and d.search_text like %L escape %L', '%' || p_q || '%', '\') end,
    f ->> 'tipo', pg_temp.pred_filtros(coalesce(f, '{}'::jsonb)));
$f$;

-- El cuerpo de dealer_filter_facets() (20261105138000) en línea (el EXPLAIN de la llamada sólo muestra «Function Scan»: el SET search_path
-- impide inlinear la función). Por columna, los saltos sobre el índice de las activas ∪ los del de las archivadas: «el menor valor mayor
-- que el último», un Index Scan con LIMIT 1 por valor distinto. `p_cols` acota a unas columnas (para medir una sola).
create function pg_temp.q_facetas(p_cols text[] default array['brand', 'model', 'dealer_name', 'dealer_location', 'color']) returns text
language plpgsql as $f$
declare
  ctes text := ''; sel text := ''; c text;
begin
  foreach c in array p_cols loop
    ctes := ctes || case when ctes = '' then '' else ',' end || format($c$
  %1$s_a(v) as ((select %1$I from public.dealer_vehicles where is_active and %1$I is not null order by %1$I limit 1)
                union all
                select (select %1$I from public.dealer_vehicles where is_active and %1$I > p.v order by %1$I limit 1) from %1$s_a p where p.v is not null),
  %1$s_z(v) as ((select %1$I from public.dealer_vehicles where not is_active and %1$I is not null order by %1$I limit 1)
                union all
                select (select %1$I from public.dealer_vehicles where not is_active and %1$I > p.v order by %1$I limit 1) from %1$s_z p where p.v is not null)$c$, c);
    sel := sel || case when sel = '' then '' else ', ' end
               || format('array(select v from %1$s_a where v is not null union select v from %1$s_z where v is not null order by 1) as %1$s', c);
  end loop;
  return 'with recursive ' || ctes || ' select ' || sel;
end
$f$;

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
select pg_temp.q_filtros(true, false, null, null, 12, null, '{"marcas":["Toyota"]}') as q_j7 \gset
select pg_temp.q_filtros(true, false, null, null, 12, null, '{"marcas":["Lotus"]}') as q_j8 \gset
select pg_temp.q_filtros(true, false, null, null, 12, null, '{"marcas":["Buick","Cadillac"]}') as q_j9 \gset
select pg_temp.q_filtros(true, false, null, null, 12, null, '{"precio_min":20000,"precio_max":60000}') as q_j10 \gset
select pg_temp.q_filtros(true, false, null, null, 12, null, '{"marcas":["Toyota"],"colores":["Turquesa"]}') as q_j11 \gset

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
\echo --- FN. Los filtros de ficha con la forma EXACTA de la RPC y todo en NULL: tiene que dar el plan de A / C (mismos nodos, índice y buffers)
select pg_temp.resumen('FN1 todo NULL · lista p1 (= A1)',  pg_temp.q_filtros(true,  false, null, null, 12, null, '{}'));
select pg_temp.resumen('FN2 todo NULL · mitad (= A2)',     pg_temp.q_filtros(true,  false, :cur_mitad_at, :cur_mitad_id, 12, null, '{}'));
select pg_temp.resumen('FN3 todo NULL · archivadas (= A4)', pg_temp.q_filtros(false, true,  null, null, 12, null, '{}'));
select pg_temp.resumen('FN4 todo NULL · todas (= A6)',     pg_temp.q_filtros(true,  true,  null, null, 12, null, '{}'));
select pg_temp.resumen('FN5 todo NULL + «toyota» (= C2)',  pg_temp.q_filtros(true,  false, null, null, 12, 'toyota', '{}'));

\echo
\echo --- FI. Cada filtro solo · plan a medida · índices de los filtros: :tiene_idx_filtros
\echo ---    Lo que se busca: sin Seq Scan, sin «quitadas» de miles, filas leídas ≈ devueltas con un valor (común o raro) en cualquier posición
\echo ---    del cursor. Con VARIOS valores o un rango de frecuencia intermedia el planificador elige entre el orden + filtro y el índice
\echo ---    del filtro + top-N: ahí se mide el peor caso (FI09, FI16, FI19b, FI21b), no se promete.
select pg_temp.resumen('FI01 marca Toyota (17 %) p1',      pg_temp.q_filtros(true,  false, null, null, 12, null, '{"marcas":["Toyota"]}'));
select pg_temp.resumen('FI02 marca Toyota · mitad',        pg_temp.q_filtros(true,  false, :cur_toyota_mitad_at, :cur_toyota_mitad_id, 12, null, '{"marcas":["Toyota"]}'));
select pg_temp.resumen('FI03 marca Toyota · archivadas',   pg_temp.q_filtros(false, true,  null, null, 12, null, '{"marcas":["Toyota"]}'));
select pg_temp.resumen('FI04 marca Toyota · todas',        pg_temp.q_filtros(true,  true,  null, null, 12, null, '{"marcas":["Toyota"]}'));
select pg_temp.resumen('FI05 marca Buick (1,5 %) p1',      pg_temp.q_filtros(true,  false, null, null, 12, null, '{"marcas":["Buick"]}'));
select pg_temp.resumen('FI06 marca Lotus (3) p1',          pg_temp.q_filtros(true,  false, null, null, 12, null, '{"marcas":["Lotus"]}'));
select pg_temp.resumen('FI07 marca Lotus · archivadas (0)', pg_temp.q_filtros(false, true,  null, null, 12, null, '{"marcas":["Lotus"]}'));
select pg_temp.resumen('FI08 Toyota + Ford (comunes)',     pg_temp.q_filtros(true,  false, null, null, 12, null, '{"marcas":["Toyota","Ford"]}'));
select pg_temp.resumen('FI09 Buick + Cadillac (medias)',   pg_temp.q_filtros(true,  false, null, null, 12, null, '{"marcas":["Buick","Cadillac"]}'));
select pg_temp.resumen('FI10 Lotus + Lada (raras)',        pg_temp.q_filtros(true,  false, null, null, 12, null, '{"marcas":["Lotus","Lada"]}'));
select pg_temp.resumen('FI11 modelo Corolla p1',           pg_temp.q_filtros(true,  false, null, null, 12, null, '{"modelos":["Corolla"]}'));
select pg_temp.resumen('FI12 modelo Supra (3) p1',         pg_temp.q_filtros(true,  false, null, null, 12, null, '{"modelos":["Supra"]}'));
select pg_temp.resumen('FI13 años 2020-2026 p1',           pg_temp.q_filtros(true,  false, null, null, 12, null, '{"anio_min":2020,"anio_max":2026}'));
select pg_temp.resumen('FI14 años 2020-2026 · mitad',      pg_temp.q_filtros(true,  false, :cur_anios_mitad_at, :cur_anios_mitad_id, 12, null, '{"anio_min":2020,"anio_max":2026}'));
select pg_temp.resumen('FI15 años 2010-2012 (medio)',      pg_temp.q_filtros(true,  false, null, null, 12, null, '{"anio_min":2010,"anio_max":2012}'));
select pg_temp.resumen('FI16 años 1985-1988 (raro)',       pg_temp.q_filtros(true,  false, null, null, 12, null, '{"anio_min":1985,"anio_max":1988}'));
select pg_temp.resumen('FI16b año 1986 (0,2 %)',         pg_temp.q_filtros(true,  false, null, null, 12, null, '{"anio_min":1986,"anio_max":1986}'));
select pg_temp.resumen('FI16c años 1985-2000 (1,3 %)',   pg_temp.q_filtros(true,  false, null, null, 12, null, '{"anio_min":1985,"anio_max":2000}'));
select pg_temp.resumen('FI17 sólo año mín 2024',           pg_temp.q_filtros(true,  false, null, null, 12, null, '{"anio_min":2024}'));
select pg_temp.resumen('FI18 millas <= 30.000',            pg_temp.q_filtros(true,  false, null, null, 12, null, '{"millas_max":30000}'));
select pg_temp.resumen('FI19 millas >= 280.000 (raro)',    pg_temp.q_filtros(true,  false, null, null, 12, null, '{"millas_min":280000}'));
select pg_temp.resumen('FI19b millas >= 200.000 (medio)', pg_temp.q_filtros(true,  false, null, null, 12, null, '{"millas_min":200000}'));
select pg_temp.resumen('FI20 precio 20-60 mil (cualq.)',   pg_temp.q_filtros(true,  false, null, null, 12, null, '{"precio_min":20000,"precio_max":60000}'));
select pg_temp.resumen('FI21 precio >= 350 mil (raro)',    pg_temp.q_filtros(true,  false, null, null, 12, null, '{"precio_min":350000}'));
select pg_temp.resumen('FI21b precio >= 200 mil (medio)', pg_temp.q_filtros(true,  false, null, null, 12, null, '{"precio_min":200000}'));
select pg_temp.resumen('FI21c precio >= 350 mil · arch.',  pg_temp.q_filtros(false, true,  null, null, 12, null, '{"precio_min":350000}'));
select pg_temp.resumen('FI22 con precio nuevo (85 %)',     pg_temp.q_filtros(true,  false, null, null, 12, null, '{"con_precio":"new"}'));
select pg_temp.resumen('FI23 con precio usado (25 %)',     pg_temp.q_filtros(true,  false, null, null, 12, null, '{"con_precio":"used"}'));
select pg_temp.resumen('FI24 usado 10-20 mil',             pg_temp.q_filtros(true,  false, null, null, 12, null, '{"con_precio":"used","precio_min":10000,"precio_max":20000}'));
select pg_temp.resumen('FI25 nuevo >= 350 mil (raro)',     pg_temp.q_filtros(true,  false, null, null, 12, null, '{"con_precio":"new","precio_min":350000}'));
select pg_temp.resumen('FI26 dealer 1 (común) p1',         pg_temp.q_filtros(true,  false, null, null, 12, null, '{"dealers":["Dealer 1 Motors"]}'));
select pg_temp.resumen('FI27 dealer raro (3)',             pg_temp.q_filtros(true,  false, null, null, 12, null, '{"dealers":["Dealer Raro Autos"]}'));
select pg_temp.resumen('FI28 ubicación común',             pg_temp.q_filtros(true,  false, null, null, 12, null, jsonb_build_object('ubicaciones', jsonb_build_array(:'ubic_comun'))));
select pg_temp.resumen('FI29 ubicación Anchorage (3)',     pg_temp.q_filtros(true,  false, null, null, 12, null, '{"ubicaciones":["Anchorage, AK"]}'));
select pg_temp.resumen('FI30 color Blanco p1',             pg_temp.q_filtros(true,  false, null, null, 12, null, '{"colores":["Blanco"]}'));
select pg_temp.resumen('FI31 color Blanco · mitad',        pg_temp.q_filtros(true,  false, :cur_blanco_mitad_at, :cur_blanco_mitad_id, 12, null, '{"colores":["Blanco"]}'));
select pg_temp.resumen('FI32 color Turquesa (3)',          pg_temp.q_filtros(true,  false, null, null, 12, null, '{"colores":["Turquesa"]}'));
select pg_temp.resumen('FI33 color Burdeos (3 viejas)',    pg_temp.q_filtros(true,  false, null, null, 12, null, '{"colores":["Burdeos"]}'));

\echo
\echo --- FC. Combinaciones (sin un índice por combinación: el planificador elige el filtro más selectivo, o un BitmapAnd)
select pg_temp.resumen('FC1 Toyota + años 2018-2022',      pg_temp.q_filtros(true,  false, null, null, 12, null, '{"marcas":["Toyota"],"anio_min":2018,"anio_max":2022}'));
select pg_temp.resumen('FC2 Lotus (raro) + Blanco',        pg_temp.q_filtros(true,  false, null, null, 12, null, '{"marcas":["Lotus"],"colores":["Blanco"]}'));
select pg_temp.resumen('FC3 Toyota + Turquesa (raro)',     pg_temp.q_filtros(true,  false, null, null, 12, null, '{"marcas":["Toyota"],"colores":["Turquesa"]}'));
select pg_temp.resumen('FC4 Toyota+Corolla+2020+Blanco',   pg_temp.q_filtros(true,  false, null, null, 12, null,
                                                             '{"marcas":["Toyota"],"modelos":["Corolla"],"anio_min":2020,"colores":["Blanco"]}'));
select pg_temp.resumen('FC5 moto + Toyota',                pg_temp.q_filtros(true,  false, null, null, 12, null, '{"tipo":"moto","marcas":["Toyota"]}'));
select pg_temp.resumen('FC6 usa_chile + Toyota',           pg_temp.q_filtros(true,  false, null, null, 12, null, '{"tipo":"usa_chile","marcas":["Toyota"]}'));
select pg_temp.resumen('FC7 Toyota+Ford + 1985-1988',      pg_temp.q_filtros(true,  false, null, null, 12, null, '{"marcas":["Toyota","Ford"],"anio_min":1985,"anio_max":1988}'));
\echo ---    con término (trigrama): el criterio de la búsqueda (el GIN o el filtro más selectivo, filas leídas ≈ coincidencias)
select pg_temp.resumen('FS1 «toyota» + Turquesa',          pg_temp.q_filtros(true,  false, null, null, 12, 'toyota', '{"colores":["Turquesa"]}'));
select pg_temp.resumen('FS2 VIN parcial + Toyota',         pg_temp.q_filtros(true,  false, null, null, 12, :'vin_raro', '{"marcas":["Toyota"]}'));
select pg_temp.resumen('FS3 «corolla» + 2020-2026',        pg_temp.q_filtros(true,  false, null, null, 12, 'corolla', '{"anio_min":2020,"anio_max":2026}'));
select pg_temp.resumen('FS4 «toyota» + Toyota',            pg_temp.q_filtros(true,  false, null, null, 12, 'toyota', '{"marcas":["Toyota"]}'));

\echo
\echo --- FB. Bytes que viajan con filtros (no cambian: la fila es la misma)
select 'FB1 Toyota p1 (12)        ' || pg_temp.bytes(pg_temp.q_filtros(true, false, null, null, 12, null, '{"marcas":["Toyota"]}'));
select 'FB2 Toyota p1 (50, tope)  ' || pg_temp.bytes(pg_temp.q_filtros(true, false, null, null, 50, null, '{"marcas":["Toyota"]}'));
select 'FB3 Lotus (3)             ' || pg_temp.bytes(pg_temp.q_filtros(true, false, null, null, 12, null, '{"marcas":["Lotus"]}'));

\echo
\echo --- FA. ANTES de las facetas: cómo saldrían hoy las opciones de marca y color (sin índice para saltar)
\echo ---    FA1 la forma de China: los valores de las 2000 fichas más recientes (catalog-filter-options.ts). ¿Están Lada y Burdeos (sólo las 3 más viejas)?
select pg_temp.resumen('FA1 marcas de las 2000 recientes', $q$select array_agg(distinct brand)
   from (select brand from public.dealer_vehicles where brand is not null order by created_at desc limit 2000) x$q$);
select 'FA1 marcas vistas ' || count(distinct brand) || ' de ' || (select count(distinct brand) from public.dealer_vehicles)
       || ' · Lada: ' || coalesce(bool_or(brand = 'Lada'), false) || ' · Lotus: ' || coalesce(bool_or(brand = 'Lotus'), false)
  from (select brand from public.dealer_vehicles where brand is not null order by created_at desc limit 2000) x;
select 'FA1 colores vistos ' || count(distinct color) || ' de ' || (select count(distinct color) from public.dealer_vehicles)
       || ' · Burdeos: ' || coalesce(bool_or(color = 'Burdeos'), false)
  from (select color from public.dealer_vehicles where color is not null order by created_at desc limit 2000) x;
\echo ---    FA2 lo correcto sin índice: un DISTINCT sobre toda la tabla (lee las :fichas)
select pg_temp.resumen('FA2 DISTINCT de las 5 columnas', $q$select array_agg(distinct brand), array_agg(distinct model), array_agg(distinct dealer_name),
          array_agg(distinct dealer_location), array_agg(distinct color) from public.dealer_vehicles$q$);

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

\if :tiene_idx_filtros
\echo
\echo --- FF. DESPUÉS de las facetas: los saltos sobre los índices de los filtros (el cuerpo de dealer_filter_facets() en línea)
\echo ---    Lo que se busca: filas leídas ≈ valores distintos (no :fichas), sin Seq Scan. En este script en ROLLBACK las filas recién
\echo ---    sembradas no están en el mapa de visibilidad: el Index Only Scan visita el heap (Heap Fetches) y los buffers son más que en una base real.
select pg_temp.resumen('FF1 las cinco columnas',  pg_temp.q_facetas());
select pg_temp.resumen('FF2 sólo marcas',         pg_temp.q_facetas(array['brand']));
select pg_temp.resumen('FF3 sólo modelos',        pg_temp.q_facetas(array['model']));
select pg_temp.resumen('FF4 sólo dealers',        pg_temp.q_facetas(array['dealer_name']));
select pg_temp.resumen('FF5 sólo colores',        pg_temp.q_facetas(array['color']));
select 'FF6 bytes de la fila de facetas: ' || pg_temp.bytes(pg_temp.q_facetas());
\echo
\echo --- FS. Lo que cuestan los índices de los filtros (a :fichas fichas)
select indexrelname as indice, pg_size_pretty(pg_relation_size(indexrelid)) as tamano
  from pg_stat_user_indexes
 where relname = 'dealer_vehicles'
   and indexrelname ~ '^idx_dealer_vehicles_(brand|model|dealer_name|dealer_location|color|year|mileage|price_new|price_used)(_|$)'
 order by indexrelname;
select pg_size_pretty(sum(pg_relation_size(indexrelid))) as los_16_indices,
       pg_size_pretty(pg_total_relation_size('public.dealer_vehicles')) as tabla_con_todos_sus_indices
  from pg_stat_user_indexes
 where relname = 'dealer_vehicles'
   and indexrelname ~ '^idx_dealer_vehicles_(brand|model|dealer_name|dealer_location|color|year|mileage|price_new|price_used)(_|$)';
\endif

\if :tiene_facetas
\echo
\echo --- FF7. La función dealer_filter_facets() de verdad: cuántos valores por columna (= los DISTINCT de la tabla) y si están los raros y los de las 3 más viejas
select 'FF7 marcas ' || cardinality(f.brands) || ' (tabla ' || (select count(distinct brand) from public.dealer_vehicles) || ')'
       || ' · modelos ' || cardinality(f.models) || ' (' || (select count(distinct model) from public.dealer_vehicles) || ')'
       || ' · dealers ' || cardinality(f.dealers) || ' (' || (select count(distinct dealer_name) from public.dealer_vehicles) || ')'
       || ' · ubicaciones ' || cardinality(f.locations) || ' (' || (select count(distinct dealer_location) from public.dealer_vehicles) || ')'
       || ' · colores ' || cardinality(f.colors) || ' (' || (select count(distinct color) from public.dealer_vehicles) || ')'
  from public.dealer_filter_facets() f;
select 'FF8 Lada ' || ('Lada' = any (f.brands)) || ' · Lotus ' || ('Lotus' = any (f.brands)) || ' · Supra ' || ('Supra' = any (f.models))
       || ' · Dealer Raro ' || ('Dealer Raro Autos' = any (f.dealers)) || ' · Anchorage ' || ('Anchorage, AK' = any (f.locations))
       || ' · Turquesa ' || ('Turquesa' = any (f.colors)) || ' · Burdeos ' || ('Burdeos' = any (f.colors))
       || ' · bytes=' || octet_length(to_jsonb(f)::text)
  from public.dealer_filter_facets() f;
\endif

\if :tiene_rpc_filtros
\echo
\echo --- FR. LA RPC ENTERA con los filtros de ficha (sólo si la migración está aplicada)
create function pg_temp.arr(f jsonb, k text) returns text[]
language sql immutable as $f$ select case when f ? k then array(select jsonb_array_elements_text(f -> k)) end $f$;
-- Recorre la lista ENTERA de un filtro con el cursor de la fila anterior; con p_must, para apenas lo encuentra (qué encuentra).
create function pg_temp.pagina_entera_f(p_status text, p_limit int, f jsonb, p_must uuid default null) returns jsonb
language plpgsql as $f$
declare
  v_at timestamptz; v_id uuid; v_ids uuid[] := '{}'; v_pages int := 0; v_n int; r record; v_t0 timestamptz := clock_timestamp();
begin
  loop
    v_n := 0;
    for r in select * from public.search_dealer_vehicles(
        p_status => p_status, p_after_created_at => v_at, p_after_id => v_id, p_limit => p_limit, p_type => f ->> 'tipo',
        p_brands => pg_temp.arr(f, 'marcas'), p_models => pg_temp.arr(f, 'modelos'),
        p_year_min => (f ->> 'anio_min')::integer, p_year_max => (f ->> 'anio_max')::integer,
        p_mileage_min => (f ->> 'millas_min')::integer, p_mileage_max => (f ->> 'millas_max')::integer,
        p_price_min => (f ->> 'precio_min')::numeric, p_price_max => (f ->> 'precio_max')::numeric,
        p_price_condition => f ->> 'con_precio', p_dealers => pg_temp.arr(f, 'dealers'),
        p_locations => pg_temp.arr(f, 'ubicaciones'), p_colors => pg_temp.arr(f, 'colores')) loop
      v_n := v_n + 1; v_ids := v_ids || r.id; v_at := (r.created_at::text)::timestamptz; v_id := r.id;
    end loop;
    v_pages := v_pages + 1;
    exit when v_n = 0 or v_pages > 100000 or (p_must is not null and p_must = any (v_ids));
  end loop;
  return jsonb_build_object('filas', cardinality(v_ids), 'distintas', (select count(distinct x) from unnest(v_ids) x), 'paginas', v_pages,
                            'ms', round(extract(epoch from clock_timestamp() - v_t0) * 1000), 'encontrada', p_must = any (v_ids));
end
$f$;
\t on
select 'FR0 todo NULL por nombre = la lista de siempre: '
       || ((select array_agg(id order by created_at desc, id desc) from public.search_dealer_vehicles(null, 'active', null, null, 50))
           = (select array_agg(id order by created_at desc, id desc) from public.search_dealer_vehicles(
                p_status => 'active', p_limit => 50, p_brands => null, p_models => null, p_year_min => null, p_year_max => null,
                p_mileage_min => null, p_mileage_max => null, p_price_min => null, p_price_max => null, p_price_condition => null,
                p_dealers => null, p_locations => null, p_colors => null)));
\echo --- FR1. Las páginas completas de un filtro por cursor: filas = las de la tabla (el elemento 1001 de un filtro común aparece, nada se trunca)
select 'FR1a Toyota activas de a 50:   ' || pg_temp.pagina_entera_f('active', 50, '{"marcas":["Toyota"]}')::text
       || ' · en la tabla: ' || (select count(*) from public.dealer_vehicles where is_active and brand = 'Toyota');
select 'FR1b Lotus todas de a 12:      ' || pg_temp.pagina_entera_f('all', 12, '{"marcas":["Lotus"]}')::text
       || ' · en la tabla: ' || (select count(*) from public.dealer_vehicles where brand = 'Lotus');
select 'FR1c Blanco activas de a 50:   ' || pg_temp.pagina_entera_f('active', 50, '{"colores":["Blanco"]}')::text
       || ' · en la tabla: ' || (select count(*) from public.dealer_vehicles where is_active and color = 'Blanco');
select 'FR1d Toyota+Ford 2018-2022:    ' || pg_temp.pagina_entera_f('active', 50, '{"marcas":["Toyota","Ford"],"anio_min":2018,"anio_max":2022}')::text
       || ' · en la tabla: ' || (select count(*) from public.dealer_vehicles where is_active and brand in ('Toyota', 'Ford') and year between 2018 and 2022);
select 'FR1e precio 20-60 mil (cualq.): ' || pg_temp.pagina_entera_f('active', 50, '{"precio_min":20000,"precio_max":60000}')::text
       || ' · en la tabla: ' || (select count(*) from public.dealer_vehicles where is_active
                                   and (dealer_price_new_usd between 20000 and 60000 or dealer_price_used_usd between 20000 and 60000));
select 'FR1f usado 10-20 mil:          ' || pg_temp.pagina_entera_f('active', 50, '{"con_precio":"used","precio_min":10000,"precio_max":20000}')::text
       || ' · en la tabla: ' || (select count(*) from public.dealer_vehicles where is_active and dealer_price_used_usd between 10000 and 20000);
\echo --- FR2. Qué encuentra: de 200 fichas activas que EXISTEN, cuántas aparecen filtrando por su marca, modelo, año, color y dealer (paginando)
with muestra as (select (m ->> 'id')::uuid as id, m from jsonb_array_elements(:'muestra_filtros'::jsonb) m)
select 'FR2 encontradas ' || count(*) filter (where (pg_temp.pagina_entera_f('active', 50,
          jsonb_build_object('marcas', jsonb_build_array(m ->> 'brand'), 'modelos', jsonb_build_array(m ->> 'model'),
                             'anio_min', (m ->> 'year')::int, 'anio_max', (m ->> 'year')::int,
                             'colores', jsonb_build_array(m ->> 'color'), 'dealers', jsonb_build_array(m ->> 'dealer')), id) ->> 'encontrada')::boolean)
       || ' de ' || count(*)
  from muestra;
\echo --- FR3. Bytes por la RPC con filtros
select 'FR3 Toyota p1 (12)  filas=' || count(*) || ' bytes=' || coalesce(sum(octet_length(to_jsonb(r)::text)), 0)
  from public.search_dealer_vehicles(p_status => 'active', p_limit => 12, p_brands => array['Toyota']) r;
\t off
\echo --- FM. LA RPC ENTERA con filtros, 12 llamadas seguidas en la MISMA sesión (si la 6.ª en adelante se dispara, pasó al plan genérico)
do $$
declare
  i int; t0 timestamptz; n int; r text;
begin
  r := ''; for i in 1..12 loop t0 := clock_timestamp(); select count(*) into n from public.search_dealer_vehicles(p_limit => 12, p_brands => array['Toyota']);
    r := r || round(extract(epoch from clock_timestamp() - t0) * 1000, 1) || ' '; end loop;
  raise notice 'FM1 marca común                  ms por llamada: %', r;
  r := ''; for i in 1..12 loop t0 := clock_timestamp(); select count(*) into n from public.search_dealer_vehicles(p_limit => 12, p_brands => array['Lotus']);
    r := r || round(extract(epoch from clock_timestamp() - t0) * 1000, 1) || ' '; end loop;
  raise notice 'FM2 marca rara                   ms por llamada: %', r;
  r := ''; for i in 1..12 loop t0 := clock_timestamp(); select count(*) into n from public.search_dealer_vehicles(p_limit => 12, p_brands => array['Buick', 'Cadillac']);
    r := r || round(extract(epoch from clock_timestamp() - t0) * 1000, 1) || ' '; end loop;
  raise notice 'FM3 dos marcas medias            ms por llamada: %', r;
  r := ''; for i in 1..12 loop t0 := clock_timestamp(); select count(*) into n from public.search_dealer_vehicles(p_limit => 12, p_year_min => 1985, p_year_max => 1988);
    r := r || round(extract(epoch from clock_timestamp() - t0) * 1000, 1) || ' '; end loop;
  raise notice 'FM4 años raros                   ms por llamada: %', r;
  r := ''; for i in 1..12 loop t0 := clock_timestamp(); select count(*) into n from public.search_dealer_vehicles(p_limit => 12, p_brands => array['Toyota'], p_colors => array['Turquesa']);
    r := r || round(extract(epoch from clock_timestamp() - t0) * 1000, 1) || ' '; end loop;
  raise notice 'FM5 marca común + color raro     ms por llamada: %', r;
  r := ''; for i in 1..12 loop t0 := clock_timestamp(); select count(*) into n from public.search_dealer_vehicles(p_limit => 12, p_price_min => 350000);
    r := r || round(extract(epoch from clock_timestamp() - t0) * 1000, 1) || ' '; end loop;
  raise notice 'FM6 precio raro (cualquiera)     ms por llamada: %', r;
  r := ''; for i in 1..12 loop t0 := clock_timestamp(); select count(*) into n from public.search_dealer_vehicles(p_limit => 12);
    r := r || round(extract(epoch from clock_timestamp() - t0) * 1000, 1) || ' '; end loop;
  raise notice 'FM7 todo NULL (= M4)             ms por llamada: %', r;
  r := ''; for i in 1..12 loop t0 := clock_timestamp(); select count(*) into n from public.dealer_filter_facets();
    r := r || round(extract(epoch from clock_timestamp() - t0) * 1000, 1) || ' '; end loop;
  raise notice 'FM8 dealer_filter_facets()       ms por llamada: %', r;
end
$$;
\t on
\echo --- FG. Las guardas (22023), como las ve quien llama
\set ON_ERROR_STOP off
savepoint fg; select count(*) from public.search_dealer_vehicles(p_year_min => 2020, p_year_max => 2010); rollback to savepoint fg;
savepoint fg; select count(*) from public.search_dealer_vehicles(p_mileage_min => -1); rollback to savepoint fg;
savepoint fg; select count(*) from public.search_dealer_vehicles(p_price_condition => 'nuevo'); rollback to savepoint fg;
savepoint fg; select count(*) from public.search_dealer_vehicles(p_brands => array['Toyota', '  ']); rollback to savepoint fg;
\set ON_ERROR_STOP on
\t off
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
\echo --- J7 FILTRO marca Toyota · p1 (a medida)
explain (analyze, buffers, costs off, summary off) :q_j7;
\echo --- J8 FILTRO marca Lotus (3) · p1 (a medida)
explain (analyze, buffers, costs off, summary off) :q_j8;
\echo --- J9 FILTRO Buick + Cadillac (el peor caso: dos valores de frecuencia intermedia)
explain (analyze, buffers, costs off, summary off) :q_j9;
\echo --- J10 FILTRO precio 20-60 mil (cualquiera de los dos)
explain (analyze, buffers, costs off, summary off) :q_j10;
\echo --- J11 FILTRO Toyota + Turquesa (común + raro)
explain (analyze, buffers, costs off, summary off) :q_j11;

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

\if :tiene_idx_filtros
\else
\echo
\echo --- FX. Cuánto tarda crear los 16 índices de los filtros a :fichas fichas (lo que hará la migración sobre una tabla de ese tamaño)
\timing on
create index idx_dealer_vehicles_brand_active_order             on public.dealer_vehicles (brand, created_at desc, id desc) where is_active;
create index idx_dealer_vehicles_brand_archived_order           on public.dealer_vehicles (brand, created_at desc, id desc) where not is_active;
create index idx_dealer_vehicles_model_active_order             on public.dealer_vehicles (model, created_at desc, id desc) where is_active;
create index idx_dealer_vehicles_model_archived_order           on public.dealer_vehicles (model, created_at desc, id desc) where not is_active;
create index idx_dealer_vehicles_dealer_name_active_order       on public.dealer_vehicles (dealer_name, created_at desc, id desc) where is_active;
create index idx_dealer_vehicles_dealer_name_archived_order     on public.dealer_vehicles (dealer_name, created_at desc, id desc) where not is_active;
create index idx_dealer_vehicles_dealer_location_active_order   on public.dealer_vehicles (dealer_location, created_at desc, id desc) where is_active;
create index idx_dealer_vehicles_dealer_location_archived_order on public.dealer_vehicles (dealer_location, created_at desc, id desc) where not is_active;
create index idx_dealer_vehicles_color_active_order             on public.dealer_vehicles (color, created_at desc, id desc) where is_active;
create index idx_dealer_vehicles_color_archived_order           on public.dealer_vehicles (color, created_at desc, id desc) where not is_active;
create index idx_dealer_vehicles_year_active                    on public.dealer_vehicles (year) where is_active;
create index idx_dealer_vehicles_year_archived                  on public.dealer_vehicles (year) where not is_active;
create index idx_dealer_vehicles_mileage_active                 on public.dealer_vehicles (mileage_mi) where is_active;
create index idx_dealer_vehicles_mileage_archived               on public.dealer_vehicles (mileage_mi) where not is_active;
create index idx_dealer_vehicles_price_new                      on public.dealer_vehicles ((dealer_price_new_usd::double precision));
create index idx_dealer_vehicles_price_used                     on public.dealer_vehicles ((dealer_price_used_usd::double precision));
\timing off
\endif

rollback;
\echo
\echo === listo: ROLLBACK ===
