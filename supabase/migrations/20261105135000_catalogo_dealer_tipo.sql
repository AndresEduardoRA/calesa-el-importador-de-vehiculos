-- El filtro por tipo del catálogo dealer: `search_dealer_vehicles` gana `p_type` (docs/catalogo-dealer.md §6.1 y §8).
--
-- Por qué: `/vehiculos?origen=dealer` sólo filtraba por estado. Filtrar por tipo en el navegador sobre una lista ya paginada por
-- cursor escondería fichas sin avisar (la página 1 son 12 fichas: un tipo que sólo está en la página 5 no aparecería). El filtro
-- tiene que ir en el servidor, DENTRO de cada rama de la consulta.
--
-- Qué cambia:
--   · search_dealer_vehicles() pasa de cinco a seis argumentos: `p_type text DEFAULT NULL`, AL FINAL (los llamadores posicionales y
--     los que mandan por nombre —el buscador global, el drawer del cotizador— no cambian). NULL (o en blanco) = sin filtro: el
--     resultado y el plan son los de hoy. Un tipo fuera de moto/auto/usa_chile/hybrid (el CHECK de la columna) levanta 22023,
--     como un p_status inválido. Cambia la firma, así que va con DROP FUNCTION de la vieja + CREATE: con un CREATE OR REPLACE
--     quedarían DOS sobrecargas y PostgREST no sabría cuál llamar.
--   · Dos índices parciales (activas / archivadas) por (vehicle_type, created_at DESC, id DESC): sin ellos, un tipo RARO con la lista
--     sin término recorre por el cursor TODAS las fichas de los demás tipos y las descarta (medido a 50.000: ~5.000 fichas leídas y
--     descartadas por 12 devueltas; docs/DECISIONES.md, 2026-11-06). Con ellos la página lee ≈ lo que devuelve. Los dos índices de
--     orden de siempre (created_at DESC, id DESC) se quedan: sirven la lista sin tipo.
--
-- Qué se conserva TAL CUAL (la guarda de cada punto la mira dealer-catalog.sql-parity.test.ts): SECURITY INVOKER (manda la RLS de
-- quien llama), STABLE, LANGUAGE plpgsql, SET search_path TO 'public', SET plan_cache_mode TO 'force_custom_plan', la guarda de
-- p_status (22023), el piso de tres letras, las dos ramas estáticas activas / archivadas (cada una implica el predicado de su índice
-- parcial), el cursor como comparación de fila con centinelas, el tope de página de 50, el RETURNS TABLE y la ACL (sólo authenticated).
-- Con force_custom_plan el parámetro llega como constante: `(v_type IS NULL OR d.vehicle_type = v_type)` se pliega y con NULL el plan
-- es EXACTAMENTE el de antes (medido: secciones N y TR de scripts/medicion-catalogo-dealer.sql).
--
-- Permisos: una función recién creada nace con EXECUTE para PUBLIC. REVOKE ALL … FROM PUBLIC y FROM anon con la firma completa y
-- GRANT sólo a authenticated, como la original (la red estática de test/sql-parity/anon-grants.test.ts lee este texto). Un bloqueado
-- (profiles.is_blocked) sigue leyendo el catálogo a propósito (docs/PLAN.md, «Lo que quedó fuera» del bloqueo): la RPC es INVOKER y
-- las lecturas de dealer_vehicles son USING true.
--
-- Despliegue: DESPUÉS de 20261105120000 (la tabla y la función) y ANTES de 20261105140000 (la guía aplica la tanda en una sola
-- ventana, por orden de versión; esta migración no depende del bloqueo ni lo toca). Código viejo contra la base nueva: anda (cinco
-- argumentos, el sexto con DEFAULT). Código nuevo contra la base vieja: sin filtro anda; con ?tipo= la RPC responde 404 (PGRST202),
-- por eso migración y código viajan en la misma tanda. Los CREATE INDEX no son CONCURRENTLY (van dentro del BEGIN): dealer_vehicles
-- es una tabla chica (el catálogo es de fichas cargadas a mano) y el CREATE INDEX toma un lock que bloquea escrituras sólo mientras
-- dura (milisegundos con miles de filas; medido a 50.000: ver DECISIONES.md).
-- Rollback: DROP INDEX idx_dealer_vehicles_type_active_order, idx_dealer_vehicles_type_archived_order; DROP FUNCTION
-- public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text); y volver a crear la de cinco argumentos con el cuerpo
-- de 20261105120000 (su CREATE OR REPLACE, el COMMENT, los dos REVOKE y el GRANT).

BEGIN;

-- ── 1. Los índices del filtro de tipo ────────────────────────────────────────────────────────────────────────────────
CREATE INDEX idx_dealer_vehicles_type_active_order   ON public.dealer_vehicles (vehicle_type, created_at DESC, id DESC) WHERE is_active;
CREATE INDEX idx_dealer_vehicles_type_archived_order ON public.dealer_vehicles (vehicle_type, created_at DESC, id DESC) WHERE NOT is_active;

-- ── 2. La RPC con p_type ─────────────────────────────────────────────────────────────────────────────────────────────
DROP FUNCTION public.search_dealer_vehicles(text, text, timestamptz, uuid, integer);

CREATE FUNCTION public.search_dealer_vehicles(
  p_q                text        DEFAULT NULL,
  p_status           text        DEFAULT 'active',
  p_after_created_at timestamptz DEFAULT NULL,
  p_after_id         uuid        DEFAULT NULL,
  p_limit            integer     DEFAULT 12,
  p_type             text        DEFAULT NULL
) RETURNS TABLE (id uuid, title text, brand text, model text, year integer, vehicle_type text,
                 dealer_price_usd numeric, dealer_price_at date, dealer_name text, is_active boolean,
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
BEGIN
  IF coalesce(p_status, 'active') NOT IN ('active', 'archived', 'all') THEN
    RAISE EXCEPTION 'p_status: active, archived o all' USING ERRCODE = '22023';
  END IF;
  IF v_type IS NOT NULL AND v_type NOT IN ('moto', 'auto', 'usa_chile', 'hybrid') THEN
    RAISE EXCEPTION 'p_type: moto, auto, usa_chile o hybrid' USING ERRCODE = '22023';
  END IF;

  IF v_raw = '' THEN
    RETURN QUERY
    SELECT s.id, s.title, s.brand, s.model, s.year, s.vehicle_type, s.dealer_price_usd, s.dealer_price_at,
           s.dealer_name, s.is_active, s.created_at,
           (SELECT i.url FROM public.dealer_vehicle_images i
             WHERE i.dealer_vehicle_id = s.id ORDER BY i.sort_order, i.id LIMIT 1)
      FROM (
        (SELECT d.* FROM public.dealer_vehicles d
          WHERE v_act AND d.is_active
            AND (v_type IS NULL OR d.vehicle_type = v_type)
            AND (d.created_at, d.id) < (v_at, v_id)
          ORDER BY d.created_at DESC, d.id DESC LIMIT v_limit)
        UNION ALL
        (SELECT d.* FROM public.dealer_vehicles d
          WHERE v_arc AND NOT d.is_active
            AND (v_type IS NULL OR d.vehicle_type = v_type)
            AND (d.created_at, d.id) < (v_at, v_id)
          ORDER BY d.created_at DESC, d.id DESC LIMIT v_limit)
      ) s
     ORDER BY s.created_at DESC, s.id DESC LIMIT v_limit;
  ELSIF char_length(v_raw) >= 3 THEN
    RETURN QUERY
    SELECT s.id, s.title, s.brand, s.model, s.year, s.vehicle_type, s.dealer_price_usd, s.dealer_price_at,
           s.dealer_name, s.is_active, s.created_at,
           (SELECT i.url FROM public.dealer_vehicle_images i
             WHERE i.dealer_vehicle_id = s.id ORDER BY i.sort_order, i.id LIMIT 1)
      FROM (
        (SELECT d.* FROM public.dealer_vehicles d
          WHERE v_act AND d.is_active
            AND (v_type IS NULL OR d.vehicle_type = v_type)
            AND d.search_text LIKE '%' || v_q || '%' ESCAPE '\'
            AND (d.created_at, d.id) < (v_at, v_id)
          ORDER BY d.created_at DESC, d.id DESC LIMIT v_limit)
        UNION ALL
        (SELECT d.* FROM public.dealer_vehicles d
          WHERE v_arc AND NOT d.is_active
            AND (v_type IS NULL OR d.vehicle_type = v_type)
            AND d.search_text LIKE '%' || v_q || '%' ESCAPE '\'
            AND (d.created_at, d.id) < (v_at, v_id)
          ORDER BY d.created_at DESC, d.id DESC LIMIT v_limit)
      ) s
     ORDER BY s.created_at DESC, s.id DESC LIMIT v_limit;
  END IF;
END
$$;

COMMENT ON FUNCTION public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text) IS
  'La lista y la búsqueda del catálogo dealer, con cursor (created_at, id): p_q vacío = la lista, 1-2 letras = nada, 3 o más = búsqueda por search_text (trigrama). p_status: active, archived o all (otro valor 22023); «archivadas» es un filtro de pantalla, no una frontera: la lectura de la tabla es para todo autenticado. p_type (opcional, al final): moto, auto, usa_chile o hybrid filtra por tipo DENTRO de cada rama (otro valor 22023; NULL o en blanco = sin filtro, el plan de siempre); lo sostienen idx_dealer_vehicles_type_active_order / _archived_order: sin ellos un tipo raro recorre por el cursor las fichas de los demás. El cursor es el created_at TAL CUAL lo devolvió la fila anterior (como texto) y su id. Tope de página 50 (DEALER_VEHICLES_MAX_PAGE). SECURITY INVOKER: manda la RLS de quien llama. Dos ramas estáticas (activas / archivadas) para que cada una implique el predicado de su índice parcial. plan_cache_mode = force_custom_plan: con un plan genérico el término de la búsqueda y el tipo son parámetros, el GIN no se usa y un término raro o ausente recorre todas las fichas; con el plan a medida (v_type IS NULL OR …) se pliega. docs/catalogo-dealer.md §8.';

REVOKE ALL ON FUNCTION public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text) TO authenticated;

COMMIT;
