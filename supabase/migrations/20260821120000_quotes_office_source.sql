-- =============================================================================
-- 20260821120000 — Tercer origen de cotización: 'office' (venta a precio cerrado)
-- -----------------------------------------------------------------------------
-- POR QUÉ EXISTE ESTA MIGRACIÓN
--
-- `20260820130000` dejó escrito, en su sección "POR QUÉ EL CHECK NO TIENE RAMA
-- 'office' TODAVÍA", que el tercer valor de `import_source` llegaría en su
-- propia migración cuando existieran su motor de cálculo y su tarjeta de
-- exportación. Esta es esa migración: **ese bloque de comentario queda obsoleto
-- a partir de acá** (se deja como estaba porque reescribir una migración ya
-- aplicada rompe la suma de verificación de `supabase migration list`).
--
-- Una venta de oficina es un vehículo que YA está en plaza y se vende a precio
-- cerrado: precio acordado, descuento y tipo de cambio. No hay FOB, ni flete, ni
-- CIF, ni GA/IVA/ICE, ni póliza. Hasta hoy se cotizaba con
-- `import_source='china'|'usa'`, lo que le mostraba al cliente el desglose de la
-- importación original del vehículo — costos internos (póliza, transferencia,
-- comisión logística) que no le corresponden a quien compra en plaza.
--
-- POR QUÉ `discount_usd` ES UNA COLUMNA PLANA Y NO UN `office_snapshot` jsonb
--
-- El precedente inmediato es China, que guarda sus números en `china_snapshot`
-- (jsonb) y deja las columnas planas en NULL. Acá se hace al revés a propósito:
--
--   · Una cotización de oficina son CUATRO números (precio, descuento, dos tipos
--     de cambio) y tres de los cuatro ya tienen columna propia (`fob_or_msrp`,
--     `blue_dollar`, `official_dollar`). El snapshot de China existe porque
--     congela ~15 constantes de negocio; acá no hay constantes que congelar.
--   · El historial (`quote_revisions`, 20260820130100) difiende COLUMNAS. Con la
--     columna plana el asesor ve «Descuento: 500 → 300»; dentro de un jsonb
--     vería «office_snapshot cambió», que es exactamente el tipo de registro
--     inútil que esa tabla existe para evitar.
--
-- Se reusa `fob_or_msrp` como precio acordado en vez de agregar una columna
-- nueva: es la columna "precio de compra base" que los tres orígenes llenan
-- (USA la usa como FOB/MSRP, China como precio de compra en China), y el
-- `quote-field-labels.ts` ya la etiqueta por origen.
--
-- VERIFICADO ANTES DE ESCRIBIRLA: `quotes_import_source_check` nunca fue
-- alterado — vive inline en el CREATE TABLE del dump
-- (20260812012809_remote_schema.sql:5568), por eso va DROP + ADD y no ALTER.
-- Ninguna fila existente puede violar el CHECK nuevo: solo AMPLÍA el vocabulario
-- ('usa','china' siguen siendo válidos). El de `quotes_final_requires_vehicle`
-- también amplía, nunca restringe. Query de control para producción:
--
--   select import_source, count(*) from quotes group by 1;
--   -- debe devolver solo 'usa' y 'china' antes de esta migración.
--
-- Idempotente: `IF NOT EXISTS` / `DROP ... IF EXISTS` antes de cada ADD.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. `import_source` acepta 'office'
-- -----------------------------------------------------------------------------
ALTER TABLE public.quotes
  DROP CONSTRAINT IF EXISTS quotes_import_source_check;

ALTER TABLE public.quotes
  ADD CONSTRAINT quotes_import_source_check
    CHECK (import_source = ANY (ARRAY['usa'::text, 'china'::text, 'office'::text]));

COMMENT ON COLUMN public.quotes.import_source IS
  'usa | china | office. Diferencia el origen/motor de la cotización. office = venta en plaza a precio cerrado (sin GA/IVA/ICE/flete). Existentes = usa.';

-- -----------------------------------------------------------------------------
-- 2. `quotes.discount_usd` — el descuento de una venta de oficina
-- -----------------------------------------------------------------------------
--
-- Nullable y sin DEFAULT 0: NULL significa "este origen no usa descuentos", que
-- es lo correcto para las cotizaciones USA/China existentes y para las futuras.
-- Un DEFAULT 0 llenaría de ceros irrelevantes el historial de los otros dos
-- orígenes. `numeric(14,2)` espeja a `invoice_amount_usd` y a los precios de
-- `office_vehicles`.
ALTER TABLE public.quotes
  ADD COLUMN IF NOT EXISTS discount_usd numeric(14,2);

COMMENT ON COLUMN public.quotes.discount_usd IS
  'Descuento en USD sobre el precio acordado (`fob_or_msrp`). Solo lo escribe import_source=office; NULL en los otros orígenes.';

-- -----------------------------------------------------------------------------
-- 3. Una cotización FINAL de oficina exige vehículo del catálogo Oficina
-- -----------------------------------------------------------------------------
--
-- La rama 'office' pide `office_vehicle_id` y NADA MÁS. No se admite
-- `vehicle_id` ni `catalog_vehicle_id`: si el vehículo se vende en plaza, está
-- publicado en el catálogo Oficina — ahí es donde vive su precio, su estado y
-- sus fotos, que es de lo que se alimenta el cotizador de oficina. Aceptar los
-- otros dos vínculos dejaría el CHECK sin decir nada útil sobre qué es una venta
-- de oficina.
--
-- La rama 'china' NO cambia: sigue aceptando `office_vehicle_id`, porque vender
-- un vehículo de la oficina mostrando el desglose de su importación original
-- sigue siendo un modo válido del negocio (el que describe 20260820130000). Los
-- dos modos conviven; lo que cambia es que ahora hay uno que no miente sobre lo
-- que el cliente está pagando.
ALTER TABLE public.quotes
  DROP CONSTRAINT IF EXISTS quotes_final_requires_vehicle;

ALTER TABLE public.quotes
  ADD CONSTRAINT quotes_final_requires_vehicle CHECK (
    kind <> 'final' OR (
      (import_source = 'usa'    AND vehicle_id IS NOT NULL) OR
      (import_source = 'china'  AND (catalog_vehicle_id IS NOT NULL
                                  OR office_vehicle_id  IS NOT NULL)) OR
      (import_source = 'office' AND office_vehicle_id IS NOT NULL)
    )
  );
