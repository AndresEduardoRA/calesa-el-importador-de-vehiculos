-- Vista de apoyo para el selector de vehículos del cotizador (columna derecha).
--
-- Aditiva: NO modifica ninguna tabla. Expone los vehículos con dos columnas
-- derivadas para poder ordenar/paginar server-side sin traer toda la tabla
-- `quotes` al cliente:
--   · last_quoted_at  = fecha de la última cotización hecha a ese vehículo
--   · auction_sort_at = cierre de subasta unificado (los abiertos usan
--                       auction_end_at; los próximos usan auction_date) para
--                       ordenar por "proximidad de cierre".
--
-- security_invoker = on  →  la vista respeta la RLS de `vehicles` y `quotes`
-- del usuario que consulta (mismo comportamiento que consultar las tablas).

create or replace view public.quote_picker_vehicles
with (security_invoker = on) as
select
  v.*,
  (
    select max(q.created_at)
    from public.quotes q
    where q.vehicle_id = v.id
  ) as last_quoted_at,
  coalesce(v.auction_end_at, v.auction_date::timestamptz) as auction_sort_at
from public.vehicles v;

grant select on public.quote_picker_vehicles to anon, authenticated;
