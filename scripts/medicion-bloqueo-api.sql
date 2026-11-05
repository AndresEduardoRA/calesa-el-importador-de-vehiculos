-- =============================================================================
-- MEDICIÓN: el candado «no bloqueado» de 20261105140000_bloqueo_api.sql, con volumen.
-- docs/DECISIONES.md, 2026-11-05 («el bloqueo en toda la API»); regla de método en .claude/rules/escala.md.
--
-- QUÉ ES
--   Siembra :filas vehículos (50.000 por defecto), con su historial, :filas*2 documentos, :filas/2 leads y :filas*0,6
--   cotizaciones, hace ANALYZE y mide las lecturas calientes del producto como `authenticated` (RLS aplicada), no como
--   postgres. Todo dentro de BEGIN … ROLLBACK: no deja nada (sí avanzan las secuencias).
--
-- QUÉ MIDE (cada consulta, 3 corridas; se reporta la mejor)
--   Tiempo y buffers (EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON): «Execution Time» y los bloques compartidos del nodo raíz).
--   Primero CON los candados, tal como están en la base; después, dentro de la misma transacción, SIN ellos (se borran con un
--   DROP POLICY que lee el catálogo): la diferencia es el costo de la migración. Y al final, un BLOQUEADO leyendo lo mismo.
--     L1  logistics_chain_summary(false)                      (la cadena entera; PostgREST: POST /rpc, `verify:chain-scale`)
--     L2  logistics_chain_summary(false, p_shipment_id:='none')
--     L3  logistics_admin_operations_facts(900)              (el panel de operaciones del admin)
--     V1  los 50 vehículos más nuevos                          (el listado de /vehiculos)
--     V2  search_vehicles_global('escala bloqueo 4999')       (el buscador global; índice trigram)
--     C1  leads_safe, los 50 más nuevos                        (la lista de clientes)
--     Q1  quotes, las 50 más nuevas                            (la lista de /cotizaciones)
--     P1  profiles filtrado por rol                            (el equipo)
--   Cada una, como dueño y como asesor activo; las lecturas de un bloqueado, que no devuelven filas.
--
-- CÓMO SE LEE (criterio de aprobado, escala.md §3)
--   Con candado ≈ sin candado: el mismo nodo e índice, buffers casi iguales y el tiempo en el mismo orden de magnitud. Lo que
--   NO pasa es un salto de 10× o más (así se vio, con otra forma del candado, 0,02 s → 33 s en L3). Un bloqueado devuelve 0
--   filas; cuánto cuesta ese 0 se reporta aparte (el filtro no corta el scan: queda anotado como residuo).
--
-- CÓMO CORRERLO (sólo la base LOCAL: crea 50.000 filas aunque las deshaga)
--   docker exec -i supabase_db_ip psql -U postgres -d postgres -X -v ON_ERROR_STOP=1 < scripts/medicion-bloqueo-api.sql
--   Otro volumen: agregar -v filas=100000. Después de medir, `supabase db reset` (rbac-smoke y snapshot-freshness se miden
--   sobre una base limpia).
-- =============================================================================

\set ON_ERROR_STOP on
\if :{?filas}
\else
  \set filas 50000
\endif

\echo
\echo === :filas vehículos sembrados ===

begin;

-- ── 1. Siembra ──────────────────────────────────────────────────────────────
select (select id from public.profiles where role = 'owner'   and not is_blocked order by id limit 1) as v_owner,
       (select id from public.profiles where role = 'advisor' and not is_blocked and is_active order by id limit 1) as v_adv,
       (select id from public.profiles where role = 'advisor' and is_blocked order by id limit 1) as v_blk,
       (select id from public.document_types order by id limit 1) as v_doctype \gset

-- Las fases de la cadena, en orden: los vehículos se reparten entre ellas.
create temp table _fases on commit drop as
  select row_number() over (order by sort_order) - 1 as n, id
    from public.vehicle_states where is_logistics_phase and is_active and not is_final;
select count(*) as n_fases from _fases \gset

\echo
\echo --- 1. siembra
\timing on
insert into public.vehicles (id, lot, name, created_by, updated_by, current_state_id)
select ('b10c0000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid,
       'ZZBL-' || i, 'ZZ escala bloqueo ' || i,
       case i % 3 when 0 then :'v_adv'::uuid else :'v_owner'::uuid end,
       :'v_owner'::uuid,
       (select id from _fases where n = i % :n_fases)
  from generate_series(1, :filas) i;
insert into public.vehicle_state_history (vehicle_id, to_state_id, changed_at)
select v.id, v.current_state_id, now() - (v.lot_n % 90 || ' days')::interval
  from (select id, current_state_id, substr(lot, 6)::int as lot_n from public.vehicles where lot like 'ZZBL-%') v;
insert into public.vehicle_documents (vehicle_id, document_type_id, status)
select v.id, :'v_doctype'::uuid, case d when 1 then 'approved' else 'uploaded' end
  from public.vehicles v cross join generate_series(1, 2) d where v.lot like 'ZZBL-%';
insert into public.leads (full_name, primary_phone, created_by)
select 'ZZ cliente ' || i, '+5917' || lpad(i::text, 7, '0'), case i % 2 when 0 then :'v_adv'::uuid else :'v_owner'::uuid end
  from generate_series(1, :filas / 2) i;
-- (un trigger de leads ya crea la fila de lead_advisors del creador: el asesor ve los suyos)
insert into public.quotes (created_by, import_source, kind, status, title)
select case i % 3 when 0 then :'v_adv'::uuid else :'v_owner'::uuid end, 'usa', 'preliminary', 'active', 'ZZ cotización ' || i
  from generate_series(1, (:filas * 6) / 10) i;
\timing off
analyze public.vehicles; analyze public.vehicle_state_history; analyze public.vehicle_documents;
analyze public.leads; analyze public.lead_advisors; analyze public.quotes;

select (select count(*) from public.vehicles where lot like 'ZZBL-%') as vehiculos,
       (select count(*) from public.vehicle_documents) as documentos,
       (select count(*) from public.leads) as leads,
       (select count(*) from public.quotes) as cotizaciones,
       (select count(*) from pg_policies where policyname like '%: no bloqueado%' or policyname like 'no_bloqueado_%') as candados;

-- ── 2. El medidor ───────────────────────────────────────────────────────────
-- Corre p_sql como p_uid (authenticated), 3 veces con EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON), y devuelve la mejor.
create function pg_temp.medir(p_label text, p_uid uuid, p_sql text) returns void
language plpgsql as $f$
declare
  v_best numeric := null; v_buf bigint := null; v_t numeric; v_b bigint; v_j jsonb; v_rows bigint; i integer;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  execute 'set local statement_timeout = 0';
  for i in 1..3 loop
    execute 'explain (analyze, buffers, format json, timing off) ' || p_sql into v_j;
    v_t := (v_j -> 0 ->> 'Execution Time')::numeric;
    v_b := coalesce((v_j -> 0 -> 'Plan' ->> 'Shared Hit Blocks')::bigint, 0) + coalesce((v_j -> 0 -> 'Plan' ->> 'Shared Read Blocks')::bigint, 0);
    v_rows := (v_j -> 0 -> 'Plan' ->> 'Actual Rows')::bigint;
    if v_best is null or v_t < v_best then v_best := v_t; v_buf := v_b; end if;
  end loop;
  execute 'reset role';
  raise notice 'MED|%|%|ms=%|buffers=%|filas=%', p_label, left(p_uid::text, 4), round(v_best, 1), v_buf, v_rows;
end
$f$;

create function pg_temp.bateria(p_etiqueta text, p_uid uuid) returns void
language plpgsql as $f$
begin
  perform pg_temp.medir(p_etiqueta || ' L1 chain_summary', p_uid, 'select * from public.logistics_chain_summary(false)');
  perform pg_temp.medir(p_etiqueta || ' L2 chain_summary shipment=none', p_uid, 'select * from public.logistics_chain_summary(false, null, null, ''none'')');
  perform pg_temp.medir(p_etiqueta || ' L3 admin_operations_facts(900)', p_uid, 'select * from public.logistics_admin_operations_facts(900)');
  perform pg_temp.medir(p_etiqueta || ' V1 vehicles 50 nuevos', p_uid, 'select * from public.vehicles where deleted_at is null order by created_at desc, id limit 50');
  perform pg_temp.medir(p_etiqueta || ' V2 search_vehicles_global', p_uid, 'select * from public.search_vehicles_global(''escala bloqueo 4999'', 20)');
  perform pg_temp.medir(p_etiqueta || ' C1 leads_safe 50 nuevos', p_uid, 'select * from public.leads_safe order by created_at desc, id limit 50');
  perform pg_temp.medir(p_etiqueta || ' Q1 quotes 50 nuevas', p_uid, 'select * from public.quotes order by created_at desc, id limit 50');
  perform pg_temp.medir(p_etiqueta || ' P1 profiles por rol', p_uid, 'select * from public.profiles where role = ''advisor''');
end
$f$;

-- ── 3. CON candados ─────────────────────────────────────────────────────────
\echo
\echo --- 3. CON los candados (la base como queda con la migración)
select pg_temp.bateria('CON   owner  ', :'v_owner'::uuid);
select pg_temp.bateria('CON   asesor ', :'v_adv'::uuid);
select pg_temp.bateria('CON   BLOQUEADO', :'v_blk'::uuid);

-- ── 4. SIN candados (los borra, sólo dentro de esta transacción) ────────────
do $$
declare r record;
begin
  for r in select schemaname, tablename, policyname from pg_policies
            where policyname like '%: no bloqueado%' or policyname like 'no_bloqueado_%' loop
    execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end $$;
select count(*) as candados_que_quedan from pg_policies where policyname like '%: no bloqueado%' or policyname like 'no_bloqueado_%';
analyze public.vehicles;

\echo
\echo --- 4. SIN los candados (la base de antes)
select pg_temp.bateria('SIN   owner  ', :'v_owner'::uuid);
select pg_temp.bateria('SIN   asesor ', :'v_adv'::uuid);
select pg_temp.bateria('SIN   BLOQUEADO', :'v_blk'::uuid);

rollback;
