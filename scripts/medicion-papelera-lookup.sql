-- =============================================================================
-- MEDICIÓN: ¿el lote o la URL pegada en el cotizador USA corresponde a un
-- vehículo en la papelera? (P4 de «actualizar vehículo USA», docs/DECISIONES.md
-- 2026-10-31; regla de método en .claude/rules/escala.md).
--
-- QUÉ ES
--   Siembra :filas vehículos (50.000 por defecto, mitad Copart y mitad IAAI, con
--   las formas de URL que la gente pega), manda el 5 % a la papelera (la mitad en
--   lotes de un vehículo, la otra en lotes masivos de 25) y a 1 de cada 10 de esos
--   le crea un gemelo vivo del mismo listado (el caso §8.1 de la papelera). ANALYZE
--   y mide. Todo dentro de BEGIN … ROLLBACK: no deja nada (sí avanzan secuencias).
--
-- QUÉ MIDE (dos variantes; la elige solo, según exista vehicle_trash_lookup)
--   - SIN la función (antes): lo que hacen hoy los lookups del cotizador con un
--     listado que está en la papelera (como asesor, con RLS): cuántos de 200
--     encuentran (0: el panel dice «No está en la base todavía» y el alta lo
--     duplica), y el plan que tendría buscar entre los de la papelera sin índice.
--   - CON la función (después): los planes de cada rama de vehicle_trash_lookup
--     (corre como postgres: SECURITY DEFINER), cuántos de 200 encuentra como
--     asesor y como dueño, los bytes que viajan, y el chequeo de source_key que
--     agrega trash_restore_preview.
--
-- CÓMO CORRERLO (solo la base LOCAL; no con un e2e andando)
--   docker exec -i supabase_db_ip psql -U postgres -d postgres -X \
--     -v ON_ERROR_STOP=1 < scripts/medicion-papelera-lookup.sql
--   Después la base queda con secuencias avanzadas: rbac-smoke y
--   snapshot-freshness se miden sobre `supabase db reset` limpio.
--
-- CÓMO SE LEE (con la función)
--   Cada rama: «Index Scan using idx_vehicles_trashed_source_key» o
--   «… idx_vehicles_trashed_lot», sin «Rows Removed by Filter», filas leídas ≈
--   devueltas, buffers de una decena de páginas. 200 de 200 encontrados.
-- =============================================================================

\set ON_ERROR_STOP on
\if :{?filas}
\else
  \set filas 50000
\endif

select exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'vehicle_trash_lookup'
) as tiene_funcion \gset

\echo
\echo === :filas vehículos sembrados · vehicle_trash_lookup: :tiene_funcion ===

begin;

select id as owner_id from public.profiles where role = 'owner' order by created_at limit 1 \gset
select id as asesor_id from public.profiles where role = 'advisor' and not is_blocked
 order by created_at limit 1 \gset

-- ── 1. Siembra ──────────────────────────────────────────────────────────────
\echo
\echo --- 1. siembra
\timing on
create temp table zz_ids (i int primary key, id uuid not null) on commit drop;

with ins as (
  insert into public.vehicles (lot, name, created_by, source_url, platform)
  select
    case when s.es_copart then s.lote_copart else s.lot_iaai end,
    'ZZ PAPELERA ' || s.i,
    case when s.i % 3 = 0 then :'owner_id'::uuid else :'asesor_id'::uuid end,
    case
      when s.i % 97 = 0 then null
      when s.es_copart then replace(
        (array[
          'https://www.copart.com/lot/%L',
          'https://www.copart.com/lot/%L/clean-title-honda-civic-2019',
          'http://copart.com/lot/%L',
          'https://www.copart.com/lot/%L?intcmp=x&lang=es'
        ])[1 + (s.i / 2) % 4], '%L', s.lote_copart)
      else replace(
        (array[
          'https://www.iaai.com/VehicleDetail/%L~US',
          'http://iaai.com/vehicledetail/%L~US',
          'https://www.iaai.com/VehicleDetail/%L'
        ])[1 + (s.i / 2) % 3], '%L', s.item_iaai)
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
  ) s
  returning id, name
)
insert into zz_ids select substring(name from 13)::int, id from ins;

-- Ya, no al final: si la tabla quedó «vacía» en las estadísticas (corridas anteriores que se
-- revirtieron), los triggers de vehicles planifican un Seq Scan por fila y marcar 2.500 en la
-- papelera tarda minutos en vez de segundos.
analyze public.vehicles;

-- A la papelera: i % 40 = 0 (IAAI) → un lote por vehículo; i % 40 = 11 (Copart) → lotes
-- masivos de 25. Son el 5 %.
create temp table zz_batch1 on commit drop as
select d.k, gen_random_uuid() as id
  from (select distinct case when i % 40 = 0 then 's' || i else 'b' || (i / 1000) end as k
          from zz_ids where i % 40 in (0, 11)) d;

insert into public.trash_batches (id, kind, created_by, purge_after, summary)
select b.id, case when b.k like 's%' then 'single' else 'bulk' end,
       :'owner_id'::uuid, now() + interval '30 days', '{"zz": "medicion"}'::jsonb
  from zz_batch1 b;

update public.vehicles v
   set deleted_at = now(), deleted_by = :'owner_id'::uuid, trash_batch_id = b.id
  from zz_ids z
  join zz_batch1 b on b.k = case when z.i % 40 = 0 then 's' || z.i else 'b' || (z.i / 1000) end
 where v.id = z.id and z.i % 40 in (0, 11);

-- 1 de cada 10 en la papelera tiene un gemelo vivo del mismo listado (§8.1).
insert into public.vehicles (lot, name, created_by, source_url, platform)
select v.lot, 'ZZ PAPELERA GEMELO ' || z.i, :'asesor_id'::uuid, v.source_url, v.platform
  from zz_ids z join public.vehicles v on v.id = z.id
 where z.i % 400 in (0, 11);
\timing off

analyze public.vehicles;

select count(*) filter (where deleted_at is null) as vivos,
       count(*) filter (where deleted_at is not null) as en_papelera,
       count(*) filter (where name like 'ZZ PAPELERA GEMELO %') as gemelos_vivos,
       pg_size_pretty(pg_total_relation_size('public.vehicles')) as tamano_con_indices
  from public.vehicles where name like 'ZZ PAPELERA %';

-- La muestra: 200 listados en la papelera, con clave, SIN gemelo vivo.
create temp table zz_muestra on commit drop as
select v.id, v.source_key, v.lot, v.platform, v.trash_batch_id
  from zz_ids z join public.vehicles v on v.id = z.id
 where z.i % 40 in (0, 11) and z.i % 400 not in (0, 11) and v.source_key is not null
 order by md5(v.id::text) limit 200;
grant select on zz_muestra, zz_batch1 to authenticated;

select b.id as bulk_batch from zz_batch1 b where b.k like 'b%' order by b.k limit 1 \gset

select source_key as k_copart, lot as lot_copart from zz_muestra
 where source_key like 'copart:%' order by id limit 1 \gset
select source_key as k_iaai, lot as lot_iaai from zz_muestra
 where source_key like 'iaai:%' order by id limit 1 \gset

\if :tiene_funcion

-- ── 2. DESPUÉS: las ramas de vehicle_trash_lookup (corre como postgres) ─────
\echo
\echo --- 2a. rama por clave de origen (:k_iaai)
explain (analyze, buffers, summary on)
select v.id from public.vehicles v
 where v.source_key = :'k_iaai' and v.deleted_at is not null;

\echo
\echo --- 2b. rama por (plataforma, lote) (copart, :lot_copart)
explain (analyze, buffers, summary on)
select v.id from public.vehicles v
 where v.lot = :'lot_copart' and v.platform = 'copart' and v.deleted_at is not null;

\echo
\echo --- 2c. rama del lote sin plataforma registrada
explain (analyze, buffers, summary on)
select v.id from public.vehicles v
 where v.lot = :'lot_copart' and v.platform is null and v.deleted_at is not null;

\echo
\echo --- 2d. rama del lote suelto (sin plataforma conocida)
explain (analyze, buffers, summary on)
select v.id from public.vehicles v
 where v.lot = :'lot_copart' and v.deleted_at is not null;

\echo
\echo --- 2e. la función entera, como asesor (sólo «existe»)
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', :'asesor_id', 'role', 'authenticated')::text, true);
-- La primera llamada de la sesión planifica las sentencias de la función (catálogo): se mide
-- la segunda, que es la que paga cada pegado.
select count(*) from public.vehicle_trash_lookup(:'k_iaai', 'iaai', null);
explain (analyze, buffers, summary on)
select * from public.vehicle_trash_lookup(:'k_iaai', 'iaai', null);

\echo
\echo --- 2f. de 200 listados en la papelera, cuántos encuentra (asesor) y bytes por respuesta
select count(*) as muestra,
       count(*) filter (where r.found) as encontrados,
       count(*) filter (where r.can_restore) as restaurables__debe_ser_0,
       count(*) filter (where r.name is not null or r.batch_id is not null) as con_datos__debe_ser_0,
       max(r.bytes) as bytes_max
  from zz_muestra m
  cross join lateral (
    select count(*) > 0 as found, bool_or(t.can_restore) as can_restore,
           max(t.name) as name, max(t.batch_id::text) as batch_id,
           max(octet_length(to_jsonb(t)::text)) as bytes
      from public.vehicle_trash_lookup(
             m.source_key, m.platform,
             case when m.source_key like 'copart:%' then m.lot end) t
  ) r;

\echo
\echo --- 2g. lo mismo como dueño (con datos para restaurar)
select set_config('request.jwt.claims',
  json_build_object('sub', :'owner_id', 'role', 'authenticated')::text, true);
select count(*) as muestra,
       count(*) filter (where r.found) as encontrados,
       count(*) filter (where r.can_restore) as restaurables,
       count(*) filter (where r.batch_ok) as lote_correcto,
       max(r.bytes) as bytes_max
  from zz_muestra m
  cross join lateral (
    select count(*) > 0 as found, bool_or(t.can_restore) as can_restore,
           bool_or(t.batch_id = m.trash_batch_id and t.vehicle_id = m.id) as batch_ok,
           max(octet_length(to_jsonb(t)::text)) as bytes
      from public.vehicle_trash_lookup(
             m.source_key, m.platform,
             case when m.source_key like 'copart:%' then m.lot end) t
  ) r;

\echo
\echo --- 2h. la vista previa de un lote masivo (25 vehículos), como dueño
explain (analyze, buffers, summary on)
select public.trash_restore_preview(:'bulk_batch');
select jsonb_array_length(p->'roots') as raices,
       count(*) filter (where (r->'conflict'->>'blocking')::boolean) as bloqueantes,
       octet_length(p::text) as bytes
  from (select public.trash_restore_preview(:'bulk_batch') as p) x,
       jsonb_array_elements(p->'roots') r
 group by p;
reset role;

\echo
\echo --- 2i. el chequeo de clave repetida de trash_restore_preview (como postgres)
select v.id as gemelo_trashed, v.source_key as k_gemelo from public.vehicles v
  join zz_ids z on z.id = v.id
 where z.i % 400 in (0, 11) and v.deleted_at is not null and v.source_key is not null limit 1 \gset
explain (analyze, buffers, summary on)
select 1 from public.vehicles v2
 where v2.id <> :'gemelo_trashed' and v2.deleted_at is null and v2.source_key = :'k_gemelo';

\else

-- ── 2. ANTES: lo que hacen hoy los lookups del cotizador ───────────────────
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', :'asesor_id', 'role', 'authenticated')::text, true);

\echo
\echo --- 2a. lookupVehicleBySourceUrl con un listado en la papelera (:k_iaai), como PostgREST
explain (analyze, buffers, summary on)
select id, lot, name, image_url, auction_end_at, created_by, platform, created_at
  from public.vehicles
 where source_key = :'k_iaai' and deleted_at is null
 order by created_at, id limit 20;

\echo
\echo --- 2b. de 200 listados en la papelera, cuántos encuentran los lookups de hoy (clave o lote)
select count(*) as muestra,
       count(*) filter (where exists (
         select 1 from public.vehicles v
          where v.deleted_at is null
            and (v.source_key = m.source_key
                 or (m.source_key like 'copart:%' and v.lot = m.lot
                     and (v.platform = m.platform or v.platform is null)))
       )) as encontrados
  from zz_muestra m;

\echo
\echo --- 2c. ni siquiera sin el filtro: la RESTRICTIVE de la papelera los esconde (filas visibles)
select count(*) as visibles__0
  from public.vehicles v join zz_muestra m on m.id = v.id;
reset role;

\echo
\echo --- 2d. buscar entre los de la papelera sin índice propio (como postgres): por clave
explain (analyze, buffers, summary on)
select v.id from public.vehicles v
 where v.source_key = :'k_iaai' and v.deleted_at is not null;

\echo
\echo --- 2e. ídem por (plataforma, lote)
explain (analyze, buffers, summary on)
select v.id from public.vehicles v
 where v.lot = :'lot_copart' and v.platform = 'copart' and v.deleted_at is not null;

\endif

rollback;
