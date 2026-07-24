-- =============================================================================
-- Vista de apoyo para el selector de vehículos del cotizador.
-- =============================================================================
-- Aditiva: NO modifica ninguna tabla.
--
-- Rol de esta vista: PROYECCIÓN PURA (columnas + derivadas). No filtra por
-- estado de subasta a propósito, para poder reutilizarla. El filtrado, orden y
-- paginación viven en el RPC public.search_quote_vehicles.
--
-- Cambios respecto a la versión anterior:
--   1. Columnas ENUMERADAS en vez de `v.*`. Postgres congela la expansión de
--      `*` al crear la vista: `v.*` NO refleja columnas nuevas de `vehicles`
--      hasta recrearla. Enumerar hace el contrato explícito y estable.
--   2. `auction_sort_at` ya NO usa `auction_date::timestamptz`. Ese cast depende
--      del TimeZone de la sesión (en Supabase = UTC), así que una subasta con
--      fecha suelta quedaba anclada a medianoche UTC = 19:00 del día ANTERIOR
--      para un yard de Houston. Ahora la fecha se interpreta en `yard_time_zone`.
--   3. `last_quoted_at` pasa de subconsulta correlacionada a LEFT JOIN LATERAL
--      (se recalculaba por fila y, al ordenar por ella, sobre TODO el conjunto).
--   4. Nueva `search_text` normalizada con f_unaccent, para que "citroen"
--      encuentre "Citroën" y para que el índice GIN sea aprovechable.
--
-- security_invoker = on → respeta la RLS de `vehicles` y `quotes` del usuario.
-- =============================================================================

create or replace view public.quote_picker_vehicles
with (security_invoker = on) as
select
  -- identidad / display
  v.id,
  v.lot,
  v.name,
  v.year,
  v.color,
  v.image_url,
  v.mileage,
  v.vin,

  -- precios
  v.buy_now_price,
  v.estimated_retail_value,

  -- estado
  v.current_state_id,
  v.current_lead_id,
  v.sale_status,
  v.sale_flags,

  -- subasta
  v.auction_date,
  v.auction_end_at,
  v.auction_end_utc,
  v.auction_instant_utc,
  v.yard_time_zone,
  v.port_id,
  v.location,

  -- auditoría / soft delete (lo usa el RPC para filtrar)
  v.deleted_at,
  v.created_at,
  v.updated_at,

  -- ---- derivadas -----------------------------------------------------------

  -- Última cotización hecha a este vehículo.
  lq.last_quoted_at,

  -- Cierre unificado para ordenar por "proximidad de cierre".
  -- Prioridad: instante exacto > instante del scraper > fecha suelta
  -- interpretada en la zona del yard (fallback UTC si no se conoce).
  coalesce(
    v.auction_end_at,
    v.auction_end_utc,
    (v.auction_date::timestamp
       at time zone coalesce(nullif(v.yard_time_zone, ''), 'UTC'))
  ) as auction_sort_at,

  -- Texto normalizado (sin acentos, minúsculas) para búsqueda.
  public.f_unaccent(lower(v.name || ' ' || v.lot)) as search_text

from public.vehicles v

left join lateral (
  select max(q.created_at) as last_quoted_at
  from public.quotes q
  where q.vehicle_id = v.id
) lq on true;

comment on view public.quote_picker_vehicles is
  'Proyección de vehículos para el selector del cotizador: columnas del vehículo '
  'mas last_quoted_at, auction_sort_at (cierre unificado, zona-aware) y search_text '
  'normalizado. Sin filtros: eso lo hace search_quote_vehicles(). '
  'security_invoker: respeta la RLS del usuario.';

grant select on public.quote_picker_vehicles to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Índices de apoyo
-- -----------------------------------------------------------------------------
-- Ojo: el índice existente `idx_vehicles_auction_end` NO sirve aquí porque está
-- filtrado por `auction_processed_at is null` (es para el cron de subastas).

create index if not exists idx_vehicles_auction_end_open
  on public.vehicles (auction_end_at)
  where deleted_at is null;

-- Búsqueda por nombre/lote sin acentos. La expresión debe coincidir EXACTAMENTE
-- con la de `search_text` para que el planner pueda usar el índice.
create index if not exists idx_vehicles_search_trgm
  on public.vehicles
  using gin (public.f_unaccent(lower(name || ' ' || lot)) extensions.gin_trgm_ops)
  where deleted_at is null;