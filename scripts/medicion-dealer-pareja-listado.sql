-- =============================================================================
-- MEDICIÓN: el listado de /cotizaciones con la pareja dealer 20/40 pies, con volumen.
-- docs/dealer-pareja.md §6.1 y §6.5 (P2), docs/DECISIONES.md 2026-11-04; regla de método en
-- .claude/rules/escala.md.
--
-- QUÉ ES
--   Siembra :filas cotizaciones (50.000 por defecto) de los cuatro orígenes — usa con vehículo, china,
--   office y dealer — y mide, como un asesor autenticado (RLS aplicada, no como postgres), las
--   consultas que manda la aplicación. Todo dentro de BEGIN … ROLLBACK: no deja nada (avanzan las
--   secuencias). La mitad de las dealer son PAREJAS REALES: las dos filas con el mismo `created_at`,
--   `dealer_pair_id`, título, lead y estado, una de 20 y otra de 40; el resto, sueltas. Un tercio de
--   las fechas se trunca al minuto para que haya empates como en la realidad.
--
-- QUÉ MIDE (las dos formas conviven en el script; la nueva sólo usa el índice si existe)
--   A. Listado, tal como lo manda PostgREST (embeds lead/creator/vehicle por LEFT JOIN LATERAL,
--      LIMIT/OFFSET y el conteo exacto que acompaña con Prefer: count=exact):
--        VIEJA  order by created_at desc                                       (sin desempate)
--        NUEVA  where deleted_at is null
--               order by created_at desc, dealer_pair_id desc nulls last,
--                        dealer_container asc, id desc                          (§6.1 + §6.5)
--      página 1 (offset 0) y una profunda (offset 10.000).
--   B. Paso 1 del colapsado por vehículo (`id, vehicle_id, created_at … limit 2000`): PostgREST corta
--      en max_rows = 1000, así que la aplicación pide 2000 y recibe 1000 (deuda §6.7: se anota, no se
--      arregla acá). Se mide pidiendo 1000 y se imprime cuántas cotizaciones hay.
--   C. La hidratación de la hermana: `where dealer_pair_id = any(<20 pares de una página>)`.
--   D. El monto del lead: `where lead_id = any(<40 leads>) order by …`, vieja y nueva.
--   E. Que el orden nuevo deja a cada pareja contigua y con la de 20 primero (sobre las 50.000 filas).
--   F. (P4) La lectura que `/cotizaciones/[id]/editar` suma al abrir una pareja: `getDealerPairForEdit`,
--      `where dealer_pair_id = <uno>` (dos filas: el índice único parcial `quotes_dealer_pair_container_key`
--      la sostiene). Es la ÚNICA lectura nueva de esa página (docs/dealer-pareja.md §3.4).
--   Por consulta: nodos, índice, si hubo Seq Scan, `Rows Removed by Filter`, filas leídas de `quotes`
--   (hijos incluidos), buffers, milisegundos y bytes del JSON de una página.
--
-- CÓMO CORRERLO (solo la base LOCAL: crea 50.000 filas aunque las deshaga)
--   docker exec -i supabase_db_ip psql -U postgres -d postgres -X -v ON_ERROR_STOP=1 \
--     < scripts/medicion-dealer-pareja-listado.sql 2>&1 | tee /ruta/salida.txt
--   Otro volumen: -v filas=100000. Corrida ANTES de la migración 20261104130000 = sin
--   quotes_list_order_idx; DESPUÉS = con él. No correr con un e2e andando; la base queda con las
--   secuencias avanzadas (rbac-smoke y snapshot-freshness se miden sobre `supabase db reset`).
--
-- CÓMO SE LEE
--   Esperado CON el índice: «Index Scan using quotes_list_order_idx» en A (VIEJA incluida: el
--   prefijo created_at desc la sostiene), sin Seq Scan, `Rows Removed by Filter` = 0, filas leídas ≈
--   offset + 20 (el desplazamiento recorre lo que salta, por diseño: §6.2 pagina por OFFSET) y
--   buffers de una decena en la página 1. El conteo exacto (A·count) es un `count(*)` de toda la
--   tabla: sin mapa de visibilidad (filas recién sembradas) el planificador elige Seq Scan aunque
--   exista el índice parcial; se imprime también con enable_seqscan = off para ver el piso.
--   Esperado SIN el índice: Sort de las 50.000 filas (VIEJA y NUEVA).
--   Los filtros del panel (fuente, estado, rango de total…) se aplican como filtro sobre el mismo
--   recorrido: ahí `Rows Removed by Filter` > 0 es esperable y no se mide acá.
-- =============================================================================

\set ON_ERROR_STOP on
\set VERBOSITY terse
\if :{?filas}
\else
  \set filas 50000
\endif

select to_regclass('public.quotes_list_order_idx') is not null as tiene_indice \gset

\echo
\echo === :filas cotizaciones · quotes_list_order_idx presente: :tiene_indice ===

begin;

-- ── 1. Siembra ──────────────────────────────────────────────────────────────
-- session_replication_role = replica apaga los triggers (audit_logs, revisiones, el chequeo diferido de la
-- pareja) y las FK: la siembra construye parejas válidas y E las verifica más abajo.
select string_agg(format('%L', id), ',' order by id) as perfiles
  from (select id from public.profiles order by id limit 5) p \gset
select (select id from public.profiles where role = 'owner' order by created_at limit 1) as dueno \gset

select (:filas * 12 / 100) as n_parejas,
       (:filas * 3 / 100)  as n_dealer_sueltas,
       (:filas * 41 / 100) as n_usa,
       (:filas * 20 / 100) as n_china,
       (:filas - 2 * (:filas * 12 / 100) - (:filas * 3 / 100) - (:filas * 41 / 100) - (:filas * 20 / 100)) as n_office,
       greatest(:filas / 10, 100) as n_leads,
       greatest(:filas / 6, 100)  as n_vehiculos \gset

\echo
\echo --- 1. siembra: :n_parejas parejas (=2x filas), :n_dealer_sueltas dealer sueltas, :n_usa usa, :n_china china, :n_office office
\timing on
set local session_replication_role = replica;

insert into public.leads (full_name, primary_phone, created_by)
select 'ZZ MED lead ' || i, '7' || lpad(i::text, 7, '0'), :'dueno'::uuid
  from generate_series(1, :n_leads) i;

insert into public.vehicles (lot, name, created_by)
select 'ZZMED' || i, 'ZZ MED vehiculo ' || i, :'dueno'::uuid
  from generate_series(1, :n_vehiculos) i;

create temp table med_leads on commit drop as
  select row_number() over (order by id) as n, id from public.leads where full_name like 'ZZ MED lead %';
create temp table med_vehiculos on commit drop as
  select row_number() over (order by id) as n, id from public.vehicles where lot like 'ZZMED%';
create unique index on med_leads (n);
create unique index on med_vehiculos (n);

-- Las parejas: UNA fecha, UN id, UN título, UN lead y UN estado por pareja; el contenedor es lo que cambia.
insert into public.quotes
  (created_by, created_at, updated_at, title, import_source, kind, status, lead_id,
   dealer_container, dealer_pair_id, computed_total_usd, computed_total_usd_blue, computed_total_bob, blue_dollar)
select (array[:perfiles]::uuid[])[1 + p.g % 5],
       p.ts, p.ts, 'ZZ MED pareja ' || p.g, 'dealer', 'preliminary',
       case when p.g % 20 = 0 then 'invalid' else 'active' end,
       case when p.g % 10 = 0 then null else (select id from med_leads where n = 1 + (p.g * 7919) % :n_leads) end,
       c.cont, p.pid,
       round((9000 + (p.g * 37) % 40000)::numeric * case c.cont when 40 then 1.8 else 1 end, 2),
       round((9000 + (p.g * 37) % 40000)::numeric * case c.cont when 40 then 1.8 else 1 end * 1.02, 2),
       round((9000 + (p.g * 37) % 40000)::numeric * case c.cont when 40 then 1.8 else 1 end * 1.02 * 12.3, 2),
       12.3
  from (
    select g, gen_random_uuid() as pid,
           case when g % 3 = 0 then date_trunc('minute', t) else t end as ts
      from (select g, timestamptz '2026-11-01 12:00+00' - random() * interval '730 days' as t
              from generate_series(1, :n_parejas) g) s
  ) p
  cross join (values (20), (40)) c(cont);

-- Todo lo demás: sueltas de los cuatro orígenes.
insert into public.quotes
  (created_by, created_at, updated_at, title, import_source, kind, status, lead_id, vehicle_id,
   dealer_container, computed_total_usd, computed_total_usd_blue, computed_total_bob, blue_dollar)
select (array[:perfiles]::uuid[])[1 + i % 5],
       s.ts, s.ts, 'ZZ MED ' || s.origen || ' ' || i, s.origen, 'preliminary',
       case when i % 25 = 0 then 'invalid' else 'active' end,
       case when i % 10 = 0 then null else (select id from med_leads where n = 1 + (i * 104729) % :n_leads) end,
       case when s.origen = 'usa' then (select id from med_vehiculos where n = 1 + (i * 31) % :n_vehiculos) end,
       case when s.origen = 'dealer' then 20 + 20 * (i % 2) end,
       s.total, round(s.total * 1.02, 2), round(s.total * 1.02 * 12.3, 2), 12.3
  from (
    select i,
           case when i <= :n_dealer_sueltas then 'dealer'
                when i <= :n_dealer_sueltas + :n_usa then 'usa'
                when i <= :n_dealer_sueltas + :n_usa + :n_china then 'china'
                else 'office' end as origen,
           round((5000 + random() * 75000)::numeric, 2) as total,
           case when i % 3 = 0 then date_trunc('minute', t) else t end as ts
      from (select i, timestamptz '2026-11-01 12:00+00' - random() * interval '730 days' as t
              from generate_series(1::bigint, :filas - 2 * :n_parejas) i) s0
  ) s;

set local session_replication_role = origin;
\timing off

-- Estadísticas justo tras sembrar (memoria: tras corridas revertidas las tablas quedan «vacías» y se planifica mal).
analyze public.quotes;
analyze public.leads;
analyze public.vehicles;

select count(*) as cotizaciones,
       count(*) filter (where import_source = 'usa') as usa,
       count(*) filter (where import_source = 'china') as china,
       count(*) filter (where import_source = 'office') as office,
       count(*) filter (where import_source = 'dealer' and dealer_pair_id is not null) as dealer_en_pareja,
       count(*) filter (where import_source = 'dealer' and dealer_pair_id is null) as dealer_sueltas,
       count(distinct dealer_pair_id) as parejas,
       pg_size_pretty(pg_total_relation_size('public.quotes')) as tamano_con_indices
  from public.quotes where title like 'ZZ MED %';

-- Las parejas sembradas son válidas: 2 filas, un 20 y un 40, iguales en lo compartido.
select count(*) as parejas_invalidas
  from (select dealer_pair_id
          from public.quotes where dealer_pair_id is not null
         group by dealer_pair_id
        having count(*) <> 2
            or count(distinct dealer_container) <> 2
            or count(distinct created_at) <> 1
            or count(distinct title) <> 1
            or count(distinct status) <> 1
            or count(distinct coalesce(lead_id::text, '')) <> 1) x;

-- Los insumos de las consultas C y D (se eligen antes de cambiar de rol).
select format('%L', array_agg(pid)) as pares
  from (select distinct dealer_pair_id as pid from public.quotes
         where dealer_pair_id is not null order by 1 limit 20) x \gset
select format('%L', (select dealer_pair_id from public.quotes where dealer_pair_id is not null
                       order by md5(dealer_pair_id::text) limit 1)) as un_par \gset
select format('%L', array_agg(lead_id)) as leads
  from (select lead_id from public.quotes where lead_id is not null
         group by lead_id order by md5(lead_id::text) limit 40) x \gset

-- ── 2. Las consultas, como la aplicación las manda ─────────────────────────
\set embeds 'left join lateral (select ls.id, ls.full_name from public.leads_safe ls where ls.id = q.lead_id) as lead on true left join lateral (select p.handle, p.full_name from public.profiles p where p.id = q.created_by) as creator on true left join lateral (select v.id, v.name, v.lot from public.vehicles v where v.id = q.vehicle_id) as vehicle on true'
\set cols 'select q.*, row_to_json(lead.*) as lead, row_to_json(creator.*) as creator, row_to_json(vehicle.*) as vehicle from public.quotes q '
\set ord_vieja 'order by q.created_at desc'
\set ord_nueva 'order by q.created_at desc, q.dealer_pair_id desc nulls last, q.dealer_container asc, q.id desc'
\set q_p1_vieja  :cols :embeds ' ' :ord_vieja ' limit 20 offset 0'
\set q_p1_nueva  :cols :embeds ' where q.deleted_at is null ' :ord_nueva ' limit 20 offset 0'
\set q_pd_vieja  :cols :embeds ' ' :ord_vieja ' limit 20 offset 10000'
\set q_pd_nueva  :cols :embeds ' where q.deleted_at is null ' :ord_nueva ' limit 20 offset 10000'
\set q_cuenta    'select count(*) from public.quotes q where q.deleted_at is null'
\set q_colapso   'select q.id, q.vehicle_id, q.created_at from public.quotes q where q.deleted_at is null ' :ord_nueva ' limit 1000'
\set q_colapso_v 'select q.id, q.vehicle_id, q.created_at from public.quotes q ' :ord_vieja ' limit 1000'
\set q_hidrata   :cols :embeds ' where q.dealer_pair_id = any(' :pares '::uuid[])'
\set q_editar   'select q.id, q.dealer_container, q.transport, q.hybrid_export_cost, q.dealer_destination, q.updated_at from public.quotes q where q.dealer_pair_id = ' :un_par '::uuid'
\set q_monto_v   'select q.lead_id, q.created_at, q.computed_total_usd_blue from public.quotes q where q.lead_id = any(' :leads '::uuid[]) order by q.created_at desc'
\set q_monto_n   'select q.lead_id, q.created_at, q.computed_total_usd_blue, q.dealer_container, q.id from public.quotes q where q.lead_id = any(' :leads '::uuid[]) ' :ord_nueva

-- Un renglón por consulta: nodos, índices, Seq Scan, filas quitadas por filtro (sobre `quotes` y sobre el resto),
-- filas leídas de `quotes`, buffers y milisegundos. Corre con los derechos de quien llama (authenticated), así
-- que mide con RLS. Recorre el árbol del plan a mano: un jsonb_path con `**` visita cada nodo dos veces.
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
  select format('%s | nodos=%s | indices=%s | seq_scan_quotes=%s | quitadas_quotes=%s (otras=%s) | leidas_quotes=%s | devueltas=%s | buffers_quotes=%s de %s | ms=%s',
           rpad(etiqueta, 24),
           string_agg(distinct n ->> 'Node Type', ','),
           coalesce(string_agg(distinct n ->> 'Index Name', ','), '-'),
           coalesce(bool_or((n ->> 'Node Type') like '%Seq Scan%') filter (where n ->> 'Relation Name' = 'quotes'), false),
           coalesce(sum((n ->> 'Rows Removed by Filter')::numeric) filter (where n ->> 'Relation Name' = 'quotes'), 0),
           coalesce(sum((n ->> 'Rows Removed by Filter')::numeric) filter (where n ->> 'Relation Name' is distinct from 'quotes'), 0),
           coalesce(sum((n ->> 'Actual Rows')::numeric * (n ->> 'Actual Loops')::numeric
                        + coalesce((n ->> 'Rows Removed by Filter')::numeric, 0))
                    filter (where n ->> 'Relation Name' = 'quotes'), 0),
           j #>> '{0,Plan,Actual Rows}',
           coalesce(sum((n ->> 'Shared Hit Blocks')::numeric + (n ->> 'Shared Read Blocks')::numeric)
                    filter (where n ->> 'Relation Name' = 'quotes'), 0),
           (j #>> '{0,Plan,Shared Hit Blocks}')::int + (j #>> '{0,Plan,Shared Read Blocks}')::int,
           round((j #>> '{0,Execution Time}')::numeric, 1))
    into r
    from nodos;
  return r;
end
$f$;

-- Las consultas se miden como un asesor (RLS aplicada), no como postgres.
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}',
  true);
set local statement_timeout = 0;

\echo
\echo --- A. listado · resumen (plan completo más abajo)
\t on
select pg_temp.resumen('A p1 VIEJA', :'q_p1_vieja');
select pg_temp.resumen('A p1 NUEVA', :'q_p1_nueva');
select pg_temp.resumen('A profunda VIEJA', :'q_pd_vieja');
select pg_temp.resumen('A profunda NUEVA', :'q_pd_nueva');
select pg_temp.resumen('A conteo exacto', :'q_cuenta');
set local enable_seqscan = off;
select pg_temp.resumen('A conteo (sin seqscan)', :'q_cuenta');
reset enable_seqscan;

\echo
\echo --- B. paso 1 del colapsado: la aplicación pide 2000, PostgREST (max_rows) devuelve a lo sumo 1000
select count(*) as cotizaciones_visibles from public.quotes q where q.deleted_at is null;
select pg_temp.resumen('B colapso VIEJA', :'q_colapso_v');
select pg_temp.resumen('B colapso NUEVA', :'q_colapso');

\echo
\echo --- C. hidratación de la hermana (20 pares = 40 filas) · D. monto del lead (40 leads)
select pg_temp.resumen('C hidratacion', :'q_hidrata');
select pg_temp.resumen('D monto VIEJA', :'q_monto_v');
select pg_temp.resumen('D monto NUEVA', :'q_monto_n');
select count(*) as filas_que_trae_el_monto from public.quotes q where q.lead_id = any(:leads::uuid[]);

\echo
\echo --- F. el editor de una pareja: sus dos filas por dealer_pair_id (esperado: Index Scan en quotes_dealer_pair_container_key, 2 filas)
select pg_temp.resumen('F editar pareja', :'q_editar');

\t off
\echo
\echo --- bytes que viajan por página (to_jsonb de la fila con sus embeds)
select 'p1 NUEVA' as pagina, count(*) as filas, sum(octet_length(to_jsonb(t)::text)) as bytes,
       round(avg(octet_length(to_jsonb(t)::text))) as bytes_por_fila
  from (:q_p1_nueva) t;
select 'profunda NUEVA' as pagina, count(*) as filas, sum(octet_length(to_jsonb(t)::text)) as bytes
  from (:q_pd_nueva) t;
select 'monto NUEVA' as pagina, count(*) as filas, sum(octet_length(to_jsonb(t)::text)) as bytes
  from (:q_monto_n) t;

\echo
\echo --- E. con el orden nuevo cada pareja queda contigua (distancia 1) y con la de 20 primero
select count(*) as parejas, count(*) filter (where max_rn - min_rn <> 1) as no_contiguas,
       count(*) filter (where cont_primera <> 20) as con_el_40_primero
  from (
    select dealer_pair_id,
           min(rn) as min_rn, max(rn) as max_rn,
           (array_agg(dealer_container order by rn))[1] as cont_primera
      from (select q.dealer_pair_id, q.dealer_container,
                   row_number() over (:ord_nueva) as rn
              from public.quotes q where q.deleted_at is null) o
     where dealer_pair_id is not null
     group by dealer_pair_id
  ) z;

\echo
\echo --- planes completos (EXPLAIN ANALYZE, BUFFERS)
\echo ... A p1 VIEJA
explain (analyze, buffers, costs off) :q_p1_vieja;
\echo ... A p1 NUEVA
explain (analyze, buffers, costs off) :q_p1_nueva;
\echo ... A profunda NUEVA (offset 10000)
explain (analyze, buffers, costs off) :q_pd_nueva;
\echo ... C hidratación
explain (analyze, buffers, costs off) :q_hidrata;
\echo ... D monto NUEVA
explain (analyze, buffers, costs off) :q_monto_n;
\echo ... F editar pareja (las dos filas de una pareja)
explain (analyze, buffers, costs off) :q_editar;

rollback;
\echo
\echo === listo: ROLLBACK, nada queda sembrado ===
