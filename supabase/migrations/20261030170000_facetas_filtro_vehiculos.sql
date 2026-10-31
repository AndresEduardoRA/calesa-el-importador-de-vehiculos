-- Las opciones del panel de filtros de /vehiculos salen de valores distintos en SQL
-- (docs/DECISIONES.md, 2026-10-30): `getVehicleFilterOptions` deducía los valores de fuel_type,
-- drivetrain y title_code leyendo las 2000 filas más recientes, pero PostgREST corta en 1000 sin
-- avisar, y un valor que sólo tienen filas viejas desaparece del filtro aunque existan vehículos
-- con él (medido con 50.000: 67 KB por carga del listado para encontrar 6 de 8, 3 de 4 y 9 de 12).
--
-- Qué deja esta migración:
--   1. public.vehicle_filter_facets() → una fila con tres text[]: los valores distintos (no NULL)
--      de fuel_type, drivetrain y title_code entre los vehículos vivos. SECURITY INVOKER: corre
--      como quien pregunta y la RLS de `vehicles` se aplica igual que en el listado. Cada columna
--      se recorre por SALTOS sobre su índice (una CTE recursiva: «el menor valor mayor que el
--      último», un Index Scan con LIMIT 1 por valor distinto): lee tantas entradas como valores
--      hay, no una por vehículo. Postgres 17 no tiene skip scan nativo; esto es su equivalente.
--   2. Tres índices parciales (columna) WHERE deleted_at IS NULL AND columna IS NOT NULL que
--      sostienen esos saltos.
--
-- La función no recorta ni ordena: la query de TS sigue recortando espacios, descartando vacíos y
-- ordenando en español, como antes, sobre una lista de decenas de valores en vez de miles de filas.
--
-- Despliegue: la migración ANTES que el código. Código viejo contra esquema nuevo sigue con sus
-- 1000 filas. Código nuevo contra esquema viejo: la RPC falla, la query lo escribe en consola y el
-- panel sale sin esos tres grupos hasta que se aplique.
--
-- Rollback: DROP FUNCTION public.vehicle_filter_facets(); DROP INDEX idx_vehicles_live_fuel_type,
-- idx_vehicles_live_drivetrain, idx_vehicles_live_title_code.

BEGIN;

-- ── 1. Los índices de los saltos ────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_vehicles_live_fuel_type
  ON public.vehicles USING btree (fuel_type)
  WHERE (deleted_at IS NULL AND fuel_type IS NOT NULL);
COMMENT ON INDEX public.idx_vehicles_live_fuel_type IS 'Sostiene vehicle_filter_facets(): los valores distintos de fuel_type entre los vivos, por saltos (un Index Scan LIMIT 1 por valor).';

CREATE INDEX IF NOT EXISTS idx_vehicles_live_drivetrain
  ON public.vehicles USING btree (drivetrain)
  WHERE (deleted_at IS NULL AND drivetrain IS NOT NULL);
COMMENT ON INDEX public.idx_vehicles_live_drivetrain IS 'Ídem idx_vehicles_live_fuel_type, para drivetrain.';

CREATE INDEX IF NOT EXISTS idx_vehicles_live_title_code
  ON public.vehicles USING btree (title_code)
  WHERE (deleted_at IS NULL AND title_code IS NOT NULL);
COMMENT ON INDEX public.idx_vehicles_live_title_code IS 'Ídem idx_vehicles_live_fuel_type, para title_code.';

-- ── 2. La función ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.vehicle_filter_facets()
  RETURNS TABLE (fuel_types text[], drivetrains text[], title_codes text[])
  LANGUAGE sql STABLE SECURITY INVOKER
  SET search_path TO 'public'
  AS $$
  with recursive
  f(v) as (
    (select fuel_type from public.vehicles
      where deleted_at is null and fuel_type is not null
      order by fuel_type limit 1)
    union all
    select (select fuel_type from public.vehicles
             where deleted_at is null and fuel_type > f.v
             order by fuel_type limit 1)
      from f where f.v is not null
  ),
  d(v) as (
    (select drivetrain from public.vehicles
      where deleted_at is null and drivetrain is not null
      order by drivetrain limit 1)
    union all
    select (select drivetrain from public.vehicles
             where deleted_at is null and drivetrain > d.v
             order by drivetrain limit 1)
      from d where d.v is not null
  ),
  t(v) as (
    (select title_code from public.vehicles
      where deleted_at is null and title_code is not null
      order by title_code limit 1)
    union all
    select (select title_code from public.vehicles
             where deleted_at is null and title_code > t.v
             order by title_code limit 1)
      from t where t.v is not null
  )
  select coalesce((select array_agg(v order by v) from f where v is not null), '{}'::text[]),
         coalesce((select array_agg(v order by v) from d where v is not null), '{}'::text[]),
         coalesce((select array_agg(v order by v) from t where v is not null), '{}'::text[])
$$;

ALTER FUNCTION public.vehicle_filter_facets() OWNER TO postgres;

COMMENT ON FUNCTION public.vehicle_filter_facets() IS 'Las opciones del panel de filtros de /vehiculos que salen de datos y no de un enum: los valores distintos (no NULL) de fuel_type, drivetrain y title_code entre los vehículos vivos, en tres text[]. SECURITY INVOKER (la RLS de vehicles se aplica como en el listado). Cada columna se recorre por saltos sobre su índice parcial (idx_vehicles_live_*): lee tantas entradas como valores distintos hay, no una por vehículo. No recorta espacios ni ordena en español: eso lo hace vehiculos/queries/vehicle-filter-options.ts sobre la lista. Reemplaza una lectura de las 2000 filas más recientes que PostgREST cortaba en 1000 y perdía los valores que sólo tienen filas viejas.';

REVOKE ALL ON FUNCTION public.vehicle_filter_facets() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.vehicle_filter_facets() FROM anon;
GRANT ALL ON FUNCTION public.vehicle_filter_facets() TO authenticated;
GRANT ALL ON FUNCTION public.vehicle_filter_facets() TO service_role;

COMMIT;
