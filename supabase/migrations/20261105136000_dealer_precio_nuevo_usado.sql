-- La ficha dealer tiene dos precios sugeridos en USD, «Precio nuevo» y «Precio usado», en vez del único dealer_price_usd
-- (docs/catalogo-dealer.md, D5). Cualquiera de los dos puede faltar; la fecha de referencia (dealer_price_at) sigue siendo UNA
-- para los dos.
--
-- Qué cambia:
--   · dealer_vehicles gana dealer_price_new_usd y dealer_price_used_usd (numeric(14,2), NULL o > 0 cada una).
--   · Relleno: el dealer_price_usd de hoy pasa a dealer_price_new_usd (decidido por el usuario el 2026-11-06: el precio único de
--     un dealer es su precio de lista; en «PRECIOS DEALER USA.xlsx» 54 modelos tienen sólo nuevo, 16 los dos y ninguno sólo
--     usado). Va ANTES de redefinir el trigger: el de hoy dispara sólo con UPDATE OF dealer_price_usd, dealer_price_at, así que
--     copiar no mueve la fecha. Idempotente (WHERE … dealer_price_new_usd IS NULL). La tabla no tiene trigger de auditoría; el
--     updated_at de las filas copiadas se mueve (set_updated_at). Hoy son 0 filas: dealer no está en producción y la base local
--     no tiene fichas.
--   · dealer_vehicles_price_at_chk ata la fecha a los dos precios: hay fecha si y sólo si hay al menos un precio.
--   · dealer_vehicles_price_date(): la fecha se pone sola cuando cambia CUALQUIERA de los dos precios (misma forma que antes).
--   · search_dealer_vehicles(): el RETURNS TABLE devuelve los dos precios donde devolvía uno. Cambiar el tipo de retorno no se
--     puede con CREATE OR REPLACE: DROP + CREATE con la MISMA firma de seis argumentos (no queda sobrecarga). El cuerpo es el de
--     20261105135000 línea por línea salvo las dos líneas del SELECT: ni la paginación ni la búsqueda cambian (lo mira
--     dealer-catalog.sql-parity.test.ts con un diff).
--
-- Qué NO cambia: dealer_price_usd se QUEDA (migración aditiva), sin lector ni escritor desde este cambio, con su CHECK propio
-- (> 0); se borra en una migración aparte antes de desplegar la tanda (docs/PLAN.md). Ninguna tabla de cotizaciones: la
-- condición elegida en el cotizador (nuevo / usado) vive en quotes.constants_snapshot.dealer_price_condition, que ya es columna
-- compartida de la pareja 20/40, así que quotes_check_dealer_pair y update_dealer_quote_pair no se redefinen. Ninguna política.
--
-- Permisos: la RPC recreada nace con EXECUTE para PUBLIC: REVOKE ALL … FROM PUBLIC y FROM anon con la firma completa y GRANT sólo
-- a authenticated, como la original (test/sql-parity/anon-grants.test.ts lee este texto). La función del trigger repite sus REVOKE.
--
-- Despliegue: DESPUÉS de 20261105120000 (la tabla) y de 20261105135000 (la RPC con p_type) y ANTES de 20261105140000, en el orden
-- de su nombre: la guía aplica la tanda en una sola ventana por orden de versión y 20261105140000 / 20261105150000 siguen siendo
-- las dos últimas (como hizo 20261105135000). No depende del bloqueo ni lo toca: dealer_vehicles no tiene candado RESTRICTIVE y la
-- RPC es INVOKER. Producción no tiene nada de la tanda aplicado (una versión intermedia no pide --include-all; una base local que
-- ya aplicó 20261105150000, sí, o supabase db reset). Código viejo contra la base nueva: la ficha guarda el precio en la columna vieja y queda sin
-- fecha (el trigger la pone en NULL: no hay precio nuevo ni usado), y la lista no ve precios (la RPC ya no devuelve
-- dealer_price_usd); por eso migración y código viajan en la misma tanda.
-- Rollback: DROP FUNCTION search_dealer_vehicles(text, text, timestamptz, uuid, integer, text) y volver a crearla con el cuerpo de
-- 20261105135000 (su CREATE, el COMMENT, los dos REVOKE y el GRANT); dealer_vehicles_price_date() y su trigger con el cuerpo de
-- 20261105120000; DROP CONSTRAINT dealer_vehicles_price_at_chk y volver a crearlo sobre dealer_price_usd (antes, copiar
-- dealer_price_new_usd a dealer_price_usd donde falte y poner en NULL la fecha de las fichas que queden sin precio); DROP
-- CONSTRAINT dealer_vehicles_price_new_chk, dealer_vehicles_price_used_chk; DROP COLUMN dealer_price_new_usd, dealer_price_used_usd.

BEGIN;

-- ── 1. Las dos columnas ──────────────────────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.dealer_vehicles
  ADD COLUMN dealer_price_new_usd  numeric(14,2),
  ADD COLUMN dealer_price_used_usd numeric(14,2);

-- ── 2. El relleno: el precio único de hoy es el precio nuevo ─────────────────────────────────────────────────────────
UPDATE public.dealer_vehicles
   SET dealer_price_new_usd = dealer_price_usd
 WHERE dealer_price_usd IS NOT NULL
   AND dealer_price_new_usd IS NULL;

-- ── 3. Los CHECK ─────────────────────────────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.dealer_vehicles
  ADD CONSTRAINT dealer_vehicles_price_new_chk  CHECK (dealer_price_new_usd IS NULL OR dealer_price_new_usd > 0),
  ADD CONSTRAINT dealer_vehicles_price_used_chk CHECK (dealer_price_used_usd IS NULL OR dealer_price_used_usd > 0);

-- La fecha deja de depender de la columna vieja: hay fecha si y sólo si hay al menos uno de los dos precios.
ALTER TABLE public.dealer_vehicles DROP CONSTRAINT dealer_vehicles_price_at_chk;
ALTER TABLE public.dealer_vehicles ADD CONSTRAINT dealer_vehicles_price_at_chk
  CHECK ((dealer_price_new_usd IS NULL AND dealer_price_used_usd IS NULL) = (dealer_price_at IS NULL));

-- ── 4. La fecha: una para los dos precios ────────────────────────────────────────────────────────────────────────────
-- Se pone sola al escribir un precio nuevo (cualquiera de los dos), para que ningún camino (la pantalla, un PATCH directo) deje un
-- precio con la fecha de otro. Se puede corregir a mano: si el UPDATE cambia la fecha, se respeta. Sin ningún precio, sin fecha.
CREATE OR REPLACE FUNCTION public.dealer_vehicles_price_date() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
BEGIN
  IF NEW.dealer_price_new_usd IS NULL AND NEW.dealer_price_used_usd IS NULL THEN
    NEW.dealer_price_at := NULL;
  ELSIF TG_OP = 'INSERT' THEN
    NEW.dealer_price_at := coalesce(NEW.dealer_price_at, current_date);
  ELSIF (NEW.dealer_price_new_usd IS DISTINCT FROM OLD.dealer_price_new_usd
         OR NEW.dealer_price_used_usd IS DISTINCT FROM OLD.dealer_price_used_usd)
        AND NEW.dealer_price_at IS NOT DISTINCT FROM OLD.dealer_price_at THEN
    NEW.dealer_price_at := current_date;
  ELSIF NEW.dealer_price_at IS NULL THEN
    NEW.dealer_price_at := current_date;
  END IF;
  RETURN NEW;
END
$$;

REVOKE ALL ON FUNCTION public.dealer_vehicles_price_date() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.dealer_vehicles_price_date() FROM anon;

DROP TRIGGER trg_dealer_vehicles_price_date ON public.dealer_vehicles;
CREATE TRIGGER trg_dealer_vehicles_price_date
  BEFORE INSERT OR UPDATE OF dealer_price_new_usd, dealer_price_used_usd, dealer_price_at
  ON public.dealer_vehicles FOR EACH ROW EXECUTE FUNCTION public.dealer_vehicles_price_date();

-- ── 5. Comentarios ───────────────────────────────────────────────────────────────────────────────────────────────────
COMMENT ON TABLE public.dealer_vehicles IS
  'Catálogo de vehículos de las cotizaciones de Compra dealer USA (docs/catalogo-dealer.md). Una ficha da título, tipo, dos precios sugeridos (dealer_price_new_usd y dealer_price_used_usd, con UNA fecha dealer_price_at) y fotos a la cotización que la vincula (quotes.dealer_vehicle_id, FK RESTRICT). No es raíz de la papelera: archivar = is_active false. Lectura: todo autenticado; escritura: sólo dueño y admin y sin bloqueo (mismo mecanismo que catalog_vehicles, sin clave de permiso).';
COMMENT ON COLUMN public.dealer_vehicles.dealer_price_new_usd IS
  'Precio sugerido del vehículo nuevo, en USD (NULL o > 0). Al elegir la ficha en el cotizador precarga «Precio del dealer» si el asesor elige Nuevo (o si es el único precio). docs/catalogo-dealer.md D5.';
COMMENT ON COLUMN public.dealer_vehicles.dealer_price_used_usd IS
  'Precio sugerido del vehículo usado, en USD (NULL o > 0). Al elegir la ficha en el cotizador precarga «Precio del dealer» si el asesor elige Usado (o si es el único precio). docs/catalogo-dealer.md D5.';
COMMENT ON COLUMN public.dealer_vehicles.dealer_price_at IS
  'La fecha en que se vieron los precios: UNA para los dos. La pone dealer_vehicles_price_date() al insertar o al cambiar cualquiera de los dos precios; se puede corregir a mano. Hay fecha si y sólo si hay al menos un precio (dealer_vehicles_price_at_chk).';
COMMENT ON COLUMN public.dealer_vehicles.dealer_price_usd IS
  'OBSOLETA desde 20261105136000: se copió a dealer_price_new_usd y nadie la lee ni la escribe. Se borra en una migración aparte antes de desplegar la tanda (docs/PLAN.md).';

-- ── 6. La lista y la búsqueda: los dos precios donde iba uno ─────────────────────────────────────────────────────────
DROP FUNCTION public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text);

CREATE FUNCTION public.search_dealer_vehicles(
  p_q                text        DEFAULT NULL,
  p_status           text        DEFAULT 'active',
  p_after_created_at timestamptz DEFAULT NULL,
  p_after_id         uuid        DEFAULT NULL,
  p_limit            integer     DEFAULT 12,
  p_type             text        DEFAULT NULL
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
BEGIN
  IF coalesce(p_status, 'active') NOT IN ('active', 'archived', 'all') THEN
    RAISE EXCEPTION 'p_status: active, archived o all' USING ERRCODE = '22023';
  END IF;
  IF v_type IS NOT NULL AND v_type NOT IN ('moto', 'auto', 'usa_chile', 'hybrid') THEN
    RAISE EXCEPTION 'p_type: moto, auto, usa_chile o hybrid' USING ERRCODE = '22023';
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
    SELECT s.id, s.title, s.brand, s.model, s.year, s.vehicle_type, s.dealer_price_new_usd, s.dealer_price_used_usd, s.dealer_price_at,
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
  'La lista y la búsqueda del catálogo dealer, con cursor (created_at, id): p_q vacío = la lista, 1-2 letras = nada, 3 o más = búsqueda por search_text (trigrama). p_status: active, archived o all (otro valor 22023); «archivadas» es un filtro de pantalla, no una frontera: la lectura de la tabla es para todo autenticado. p_type (opcional, al final): moto, auto, usa_chile o hybrid filtra por tipo DENTRO de cada rama (otro valor 22023; NULL o en blanco = sin filtro, el plan de siempre); lo sostienen idx_dealer_vehicles_type_active_order / _archived_order: sin ellos un tipo raro recorre por el cursor las fichas de los demás. Devuelve los dos precios sugeridos (dealer_price_new_usd, dealer_price_used_usd) con su única fecha (desde 20261105136000). El cursor es el created_at TAL CUAL lo devolvió la fila anterior (como texto) y su id. Tope de página 50 (DEALER_VEHICLES_MAX_PAGE). SECURITY INVOKER: manda la RLS de quien llama. Dos ramas estáticas (activas / archivadas) para que cada una implique el predicado de su índice parcial. plan_cache_mode = force_custom_plan: con un plan genérico el término de la búsqueda y el tipo son parámetros, el GIN no se usa y un término raro o ausente recorre todas las fichas; con el plan a medida (v_type IS NULL OR …) se pliega. docs/catalogo-dealer.md §8.';

REVOKE ALL ON FUNCTION public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text) TO authenticated;

-- ── 7. Estadísticas de las columnas recién llenadas (.claude/rules/escala.md §1) ─────────────────────────────────────
ANALYZE public.dealer_vehicles (dealer_price_new_usd, dealer_price_used_usd);

COMMIT;
