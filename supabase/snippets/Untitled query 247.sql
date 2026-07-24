-- =============================================================================
-- RPC: search_quote_vehicles
-- Selector de vehículos "en subasta" para el cotizador (tab Vehículos).
-- -----------------------------------------------------------------------------
-- Depende de la vista public.quote_picker_vehicles (proyección pura).
-- Aquí vive TODO el criterio, resuelto en la base de datos:
--
--   · El instante "ahora": now() del SERVIDOR, no el reloj del cliente. Es el
--     mismo timestamptz absoluto contra el que corren process_ended_auctions()
--     y notify_auctions_ending_soon(), así que el criterio es consistente y no
--     se rompe si el usuario tiene la hora desfasada.
--   · Filtro compuesto (subasta abierta O próxima) + búsqueda, sin depender de
--     la sintaxis .or() de PostgREST ni de escapar strings en el cliente
--     (una coma en la búsqueda podía inyectar condiciones).
--   · Búsqueda sin acentos sobre `search_text` (ya normalizado en la vista),
--     que puede aprovechar idx_vehicles_search_trgm.
--   · Paginación con desempate estable (id asc): sin él, varios lotes que
--     cierran a la misma hora pueden duplicarse o saltarse entre páginas.
--   · total_count vía window function, calculado antes del LIMIT → una sola
--     ida y vuelta en lugar de query + count.
--
-- SECURITY INVOKER (por defecto): respeta el RLS del usuario que llama, igual
-- que la vista (security_invoker). NO usar SECURITY DEFINER aquí.
-- =============================================================================

create or replace function public.search_quote_vehicles(
  p_q         text    default null,
  p_orden     text    default 'cierre',   -- 'cierre' | 'cotizado'
  p_page      integer default 1,
  p_page_size integer default 12
)
returns table (
  id                     uuid,
  name                   text,
  lot                    text,
  image_url              text,
  buy_now_price          numeric,
  estimated_retail_value numeric,
  current_state_id       uuid,
  sale_status            public.sale_status,
  auction_end_at         timestamptz,
  auction_end_utc        timestamptz,
  yard_time_zone         text,
  auction_sort_at        timestamptz,
  last_quoted_at         timestamptz,
  total_count            bigint
)
language sql
stable
as $$
  with params as (
    select
      -- Normalizamos el término igual que `search_text` en la vista.
      public.f_unaccent(lower(nullif(btrim(coalesce(p_q, '')), ''))) as q,
      greatest(1, least(coalesce(p_page_size, 12), 100))             as page_size,
      greatest(1, coalesce(p_page, 1))                               as page
  ),
  filtered as (
    select v.*
    from public.quote_picker_vehicles v, params p
    where v.deleted_at is null
      -- "En subasta = ambos": abierta (cierre en el futuro) o próxima.
      and (
        coalesce(v.auction_end_at, v.auction_end_utc) > now()
        or v.sale_status in ('FUTURE', 'PRE_BID')
      )
      -- Búsqueda insensible a acentos y mayúsculas sobre nombre + lote.
      and (p.q is null or v.search_text like '%' || p.q || '%')
  )
  select
    f.id,
    f.name,
    f.lot,
    f.image_url,
    f.buy_now_price,
    f.estimated_retail_value,
    f.current_state_id,
    f.sale_status,
    f.auction_end_at,
    f.auction_end_utc,
    f.yard_time_zone,
    f.auction_sort_at,
    f.last_quoted_at,
    count(*) over ()::bigint as total_count
  from filtered f
  order by
    -- Orden por proximidad de cierre…
    case when p_orden = 'cierre'  then f.auction_sort_at end asc  nulls last,
    -- …o por última vez cotizado.
    case when p_orden <> 'cierre' then f.last_quoted_at  end desc nulls last,
    -- Desempate estable para que la paginación sea consistente.
    f.id asc
  limit  (select page_size from params)
  offset (select (page - 1) * page_size from params);
$$;

grant execute on function public.search_quote_vehicles(text, text, integer, integer)
  to authenticated;

comment on function public.search_quote_vehicles(text, text, integer, integer) is
  'Página de vehículos en subasta (abierta o próxima) para el selector del cotizador. '
  'Filtra con now() del servidor, busca sin acentos sobre search_text, pagina con '
  'desempate estable por id y devuelve total_count por window function. '
  'SECURITY INVOKER: respeta el RLS del usuario.';