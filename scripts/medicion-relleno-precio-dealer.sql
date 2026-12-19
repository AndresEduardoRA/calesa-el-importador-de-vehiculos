-- =============================================================================
-- Ensayo del relleno de 20261105136000_dealer_precio_nuevo_usado.sql a escala (.claude/rules/escala.md §3.5;
-- `docs/DECISIONES.md` › «Compra dealer USA», D5).
--
-- QUÉ MIDE
--   El relleno de la migración (dealer_price_usd → dealer_price_new_usd) sobre 50.000 fichas: cuánto tarda, que no escribe
--   en audit_logs, que NO mueve la fecha de ninguna ficha (el trigger viejo no dispara: el UPDATE no nombra sus columnas) y
--   que una segunda pasada no cambia nada. Después, que la lista de la RPC sigue con el mismo plan.
--
-- CÓMO
--   La base local ya tiene la migración aplicada, así que el script vuelve, DENTRO de su transacción, al estado de antes
--   (sin las dos columnas, con el CHECK y el trigger de la fecha de 20261105120000), siembra 50.000 fichas con la forma real
--   (un precio en ~70 %, con su fecha) y repite los pasos 1 a 4 y 7 de la migración tal cual. Todo en BEGIN … ROLLBACK.
--
--   docker exec -i supabase_db_ip psql -U postgres -d postgres -X < scripts/medicion-relleno-precio-dealer.sql
--   Otro volumen: -v fichas=100000. No correr con un e2e andando (toma un lock de la tabla mientras dura).
--
-- CÓMO SE LEE
--   relleno: filas copiadas = fichas con precio; audit_logs igual antes y después; fechas movidas = 0; segunda pasada = 0
--   filas. Lista: Index Scan sobre idx_dealer_vehicles_active_order, sin Seq Scan, filas leídas ≈ devueltas.
-- =============================================================================

\set ON_ERROR_STOP on
\set VERBOSITY terse
\if :{?fichas}
\else
  \set fichas 50000
\endif

\echo
\echo === ensayo del relleno de 20261105136000 con :fichas fichas ===

begin;

select (select id from public.profiles where role = 'owner' order by created_at limit 1) as dueno \gset

-- ── 0. El estado de ANTES de la migración (sólo lo que la migración toca de dealer_vehicles) ──────────────────
drop trigger trg_dealer_vehicles_price_date on public.dealer_vehicles;
alter table public.dealer_vehicles drop constraint dealer_vehicles_price_at_chk;
alter table public.dealer_vehicles drop column dealer_price_new_usd, drop column dealer_price_used_usd;
alter table public.dealer_vehicles add constraint dealer_vehicles_price_at_chk
  check ((dealer_price_usd is null) = (dealer_price_at is null));
create or replace function public.dealer_vehicles_price_date() returns trigger
    language plpgsql
    set search_path to ''
    as $$
begin
  if new.dealer_price_usd is null then
    new.dealer_price_at := null;
  elsif tg_op = 'INSERT' then
    new.dealer_price_at := coalesce(new.dealer_price_at, current_date);
  elsif new.dealer_price_usd is distinct from old.dealer_price_usd
        and new.dealer_price_at is not distinct from old.dealer_price_at then
    new.dealer_price_at := current_date;
  elsif new.dealer_price_at is null then
    new.dealer_price_at := current_date;
  end if;
  return new;
end
$$;
create trigger trg_dealer_vehicles_price_date before insert or update of dealer_price_usd, dealer_price_at
  on public.dealer_vehicles for each row execute function public.dealer_vehicles_price_date();

-- ── 1. Siembra: 50.000 fichas, ~70 % con precio y su fecha (de los últimos 90 días), 10 % archivadas ─────────
\echo
\echo --- 1. siembra
\timing on
insert into public.dealer_vehicles
  (title, brand, model, year, vehicle_type, dealer_price_usd, dealer_price_at, is_active, created_by, created_at, updated_at)
select b.brand || ' ' || m.model || ' ' || (2005 + i % 21),
       b.brand, m.model, 2005 + i % 21,
       case when abs(hashtext('tipo' || i::text)) % 1000 < 300 then 'moto' else 'auto' end,
       p.price, case when p.price is not null then date '2026-11-01' - (i % 90) end,
       abs(hashtext(i::text)) % 10 <> 0, :'dueno'::uuid, s.ts, s.ts
  from generate_series(1, :fichas) i
  cross join lateral (select (array['Toyota', 'Honda', 'Ford', 'Chevrolet', 'Nissan', 'Mazda', 'Hyundai', 'Kia', 'Jeep', 'Lexus'])[1 + i % 10] as brand) b
  cross join lateral (select (array['Corolla', 'Civic', 'Ranger', 'Silverado', 'Rogue', 'CX-5', 'Tucson', 'Sportage', 'Wrangler', 'RX'])[1 + (i / 10) % 10] as model) m
  cross join lateral (select case when abs(hashtext('precio' || i::text)) % 10 < 7 then 3000 + (i * 37) % 60000 end::numeric(14,2) as price) p
  cross join lateral (select timestamptz '2026-11-01 12:00+00' - (i % 730) * interval '1 day' - (i % 997) * interval '1 minute' as ts) s;
\timing off
analyze public.dealer_vehicles;

create temp table antes on commit drop as
  select id, dealer_price_usd, dealer_price_at, updated_at from public.dealer_vehicles;
select count(*) as fichas, count(dealer_price_usd) as con_precio from antes;
select count(*) as audit_antes from public.audit_logs \gset

-- ── 2. Los pasos de la migración, tal cual ───────────────────────────────────────────────────────────────────
\echo
\echo --- 2. la migración: columnas, relleno, CHECK, trigger, ANALYZE
\timing on
alter table public.dealer_vehicles
  add column dealer_price_new_usd  numeric(14,2),
  add column dealer_price_used_usd numeric(14,2);

update public.dealer_vehicles
   set dealer_price_new_usd = dealer_price_usd
 where dealer_price_usd is not null
   and dealer_price_new_usd is null;

alter table public.dealer_vehicles
  add constraint dealer_vehicles_price_new_chk  check (dealer_price_new_usd is null or dealer_price_new_usd > 0),
  add constraint dealer_vehicles_price_used_chk check (dealer_price_used_usd is null or dealer_price_used_usd > 0);
alter table public.dealer_vehicles drop constraint dealer_vehicles_price_at_chk;
alter table public.dealer_vehicles add constraint dealer_vehicles_price_at_chk
  check ((dealer_price_new_usd is null and dealer_price_used_usd is null) = (dealer_price_at is null));

create or replace function public.dealer_vehicles_price_date() returns trigger
    language plpgsql
    set search_path to ''
    as $$
begin
  if new.dealer_price_new_usd is null and new.dealer_price_used_usd is null then
    new.dealer_price_at := null;
  elsif tg_op = 'INSERT' then
    new.dealer_price_at := coalesce(new.dealer_price_at, current_date);
  elsif (new.dealer_price_new_usd is distinct from old.dealer_price_new_usd
         or new.dealer_price_used_usd is distinct from old.dealer_price_used_usd)
        and new.dealer_price_at is not distinct from old.dealer_price_at then
    new.dealer_price_at := current_date;
  elsif new.dealer_price_at is null then
    new.dealer_price_at := current_date;
  end if;
  return new;
end
$$;
drop trigger trg_dealer_vehicles_price_date on public.dealer_vehicles;
create trigger trg_dealer_vehicles_price_date
  before insert or update of dealer_price_new_usd, dealer_price_used_usd, dealer_price_at
  on public.dealer_vehicles for each row execute function public.dealer_vehicles_price_date();

analyze public.dealer_vehicles (dealer_price_new_usd, dealer_price_used_usd);
\timing off

-- ── 3. Lo que el relleno tiene que cumplir ───────────────────────────────────────────────────────────────────
\echo
\echo --- 3. comprobaciones
select count(*) filter (where d.dealer_price_new_usd is not distinct from a.dealer_price_usd)  as copiadas_igual,
       count(*) filter (where d.dealer_price_new_usd is distinct from a.dealer_price_usd)      as copiadas_distinto,
       count(*) filter (where d.dealer_price_used_usd is not null)                             as con_usado,
       count(*) filter (where d.dealer_price_at is distinct from a.dealer_price_at)            as fechas_movidas
  from public.dealer_vehicles d join antes a using (id);
select (select count(*) from public.audit_logs) - :audit_antes as audit_escritas;

\echo segunda pasada (tiene que decir UPDATE 0):
update public.dealer_vehicles
   set dealer_price_new_usd = dealer_price_usd
 where dealer_price_usd is not null
   and dealer_price_new_usd is null;

-- ── 4. La lista de la RPC (rama activas, sin término, página 1): el mismo plan de siempre ───────────────────────
\echo
\echo --- 4. la lista, página 1 (en línea: el EXPLAIN de la RPC sólo muestra Function Scan)
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'dueno', 'role', 'authenticated')::text, true);
explain (analyze, buffers, costs off, timing off, summary off)
select s.id, s.title, s.brand, s.model, s.year, s.vehicle_type, s.dealer_price_new_usd, s.dealer_price_used_usd, s.dealer_price_at,
       s.dealer_name, s.is_active, s.created_at,
       (select i.url from public.dealer_vehicle_images i where i.dealer_vehicle_id = s.id order by i.sort_order, i.id limit 1)
  from ((select d.* from public.dealer_vehicles d
          where d.is_active and (d.created_at, d.id) < ('infinity'::timestamptz, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)
          order by d.created_at desc, d.id desc limit 12)) s
 order by s.created_at desc, s.id desc limit 12;
reset role;

rollback;
