-- =============================================================================
-- MEDICIÓN: la guarda de bloqueo de las trece DEFINER de lectura de 20261105150000_bloqueo_api_lecturas.sql, con volumen.
-- docs/DECISIONES.md, 2026-11-05 («las sesiones y el cierre de las lecturas DEFINER»); regla de método en .claude/rules/escala.md.
--
-- QUÉ ES
--   Siembra :filas leads (50.000 por defecto) y :filas vehículos con su historial, hace ANALYZE y mide como `authenticated`
--   (RLS aplicada), no como postgres, las lecturas que pasan por una de las trece funciones. Todo dentro de BEGIN … ROLLBACK.
--   NO crea ni borra nada de la migración: se corre dos veces, ANTES de aplicar 20261105150000 y DESPUÉS, y se comparan.
--
-- QUÉ MIDE (cada consulta, 3 corridas; se reporta la mejor)
--   C1  leads_safe, los 50 más nuevos        (la lista de clientes: get_lead_phone × 50)
--   C2  leads_safe, count(*) exacto           (el contador de la lista: no evalúa la columna del teléfono)
--   C3  leads_safe, TODO el ámbito proyectando el teléfono (el peor caso: get_lead_phone × todas las filas visibles)
--   C4  get_lead_phones de un lead            (la ficha)
--   L1  logistics_chain_summary(false)        (llama a _vehicle_parts_wait por vehículo y requisito)
--   L2  logistics_admin_operations_facts(900) (el panel de operaciones del admin)
--   W1  vehicle_waits / vehicle_wait_status de 50 vehículos
--   Cada una, como dueño y como asesor activo; las de lectura de un bloqueado devuelven NULL o cero filas (se reporta aparte).
--   De C1 y C3 se imprime además el plan (EXPLAIN ANALYZE, BUFFERS) del dueño: la FORMA es lo que decide, no el tiempo.
--
-- CÓMO SE LEE (criterio de aprobado, escala.md §3)
--   Antes ≈ después: el mismo plan y nodos, buffers iguales y el tiempo en el mismo orden de magnitud para un ACTIVO.
--   Un salto de 10× o más es la señal de que la guarda por fila degrada la lectura.
--
-- CÓMO CORRERLO (sólo la base LOCAL: crea 50.000 filas aunque las deshaga)
--   docker exec -i supabase_db_ip psql -U postgres -d postgres -X -v ON_ERROR_STOP=1 < scripts/medicion-bloqueo-lecturas.sql
--   Otro volumen: -v filas=100000. Después de medir, `supabase db reset` (rbac-smoke y snapshot-freshness se miden sobre una
--   base limpia).
-- =============================================================================

\set ON_ERROR_STOP on
\if :{?filas}
\else
  \set filas 50000
\endif

\echo
\echo === :filas leads y :filas vehículos sembrados ===

begin;

select (select id from public.profiles where role = 'owner'   and not is_blocked order by id limit 1) as v_owner,
       (select id from public.profiles where role = 'advisor' and not is_blocked and is_active order by id limit 1) as v_adv,
       (select id from public.profiles where role = 'advisor' and is_blocked order by id limit 1) as v_blk,
       (select id from public.document_types order by id limit 1) as v_doctype \gset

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
-- Un trigger de leads crea la fila de lead_advisors del creador: el asesor ve y ve completo el teléfono de los suyos.
insert into public.leads (full_name, primary_phone, created_by)
select 'ZZ cliente ' || i, '+5917' || lpad(i::text, 7, '0'), case i % 2 when 0 then :'v_adv'::uuid else :'v_owner'::uuid end
  from generate_series(1, :filas) i;
insert into public.follow_ups (lead_id, advisor_id, summary)
select l.id, l.created_by, 'ZZ seguimiento' from public.leads l where l.full_name like 'ZZ cliente %' and l.creator_seq % 3 = 0;
\timing off
analyze public.vehicles; analyze public.vehicle_state_history; analyze public.vehicle_documents;
analyze public.leads; analyze public.lead_advisors; analyze public.follow_ups;

select (select count(*) from public.vehicles where lot like 'ZZBL-%') as vehiculos,
       (select count(*) from public.leads) as leads,
       (select count(*) from public.lead_advisors) as lead_advisors,
       (select pg_get_functiondef('public.get_lead_phone(uuid)'::regprocedure) like '%caller_is_blocked%') as con_guarda_de_lectura;

select id as v_lead from public.leads where full_name = 'ZZ cliente 4999' limit 1 \gset
select id as v_veh1 from public.vehicles where lot = 'ZZBL-1' \gset

create function pg_temp.medir(p_label text, p_uid uuid, p_sql text, p_plan boolean default false) returns void
language plpgsql as $f$
declare
  v_best numeric := null; v_buf bigint := null; v_t numeric; v_b bigint; v_j jsonb; v_rows bigint; i integer; v_txt text; v_line text;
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
  raise notice 'MED|%|%|ms=%|buffers=%|filas=%', p_label, left(p_uid::text, 4), round(v_best, 1), v_buf, v_rows;
  if p_plan then
    for v_line in execute 'explain (analyze, buffers, costs off, timing off, summary off) ' || p_sql loop
      v_txt := coalesce(v_txt || E'\n', '') || '    ' || v_line;
    end loop;
    raise notice E'PLAN|%\n%', p_label, v_txt;
  end if;
  execute 'reset role';
end
$f$;

create function pg_temp.bateria(p_etiqueta text, p_uid uuid, p_plan boolean, p_lead uuid) returns void
language plpgsql as $f$
begin
  perform pg_temp.medir(p_etiqueta || ' C1 leads_safe 50 nuevos', p_uid, 'select * from public.leads_safe order by created_at desc, id limit 50', p_plan);
  perform pg_temp.medir(p_etiqueta || ' C2 leads_safe count', p_uid, 'select count(*) from public.leads_safe');
  perform pg_temp.medir(p_etiqueta || ' C3 leads_safe TODO con teléfono', p_uid, 'select count(primary_phone) from public.leads_safe', p_plan);
  perform pg_temp.medir(p_etiqueta || ' C4 get_lead_phones', p_uid, format('select public.get_lead_phones(%L)', p_lead));
  perform pg_temp.medir(p_etiqueta || ' L1 chain_summary', p_uid, 'select * from public.logistics_chain_summary(false)');
  perform pg_temp.medir(p_etiqueta || ' L2 admin_operations_facts(900)', p_uid, 'select * from public.logistics_admin_operations_facts(900)');
  perform pg_temp.medir(p_etiqueta || ' W1 vehicle_waits 50', p_uid,
    'select * from public.vehicle_waits((select array_agg(id) from (select id from public.vehicles where lot like ''ZZBL-%'' order by lot limit 50) x))');
  perform pg_temp.medir(p_etiqueta || ' W2 vehicle_wait_status 50', p_uid,
    'select * from public.vehicle_wait_status((select array_agg(id) from (select id from public.vehicles where lot like ''ZZBL-%'' order by lot limit 50) x))');
end
$f$;

\echo
\echo --- 2. mediciones (la base tal como está: con o sin 20261105150000, según la línea con_guarda_de_lectura de arriba)
select pg_temp.bateria('owner  ', :'v_owner'::uuid, true, :'v_lead'::uuid);
select pg_temp.bateria('asesor ', :'v_adv'::uuid, false, :'v_lead'::uuid);
select pg_temp.bateria('BLOQUEADO', :'v_blk'::uuid, false, :'v_lead'::uuid);

rollback;
