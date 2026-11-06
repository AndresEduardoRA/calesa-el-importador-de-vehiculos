-- Los filtros de ficha del catálogo dealer: `search_dealer_vehicles` filtra también por marca, modelo, año, millas, precio,
-- «con precio nuevo / usado», dealer, ubicación y color, y `dealer_filter_facets()` da las opciones de los filtros de texto
-- (docs/catalogo-dealer.md §6.1, §8 y D6).
--
-- Por qué: el panel de /vehiculos?origen=dealer sólo filtraba por estado y tipo. Filtrar en el navegador sobre una lista ya paginada
-- por cursor escondería fichas sin avisar, así que cada filtro va en el servidor, DENTRO de cada rama de la consulta. Y las opciones
-- de marca, modelo, dealer, ubicación y color no pueden salir de «las últimas N fichas» (la faceta de China lee 2000 y PostgREST corta
-- en 1000: un valor que sólo tienen las fichas viejas desaparece del panel).
--
-- Qué cambia:
--   · search_dealer_vehicles() pasa de seis a dieciocho argumentos, los doce nuevos AL FINAL y todos DEFAULT NULL: p_brands, p_models
--     (text[]), p_year_min, p_year_max, p_mileage_min, p_mileage_max (integer), p_price_min, p_price_max (numeric), p_price_condition
--     (text: new | used), p_dealers, p_locations, p_colors (text[]). Los llamadores de seis argumentos o por nombre (el buscador global,
--     el drawer del cotizador) no cambian. Cambia la firma: DROP FUNCTION de la vieja + CREATE (con un CREATE OR REPLACE quedarían dos
--     sobrecargas y PostgREST no sabría cuál llamar). Mismo RETURNS TABLE.
--   · Los valores de texto se comparan TAL CUAL están guardados (igualdad exacta, sin normalizar mayúsculas: decidido por el usuario el
--     2026-11-06; los dos escritores, el modal y el importador, ya guardan sin espacios a los costados).
--   · Cada array se parte en UN valor (igualdad) y VARIOS (`= ANY`): `col = ANY('{x}')` de un solo elemento NO usa el orden de un
--     índice (col, created_at DESC, id DESC) en Postgres 17 (medido: cae al índice de orden + filtro) y la igualdad sí. Un array vacío
--     es «sin filtro».
--   · El rango de precio se cumple si CUALQUIERA de los dos precios cae adentro; con p_price_condition = new, sólo el nuevo (y la ficha
--     tiene que tenerlo); con used, sólo el usado. Sin precio nunca entra en un rango. Lo espeja dealerPriceMatches()
--     (catalogo/lib/dealer-filters.ts) y la sonda lo compara.
--   · Guardas 22023 (como un p_status inválido): p_price_condition fuera de new | used; un rango con mínimo > máximo; millas o precio
--     negativos; un elemento NULL o en blanco en un array. La pantalla nunca los manda (su parser los descarta o da vuelta el rango).
--   · 16 índices. En pares parciales activas / archivadas como los de tipo (cada rama implica el predicado del suyo):
--     (col, created_at DESC, id DESC) para brand, model, dealer_name, dealer_location y color (un valor: Index Scan ordenado, lee ≈ lo
--     que devuelve con cualquier frecuencia; sostienen además los saltos de las facetas) y (col) para year y mileage_mi (un rango raro va
--     por el índice + top-N; uno común, por el orden + filtro). El precio, dos índices de EXPRESIÓN y no parciales (ver la sección 1:
--     con RLS el operador de numeric no usa las estadísticas). Sin ellos un valor raro recorría por el cursor toda la tabla (medido a
--     50.000: una marca de 3 fichas, Seq Scan de 50.000; un modelo raro, 44.940 leídas; millas raras, 5.960; docs/DECISIONES.md,
--     2026-11-06). Con varios valores, o con un rango que cae en ~0,2-1,5 % de las fichas, ningún índice da el orden y el planificador
--     prefiere el orden + filtro (supone el heap en caché): lee hasta ~1.800 a 50.000 (1-2 ms). Se mide y se dice; no hay un índice por
--     combinación.
--   · dealer_filter_facets(): una fila con los valores distintos (no NULL) de brand, model, dealer_name, dealer_location y color, de
--     TODAS las fichas (activas y archivadas: no depende del estado ni de los otros filtros). Cada columna se recorre por SALTOS sobre
--     sus dos índices (una CTE recursiva por índice: «el menor valor mayor que el último», un Index Scan LIMIT 1 por valor distinto): lee
--     tantas entradas como valores hay, no una por ficha (el patrón de vehicle_filter_facets, 20261030170000). No recorta ni ordena en
--     español: eso lo hace catalogo/queries/dealer-filter-options.ts.
--
-- Qué se conserva TAL CUAL en la RPC (la guarda de cada punto la mira dealer-catalog.sql-parity.test.ts, con un diff del cuerpo contra
-- 20261105136000): SECURITY INVOKER, STABLE, LANGUAGE plpgsql, SET search_path TO 'public', SET plan_cache_mode TO 'force_custom_plan',
-- las guardas de p_status y p_type, el piso de tres letras, las dos ramas estáticas activas / archivadas, el cursor como comparación de
-- fila con centinelas, el tope de página de 50, el RETURNS TABLE y la ACL (sólo authenticated). Con force_custom_plan cada parámetro
-- llega como constante: `(v_x IS NULL OR …)` se pliega y con todo NULL el plan es EXACTAMENTE el de hoy (medido: sección FN de
-- scripts/medicion-catalogo-dealer.sql, mismos nodos, índice y buffers que A y C).
--
-- Permisos: una función recién creada nace con EXECUTE para PUBLIC. REVOKE ALL … FROM PUBLIC y FROM anon con la firma completa y GRANT
-- sólo a authenticated, para las dos (la red estática de test/sql-parity/anon-grants.test.ts lee este texto). Las dos son INVOKER y
-- dealer_vehicles se lee USING (true): un bloqueado (profiles.is_blocked) sigue leyendo el catálogo a propósito (docs/PLAN.md, «Lo que
-- quedó fuera» del bloqueo).
--
-- Despliegue: DESPUÉS de 20261105137000 (la RPC devuelve los dos precios desde 136000; los índices de precio son sobre sus columnas) y
-- ANTES de 20261105140000, en el orden de su nombre: la guía aplica la tanda en una sola ventana por orden de versión y 20261105140000 /
-- 20261105150000 siguen siendo las dos últimas de la tanda (ni el bloqueo ni las lecturas DEFINER leen esta RPC ni las facetas).
-- Producción no tiene nada de la tanda aplicado (una versión intermedia no pide --include-all; una base local que ya aplicó
-- 20261105150000, sí, o supabase db reset). Código viejo contra la base nueva: anda (seis argumentos; los doce nuevos con DEFAULT).
-- Código nuevo contra la base vieja: sin filtros anda (los parámetros nuevos sólo viajan con valor); con un filtro la RPC responde 404
-- (PGRST202) y las facetas fallan (el panel sale sin esos grupos y la consola lo dice): migración y código viajan en la misma tanda. Los
-- CREATE INDEX no son CONCURRENTLY (van dentro del BEGIN): dealer_vehicles es una tabla chica (fichas cargadas a mano) y crear los 16
-- índices sobre 50.000 fichas tarda menos de un segundo en total (medido: sección FX).
-- Rollback: DROP FUNCTION public.dealer_filter_facets(); DROP FUNCTION public.search_dealer_vehicles(text, text, timestamptz, uuid,
-- integer, text, text[], text[], integer, integer, integer, integer, numeric, numeric, text, text[], text[], text[]); volver a crear la
-- de seis argumentos con el cuerpo de 20261105136000 (su CREATE, el COMMENT, los dos REVOKE y el GRANT); y DROP INDEX de los 16:
-- idx_dealer_vehicles_{brand,model,dealer_name,dealer_location,color}_{active,archived}_order,
-- idx_dealer_vehicles_{year,mileage}_{active,archived}, idx_dealer_vehicles_price_new e idx_dealer_vehicles_price_used.
-- El ANALYZE del final no se deshace (ni hace falta).

BEGIN;

-- ── 1. Los índices de los filtros ────────────────────────────────────────────────────────────────────────────────────
-- Texto: el valor y el orden de la lista (un valor = Index Scan ordenado; también los saltos de dealer_filter_facets()).
CREATE INDEX idx_dealer_vehicles_brand_active_order             ON public.dealer_vehicles (brand, created_at DESC, id DESC) WHERE is_active;
CREATE INDEX idx_dealer_vehicles_brand_archived_order           ON public.dealer_vehicles (brand, created_at DESC, id DESC) WHERE NOT is_active;
CREATE INDEX idx_dealer_vehicles_model_active_order             ON public.dealer_vehicles (model, created_at DESC, id DESC) WHERE is_active;
CREATE INDEX idx_dealer_vehicles_model_archived_order           ON public.dealer_vehicles (model, created_at DESC, id DESC) WHERE NOT is_active;
CREATE INDEX idx_dealer_vehicles_dealer_name_active_order       ON public.dealer_vehicles (dealer_name, created_at DESC, id DESC) WHERE is_active;
CREATE INDEX idx_dealer_vehicles_dealer_name_archived_order     ON public.dealer_vehicles (dealer_name, created_at DESC, id DESC) WHERE NOT is_active;
CREATE INDEX idx_dealer_vehicles_dealer_location_active_order   ON public.dealer_vehicles (dealer_location, created_at DESC, id DESC) WHERE is_active;
CREATE INDEX idx_dealer_vehicles_dealer_location_archived_order ON public.dealer_vehicles (dealer_location, created_at DESC, id DESC) WHERE NOT is_active;
CREATE INDEX idx_dealer_vehicles_color_active_order             ON public.dealer_vehicles (color, created_at DESC, id DESC) WHERE is_active;
CREATE INDEX idx_dealer_vehicles_color_archived_order           ON public.dealer_vehicles (color, created_at DESC, id DESC) WHERE NOT is_active;
-- Rangos: un rango raro va por el índice y un top-N; uno común, por el orden de la lista y el filtro.
CREATE INDEX idx_dealer_vehicles_year_active                    ON public.dealer_vehicles (year) WHERE is_active;
CREATE INDEX idx_dealer_vehicles_year_archived                  ON public.dealer_vehicles (year) WHERE NOT is_active;
CREATE INDEX idx_dealer_vehicles_mileage_active                 ON public.dealer_vehicles (mileage_mi) WHERE is_active;
CREATE INDEX idx_dealer_vehicles_mileage_archived               ON public.dealer_vehicles (mileage_mi) WHERE NOT is_active;
-- El precio, de EXPRESIÓN sobre double precision: con RLS (aunque la política sea USING (true)) Postgres sólo usa las estadísticas de
-- una columna con un operador LEAKPROOF, y los de numeric no lo son (numeric_ge / numeric_le: proleakproof = f; float8ge / float8le,
-- int4ge y texteq sí). Comparado como numeric, el planificador estimaba a ciegas (un rango de 20-60 mil, 1 fila: eran 20.166, leídas
-- por un BitmapOr; ≥ 350 mil, 16.272: eran ~90, leídas 8.462 por el orden). Para precios de dos decimales (numeric(14,2): 14 dígitos)
-- la comparación en double precision da exactamente lo mismo que en numeric. Y NO son parciales: el planificador ignora las
-- estadísticas de la expresión de un índice parcial (selfuncs.c, examine_variable), así que un par activas / archivadas volvía a estimar a
-- ciegas. Cada rama filtra is_active sobre lo que el índice devuelve (un rango raro son pocas filas).
CREATE INDEX idx_dealer_vehicles_price_new                      ON public.dealer_vehicles ((dealer_price_new_usd::double precision));
CREATE INDEX idx_dealer_vehicles_price_used                     ON public.dealer_vehicles ((dealer_price_used_usd::double precision));

-- ── 2. La RPC con los filtros de ficha ───────────────────────────────────────────────────────────────────────────────
DROP FUNCTION public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text);

CREATE FUNCTION public.search_dealer_vehicles(
  p_q                text        DEFAULT NULL,
  p_status           text        DEFAULT 'active',
  p_after_created_at timestamptz DEFAULT NULL,
  p_after_id         uuid        DEFAULT NULL,
  p_limit            integer     DEFAULT 12,
  p_type             text        DEFAULT NULL,
  p_brands           text[]      DEFAULT NULL,
  p_models           text[]      DEFAULT NULL,
  p_year_min         integer     DEFAULT NULL,
  p_year_max         integer     DEFAULT NULL,
  p_mileage_min      integer     DEFAULT NULL,
  p_mileage_max      integer     DEFAULT NULL,
  p_price_min        numeric     DEFAULT NULL,
  p_price_max        numeric     DEFAULT NULL,
  p_price_condition  text        DEFAULT NULL,
  p_dealers          text[]      DEFAULT NULL,
  p_locations        text[]      DEFAULT NULL,
  p_colors           text[]      DEFAULT NULL
) RETURNS TABLE (id uuid, title text, brand text, model text, year integer, vehicle_type text,
                 dealer_price_new_usd numeric, dealer_price_used_usd numeric, dealer_price_at date, dealer_name text, is_active boolean,
                 created_at timestamptz, cover_url text)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public'
    SET plan_cache_mode TO 'force_custom_plan'
    AS $$
DECLARE
  v_raw   constant text        := btrim(coalesce(p_q, ''));
  v_q     constant text        := public.search_pattern(p_q);
  v_limit constant integer     := greatest(1, least(coalesce(p_limit, 12), 50));
  v_at    constant timestamptz := coalesce(p_after_created_at, 'infinity'::timestamptz);
  v_id    constant uuid        := coalesce(p_after_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid);
  v_act   constant boolean     := coalesce(p_status, 'active') IN ('active', 'all');
  v_arc   constant boolean     := coalesce(p_status, 'active') IN ('archived', 'all');
  v_type  constant text        := nullif(btrim(coalesce(p_type, '')), '');
  -- Filtros de texto: UN valor va por igualdad (el índice (col, created_at DESC, id DESC) da el orden; un `= ANY` de un elemento no lo
  -- da) y VARIOS por `= ANY`. Un array vacío o NULL deja los dos en NULL: sin filtro.
  v_brand     constant text   := CASE WHEN cardinality(p_brands) = 1 THEN p_brands[1] END;
  v_brands    constant text[] := CASE WHEN cardinality(p_brands) > 1 THEN p_brands END;
  v_model     constant text   := CASE WHEN cardinality(p_models) = 1 THEN p_models[1] END;
  v_models    constant text[] := CASE WHEN cardinality(p_models) > 1 THEN p_models END;
  v_dealer    constant text   := CASE WHEN cardinality(p_dealers) = 1 THEN p_dealers[1] END;
  v_dealers   constant text[] := CASE WHEN cardinality(p_dealers) > 1 THEN p_dealers END;
  v_location  constant text   := CASE WHEN cardinality(p_locations) = 1 THEN p_locations[1] END;
  v_locations constant text[] := CASE WHEN cardinality(p_locations) > 1 THEN p_locations END;
  v_color     constant text   := CASE WHEN cardinality(p_colors) = 1 THEN p_colors[1] END;
  v_colors    constant text[] := CASE WHEN cardinality(p_colors) > 1 THEN p_colors END;
  v_pcond     constant text   := nullif(btrim(coalesce(p_price_condition, '')), '');
  -- El precio se compara en double precision: es la expresión de idx_dealer_vehicles_price_*, y su operador es leakproof (con RLS el
  -- de numeric no usa las estadísticas). Para numeric(14,2) da lo mismo que comparar en numeric.
  v_pmin      constant double precision := p_price_min;
  v_pmax      constant double precision := p_price_max;
BEGIN
  IF coalesce(p_status, 'active') NOT IN ('active', 'archived', 'all') THEN
    RAISE EXCEPTION 'p_status: active, archived o all' USING ERRCODE = '22023';
  END IF;
  IF v_type IS NOT NULL AND v_type NOT IN ('moto', 'auto', 'usa_chile', 'hybrid') THEN
    RAISE EXCEPTION 'p_type: moto, auto, usa_chile o hybrid' USING ERRCODE = '22023';
  END IF;
  IF v_pcond IS NOT NULL AND v_pcond NOT IN ('new', 'used') THEN
    RAISE EXCEPTION 'p_price_condition: new o used' USING ERRCODE = '22023';
  END IF;
  IF p_year_min > p_year_max OR p_mileage_min > p_mileage_max OR p_price_min > p_price_max THEN
    RAISE EXCEPTION 'un rango con el mínimo mayor que el máximo' USING ERRCODE = '22023';
  END IF;
  IF p_mileage_min < 0 OR p_mileage_max < 0 OR p_price_min < 0 OR p_price_max < 0 THEN
    RAISE EXCEPTION 'las millas y el precio no pueden ser negativos' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(coalesce(p_brands, '{}') || coalesce(p_models, '{}') || coalesce(p_dealers, '{}')
                                  || coalesce(p_locations, '{}') || coalesce(p_colors, '{}')) AS x(v)
              WHERE x.v IS NULL OR btrim(x.v) = '') THEN
    RAISE EXCEPTION 'un filtro de texto trae un valor vacío' USING ERRCODE = '22023';
  END IF;

  IF v_raw = '' THEN
    RETURN QUERY
    SELECT s.id, s.title, s.brand, s.model, s.year, s.vehicle_type, s.dealer_price_new_usd, s.dealer_price_used_usd, s.dealer_price_at,
           s.dealer_name, s.is_active, s.created_at,
           (SELECT i.url FROM public.dealer_vehicle_images i
             WHERE i.dealer_vehicle_id = s.id ORDER BY i.sort_order, i.id LIMIT 1)
      FROM (
        (SELECT d.* FROM public.dealer_vehicles d
          WHERE v_act AND d.is_active
            AND (v_type IS NULL OR d.vehicle_type = v_type)
            AND (v_brand IS NULL OR d.brand = v_brand) AND (v_brands IS NULL OR d.brand = ANY (v_brands))
            AND (v_model IS NULL OR d.model = v_model) AND (v_models IS NULL OR d.model = ANY (v_models))
            AND (p_year_min IS NULL OR d.year >= p_year_min) AND (p_year_max IS NULL OR d.year <= p_year_max)
            AND (p_mileage_min IS NULL OR d.mileage_mi >= p_mileage_min) AND (p_mileage_max IS NULL OR d.mileage_mi <= p_mileage_max)
            AND (v_pcond IS NULL OR (v_pcond = 'new' AND d.dealer_price_new_usd IS NOT NULL)
                 OR (v_pcond = 'used' AND d.dealer_price_used_usd IS NOT NULL))
            AND ((v_pmin IS NULL AND v_pmax IS NULL)
                 OR (v_pcond IS DISTINCT FROM 'used' AND d.dealer_price_new_usd::double precision >= coalesce(v_pmin, 0)
                     AND (v_pmax IS NULL OR d.dealer_price_new_usd::double precision <= v_pmax))
                 OR (v_pcond IS DISTINCT FROM 'new' AND d.dealer_price_used_usd::double precision >= coalesce(v_pmin, 0)
                     AND (v_pmax IS NULL OR d.dealer_price_used_usd::double precision <= v_pmax)))
            AND (v_dealer IS NULL OR d.dealer_name = v_dealer) AND (v_dealers IS NULL OR d.dealer_name = ANY (v_dealers))
            AND (v_location IS NULL OR d.dealer_location = v_location) AND (v_locations IS NULL OR d.dealer_location = ANY (v_locations))
            AND (v_color IS NULL OR d.color = v_color) AND (v_colors IS NULL OR d.color = ANY (v_colors))
            AND (d.created_at, d.id) < (v_at, v_id)
          ORDER BY d.created_at DESC, d.id DESC LIMIT v_limit)
        UNION ALL
        (SELECT d.* FROM public.dealer_vehicles d
          WHERE v_arc AND NOT d.is_active
            AND (v_type IS NULL OR d.vehicle_type = v_type)
            AND (v_brand IS NULL OR d.brand = v_brand) AND (v_brands IS NULL OR d.brand = ANY (v_brands))
            AND (v_model IS NULL OR d.model = v_model) AND (v_models IS NULL OR d.model = ANY (v_models))
            AND (p_year_min IS NULL OR d.year >= p_year_min) AND (p_year_max IS NULL OR d.year <= p_year_max)
            AND (p_mileage_min IS NULL OR d.mileage_mi >= p_mileage_min) AND (p_mileage_max IS NULL OR d.mileage_mi <= p_mileage_max)
            AND (v_pcond IS NULL OR (v_pcond = 'new' AND d.dealer_price_new_usd IS NOT NULL)
                 OR (v_pcond = 'used' AND d.dealer_price_used_usd IS NOT NULL))
            AND ((v_pmin IS NULL AND v_pmax IS NULL)
                 OR (v_pcond IS DISTINCT FROM 'used' AND d.dealer_price_new_usd::double precision >= coalesce(v_pmin, 0)
                     AND (v_pmax IS NULL OR d.dealer_price_new_usd::double precision <= v_pmax))
                 OR (v_pcond IS DISTINCT FROM 'new' AND d.dealer_price_used_usd::double precision >= coalesce(v_pmin, 0)
                     AND (v_pmax IS NULL OR d.dealer_price_used_usd::double precision <= v_pmax)))
            AND (v_dealer IS NULL OR d.dealer_name = v_dealer) AND (v_dealers IS NULL OR d.dealer_name = ANY (v_dealers))
            AND (v_location IS NULL OR d.dealer_location = v_location) AND (v_locations IS NULL OR d.dealer_location = ANY (v_locations))
            AND (v_color IS NULL OR d.color = v_color) AND (v_colors IS NULL OR d.color = ANY (v_colors))
            AND (d.created_at, d.id) < (v_at, v_id)
          ORDER BY d.created_at DESC, d.id DESC LIMIT v_limit)
      ) s
     ORDER BY s.created_at DESC, s.id DESC LIMIT v_limit;
  ELSIF char_length(v_raw) >= 3 THEN
    RETURN QUERY
    SELECT s.id, s.title, s.brand, s.model, s.year, s.vehicle_type, s.dealer_price_new_usd, s.dealer_price_used_usd, s.dealer_price_at,
           s.dealer_name, s.is_active, s.created_at,
           (SELECT i.url FROM public.dealer_vehicle_images i
             WHERE i.dealer_vehicle_id = s.id ORDER BY i.sort_order, i.id LIMIT 1)
      FROM (
        (SELECT d.* FROM public.dealer_vehicles d
          WHERE v_act AND d.is_active
            AND (v_type IS NULL OR d.vehicle_type = v_type)
            AND (v_brand IS NULL OR d.brand = v_brand) AND (v_brands IS NULL OR d.brand = ANY (v_brands))
            AND (v_model IS NULL OR d.model = v_model) AND (v_models IS NULL OR d.model = ANY (v_models))
            AND (p_year_min IS NULL OR d.year >= p_year_min) AND (p_year_max IS NULL OR d.year <= p_year_max)
            AND (p_mileage_min IS NULL OR d.mileage_mi >= p_mileage_min) AND (p_mileage_max IS NULL OR d.mileage_mi <= p_mileage_max)
            AND (v_pcond IS NULL OR (v_pcond = 'new' AND d.dealer_price_new_usd IS NOT NULL)
                 OR (v_pcond = 'used' AND d.dealer_price_used_usd IS NOT NULL))
            AND ((v_pmin IS NULL AND v_pmax IS NULL)
                 OR (v_pcond IS DISTINCT FROM 'used' AND d.dealer_price_new_usd::double precision >= coalesce(v_pmin, 0)
                     AND (v_pmax IS NULL OR d.dealer_price_new_usd::double precision <= v_pmax))
                 OR (v_pcond IS DISTINCT FROM 'new' AND d.dealer_price_used_usd::double precision >= coalesce(v_pmin, 0)
                     AND (v_pmax IS NULL OR d.dealer_price_used_usd::double precision <= v_pmax)))
            AND (v_dealer IS NULL OR d.dealer_name = v_dealer) AND (v_dealers IS NULL OR d.dealer_name = ANY (v_dealers))
            AND (v_location IS NULL OR d.dealer_location = v_location) AND (v_locations IS NULL OR d.dealer_location = ANY (v_locations))
            AND (v_color IS NULL OR d.color = v_color) AND (v_colors IS NULL OR d.color = ANY (v_colors))
            AND d.search_text LIKE '%' || v_q || '%' ESCAPE '\'
            AND (d.created_at, d.id) < (v_at, v_id)
          ORDER BY d.created_at DESC, d.id DESC LIMIT v_limit)
        UNION ALL
        (SELECT d.* FROM public.dealer_vehicles d
          WHERE v_arc AND NOT d.is_active
            AND (v_type IS NULL OR d.vehicle_type = v_type)
            AND (v_brand IS NULL OR d.brand = v_brand) AND (v_brands IS NULL OR d.brand = ANY (v_brands))
            AND (v_model IS NULL OR d.model = v_model) AND (v_models IS NULL OR d.model = ANY (v_models))
            AND (p_year_min IS NULL OR d.year >= p_year_min) AND (p_year_max IS NULL OR d.year <= p_year_max)
            AND (p_mileage_min IS NULL OR d.mileage_mi >= p_mileage_min) AND (p_mileage_max IS NULL OR d.mileage_mi <= p_mileage_max)
            AND (v_pcond IS NULL OR (v_pcond = 'new' AND d.dealer_price_new_usd IS NOT NULL)
                 OR (v_pcond = 'used' AND d.dealer_price_used_usd IS NOT NULL))
            AND ((v_pmin IS NULL AND v_pmax IS NULL)
                 OR (v_pcond IS DISTINCT FROM 'used' AND d.dealer_price_new_usd::double precision >= coalesce(v_pmin, 0)
                     AND (v_pmax IS NULL OR d.dealer_price_new_usd::double precision <= v_pmax))
                 OR (v_pcond IS DISTINCT FROM 'new' AND d.dealer_price_used_usd::double precision >= coalesce(v_pmin, 0)
                     AND (v_pmax IS NULL OR d.dealer_price_used_usd::double precision <= v_pmax)))
            AND (v_dealer IS NULL OR d.dealer_name = v_dealer) AND (v_dealers IS NULL OR d.dealer_name = ANY (v_dealers))
            AND (v_location IS NULL OR d.dealer_location = v_location) AND (v_locations IS NULL OR d.dealer_location = ANY (v_locations))
            AND (v_color IS NULL OR d.color = v_color) AND (v_colors IS NULL OR d.color = ANY (v_colors))
            AND d.search_text LIKE '%' || v_q || '%' ESCAPE '\'
            AND (d.created_at, d.id) < (v_at, v_id)
          ORDER BY d.created_at DESC, d.id DESC LIMIT v_limit)
      ) s
     ORDER BY s.created_at DESC, s.id DESC LIMIT v_limit;
  END IF;
END
$$;

COMMENT ON FUNCTION public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text, text[], text[], integer, integer, integer, integer, numeric, numeric, text, text[], text[], text[]) IS
  'La lista y la búsqueda del catálogo dealer, con cursor (created_at, id): p_q vacío = la lista, 1-2 letras = nada, 3 o más = búsqueda por search_text (trigrama). p_status: active, archived o all (otro valor 22023); «archivadas» es un filtro de pantalla, no una frontera: la lectura de la tabla es para todo autenticado. p_type (opcional): moto, auto, usa_chile o hybrid (otro valor 22023). Los filtros de ficha (opcionales, al final, desde 20261105138000): p_brands, p_models, p_dealers, p_locations, p_colors (text[], igualdad EXACTA contra el valor guardado; un valor por igualdad y varios por = ANY, porque un = ANY de un elemento no usa el orden del índice), p_year_min/max y p_mileage_min/max (integer), p_price_min/max (numeric: el rango se cumple si cualquiera de los dos precios cae adentro; con p_price_condition = new sólo el nuevo, con used sólo el usado) y p_price_condition (new | used: la ficha tiene ese precio). Un rango invertido, millas o precio negativos o un valor vacío en un array dan 22023. Todos se aplican DENTRO de cada rama; NULL (o un array vacío) = sin filtro y el plan de siempre. Los sostienen los pares idx_dealer_vehicles_{brand,model,dealer_name,dealer_location,color}_{active,archived}_order e idx_dealer_vehicles_{year,mileage}_{active,archived}, los de expresión idx_dealer_vehicles_price_new / _used (el precio se compara en double precision: con RLS el operador de numeric, que no es leakproof, no usa las estadísticas) y los de tipo; sin ellos un valor raro recorre por el cursor toda la tabla. Devuelve los dos precios sugeridos con su única fecha. El cursor es el created_at TAL CUAL lo devolvió la fila anterior (como texto) y su id. Tope de página 50 (DEALER_VEHICLES_MAX_PAGE). SECURITY INVOKER: manda la RLS de quien llama. Dos ramas estáticas (activas / archivadas) para que cada una implique el predicado de su índice parcial. plan_cache_mode = force_custom_plan: con un plan genérico el término, el tipo y cada filtro son parámetros, el GIN no se usa y los (x IS NULL OR …) no se pliegan; con el plan a medida se pliegan. docs/catalogo-dealer.md §8 y D6.';

REVOKE ALL ON FUNCTION public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text, text[], text[], integer, integer, integer, integer, numeric, numeric, text, text[], text[], text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text, text[], text[], integer, integer, integer, integer, numeric, numeric, text, text[], text[], text[]) FROM anon;
GRANT EXECUTE ON FUNCTION public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text, text[], text[], integer, integer, integer, integer, numeric, numeric, text, text[], text[], text[]) TO authenticated;

-- ── 3. Las opciones de los filtros de texto ──────────────────────────────────────────────────────────────────────────
-- Por columna, dos CTE recursivas (activas y archivadas): «el menor valor mayor que el último», un Index Scan LIMIT 1 por valor distinto
-- sobre su índice (col, created_at DESC, id DESC). Postgres 17 no tiene skip scan nativo; esto es su equivalente.
CREATE FUNCTION public.dealer_filter_facets()
  RETURNS TABLE (brands text[], models text[], dealers text[], locations text[], colors text[])
  LANGUAGE sql STABLE SECURITY INVOKER
  SET search_path TO 'public'
  AS $$
  WITH RECURSIVE
  brand_a(v) AS (
    (SELECT brand FROM public.dealer_vehicles WHERE is_active AND brand IS NOT NULL ORDER BY brand LIMIT 1)
    UNION ALL
    SELECT (SELECT brand FROM public.dealer_vehicles WHERE is_active AND brand > p.v ORDER BY brand LIMIT 1) FROM brand_a p WHERE p.v IS NOT NULL),
  brand_z(v) AS (
    (SELECT brand FROM public.dealer_vehicles WHERE NOT is_active AND brand IS NOT NULL ORDER BY brand LIMIT 1)
    UNION ALL
    SELECT (SELECT brand FROM public.dealer_vehicles WHERE NOT is_active AND brand > p.v ORDER BY brand LIMIT 1) FROM brand_z p WHERE p.v IS NOT NULL),
  model_a(v) AS (
    (SELECT model FROM public.dealer_vehicles WHERE is_active AND model IS NOT NULL ORDER BY model LIMIT 1)
    UNION ALL
    SELECT (SELECT model FROM public.dealer_vehicles WHERE is_active AND model > p.v ORDER BY model LIMIT 1) FROM model_a p WHERE p.v IS NOT NULL),
  model_z(v) AS (
    (SELECT model FROM public.dealer_vehicles WHERE NOT is_active AND model IS NOT NULL ORDER BY model LIMIT 1)
    UNION ALL
    SELECT (SELECT model FROM public.dealer_vehicles WHERE NOT is_active AND model > p.v ORDER BY model LIMIT 1) FROM model_z p WHERE p.v IS NOT NULL),
  dealer_a(v) AS (
    (SELECT dealer_name FROM public.dealer_vehicles WHERE is_active AND dealer_name IS NOT NULL ORDER BY dealer_name LIMIT 1)
    UNION ALL
    SELECT (SELECT dealer_name FROM public.dealer_vehicles WHERE is_active AND dealer_name > p.v ORDER BY dealer_name LIMIT 1) FROM dealer_a p WHERE p.v IS NOT NULL),
  dealer_z(v) AS (
    (SELECT dealer_name FROM public.dealer_vehicles WHERE NOT is_active AND dealer_name IS NOT NULL ORDER BY dealer_name LIMIT 1)
    UNION ALL
    SELECT (SELECT dealer_name FROM public.dealer_vehicles WHERE NOT is_active AND dealer_name > p.v ORDER BY dealer_name LIMIT 1) FROM dealer_z p WHERE p.v IS NOT NULL),
  location_a(v) AS (
    (SELECT dealer_location FROM public.dealer_vehicles WHERE is_active AND dealer_location IS NOT NULL ORDER BY dealer_location LIMIT 1)
    UNION ALL
    SELECT (SELECT dealer_location FROM public.dealer_vehicles WHERE is_active AND dealer_location > p.v ORDER BY dealer_location LIMIT 1) FROM location_a p WHERE p.v IS NOT NULL),
  location_z(v) AS (
    (SELECT dealer_location FROM public.dealer_vehicles WHERE NOT is_active AND dealer_location IS NOT NULL ORDER BY dealer_location LIMIT 1)
    UNION ALL
    SELECT (SELECT dealer_location FROM public.dealer_vehicles WHERE NOT is_active AND dealer_location > p.v ORDER BY dealer_location LIMIT 1) FROM location_z p WHERE p.v IS NOT NULL),
  color_a(v) AS (
    (SELECT color FROM public.dealer_vehicles WHERE is_active AND color IS NOT NULL ORDER BY color LIMIT 1)
    UNION ALL
    SELECT (SELECT color FROM public.dealer_vehicles WHERE is_active AND color > p.v ORDER BY color LIMIT 1) FROM color_a p WHERE p.v IS NOT NULL),
  color_z(v) AS (
    (SELECT color FROM public.dealer_vehicles WHERE NOT is_active AND color IS NOT NULL ORDER BY color LIMIT 1)
    UNION ALL
    SELECT (SELECT color FROM public.dealer_vehicles WHERE NOT is_active AND color > p.v ORDER BY color LIMIT 1) FROM color_z p WHERE p.v IS NOT NULL)
  SELECT ARRAY(SELECT v FROM brand_a WHERE v IS NOT NULL UNION SELECT v FROM brand_z WHERE v IS NOT NULL ORDER BY 1),
         ARRAY(SELECT v FROM model_a WHERE v IS NOT NULL UNION SELECT v FROM model_z WHERE v IS NOT NULL ORDER BY 1),
         ARRAY(SELECT v FROM dealer_a WHERE v IS NOT NULL UNION SELECT v FROM dealer_z WHERE v IS NOT NULL ORDER BY 1),
         ARRAY(SELECT v FROM location_a WHERE v IS NOT NULL UNION SELECT v FROM location_z WHERE v IS NOT NULL ORDER BY 1),
         ARRAY(SELECT v FROM color_a WHERE v IS NOT NULL UNION SELECT v FROM color_z WHERE v IS NOT NULL ORDER BY 1)
$$;

COMMENT ON FUNCTION public.dealer_filter_facets() IS
  'Las opciones de los filtros de texto del catálogo dealer (/vehiculos?origen=dealer): los valores distintos (no NULL) de brand, model, dealer_name, dealer_location y color entre TODAS las fichas (activas y archivadas: no depende del estado ni de los otros filtros), en cinco text[]. SECURITY INVOKER (la RLS de dealer_vehicles se aplica como en la lista). Cada columna se recorre por saltos sobre sus dos índices idx_dealer_vehicles_<col>_{active,archived}_order: lee tantas entradas como valores distintos hay, no una por ficha, y encuentra un valor que sólo tiene la ficha más vieja. No recorta espacios ni ordena en español: eso lo hace catalogo/queries/dealer-filter-options.ts. docs/catalogo-dealer.md D6.';

REVOKE ALL ON FUNCTION public.dealer_filter_facets() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.dealer_filter_facets() FROM anon;
GRANT EXECUTE ON FUNCTION public.dealer_filter_facets() TO authenticated;

-- ── 4. Estadísticas (.claude/rules/escala.md §1) ─────────────────────────────────────────────────────────────────────
-- Un índice de expresión no tiene estadísticas hasta el próximo ANALYZE: sin esto, los rangos de precio se estimarían con los valores
-- por defecto hasta que pase el autovacuum. dealer_vehicles es chica; el ANALYZE es de milisegundos.
ANALYZE public.dealer_vehicles;

COMMIT;
