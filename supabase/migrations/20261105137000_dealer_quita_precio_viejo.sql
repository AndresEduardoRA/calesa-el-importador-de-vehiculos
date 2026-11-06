-- Borra dealer_vehicles.dealer_price_usd, el precio único de la ficha dealer. Desde 20261105136000 (D5, «Precio nuevo» y «Precio
-- usado») no tiene lector ni escritor: el relleno ya la copió a dealer_price_new_usd, el trigger de la fecha y el CHECK de la
-- fecha miran los dos precios nuevos, la RPC search_dealer_vehicles() devuelve los nuevos y el código TypeScript no la lee ni la
-- escribe. docs/PLAN.md la dejaba como requisito antes de desplegar la tanda.
--
-- Lectores buscados antes de borrar (en la base local, tras `supabase db reset`): ninguna función de public la nombra
-- (pg_get_functiondef), ninguna vista, ningún índice, ningún trigger, ninguna política; sólo su CHECK propio,
-- dealer_vehicles_price_chk (> 0), que se borra aquí. En TypeScript, sólo fixtures de tests, un comentario y la sonda
-- test/sql-parity/dealer-catalog-probe.ts (su caso `price/legacyColumnNoDate` se quita con esta migración).
--
-- Qué hace:
--   · Aborta si alguna ficha tiene dealer_price_usd y no tiene dealer_price_new_usd: esa fila perdería su precio sin que el
--     relleno de 20261105136000 la haya cubierto. En la base local y en producción son 0 filas (dealer no está desplegado).
--   · DROP CONSTRAINT dealer_vehicles_price_chk y DROP COLUMN dealer_price_usd.
--
-- Qué NO toca: tablas de cotizaciones, políticas, funciones ni permisos (no crea ninguna función ni tabla: sin REVOKE nuevos).
--
-- Despliegue: DESPUÉS de 20261105136000 (que la deja obsoleta) y ANTES de 20261105140000, en el orden de su nombre: la guía
-- aplica la tanda en una sola ventana por orden de versión y 20261105140000 / 20261105150000 siguen siendo las dos últimas.
-- Producción no tiene nada de la tanda aplicado (una versión intermedia no pide --include-all; una base local que ya aplicó
-- 20261105150000, sí, o supabase db reset). Código viejo contra la base nueva: el que todavía escriba dealer_price_usd falla;
-- ninguno lo hace desde 324564eb / b0e49ab7, y migración y código viajan en la misma tanda.
-- Rollback: ALTER TABLE public.dealer_vehicles ADD COLUMN dealer_price_usd numeric(14,2); ADD CONSTRAINT dealer_vehicles_price_chk
-- CHECK (dealer_price_usd IS NULL OR dealer_price_usd > 0). La columna vuelve vacía: los precios viven en dealer_price_new_usd.

BEGIN;

DO $$
DECLARE
  v_sin_copiar integer;
BEGIN
  SELECT count(*) INTO v_sin_copiar
    FROM public.dealer_vehicles
   WHERE dealer_price_usd IS NOT NULL
     AND dealer_price_new_usd IS NULL;
  IF v_sin_copiar > 0 THEN
    RAISE EXCEPTION 'dealer_vehicles: % ficha(s) con dealer_price_usd y sin dealer_price_new_usd; copiar antes de borrar la columna', v_sin_copiar;
  END IF;
END
$$;

ALTER TABLE public.dealer_vehicles DROP CONSTRAINT dealer_vehicles_price_chk;
ALTER TABLE public.dealer_vehicles DROP COLUMN dealer_price_usd;

COMMIT;
